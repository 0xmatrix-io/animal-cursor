package cat

import (
	"math"
	"math/rand/v2"
)

const (
	fullTurn     = math.Pi * 2
	maxSpeed     = 1150.0 // logical points/s
	acceleration = 5200.0
	runGap       = 85.0
	slideTime    = .48
)

var pawTips = [8]Point{{140, 118}, {138, 132}, {80, 137}, {22, 132}, {20, 118}, {22, 28}, {47, 22}, {138, 28}}

type vec struct{ x, y float64 }

func (v vec) plus(w vec) vec          { return vec{v.x + w.x, v.y + w.y} }
func (v vec) minus(w vec) vec         { return vec{v.x - w.x, v.y - w.y} }
func (v vec) times(k float64) vec     { return vec{v.x * k, v.y * k} }
func (v vec) norm() float64           { return math.Hypot(v.x, v.y) }
func (v vec) angle() float64          { return math.Atan2(v.y, v.x) }
func (v vec) facing() int             { return (int(math.Round(v.angle()*4/math.Pi)) + 8) % 8 }
func polar(angle, radius float64) vec { return vec{math.Cos(angle) * radius, math.Sin(angle) * radius} }
func mix(a, b vec, t float64) vec     { return a.plus(b.minus(a).times(t)) }
func smooth(t float64) float64        { u := min(1, max(0, t)); return u * u * (3 - 2*u) }

type scene struct {
	target                    vec
	screen                    Rect
	size, scale, stop, margin float64
}

func (s scene) fits(pt vec, margin float64) bool {
	return pt.x >= float64(s.screen.Left)+margin && pt.x <= float64(s.screen.Right)-margin &&
		pt.y >= float64(s.screen.Top)+margin && pt.y <= float64(s.screen.Bottom)-margin
}

// Choose a safe destination. Never clamp the current position onto a new
// monitor when the pointer crosses a display boundary.
func (s scene) landing(angle float64) vec {
	for i := 0; i <= 180; i++ {
		d := float64(i) * math.Pi / 180
		for _, theta := range []float64{angle + d, angle - d} {
			p := s.target.plus(polar(theta, s.stop))
			if s.fits(p, s.margin) {
				return p
			}
		}
	}
	return vec{float64(s.screen.Left+s.screen.Right) / 2, float64(s.screen.Top+s.screen.Bottom) / 2}
}

type pounce struct {
	name                            string
	approaching                     bool
	heading                         int
	start, target, contact, landing vec
	age, in, hold, out              float64
}
type wander struct {
	active              bool
	radius, angle, turn float64
	age, duration       float64
}
type brakeSlide struct {
	active            bool
	name              string
	start, goal, side vec
	heading           int
	age, speed        float64
}
type Placement struct {
	Scale                         float64
	Held                          bool
	random                        func() float64
	initialized, chasing, running bool
	skipWake                      bool
	center, velocity, lastTarget  vec
	lastTime, phase, nextWalk     float64
	runAge, runCycles, movedAt    float64
	runHeading                    int
	previous                      Pose
	jump                          pounce
	stroll                        wander
	brake                         brakeSlide
	drift                         drift
}

func (a *Placement) randomUnit() float64 {
	if a.random != nil {
		return a.random()
	}
	return rand.Float64()
}
func (a *Placement) schedule(t float64) {
	a.nextWalk = math.Inf(1)
	if a.randomUnit() < .30 {
		a.nextWalk = t + .9 + .15*a.randomUnit()
	}
}
func (a *Placement) Animating() bool {
	return a.chasing || a.brake.active || a.jump.name != "" || a.stroll.active
}
func (a *Placement) stop() {
	a.velocity = vec{}
	a.chasing, a.running = false, false
	a.drift.cancel()
	a.drift.lastTurn = ""
}

// Integrate two nonnegative, decreasing velocity terms. One drops quickly
// as the paws plant. The other keeps slipping until the paws grip at the end.
// Their weights preserve the arrival speed and cover exactly one slide.
func slideProgress(t, speed float64) float64 {
	if t >= 1 {
		return 1
	}
	q := max(1.25, min(speed, 12))
	glide := (1 - q/12) / (.8 - 1.0/12)
	drop := q - glide
	return drop*(1-math.Pow(1-t, 12))/12 + glide*t*(1-t*t*t*t/5)
}

// Bound the entire sideways sweep against the display, including diagonal
// stops. Every intermediate center is inside this parallelogram.
func (s scene) sideRoom(start, goal, normal vec) float64 {
	room := min(21*s.scale, max(10*s.scale, .18*s.size))
	for _, p := range []vec{start, goal} {
		if normal.x > 0 {
			room = min(room, (float64(s.screen.Right)-s.margin-p.x)/normal.x)
		} else if normal.x < 0 {
			room = min(room, (float64(s.screen.Left)+s.margin-p.x)/normal.x)
		}
		if normal.y > 0 {
			room = min(room, (float64(s.screen.Bottom)-s.margin-p.y)/normal.y)
		} else if normal.y < 0 {
			room = min(room, (float64(s.screen.Top)+s.margin-p.y)/normal.y)
		}
	}
	return max(0, room)
}

func (a *Placement) swingSide(s scene, goal, forward vec, now float64) (string, vec) {
	// In screen coordinates the left normal of a rightward run points up.
	normal := vec{forward.y, -forward.x}
	left := s.sideRoom(a.center, goal, normal)
	right := s.sideRoom(a.center, goal, normal.times(-1))
	if right > left {
		return "brakeRight", normal.times(-right)
	}
	if left > right {
		return "brake", normal.times(left)
	}
	var useRight bool
	if a.drift.lastTurn != "" && now <= a.drift.preferUntil {
		useRight = a.drift.lastTurn == "driftLeft"
	} else {
		useRight = a.randomUnit() >= .5
	}
	if useRight {
		return "brakeRight", normal.times(-right)
	}
	return "brake", normal.times(left)
}

func (a *Placement) slowDown(s scene, dt float64, ready bool) (Pose, bool) {
	b := &a.brake
	if !b.active {
		if !ready {
			return Pose{}, false
		}
		offset := a.center.minus(s.target)
		distance := offset.norm()
		left := distance - s.stop
		if left > 60*s.scale || left < 5*s.scale {
			return Pose{}, false
		}
		goal := s.target.plus(offset.times(s.stop / distance))
		if !s.fits(goal, s.margin) {
			return Pose{}, false
		}
		name, side := a.swingSide(s, goal, offset.times(-1/distance), a.lastTime+dt)
		*b = brakeSlide{active: true, name: name, side: side, start: a.center, goal: goal, heading: a.runHeading,
			speed: a.velocity.norm() * slideTime / left}
		a.stop()
		a.nextWalk = math.Inf(1)
	}
	clip := Clips[b.name]
	if b.age >= clip.Duration {
		b.active = false
		return Pose{}, false
	}
	frame := int(b.age * float64(clip.Frames) / clip.Duration)
	b.age += dt
	swing := smooth(b.age/.29) * (1 - smooth((b.age-.29)/.26))
	a.center = mix(b.start, b.goal, slideProgress(b.age/slideTime, b.speed)).plus(b.side.times(swing))
	return Pose{b.name, b.heading, frame}, true
}

func (a *Placement) strike(s scene, pose Pose, dt float64) (Pose, bool) {
	j := &a.jump
	if isStrike(pose.Name) && (pose.Name != a.previous.Name || pose.Frame < a.previous.Frame || s.target != a.lastTarget) {
		a.stroll.active = false
		*j = pounce{name: pose.Name, target: s.target, approaching: s.target.minus(a.center).norm() >= s.stop+runGap*s.scale}
		dt = 0
	}
	if j.name == "" {
		return pose, false
	}
	// A distant click can outlast the input animation. Keep the exact target
	// through minor jitter, but let a drag or a new gesture cancel pursuit.
	if s.target.minus(j.target).norm() > 5*s.scale || (!isStrike(pose.Name) && pose.Name != "idle" && pose.Name != "sit") {
		*j = pounce{}
		return pose, false
	}
	s.target = j.target
	if j.approaching && s.target.minus(a.center).norm() > s.stop+54*s.scale {
		from := a.center
		a.pursue(s, dt, false)
		return a.walk(s, from, dt, Pose{Name: "idle"}), true
	}
	if j.in == 0 {
		a.stop()
		// Lock the nearest suitable paw direction at takeoff. At an edge, prefer
		// the nearest tip whose body remains visible throughout contact.
		dir := s.target.minus(a.center).facing()
		var contact vec
		heading := dir
		for _, offset := range []int{0, 1, -1, 2, -2, 3, -3, 4} {
			candidate := (dir + offset + 8) % 8
			tip := pawTips[candidate]
			body := s.target.plus(vec{80 - float64(tip.X), 80 - float64(tip.Y)}.times(s.size / Tile))
			if offset == 0 || s.fits(body, s.size*.27) {
				contact, heading = body, candidate
			}
			if s.fits(body, s.size*.27) {
				break
			}
		}
		land := s.landing(a.center.minus(s.target).angle())
		clip := Clips[j.name].Duration
		// Smoothstep peaks at 1.5 times its mean velocity. Extend long jumps so
		// even a click on a second display cannot teleport the kitten.
		*j = pounce{name: j.name, heading: heading, start: a.center, target: s.target, contact: contact, landing: land,
			in:   max(.33*clip, 1.5*contact.minus(a.center).norm()/(maxSpeed*s.scale)),
			hold: .15 * clip, out: max(.52*clip, 1.5*land.minus(contact).norm()/(maxSpeed*s.scale))}
		dt = 0
	}
	j.age += dt
	var progress float64
	switch {
	case j.age < j.in:
		progress = .33 * j.age / j.in
		a.center = mix(j.start, j.contact, smooth(j.age/j.in))
	case j.age < j.in+j.hold:
		progress = .33 + .15*(j.age-j.in)/j.hold
		a.center = j.contact
	default:
		ratio := (j.age - j.in - j.hold) / j.out
		a.center = mix(j.contact, j.landing, smooth(ratio))
		if ratio >= 1 {
			*j = pounce{}
			return Pose{"idle", s.target.minus(a.center).facing(), 0}, true
		}
		progress = .48 + .52*ratio
	}
	n := Clips[j.name].Frames
	return Pose{j.name, j.heading, min(n-1, int(progress*float64(n)))}, true
}

// Pursuit is in desktop pixels, with the control constants scaled from
// logical points. A small start/stop deadband absorbs stationary jitter.
func (a *Placement) pursue(s scene, dt float64, reserveSlide bool) {
	toMouse := s.target.minus(a.center)
	distance := toMouse.norm()
	extra := distance - s.stop
	outside := !s.fits(a.center, 0)
	if !outside && extra <= .5*s.scale {
		a.stop()
		return
	}
	if !a.chasing && !outside && extra <= 4*s.scale {
		return
	}
	a.chasing = true
	goal := s.landing(a.center.minus(s.target).angle())
	remaining := goal.minus(a.center)
	length := remaining.norm()
	if length < .001 {
		a.stop()
		return
	}
	// Aim straight at the pointer unless that approach would clip the cat.
	// Decelerate before the stopping distance and brake on a direction change.
	axis := remaining.times(1 / length)
	speed := max(0, a.velocity.dot(axis))
	desired := min(maxSpeed*s.scale, 7.5*length)
	gain := acceleration * s.scale * dt
	if a.drift.name != "" {
		// Let the existing momentum carry the first 80 ms of a sharp corner.
		gain *= .48 + .52*smooth((a.drift.age-.08)/.08)
	}
	speed += max(-acceleration*s.scale*dt, min(gain, desired-speed))
	if reserveSlide && length > 60*s.scale && dt > 0 {
		// A slow display can skip the entire 50–60 point handoff in a single
		// tick. Leave a full slide and carry the actual step speed into it.
		speed = min(speed, (length-50*s.scale)/dt)
	}
	step := axis.times(min(length, dt*speed))
	if a.drift.name != "" && dt > 0 {
		step = a.driftStep(s, step, dt)
		a.velocity = step.times(1 / dt)
	} else {
		a.velocity = axis.times(speed)
	}
	a.center = a.center.plus(step)
	if s.target.minus(a.center).norm() <= s.stop+.5*s.scale && s.fits(a.center, 0) {
		a.stop()
	}
}

func (a *Placement) walk(s scene, from vec, dt float64, pose Pose) Pose {
	delta := a.center.minus(from)
	length := delta.norm()
	if length < .0001 || dt <= 0 {
		if pose.Name == "idle" || pose.Name == "sit" {
			pose.Heading = s.target.minus(a.center).facing()
		}
		return pose
	}
	speed := length / (dt * s.scale)
	// Only a chase can start a run. If the pointer is still moving, low
	// tracking speed can switch back to walking instead of braking.
	if !a.chasing {
		a.running = false
	} else if !a.running && (speed >= 235 || s.target.minus(from).norm() >= s.stop+runGap*s.scale) {
		a.running, a.runAge, a.runCycles = true, 0, 0
	} else if a.running && speed <= 110 && a.runAge >= .26 && (a.runCycles >= 1 || speed < 55) {
		a.running = false
	}
	clip, stride, rate := "walk", .57, 2.25
	if a.running {
		clip, stride, rate = "run", .85, 4.2
	}
	// One phase spans the walk/run transition. Never advance a gait while
	// stationary, and cap sampling jumps to avoid backward-looking footfalls.
	strideLength := s.size * stride
	if a.running && a.runCycles < 1 {
		// Keep a full first stride visible on short flicks at the largest size.
		strideLength = min(strideLength, 82*.85*s.scale)
	}
	step := min(length/strideLength, dt*rate)
	if a.running {
		// At 30 Hz preserve eight visible samples per stride. On a very slow
		// tick keep at least the normal clip cadence available for short runs.
		step = min(step, max(1.0/8, dt/Clips["run"].Duration))
		a.runHeading = delta.facing()
		a.runAge += dt
		a.runCycles += step
	}
	a.phase = math.Mod(a.phase+step, 1)
	return Pose{clip, delta.facing(), int(a.phase * float64(Clips[clip].Frames))}
}

func (a *Placement) wander(s scene, dt, now float64) {
	walk := &a.stroll
	if !walk.active && now >= a.nextWalk {
		// At most one short stroll can fit before the three-second sit-down.
		// If still chasing at the deadline, skip it rather than interrupt a step.
		late := now-a.nextWalk > .3
		a.nextWalk = math.Inf(1)
		around := a.center.minus(s.target)
		radius, angle := around.norm(), around.angle()
		if late || radius < 6*s.scale {
			return
		}
		for i := 0; i < 24; i++ {
			turn := (a.randomUnit()*2 - 1) * math.Pi * .35
			clear := true
			for j := 1; j <= 16; j++ {
				if !s.fits(s.target.plus(polar(angle+turn*float64(j)/16, radius)), s.margin) {
					clear = false
					break
				}
			}
			if !clear || math.Abs(turn) < .15 {
				continue
			}
			*walk = wander{active: true, radius: radius, angle: angle, turn: turn, duration: 1.05 + 1.35*math.Abs(turn)/math.Pi}
			return
		}
	}
	if !walk.active {
		return
	}
	walk.age += dt
	a.center = s.target.plus(polar(walk.angle+walk.turn*smooth(walk.age/walk.duration), walk.radius))
	if walk.age >= walk.duration {
		walk.active = false
	}
}

func (a *Placement) Locate(target Point, screen Rect, side int32, pose Pose, gap, now float64) (Point, Pose) {
	size := float64(side)
	scale := a.Scale
	if scale <= 0 {
		scale = 1
	}
	s := scene{target: vec{float64(target.X), float64(target.Y)}, screen: screen, size: size, scale: scale, stop: .487*size + gap}
	s.margin = min(size*.38, s.stop*.69)
	if !a.initialized {
		a.initialized = true
		a.lastTime = now
		a.lastTarget = s.target
		a.center = s.landing(a.randomUnit() * fullTurn)
		a.schedule(now)
	}
	dt := min(.05, max(0, now-a.lastTime))
	from := a.center
	moved := a.lastTarget != s.target
	if moved {
		a.movedAt = now
	}
	free := !a.Held && a.jump.name == "" && (pose.Name == "idle" || pose.Name == "sit" || pose.Name == "wake" && a.skipWake)
	if free {
		a.prepareDrift(s, moved, now)
	} else {
		a.drift.cancel()
		a.drift.lastTurn = ""
	}
	canBrake := !moved && free
	if !canBrake {
		a.brake.active = false
	}
	if pose.Name != "wake" {
		a.skipWake = false
	}
	if moved || a.Held || pose.Name != "idle" || a.jump.name != "" {
		a.stroll.active = false
		a.nextWalk = 0
	} else if a.nextWalk == 0 {
		a.schedule(now)
	}
	rendered, handled := a.strike(s, pose, dt)
	ready := canBrake && a.running && a.chasing && a.runAge >= .28 && a.runCycles >= 1 && now-a.movedAt >= .04
	if !handled && canBrake {
		if result, braking := a.slowDown(s, dt, ready); braking {
			rendered, handled = result, true
		}
	}
	if !handled {
		switch pose.Name {
		case "idle", "sit", "stretch", "wake":
			a.pursue(s, dt, ready)
			// A distant movement wakes the kitten directly into pursuit. Do
			// not replay the tail of the wake clip after it has caught up.
			if pose.Name == "wake" && (a.chasing || a.skipWake) {
				a.skipWake = true
				pose = Pose{Name: "idle"}
			}
			if a.chasing {
				a.stroll.active = false
			} else if !moved && !a.Held && pose.Name == "idle" && !a.skipWake {
				a.wander(s, dt, now)
			}
			if pose.Name == "stretch" {
				a.running = false
				rendered.Heading = s.target.minus(a.center).facing()
			} else {
				rendered = a.walk(s, from, dt, pose)
				if d := &a.drift; d.name != "" && rendered.Name == "run" {
					clip := Clips[d.name]
					a.runHeading = d.aim.facing()
					rendered = Pose{d.name, a.runHeading, int(d.age * float64(clip.Frames) / clip.Duration)}
					d.age += dt
				}
			}
		default:
			a.stop()
		}
	}
	if facesPointerSide(rendered.Name) {
		rendered.Heading = 3
		if a.center.x < s.target.x {
			rendered.Heading = 1
		}
	}
	a.lastTime, a.lastTarget, a.previous = now, s.target, pose
	return Point{int32(math.Round(a.center.x - size/2)), int32(math.Round(a.center.y - size/2))}, rendered
}
