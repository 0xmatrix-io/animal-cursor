package cat

import (
	"bytes"
	"fmt"
)

// Rounded kittens retain the original filenames. Each variant identifies
// the atlas and cache entry independently of the playback position.
var Variants = [...]string{"black", "orange", "slim-black", "slim-orange"}

func Variant(coat, shape string) string {
	if shape == "slim" {
		return "slim-" + coat
	}
	return coat
}

// Playground returns the offline HTML with this desktop companion's settings
// as the initial state. Never change the embedded default buffer.
func Playground(src []byte, coat, shape string, sound bool, distance int) []byte {
	if coat == "orange" {
		src = bytes.Replace(src, []byte(`data-coat="black"`), []byte(`data-coat="orange"`), 1)
	}
	if shape == "slim" {
		src = bytes.Replace(src, []byte(`data-shape="round"`), []byte(`data-shape="slim"`), 1)
	}
	if !sound {
		src = bytes.Replace(src, []byte(`data-sound="on"`), []byte(`data-sound="off"`), 1)
	}
	if distance != 1 {
		value := fmt.Sprintf(`data-distance="%.0f"`, FollowDistance(distance, 1))
		src = bytes.Replace(src, []byte(`data-distance="22"`), []byte(value), 1)
	}
	return src
}
