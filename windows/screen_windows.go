package main

import (
	"errors"
	"math"
	"syscall"
	"unsafe"

	"animal-cursor/internal/cat"
)

// All system calls are made on the locked message-loop thread.
var (
	kernel          = syscall.NewLazyDLL("kernel32.dll")
	user            = systemDLL("user32.dll")
	shell           = systemDLL("shell32.dll")
	gdi             = systemDLL("gdi32.dll")
	monitorDPI      = systemDLL("shcore.dll").NewProc("GetDpiForMonitor")
	winCreate       = user.NewProc("CreateWindowExW")
	winDestroy      = user.NewProc("DestroyWindow")
	winShow         = user.NewProc("ShowWindow")
	winPosition     = user.NewProc("SetWindowPos")
	winUpdate       = user.NewProc("UpdateLayeredWindow")
	monitorForPoint = user.NewProc("MonitorFromPoint")
	monitorInfo     = user.NewProc("GetMonitorInfoW")
	cursorPosition  = user.NewProc("GetCursorPos")
	asyncButton     = user.NewProc("GetAsyncKeyState")
	makeDC          = gdi.NewProc("CreateCompatibleDC")
	deleteDC        = gdi.NewProc("DeleteDC")
	makeBitmap      = gdi.NewProc("CreateDIBSection")
	deleteObject    = gdi.NewProc("DeleteObject")
	selectObject    = gdi.NewProc("SelectObject")
)

func systemDLL(name string) *syscall.LazyDLL {
	var path [300]uint16
	n, _, _ := kernel.NewProc("GetSystemDirectoryW").Call(uintptr(unsafe.Pointer(&path[0])), uintptr(len(path)))
	if n == 0 || n >= uintptr(len(path)) {
		panic("无法定位系统目录")
	}
	return syscall.NewLazyDLL(syscall.UTF16ToString(path[:n]) + "\\" + name)
}
func wide(s string) *uint16 { v, _ := syscall.UTF16PtrFromString(s); return v }
func point() (p cat.Point, ok bool) {
	r, _, _ := cursorPosition.Call(uintptr(unsafe.Pointer(&p)))
	return p, r != 0
}
func pressed() (mask int) {
	for _, code := range []uintptr{1, 2, 4} {
		r, _, _ := asyncButton.Call(code)
		if r&0x8000 != 0 {
			mask |= int(code)
		}
	}
	return mask
}

type monitor struct {
	size         uint32
	bounds, work cat.Rect
	flags        uint32
}

type desktop struct {
	handle uintptr
	area   cat.Rect
	scale  float64
}

func (d *desktop) refresh(p cat.Point) bool {
	// POINT is an eight-byte value parameter in the Windows x64 ABI.
	packed := uintptr(uint32(p.X)) | uintptr(uint32(p.Y))<<32
	id, _, _ := monitorForPoint.Call(packed, 2)
	if id == 0 {
		return false
	}
	if d.handle == id {
		return true
	}
	var info monitor
	info.size = uint32(unsafe.Sizeof(info))
	r, _, _ := monitorInfo.Call(id, uintptr(unsafe.Pointer(&info)))
	if r == 0 {
		return false
	}
	d.area, d.handle, d.scale = info.bounds, id, 1
	var x, y uint32
	hr, _, _ := monitorDPI.Call(id, 0, uintptr(unsafe.Pointer(&x)), uintptr(unsafe.Pointer(&y)))
	if int32(hr) >= 0 && x > 0 {
		d.scale = float64(x) / 96
	}
	return true
}

type bitmapHeader struct {
	Size                   uint32
	Width, Height          int32
	Planes, Depth          uint16
	Compression, SizeImage uint32
	XDPI, YDPI             int32
	Used, Important        uint32
}
type surface struct {
	dc, bmp, previous uintptr
	pixels            []byte
	side              int32
}

func (s *surface) close() {
	if s.previous != 0 {
		selectObject.Call(s.dc, s.previous)
	}
	if s.bmp != 0 {
		deleteObject.Call(s.bmp)
	}
	if s.dc != 0 {
		deleteDC.Call(s.dc)
	}
	*s = surface{}
}
func (s *surface) reset(n int32) error {
	s.close()
	var bits unsafe.Pointer
	header := bitmapHeader{Size: 40, Width: n, Height: -n, Planes: 1, Depth: 32}
	s.dc, _, _ = makeDC.Call(0)
	if s.dc == 0 {
		return errors.New("无法创建绘图上下文")
	}
	s.bmp, _, _ = makeBitmap.Call(s.dc, uintptr(unsafe.Pointer(&header)), 0, uintptr(unsafe.Pointer(&bits)), 0, 0)
	if s.bmp == 0 || bits == nil {
		return errors.New("无法创建透明位图")
	}
	s.previous, _, _ = selectObject.Call(s.dc, s.bmp)
	if s.previous == 0 {
		return errors.New("无法选中绘图画布")
	}
	s.pixels = unsafe.Slice((*byte)(bits), int(4*n*n))
	s.side = n
	return nil
}

type overlay struct {
	hwnd     uintptr
	surface  surface
	atlas    *cat.Frames
	visible  bool
	frameKey string
	origin   cat.Point
}

func (w *overlay) create(instance uintptr, frames *cat.Frames) error {
	w.atlas = frames
	// WS_EX_NOACTIVATE | LAYERED | TOOLWINDOW | TRANSPARENT | TOPMOST.
	// All clicks and wheel input keep going to the application below the cat.
	w.hwnd, _, _ = winCreate.Call(0x080800A8, uintptr(unsafe.Pointer(wide("STATIC"))), 0, 0x80000000, 0, 0, 1, 1, 0, 0, instance, 0)
	if w.hwnd == 0 {
		return errors.New("无法创建透明悬浮窗")
	}
	return nil
}
func (w *overlay) hide() {
	if w.visible {
		winShow.Call(w.hwnd, 0)
		w.visible = false
	}
}
func (w *overlay) close() {
	w.surface.close()
	if w.hwnd != 0 {
		winDestroy.Call(w.hwnd)
		w.hwnd = 0
	}
}
func (a *app) hidePets() {
	a.cat.hide()
	a.other.hide()
}

func (a *app) showPets(p cat.Point, pose cat.Pose, t float64) error {
	n := int32(math.Round(float64(sizes[a.prefs.Size]) * a.display.scale))
	n = max(32, min(n, 480))
	a.place.Scale = a.display.scale
	gap := cat.FollowDistance(a.prefs.Distance, a.display.scale)
	var origin cat.Point
	if cat.Settings(a.prefs).Paired() {
		if a.other.hwnd == 0 {
			instance, _, _ := instanceHandle.Call(0)
			// Each window owns a DIB. The atlas and decode scratch space can
			// be shared because painting runs serially on the message thread.
			if err := a.other.create(instance, a.cat.atlas); err != nil {
				return err
			}
		}
		var second cat.Point
		var otherPose cat.Pose
		origin, pose, second, otherPose = a.pair.Locate(&a.place, &a.motion, p, a.display.area, n, pose, gap, t, a.prefs.Shape == "slim")
		key := cat.Variant(a.prefs.CompanionCat, a.prefs.Shape)
		if err := a.other.draw(second, otherPose, n, key, t+1.3); err != nil {
			return err
		}
	} else {
		a.other.hide()
		origin, pose = a.place.Locate(a.motion.Anchor(p), a.display.area, n, pose, gap, t)
	}
	return a.cat.draw(origin, pose, n, cat.Variant(a.prefs.Coat, a.prefs.Shape), t)
}

func (w *overlay) draw(origin cat.Point, pose cat.Pose, n int32, variant string, t float64) error {
	key := cat.DisplayName(variant, pose, t)
	changed := n != w.surface.side || key != w.frameKey || !w.visible
	if changed {
		if w.surface.side != n {
			if err := w.surface.reset(n); err != nil {
				return err
			}
		}
		if err := w.atlas.DrawKey(key, w.surface.pixels, int(n)); err != nil {
			return err
		}
		// AC_SRC_OVER, no flags, full constant opacity, AC_SRC_ALPHA.
		blend := [4]byte{0, 0, 255, 1}
		size, zero := cat.Point{X: n, Y: n}, cat.Point{}
		ok, _, e := winUpdate.Call(w.hwnd, 0, uintptr(unsafe.Pointer(&origin)), uintptr(unsafe.Pointer(&size)), w.surface.dc, uintptr(unsafe.Pointer(&zero)), 0, uintptr(unsafe.Pointer(&blend)), 2)
		if ok == 0 {
			return e
		}
		w.frameKey = key
	} else if origin != w.origin {
		winPosition.Call(w.hwnd, ^uintptr(0), uintptr(origin.X), uintptr(origin.Y), 0, 0, 0x0011)
	}
	if !w.visible {
		winShow.Call(w.hwnd, 4)
		w.visible = true
	}
	w.origin = origin
	return nil
}

// Raw Input is registered for a mouse only. The app uses the wheel and
// button-down edges to catch clicks shorter than the animation timer.
type rawDevice struct {
	Page, Usage uint16
	Flags       uint32
	Target      uintptr
}
type rawHeader struct {
	Type, Size    uint32
	Device, Param uintptr
}
type rawMouse struct {
	Header                                  rawHeader
	Flags, Padding, ButtonFlags, ButtonData uint16
	RawButtons                              uint32
	X, Y                                    int32
	Extra                                   uint32
}

var (
	registerRaw = user.NewProc("RegisterRawInputDevices")
	readRaw     = user.NewProc("GetRawInputData")
)

func watchPointer(target uintptr) {
	d := rawDevice{Page: 1, Usage: 2, Flags: 0x100, Target: target}
	if target == 0 {
		d.Flags = 1
	}
	registerRaw.Call(uintptr(unsafe.Pointer(&d)), 1, unsafe.Sizeof(d))
}
func (a *app) rawEvent(handle uintptr) {
	if a.hidden() || a.tracking {
		return
	}
	var r rawMouse
	n := uint32(unsafe.Sizeof(r))
	got, _, _ := readRaw.Call(handle, 0x10000003, uintptr(unsafe.Pointer(&r)), uintptr(unsafe.Pointer(&n)), unsafe.Sizeof(r.Header))
	if got != unsafe.Sizeof(r) || r.Header.Type != 0 {
		return
	}
	bits := r.ButtonFlags
	if bits&0xC00 != 0 {
		// RAWMOUSE stores a signed wheel delta in a USHORT. Up is positive.
		a.motion.Wheel(now(), int16(r.ButtonData))
	}
	if bits&0x15 != 0 {
		mask := int(bits&1 | (bits&4)>>1 | (bits&16)>>2)
		if p, ok := point(); ok {
			a.motion.Press(mask|pressed(), p, now())
		}
	}
	if a.interval > 16 || bits&0xC15 != 0 {
		a.tick()
	}
}
