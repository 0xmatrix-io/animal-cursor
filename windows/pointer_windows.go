//go:build windows && amd64

package main

import (
	"image"
	"unsafe"
)

const normalPointer = 32512

var (
	cursorCreate   = user.NewProc("CreateIconIndirect")
	cursorMask     = gdi.NewProc("CreateBitmap")
	cursorStandard = user.NewProc("LoadCursorW")
	cursorCopy     = user.NewProc("CopyImage")
	cursorReplace  = user.NewProc("SetSystemCursor")
	cursorDestroy  = user.NewProc("DestroyCursor")
	cursorSize     = user.NewProc("GetSystemMetrics")
	cursorReset    = user.NewProc("SystemParametersInfoW")
)

type cursorIconInfo struct {
	icon         int32
	x, y         uint32
	mask, bitmap uintptr
}

var _ [32]byte = [unsafe.Sizeof(cursorIconInfo{})]byte{}

type customPointer struct {
	saved          uintptr
	active, failed string
	size           int
}

func newPointer(prefs settings, art image.Image, size int) uintptr {
	if prefs.CursorStyle != "custom" {
		metric, _, _ := cursorSize.Call(13) // SM_CXCURSOR
		size = max(24, min(256, int(metric)))
	}
	frame, bounds := cursorRaster(art, size)
	if !visibleBitmap(frame) {
		return 0
	}
	var dib surface
	if err := dib.reset(int32(size)); err != nil {
		return 0
	}
	defer dib.close()
	for i := 0; i < len(frame.Pix); i += 4 {
		r, g, b, a := frame.Pix[i], frame.Pix[i+1], frame.Pix[i+2], frame.Pix[i+3]
		dib.pixels[i], dib.pixels[i+1], dib.pixels[i+2], dib.pixels[i+3] = b, g, r, a
	}
	selectObject.Call(dib.dc, dib.previous)
	dib.previous = 0
	stride := ((size + 15) / 16) * 2
	maskBits := make([]byte, stride*size)
	for y := 0; y < size; y++ {
		for x := 0; x < size; x++ {
			if frame.Pix[(y*size+x)*4+3] == 0 {
				maskBits[y*stride+x/8] |= 0x80 >> uint(x%8)
			}
		}
	}
	mask, _, _ := cursorMask.Call(uintptr(size), uintptr(size), 1, 1, uintptr(unsafe.Pointer(&maskBits[0])))
	if mask == 0 {
		return 0
	}
	defer deleteObject.Call(mask)
	hot := image.Pt((size+4)/8, (size+4)/8)
	if prefs.CursorStyle == "laser" {
		hot = image.Pt(size/2, size/2)
	} else if prefs.CursorStyle == "custom" {
		hot = hotspot(bounds, prefs.CursorHotX, prefs.CursorHotY)
	} else if theme, ok := findTheme(prefs.CursorStyle); ok {
		hot = theme.hotspot(size)
	}
	info := cursorIconInfo{x: uint32(hot.X), y: uint32(hot.Y), mask: mask, bitmap: dib.bmp}
	handle, _, _ := cursorCreate.Call(uintptr(unsafe.Pointer(&info)))
	return handle
}

// The system takes ownership of the replacement. Never pass a shared handle.
// Keep a private copy of the user's arrow, including custom themes and size.
// Nothing is written to the user's Windows cursor scheme.
func (p *customPointer) restore() {
	if p.saved != 0 {
		ok, _, _ := cursorReplace.Call(p.saved, normalPointer)
		if ok == 0 {
			cursorReset.Call(0x0057, 0, 0, 0) // SPI_SETCURSORS: reload the configured scheme
		}
	}
	*p = customPointer{}
}
func (a *app) syncPointer() {
	p := &a.pointer
	style := a.prefs.CursorStyle
	if a.hidden() || a.tracking || style == "" || style == "system" {
		if p.saved != 0 || p.failed != "" {
			p.restore()
		}
		return
	}
	size := 0
	if style == "custom" {
		size = min(256, pixel(a.prefs.CursorSize, max(1, a.display.scale)))
	}
	if (p.active == style || p.failed == style) && p.size == size {
		return
	}
	p.restore()
	p.failed, p.size = style, size
	art := pointerArt(style)
	if art == nil {
		return
	}
	orig, _, _ := cursorStandard.Call(0, normalPointer)
	if orig == 0 {
		return
	}
	copy, _, _ := cursorCopy.Call(orig, 2, 0, 0, 0) // IMAGE_CURSOR, preserve dimensions
	if copy == 0 || copy == orig {
		return
	}
	h := newPointer(a.prefs, art, size)
	if h == 0 {
		cursorDestroy.Call(copy)
		return
	}
	ok, _, _ := cursorReplace.Call(h, normalPointer)
	if ok == 0 {
		cursorDestroy.Call(copy)
		return
	}
	p.active, p.saved, p.failed = style, copy, ""
}
