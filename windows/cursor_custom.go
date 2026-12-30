package main

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"errors"
	"image"
	"image/png"
	"io"
	"math"
	"os"
	"path/filepath"

	"animal-cursor/internal/cat"
	xdraw "golang.org/x/image/draw"
)

const (
	maxCursorBytes = 8 << 20
	maxCursorSide  = 4096
	storedSide     = 256
)

type cursorDraft struct {
	art     image.Image
	encoded string
	size    int
	x, y    float64
}

// A single fit calculation drives the editor, preview, Windows bitmap and
// click coordinates. X/Y describe the image itself, excluding letterboxing.
func cursorFit(src, box image.Rectangle) image.Rectangle {
	scale := min(float64(box.Dx())/float64(src.Dx()), float64(box.Dy())/float64(src.Dy()))
	w, h := max(1, pixel(src.Dx(), scale)), max(1, pixel(src.Dy(), scale))
	x, y := box.Min.X+(box.Dx()-w)/2, box.Min.Y+(box.Dy()-h)/2
	return image.Rect(x, y, x+w, y+h)
}

func hotspot(b image.Rectangle, x, y float64) image.Point {
	return image.Pt(b.Min.X+pixel(b.Dx()-1, x), b.Min.Y+pixel(b.Dy()-1, y))
}

func cursorRaster(src image.Image, side int) (*image.RGBA, image.Rectangle) {
	img := image.NewRGBA(image.Rect(0, 0, side, side))
	target := cursorFit(src.Bounds(), img.Bounds())
	xdraw.CatmullRom.Scale(img, target, src, src.Bounds(), xdraw.Src, nil)
	return img, target
}

func visibleBitmap(img *image.RGBA) bool {
	for i := 3; i < len(img.Pix); i += 4 {
		if img.Pix[i] >= 24 {
			return true
		}
	}
	return false
}

func decodePointer(data []byte, limit int) (image.Image, error) {
	cfg, err := png.DecodeConfig(bytes.NewReader(data))
	if err != nil {
		return nil, errors.New("请选择有效的 PNG 图片。")
	}
	if cfg.Width < 1 || cfg.Height < 1 || cfg.Width > limit || cfg.Height > limit {
		return nil, errors.New("图片过大，请选择宽高不超过 4096 像素的 PNG。")
	}
	img, err := png.Decode(bytes.NewReader(data))
	if err != nil {
		return nil, errors.New("PNG 图片无法读取，请重新导出。")
	}
	// An empty / almost transparent image would hide the system cursor.
	small, _ := cursorRaster(img, 16)
	if !visibleBitmap(small) {
		return nil, errors.New("这张图片在小尺寸下不可见，请选择更清晰的图片。")
	}
	return img, nil
}

func importPointer(r io.Reader) (*cursorDraft, error) {
	data, err := io.ReadAll(io.LimitReader(r, maxCursorBytes+1))
	if err != nil {
		return nil, errors.New("无法读取图片。")
	}
	if len(data) > maxCursorBytes {
		return nil, errors.New("请选择不超过 8 MB 的 PNG 图片。")
	}
	img, err := decodePointer(data, maxCursorSide)
	if err != nil {
		return nil, err
	}
	// Store just the resampled pixels. Re-encoding also drops arbitrary
	// metadata and avoids retaining the original path or file contents.
	n := min(storedSide, max(img.Bounds().Dx(), img.Bounds().Dy()))
	b := cursorFit(img.Bounds(), image.Rect(0, 0, n, n))
	out := image.NewRGBA(image.Rect(0, 0, b.Dx(), b.Dy()))
	xdraw.CatmullRom.Scale(out, out.Bounds(), img, img.Bounds(), xdraw.Src, nil)
	var normalized bytes.Buffer
	if err = png.Encode(&normalized, out); err != nil {
		return nil, err
	}
	return &cursorDraft{art: out, encoded: base64.StdEncoding.EncodeToString(normalized.Bytes()), size: 32, x: .5, y: .5}, nil
}

func restorePointerImage(prefs *cat.Settings) image.Image {
	code := prefs.CursorPNG
	if code != "" && len(code) <= 512<<10 {
		if data, err := base64.StdEncoding.DecodeString(code); err == nil {
			if img, err := decodePointer(data, storedSide); err == nil {
				return img
			}
		}
	}
	prefs.CursorPNG = ""
	if prefs.CursorStyle == "custom" {
		prefs.CursorStyle = "system"
	}
	return nil
}

func (d *cursorDraft) apply(prefs cat.Settings) cat.Settings {
	prefs.CursorStyle, prefs.CursorPNG, prefs.CursorSize = "custom", d.encoded, d.size
	prefs.CursorHotX, prefs.CursorHotY = d.x, d.y
	return prefs
}

// Keep the bitmap and its geometry in the same settings transaction.
// Canceling the picker or a failed write leaves the previous cursor intact.
func savePreferences(dir string, prefs cat.Settings) error {
	data, err := json.Marshal(prefs)
	if err != nil {
		return err
	}
	if err = os.MkdirAll(dir, 0700); err != nil {
		return err
	}
	file, err := os.CreateTemp(dir, ".settings-*.tmp")
	if err != nil {
		return err
	}
	defer os.Remove(file.Name())
	if _, err = file.Write(data); err == nil {
		err = file.Sync()
	}
	if closeErr := file.Close(); err == nil {
		err = closeErr
	}
	if err != nil {
		return err
	}
	return os.Rename(file.Name(), filepath.Join(dir, "settings.json"))
}

const (
	customID   uintptr = 65
	editorBack uintptr = 70 + iota
	editorImage
	editorReplace
	editorMinus
	editorSize
	editorPlus
	editorCenter
	editorSave
)

var editBox = image.Rect(60, 66, 304, 310)
var sliderBox = image.Rect(59, 375, 240, 411)

func editControls(d *cursorDraft) []panelControl {
	return []panelControl{
		{editorBack, image.Rect(16, 10, 78, 42), "取消", false, false},
		{editorReplace, image.Rect(261, 10, 348, 42), "更换图片", false, false},
		{editorImage, editBox, "", false, false},
		{editorCenter, image.Rect(265, 322, 348, 354), "热点居中", false, false},
		{editorMinus, image.Rect(16, 375, 52, 411), "−", false, d.size <= 16},
		{editorSize, sliderBox, "", false, false},
		{editorPlus, image.Rect(248, 375, 284, 411), "+", false, d.size >= 64},
		{editorSave, image.Rect(16, 494, 348, 536), "使用此光标", true, false},
	}
}

func normalized(value, start, length int) float64 {
	return min(1, max(0, float64(value-start)/float64(max(1, length-1))))
}
func (d *cursorDraft) point(id uintptr, pt image.Point) {
	switch id {
	case editorImage:
		b := cursorFit(d.art.Bounds(), editBox)
		d.x, d.y = normalized(pt.X, b.Min.X, b.Dx()), normalized(pt.Y, b.Min.Y, b.Dy())
	case editorSize:
		d.size = 16 + int(math.Round(48*normalized(pt.X, sliderBox.Min.X, sliderBox.Dx())))
	}
}
