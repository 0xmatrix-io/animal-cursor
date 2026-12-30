package main

import (
	"image"
	"image/color"
	"image/draw"
	"math"
	"strconv"

	"animal-cursor/internal/cat"
	xdraw "golang.org/x/image/draw"
	"golang.org/x/image/vector"
)

const (
	ink          = 0x191917
	secondaryInk = 0x514f48
	amber        = 0xffc746
	paper        = 0xfffefa
	track        = 0xf2f1ed
	softGold     = 0xffefc1
)

type panelText struct {
	box         image.Rectangle
	value       string
	color, size int
	bold, left  bool
}

type panelPainter struct {
	// The atlas and top-down Windows DIB both use premultiplied BGRA.
	dst   *image.RGBA
	scale float64
	atlas *cat.Frames
	art   func(string) image.Image
	text  []panelText
	err   error
}

func (p *panelPainter) scaled(b image.Rectangle) image.Rectangle {
	return image.Rect(pixel(b.Min.X, p.scale), pixel(b.Min.Y, p.scale), pixel(b.Max.X, p.scale), pixel(b.Max.Y, p.scale))
}

func brush(rgb int) *image.Uniform {
	return image.NewUniform(color.RGBA{byte(rgb), byte(rgb >> 8), byte(rgb >> 16), 255})
}

// Use antialiased corners even at 100% DPI. All colors are specified in RGB.
func (p *panelPainter) round(box image.Rectangle, radius, fill int) {
	b := p.scaled(box)
	if b.Empty() {
		return
	}
	if radius == 0 {
		draw.Draw(p.dst, b, brush(fill), image.Point{}, draw.Src)
		return
	}
	w, h := float32(b.Dx()), float32(b.Dy())
	r := min(float32(radius)*float32(p.scale), w/2, h/2)
	const k = .448
	z := vector.NewRasterizer(b.Dx(), b.Dy())
	z.MoveTo(r, 0)
	z.LineTo(w-r, 0)
	z.CubeTo(w-r*k, 0, w, r*k, w, r)
	z.LineTo(w, h-r)
	z.CubeTo(w, h-r*k, w-r*k, h, w-r, h)
	z.LineTo(r, h)
	z.CubeTo(r*k, h, 0, h-r*k, 0, h-r)
	z.LineTo(0, r)
	z.CubeTo(0, r*k, r*k, 0, r, 0)
	z.ClosePath()
	z.Draw(p.dst, b, brush(fill), image.Point{})
}
func (p *panelPainter) polygon(x, y, fill int, points ...image.Point) {
	var bounds image.Rectangle
	for _, pt := range points {
		bounds = bounds.Union(image.Rect(pt.X, pt.Y, pt.X+1, pt.Y+1))
	}
	b := p.scaled(bounds.Add(image.Pt(x, y)))
	z := vector.NewRasterizer(b.Dx(), b.Dy())
	for i, pt := range points {
		dx, dy := float32(float64(x+pt.X)*p.scale-float64(b.Min.X)), float32(float64(y+pt.Y)*p.scale-float64(b.Min.Y))
		if i == 0 {
			z.MoveTo(dx, dy)
		} else {
			z.LineTo(dx, dy)
		}
	}
	z.ClosePath()
	z.Draw(p.dst, b, brush(fill), image.Point{})
}
func (p *panelPainter) dot(x, y, r, fill int) { p.round(image.Rect(x-r, y-r, x+r, y+r), r, fill) }

func (p *panelPainter) cursorIcon(key string, x, y int) {
	if key == "system" {
		p.polygon(x, y, ink, image.Pt(-7, -10), image.Pt(9, 3), image.Pt(2, 3), image.Pt(6, 10), image.Pt(2, 12), image.Pt(-2, 5), image.Pt(-7, 10))
		return
	}
	src := p.art(key)
	if src == nil {
		if key == "custom" {
			p.round(image.Rect(x-9, y-1, x+9, y+1), 1, ink)
			p.round(image.Rect(x-1, y-9, x+1, y+9), 1, ink)
		}
		return
	}
	p.picture(src, image.Rect(x-15, y-15, x+15, y+15))
}

func (p *panelPainter) picture(src image.Image, box image.Rectangle) {
	b := cursorFit(src.Bounds(), p.scaled(box))
	icon := image.NewRGBA(image.Rect(0, 0, b.Dx(), b.Dy()))
	xdraw.CatmullRom.Scale(icon, icon.Bounds(), src, src.Bounds(), draw.Src, nil)
	for i := 0; i < len(icon.Pix); i += 4 {
		icon.Pix[i], icon.Pix[i+2] = icon.Pix[i+2], icon.Pix[i]
	}
	draw.Draw(p.dst, b, icon, image.Point{}, draw.Over)
}

func (p *panelPainter) pet(key string, x, y, side int, clip image.Rectangle) {
	n := pixel(side, p.scale)
	tile := image.NewRGBA(image.Rect(0, 0, n, n))
	if err := p.atlas.DrawKey(key, tile.Pix, n); err != nil {
		p.err = err
		return
	}
	b := tile.Bounds().Add(image.Pt(pixel(x, p.scale)-n/2, pixel(y, p.scale)-n/2))
	crop := b.Intersect(p.scaled(clip))
	draw.Draw(p.dst, crop, tile, crop.Min.Sub(b.Min), draw.Over)
}

func (p *panelPainter) label(box image.Rectangle, text string, rgb, size int, bold, left bool) {
	p.text = append(p.text, panelText{p.scaled(box), text, rgb, size, bold, left})
}

func (p *panelPainter) controls(prefs cat.Settings, items []panelControl, hover, down, focus uintptr) {
	p.text = p.text[:0]
	p.round(image.Rect(0, 0, panelWidth, panelHeight), 16, 0xdcdad2)
	p.round(image.Rect(1, 1, panelWidth-1, panelHeight-1), 15, paper)
	p.label(image.Rect(49, 7, 213, 45), "动物光标", ink, 17, true, true)
	for i, title := range []string{"毛色", "双猫同行", "大小", "停下距离", "鼠标样式"} {
		y := 248 + i*42
		c := ink
		if i == 1 && cat.Partner(prefs.Shape).IsDog() {
			c = 0xa6a49c
		}
		h := 36
		if i == 4 {
			h = 23
		}
		p.label(image.Rect(17, y, 92, y+h), title, c, 13, true, true)
		if i < 4 {
			p.round(image.Rect(93, y, 348, y+36), 11, track)
		}
	}
	for _, c := range items {
		b := c.box
		x, y := (b.Min.X+b.Max.X)/2, (b.Min.Y+b.Max.Y)/2
		rgb, fill := secondaryInk, track
		if c.id == hover {
			fill = 0xe9e7df
		}
		if c.disabled {
			rgb = 0xa7a59c
		}
		if c.id == focus {
			p.round(b.Inset(-2), 11, 0xb27800)
		}
		if c.id == down {
			fill = 0xe6decb
		}
		switch {
		case c.id == moreStylesID:
			if c.active {
				fill = softGold
			}
			p.round(b, 14, fill)
			if c.active {
				p.cursorIcon(prefs.CursorStyle, b.Min.X+19, y)
				b.Min.X += 32
			}
			p.label(image.Rect(b.Min.X+4, b.Min.Y, b.Max.X-20, b.Max.Y), c.label, ink, 12, true, false)
			p.label(image.Rect(b.Max.X-23, b.Min.Y, b.Max.X-4, b.Max.Y), "›", ink, 18, true, false)
		case c.id == 1:
			if c.active {
				fill = amber
			}
			p.round(b, 16, fill)
			if c.active {
				p.polygon(x-15, y, ink, image.Pt(-4, -6), image.Pt(5, 0), image.Pt(-4, 6))
			} else {
				for _, dx := range []int{-20, -14} {
					p.round(image.Rect(x+dx, y-5, x+dx+3, y+5), 1, ink)
				}
			}
			p.label(image.Rect(b.Min.X+15, b.Min.Y, b.Max.X, b.Max.Y), c.label, ink, 13, true, false)
		case c.id == moreID:
			p.round(b, 16, fill)
			for _, dx := range []int{-6, 0, 6} {
				p.dot(x+dx, y, 2, ink)
			}
		case c.id == 2:
			p.round(b, 16, fill)
			p.label(b, c.label, rgb, 13, false, false)
		case c.id == 5:
			p.label(image.Rect(17, b.Min.Y, 192, b.Max.Y), c.label, ink, 13, true, true)
			fill = 0xcccac2
			if c.active {
				fill = amber
			}
			if c.id == focus {
				p.round(b, 12, paper)
			}
			p.round(image.Rect(x-20, y-12, x+20, y+12), 12, fill)
			if c.active {
				p.dot(x+8, y, 9, ink)
			} else {
				p.dot(x-8, y, 9, 0xffffff)
			}
		case c.id >= 20 && c.id < 24 || c.id >= 60:
			if c.active {
				p.round(b, 11, 0xe8ab1b)
				p.round(b.Inset(2), 9, softGold)
				rgb = ink
			} else {
				p.round(b, 11, fill)
			}
			if c.id < 60 {
				coat := "black"
				if c.id == 21 {
					coat = "orange"
				}
				variant := cat.Variant(coat, cat.Companions[c.id-20].Shape)
				p.pet(cat.DisplayName(variant, cat.Pose{Name: "idle", Heading: 2}, .6), x, b.Min.Y+24, 55, b)
			} else {
				p.cursorIcon(cat.CursorStyles[c.id-60].Key, x, b.Min.Y+18)
			}
			p.label(image.Rect(b.Min.X, b.Max.Y-24, b.Max.X, b.Max.Y-3), c.label, rgb, 12, c.active, false)
		default:
			if c.active {
				rgb, fill = 0xffffff, ink
			}
			p.round(b, 9, fill)
			if c.id == 3 || c.id == 4 {
				swatches := [2]int{0x30302e, 0xf5a850}
				switch prefs.Shape {
				case "golden":
					swatches = [2]int{0xc78b36, 0xf8d898}
				case "puppy":
					swatches = [2]int{0x644832, 0xffdfb2}
				}
				p.dot(x-18, y, 7, 0xdad4c7)
				p.dot(x-18, y, 6, swatches[c.id-3])
				b.Min.X += 16
			}
			p.label(b, c.label, rgb, 13, c.active, false)
		}
	}
}

var previewBox = image.Rect(16, 52, 348, 153)

func (p *panelPainter) preview(prefs cat.Settings, t, callAge float64) {
	p.round(previewBox, 14, 0xffefc6)
	for _, center := range []image.Point{{50, 87}, {304, 120}} {
		p.polygon(center.X, center.Y, 0xeab338, image.Pt(0, -6), image.Pt(2, -2), image.Pt(6, 0), image.Pt(2, 2), image.Pt(0, 6), image.Pt(-2, 2), image.Pt(-6, 0), image.Pt(-2, -2))
	}
	p.dot(76, 124, 2, 0xf6ca60)
	p.dot(313, 80, 3, 0xfffaf0)
	n := [...]int{91, 113, 130}[prefs.Size]
	shift := [...]int{0, 12, 26}[prefs.Distance]
	pointerX, pointerY := panelWidth/2-9+n*2/5+shift, 95
	count := 1
	if prefs.Paired() {
		count = 2
		pointerX, pointerY = panelWidth/2, 116
	}
	for i := 0; i < count; i++ {
		key := cat.Variant(prefs.Coat, prefs.Shape)
		heading, x := 2, panelWidth/2-9
		phase := t + float64(i)*1.3
		if count == 2 {
			heading = 1 + i*2
			gap := .37*float64(n) + 7 + .4*float64(shift) + 2*math.Cos(t*2)
			x = panelWidth/2 + (2*i-1)*int(math.Round(gap))
			if i == 1 {
				key = cat.Variant(prefs.CompanionCat, prefs.Shape)
			}
		}
		action, age := "idle", phase
		if i == 0 && callAge >= 0 && callAge < cat.Clips["meow"].Duration {
			action, age = "meow", callAge
		}
		clip := cat.Clips[action]
		pose := cat.Pose{Name: action, Heading: heading, Frame: int(age*float64(clip.Frames)/clip.Duration) % clip.Frames}
		p.pet(cat.DisplayName(key, pose, phase), x, 102, n, previewBox.Inset(1))
	}
	if prefs.CursorStyle == "custom" && p.art("custom") != nil {
		size := prefs.CursorSize
		x, y := pointerX-size/2, pointerY-size/2
		p.picture(p.art("custom"), image.Rect(x, y, x+size, y+size))
	} else {
		p.cursorIcon(prefs.CursorStyle, pointerX, pointerY)
	}
}

func (p *panelPainter) editor(d *cursorDraft, items []panelControl, hover, down, focus uintptr) {
	p.text = p.text[:0]
	p.round(image.Rect(0, 0, panelWidth, panelHeight), 16, 0xdcdad2)
	p.round(image.Rect(1, 1, panelWidth-1, panelHeight-1), 15, paper)
	p.label(image.Rect(82, 7, 281, 45), "自定义光标", ink, 17, true, false)
	p.round(image.Rect(16, 52, 348, 324), 14, track)
	p.label(image.Rect(17, 326, 261, 355), "点击或拖动图片，设置点击位置", secondaryInk, 13, false, true)
	p.label(image.Rect(284, 375, 348, 411), strconv.Itoa(d.size)+" px", ink, 12, true, false)
	p.round(image.Rect(16, 416, 348, 484), 12, softGold)
	p.label(image.Rect(30, 423, 236, 451), "实际大小", ink, 13, true, true)
	p.label(image.Rect(30, 449, 236, 476), "图片仅保存在这台电脑上", secondaryInk, 12, false, true)
	px := 287 - d.size/2
	py := 450 - d.size/2
	p.picture(d.art, image.Rect(px, py, px+d.size, py+d.size))
	for _, item := range items {
		b := item.box
		if item.id == focus {
			p.round(b.Inset(-2), 11, 0xb27800)
		}
		switch item.id {
		case editorImage:
			p.round(b, 0, 0xffffff)
			for y := 0; y < b.Dy(); y += 12 {
				for x := (y / 12) % 2 * 12; x < b.Dx(); x += 24 {
					cell := image.Rect(x, y, x+12, y+12).Add(b.Min).Intersect(b)
					p.round(cell, 0, 0xe8e7e3)
				}
			}
			p.picture(d.art, b)
			mark := hotspot(cursorFit(d.art.Bounds(), b), d.x, d.y)
			p.dot(mark.X, mark.Y, 9, ink)
			p.dot(mark.X, mark.Y, 7, 0xffffff)
			p.dot(mark.X, mark.Y, 5, 0xe64331)
			p.dot(mark.X, mark.Y, 2, 0xffffff)
		case editorSize:
			x := b.Min.X + pixel(b.Dx()-1, float64(d.size-16)/48)
			y := (b.Min.Y + b.Max.Y) / 2
			p.round(b, 9, paper)
			p.round(image.Rect(b.Min.X, y-3, b.Max.X, y+3), 3, 0xe2e0db)
			p.round(image.Rect(b.Min.X, y-3, x, y+3), 3, amber)
			p.dot(x, y, 9, ink)
			p.dot(x, y, 4, amber)
		default:
			background, foreground := track, ink
			if item.id == hover {
				background = 0xe8e5dd
			}
			if item.id == editorSave {
				background, foreground = ink, paper
			}
			if item.id == down {
				background, foreground = amber, ink
			}
			if item.disabled {
				foreground = 0xa6a49c
			}
			p.round(b, 11, background)
			p.label(b, item.label, foreground, 14, item.id == editorSave, false)
		}
	}
}
