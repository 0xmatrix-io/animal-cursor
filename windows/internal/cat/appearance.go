package cat

import (
	"bytes"
	"encoding/json"
	"fmt"
)

// Rounded kittens retain the original filenames. Each variant identifies
// the atlas and cache entry independently of the playback position.
var Variants = [...]string{
	"black", "orange", "slim-black", "slim-orange",
	"puppy-black", "puppy-orange", "golden-black", "golden-orange",
}

// The saved coat keys stay the same when the user switches companions.
type Companion struct {
	Shape, Name, Black, Orange, Call, Sound string
	voice                                   string
}

var Companions = [...]Companion{
	{"round", "圆润幼猫", "黑猫", "橘猫", "喵一声", "猫叫音效", "meow"},
	{"slim", "轻巧小猫", "黑猫", "橘猫", "喵一声", "猫叫音效", "meow"},
	{"puppy", "垂耳小狗", "黑棕", "奶油", "汪一声", "狗叫音效", "bark"},
	{"golden", "金毛", "蜜金", "浅金", "汪一声", "狗叫音效", "bark"},
}

func (c Companion) IsDog() bool { return c.Shape == "puppy" || c.Shape == "golden" }

func Partner(shape string) Companion {
	for _, companion := range Companions {
		if companion.Shape == shape {
			return companion
		}
	}
	return Companions[0]
}

func (c Companion) Voice(up bool) string {
	if up {
		return c.voice + "2.wav"
	}
	return c.voice + ".wav"
}

type Settings struct {
	Coat, Shape              string
	CompanionCat             string `json:"companionCat"`
	Size, Distance           int
	Sound, DisableAutoUpdate bool
}

func (s Settings) Paired() bool {
	return (s.CompanionCat == "orange" || s.CompanionCat == "black") && !Partner(s.Shape).IsDog()
}

func DecodeSettings(data []byte) Settings {
	s := Settings{Coat: "black", Shape: "round", Size: 1, Distance: 1, Sound: true}
	if len(data) > 0 {
		_ = json.Unmarshal(data, &s)
	}
	if s.Coat != "orange" {
		s.Coat = "black"
	}
	if s.CompanionCat != "orange" && s.CompanionCat != "black" {
		s.CompanionCat = "off"
	}
	s.Shape = Partner(s.Shape).Shape
	if s.Size < 0 || s.Size > 2 {
		s.Size = 1
	}
	if s.Distance < 0 || s.Distance > 2 {
		s.Distance = 1
	}
	return s
}

func Variant(coat, shape string) string {
	if shape = Partner(shape).Shape; shape != "round" {
		return shape + "-" + coat
	}
	return coat
}

// Playground returns the offline HTML with this desktop companion's settings
// as the initial state. Never change the embedded default buffer.
func Playground(src []byte, prefs Settings) []byte {
	if prefs.Coat == "orange" {
		src = bytes.Replace(src, []byte(`data-coat="black"`), []byte(`data-coat="orange"`), 1)
	}
	if shape := Partner(prefs.Shape).Shape; shape != "round" {
		src = bytes.Replace(src, []byte(`data-shape="round"`), []byte(`data-shape="`+shape+`"`), 1)
	}
	if !prefs.Sound {
		src = bytes.Replace(src, []byte(`data-sound="on"`), []byte(`data-sound="off"`), 1)
	}
	if prefs.Distance != 1 {
		value := fmt.Sprintf(`data-distance="%.0f"`, FollowDistance(prefs.Distance, 1))
		src = bytes.Replace(src, []byte(`data-distance="22"`), []byte(value), 1)
	}
	other := prefs.CompanionCat
	if other != "black" && other != "orange" {
		other = "off"
	}
	// An explicit desktop "off" must also override the browser's saved choice.
	return bytes.Replace(src, []byte(`data-companion-cat="off"`), []byte(`data-companion-cat="`+other+`" data-native="true"`), 1)
}
