// Package cat holds the cross-platform animation timeline. All times are in
// monotonic seconds. Coordinates use the Windows orientation (positive Y down).
package cat

import (
	"math"
)

type Point struct{ X, Y int32 }
type Rect struct{ Left, Top, Right, Bottom int32 }

type Clip struct {
	Frames   int
	Duration float64
}

var Clips = map[string]Clip{
	"idle": {16, 2}, "walk": {16, .68}, "run": {12, .28}, "sit": {16, 1.6},
	"brake": {32, .72}, "brakeRight": {32, .72},
	"driftLeft": {16, .40}, "driftRight": {16, .40},
	"load": {20, 1.35}, "lie": {16, .8}, "sleep": {16, 2.5}, "wake": {16, .88},
	"left": {12, .5}, "right": {12, .5}, "both": {16, .66}, "fall": {32, 1.9},
	"purr": {40, 1.6}, "stretch": {24, 1.25}, "meow": {28, 1.2}, "roll": {16, .62},
	"scrollUp": {16, .58}, "scrollDown": {16, .58},
	"groom": {32, 2.8}, "scratch": {24, 2}, "watch": {32, 3.2},
	"knead": {32, 2.8}, "yawn": {24, 2.4},
}

type Pose struct {
	Name           string
	Heading, Frame int
}

type turn struct{ at, length, unitX, unitY float64 }
type motionHistory struct {
	pivot, peak                Point
	turns                      []turn
	cooldown, path, pathToPeak float64
}

func (s *motionHistory) reset(p Point) {
	s.pivot, s.peak = p, p
	s.path, s.pathToPeak = 0, 0
	s.turns = s.turns[:0]
}

func (s *motionHistory) sample(previous, p Point, scale, t float64) string {
	if t < s.cooldown {
		s.reset(p)
		return ""
	}
	// Keep the farthest point in the current sweep. A smooth reversal may
	// contain many tiny steps before it has visibly changed direction.
	s.path += math.Hypot(float64(p.X-previous.X), float64(p.Y-previous.Y))
	dx, dy := float64(s.peak.X-s.pivot.X), float64(s.peak.Y-s.pivot.Y)
	length := math.Hypot(dx, dy)
	current := math.Hypot(float64(p.X-s.pivot.X), float64(p.Y-s.pivot.Y))
	if current >= length {
		s.peak, s.pathToPeak = p, s.path
		return ""
	}
	if length < 17*scale {
		return ""
	}
	ux, uy := dx/length, dy/length
	rx, ry := float64(s.peak.X-p.X), float64(s.peak.Y-p.Y)
	retreat := rx*ux + ry*uy
	if retreat < 5*scale {
		return ""
	}
	// Reject curved sweeps and tangential departures, notably circles.
	// This compares a complete stroke to the return path, not two adjacent
	// velocity samples on either side of the turning point.
	if length < .74*s.pathToPeak || math.Abs(rx*uy-ry*ux) > retreat*.7+5*scale {
		s.reset(p)
		return ""
	}
	for len(s.turns) > 0 && t-s.turns[0].at > .85 {
		s.turns = s.turns[1:]
	}
	if n := len(s.turns); n > 0 {
		last, first := s.turns[n-1], s.turns[0]
		if last.unitX*ux+last.unitY*uy > -.75 || math.Abs(first.unitX*ux+first.unitY*uy) < .75 {
			s.turns = s.turns[:0]
		}
	}
	s.turns = append(s.turns, turn{t, min(240, length/scale), ux, uy})
	s.pivot, s.peak = s.peak, p
	s.path, s.pathToPeak = math.Hypot(rx, ry), math.Hypot(rx, ry)
	sum := 0.0
	for _, r := range s.turns {
		sum += r.length
	}
	if len(s.turns) >= 3 && sum > 160 {
		s.cooldown = t + Clips["fall"].Duration
		return "fall"
	}
	if len(s.turns) >= 2 && sum >= 50 {
		return "purr"
	}
	return ""
}

// Motion recognizes gestures. The kitten’s independent displacement, not the
// pointer velocity, drives walking and running in Placement.
type Motion struct {
	lastWheel                     float64
	initialized, once, drag       bool
	last, origin                  Point
	lastActivity, lastMove, start float64
	heading, buttons              int
	clip                          string
	shake                         motionHistory
	rest                          restRoutine
}

// Resume starts with a fresh pointer sample while preserving the shuffle.
func (m *Motion) Resume() {
	m.rest.phase = ""
	*m = Motion{rest: m.rest}
}

func (m *Motion) transition(name string, t float64) {
	if m.clip != name {
		m.clip = name
		m.start = t
	}
}
func (m *Motion) play(name string, t float64) {
	m.rest.phase = ""
	m.clip, m.start, m.once, m.lastActivity = name, t, true, t
}
func isStrike(name string) bool {
	return name == "left" || name == "right" || name == "both"
}

// Keep the strike on its original pixel even after the button comes up.
func (m *Motion) Anchor(pointer Point) Point {
	if m.once && isStrike(m.clip) {
		return m.origin
	}
	return pointer
}

func (m *Motion) Press(mask int, p Point, t float64) {
	m.origin, m.drag = p, false
	m.shake.reset(p)
	name := "left"
	if mask&4 != 0 || mask&3 == 3 {
		name = "both"
	} else if mask&2 != 0 {
		name = "right"
	}
	m.buttons |= mask
	m.play(name, t)
}
func isScroll(name string) bool { return name == "scrollUp" || name == "scrollDown" }

func (m *Motion) Wheel(t float64, delta int16) {
	if delta == 0 || m.buttons != 0 || m.drag || m.clip == "meow" || m.clip == "fall" || isStrike(m.clip) {
		return
	}
	action := "scrollDown"
	if delta > 0 {
		action = "scrollUp"
	}
	if m.clip != action || t-m.start >= Clips[action].Duration && t-m.lastWheel > .12 {
		m.play(action, t)
	}
	m.lastWheel, m.lastActivity = t, t
}
func (m *Motion) Meow(t float64) {
	if m.clip != "meow" || t-m.start >= .75 {
		m.play("meow", t)
	}
}
func (m *Motion) Load(t float64) { m.play("load", t) }

func (m *Motion) Sample(p Point, buttons int, scale, t float64) Pose {
	if !m.initialized {
		m.initialized = true
		m.last = p
		m.lastActivity = t
		m.lastMove = -10

		m.heading = 3
		m.shake.reset(p)
		if !m.once {
			m.transition("idle", t)
		}
	}
	if buttons&^m.buttons != 0 {
		m.Press(buttons, p, t)
	}
	if buttons == 0 {
		m.drag = false
	}
	if math.Hypot(float64(p.X-m.origin.X), float64(p.Y-m.origin.Y)) > 5*scale {
		if buttons != 0 {
			m.drag = true
		} else if m.once && isStrike(m.clip) {
			m.once = false
			m.shake.reset(p)
		}
	}
	if buttons != 0 {
		m.lastActivity = t
		m.rest.phase = ""
	}
	dx, dy := float64(p.X-m.last.X), float64(p.Y-m.last.Y)
	distance := math.Hypot(dx, dy) / scale

	if distance > 0 {
		m.rest.phase = ""
		// Actual pointer travel takes precedence over a wheel gesture.
		if isScroll(m.clip) {
			m.once = false
		}
		sleeping := m.clip == "sleep" || m.clip == "lie"
		if !m.once || m.drag {
			m.heading = (int(math.Round(math.Atan2(dy, dx)*4/math.Pi)) + 8) % 8
		}
		canShake := buttons == 0 && (!m.once || m.clip == "wake" || m.clip == "purr")
		reaction := ""
		if !canShake || distance > 450 {
			m.shake.reset(p)
		} else {
			if t-m.lastMove > .34 {
				m.shake.reset(m.last)
			}
			reaction = m.shake.sample(m.last, p, scale, t)
		}
		if reaction == "fall" || reaction == "purr" && m.clip != "purr" {
			m.play(reaction, t)
		} else if sleeping {
			m.play("wake", t)
		}
		m.lastMove, m.lastActivity = t, t
	}
	m.last, m.buttons = p, buttons
	if m.once && t-m.start >= Clips[m.clip].Duration {
		if isScroll(m.clip) && t-m.lastWheel <= .12 {
			// Continued notches advance a single cycle instead of replaying frame zero.
			m.start = t - math.Mod(t-m.start, Clips[m.clip].Duration)
		} else {
			m.once = false
		}
	}
	if m.drag && (m.clip != "meow" || !m.once) {
		m.once = false
		m.transition("stretch", t)
		// Frames 9–15 hold the cats' stretch or the dogs' play bow. The
		// outer frames stand back up and must not repeat during a drag.
		return Pose{"stretch", m.heading, 12 + int(math.Round(math.Sin((t-m.start)*6)*3))}
	}
	if !m.once {
		if t-m.lastActivity < 3 {
			m.transition("idle", t)
		} else {
			m.clip, m.start = m.rest.sample(t, m.lastActivity)
		}
	}
	gaze := m.heading
	switch m.clip {
	case "meow", "fall":
		gaze = 2
	case "purr", "load":
		gaze = 3
	default:
		if facesPointerSide(m.clip) {
			gaze = 3
		}
	}
	seq := Clips[m.clip]
	f := int(max(0, t-m.start) * float64(seq.Frames) / seq.Duration)
	if m.clip == "sit" && f >= seq.Frames {
		f = seq.Frames - 1
	}
	return Pose{m.clip, gaze, f % seq.Frames}
}

// FollowDistance returns a radial gap in physical pixels for a DPI-aware window.
func FollowDistance(index int, scale float64) float64 {
	switch index {
	case 0:
		return 7 * scale
	case 2:
		return 40 * scale
	default:
		return 22 * scale
	}
}
