package cat

import "math"

const driftTime = .30

type velocitySample struct {
	t float64
	v vec
}

type drift struct {
	history                          []velocitySample
	name                             string
	aim                              vec
	age, lateral, exponent, cooldown float64
	lastTurn                         string
	preferUntil                      float64
}

func (d *drift) cancel() {
	d.name = ""
	d.history = d.history[:0]
}

func (v vec) dot(w vec) float64   { return v.x*w.x + v.y*w.y }
func (v vec) cross(w vec) float64 { return v.x*w.y - v.y*w.x }

// Compare the new target against the last 150 ms of running. A fast curve
// accumulates several small changes, whereas an abrupt corner takes one tick.
func (a *Placement) prepareDrift(s scene, moved bool, now float64) {
	d := &a.drift
	offset := s.target.minus(a.center)
	distance := offset.norm()
	if !a.running || !a.chasing || distance <= s.stop || !s.fits(a.center, s.margin) {
		d.cancel()
		return
	}
	aim := offset.times(1 / distance)
	if d.name != "" {
		if d.aim.dot(aim) < -.5 {
			d.lastTurn = ""
			d.cancel()
		} else if d.age+1e-9 >= Clips[d.name].Duration {
			d.cancel()
		} else {
			d.aim = aim
		}
		return
	}
	speed := a.velocity.norm()
	if a.velocity.dot(aim) < -speed*math.Cos(25*math.Pi/180) {
		d.lastTurn = ""
		d.cancel()
		return
	}
	if now < d.cooldown || speed < 340*s.scale || now-a.lastTime > .15 {
		d.cancel()
		return
	}
	n := 0
	for _, sample := range d.history {
		if now-sample.t <= .15+1e-7 {
			d.history[n] = sample
			n++
		}
	}
	d.history = d.history[:n]
	if n == 0 || a.lastTime-d.history[n-1].t >= .004 {
		d.history = append(d.history, velocitySample{a.lastTime, a.velocity})
	}
	if !moved || distance-s.stop <= 55*s.scale {
		return
	}
	for _, sample := range d.history {
		v := sample.v
		angle := math.Atan2(v.cross(aim), v.dot(aim))
		if math.Abs(angle) < 35*math.Pi/180 || math.Abs(angle) > 155*math.Pi/180 {
			continue
		}
		// Windows Y grows downwards. A positive cross product means clockwise.
		d.name = "driftLeft"
		if angle > 0 {
			d.name = "driftRight"
		}
		sideSpeed := aim.cross(v) / s.scale
		d.lateral = math.Copysign(min(145, max(40, math.Abs(sideSpeed)*.168)), sideSpeed)
		d.exponent = max(1.3, sideSpeed*driftTime/d.lateral)
		d.aim, d.age, d.cooldown = aim, 0, now+.46
		d.lastTurn, d.preferUntil = d.name, now+1.2
		d.history = d.history[:0]
		return
	}
}

// Integrate only the old transverse velocity. Forward pursuit still aims at
// this frame's target. The final 100 ms let the body straighten while running.
func (a *Placement) driftStep(s scene, step vec, dt float64) vec {
	d := &a.drift
	if d.name == "" || d.age >= driftTime || dt <= 0 {
		return step
	}
	residual := func(t float64) float64 {
		return math.Pow(max(0, 1-t/driftTime), d.exponent)
	}
	amount := d.lateral * s.scale * (residual(d.age) - residual(d.age+dt))
	side := vec{-d.aim.y, d.aim.x}.times(amount)
	step = step.plus(side)
	// Limit the combined step, including diagonals. Restricting travel to
	// the remaining gap also keeps the segment outside the stopping circle.
	limit := min((a.velocity.norm()+acceleration*s.scale*dt)*dt, maxSpeed*s.scale*dt,
		s.target.minus(a.center).norm()-s.stop)
	if length := step.norm(); length > limit && length > 0 {
		step = step.times(limit / length)
	}
	end := a.center.plus(step)
	end.x = min(float64(s.screen.Right)-s.margin, max(float64(s.screen.Left)+s.margin, end.x))
	end.y = min(float64(s.screen.Bottom)-s.margin, max(float64(s.screen.Top)+s.margin, end.y))
	return end.minus(a.center)
}
