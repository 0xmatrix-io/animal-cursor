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
		{"black", "golden", "golden-black"}, {"orange", "golden", "golden-orange"},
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
			got := string(Playground(src, Settings{Coat: c.coat, Shape: c.shape, Sound: sound}))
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
	for i := range loaded {
		loaded[i] = make([]byte, Tile*Tile*4)
	}
	// The same action slot can have a different meaning for each companion.
	// Switch the live frame between all coats and shapes without changing its
	// timing, and check that the cache never substitutes another companion.
	for name, clip := range Clips {
		for heading := 0; heading < 8; heading++ {
			pose := Pose{name, heading, clip.Frames / 2}
			for i, key := range Variants {
				if e = cache.Draw(key, pose, loaded[i], Tile); e != nil {
					t.Fatal(e)
				}
				for j := 0; j < i; j++ {
					if bytes.Equal(loaded[j], loaded[i]) {
						t.Fatalf("%s and %s share %+v", Variants[j], key, pose)
					}
				}
			}
		}
	}
}

func TestEveryCoatIsPackaged(t *testing.T) {
	needed := map[string]bool{}
	for _, partner := range Companions {
		for _, coat := range []string{"black", "orange"} {
			needed[Variant(coat, partner.Shape)] = true
		}
	}
	for _, key := range Variants {
		if !needed[key] {
			t.Fatal("unregistered or duplicate atlas key", key)
		}
		delete(needed, key)
	}
	if len(needed) != 0 {
		t.Fatal("missing atlases", needed)
	}
}

func TestDogActionSlots(t *testing.T) {
	for _, action := range []struct {
		name, slot string
		clip       Clip
	}{
		{"甩水", "groom", Clip{32, 2.8}},
		{"挠耳朵", "scratch", Clip{24, 2}},
		{"玩网球", "watch", Clip{32, 3.2}},
		{"挖土", "knead", Clip{32, 2.8}},
		{"打哈欠", "yawn", Clip{24, 2.4}},
		{"邀玩", "stretch", Clip{24, 1.25}},
		{"追尾巴", "purr", Clip{40, 1.6}},
		{"汪一声", "meow", Clip{28, 1.2}},
	} {
		t.Run(action.name, func(t *testing.T) {
			if Clips[action.slot] != action.clip {
				t.Fatal("shared timing changed", action.slot)
			}
			for _, shape := range []string{"puppy", "golden"} {
				for _, coat := range []string{"black", "orange"} {
					pose := Pose{action.slot, 3, 12}
					if got := Name(Variant(coat, shape), pose); got != shape+"-"+coat+"/"+action.slot+"/3/12" {
						t.Fatal("wrong dog action path", got)
					}
				}
			}
		})
	}
}

func TestDragKeepsPlayBow(t *testing.T) {
	var m Motion
	m.Sample(Point{}, 1, 1, 0)
	seen := map[int]bool{}
	for i := 1; i <= 240; i++ {
		pose := m.Sample(Point{100, 10}, 1, 1, float64(i)/60)
		want(t, pose, "stretch")
		if pose.Frame < 9 || pose.Frame > 15 {
			t.Fatal("stood up during drag", pose)
		}
		seen[pose.Frame] = true
	}
	if len(seen) != 7 {
		t.Fatal("missing play-bow frames", seen)
	}
	want(t, m.Sample(Point{100, 10}, 0, 1, 4.1), "idle")
}

func TestPlaygroundDistance(t *testing.T) {
	const doc = `<html data-coat="black" data-shape="round" data-sound="on" data-distance="22">`
	for i, expected := range []int{7, 22, 40} {
		for _, partner := range Companions {
			got := Playground([]byte(doc), Settings{Coat: "orange", Shape: partner.Shape, Distance: i})
			want := fmt.Sprintf(`<html data-coat="orange" data-shape="%s" data-sound="off" data-distance="%d">`, partner.Shape, expected)
			if string(got) != want {
				t.Fatalf("wrong settings: %s", got)
			}
		}
	}
}

func TestCompanionPreferences(t *testing.T) {
	legacy := DecodeSettings([]byte(`{"Coat":"orange","Size":0,"Distance":2,"Sound":false,"DisableAutoUpdate":true}`))
	if legacy != (Settings{Coat: "orange", Shape: "round", CompanionCat: "off", CursorStyle: "system", CursorSize: 32, CursorHotX: .5, CursorHotY: .5, Size: 0, Distance: 2, Sound: false, DisableAutoUpdate: true}) {
		t.Fatal("unexpected legacy preferences", legacy)
	}
	for _, shape := range []string{"slim", "puppy", "golden", "round", "golden", "puppy", "slim"} {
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

func TestCursorPreference(t *testing.T) {
	for i, key := range []string{"system", "laser", "paw", "yarn", "feather"} {
		p := DecodeSettings([]byte(`{"CursorStyle":"` + key + `","Shape":"golden","companionCat":"orange"}`))
		b, err := json.Marshal(p)
		if err != nil || DecodeSettings(b) != p || p.CursorStyle != key || CursorStyles[i].Key != key || p.CompanionCat != "orange" || p.Shape != "golden" {
			t.Fatal("cursor did not survive settings round trip", p, err)
		}
		if got := string(Playground([]byte(`<html data-cursor-style="system">`), p)); got != `<html data-cursor-style="`+key+`">` {
			t.Fatal("playground lost the cursor selection", got)
		}
	}
	if DecodeSettings([]byte(`{"CursorStyle":"unknown"}`)) != DecodeSettings(nil) {
		t.Fatal("invalid cursor should revert to system")
	}
}

func TestPairPreferences(t *testing.T) {
	for _, color := range []string{"off", "black", "orange"} {
		s := DecodeSettings([]byte(`{"Coat":"black","companionCat":"` + color + `"}`))
		for _, shape := range []string{"round", "puppy", "golden", "slim", "round"} {
			s.Shape = shape
			data, err := json.Marshal(s)
			if err != nil || !bytes.Contains(data, []byte(`"companionCat":"`+color+`"`)) {
				t.Fatal("bad saved companion", string(data), err)
			}
			s = DecodeSettings(data)
			if s.Coat != "black" || s.CompanionCat != color || s.Paired() != (color != "off" && (shape == "round" || shape == "slim")) {
				t.Fatal("lost pair preference", s)
			}
			doc := []byte(`<html data-companion-cat="off">`)
			if got := string(Playground(doc, s)); got != `<html data-companion-cat="`+color+`" data-native="true">` {
				t.Fatal("wrong playground choice", got)
			}
		}
	}
	if got := DecodeSettings([]byte(`{"companionCat":"puppy"}`)); got != DecodeSettings(nil) || got.Paired() {
		t.Fatal("invalid companion accepted", got)
	}
}

func TestCompanionColorsAndSounds(t *testing.T) {
	if len(Companions) != 4 {
		t.Fatal("missing companion")
	}
	for i, shape := range []string{"round", "slim", "puppy", "golden"} {
		p := Partner(shape)
		if p.Shape != shape || Companions[i] != p || p.IsDog() != (shape == "golden" || shape == "puppy") {
			t.Fatal("wrong companion", p)
		}
		if p.IsDog() {
			if shape == "puppy" && (p.Name != "垂耳小狗" || p.Black != "黑棕" || p.Orange != "奶油") ||
				shape == "golden" && (p.Name != "金毛" || p.Black != "蜜金" || p.Orange != "浅金") ||
				p.Call != "汪一声" || p.Sound != "狗叫音效" ||
				p.Voice(false) != "bark.wav" || p.Voice(true) != "bark2.wav" {
				t.Fatal("wrong dog labels or sounds", p)
			}
		} else if p.Black != "黑猫" || p.Orange != "橘猫" || p.Call != "喵一声" || p.Sound != "猫叫音效" ||
			p.Voice(false) != "meow.wav" || p.Voice(true) != "meow2.wav" {
			t.Fatal("wrong cat labels or sounds", p)
		}
	}
}
