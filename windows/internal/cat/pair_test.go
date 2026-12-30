package cat

import (
	"math"
	"testing"
)

type doubleScene struct {
	primary Placement
	motion  Motion
	pair    Pair
	mouse   Point
	bounds  Rect
	side    int32
	gap     float64
	slim    bool
}

func doubleAt(p Point, angle float64) *doubleScene {
	r := &doubleScene{primary: atAngle(angle), mouse: p, bounds: screen, side: 82, gap: 22}
	r.primary.Scale = 1
	r.motion.rest.random = func() float64 { return .75 }
	r.pair.rest.random = func() float64 { return .61 }
	return r
}

func (r *doubleScene) tick(t float64, buttons int) (Pose, Pose) {
	a := &r.primary
	a.Held = buttons != 0
	pose := r.motion.Sample(r.mouse, buttons, a.Scale, t)
	_, first, _, other := r.pair.Locate(a, &r.motion, r.mouse, r.bounds, r.side, pose, r.gap, t, r.slim)
	return first, other
}

func TestPairIdleAndPaws(t *testing.T) {
	for _, slim := range []bool{false, true} {
		for _, angle := range []float64{math.Pi, 1.95 * math.Pi} {
			r := doubleAt(Point{600, 400}, angle)
			r.slim = slim
			r.pair.bag = []interaction{nuzzle, highFive}
			firstLeft := angle == math.Pi
			var nose, paws, atRest, staggered bool
			var started, finished int
			for i := 0; i < 60*15 && finished < 2; i++ {
				now := float64(i) / 60
				wasMeeting := r.pair.meet != nil
				left, right := r.tick(now, 0)
				lc, rc := r.primary.center, r.pair.other.center
				if !firstLeft {
					left, right = right, left
					lc, rc = rc, lc
				}
				if i == 0 && (left.Frame == right.Frame || lc.x >= rc.x) {
					t.Fatal("missing idle offset or identities", left, right, lc, rc)
				}
				if i > 0 && (isStrike(left.Name) || isStrike(right.Name)) && r.pair.meet == nil {
					t.Fatal("synthetic gesture leaked")
				}
				if r.pair.meet == nil {
					if wasMeeting {
						if math.Abs((rc.x-lc.x)/82-.92) > .001 {
							t.Fatal("bad exit", lc, rc)
						}
						if r.pair.next-now < 4 || r.pair.next-now > 7 {
							t.Fatal("wrong meeting interval", r.pair.next-now)
						}
						finished++
					}
					staggered = staggered || left.Name == "sit" && right.Name == "idle" || left.Name == "idle" && right.Name == "sit"
					continue
				}
				if !wasMeeting {
					started++
					if started == 1 && (now < 2 || now > 2.02) {
						t.Fatal("wrong first meeting time", now)
					}
				}
				m := r.pair.meet
				if lc.x > rc.x || m.primaryLeft != firstLeft {
					t.Fatal("swapped identities", now, lc, rc)
				}
				if r.primary.jump.name != "" || r.motion.once || r.motion.buttons != 0 || r.motion.Anchor(r.mouse) != r.mouse {
					t.Fatal("meeting generated real input", now)
				}
				if m.age < .70 {
					continue
				}
				if math.Abs(lc.y-rc.y) > .001 || left.Heading != 0 || right.Heading != 4 || math.Abs(lc.y-400) < .60*82 {
					t.Fatal("bad facing or pointer obscured", now, left, right, lc, rc)
				}
				if m.action == nuzzle && m.age < 1.69 {
					want := .680
					if slim {
						want = .630
					}
					if sep := (rc.x - lc.x) / 82; sep < want-.001 || sep > want+.025 || left.Name != "idle" || right.Name != "idle" {
						t.Fatal("bad nuzzle", sep, left, right)
					}
					nose = true
				}
				if m.action == highFive && left.Name == "left" && right.Name == "right" && left.Frame >= 4 && left.Frame <= 5 && right.Frame >= 4 && right.Frame <= 5 {
					if math.Abs((rc.x-lc.x)/82-.79) > .001 {
						t.Fatal("paws don't reach", lc, rc)
					}
					paws = true
				}
				if finished >= 1 {
					atRest = true
				}
			}
			if !nose || !paws || !atRest || !staggered || finished < 2 {
				t.Fatal("incomplete interaction", started, finished, nose, paws, staggered)
			}
		}
	}
}

func TestPairBoundsAndDPI(t *testing.T) {
	for _, mouse := range []Point{{-1920, -120}, {-1, -120}, {-1, 959}, {-1920, 959}, {-1910, 420}, {-945, 953}, {-875, 370}} {
		for _, angle := range []float64{0, 1.5, math.Pi, 4.8, 5.8} {
			r := doubleAt(mouse, angle)
			r.bounds = Rect{-1920, -120, 0, 960}
			r.side, r.gap, r.primary.Scale = 164, 44, 2
			started := false
			for i := 0; i < 60*6; i++ {
				first, second := r.primary.center, r.pair.other.center
				r.tick(float64(i)/60, 0)
				a, b := r.primary.center, r.pair.other.center
				if i > 0 && max(a.minus(first).norm(), b.minus(second).norm()) > maxSpeed*2/60+.01 {
					t.Fatal("position jumped", mouse, angle, i, a, b, first, second)
				}
				s := scene{screen: r.bounds}
				if !s.fits(a, .37*164) || !s.fits(b, .37*164) {
					t.Fatal("cat outside display", mouse, angle, i, a, b)
				}
				if i == 0 && a.minus(b).norm() < .8*164 {
					t.Fatal("overlap when enabled", mouse, angle, a, b)
				}
				if m := r.pair.meet; m != nil {
					started = true
					if a.minus(b).norm() < .49*164 || min(a.minus(m.target).norm(), b.minus(m.target).norm()) < .38*164 {
						t.Fatal("occlusion", mouse, angle, i, a, b)
					}
				}
			}
			if !started {
				t.Fatal("no meeting at edge", mouse, angle, r.primary, r.pair)
			}
		}
	}
}

func TestPairHandsBackToUser(t *testing.T) {
	for _, event := range []string{"left", "right", "both", "scrollUp", "move", "meow"} {
		r := doubleAt(Point{820, 540}, math.Pi)
		r.pair.bag = []interaction{highFive}
		for i := 0; i < 175; i++ {
			r.tick(float64(i)/60, 0)
		}
		if r.pair.meet == nil {
			t.Fatal("not interacting")
		}
		before, other := r.primary.center, r.pair.other.center
		buttons := 0
		now := 175.0 / 60
		switch event {
		case "scrollUp":
			r.motion.Wheel(now, 120)
		case "move":
			r.mouse.X += 450
		case "meow":
			r.motion.Meow(now)
		default:
			buttons = map[string]int{"left": 1, "right": 2, "both": 4}[event]
		}
		first, second := r.tick(now, buttons)
		if r.pair.meet != nil || isStrike(second.Name) || second.Name == "meow" || (event != "move" && first.Name != event) {
			t.Fatal("user did not take precedence", event, first, second)
		}
		if max(before.minus(r.primary.center).norm(), other.minus(r.pair.other.center).norm()) > maxSpeed/60+.01 {
			t.Fatal("position jumped on interruption", event)
		}
		if buttons != 0 {
			for i := 1; i <= 14; i++ {
				first, second = r.tick(now+float64(i)/60, 0)
				if isStrike(second.Name) {
					t.Fatal("second cat struck too", event)
				}
			}
			tip := pawTips[first.Heading]
			actual := r.primary.center.plus(vec{float64(tip.X - 80), float64(tip.Y - 80)}.times(82.0 / 160))
			if actual.minus(vec{820, 540}).norm() > .1 {
				t.Fatal("missed click", event, first, actual)
			}
		}
	}
}

func TestPairPursuitAndRest(t *testing.T) {
	r := doubleAt(Point{240, 500}, math.Pi)
	r.tick(0, 0)
	r.mouse.X = 1640
	ran, independent, stopped := false, false, false
	for i := 1; i < 145; i++ {
		last := r.pair.other.center
		first, second := r.tick(float64(i)/60, 0)
		if d := last.minus(r.pair.other.center).norm(); d > maxSpeed/60+.001 {
			t.Fatal("second cat teleported", d)
		}
		if first.Name == "run" && second.Name == "run" {
			ran = true
			independent = independent || first.Frame != second.Frame
		}
		if i > 110 && !r.pair.Animating() && !r.primary.Animating() && r.pair.other.center.minus(r.primary.center).norm() > .75*82 {
			stopped = true
		}
	}
	if !ran || !independent || !stopped {
		t.Fatal("bad pursuit", ran, independent, stopped, r.primary.center, r.pair.other.center)
	}
	r.motion.rest.random = func() float64 { return 0 }
	r.pair.rest.random = func() float64 { return .2 }
	slept := false
	for i := 145; i < 60*60; i++ {
		first, second := r.tick(float64(i)/60, 0)
		if r.motion.clip == "sleep" || r.pair.Sleeping() {
			slept = true
			if r.pair.meet != nil || first.Name != "sleep" && second.Name != "sleep" {
				t.Fatal("interrupted sleep", i, first, second)
			}
		}
	}
	if !slept {
		t.Fatal("no naps")
	}
}

func TestPairApproachClearance(t *testing.T) {
	for _, mouse := range []Point{{0, 0}, {10, 1019}, {80, 33}, {137, 1025}, {400, 500}, {40, 420}, {1850, 700}, {1919, 1079}} {
		for _, gap := range []float64{7, 22, 40} {
			for j := 0; j < 32; j++ {
				r := doubleAt(mouse, float64(j)*fullTurn/32)
				r.gap = gap
				seen := false
				for i := 0; i < 230; i++ {
					r.tick(float64(i)/60, 0)
					if m := r.pair.meet; m != nil {
						seen = true
						a, b := r.primary.center, r.pair.other.center
						if a.minus(b).norm() < .45*82 || min(a.minus(m.target).norm(), b.minus(m.target).norm()) < .36*82 {
							t.Fatal("obscured", mouse, gap, j, i, a, b)
						}
					}
				}
				if !seen {
					t.Fatal("missed", mouse, gap, j, r.primary.center, r.pair.other.center)
				}
			}
		}
	}
}

func TestPairShuffleSurvivesInput(t *testing.T) {
	r := doubleAt(Point{700, 400}, math.Pi)
	var previous interaction
	seen := map[interaction]bool{}
	frame := 0
	for i := 0; i < 15; i++ {
		if i%5 == 0 {
			clear(seen)
		}
		for stop := frame + 150; r.pair.meet == nil && frame < stop; frame++ {
			r.tick(float64(frame)/60, 0)
		}
		if r.pair.meet == nil {
			t.Fatal("missed meeting", i)
		}
		action := r.pair.meet.action
		if i == 0 && action != nuzzle || action == previous || seen[action] {
			t.Fatal("bad shuffle", i, action, previous, seen)
		}
		seen[action], previous = true, action
		a, b := r.primary.center, r.pair.other.center
		r.tick(float64(frame)/60, 1)
		if r.pair.meet != nil || max(a.minus(r.primary.center).norm(), b.minus(r.pair.other.center).norm()) > maxSpeed/60+.001 {
			t.Fatal("jump on interruption", action)
		}
		frame++
	}
}

func TestPairVisualReplies(t *testing.T) {
	for _, c := range []struct {
		action      interaction
		clip        string
		delay, span float64
	}{{rollOver, "roll", .30, .91}, {conversation, "meow", .95, 1}} {
		r := doubleAt(Point{600, 420}, math.Pi)
		r.pair.bag = []interaction{c.action}
		var start [2]float64
		var seen [2]int
		for i := 0; i < 6*60; i++ {
			now := float64(i) / 60
			a, b := r.tick(now, 0)
			if r.motion.once || r.motion.clip == c.clip {
				t.Fatal("visual reply leaked into real gestures")
			}
			for side, pose := range []Pose{a, b} {
				if pose.Name != c.clip {
					continue
				}
				if start[side] == 0 {
					start[side] = now
				}
				seen[side] |= 1 << pose.Frame
				if pose.Heading != side*4 || math.Abs(r.pair.other.center.x-r.primary.center.x-c.span*82) > .01 {
					t.Fatal("wrong spacing", c, pose)
				}
			}
		}
		want := 1<<Clips[c.clip].Frames - 1
		if math.Abs(start[1]-start[0]-c.delay) > .018 || seen[0] != want || seen[1] != want {
			t.Fatal("missing reply", c, start, seen)
		}
	}
}

func TestPairCrossing(t *testing.T) {
	for _, mouse := range []Point{{600, 400}, {0, 0}, {1919, 1079}, {10, 555}, {760, 1040}} {
		for _, angle := range []float64{math.Pi, 1.95 * math.Pi} {
			r := doubleAt(mouse, angle)
			r.pair.bag = []interaction{swapSides}
			var firstLeft, passed, ran, looked bool
			for i := 0; i < 310; i++ {
				before := [2]vec{r.primary.center, r.pair.other.center}
				first, other := r.tick(float64(i)/60, 0)
				m := r.pair.meet
				if m == nil {
					continue
				}
				if m.age < .7 {
					firstLeft = m.primaryLeft
					continue
				}
				a, b := r.primary.center, r.pair.other.center
				if min(a.minus(m.target).norm(), b.minus(m.target).norm()) < .55*82 || a.minus(b).norm() < .87*82 || !m.fits(a, m.margin-.01) || !m.fits(b, m.margin-.01) {
					t.Fatal("unsafe crossing", mouse, a, b)
				}
				if math.Abs(a.x-b.x) < .1*82 && math.Abs(a.y-b.y) > .85*82 {
					passed = true
				}
				for j, c := range []vec{a, b} {
					d := c.minus(before[j])
					pose := []Pose{first, other}[j]
					if d.norm() > .05 && pose.Heading != d.facing() {
						t.Fatal("wrong gait direction", pose, d)
					}
					if pose.Name == "run" {
						ran = true
					}
				}
				if m.age > 1.7 {
					if firstLeft != (a.x > b.x) || first.Heading != b.minus(a).facing() || other.Heading != a.minus(b).facing() {
						t.Fatal("lost identity or gaze", first, other, a, b)
					}
					looked = true
				}
			}
			if !passed || !ran || !looked {
				t.Fatal("incomplete crossing", passed, ran, looked)
			}
		}
	}
}

func TestPairSchedulePausesSoloActions(t *testing.T) {
	r := doubleAt(Point{600, 400}, math.Pi)
	r.motion.rest.random = func() float64 { return .99 }
	r.pair.rest.random = func() float64 { return .99 }
	var starts int
	var ended float64
	var sawSolo, paused bool
	for i := 0; i < 30*60; i++ {
		now := float64(i) / 60
		last := r.pair.meet
		r.tick(now, 0)
		if r.pair.meet != nil {
			if last == nil {
				starts++
				if ended > 0 && (now-ended < 4 || now-ended > 7.02) {
					t.Fatal("solo activity starved play", now-ended)
				}
			}
			if r.motion.rest.phase != "" && r.motion.rest.phase != "sit" && r.motion.rest.phase != "pause" {
				paused = true
			}
		} else {
			if last != nil {
				ended = now
			}
			if r.motion.rest.phase != "" {
				sawSolo = true
			}
		}
	}
	if starts < 4 || !sawSolo || !paused {
		t.Fatal("missing alternating activities", starts, sawSolo, paused)
	}
}

func TestPairBreakDuringPass(t *testing.T) {
	for _, angle := range []float64{math.Pi, 1.95 * math.Pi} {
		for _, button := range []int{0, 1, 2, 4} {
			r := doubleAt(Point{820, 500}, angle)
			r.pair.bag = []interaction{swapSides}
			for i := 0; i < 192; i++ {
				r.tick(float64(i)/60, 0)
			}
			if r.pair.meet == nil {
				t.Fatal("missing pass")
			}
			if button == 0 {
				r.mouse.X += 120
			}
			for i := 192; i < 215; i++ {
				a, b := r.primary.center, r.pair.other.center
				_, second := r.tick(float64(i)/60, button)
				c, d := r.primary.center, r.pair.other.center
				if r.pair.meet != nil || isStrike(second.Name) || max(a.minus(c).norm(), b.minus(d).norm()) > maxSpeed/60+.01 {
					t.Fatal("did not hand off cleanly", angle, button, i, c, d)
				}
				if c.minus(d).norm() < .44*82 {
					t.Fatal("overlap after interruption", angle, button, i, c, d)
				}
			}
		}
	}
}
