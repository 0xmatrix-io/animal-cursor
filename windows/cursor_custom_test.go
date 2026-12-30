package main

import (
	"bytes"
	"encoding/base64"
	"image"
	"image/color"
	"image/draw"
	"image/png"
	"os"
	"path/filepath"
	"testing"

	"animal-cursor/internal/cat"
)

func testPNG(t *testing.T, w, h int, alpha uint8) []byte {
	t.Helper()
	src := image.NewNRGBA(image.Rect(0, 0, w, h))
	draw.Draw(src, src.Bounds(), image.NewUniform(color.NRGBA{R: 200, G: 110, B: 26, A: alpha}), image.Point{}, draw.Src)
	var buf bytes.Buffer
	if err := png.Encode(&buf, src); err != nil {
		t.Fatal(err)
	}
	return buf.Bytes()
}

func TestCursorLocalImport(t *testing.T) {
	raw := append(testPNG(t, 650, 325, 210), []byte("unrelated metadata")...)
	d, err := importPointer(bytes.NewReader(raw))
	if err != nil {
		t.Fatal(err)
	}
	if d.art.Bounds() != image.Rect(0, 0, 256, 128) || d.size != 32 || d.x != .5 || d.y != .5 {
		t.Fatal("lost aspect ratio or defaults", d.art.Bounds())
	}
	normalized, err := base64.StdEncoding.DecodeString(d.encoded)
	if err != nil || bytes.Contains(normalized, []byte("unrelated metadata")) {
		t.Fatal("input metadata retained")
	}
	d.size, d.x, d.y = 64, .083, .76
	prefs := d.apply(cat.DecodeSettings(nil))
	dir := t.TempDir()
	for _, style := range []string{"custom", "system", "laser", "custom"} {
		prefs.CursorStyle = style
		if err = savePreferences(dir, prefs); err != nil {
			t.Fatal(err)
		}
		data, err := os.ReadFile(filepath.Join(dir, "settings.json"))
		if err != nil {
			t.Fatal(err)
		}
		loaded := cat.DecodeSettings(data)
		img := restorePointerImage(&loaded)
		if loaded != prefs || img == nil || img.Bounds() != d.art.Bounds() {
			t.Fatal("settings not restored", style)
		}
	}
	entries, err := os.ReadDir(dir)
	if err != nil || len(entries) != 1 {
		t.Fatal("left files behind", entries)
	}
	const html = `<html data-cursor-style="system">`
	if got := string(cat.Playground([]byte(html), prefs)); got != html {
		t.Fatal("leaked custom cursor into HTML")
	}
}

func TestCursorRejectInvalid(t *testing.T) {
	for _, data := range [][]byte{[]byte("not a PNG"), testPNG(t, 20, 20, 0), testPNG(t, 4097, 1, 255), testPNG(t, 1, 4097, 255), make([]byte, maxCursorBytes+1), testPNG(t, 32, 32, 255)[:50]} {
		if _, err := importPointer(bytes.NewReader(data)); err == nil {
			t.Fatal("invalid cursor accepted", len(data))
		}
	}
	prefs := cat.DecodeSettings([]byte(`{"CursorStyle":"custom","CursorPNG":"invalid","CursorHotX":2,"CursorHotY":-1,"CursorSize":200}`))
	if img := restorePointerImage(&prefs); img != nil || prefs != cat.DecodeSettings(nil) {
		t.Fatal("did not fall back to the original system pointer")
	}
}

func TestCursorEditorCoordinates(t *testing.T) {
	for _, shape := range []image.Point{{X: 100, Y: 50}, {X: 120, Y: 120}, {X: 30, Y: 90}} {
		d, err := importPointer(bytes.NewReader(testPNG(t, shape.X, shape.Y, 255)))
		if err != nil {
			t.Fatal(err)
		}
		rect := cursorFit(d.art.Bounds(), editBox)
		d.point(editorImage, rect.Min)
		if d.x != 0 || d.y != 0 {
			t.Fatal("wrong top left hot spot")
		}
		d.point(editorImage, rect.Max.Sub(image.Pt(1, 1)))
		if d.x != 1 || d.y != 1 {
			t.Fatal("wrong bottom right hot spot")
		}
		for _, dpi := range []float64{1, 1.25, 1.5, 2, 3, 4} {
			for _, size := range []int{16, 32, 41, 64} {
				n := pixel(size, dpi)
				img, fit := cursorRaster(d.art, n)
				if !visibleBitmap(img) || max(fit.Dx(), fit.Dy()) != n || hotspot(fit, d.x, d.y) != fit.Max.Sub(image.Pt(1, 1)) || hotspot(fit, 0, 0) != fit.Min {
					t.Fatal("wrong bitmap hotspot", fit, n)
				}
				if fit != img.Rect && img.RGBAAt(0, 0).A != 0 {
					t.Fatal("padded area should be transparent")
				}
			}
		}
		for _, n := range []int{16, 21, 35, 48, 64} {
			x := sliderBox.Min.X + pixel(sliderBox.Dx()-1, float64(n-16)/48)
			d.point(editorSize, image.Pt(x, 391))
			if d.size != n {
				t.Fatal("wrong logical size", d.size, n)
			}
		}
		p := &panelPainter{scale: 1.25, dst: image.NewRGBA(image.Rect(0, 0, 455, 690))}
		items := editControls(d)
		p.editor(d, items, 0, 0, editorImage)
		for _, label := range p.text {
			if !label.box.In(p.dst.Bounds()) || label.box.Dx() < pixel(len([]rune(label.value))*label.size, p.scale) {
				t.Fatal("clipped label", label)
			}
		}
		if hit(items, rect.Min) != editorImage || hit(items, sliderBox.Min) != editorSize || hit(items, image.Pt(182, 519)) != editorSave {
			t.Fatal("wrong editor hit target")
		}
	}
}
