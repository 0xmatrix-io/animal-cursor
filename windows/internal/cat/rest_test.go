package cat

import (
	"math"
	"testing"
)

func TestRestCycles(t *testing.T) {
	expected := map[string]Clip{
		"groom": {32, 2.8}, "scratch": {24, 2}, "watch": {32, 3.2},
		"knead": {32, 2.8}, "yawn": {24, 2.4},
	}
	first := map[string]bool{}
	for _, roll := range []float64{0, .21, .5, .61, .999999} {
		var m Motion
		count := 1 + int(5*roll)
		bag := map[string]bool{}
		m.rest.random = func() float64 { return roll }
		at := func(now float64) Pose {
			out := m.Sample(Point{}, 0, 1, now)
			if m.once {
				t.Fatal("rest should never simulate a user gesture", out)
			}
			return out
		}
		now, last := 0.0, ""
		want(t, at(0), "idle")
		for cycle := 0; cycle < 3; cycle++ {
			want(t, at(now+.001), "idle")
			want(t, at(now+2.999), "idle")
			start := at(now + 3.001)
			want(t, start, "sit")
			if start.Frame != 0 {
				t.Fatal("sit-down did not start at frame zero", start)
			}
			want(t, at(now+4.799), "sit")
			now += 4.8
			seen := map[string]bool{}
			for i := 0; i < count; i++ {
				action := at(now + .001)
				clip, ok := expected[action.Name]
				if !ok || seen[action.Name] || bag[action.Name] || action.Name == last || action.Frame != 0 || Clips[action.Name] != clip {
					t.Fatal("incorrect action, timing or shuffle", now, action, last, seen)
				}
				bag[action.Name] = true
				if len(bag) == 5 {
					clear(bag)
				}
				if cycle == 0 && i == 0 {
					first[action.Name] = true
				}
				last, seen[action.Name] = action.Name, true
				now += clip.Duration
				end := at(now - .001)
				if end.Name != last || end.Frame != clip.Frames-1 {
					t.Fatal("action ended early", end)
				}
				gap := 1.8 + 1.8*roll
				if i == count-1 {
					gap = 1.2
				}
				for _, pause := range []float64{.001, gap / 2, gap - .001} {
					pose := at(now + pause)
					if pose.Name != "sit" || pose.Frame != 15 {
						t.Fatal("kitten stood up between seated actions", pose, pause)
					}
				}
				now += gap
			}
			want(t, at(now+.001), "lie")
			now += .8
			want(t, at(now+.001), "sleep")
			now += 12 + 8*roll
			want(t, at(now-.001), "sleep")
			want(t, at(now+.001), "wake")
			now += .88
		}
	}
	if len(first) < 2 {
		t.Fatal("first action should vary")
	}
}

func TestInterruptKeepsRemainingRestActions(t *testing.T) {
	var m Motion
	roll := 0.0
	m.rest.random = func() float64 { return roll }
	point, now := Point{350, 200}, 0.0
	seen := map[string]bool{}
	want(t, m.Sample(point, 0, 1, now), "idle")
	for i := 0; i < 5; i++ {
		now += 5
		roll = float64(i) / 5
		pose := m.Sample(point, 0, 1, now)
		if seen[pose.Name] || len(m.rest.bag) != 4-i || m.rest.remaining != i {
			t.Fatal("lost shuffle progress", i, pose.Name, seen)
		}
		seen[pose.Name] = true
		now += .12
		switch i {
		case 0:
			point.X += 40
			want(t, m.Sample(point, 0, 1, now), "idle")
		case 1:
			want(t, m.Sample(point, 1, 1, now), "left")
			m.Sample(point, 0, 1, now+.02)
		case 2:
			m.Wheel(now, 120)
			want(t, m.Sample(point, 0, 1, now), "scrollUp")
		case 3:
			m.Resume()
			want(t, m.Sample(point, 0, 1, now), "idle")
		case 4:
			m.Meow(now)
			want(t, m.Sample(point, 0, 1, now), "meow")
		}
	}
}

func TestWakingDrawsANewCountButKeepsTheBag(t *testing.T) {
	var m Motion
	roll := 0.0
	m.rest.random = func() float64 { return roll }
	at := func(t float64) Pose { return m.Sample(Point{}, 0, 1, t) }
	at(0)
	first := at(4.801)
	if m.rest.remaining != 0 || len(m.rest.bag) != 4 {
		t.Fatal("expected just one action before first nap")
	}
	sleepAt := 4.8 + Clips[first.Name].Duration + 1.2 + .8
	want(t, at(sleepAt+.001), "sleep")
	next := m.rest.bag[0]
	roll = .99
	want(t, at(sleepAt+12+.001), "wake")
	second := at(sleepAt + 12 + .88 + 4.801)
	if second.Name != next || m.rest.remaining != 4 || len(m.rest.bag) != 3 {
		t.Fatal("next sitting should include five actions starting with the unused part of the bag", second, next)
	}
}

func TestRestLooksAtPointerWithoutWalking(t *testing.T) {
	for _, angle := range []float64{.1, math.Pi - .1} {
		a := atAngle(angle)
		target := Point{840, 540}
		a.Locate(target, screen, 82, neutral, 22, 0)
		initial := a.center
		side := 3
		if initial.x < float64(target.X) {
			side = 1
		}
		now := 3.0
		for _, name := range []string{"sit", "groom", "scratch", "watch", "knead", "yawn", "lie", "sleep", "wake"} {
			for frame := 0; frame < Clips[name].Frames; frame++ {
				now += Clips[name].Duration / float64(Clips[name].Frames)
				_, out := a.Locate(target, screen, 82, Pose{name, 6, frame}, 22, now)
				if out != (Pose{name, side, frame}) || a.center != initial || a.Animating() {
					t.Fatal("moved or changed direction during rest", angle, out)
				}
			}
		}
	}
}

func TestStrollEndsBeforeSitting(t *testing.T) {
	for _, roll := range []float64{0, .29, .30, .99} {
		a := Placement{random: func() float64 { return roll }}
		var m Motion
		var seated vec
		walked := false
		pt := Point{640, 450}
		for tick := 0; tick < 600; tick++ {
			now := float64(tick) / 60
			_, pose := a.Locate(pt, screen, 82, m.Sample(pt, 0, 1, now), 22, now)
			if pose.Name == "walk" {
				walked = true
			}
			if now >= 2.95 && a.Animating() {
				t.Fatal("late stroll", roll, now, pose)
			}
			if tick == 180 {
				want(t, pose, "sit")
				seated = a.center
			}
			if tick > 180 && seated != a.center {
				t.Fatal("walk interrupted seated action", roll, pose)
			}
		}
		if walked != (roll < .30) {
			t.Fatal("wrong stroll probability", roll, walked)
		}
	}
}
