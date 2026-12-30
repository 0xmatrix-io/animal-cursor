package cat

import (
	"bytes"
	"fmt"
	"os"
	"testing"
)

func TestAppearance(t *testing.T) {
	const defaults = `<html lang="zh-CN" data-coat="black" data-shape="round" data-sound="on">`
	src := []byte(defaults)
	for _, c := range []struct{ coat, shape, key string }{
		{"black", "round", "black"}, {"orange", "round", "orange"},
		{"black", "slim", "slim-black"}, {"orange", "slim", "slim-orange"},
	} {
		if Variant(c.coat, c.shape) != c.key {
			t.Fatal("wrong atlas", c)
		}
		for _, sound := range []bool{false, true} {
			level := "off"
			if sound {
				level = "on"
			}
			want := fmt.Sprintf(`<html lang="zh-CN" data-coat="%s" data-shape="%s" data-sound="%s">`, c.coat, c.shape, level)
			got := string(Playground(src, c.coat, c.shape, sound, 0))
			if got != want || string(src) != defaults {
				t.Fatalf("wrong HTML settings %s", got)
			}
		}
	}
	if Variant("black", "") != "black" {
		t.Fatal("legacy settings must keep the rounded kitten")
	}
}

func TestSwitchShapes(t *testing.T) {
	zipData, e := os.ReadFile("../../assets/frames.zip")
	if e != nil {
		t.Fatal(e)
	}
	cache, e := OpenFrames(zipData)
	if e != nil {
		t.Fatal(e)
	}
	var loaded [4][]byte
	pose := Pose{"walk", 3, 4}
	for i, key := range Variants {
		loaded[i] = make([]byte, Tile*Tile*4)
		if e = cache.Draw(key, pose, loaded[i], Tile); e != nil {
			t.Fatal(e)
		}
		for j := 0; j < i; j++ {
			if bytes.Equal(loaded[j], loaded[i]) {
				t.Fatalf("%s and %s use duplicate animation", Variants[j], key)
			}
		}
	}
}

func TestPlaygroundDistance(t *testing.T) {
	const doc = `<html data-coat="black" data-shape="round" data-sound="on" data-distance="22">`
	for i, expected := range []int{7, 22, 40} {
		got := Playground([]byte(doc), "orange", "slim", false, i)
		want := fmt.Sprintf(`<html data-coat="orange" data-shape="slim" data-sound="off" data-distance="%d">`, expected)
		if string(got) != want {
			t.Fatalf("wrong settings: %s", got)
		}
	}
}
