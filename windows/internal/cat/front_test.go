package cat

import (
	"fmt"
	"testing"
)

func TestFrontTailClock(t *testing.T) {
	for _, variant := range []string{"black", "orange", "slim-black", "slim-orange"} {
		for phase := 0; phase < 32; phase++ {
			// Sample inside each row on two successive cycles. Changing the
			// gait, heading or display time never resets the tail's clock.
			now := (float64(phase) + .5) * 2.6 / 32
			for name, columns := range map[string]int{"idle": 1, "walk": 16, "run": 12} {
				if got := FrontColumns(variant, name); got != columns {
					t.Fatal("wrong number of columns", variant, name, got)
				}
				for frame := 0; frame < Clips[name].Frames; frame++ {
					pose := Pose{name, 2, frame}
					expected := fmt.Sprintf("front/%s/%s/%02d/%02d", variant, name, phase, frame%columns)
					if got := DisplayName(variant, pose, now); got != expected || DisplayName(variant, pose, now+2.6) != expected {
						t.Fatal("tail row tied to footfall", variant, pose, phase, got)
					}
					if DisplayName(variant, pose, now+2.6/32) == expected {
						t.Fatal("same footfall did not redraw on next phase")
					}
				}
			}
		}
	}
	if got := DisplayName("black", Pose{"idle", 2, 15}, 2.6); got != "front/black/idle/00/00" {
		t.Fatal("clock did not wrap", got)
	}
}

func TestFrontAtlasIsolation(t *testing.T) {
	atlases, frames := 0, 0
	for _, variant := range Variants {
		cat := variant == "black" || variant == "orange" || variant == "slim-black" || variant == "slim-orange"
		for name, clip := range Clips {
			eligible := cat && (name == "idle" || name == "walk" || name == "run")
			columns := FrontColumns(variant, name)
			if (columns > 0) != eligible {
				t.Fatal("wrong atlas set", variant, name)
			}
			if eligible {
				atlases++
				frames += columns * FrontPhases
			}
			for dir := 0; dir < 8; dir++ {
				pose := Pose{name, dir, clip.Frames - 1}
				old := Name(variant, pose)
				got := DisplayName(variant, pose, .7)
				if (got != old) != (eligible && dir == 2) {
					t.Fatal("wrong rendering path", variant, pose, got)
				}
			}
		}
	}
	if atlases != 12 || frames != 3712 {
		t.Fatal("incorrect supplemental inventory", atlases, frames)
	}
}
