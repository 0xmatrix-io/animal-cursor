package main

import (
	"bytes"
	"image"
	"image/png"
	"os"
	"path/filepath"
	"testing"

	"animal-cursor/internal/cat"
)

func TestPanelBoundsAndFocus(t *testing.T) {
	for _, work := range []cat.Rect{{Left: -1920, Top: -180, Right: 0, Bottom: 860}, {Right: 1366, Bottom: 704}, {Left: 80, Top: 60, Right: 880, Bottom: 565}} {
		area := image.Rect(int(work.Left), int(work.Top), int(work.Right), int(work.Bottom))
		for _, dpi := range []float64{1, 1.25, 1.5, 2, 3} {
			for _, x := range []int32{work.Left, work.Right} {
				for _, y := range []int32{work.Top, work.Bottom} {
					r, scale := panelBounds(cat.Point{X: x, Y: y}, work, dpi)
					if !r.In(area.Inset(9)) || r.Empty() || scale > dpi || r.Dy() != pixel(panelHeight, scale) || r.Dx() != pixel(panelWidth, scale) {
						t.Fatal("popup out of work area", r, scale, work)
					}
				}
			}
		}
	}
	for _, pet := range cat.Companions {
		for index, style := range cat.CursorStyles {
			s := cat.DecodeSettings(nil)
			s.Shape, s.CompanionCat, s.CursorStyle = pet.Shape, "black", style.Key
			items := panelControls(s, false)
			active := map[uintptr]bool{}
			enabled := map[uintptr]bool{}
			for i, c := range items {
				if !c.box.In(image.Rect(0, 0, panelWidth, panelHeight)) || c.box.Dy() < 30 {
					t.Fatal("bad target", c)
				}
				for _, prev := range items[:i] {
					if c.box.Overlaps(prev.box) || c.id == prev.id {
						t.Fatal("overlapping or duplicate control", c, prev)
					}
				}
				center := c.box.Min.Add(c.box.Max).Div(2)
				got := hit(items, center)
				if c.disabled {
					if got != 0 || !pet.IsDog() || c.id < 50 || c.id > 52 {
						t.Fatal("disabled control is interactive", c, got)
					}
					continue
				}
				if c.id != got {
					t.Fatal("wrong action", c, got)
				}
				active[c.id] = c.active
				enabled[c.id] = true
			}
			if !active[uintptr(60+index)] || !active[3] || !active[31] || !active[11] || active[51] == pet.IsDog() {
				t.Fatal("wrong selections", s, active)
			}
			focus := uintptr(0)
			for i := 0; i < len(items); i++ {
				old := focus
				focus = nextControl(items, old, false)
				if focus == 1 && i > 0 {
					break
				}
				if old != 0 && nextControl(items, focus, true) != old {
					t.Fatal("lost reverse navigation", old, focus)
				}
				delete(enabled, focus)
			}
			if len(enabled) != 0 {
				t.Fatal("cannot reach controls by keyboard", enabled)
			}
		}
	}
}

func panelTestPainter(t *testing.T, scale float64) *panelPainter {
	t.Helper()
	data, err := os.ReadFile("assets/frames.zip")
	if err != nil {
		t.Fatal(err)
	}
	atlas, err := cat.OpenFrames(data)
	if err != nil {
		t.Fatal(err)
	}
	art := func(key string) image.Image {
		if key == "custom" {
			return nil
		}
		file, err := os.Open(filepath.Join("cursors", key+".png"))
		if err != nil {
			t.Fatal(err)
		}
		defer file.Close()
		img, err := png.Decode(file)
		if err != nil {
			t.Fatal(err)
		}
		return img
	}
	return &panelPainter{scale: scale, dst: image.NewRGBA(image.Rect(0, 0, pixel(panelWidth, scale), pixel(panelHeight, scale))), art: art, atlas: atlas}
}

func TestPanelPainting(t *testing.T) {
	p := panelTestPainter(t, 1.25)
	prefs := cat.DecodeSettings(nil)
	for _, shape := range cat.Companions {
		prefs.Shape = shape.Shape
		for _, other := range []string{"off", "black", "orange"} {
			prefs.CompanionCat = other
			p.controls(prefs, panelControls(prefs, false), 0, 0, 0)
			for _, label := range p.text {
				if !label.box.In(p.dst.Bounds()) || label.box.Dx() < pixel(len([]rune(label.value))*label.size, p.scale) {
					t.Fatal("clipped text", label)
				}
			}
			p.preview(prefs, 0, -1)
			before := bytes.Clone(p.dst.Pix)
			p.preview(prefs, 1.38, .38)
			if p.err != nil || bytes.Equal(before, p.dst.Pix) {
				t.Fatal("missing preview movement", shape, other, p.err)
			}
			if !bytes.Equal(before[:p.dst.Stride*pixel(previewBox.Min.Y, p.scale)], p.dst.Pix[:p.dst.Stride*pixel(previewBox.Min.Y, p.scale)]) {
				t.Fatal("overdraw in header")
			}
		}
	}
}
