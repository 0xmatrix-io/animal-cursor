package cat

import (
	"archive/zip"
	"bytes"
	"fmt"
	"golang.org/x/image/draw"
	"image"
	"io"
	"math"
)

const Tile = 160
const FrontPhases = 32

type Frames struct {
	entries map[string]*zip.File
	tile    *image.RGBA
}

func Name(variant string, pose Pose) string {
	return fmt.Sprintf("%s/%s/%d/%02d", variant, pose.Name, pose.Heading, pose.Frame)
}

// The extra atlases use rows for tail phase rather than direction. Every
// tile is a complete image so only the selected gait column is needed.
func FrontColumns(variant, action string) int {
	switch variant {
	case "black", "orange", "slim-black", "slim-orange":
		switch action {
		case "idle":
			return 1
		case "walk", "run":
			return Clips[action].Frames
		}
	}
	return 0
}

func FrontName(variant, action string, phase, column int) string {
	return fmt.Sprintf("front/%s/%s/%02d/%02d", variant, action, phase, column)
}

// DisplayName is also the redraw cache key. An unchanged footfall can still
// require a new tail row, while front idle ignores the ordinary head frame.
func DisplayName(variant string, pose Pose, seconds float64) string {
	if pose.Heading == 2 {
		if columns := FrontColumns(variant, pose.Name); columns > 0 {
			phase := int(math.Floor(seconds/2.6*FrontPhases)) % FrontPhases
			if columns == 1 {
				pose.Frame = 0
			}
			return FrontName(variant, pose.Name, phase, pose.Frame)
		}
	}
	return Name(variant, pose)
}

func OpenFrames(data []byte) (*Frames, error) {
	z, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil {
		return nil, err
	}
	result := &Frames{entries: make(map[string]*zip.File, len(z.File)), tile: image.NewRGBA(image.Rect(0, 0, Tile, Tile))}
	for _, f := range z.File {
		result.entries[f.Name] = f
	}
	return result, nil
}

// Tiles contain premultiplied BGRA bytes for a top-down Windows DIB. Image
// scaling is symmetric in R/G/B, so no channel conversion is needed here.
func (frames *Frames) Draw(variant string, pose Pose, out []byte, side int) error {
	return frames.DrawKey(Name(variant, pose), out, side)
}

func (frames *Frames) DrawKey(key string, out []byte, side int) error {
	entry := frames.entries[key]
	if entry == nil || entry.UncompressedSize64 != Tile*Tile*4 {
		return fmt.Errorf("找不到所需帧 %s", key)
	}
	in, err := entry.Open()
	if err != nil {
		return err
	}
	defer in.Close()
	if _, err = io.ReadFull(in, frames.tile.Pix); err != nil {
		return err
	}
	// Read through EOF to verify the CRC recorded by the build tool.
	if _, err = in.Read(frames.tile.Pix[:1]); err != io.EOF {
		return fmt.Errorf("帧校验失败 %v", err)
	}
	if side == Tile {
		copy(out, frames.tile.Pix)
		return nil
	}
	dst := &image.RGBA{Pix: out, Stride: 4 * side, Rect: image.Rect(0, 0, side, side)}
	draw.BiLinear.Scale(dst, dst.Rect, frames.tile, frames.tile.Rect, draw.Src, nil)
	return nil
}
