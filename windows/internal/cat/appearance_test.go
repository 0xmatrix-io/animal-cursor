package cat

import (
	"bytes"
	"encoding/json"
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
		{"black", "puppy", "puppy-black"}, {"orange", "puppy", "puppy-orange"},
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
	var loaded [len(Variants)][]byte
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
		for _, partner := range Companions {
			got := Playground([]byte(doc), "orange", partner.Shape, false, i)
			want := fmt.Sprintf(`<html data-coat="orange" data-shape="%s" data-sound="off" data-distance="%d">`, partner.Shape, expected)
			if string(got) != want {
				t.Fatalf("wrong settings: %s", got)
			}
		}
	}
}

func TestCompanionPreferences(t *testing.T) {
	legacy := DecodeSettings([]byte(`{"Coat":"orange","Size":0,"Distance":2,"Sound":false,"DisableAutoUpdate":true}`))
	if legacy != (Settings{Coat: "orange", Shape: "round", Size: 0, Distance: 2, Sound: false, DisableAutoUpdate: true}) {
		t.Fatal("unexpected legacy preferences", legacy)
	}
	for _, shape := range []string{"slim", "puppy", "round", "puppy", "slim"} {
		legacy.Shape = shape
		data, e := json.Marshal(legacy)
		if e != nil {
			t.Fatal(e)
		}
		if loaded := DecodeSettings(data); loaded != legacy {
			t.Fatal("switching lost a preference", loaded, legacy)
		}
	}
	if got := DecodeSettings([]byte(`{"Coat":"bad","Shape":"unknown","Distance":-1,"Size":9}`)); got != DecodeSettings(nil) {
		t.Fatal("unknown settings did not fall back", got)
	}
}

func TestCompanionColorsAndSounds(t *testing.T) {
	if len(Companions) != 3 {
		t.Fatal("missing companion")
	}
	for _, shape := range []string{"round", "slim", "puppy"} {
		p := Partner(shape)
		if p.Shape != shape {
			t.Fatal("wrong companion", p)
		}
		if shape == "puppy" {
			if p.Name != "垂耳小狗" || p.Black != "黑棕" || p.Orange != "奶油" || p.Call != "汪一声" || p.Sound != "狗叫音效" ||
				p.Voice(false) != "bark.wav" || p.Voice(true) != "bark2.wav" {
				t.Fatal("wrong dog labels or sounds", p)
			}
		} else if p.Black != "黑猫" || p.Orange != "橘猫" || p.Call != "喵一声" || p.Sound != "猫叫音效" ||
			p.Voice(false) != "meow.wav" || p.Voice(true) != "meow2.wav" {
			t.Fatal("wrong cat labels or sounds", p)
		}
	}
}
