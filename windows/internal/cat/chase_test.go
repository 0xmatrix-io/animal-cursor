package cat

import (
	"math"
	"testing"
)

var screen = Rect{0, 0, 1920, 1080}
var neutral = Pose{"idle", 3, 0}

func TestChaseStopsAfterStationaryPointer(t *testing.T) {
	for _, scale := range []float64{1, 1.5, 2} {
		for _, distance := range []int{0, 1, 2} {
			a := atAngle(math.Pi)
			a.Scale = scale
			side := int32(82 * scale)
			gap := FollowDistance(distance, scale)
			radius := .487*float64(side) + gap
			a.Locate(Point{350, 540}, screen, side, neutral, gap, 0)
			goal := Point{1590, 540}
			before := a.center
			fast, braked := false, false
			maxV := 0.0
			for i := 1; i <= 225; i++ {
				previous := a.center
				velocity := a.velocity.norm()
				_, pose := a.Locate(goal, screen, side, neutral, gap, float64(i)/60)
				dx := a.center.x - previous.x
				if dx < 0 || dx > 1150*scale/60+.001 {
					t.Fatal("pointer jumped; cat must not teleport", i, dx)
				}
				if a.velocity.norm() > velocity+5200*scale/60+.001 {
					t.Fatal("excessive acceleration", i)
				}
				maxV = max(maxV, a.velocity.norm())
				if pose.Name == "run" {
					fast = true
				}
				if pose.Name == "walk" && fast {
					t.Fatal("walk interrupted run-to-brake transition")
				}
				if braking(pose.Name) {
					braked = true
				}
				if i == 2 && a.center.x <= before.x {
					t.Fatal("did not chase after pointer stopped")
				}
				if pose.Heading != 0 {
					t.Fatalf("did not look at pointer %+v", pose)
				}
			}
			if !fast || !braked || a.Animating() || maxV > 1150*scale+.001 || math.Abs(1590-a.center.x-radius) > .51*scale {
				t.Fatalf("chase failed: fast %v brake %v pos %+v wanted %.1f", fast, braked, a.center, 1590-radius)
			}
		}
	}
}

func TestChaseReversesAndClampsLongFrames(t *testing.T) {
	a := atAngle(.5)
	a.Locate(Point{920, 540}, screen, 82, neutral, 22, 0)
	for i := 1; i <= 22; i++ {
		a.Locate(Point{1800, 540}, screen, 82, neutral, 22, float64(i)*.016)
	}
	previous := a.center
	_, pose := a.Locate(Point{100, 540}, screen, 82, neutral, 22, .37)
	if a.center.x >= previous.x || pose.Heading != 4 {
		t.Fatal("did not reverse toward cursor", pose, previous, a.center)
	}
	previous = a.center
	a.Locate(Point{150, 540}, screen, 82, neutral, 22, 19)
	if a.center.minus(previous).norm() > 1150*.05+.01 {
		t.Fatal("long tick caused teleport")
	}
}

func TestApproachingPointerDoesNotPushCat(t *testing.T) {
	for d := 0; d < 8; d++ {
		a := atAngle(float64(d) * math.Pi / 4)
		a.Locate(Point{960, 540}, screen, 82, neutral, 22, 0)
		initial := a.center
		for i := 0; i <= 100; i++ {
			offset := polar(float64(i)*.25, 60*float64(100-i)/100)
			p := Point{int32(math.Round(initial.x + offset.x)), int32(math.Round(initial.y + offset.y))}
			_, pose := a.Locate(p, screen, 82, neutral, 22, float64(i+1)/60)
			if a.center != initial || a.Animating() || pose.Name != "idle" {
				t.Fatal("cat moved away from approaching pointer", d, i, pose)
			}
			if offset.norm() > 2 && pose.Heading != (vec{float64(p.X), float64(p.Y)}.minus(a.center).facing()) {
				t.Fatal("not facing pointer")
			}
		}
	}
}

func TestChaseDeadbandAndDistanceGait(t *testing.T) {
	a := atAngle(math.Pi)
	a.Locate(Point{500, 300}, screen, 82, neutral, 22, 0)
	initial := a.center
	a.Locate(Point{503, 300}, screen, 82, neutral, 22, .016)
	if a.Animating() || a.center != initial {
		t.Fatal("ignored four-point deadband")
	}
	_, p := a.Locate(Point{506, 300}, screen, 82, neutral, 22, .032)
	want(t, p, "walk")
	travel := a.center.minus(initial).norm()
	if math.Abs(a.phase-travel/(82*.57)) > 1e-6 {
		t.Fatal("stride did not match actual displacement", travel, a.phase)
	}
	prior := a.phase
	a.Locate(Point{506, 300}, screen, 82, neutral, 22, .032)
	if a.phase != prior {
		t.Fatal("feet moved while stationary")
	}
}

func TestOrdinaryTrackingStaysAtWalk(t *testing.T) {
	for _, step := range []int32{1, 2, 3} {
		a := atAngle(math.Pi)
		p := Point{320, 420}
		a.Locate(p, screen, 82, neutral, 22, 0)
		for tick := 1; tick <= 120; tick++ {
			p.X += step
			prev, phase := a.center, a.phase
			_, out := a.Locate(p, screen, 82, neutral, 22, float64(tick)/60)
			travel := a.center.minus(prev).norm()
			if travel == 0 {
				want(t, out, "idle")
				continue
			}
			want(t, out, "walk")
			wantStep := min(travel/(82*.57), 2.25/60)
			if math.Abs(math.Mod(1+a.phase-phase, 1)-wantStep) > 1e-8 {
				t.Fatal("walk stride or cadence changed", step, tick, a.phase, phase)
			}
		}
	}
}

func TestShortFlickShowsFullRun(t *testing.T) {
	if Clips["run"] != (Clip{12, .28}) {
		t.Fatal("run clip", Clips["run"])
	}
	for _, scale := range []float64{1, 1.5, 2} {
		for _, distance := range []float64{120, 160, 200} {
			for _, fps := range []float64{30, 60, 120} {
				a := atAngle(math.Pi)
				a.Scale = scale
				p := Point{320, 420}
				n := int32(82 * scale)
				a.Locate(p, screen, n, neutral, 22*scale, 0)
				p.X += int32(distance * scale)
				seen := map[int]bool{}
				var duration, cycles float64
				for i := 1; i <= int(fps*1.5); i++ {
					previous, phase := a.center, a.phase
					_, out := a.Locate(p, screen, n, neutral, 22*scale, float64(i)/fps)
					if i == 1 {
						want(t, out, "run")
					}
					if out.Name != "run" {
						continue
					}
					if previous == a.center {
						t.Fatal("stationary run", distance, fps, i)
					}
					advance := math.Mod(1+a.phase-phase, 1)
					if advance > 4.2/fps+1e-8 {
						t.Fatal("run too fast", advance, fps)
					}
					cycles += advance
					duration += 1 / fps
					seen[out.Frame] = true
				}
				if duration < .26 || cycles < 1 || len(seen) < 8 || a.Animating() {
					t.Fatalf("flick %.0f at %g Hz, DPI x%g: %.3fs %.3f cycles, %d distinct poses", distance, fps, scale, duration, cycles, len(seen))
				}
			}
		}
	}
}

func TestWakeRunsImmediatelyAndShakeStillOverrides(t *testing.T) {
	m := longRest()
	a := atAngle(math.Pi)
	show := func(p Point, now float64) Pose {
		pose := m.Sample(p, 0, 1, now)
		_, out := a.Locate(p, screen, 82, pose, 22, now)
		return out
	}
	p := Point{340, 420}
	show(p, 0)
	want(t, show(p, firstNap), "sleep")
	p.X += 160
	want(t, show(p, firstNap+.05), "run")
	for i := 1; i < 60; i++ {
		if got := show(p, firstNap+.05+float64(i)/60); got.Name == "wake" {
			t.Fatal("wake resumed after pursuit", got)
		}
	}
	for i := 1; i <= 4; i++ {
		p.X = 500 + int32(i%2)*155
		pose := show(p, firstNap+1.1+.08*float64(i))
		switch i {
		case 1:
			want(t, pose, "run")
		case 3:
			want(t, pose, "purr")
		case 4:
			want(t, pose, "fall")
			if pose.Heading != 2 || a.Animating() {
				t.Fatal("chasing during dizzy reaction", pose)
			}
		}
	}
}

func TestEdgesAndMultipleDisplays(t *testing.T) {
	for _, scale := range []float64{1, 1.5, 2} {
		a := atAngle(0)
		a.Scale = scale
		n := int32(114 * scale)
		gap := FollowDistance(0, scale)
		for _, rect := range []Rect{screen, {-1440, -320, 0, 625}} {
			for _, p := range []Point{{rect.Left, rect.Top}, {rect.Right - 1, rect.Top}, {rect.Right - 1, rect.Bottom - 1}, {rect.Left, rect.Bottom - 1}} {
				for i := 0; i < 240; i++ {
					prev, started := a.center, a.initialized
					a.Locate(p, rect, n, neutral, gap, a.lastTime+1.0/60)
					if started && a.center.minus(prev).norm() > maxSpeed*scale/60+.001 {
						t.Fatal("monitor edge teleported kitten")
					}
				}
				safe := float64(n) * .37
				if a.center.x < float64(rect.Left)+safe || a.center.x > float64(rect.Right)-safe || a.center.y < float64(rect.Top)+safe || a.center.y > float64(rect.Bottom)-safe {
					t.Fatalf("stopped outside safe area %v %v %v", p, rect, a.center)
				}
			}
		}
	}
}

func TestPounceHitsAndLands(t *testing.T) {
	tips := []Point{{140, 118}, {138, 132}, {80, 137}, {22, 132}, {20, 118}, {22, 28}, {47, 22}, {138, 28}}
	for _, n := range []int32{58, 82, 123, 228} {
		for i, tip := range tips {
			for _, name := range []string{"left", "right", "both"} {
				a := atAngle(float64((i+4)%8)*math.Pi/4 + .05)
				a.Scale = float64(n) / 82
				pt := Point{960, 540}
				gap := FollowDistance(1, a.Scale)
				origin, _ := a.Locate(pt, screen, n, neutral, gap, 0)
				first, _ := a.Locate(pt, screen, n, Pose{name, 2, 0}, gap, .01)
				if first != origin {
					t.Fatal("jump at start of strike")
				}
				hit := false
				for tick := 1; tick <= 90; tick++ {
					pos, pose := a.Locate(pt, screen, n, neutral, gap, .01+float64(tick)/60)
					if hit && !a.Animating() {
						break // verify landing before any optional idle stroll
					}
					if pose.Name != name {
						continue
					}
					if pose.Heading != i {
						t.Fatal("wrong paw direction", pose, i)
					}
					errX := float64(pos.X-pt.X) + float64(n*tip.X)/160
					errY := float64(pos.Y-pt.Y) + float64(n*tip.Y)/160
					if math.Abs(errX) <= .5001 && math.Abs(errY) <= .5001 {
						hit = true
					}
				}
				if !hit || a.Animating() {
					t.Fatal("missed click", n, i, name)
				}
			}
		}
	}
}

func TestFarClickUsesRealPosition(t *testing.T) {
	var m Motion
	a := atAngle(0)
	start, target := Point{280, 450}, Point{1500, 450}
	a.Locate(start, screen, 82, m.Sample(start, 0, 1, 0), 22, 0)
	hit, tookOff := false, false
	runningFrames := 0
	for i := 1; i <= 180; i++ {
		now := float64(i) / 60
		buttons := 0
		if i == 1 {
			buttons = 1
		}
		pose := m.Sample(target, buttons, 1, now)
		prev := a.center
		_, out := a.Locate(m.Anchor(target), screen, 82, pose, 22, now)
		if braking(out.Name) {
			t.Fatal("pounce run-up must not brake")
		}
		if a.center.minus(prev).norm() > maxSpeed/60+.001 {
			t.Fatal("jump skipped distance", i)
		}
		if i == 1 && prev != a.center {
			t.Fatal("jump did not start from cat's previous position")
		}
		if out.Name == "run" {
			runningFrames++
		}
		if out.Name == "left" && !tookOff {
			tookOff = true
			if runningFrames < 16 || a.center.x < 1380 {
				t.Fatal("far click must run before pouncing", runningFrames, a.center)
			}
		}
		if out.Name == "left" && out.Heading == 0 && math.Abs(a.center.x+60*82.0/160-1500) < .001 && math.Abs(a.center.y+38*82.0/160-450) < .001 {
			hit = true
		}
		if hit && !a.Animating() {
			break
		}
	}
	if !hit || a.center.x < 1400 || math.Abs(1500-a.center.x-(82*.487+22)) > .6 || a.Animating() {
		t.Fatal("bad landing", hit, a.center)
	}
}

func TestInterruptFarClickAfterRelease(t *testing.T) {
	var m Motion
	a := atAngle(math.Pi)
	start, target := Point{260, 480}, Point{1750, 480}
	a.Locate(start, screen, 82, m.Sample(start, 0, 1, 0), 22, 0)
	for i := 1; i <= 40; i++ {
		now := float64(i) / 60
		button := 0
		if i == 1 {
			button = 1
		}
		pose := m.Sample(target, button, 1, now)
		a.Locate(m.Anchor(target), screen, 82, pose, 22, now)
	}
	if !a.jump.approaching || a.center.x < 600 {
		t.Fatal("click was lost before reaching the target")
	}
	before := a.center
	pose := m.Sample(start, 0, 1, .68)
	_, out := a.Locate(m.Anchor(start), screen, 82, pose, 22, .68)
	if a.jump.name != "" || out.Heading != 4 || a.center.x >= before.x || a.center.minus(before).norm() > maxSpeed/60 {
		t.Fatal("release interrupted the run incorrectly", out, before, a.center)
	}
}

func TestInterruptPounceAndDrag(t *testing.T) {
	a := atAngle(0)
	a.Locate(Point{400, 530}, screen, 82, neutral, 22, 0)
	a.Locate(Point{1300, 520}, screen, 82, Pose{"left", 2, 0}, 22, .1)
	for i := 0; i < 12; i++ {
		a.Locate(Point{1300, 520}, screen, 82, Pose{"left", 2, i}, 22, .12+float64(i)*.02)
	}
	prev := a.center
	_, p := a.Locate(Point{70, 400}, screen, 82, Pose{"stretch", 2, 11}, 22, .36)
	if p.Name != "stretch" || a.jump.name != "" || a.center.minus(prev).norm() > maxSpeed*.02+.01 || a.center.x >= prev.x {
		t.Fatal("drag interrupted chase incorrectly", p)
	}
}

func TestIdleStrollAndGestures(t *testing.T) {
	a := atAngle(.9)
	point := Point{960, 540}
	a.Locate(point, screen, 82, neutral, 22, 0)
	initial := a.center
	if a.nextWalk < .9 || a.nextWalk > 1.05 {
		t.Fatal("walk timer", a.nextWalk)
	}
	a.random = func() float64 { return .9 }
	now := a.nextWalk + .01
	a.Locate(point, screen, 82, neutral, 22, now)
	if !a.Animating() || a.center != initial {
		t.Fatal("stroll did not start smoothly")
	}
	for i := 1; i <= 12; i++ {
		_, p := a.Locate(point, screen, 82, neutral, 22, now+float64(i)*.02)
		want(t, p, "walk")
	}
	if a.center == initial {
		t.Fatal("no idle movement")
	}
	for _, name := range []string{"scrollUp", "scrollDown", "purr", "fall", "meow", "sleep"} {
		prev := a.center
		now += .4
		_, pose := a.Locate(point, screen, 82, Pose{name, 2, 1}, 22, now)
		if prev != a.center || pose.Name != name || a.Animating() {
			t.Fatal("gesture lost", name, pose)
		}
		if isScroll(name) {
			if pose.Heading != 3 && a.center.x >= 960 || pose.Heading != 1 && a.center.x < 960 {
				t.Fatal("wrong scroll side")
			}
		}
	}
}

func TestCircularMotionDoesNotTriggerShake(t *testing.T) {
	for _, sign := range []float64{-1, 1} {
		for _, r := range []float64{23, 170} {
			var m Motion
			for i := 0; i < 160; i++ {
				theta := sign * float64(i) * fullTurn / 52
				p := Point{930 + int32(math.Round(r*math.Cos(theta))), 530 + int32(math.Round(r*math.Sin(theta)))}
				pose := m.Sample(p, 0, 1, float64(i)/60)
				if pose.Name == "purr" || pose.Name == "fall" {
					t.Fatal("circle recognized as shake", pose)
				}
			}
		}
	}
}
