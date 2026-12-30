//go:build windows && amd64

// AnimalCursor is a per-user, click-through desktop companion for Windows.
package main

import (
	_ "embed"
	"errors"
	"runtime"
	"syscall"
	"time"
	"unsafe"

	"animal-cursor/internal/cat"
)

//go:embed assets/frames.zip
var frameData []byte

//go:embed assets/meow.wav
var meow []byte

//go:embed assets/meow2.wav
var meowUp []byte

//go:embed assets/bark.wav
var bark []byte

//go:embed assets/bark2.wav
var barkUp []byte

var voices = map[string][]byte{
	"meow.wav": meow, "meow2.wav": meowUp,
	"bark.wav": bark, "bark2.wav": barkUp,
}

//go:embed assets/Playground.html
var playgroundHTML []byte

const (
	wmTray    = 0x8001
	wmCommand = 0x8002
)

var (
	clockStart      = time.Now()
	instanceHandle  = kernel.NewProc("GetModuleHandleW")
	makeMutex       = kernel.NewProc("CreateMutexW")
	closeHandle     = kernel.NewProc("CloseHandle")
	findWindow      = user.NewProc("FindWindowW")
	classRegister   = user.NewProc("RegisterClassExW")
	registerMessage = user.NewProc("RegisterWindowMessageW")
	defaultProc     = user.NewProc("DefWindowProcW")
	setTimer        = user.NewProc("SetTimer")
	killTimer       = user.NewProc("KillTimer")
	getMessage      = user.NewProc("GetMessageW")
	dispatch        = user.NewProc("DispatchMessageW")
	translate       = user.NewProc("TranslateMessage")
	postMessage     = user.NewProc("PostMessageW")
	quit            = user.NewProc("PostQuitMessage")
	loadIcon        = user.NewProc("LoadImageW")
	messageBox      = user.NewProc("MessageBoxW")
	current         app
)

func now() float64 { return time.Since(clockStart).Seconds() }
func alert(msg string) {
	messageBox.Call(0, uintptr(unsafe.Pointer(wide(msg))), uintptr(unsafe.Pointer(wide("动物光标"))), 0x10)
}

type windowClass struct {
	Size, Style                        uint32
	Procedure                          uintptr
	ExtraClass, ExtraWindow            int32
	Instance, Icon, Cursor, Background uintptr
	Menu, Name                         *uint16
	SmallIcon                          uintptr
}
type message struct {
	Window  uintptr
	Msg     uint32
	W, L    uintptr
	Time    uint32
	Pt      cat.Point
	Private uint32
}
type app struct {
	owner, icon, taskbar, interval             uintptr
	paused, tracking, suspended, busy, closing bool
	browser                                    uintptr
	waitBrowser                                float64
	cat, other                                 overlay
	panel                                      settingsPanel
	pointer                                    customPointer
	display                                    desktop
	place                                      cat.Placement
	pair                                       cat.Pair
	prefs                                      settings
	motion                                     cat.Motion
	volume                                     volumeMonitor
	updates                                    updateState
}

func (a *app) hidden() bool { return a.paused || a.browser != 0 || a.suspended || a.closing }
func (a *app) setInterval(ms uintptr) {
	if ms != a.interval {
		setTimer.Call(a.owner, 1, ms, 0)
		a.interval = ms
	}
}
func (a *app) tick() {
	if a.busy || a.closing || a.tracking {
		return
	}
	a.busy = true
	defer func() { a.busy = false }()
	a.pollUpdates()
	t := now()
	a.browserChanged(t)
	a.syncPointer()
	if a.hidden() {
		return
	}
	p, ok := point()
	monitorPoint := a.motion.Anchor(p)
	if !ok || !a.display.refresh(monitorPoint) {
		a.hidePets()
		a.setInterval(100)
		return
	}
	if changed, up := a.volume.read(t); changed {
		a.motion.Meow(t)
		if a.prefs.Sound {
			a.volume.play(a.prefs.Shape, up, t)
		}
	}
	buttons := pressed()
	a.place.Held = buttons != 0
	pose := a.motion.Sample(p, buttons, a.display.scale, t)
	anchor := a.motion.Anchor(p)
	if anchor != monitorPoint && !a.display.refresh(anchor) {
		a.hidePets()
		return
	}
	if e := a.showPets(p, pose, t); e != nil {
		a.paused = true
		a.visibility()
		alert("暂时无法显示伙伴。\n" + e.Error())
		return
	}
	if a.place.Animating() || a.pair.Animating() {
		a.setInterval(16)
		return
	}
	switch pose.Name {
	case "sleep":
		if a.other.visible && !a.pair.Sleeping() {
			a.setInterval(50)
		} else {
			a.setInterval(100)
		}
	case "idle", "sit", "groom", "scratch", "watch", "knead", "yawn":
		a.setInterval(50)
	default:
		a.setInterval(16)
	}
}
func windowProc(hwnd, msg, w, l uintptr) uintptr {
	a := &current
	if a.taskbar != 0 && msg == a.taskbar {
		a.tray(0)
		return 0
	}
	switch msg {
	case wmTray:
		switch l {
		case 0x202, 0x400, 0x401: // left release / keyboard activation
			if !a.togglePanel() {
				a.menu()
			}
		case 0x205:
			a.closePanel()
			a.menu()
		}
		return 0
	case wmCommand:
		a.command(w)
		return 0
	case 0x0113: // WM_TIMER
		if w == 1 {
			a.tick()
		}
		return 0
	case 0x00FF: // WM_INPUT
		a.rawEvent(l)
	case 0x007E, 0x02E0, 0x001A: // display, DPI or settings changed
		a.display.handle = 0
		if msg == 0x007e || msg == 0x001a && w == 0x002f {
			a.closePanel()
		}
	case 0x0016: // WM_ENDSESSION
		if w != 0 {
			a.closing = true
			a.pointer.restore()
		}
	case 0x0218: // WM_POWERBROADCAST
		if w == 4 || w == 7 || w == 18 {
			a.closePanel()
			a.suspended = w == 4
			a.volume.nextDevice = 0
			a.display.handle = 0
			if a.owner != 0 {
				a.visibility()
			}
		}
		return 1
	case 0x0010: // WM_CLOSE
		a.closing = true
		a.closePanel()
		a.pointer.restore()
		winDestroy.Call(hwnd)
		return 0
	case 0x0002: // WM_DESTROY
		killTimer.Call(hwnd, 1)
		a.tray(2)
		quit.Call(0)
		return 0
	}
	result, _, _ := defaultProc.Call(hwnd, msg, w, l)
	return result
}
func (a *app) run() error {
	name := wide("AnimalCursor.Cat.Playground.v1")
	mutex, _, e := makeMutex.Call(0, 0, uintptr(unsafe.Pointer(wide("Local\\Miaobiao.Desktop.v1"))))
	if mutex == 0 {
		return e
	}
	defer closeHandle.Call(mutex)
	var transfer *handoff
	if updateLaunch() {
		if e != syscall.ERROR_ALREADY_EXISTS {
			return errors.New("缺少更新进程")
		}
		var err error
		transfer, err = joinHandoff()
		if err != nil {
			return err
		}
		defer closeHandle.Call(transfer.event)
	} else if e == syscall.ERROR_ALREADY_EXISTS {
		old, _, _ := findWindow.Call(uintptr(unsafe.Pointer(name)), 0)
		if old != 0 {
			postMessage.Call(old, wmTray, 1, 0x202)
		}
		return nil
	}
	instance, _, _ := instanceHandle.Call(0)
	a.icon, _, _ = loadIcon.Call(instance, 1, 1, 32, 32, 0x8000)
	if a.icon == 0 {
		return errors.New("无法读取应用图标")
	}
	wc := windowClass{Instance: instance, Name: name, Icon: a.icon, Procedure: syscall.NewCallback(windowProc)}
	wc.Size = uint32(unsafe.Sizeof(wc))
	id, _, err := classRegister.Call(uintptr(unsafe.Pointer(&wc)))
	if id == 0 {
		return err
	}
	// An invisible ordinary window owns the tray menu. The desktop artwork
	// uses a separate no-activate layered window with no input handling.
	a.owner, _, err = winCreate.Call(0x80, id, uintptr(unsafe.Pointer(wide("动物光标"))), 0x80000000, 0, 0, 1, 1, 0, 0, instance, 0)
	if a.owner == 0 {
		return err
	}
	a.taskbar, _, _ = registerMessage.Call(uintptr(unsafe.Pointer(wide("TaskbarCreated"))))
	a.prefs = loadSettings()
	frames, err := cat.OpenFrames(frameData)
	if err != nil {
		return err
	}
	if err = a.cat.create(instance, frames); err != nil {
		return err
	}
	defer a.cat.close()
	defer a.other.close()
	defer a.panel.dispose()
	defer a.pointer.restore()
	a.volume.begin()
	defer a.volume.close()
	if !a.tray(0) {
		return errors.New("无法创建通知区域图标，请在资源管理器启动后重试。")
	}
	watchPointer(a.owner)
	defer watchPointer(0)
	a.updates.next = time.Now().Add(8 * time.Second)
	defer a.updates.stop()
	a.tick()
	if transfer != nil {
		if a.paused {
			return errors.New("新版无法初始化")
		}
		if err := transfer.ready(); err != nil {
			return err
		}
	}
	var msg message
	for {
		ok, _, e := getMessage.Call(uintptr(unsafe.Pointer(&msg)), 0, 0, 0)
		if int32(ok) < 0 {
			return e
		}
		if ok == 0 {
			return nil
		}
		translate.Call(uintptr(unsafe.Pointer(&msg)))
		dispatch.Call(uintptr(unsafe.Pointer(&msg)))
	}
}
func main() {
	runtime.LockOSThread()
	if e := current.run(); e != nil && !updateLaunch() {
		alert(e.Error())
	}
}
