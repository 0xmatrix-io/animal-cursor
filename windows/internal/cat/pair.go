package cat

import "math"

// Pair owns a second pursuit and rest timeline, never a second input handler.
// The normal kitten remains responsible for all real gestures and sounds.
type Pair struct {
	other                     Placement
	rest                      restRoutine
	pointer                   Point
	activity, restingAt, next float64
	bag                       []interaction
	previous                  interaction
	meet                      *meeting
}

type interaction uint8

const (
	nuzzle interaction = iota + 1
	highFive
	swapSides
	rollOver
	conversation
)

// Draw on entry so interrupted play still counts. Mouse input only resets
// the waiting period, never the order of the remaining interactions.
func (p *Pair) draw(a *Placement) interaction {
	if len(p.bag) == 0 {
		p.bag = []interaction{nuzzle, highFive, swapSides, rollOver, conversation}
		start := 0
		if p.previous == 0 {
			start = 1 // First encounter is always a nose touch.
		}
		for i := len(p.bag) - 1; i > start; i-- {
			j := start + int(a.randomUnit()*float64(i-start+1))
			p.bag[i], p.bag[j] = p.bag[j], p.bag[i]
		}
		if p.bag[0] == p.previous {
			p.bag[0], p.bag[1] = p.bag[1], p.bag[0]
		}
	}
	p.previous, p.bag = p.bag[0], p.bag[1:]
	return p.previous
}

func (p *Pair) Animating() bool { return p.meet != nil || p.other.Animating() }
func (p *Pair) Sleeping() bool  { return p.rest.phase == "sleep" }

func origin(center vec, size float64) Point {
	return Point{int32(math.Round(center.x - size/2)), int32(math.Round(center.y - size/2))}
}

func timedPose(name string, heading int, elapsed float64) Pose {
	c := Clips[name]
	return Pose{name, heading, int(max(0, elapsed)*float64(c.Frames)/c.Duration) % c.Frames}
}

func (p *Pair) observer(now float64) Pose {
	if now < p.restingAt+3 {
		return timedPose("idle", 0, now+1)
	}
	name, start := p.rest.sample(now, p.restingAt)
	pose := timedPose(name, 0, now-start)
	if name == "sit" && now-start >= Clips[name].Duration {
		pose.Frame = Clips[name].Frames - 1
	}
	return pose
}

// Stay where we stopped while there's space. At a corner expand the search
// radius rather than placing both cats on the only available diagonal.
func (s scene) secondSeat(first *Placement, current vec, fresh bool) vec {
	radius := max(s.stop, .64*s.size)
	offset := current.minus(s.target)
	if !fresh && s.fits(current, s.margin) && current.minus(first.center).norm() >= .8*s.size &&
		offset.norm() >= .52*s.size && offset.norm() <= radius+.26*s.size {
		return current
	}
	if fresh {
		offset = s.target.minus(first.center)
	} else if first.chasing && first.velocity.norm() > 0 {
		// Aim to one side of a sprint so the follower doesn't wind up directly
		// behind the leader, even along a long, perfectly straight path.
		forward := first.velocity.times(1 / first.velocity.norm())
		lateral := vec{-forward.y, forward.x}
		if current.minus(first.center).dot(lateral) < 0 {
			lateral = lateral.times(-1)
		}
		offset = lateral.times(.93 * s.size).minus(forward.times(s.stop))
		radius = offset.norm()
	}
	angle := offset.angle()
	for ring := 0; ring <= 4; ring++ {
		for i := 0; i < 32; i++ {
			turn := float64((i+1)/2) * math.Pi / 16
			if i%2 == 0 {
				turn = -turn
			}
			candidate := s.target.plus(polar(angle+turn, radius+float64(ring)*.36*s.size))
			if s.fits(candidate, s.margin) && candidate.minus(first.center).norm() >= .90*s.size {
				return candidate
			}
		}
	}
	return s.landing(angle)
}

// A real click can arrive just when the two cats are passing. Give the
// companion a quick sidestep out of the locked pounce path, never moving the
// primary cat or changing where its paw will land.
func (s scene) sidestep(a *Placement, j pounce, dt float64) bool {
	path := j.contact.minus(j.start)
	if j.name == "" || j.age >= j.in || path.norm() < .01 {
		return false
	}
	u := a.center.minus(j.start).dot(path) / path.dot(path)
	if u <= 0 {
		return false
	}
	closest := j.start.plus(path.times(min(1, u)))
	delta := a.center.minus(closest)
	clearance := .78 * s.size
	if delta.norm() >= clearance {
		return false
	}
	normal := vec{path.y, -path.x}.times(1 / path.norm())
	if normal.dot(delta) < 0 {
		normal = normal.times(-1)
	}
	goal := closest.plus(normal.times(clearance))
	if !s.fits(goal, s.margin) {
		goal = closest.minus(normal.times(clearance))
		if !s.fits(goal, s.margin) {
			return false
		}
	}
	offset := goal.minus(a.center)
	step := min(1, dt*min(12, maxSpeed*s.scale/max(.01, offset.norm())))
	a.center = mix(a.center, goal, step)
	a.velocity, a.chasing = vec{}, true
	return true
}

func (p *Pair) follow(first *Placement, s scene, pose Pose, now float64) Pose {
	a := &p.other
	goal := s.secondSeat(first, a.center, !a.initialized)
	if !a.initialized {
		a.initialized, a.center, a.lastTime = true, goal, now
		a.phase = math.Mod(first.phase+.46, 1)
	}
	dt := min(.05, max(0, now-a.lastTime))
	a.lastTime = now
	from := a.center
	// The spot already includes the stopping distance. Use the same bounded
	// acceleration, speed cap and distance-driven footfalls as the first cat.
	seat := s
	seat.target, seat.stop = goal, 0
	if first.jump.name != "" && !first.jump.approaching {
		if !s.sidestep(a, first.jump, dt) {
			a.stop() // Watch from here rather than chasing into the landing.
		}
	} else {
		a.pursue(seat, dt, false)
	}
	pose = a.walk(seat, from, dt, pose)
	if pose.Name == "idle" {
		pose.Heading = s.target.minus(a.center).facing()
	} else if facesPointerSide(pose.Name) {
		pose.Heading = 3
		if a.center.x < s.target.x {
			pose.Heading = 1
		}
	}
	return pose
}

func available(pose Pose) bool {
	switch pose.Name {
	case "idle", "sit", "groom", "scratch", "watch", "knead", "yawn":
		return true
	}
	return false
}

func (p *Pair) Locate(a *Placement, m *Motion, pointer Point, screen Rect, side int32, pose Pose, gap, now float64, slim bool) (Point, Pose, Point, Pose) {
	size := float64(side)
	scale := a.Scale
	if scale <= 0 {
		scale = 1
	}
	s := scene{target: vec{float64(pointer.X), float64(pointer.Y)}, screen: screen, size: size, scale: scale, stop: .487*size + gap, margin: .40 * size}
	if !p.other.initialized || p.pointer != pointer || a.Held || p.activity != m.lastActivity {
		p.meet = nil
		p.pointer, p.activity = pointer, m.lastActivity
		p.rest.phase, p.restingAt = "", now+.74
		p.next = now + 2
	}
	other := p.observer(now)
	if p.meet != nil && (m.once || !available(pose) || !available(other) || p.meet.scene != s || p.meet.slim != slim) {
		p.meet = nil
		p.next = now + 2
	}
	// A nearby follower may still be making room after a stroll in a tight
	// corner. Let that step flow directly into the approach.
	nearby := p.other.center.minus(s.target).norm() < s.stop+1.35*size
	if p.meet == nil && now >= p.next && a.initialized && !a.chasing && !a.brake.active && a.jump.name == "" && nearby &&
		!m.once && !a.Held && available(pose) && available(other) {
		a.stroll.active = false
		p.meet = newMeeting(s, a.center, p.other.center, p.draw(a), slim)
	}
	if p.meet != nil {
		dt := min(.05, max(0, now-a.lastTime))
		// Pause both rest clocks, preserving their independent bags and naps.
		m.lastActivity += dt
		p.activity = m.lastActivity
		m.rest.start += dt
		m.rest.until += dt
		p.restingAt += dt
		p.rest.start += dt
		p.rest.until += dt
		var done bool
		pose, other, done = p.meet.sample(a, &p.other, now, dt)
		if done {
			p.meet, p.next = nil, now+4+3*a.randomUnit()
		}
		return origin(a.center, size), pose, origin(p.other.center, size), other
	}
	first, pose := a.Locate(m.Anchor(pointer), screen, side, pose, gap, now)
	// A solo stroll would cross the other cat's lane just as play starts.
	if p.next-now <= 2 {
		a.nextWalk = math.Inf(1)
	}
	other = p.follow(a, s, other, now)
	return first, pose, origin(p.other.center, size), other
}

// A meeting operates on the actual two centers. The participants keep their
// identities and can immediately resume chasing from any point of the scene.
type meeting struct {
	scene
	start             [2]vec
	middle            vec
	primaryLeft, slim bool
	action            interaction
	age               float64
}

func newMeeting(s scene, first, other vec, action interaction, slim bool) *meeting {
	m := &meeting{scene: s, start: [2]vec{first, other}, primaryLeft: first.x <= other.x, action: action, slim: slim}
	if !m.primaryLeft {
		m.start[0], m.start[1] = other, first
	}
	border := s.margin + .50*s.size
	m.middle.x = max(float64(s.screen.Left)+border, min(s.target.x, float64(s.screen.Right)-border))
	space := max(.66*s.size, math.Sqrt(max(0, s.stop*s.stop-math.Pow(.46*s.size, 2))))
	vertical := s.margin
	if action == swapSides {
		// Leave a complete passing lane on each side of the midpoint.
		space = max(space, 1.02*s.size)
		vertical += .44 * s.size
	}
	above, below := s.target.y-space, s.target.y+space
	// At a vertical edge only one cat has room to arc past the cursor.
	// Keep the other on its current side of the horizontal pointer axis.
	preferBelow := first.y+other.y > 2*s.target.y
	if s.target.x < float64(s.screen.Left)+border {
		preferBelow = m.start[0].y > s.target.y
	} else if s.target.x > float64(s.screen.Right)-border {
		preferBelow = m.start[1].y > s.target.y
	}
	m.middle.y = above
	if above < float64(s.screen.Top)+vertical || below <= float64(s.screen.Bottom)-vertical && preferBelow {
		m.middle.y = below
	}
	m.middle.y = max(float64(s.screen.Top)+vertical, min(m.middle.y, float64(s.screen.Bottom)-vertical))
	return m
}

func (m *meeting) sample(primary, other *Placement, now, dt float64) (Pose, Pose, bool) {
	const approach, retreat = .70, .57
	hold, width := 1.0, .680
	if m.slim {
		width = .630
	}
	switch m.action {
	case highFive:
		hold, width = .68, .79
	case swapSides:
		hold, width = 1.06, .92
	case rollOver:
		hold, width = .40+Clips["roll"].Duration, .91
	case conversation:
		hold, width = 1.05+Clips["meow"].Duration, 1
	}
	m.age += dt
	t := m.age - approach
	cats := [2]*Placement{primary, other}
	if !m.primaryLeft {
		cats[0], cats[1] = other, primary
	}
	var poses [2]Pose
	for i, a := range cats {
		sign := float64(2*i - 1)
		from := a.center
		at := m.middle.plus(vec{sign * width * .5 * m.size, 0})
		a.stop()
		a.nextWalk = math.Inf(1)
		a.lastTime, a.lastTarget, a.previous = now, m.target, Pose{Name: "idle"}
		pose := timedPose("idle", 4*i, m.age+float64(i))
		switch {
		case t < 0:
			u := smooth(m.age / approach)
			a.center = mix(m.start[i], at, u)
			if (m.start[i].y-m.target.y)*(at.y-m.target.y) < 0 {
				// Walk around the pointer instead of cutting across it.
				a.center.x += sign * .46 * m.size * 4 * u * (1 - u)
				a.center.x = max(float64(m.screen.Left)+m.margin, min(a.center.x, float64(m.screen.Right)-m.margin))
			}
			pose = a.walk(m.scene, from, dt, pose)
		case m.action == swapSides:
			// Pass on opposite half-ellipses. Keep each physical actor on
			// its own trajectory and turn back to face the other at the end.
			u := smooth((t - .09) / .84)
			angle := math.Pi * u
			a.center = m.middle.plus(vec{sign * .46 * m.size * math.Cos(angle), sign * .44 * m.size * math.Sin(angle)})
			if u >= 1 && a.center.minus(from).norm() < .0001 {
				pose.Heading = 4 * (1 - i)
			} else if u > 0 {
				a.chasing = true
				a.running = u > .09 && u < .91
				a.runAge, a.runCycles = 0, 0
				pose = a.walk(m.scene, from, dt, pose)
				a.stop()
			}
		case t < hold:
			a.center = at
			switch m.action {
			case highFive:
				// These are drawing poses only. The two contact windows overlap
				// at frames 4–5. No synthetic mouse events or pounces.
				age := t - .04 - .06*float64(i)
				action := [2]string{"left", "right"}[i]
				if age >= 0 && age < Clips[action].Duration {
					// Hold the leading paw until the other cat makes contact.
					duration := Clips[action].Duration
					if i == 0 && age > .48*duration {
						age = .48*duration + max(0, age-.60*duration)*1.3
					}
					pose = timedPose(action, 4*i, age)
				}
			case rollOver, conversation:
				// Playback is visual only. Never route these poses through
				// Motion.Meow or the system volume / sound handler.
				action, delay := "roll", .30
				if m.action == conversation {
					action, delay = "meow", .95
				}
				age := t - .05 - delay*float64(i)
				if age >= 0 && age < Clips[action].Duration {
					pose = timedPose(action, 4*i, age)
				}
			case nuzzle:
				// Touch noses, then a small shared nuzzle.
				a.center.y += .018 * m.size * math.Sin(2*math.Pi*t)
				a.center.x += sign * .012 * m.size * math.Pow(math.Sin(math.Pi*t), 2)
			}
		default:
			a.center = mix(at, m.middle.plus(vec{sign * .46 * m.size, 0}), smooth((t-hold)/retreat))
			pose = a.walk(m.scene, from, dt, pose)
			pose.Heading = 4 * i
		}
		poses[i] = pose
	}
	if !m.primaryLeft {
		poses[0], poses[1] = poses[1], poses[0]
	}
	return poses[0], poses[1], t >= hold+retreat
}
