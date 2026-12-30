package main

import (
	"image"
	"math"

	"animal-cursor/internal/cat"
)

var labels = [3]string{"小", "中", "大"}
var distances = [3]string{"近", "中", "远"}
var secondCats = [3]struct{ key, title string }{
	{"off", "关闭"}, {"black", "第二只黑猫"}, {"orange", "第二只橘猫"},
}

// Layout and hit testing share these coordinates, in logical pixels.
// The command identifiers are identical to the tray menu's.
const panelWidth, panelHeight, moreID = 364, 552, 9

type panelControl struct {
	id               uintptr
	box              image.Rectangle
	label            string
	active, disabled bool
}

func panelControls(p cat.Settings, paused bool) []panelControl {
	partner := cat.Partner(p.Shape)
	pause := "暂停"
	if paused {
		pause = "继续"
	}
	items := []panelControl{
		{1, image.Rect(245, 10, 313, 42), pause, paused, false},
		{moreID, image.Rect(318, 10, 350, 42), "", false, false},
	}
	for i, c := range cat.Companions {
		x := 16 + i*85
		items = append(items, panelControl{uintptr(20 + i), image.Rect(x, 164, x+77, 236), c.Name, c.Shape == partner.Shape, false})
	}
	addRow := func(y int, first uintptr, choices []string, selected int, disabled bool) {
		for i, title := range choices {
			x := 96 + 249*i/len(choices)
			right := 96 + 249*(i+1)/len(choices)
			items = append(items, panelControl{first + uintptr(i), image.Rect(x, y+3, right, y+33), title, i == selected && !disabled, disabled})
		}
	}
	coat := 0
	if p.Coat == "orange" {
		coat = 1
	}
	addRow(248, 3, []string{partner.Black, partner.Orange}, coat, false)
	other := 0
	for i, c := range secondCats {
		if c.key == p.CompanionCat {
			other = i
		}
	}
	addRow(290, 50, []string{"关闭", "黑猫", "橘猫"}, other, partner.IsDog())
	addRow(332, 10, labels[:], p.Size, false)
	addRow(374, 30, distances[:], p.Distance, false)
	if len(themes) > 0 {
		title, left := "更多样式", 250
		theme, active := findTheme(p.CursorStyle)
		if active {
			title, left = theme.Name, 132
		}
		items = append(items, panelControl{moreStylesID, image.Rect(left, 412, 348, 442), title, active, false})
	}
	for i, c := range cat.CursorStyles {
		x := 16 + i*56
		items = append(items, panelControl{uintptr(60 + i), image.Rect(x, 443, x+52, 500), c.Title, c.Key == p.CursorStyle, false})
	}
	return append(items,
		panelControl{2, image.Rect(209, 511, 296, 543), partner.Call, false, paused || !p.Sound},
		panelControl{5, image.Rect(300, 511, 348, 543), partner.Sound, p.Sound, false})
}

func hit(items []panelControl, pt image.Point) uintptr {
	for _, c := range items {
		if !c.disabled && pt.In(c.box) {
			return c.id
		}
	}
	return 0
}

func nextControl(items []panelControl, from uintptr, reverse bool) uintptr {
	enabled := make([]uintptr, 0, len(items))
	pos := -1
	for _, c := range items {
		if c.disabled {
			continue
		}
		if c.id == from {
			pos = len(enabled)
		}
		enabled = append(enabled, c.id)
	}
	if len(enabled) == 0 {
		return 0
	}
	if reverse {
		return enabled[(max(0, pos)+len(enabled)-1)%len(enabled)]
	}
	return enabled[(pos+1)%len(enabled)]
}

func pixel(x int, scale float64) int { return int(math.Round(float64(x) * scale)) }
func panelBounds(pt cat.Point, work cat.Rect, dpi float64) (image.Rectangle, float64) {
	area := image.Rect(int(work.Left), int(work.Top), int(work.Right), int(work.Bottom))
	padding := min(10, area.Dx()/8, area.Dy()/8)
	area = area.Inset(padding)
	scale := min(max(1, dpi), float64(area.Dx())/panelWidth, float64(area.Dy())/panelHeight)
	w, h := pixel(panelWidth, scale), pixel(panelHeight, scale)
	x := max(area.Min.X, min(int(pt.X)-w/2, area.Max.X-w))
	y := int(pt.Y) - h - padding
	if y < area.Min.Y {
		y = int(pt.Y) + padding
	}
	y = max(area.Min.Y, min(y, area.Max.Y-h))
	return image.Rect(x, y, x+w, y+h), scale
}
