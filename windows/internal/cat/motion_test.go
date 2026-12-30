package cat

import (
	"math"
	"os"
	"testing"
)

func want(t *testing.T, p Pose, name string) {
	t.Helper()
	if p.Name != name || p.Frame < 0 || p.Frame >= Clips[name].Frames {
		t.Fatalf("wanted %s, got %+v", name, p)
	}
}

// Fix the longest rest sequence in tests that need a known sleep interval.
const firstNap = 36.0

func longRest() Motion {
	return Motion{rest: restRoutine{random: func() float64 { return .99 }}}
}

func TestRestAndWake(t *testing.T) {
	m := longRest()
	p := Point{}
	want(t, m.Sample(p, 0, 1, 0), "idle")
	want(t, m.Sample(p, 0, 1, 3.1), "sit")
	want(t, m.Sample(p, 0, 1, firstNap), "sleep")
	p.X++
	want(t, m.Sample(p, 0, 1, firstNap+.2), "wake")
	want(t, m.Sample(p, 0, 1, firstNap+1.5), "idle")
}
func TestGestures(t *testing.T) {
	p, q := Point{}, Point{18, 0}
	var m Motion
	want(t, m.Sample(p, 1, 1, 0), "left")
	want(t, m.Sample(q, 1, 1, .2), "stretch")
	want(t, m.Sample(q, 0, 1, .4), "idle")
	want(t, m.Sample(q, 2, 1, .55), "right")
	want(t, m.Sample(q, 4, 1, .63), "both")
	m.Sample(q, 0, 1, 1.31)
	m.Wheel(1.32, -120)
	want(t, m.Sample(q, 0, 1, 1.32), "scrollDown")
	m.Wheel(1.38, -120)
	if m.Sample(q, 0, 1, 1.38).Frame == 0 {
		t.Fatal("scroll action restarted")
	}
	m.Meow(1.4)
	m.Meow(1.55)
	pose := m.Sample(q, 0, 1, 1.56)
	want(t, pose, "meow")
	if pose.Frame == 0 {
		t.Fatal("meow interrupted")
	}
	m.Load(2.7)
	want(t, m.Sample(q, 0, 1, 2.7), "load")
}
func TestReversals(t *testing.T) {
	for _, span := range []int32{2, 45, 125} {
		var m Motion
		for i := 0; i <= 6; i++ {
			p := m.Sample(Point{int32(i%2) * span, 30}, 0, 1, float64(i)*.08)
			if i == 3 && span > 2 || i == 4 && span == 45 {
				want(t, p, "purr")
			}
			if i >= 4 && span > 80 || i >= 5 && span == 45 {
				want(t, p, "fall")
			}
			if span == 2 && i > 0 {
				want(t, p, "idle")
			}
		}
	}
}
func atAngle(angle float64) Placement {
	return Placement{random: func() float64 { return math.Mod(angle+fullTurn, fullTurn) / fullTurn }}
}
func TestStrikeLocksAndReleases(t *testing.T) {
	p := Point{300, 200}
	for button, name := range map[int]string{1: "left", 2: "right", 4: "both"} {
		for _, dpi := range []int32{1, 2} {
			for _, held := range []int{0, button} {
				scale := float64(dpi)
				var m Motion
				m.Sample(p, 0, scale, 0)
				m.Press(button, p, .015)
				q := Point{p.X + 3*dpi, p.Y + 4*dpi} // exactly 5 points
				want(t, m.Sample(q, held, scale, .035), name)
				if m.Anchor(q) != p {
					t.Fatal("jitter dragged a strike away from the click")
				}
				q.X += dpi
				pose := m.Sample(q, held, scale, .08)
				if held != 0 {
					want(t, pose, "stretch")
				} else {
					want(t, pose, "idle")
				}
				if m.Anchor(q) != q {
					t.Fatal("follow did not resume beyond 5pt")
				}
			}
		}
	}
}

func TestAllFrames(t *testing.T) {
	data, e := os.ReadFile("../../assets/frames.zip")
	if e != nil {
		t.Fatal(e)
	}
	cache, e := OpenFrames(data)
	if e != nil {
		t.Fatal(e)
	}
	out := make([]byte, Tile*Tile*4)
	count := 0
	checkTile := func(key string) {
		if err := cache.DrawKey(key, out, Tile); err != nil {
			t.Fatal(err)
		}
		opaque := 0
		for j := 0; j < len(out); j += 4 {
			a := out[j+3]
			if out[j] > a || out[j+1] > a || out[j+2] > a {
				t.Fatal("DIB must use premultiplied alpha", key)
			}
			if a > 200 {
				opaque++
			}
		}
		if opaque < 400 || opaque > Tile*Tile/2 || out[3] != 0 {
			t.Fatal("damaged tile", key, opaque)
		}
		count++
	}
	for _, variant := range Variants {
		for name, seq := range Clips {
			for i := 0; i < seq.Frames; i++ {
				for d := 0; d < 8; d++ {
					checkTile(Name(variant, Pose{name, d, i}))
				}
			}
			for col := 0; col < FrontColumns(variant, name); col++ {
				for phase := 0; phase < FrontPhases; phase++ {
					checkTile(FrontName(variant, name, phase, col))
				}
			}
		}
	}
	if count != 40832 || count != len(cache.entries) {
		t.Fatalf("expected 40832 unique tiles, got %d from %d entries", count, len(cache.entries))
	}
	for _, shape := range []string{"round", "slim", "puppy", "golden"} {
		for _, side := range []int{58, 82, 114, 164, 228} {
			px := make([]byte, side*side*4)
			key := DisplayName(Variant("orange", shape), Pose{"idle", 2, 0}, 1.3)
			if e = cache.DrawKey(key, px, side); e != nil {
				t.Fatal(e)
			}
			center := (side*side/2 + side/2) * 4
			if px[center+2] < px[center] || px[center+3] < 200 || px[3] != 0 {
				t.Fatal("invalid BGRA scaling", side)
			}
		}
	}
	t.Logf("Checked all %d frames and five DPI sizes.", count)
}

func TestScrollDirectionsAndPreemption(t *testing.T) {
	for _, sign := range []int16{-120, 120} {
		var m Motion
		name, opposite := "scrollUp", "scrollDown"
		if sign < 0 {
			name, opposite = opposite, name
		}
		for _, at := range []float64{0, .05, .12, .2, .31, .4, .5, .57, .60, .69} {
			m.Wheel(at, sign)
			p := m.Sample(Point{}, 0, 1, at)
			want(t, p, name)
			if p.Frame != int(at*16/.58)%16 {
				t.Fatalf("same direction reset: %.2f %+v", at, p)
			}
		}
		m.Wheel(.72, -sign)
		want(t, m.Sample(Point{}, 0, 1, .72), opposite)
		want(t, m.Sample(Point{1, 0}, 0, 1, .75), "idle")
		m.Wheel(.95, sign)
		want(t, m.Sample(Point{1, 0}, 0, 1, .95), name)
		want(t, m.Sample(Point{1, 0}, 1, 1, .99), "left")
		m.Wheel(1, -sign)
		want(t, m.Sample(Point{1, 0}, 1, 1, 1), "left")
		want(t, m.Sample(Point{20, 0}, 1, 1, 1.02), "stretch")
	}
	var m Motion
	m.Wheel(0, 0)
	want(t, m.Sample(Point{}, 0, 1, 0), "idle")
	m.Wheel(.01, 120)
	want(t, m.Sample(Point{}, 0, 1, .60), "idle")
}

func TestAtlasManifest(t *testing.T) {
	total := 0
	for _, seq := range Clips {
		total += seq.Frames * 8 * len(Variants)
	}
	if len(Clips) != 27 || len(Clips)*len(Variants) != 216 || total != 37120 || Clips["roll"].Frames != 16 ||
		Clips["brake"] != (Clip{32, .72}) || Clips["brakeRight"] != (Clip{32, .72}) ||
		Clips["driftLeft"] != (Clip{16, .40}) || Clips["driftRight"] != (Clip{16, .40}) {
		t.Fatal("wrong atlas inventory", total)
	}
}

func TestNaturalShake(t *testing.T) {
	for _, scale := range []float64{1, 1.5, 2} {
		for _, axis := range []float64{0, .6, math.Pi / 2, 2.6} {
			for _, fps := range []float64{30, 60, 120} {
				m := longRest()
				m.Sample(Point{}, 0, scale, 0)
				want(t, m.Sample(Point{}, 0, scale, firstNap), "sleep")
				sawWake, sawPurr := false, false
				fallAt := -1.0
				var p Point
				for i := 1; i <= int(fps*.85); i++ {
					now := float64(i) / fps
					x, y := 53*math.Sin(2.4*fullTurn*now), 5*math.Sin(4.3*fullTurn*now)
					p = Point{int32(math.Round((x*math.Cos(axis) - y*math.Sin(axis)) * scale)), int32(math.Round((x*math.Sin(axis) + y*math.Cos(axis)) * scale))}
					pose := m.Sample(p, 0, scale, firstNap+now)
					if pose.Name == "wake" {
						sawWake = true
					}
					if pose.Name == "purr" {
						sawPurr = true
					}
					if pose.Name == "fall" {
						if pose.Heading != 2 {
							t.Fatal("dizzy kitten must face the viewer")
						}
						fallAt = firstNap + now
						break
					}
				}
				if !sawWake || !sawPurr || fallAt < 0 {
					t.Fatalf("wake=%v purr=%v fall=%v, scale %g axis %g fps %g", sawWake, sawPurr, fallAt, scale, axis, fps)
				}
				last := m.Sample(p, 0, scale, fallAt+1.89)
				want(t, last, "fall")
				if last.Heading != 2 || last.Frame != 31 {
					t.Fatal("wrong last dizzy pose", last)
				}
				want(t, m.Sample(p, 0, scale, fallAt+1.91), "idle")
			}
		}
	}
}

func TestShakeGuardrails(t *testing.T) {
	var m Motion
	for i := 0; i < 240; i++ {
		now := float64(i) / 120
		p := Point{int32(i%7 - 3), int32(i%5 - 2)}
		pose := m.Sample(p, 0, 1, now)
		if pose.Name == "purr" || pose.Name == "fall" {
			t.Fatal("jitter triggered", pose)
		}
	}
	var light Motion
	for i := 0; i < 5; i++ {
		pose := light.Sample(Point{int32(i%2) * 34, 0}, 0, 1, float64(i)*.2)
		if i >= 3 {
			want(t, pose, "purr")
		}
	}
	var slow Motion
	for i := 0; i < 12; i++ {
		pose := slow.Sample(Point{int32(i%2) * 100, 0}, 0, 1, float64(i)*.5)
		if pose.Name == "fall" {
			t.Fatal("old movements should expire")
		}
	}
	var click Motion
	click.Sample(Point{}, 0, 1, 0)
	click.Sample(Point{100, 0}, 0, 1, .1)
	click.Sample(Point{}, 0, 1, .2)
	click.Sample(Point{100, 0}, 0, 1, .3)
	want(t, click.Sample(Point{100, 0}, 1, 1, .31), "left")
	for i := 0; i < 10; i++ {
		want(t, click.Sample(Point{100 + int32(i%3), 0}, 0, 1, .32+float64(i)*.04), "left")
	}
	var drag Motion
	drag.Sample(Point{}, 1, 1, 0)
	for i := 0; i < 12; i++ {
		want(t, drag.Sample(Point{50 + int32(i%2)*130, 0}, 1, 1, .05+float64(i)*.1), "stretch")
	}
}
