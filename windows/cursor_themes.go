package main

import (
	"bytes"
	"embed"
	"encoding/json"
	"errors"
	"image"
	"image/png"
	"io/fs"
	"strconv"
	"strings"

	"animal-cursor/internal/cat"
)

//go:embed cursors/*.png cursors/themes.json cursors/THIRD-PARTY-NOTICES.txt
var pointerFiles embed.FS

type cursorTheme struct {
	ID   string `json:"id"`
	Name string `json:"name"`
	HotX int    `json:"hotX"`
	HotY int    `json:"hotY"`
}

func (theme cursorTheme) hotspot(size int) image.Point {
	coord := func(v int) int { return min(size-1, (v*size+16)/32) }
	return image.Pt(coord(theme.HotX), coord(theme.HotY))
}

func readThemes(files fs.FS) ([]cursorTheme, error) {
	buf, err := fs.ReadFile(files, "cursors/themes.json")
	if err != nil {
		return nil, err
	}
	var themes []cursorTheme
	if err = json.Unmarshal(buf, &themes); err != nil {
		return nil, err
	}
	seen := map[string]bool{}
	for _, theme := range themes {
		if !cat.IsThemeID(theme.ID) || seen[theme.ID] || strings.TrimSpace(theme.Name) == "" ||
			theme.HotX < 0 || theme.HotY < 0 || theme.HotX > 31 || theme.HotY > 31 {
			return nil, errors.New("光标样式信息无效")
		}
		seen[theme.ID] = true
		if _, err = fs.Stat(files, "cursors/"+theme.ID+".png"); err != nil {
			return nil, err
		}
	}
	return themes, nil
}

var themes, themeErr = readThemes(pointerFiles)

func findTheme(key string) (cursorTheme, bool) {
	for _, theme := range themes {
		if theme.ID == key {
			return theme, true
		}
	}
	return cursorTheme{}, false
}

// Only embedded, explicitly listed themes may be loaded. The custom image
// is managed separately and never read from a path supplied by settings.
var pointerImages = make(map[string]image.Image)

func pointerArt(key string) image.Image {
	if key == "custom" {
		return pointerImages[key]
	}
	switch key {
	case "laser", "paw", "yarn", "feather":
	default:
		if _, ok := findTheme(key); !ok {
			return nil
		}
	}
	if img, ok := pointerImages[key]; ok {
		return img
	}
	data, err := pointerFiles.ReadFile("cursors/" + key + ".png")
	if err != nil {
		return nil
	}
	img, err := png.Decode(bytes.NewReader(data))
	if err != nil || img.Bounds() != image.Rect(0, 0, 128, 128) {
		return nil
	}
	pointerImages[key] = img
	return img
}

const (
	moreStylesID   uintptr = 80
	themeBackID    uintptr = 81
	themeSourcesID uintptr = 82
	themePrevID    uintptr = 83
	themeNextID    uintptr = 84
	themePageID    uintptr = 85
	themeStartID   uintptr = 100
	themePageSize          = 8
)

func themeForCommand(id uintptr) (cursorTheme, bool) {
	if id >= themeStartID && id-themeStartID < uintptr(len(themes)) {
		return themes[id-themeStartID], true
	}
	return cursorTheme{}, false
}

func themePages() int { return max(1, (len(themes)+themePageSize-1)/themePageSize) }

func selectedPage(style string) int {
	for i, theme := range themes {
		if style == theme.ID {
			return i / themePageSize
		}
	}
	return 0
}

func themeControls(p cat.Settings, page int) []panelControl {
	items := []panelControl{
		{themeBackID, image.Rect(16, 10, 78, 42), "返回", false, false},
		{themeSourcesID, image.Rect(286, 10, 348, 42), "来源", false, false},
	}
	pages := themePages()
	page = max(0, min(page, pages-1))
	start := page * themePageSize
	for i, theme := range themes[start:min(len(themes), start+themePageSize)] {
		x, y := 16+i%2*170, 164+i/2*86
		items = append(items, panelControl{themeStartID + uintptr(start+i), image.Rect(x, y, x+162, y+78), theme.Name, p.CursorStyle == theme.ID, false})
	}
	if pages > 1 {
		items = append(items, panelControl{themePrevID, image.Rect(16, 510, 101, 542), "上一页", false, page == 0})
		for i := 0; i < pages; i++ {
			x := (panelWidth-pages*40)/2 + i*40
			items = append(items, panelControl{themePageID + uintptr(i), image.Rect(x+2, 510, x+38, 542), strconv.Itoa(i + 1), page == i, false})
		}
		items = append(items, panelControl{themeNextID, image.Rect(263, 510, 348, 542), "下一页", false, page == pages-1})
	}
	return items
}

func (p *panelPainter) themePage(items []panelControl, hover, down, focus uintptr) {
	p.text = p.text[:0]
	p.round(image.Rect(0, 0, panelWidth, panelHeight), 16, 0xdcdad2)
	p.round(image.Rect(1, 1, panelWidth-1, panelHeight-1), 15, paper)
	p.label(image.Rect(82, 7, 281, 45), "更多样式", ink, 17, true, false)
	for _, item := range items {
		b := item.box
		fill := track
		if item.id == hover {
			fill = 0xe9e7df
		}
		if item.id == down {
			fill = 0xe6decb
		}
		if item.id == focus {
			p.round(b.Inset(-2), 12, 0xb27800)
		}
		font := ink
		if item.disabled {
			font = 0xa7a59c
		}
		if item.active && item.id >= themePageID && item.id < themeStartID {
			p.round(b, 11, ink)
			font = paper
		} else if item.active {
			p.round(b, 11, 0xe8ab1b)
			p.round(b.Inset(2), 9, softGold)
		} else {
			p.round(b, 11, fill)
		}
		if theme, ok := themeForCommand(item.id); ok {
			x, y := b.Min.X+b.Dx()/2, b.Min.Y+27
			if src := p.art(theme.ID); src != nil {
				p.picture(src, image.Rect(x-25, y-25, x+25, y+25))
			}
			b = image.Rect(b.Min.X+4, b.Max.Y-26, b.Max.X-4, b.Max.Y-4)
		}
		p.label(b, item.label, font, 13, item.active, false)
	}
}
