package main

import (
	"bytes"
	"encoding/json"
	"image"
	"testing"
	"testing/fstest"

	"animal-cursor/internal/cat"
)

func TestThemeCatalog(t *testing.T) {
	if themeErr != nil || len(themes) == 0 || len(themes) > 24 {
		t.Fatalf("packaged themes: count=%d err=%v", len(themes), themeErr)
	}
	notes, err := pointerFiles.ReadFile("cursors/THIRD-PARTY-NOTICES.txt")
	if err != nil || len(bytes.TrimSpace(notes)) == 0 {
		t.Fatal("missing theme credits", err)
	}
	for i, theme := range themes {
		key := theme.ID
		id := themeStartID + uintptr(i)
		img := pointerArt(key)
		if img == nil || img.Bounds() != image.Rect(0, 0, 128, 128) {
			t.Fatal("missing theme bitmap", key)
		}
		if got, ok := themeForCommand(id); !ok || got != theme {
			t.Fatal("wrong theme command", theme)
		}
		for _, side := range []int{24, 32, 48, 64, 128, 256} {
			hot := theme.hotspot(side)
			bmp, _ := cursorRaster(img, side)
			if !hot.In(bmp.Rect) || !visibleBitmap(bmp) || side == 32 && hot != image.Pt(theme.HotX, theme.HotY) {
				t.Fatal("invalid cursor raster or click point", theme, side, hot)
			}
		}
		prefs := cat.DecodeSettings(nil)
		prefs.CursorStyle = key
		prefs.CompanionCat = "black"
		prefs.CursorPNG = "keep-local-only"
		data, err := json.Marshal(prefs)
		if err != nil || cat.DecodeSettings(data) != prefs {
			t.Fatal("failed to persist", theme)
		}
		html := cat.Playground([]byte(`<html data-cursor-style="system">`), prefs)
		if string(html) != `<html data-cursor-style="`+key+`">` {
			t.Fatal("wrong playground key", string(html))
		}
		page := selectedPage(key)
		if page != i/themePageSize {
			t.Fatal("lost selected page", key, page)
		}
		items := themeControls(prefs, page)
		if hit(items, image.Pt(310, 25)) != themeSourcesID || hit(items, image.Pt(42, 25)) != themeBackID {
			t.Fatal("missing back or source")
		}
		active := false
		for j, c := range items {
			pt := c.box.Min.Add(c.box.Max).Div(2)
			wantID := c.id
			if c.disabled {
				wantID = 0
			}
			if c.active && c.id == id {
				active = true
			}
			for _, prior := range items[:j] {
				if prior.box.Overlaps(c.box) {
					t.Fatal("overlap", c, prior)
				}
			}
			if !c.box.In(image.Rect(0, 0, panelWidth, panelHeight)) || hit(items, pt) != wantID || c.active != (c.id == id || c.id == themePageID+uintptr(page)) {
				t.Fatal("invalid tile", c)
			}
		}
		if !active {
			t.Fatal("missing selected cursor", key)
		}
		controls := panelControls(prefs, false)
		if hit(controls, image.Pt(309, 426)) != moreStylesID {
			t.Fatal("cannot return to themes")
		}
	}
}

func TestThemeRejectsInvalidKeys(t *testing.T) {
	for _, bad := range []string{"theme-", "blue", "theme-../file", "theme-a\"", "theme-a?b", "theme-<script>", "theme-../cursors/laser"} {
		if cat.IsThemeID(bad) || pointerArt(bad) != nil {
			t.Fatal("accepted invalid theme key", bad)
		}
	}
	if pointerArt("theme-unknown-99") != nil {
		t.Fatal("loaded unlisted asset")
	}
	for _, data := range []string{
		`[{"id":"laser","name":"A","hotX":4,"hotY":1}]`,
		`[{"id":"theme-a","name":"A","hotX":-1,"hotY":1}]`,
		`[{"id":"theme-a","name":"A","hotX":4,"hotY":32}]`,
		`[{"id":"theme-a","name":"A","hotX":4,"hotY":1},{"id":"theme-a","name":"B","hotX":4,"hotY":1}]`,
		`[{"id":"theme-missing","name":"missing","hotX":4,"hotY":1}]`,
	} {
		files := fstest.MapFS{
			"cursors/themes.json": &fstest.MapFile{Data: []byte(data)},
			"cursors/theme-a.png": &fstest.MapFile{},
		}
		if _, err := readThemes(files); err == nil {
			t.Fatal("invalid manifest accepted", data)
		}
	}
}
