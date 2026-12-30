package cat

import (
	"math"
	"testing"
)

func braking(name string) bool { return name == "brake" || name == "brakeRight" }

func TestRunSlidesToStopOnce(t *testing.T) {
	desktop := Rect{0, 0, 4096, 2160}
	for _, size := range []int32{58, 82, 114} {
		for _, fps := range []float64{30, 60, 120} {
			for _, scale := range []float64{1, 1.5, 2} {
				for _, distance := range []float64{120, 160, 200, 400, 800, 1200, 1600} {
					a := atAngle(math.Pi)
					a.Scale = scale
					side := int32(float64(size) * scale)
					gap := 22 * scale
					pt := Point{320, 420}
					a.Locate(pt, desktop, side, neutral, gap, 0)
					pt.X += int32(distance * scale)
					goal := float64(pt.X) - (.487*float64(side) + gap)
					prev := neutral
					began, duration, cycles := 0.0, 0.0, 0.0
					left, settled, coast := 0.0, 0.0, 0.0
					lastStep := math.Inf(1)
					frames := map[int]bool{}
					for i := 1; i < int(fps*(distance/maxSpeed+1.6)); i++ {
						now := float64(i) / fps
						before, phase := a.center, a.phase
						_, pose := a.Locate(pt, desktop, side, neutral, gap, now)
						step := (a.center.x - before.x) / scale
						if a.center.x > goal+1e-7 || step < -1e-7 || step > maxSpeed/fps+1e-7 {
							t.Fatal("overshoot, reversal or teleport", step, a.center, goal)
						}
						switch pose.Name {
						case "run":
							if began != 0 || step <= 0 {
								t.Fatal("running in place or after braking", pose, step)
							}
							cycles += math.Mod(1+a.phase-phase, 1)
							lastStep = step
						case "brake", "brakeRight":
							if began == 0 {
								began = now
								left = (goal - before.x) / scale
								if prev.Name != "run" || left > 60.001 || left < 10 || distance >= 400 && left < 49.999 || cycles < 1 {
									t.Fatal("wrong transition into braking", prev, left, cycles, size, fps, scale, distance)
								}
							} else if prev.Name != pose.Name {
								t.Fatal("braked twice")
							}
							if !a.Animating() || pose.Heading != prev.Heading || step > lastStep+1e-7 || phase != a.phase {
								t.Fatal("braking did not slow down in the run direction", pose, step, lastStep)
							}
							duration += 1 / fps
							if duration >= .2 && coast == 0 {
								coast = (goal - a.center.x) / scale
							}
							if math.Abs(a.center.x-goal) <= 1e-7 && settled == 0 {
								settled = duration
							}
							if duration >= .48 && math.Abs(a.center.x-goal) > 1e-7 {
								t.Fatal("recoil moved the kitten", duration, a.center, goal)
							}
							lastStep = step
							frames[pose.Frame] = true
						case "idle":
							if began == 0 || a.Animating() {
								t.Fatal("idle before braking finished")
							}
						default:
							t.Fatal("unexpected pose during flick", pose)
						}
						prev = pose
					}
					if duration < .72-1e-6 || duration > .72+1/fps+1e-6 || len(frames) < 21 || fps >= 60 && len(frames) != 32 {
						t.Fatal("incomplete brake clip", fps, duration, len(frames))
					}
					if settled < .48 || settled > .48+1/fps+1e-6 || coast < left*.1 {
						t.Fatal("did not visibly glide after the first slowdown", fps, left, settled, coast)
					}
					if size == 82 && fps == 60 && scale == 1 {
						t.Logf("%.0fpt chase: %.2f run cycles, %.2fpt slide (%.2fpt left after 0.2s), forward stop at %.3fs, clip %.3fs", distance, cycles, left, coast, settled, duration)
					}
				}
			}
		}
	}
}

func TestBrakeSwingDirectionAndTiming(t *testing.T) {
	for _, scale := range []float64{1, 1.5, 2} {
		for _, size := range []int32{58, 82, 114} {
			for i := 0; i < 8; i++ {
				for _, roll := range []float64{.1, .9} {
					angle := float64(i) * math.Pi / 4
					a := atAngle(angle + math.Pi)
					side := int32(float64(size) * scale)
					pt := Point{2500, 2100}
					a.Scale = scale
					a.Locate(pt, driftDesktop, side, neutral, 22*scale, 0)
					a.random = func() float64 { return roll }
					goal := aiming(vec{2500, 2100}.plus(polar(angle, 600*scale)))
					destination := vec{float64(goal.X), float64(goal.Y)}
					clip, sign := "brake", 1.0
					if roll > .5 {
						clip, sign = "brakeRight", -1
					}
					radius := .487*float64(side) + 22*scale
					peak, peakAt, prior := 0.0, 0.0, 0.0
					for n := 1; n <= 175; n++ {
						before := a.center
						_, pose := a.Locate(goal, driftDesktop, side, neutral, 22*scale, float64(n)/100)
						if !braking(pose.Name) {
							continue
						}
						want(t, pose, clip)
						axis := a.brake.goal.minus(a.brake.start)
						axis = axis.times(1 / axis.norm())
						left := vec{axis.y, -axis.x}
						out := a.center.minus(a.brake.start).dot(left) * sign / scale
						age := a.brake.age
						if out < -.000001 || pose.Heading != i || a.center.minus(before).dot(axis) < -1e-6 ||
							destination.minus(a.center).norm() < radius-1e-6 || a.center.minus(before).norm() > maxSpeed*scale/100+1e-6 {
							t.Fatal("unsafe brake swing", pose, i, scale, age, out)
						}
						if age < .29 && out+1e-6 < prior || age > .291 && out > prior+1e-6 || age >= .55 && out > 1e-6 {
							t.Fatal("swing did not follow the outward and return phases", age, prior, out)
						}
						if out > peak {
							peak, peakAt = out, age
						}
						prior = out
					}
					if math.Abs(peak-.18*float64(size)) > 1e-5 || math.Abs(peakAt-.29) > 1e-5 ||
						math.Abs(destination.minus(a.center).norm()-radius) > 1e-6 {
						t.Fatal("wrong peak or final position", clip, peak, peakAt, i, scale, a.center)
					}
					if i == 0 && scale == 1 && roll < .5 {
						t.Logf("%dpt kitten: %.2fpt lateral swing at %.2fs, centered at 0.55s", size, peak, peakAt)
					}
				}
			}
		}
	}
}

func TestEdgeBrakeSwingsIntoAvailableSpace(t *testing.T) {
	for _, top := range []bool{true, false} {
		a := atAngle(math.Pi)
		y, clip, roll := int32(35), "brakeRight", .1
		if !top {
			y, clip, roll = 1045, "brake", .9
		}
		a.Locate(Point{300, y}, screen, 82, neutral, 22, 0)
		a.random = func() float64 { return roll }
		saw := false
		for n := 1; n <= 130; n++ {
			_, out := a.Locate(Point{1150, y}, screen, 82, neutral, 22, float64(n)/60)
			if braking(out.Name) {
				want(t, out, clip)
				saw = true
				if a.center.y < 35-1e-6 || a.center.y > 1045+1e-6 {
					t.Fatal("swung toward screen edge", out, a.center)
				}
			}
		}
		if !saw {
			t.Fatal("brake did not start", top)
		}
	}
}

func TestBrakeCanBeInterrupted(t *testing.T) {
	for _, distance := range []int32{120, 200, 400, 1600} {
		for _, age := range []float64{0, .23, .63} {
			testInterruptSlide(t, distance, age)
		}
	}
}

func testInterruptSlide(t *testing.T, distance int32, age float64) {
	t.Helper()
	for _, input := range []string{"move", "left", "scrollUp", "stretch", "meow", "fall"} {
		a := atAngle(math.Pi)
		pt := Point{240 + distance, 420}
		a.Locate(Point{240, 420}, screen, 82, neutral, 22, 0)
		for i := 1; i <= 180 && (!a.brake.active || a.brake.age < age); i++ {
			a.Locate(pt, screen, 82, neutral, 22, float64(i)/60)
		}
		if !a.brake.active {
			t.Fatal("never started braking")
		}
		before := a.center
		pose := Pose{input, 2, 0}
		if input == "move" {
			pt.X = 40
			pose = neutral
		}
		_, out := a.Locate(pt, screen, 82, pose, 22, a.lastTime+1.0/60)
		if a.brake.active || a.center.minus(before).norm() > maxSpeed/60 {
			t.Fatal("braking persisted or jumped", input, out)
		}
		if input == "move" {
			want(t, out, "run")
			if a.center.x >= before.x || out.Heading != 4 {
				t.Fatal("did not reverse to chase cursor", out)
			}
		} else {
			want(t, out, input)
		}
	}
}

func TestSlideSpeedOnlyDecreases(t *testing.T) {
	for _, speed := range []float64{1.25, 2, 4, 5.75, 8, 12} {
		const samples = 10000
		last, rate := 0.0, speed
		for i := 1; i <= samples; i++ {
			progress := slideProgress(float64(i)/samples, speed)
			step := (progress - last) * samples
			if i == 1 && math.Abs(step-speed) > .01 || step < 0 || step > rate+1e-9 || progress > 1 {
				t.Fatal("speed discontinuity, reversal or overshoot", speed, i, progress, step, rate)
			}
			last, rate = progress, step
		}
		if last != 1 || rate > .001 {
			t.Fatal("did not settle at exact follow distance", speed, last, rate)
		}
	}
}

func TestNoBrakeAfterWalkingOrDragging(t *testing.T) {
	for _, distance := range []int32{2, 10, 25, 40, 200} {
		a := atAngle(math.Pi)
		pt := Point{400, 420}
		a.Locate(pt, screen, 82, neutral, 22, 0)
		pt.X += distance
		for tick := 1; tick <= 120; tick++ {
			pose := neutral
			if distance == 200 && tick < 60 {
				pose = Pose{"stretch", 0, 12}
			}
			_, out := a.Locate(pt, screen, 82, pose, 22, float64(tick)/60)
			if braking(out.Name) {
				t.Fatal("small movement or drag triggered brake", distance, tick)
			}
		}
	}
}
