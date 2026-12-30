package cat

import (
	"math"
	"testing"
)

var driftDesktop = Rect{0, 0, 6400, 4400}

func aiming(v vec) Point { return Point{int32(math.Round(v.x)), int32(math.Round(v.y))} }

func sprintRight(t *testing.T, scale, fps float64) Placement {
	t.Helper()
	a := atAngle(math.Pi)
	a.Scale = scale
	side := int32(82 * scale)
	a.Locate(aiming(vec{400, 1100}.times(scale)), driftDesktop, side, neutral, 22*scale, 0)
	for i := 1; i <= int(.4*fps); i++ {
		_, out := a.Locate(aiming(vec{2350, 1100}.times(scale)), driftDesktop, side, neutral, 22*scale, float64(i)/fps)
		want(t, out, "run")
	}
	if math.Abs(a.velocity.x/scale-maxSpeed) > .01 {
		t.Fatal("fixture did not reach a sprint", a.velocity)
	}
	return a
}

func TestDriftCorners(t *testing.T) {
	for _, fps := range []float64{30, 60, 120} {
		for _, scale := range []float64{1, 1.5, 2} {
			for _, sign := range []float64{-1, 1} {
				a := sprintRight(t, scale, fps)
				start := a.center
				side := int32(82 * scale)
				target := aiming(start.plus(vec{0, sign * 820 * scale}))
				dest := vec{float64(target.X), float64(target.Y)}
				name, stop, heading := "driftRight", "brake", 2
				if sign < 0 {
					name, stop, heading = "driftLeft", "brakeRight", 6
				}
				var peak, atPeak, driftDuration float64
				frames := map[int]bool{}
				braked, straightened := false, false
				for i := 1; i <= int(2.5*fps); i++ {
					from := a.center
					_, out := a.Locate(target, driftDesktop, side, neutral, 22*scale, a.lastTime+1/fps)
					delta := a.center.minus(from).times(1 / scale)
					if delta.norm() > maxSpeed/fps+1e-6 || !braking(out.Name) && delta.y*sign < -1e-6 ||
						dest.minus(a.center).norm() < (.487*82+22)*scale-1e-6 {
						t.Fatal("overshoot, reversal or speed violation", delta, out)
					}
					if i == 1 {
						want(t, out, name)
						if delta.x <= 0 || delta.y*sign <= 0 {
							t.Fatal("no lateral inertia on turn", delta)
						}
					}
					if i == int(math.Round(.08*fps)) {
						carry := a.center.minus(start).times(1 / scale)
						if carry.x < 55 || carry.x < 4*math.Abs(carry.y) {
							t.Fatal("turned before carrying the old momentum", carry, fps)
						}
						if scale == 1 && fps == 60 {
							t.Logf("%s after %.3fs: %.1fpt outward, %.1fpt into the bend", name, float64(i)/fps, carry.x, math.Abs(carry.y))
						}
					}
					if dx := (a.center.x - start.x) / scale; dx > peak {
						peak, atPeak = dx, float64(i)/fps
					}
					switch out.Name {
					case name:
						want(t, out, name)
						if straightened || out.Heading != heading || !a.Animating() {
							t.Fatal("drift restarted or facing old direction", out)
						}
						frames[out.Frame] = true
						driftDuration += 1 / fps
					case "run":
						straightened = true
					case stop:
						braked = true
					case "idle":
					default:
						t.Fatal("unexpected chase pose", out)
					}
				}
				if !braked || !straightened || a.Animating() || math.Abs(driftDuration-.40) > 1e-6 ||
					peak < 110 || peak > 140 || atPeak > .30 || fps >= 60 && len(frames) != 16 {
					t.Fatal("invalid slide, follow-through or stop", braked, straightened, driftDuration, peak, atPeak, len(frames))
				}
				if scale == 1 {
					t.Logf("%s at %.0f Hz: %.2fpt lateral peak at %.3fs, %.3fs clip, then run -> brake -> idle", name, fps, peak, atPeak, driftDuration)
				}
			}
		}
	}
}

func TestDriftSmoothTurnTracksMovingTarget(t *testing.T) {
	for _, fps := range []float64{30, 60, 120} {
		for _, sign := range []float64{-1, 1} {
			a := sprintRight(t, 1, fps)
			name := "driftRight"
			if sign < 0 {
				name = "driftLeft"
			}
			began := 0.0
			seen := map[int]bool{}
			for i := 1; i <= int(.8*fps); i++ {
				now := float64(i) / fps
				angle := sign * math.Min(120, now*400) * math.Pi / 180
				pt := aiming(a.center.plus(polar(angle, 300)))
				direction := vec{float64(pt.X), float64(pt.Y)}.minus(a.center)
				before := a.center
				_, out := a.Locate(pt, driftDesktop, 82, neutral, 22, a.lastTime+1/fps)
				if a.center.minus(before).dot(direction) <= 0 || a.center.minus(before).norm() > maxSpeed/fps+1e-6 {
					t.Fatal("did not pursue new target", out, angle)
				}
				if out.Name == name {
					if began == 0 {
						began = now
					}
					if now-began > .40+1e-5 || out.Heading != direction.facing() {
						t.Fatal("did not retarget or drift repeated", out, began, now)
					}
					seen[out.Heading] = true
				} else {
					want(t, out, "run")
				}
			}
			if began == 0 || began > .15 || len(seen) < 3 {
				t.Fatal("smooth arc not recognized", fps, began, seen)
			}
			if fps == 60 {
				t.Logf("%s: accumulated turn detected after %.3fs, %d headings while sliding", name, began, len(seen))
			}
		}
	}
}

func TestDriftInterruptions(t *testing.T) {
	for _, action := range []string{"reverse", "left", "stretch", "scrollUp", "scrollDown", "purr", "fall", "meow", "sleep"} {
		a := sprintRight(t, 1, 60)
		pt := aiming(a.center.plus(vec{0, 750}))
		for i := 0; i < 5; i++ {
			_, out := a.Locate(pt, driftDesktop, 82, neutral, 22, a.lastTime+1.0/60)
			want(t, out, "driftRight")
		}
		from := a.center
		input := Pose{action, 2, 0}
		if action == "reverse" {
			input = neutral
			pt = aiming(a.center.plus(vec{0, -600}))
		} else if action == "left" {
			pt = aiming(a.center.plus(vec{60, 0}))
		}
		_, out := a.Locate(pt, driftDesktop, 82, input, 22, a.lastTime+1.0/60)
		if a.drift.name != "" || a.center.minus(from).norm() > maxSpeed/60+1e-6 {
			t.Fatal("interruption failed", out)
		}
		if action == "reverse" {
			if out.Heading != 6 || a.center.y >= from.y {
				t.Fatal("delayed reversal", out, a.center, from)
			}
		} else {
			want(t, out, action)
		}
	}
}

func TestPointerLShape(t *testing.T) {
	for _, sign := range []float64{-1, 1} {
		for _, speed := range []float64{160, 840, 1150} {
			var m Motion
			a := atAngle(math.Pi)
			clip := "driftRight"
			if sign < 0 {
				clip = "driftLeft"
			}
			starts, began, lateral := 0, 0.0, 0.0
			previous := ""
			for i := 0; i <= 210; i++ {
				now := float64(i) / 60
				x := 640 + speed*min(.6, now)
				y := 1400 + sign*speed*min(.8, max(0, now-.6))
				cursor := aiming(vec{x, y})
				input := m.Sample(cursor, 0, 1, now)
				before := a.center
				_, out := a.Locate(m.Anchor(cursor), driftDesktop, 82, input, 22, now)
				if out.Name == "purr" || out.Name == "fall" || out.Name == "driftRight" && sign < 0 || out.Name == "driftLeft" && sign > 0 {
					t.Fatal("wrong gesture during L-shaped movement", sign, speed, out)
				}
				if out.Name == clip && previous != clip {
					starts++
					began = now - .6
				}
				if out.Name == clip {
					towards := vec{float64(cursor.X), float64(cursor.Y)}.minus(before)
					lateral += sign * a.center.minus(before).cross(towards) / towards.norm()
				}
				previous = out.Name
			}
			if speed < 340 && starts != 0 || speed >= 340 && (starts != 1 || began <= 0 || began > .2 || lateral < 75 || lateral > 145.001) {
				t.Fatal("wrong number, timing or distance of corner slides", speed, sign, starts, began, lateral)
			}
			if speed >= 340 {
				t.Logf("L-shaped cursor at %.0fpt/s: %s after %.3fs, %.2fpt transverse travel", speed, clip, began, lateral)
			}
		}
	}
}

func TestDriftLimits(t *testing.T) {
	for _, offset := range []vec{{-400, 0}, {-400, 100}, {600, 80}, {0, 100}} {
		a := sprintRight(t, 1, 60)
		from := a.center
		_, out := a.Locate(aiming(from.plus(offset)), driftDesktop, 82, neutral, 22, a.lastTime+1.0/60)
		if a.drift.name != "" || a.center.minus(from).dot(offset) <= 0 {
			t.Fatal("drifted on reversal, shallow turn or tiny gap", offset, out)
		}
	}
	a := sprintRight(t, 1, 60)
	a.velocity = vec{250, 0}
	a.Locate(aiming(a.center.plus(vec{0, 500})), driftDesktop, 82, neutral, 22, a.lastTime+1.0/60)
	if a.drift.name != "" {
		t.Fatal("drifted at walking speed")
	}
	a = sprintRight(t, 1, 60)
	a.center.x = float64(driftDesktop.Right) - 46
	target := aiming(a.center.plus(vec{0, 650}))
	for i := 0; i < 30; i++ {
		prev := a.center
		_, out := a.Locate(target, driftDesktop, 82, neutral, 22, a.lastTime+1.0/60)
		if a.center.x > float64(driftDesktop.Right)-82*.38+1e-6 || a.center.minus(prev).norm() > maxSpeed/60+1e-6 {
			t.Fatal("drift clipped screen edge", out, a.center)
		}
	}
}
