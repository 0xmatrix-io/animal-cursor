//go:build windows && amd64

package main

import (
	"image"
	"syscall"
	"unsafe"

	"animal-cursor/internal/cat"
)

var (
	panelBegin        = user.NewProc("BeginPaint")
	panelEnd          = user.NewProc("EndPaint")
	panelRedraw       = user.NewProc("InvalidateRect")
	panelCursor       = user.NewProc("LoadCursorW")
	panelSetCursor    = user.NewProc("SetCursor")
	panelIcon         = user.NewProc("DrawIconEx")
	panelLabel        = user.NewProc("DrawTextW")
	panelFocus        = user.NewProc("SetFocus")
	panelCapture      = user.NewProc("SetCapture")
	panelRelease      = user.NewProc("ReleaseCapture")
	panelTrack        = user.NewProc("TrackMouseEvent")
	panelWindowRegion = user.NewProc("SetWindowRgn")
	panelPref         = user.NewProc("SystemParametersInfoW")
	panelMods         = user.NewProc("GetKeyState")
	panelRegion       = gdi.NewProc("CreateRoundRectRgn")
	panelFont         = gdi.NewProc("CreateFontW")
	panelColor        = gdi.NewProc("SetTextColor")
	panelBkMode       = gdi.NewProc("SetBkMode")
	panelBlit         = gdi.NewProc("BitBlt")
	panelFlush        = gdi.NewProc("GdiFlush")
)

type panelPaintStruct struct {
	dc                   uintptr
	erase                int32
	rect                 cat.Rect
	restore, incremental int32
	reserved             [32]byte
}

type panelMouseTrack struct {
	size, flags uint32
	hwnd        uintptr
	hoverTime   uint32
}

var (
	_ [72]byte = [unsafe.Sizeof(panelPaintStruct{})]byte{}
	_ [24]byte = [unsafe.Sizeof(panelMouseTrack{})]byte{}
)

type settingsPanel struct {
	hwnd, class, hand                 uintptr
	visible, menuOpen, dirty, animate bool
	hover, down, focus                uintptr
	bounds                            image.Rectangle
	items                             []panelControl
	buffer                            surface
	fonts                             map[int]uintptr
	painter                           panelPainter
	edit                              *cursorDraft
	showThemes                        bool
	themePage                         int
	themeCursor                       uintptr
	call, dismissed                   float64
}

func (p *settingsPanel) releaseBuffer() {
	p.buffer.close()
	for _, f := range p.fonts {
		if f != 0 {
			deleteObject.Call(f)
		}
	}
	p.fonts = nil
	p.painter = panelPainter{}
	p.edit = nil
	p.showThemes = false
	p.clearThemeCursor()
}

func (p *settingsPanel) clearThemeCursor() {
	if p.themeCursor == 0 {
		return
	}
	arrow, _, _ := panelCursor.Call(0, normalPointer)
	panelSetCursor.Call(arrow)
	cursorDestroy.Call(p.themeCursor)
	p.themeCursor = 0
}

// Keep the system arrow restored while settings are open, but use a local
// handle to show the selected cursor immediately over its preview.
func (a *app) themePreview() {
	p := &a.panel
	p.clearThemeCursor()
	if !p.showThemes {
		return
	}
	if _, ok := findTheme(a.prefs.CursorStyle); ok && !a.hidden() {
		if art := pointerArt(a.prefs.CursorStyle); art != nil {
			p.themeCursor = newPointer(a.prefs, art, 0)
			if p.themeCursor != 0 {
				panelSetCursor.Call(p.themeCursor)
			}
		}
	}
}

func (p *settingsPanel) dispose() {
	p.releaseBuffer()
	if p.hwnd != 0 {
		winDestroy.Call(p.hwnd)
		p.hwnd = 0
	}
}

func (p *settingsPanel) create(a *app) bool {
	instance, _, _ := instanceHandle.Call(0)
	if p.class == 0 {
		arrow, _, _ := panelCursor.Call(0, 32512)
		p.hand, _, _ = panelCursor.Call(0, 32649)
		wc := windowClass{Style: 0x20000, Name: wide("AnimalCursor.Settings"), Instance: instance, Cursor: arrow, Icon: a.icon, Procedure: syscall.NewCallback(panelWindowProc)}
		wc.Size = uint32(unsafe.Sizeof(wc))
		p.class, _, _ = classRegister.Call(uintptr(unsafe.Pointer(&wc)))
		if p.class == 0 {
			return false
		}
	}
	// An activatable, owned tool window, distinct from the click-through pets.
	p.hwnd, _, _ = winCreate.Call(0x88, p.class, uintptr(unsafe.Pointer(wide("动物光标设置"))), 0x80000000, 0, 0, 1, 1, a.owner, 0, instance, 0)
	return p.hwnd != 0
}

func (a *app) togglePanel() bool {
	p := &a.panel
	if p.visible {
		a.closePanel()
		return true
	}
	// A second click on the tray icon deactivates the popup before the
	// notification arrives. Avoid immediately reopening on that release.
	if a.tracking || p.dismissed > 0 && now()-p.dismissed < .20 {
		return true
	}
	mouse, ok := point()
	var display desktop
	if !ok || !display.refresh(mouse) {
		return false
	}
	var info monitor
	info.size = uint32(unsafe.Sizeof(info))
	if success, _, _ := monitorInfo.Call(display.handle, uintptr(unsafe.Pointer(&info))); success == 0 {
		return false
	}
	b, scale := panelBounds(mouse, info.work, display.scale)
	if p.hwnd == 0 && !p.create(a) {
		return false
	}
	n := int32(max(b.Dx(), b.Dy()))
	if n <= 0 || p.buffer.reset(n) != nil {
		p.releaseBuffer()
		return false
	}
	p.bounds = b
	p.fonts = map[int]uintptr{}
	p.painter = panelPainter{scale: scale, atlas: a.cat.atlas, art: pointerArt, dst: &image.RGBA{Pix: p.buffer.pixels, Stride: 4 * int(n), Rect: image.Rect(0, 0, b.Dx(), b.Dy())}}
	p.hover, p.down, p.focus, p.call = 0, 0, 0, -10
	p.visible, p.dirty, a.tracking = true, true, true
	p.items = panelControls(cat.Settings(a.prefs), a.hidden())
	a.pointer.restore()
	a.hidePets()
	radius := uintptr(pixel(30, scale))
	region, _, _ := panelRegion.Call(0, 0, uintptr(b.Dx()+1), uintptr(b.Dy()+1), radius, radius)
	if region != 0 {
		if ok, _, _ := panelWindowRegion.Call(p.hwnd, region, 0); ok == 0 {
			deleteObject.Call(region)
		}
	}
	show, _, _ := winPosition.Call(p.hwnd, ^uintptr(0), uintptr(b.Min.X), uintptr(b.Min.Y), uintptr(b.Dx()), uintptr(b.Dy()), 0x40)
	if show == 0 {
		a.closePanel()
		return false
	}
	setForeground.Call(p.hwnd)
	panelFocus.Call(p.hwnd)
	var animations int32 = 1
	panelPref.Call(0x1042, 0, uintptr(unsafe.Pointer(&animations)), 0) // SPI_GETCLIENTAREAANIMATION
	p.animate = animations != 0
	setTimer.Call(p.hwnd, 1, 65, 0)
	p.refresh()
	return true
}

func (a *app) closePanel() {
	p := &a.panel
	if !p.visible {
		return
	}
	p.visible = false
	killTimer.Call(p.hwnd, 1)
	if p.down != 0 {
		panelRelease.Call()
	}
	winShow.Call(p.hwnd, 0)
	p.releaseBuffer()
	a.tracking = false
	if !a.closing {
		a.motion.Resume()
		postMessage.Call(a.owner, 0x113, 1, 0)
	}
}

func (p *settingsPanel) refresh() {
	if !p.visible {
		return
	}
	p.dirty = true
	panelRedraw.Call(p.hwnd, 0, 0)
}

func (p *settingsPanel) position(l uintptr) image.Point {
	x, y := int16(l), int16(l>>16)
	return image.Pt(int(float64(x)/p.painter.scale), int(float64(y)/p.painter.scale))
}
func (p *settingsPanel) button(l uintptr) uintptr { return hit(p.items, p.position(l)) }

func (a *app) pressPanel(id uintptr) {
	p := &a.panel
	if !p.visible || id == 0 {
		return
	}
	if p.edit != nil {
		a.editorCommand(id)
		return
	}
	if id == moreStylesID || id == themeBackID {
		p.showThemes = id == moreStylesID
		p.hover, p.focus = 0, 0
		if p.showThemes {
			p.themePage = selectedPage(a.prefs.CursorStyle)
			p.items = themeControls(cat.Settings(a.prefs), p.themePage)
		} else {
			p.items = panelControls(cat.Settings(a.prefs), a.hidden())
		}
		a.themePreview()
		p.refresh()
		return
	}
	if p.showThemes {
		if id >= themePrevID && id < themeStartID {
			switch id {
			case themePrevID:
				p.themePage = max(0, p.themePage-1)
			case themeNextID:
				p.themePage = min(themePages()-1, p.themePage+1)
			default:
				p.themePage = min(themePages()-1, int(id-themePageID))
			}
			p.focus, p.hover = 0, 0
			p.items = themeControls(cat.Settings(a.prefs), p.themePage)
			p.refresh()
			return
		}
		a.command(id)
		if p.visible {
			p.items = themeControls(cat.Settings(a.prefs), p.themePage)
			a.themePreview()
			p.refresh()
		}
		return
	}
	if id == customID {
		a.editPointer()
		return
	}
	if id == moreID {
		p.menuOpen = true
		x, y := p.bounds.Min.X+pixel(350, p.painter.scale), p.bounds.Min.Y+pixel(44, p.painter.scale)
		a.popupMenu(p.hwnd, cat.Point{X: int32(x), Y: int32(y)}, true)
		p.menuOpen = false
		if active, _, _ := getWindow.Call(); active != p.hwnd {
			a.closePanel()
		}
		return
	}
	if id == 2 {
		p.call = now()
	}
	a.command(id)
	p.items = panelControls(cat.Settings(a.prefs), a.hidden())
	p.refresh()
}

func (p *settingsPanel) drawLabel(t panelText) {
	weight := 400
	key := t.size
	if t.bold {
		weight, key = 700, -key
	}
	f, found := p.fonts[key]
	if !found {
		// The negative height requests character height, independent of the
		// font's internal leading. ClearType renders to the opaque DIB.
		f, _, _ = panelFont.Call(uintptr(-pixel(t.size, p.painter.scale)), 0, 0, 0, uintptr(weight), 0, 0, 0, 1, 0, 0, 5, 0, uintptr(unsafe.Pointer(wide("Microsoft YaHei UI"))))
		p.fonts[key] = f
	}
	old, _, _ := selectObject.Call(p.buffer.dc, f)
	rgb := t.color
	panelColor.Call(p.buffer.dc, uintptr(rgb>>16|rgb&0xff00|(rgb&255)<<16))
	b := panelRect(t.box)
	flags := uintptr(0x8824) // SINGLELINE | VCENTER | NOPREFIX | END_ELLIPSIS
	if !t.left {
		flags |= 1
	}
	panelLabel.Call(p.buffer.dc, uintptr(unsafe.Pointer(wide(t.value))), ^uintptr(0), uintptr(unsafe.Pointer(&b)), flags)
	selectObject.Call(p.buffer.dc, old)
}

func panelRect(r image.Rectangle) cat.Rect {
	return cat.Rect{Left: int32(r.Min.X), Top: int32(r.Min.Y), Right: int32(r.Max.X), Bottom: int32(r.Max.Y)}
}

func (a *app) paintPanel(hwnd uintptr) {
	var paint panelPaintStruct
	dc, _, _ := panelBegin.Call(hwnd, uintptr(unsafe.Pointer(&paint)))
	defer panelEnd.Call(hwnd, uintptr(unsafe.Pointer(&paint)))
	p := &a.panel
	if !p.visible || dc == 0 {
		return
	}
	prefs := cat.Settings(a.prefs)
	t := now()
	callAge := t - p.call
	if !p.animate || a.hidden() {
		t, callAge = 0, -1
	}
	if p.edit != nil {
		if p.dirty {
			p.painter.editor(p.edit, p.items, p.hover, p.down, p.focus)
		}
	} else {
		if p.dirty {
			if p.showThemes {
				p.painter.themePage(p.items, p.hover, p.down, p.focus)
			} else {
				p.painter.controls(prefs, p.items, p.hover, p.down, p.focus)
			}
		}
		p.painter.preview(prefs, t, callAge)
	}
	if p.dirty {
		panelBkMode.Call(p.buffer.dc, 1)
		for _, label := range p.painter.text {
			p.drawLabel(label)
		}
		if p.edit == nil && !p.showThemes {
			x, y, n := pixel(15, p.painter.scale), pixel(12, p.painter.scale), pixel(28, p.painter.scale)
			panelIcon.Call(p.buffer.dc, uintptr(x), uintptr(y), a.icon, uintptr(n), uintptr(n), 0, 0, 3)
		}
		p.dirty = false
	}
	panelBlit.Call(dc, 0, 0, uintptr(p.bounds.Dx()), uintptr(p.bounds.Dy()), p.buffer.dc, 0, 0, 0xcc0020)
	panelFlush.Call() // complete GDI access before touching DIB bytes again
}

func panelWindowProc(hwnd, msg, w, l uintptr) uintptr {
	a := &current
	p := &a.panel
	switch msg {
	case 0x000f:
		a.paintPanel(hwnd)
		return 0
	case 0x0014:
		return 1 // WM_ERASEBKGND: fully double-buffered
	case 0x0010: // WM_CLOSE
		a.closePanel()
		return 0
	case 0x02e0: // Positioned for the destination monitor before showing.
		return 0
	case 0x0006: // WM_ACTIVATE
		if w&0xffff == 0 && p.visible && !p.menuOpen {
			p.dismissed = now()
			a.closePanel()
		}
		return 0
	}
	if !p.visible {
		v, _, _ := defaultProc.Call(hwnd, msg, w, l)
		return v
	}
	switch msg {
	case 0x0113:
		if !p.menuOpen {
			// Also dismiss when Windows couldn't transfer foreground focus
			// (for example when opened from a second launch).
			if pt, ok := point(); ok && pressed() != 0 && p.down == 0 && !image.Pt(int(pt.X), int(pt.Y)).In(p.bounds) {
				a.closePanel()
				return 0
			}
			if p.edit == nil && p.animate && !a.hidden() {
				area := panelRect(p.painter.scaled(previewBox))
				panelRedraw.Call(hwnd, uintptr(unsafe.Pointer(&area)), 0)
			}
		}
		return 0
	case 0x0100:
		if p.arrow(w) {
			return 0
		}
		switch w {
		case 0x21, 0x22:
			if p.showThemes {
				if w == 0x21 {
					a.pressPanel(themePrevID)
				} else {
					a.pressPanel(themeNextID)
				}
			}
		case 0x1b:
			if p.edit != nil {
				a.editorCommand(editorBack)
			} else if p.showThemes {
				a.pressPanel(themeBackID)
			} else {
				a.closePanel()
			}
		case 0x09, 0x25, 0x26, 0x27, 0x28:
			shift, _, _ := panelMods.Call(0x10)
			p.focus = nextControl(p.items, p.focus, w == 0x25 || w == 0x26 || w == 9 && shift&0x8000 != 0)
			p.refresh()
		case 0x0d, 0x20:
			if l&(1<<30) == 0 {
				a.pressPanel(p.focus)
			}
		}
		return 0
	case 0x020a:
		if p.showThemes {
			if int16(w>>16) > 0 {
				a.pressPanel(themePrevID)
			} else if int16(w>>16) < 0 {
				a.pressPanel(themeNextID)
			}
		}
		return 0
	case 0x0200:
		p.drag(l)
		id := p.button(l)
		if id != p.hover {
			p.hover = id
			track := panelMouseTrack{flags: 2, hwnd: hwnd}
			track.size = uint32(unsafe.Sizeof(track))
			panelTrack.Call(uintptr(unsafe.Pointer(&track)))
			p.refresh()
		}
		if p.themeCursor != 0 && (p.hover == 0 || p.hover >= themeStartID) {
			panelSetCursor.Call(p.themeCursor)
		} else if p.hover != 0 {
			panelSetCursor.Call(p.hand)
		}
		return 0
	case 0x02a3:
		p.hover = 0
		p.refresh()
		return 0
	case 0x0201:
		p.focus, p.down = 0, p.button(l)
		if p.down != 0 {
			panelCapture.Call(hwnd)
			p.drag(l)
		}
		p.refresh()
		return 0
	case 0x0202:
		id := p.down
		p.down = 0
		if id != 0 {
			panelRelease.Call()
			if id == p.button(l) {
				a.pressPanel(id)
			}
			p.refresh()
		}
		return 0
	case 0x0215:
		p.down = 0
		p.refresh()
		return 0
	}
	v, _, _ := defaultProc.Call(hwnd, msg, w, l)
	return v
}
