package main

import (
	"animal-cursor/internal/cat"
	"animal-cursor/internal/updater"
	"os"
	"path/filepath"
	"syscall"
	"unsafe"
)

var (
	notify        = shell.NewProc("Shell_NotifyIconW")
	shellOpen     = shell.NewProc("ShellExecuteW")
	getWindow     = user.NewProc("GetForegroundWindow")
	setForeground = user.NewProc("SetForegroundWindow")
	popup         = user.NewProc("CreatePopupMenu")
	appendItem    = user.NewProc("AppendMenuW")
	showMenu      = user.NewProc("TrackPopupMenuEx")
	destroyMenu   = user.NewProc("DestroyMenu")
)

type notifyData struct {
	Size           uint32
	Wnd            uintptr
	ID, Flags, Msg uint32
	Icon           uintptr
	Tip            [128]uint16
	State, Mask    uint32
	Info           [256]uint16
	Version        uint32
	Title          [64]uint16
	InfoFlags      uint32
	GUID           syscall.GUID
	BalloonIcon    uintptr
}

var sizes = [3]int{58, 82, 114}

type settings cat.Settings

func appDirectory() (string, error) {
	dir, err := os.UserCacheDir()
	if err != nil {
		return "", err
	}
	return filepath.Join(dir, "Miaobiao"), nil
}
func loadSettings() settings {
	var data []byte
	if dir, e := appDirectory(); e == nil {
		data, _ = os.ReadFile(filepath.Join(dir, "settings.json"))
	}
	prefs := cat.DecodeSettings(data)
	if cat.IsThemeID(prefs.CursorStyle) && pointerArt(prefs.CursorStyle) == nil {
		prefs.CursorStyle = "system"
	}
	pointerImages["custom"] = restorePointerImage(&prefs)
	return settings(prefs)
}
func (s settings) save() {
	if dir, err := appDirectory(); err == nil {
		_ = savePreferences(dir, cat.Settings(s))
	}
}
func (a *app) tray(verb uintptr) bool {
	data := notifyData{Wnd: a.owner, ID: 1, Flags: 7, Msg: wmTray, Icon: a.icon}
	data.Size = uint32(unsafe.Sizeof(data))
	partner := cat.Partner(a.prefs.Shape)
	tag := partner.Black
	if a.prefs.Coat == "orange" {
		tag = partner.Orange
	}
	if partner.IsDog() {
		tag = partner.Name + " · " + tag
	} else if cat.Settings(a.prefs).Paired() {
		tag += " + " + partnerColor(a.prefs.CompanionCat)
	}
	if a.hidden() {
		tag = "已暂停"
	}
	text, _ := syscall.UTF16FromString("动物光标 · " + tag + "\n左键打开设置，右键打开菜单")
	copy(data.Tip[:], text)
	r, _, _ := notify.Call(verb, uintptr(unsafe.Pointer(&data)))
	return r != 0
}
func partnerColor(coat string) string {
	if coat == "orange" {
		return "橘猫"
	}
	return "黑猫"
}
func (a *app) playground() {
	dir, e := appDirectory()
	if e == nil {
		e = os.MkdirAll(dir, 0700)
	}
	path := filepath.Join(dir, "Playground.html")
	if e == nil {
		content := cat.Playground(playgroundHTML, cat.Settings(a.prefs))
		e = os.WriteFile(path, content, 0600)
	}
	if e != nil {
		alert("无法写入游乐场文件。\n" + e.Error())
		return
	}
	if !a.hidden() {
		a.motion.Load(now())
		a.tick()
	}
	r, _, _ := shellOpen.Call(a.owner, uintptr(unsafe.Pointer(wide("open"))), uintptr(unsafe.Pointer(wide(path))), 0, 0, 1)
	if r <= 32 {
		alert("无法打开游乐场，请先设置默认浏览器。")
		return
	}
	if !a.paused {
		// Avoid duplicate cats in the browser. Resume once the foreground changes.
		a.browser = 0
		a.waitBrowser = now() + .5
	}
}
func (a *app) browserChanged(t float64) {
	if a.waitBrowser > 0 && t >= a.waitBrowser {
		active, _, _ := getWindow.Call()
		if active != 0 && active != a.owner && active != a.cat.hwnd && active != a.other.hwnd {
			a.browser = active
			a.visibility()
		}
		a.waitBrowser = 0
	} else if a.browser != 0 {
		active, _, _ := getWindow.Call()
		if active != 0 && active != a.browser && active != a.owner {
			a.browser = 0
			a.visibility()
		}
	}
}
func (a *app) visibility() {
	a.pointer.restore()
	a.volume.valid = false
	if a.hidden() {
		a.volume.stop()
		a.hidePets()
		watchPointer(0)
		a.setInterval(250)
	} else {
		a.motion.Resume()
		a.pair = cat.Pair{}
		watchPointer(a.owner)
		a.setInterval(16)
	}
	a.tray(1)
}
func (a *app) menu() {
	if a.tracking {
		return
	}
	p, ok := point()
	if !ok {
		return
	}
	a.tracking = true
	a.pointer.restore()
	a.hidePets()
	defer func() { a.tracking = false; a.tick() }()
	a.popupMenu(a.owner, p, false)
}

func (a *app) popupMenu(target uintptr, p cat.Point, more bool) {
	menu, _, _ := popup.Call()
	if menu == 0 {
		return
	}
	defer destroyMenu.Call(menu)
	add := func(h, id uintptr, title string, checked, disabled bool) {
		var flags uintptr
		if checked {
			flags |= 8
		}
		if disabled {
			flags |= 1
		}
		appendItem.Call(h, flags, id, uintptr(unsafe.Pointer(wide(title))))
	}
	separator := func() { appendItem.Call(menu, 0x800, 0, 0) }
	title, pause := "动物光标", "暂停追逐"
	if a.browser != 0 {
		title = "动物光标 · 切换窗口后恢复"
	}
	if a.hidden() {
		pause = "继续追逐"
	}
	add(menu, 0, title+"  "+updater.Version, false, true)
	if !more {
		add(menu, 1, pause, false, false)
		partner := cat.Partner(a.prefs.Shape)
		add(menu, 2, partner.Call, false, a.hidden())
		separator()
		shapes, _, _ := popup.Call()
		for i, c := range cat.Companions {
			add(shapes, uintptr(20+i), c.Name, c.Shape == partner.Shape, false)
		}
		appendItem.Call(menu, 0x10, shapes, uintptr(unsafe.Pointer(wide("伙伴 · "+partner.Name))))
		add(menu, 3, partner.Black, a.prefs.Coat == "black", false)
		add(menu, 4, partner.Orange, a.prefs.Coat == "orange", false)
		if !partner.IsDog() {
			pairMenu, _, _ := popup.Call()
			for i, option := range secondCats {
				add(pairMenu, uintptr(50+i), option.title, option.key == a.prefs.CompanionCat, false)
			}
			appendItem.Call(menu, 0x10, pairMenu, uintptr(unsafe.Pointer(wide("双猫同行"))))
		}
		submenu, _, _ := popup.Call()
		for i, label := range labels {
			add(submenu, uintptr(10+i), label, i == a.prefs.Size, false)
		}
		appendItem.Call(menu, 0x10, submenu, uintptr(unsafe.Pointer(wide("大小 · "+labels[a.prefs.Size]))))
		distanceMenu, _, _ := popup.Call()
		for i, label := range distances {
			add(distanceMenu, uintptr(30+i), label, i == a.prefs.Distance, false)
		}
		appendItem.Call(menu, 0x10, distanceMenu, uintptr(unsafe.Pointer(wide("停下距离 · "+distances[a.prefs.Distance]))))
		cursorMenu, _, _ := popup.Call()
		for i, style := range cat.CursorStyles {
			add(cursorMenu, uintptr(60+i), style.Title, a.prefs.CursorStyle == style.Key, false)
		}
		if len(themes) > 0 {
			styles, _, _ := popup.Call()
			for i, theme := range themes {
				add(styles, themeStartID+uintptr(i), theme.Name, a.prefs.CursorStyle == theme.ID, false)
			}
			appendItem.Call(styles, 0x800, 0, 0)
			add(styles, themeSourcesID, "来源", false, false)
			appendItem.Call(cursorMenu, 0x10, styles, uintptr(unsafe.Pointer(wide("更多样式"))))
		}
		appendItem.Call(menu, 0x10, cursorMenu, uintptr(unsafe.Pointer(wide("鼠标样式"))))
		add(menu, 5, partner.Sound, a.prefs.Sound, false)
	}
	separator()
	add(menu, 6, "打开游乐场", false, false)
	separator()
	add(menu, 40, "自动更新", !a.prefs.DisableAutoUpdate, false)
	check := "检查更新…"
	if a.updates.job != nil {
		check = "正在检查更新…"
		if a.updates.downloading {
			check = "正在下载新版…"
		}
	}
	add(menu, 41, check, false, a.updates.job != nil)
	separator()
	add(menu, 7, "退出动物光标", false, false)
	setForeground.Call(target)
	// TPM_RETURNCMD | TPM_RIGHTBUTTON | TPM_NONOTIFY
	flags := uintptr(0x182)
	if more {
		flags |= 8
	} // Align the popup's right edge to the ellipsis.
	choice, _, _ := showMenu.Call(menu, flags, uintptr(p.X), uintptr(p.Y), target, 0)
	postMessage.Call(target, 0, 0, 0)
	// Defer commands until after TrackPopupMenu's modal loop.
	if choice != 0 {
		if more && choice != 40 {
			a.closePanel()
		}
		postMessage.Call(a.owner, wmCommand, choice, 0)
	}
}
func (a *app) command(choice uintptr) {
	old := a.prefs
	switch choice {
	case 1:
		if a.browser != 0 {
			a.browser = 0
			a.paused = false
		} else {
			a.paused = !a.paused
		}
		a.waitBrowser = 0
		a.visibility()
	case 2:
		if !a.hidden() {
			a.motion.Meow(now())
			if a.prefs.Sound {
				a.volume.play(a.prefs.Shape, true, now())
			}
		}
	case 3:
		a.prefs.Coat = "black"
	case 4:
		a.prefs.Coat = "orange"
	case 5:
		a.prefs.Sound = !a.prefs.Sound
		if !a.prefs.Sound {
			a.volume.stop()
		}
	case 6:
		a.playground()
	case 7:
		postMessage.Call(a.owner, 0x10, 0, 0)
		return
	case 40:
		a.prefs.DisableAutoUpdate = !a.prefs.DisableAutoUpdate
		if a.prefs.DisableAutoUpdate {
			if !a.updates.manual {
				a.updates.stop()
			}
		} else {
			a.startUpdate(false, nil)
		}
	case 41:
		a.startUpdate(true, nil)
	case 50, 51, 52:
		if !cat.Partner(a.prefs.Shape).IsDog() {
			a.prefs.CompanionCat = secondCats[choice-50].key
		}
	case 60, 61, 62, 63, 64:
		a.prefs.CursorStyle = cat.CursorStyles[choice-60].Key
	case customID:
		a.editPointer()
		return
	case themeSourcesID:
		a.showThemeSources()
		return
	case 20, 21, 22, 23:
		a.prefs.Shape = cat.Companions[choice-20].Shape
		if cat.Partner(old.Shape).IsDog() != cat.Partner(a.prefs.Shape).IsDog() {
			a.volume.stop()
			a.volume.lastPlay = -10
		}
	case 30, 31, 32:
		a.prefs.Distance = int(choice - 30)
	case 10, 11, 12:
		a.prefs.Size = int(choice - 10)
	default:
		if theme, ok := themeForCommand(choice); ok && pointerArt(theme.ID) != nil {
			a.prefs.CursorStyle = theme.ID
		}
	}
	if old != a.prefs {
		if cat.Settings(old).Paired() != cat.Settings(a.prefs).Paired() {
			a.pair = cat.Pair{}
			a.other.hide()
		}
		a.prefs.save()
		a.tray(1)
	}
	a.tick()
}

func (a *app) showThemeSources() {
	const name = "THIRD-PARTY-NOTICES.txt"
	a.closePanel()
	dir, err := appDirectory()
	if err == nil {
		err = os.MkdirAll(dir, 0700)
	}
	notes, e := pointerFiles.ReadFile("cursors/" + name)
	path := filepath.Join(dir, name)
	if err != nil || e != nil || os.WriteFile(path, notes, 0600) != nil {
		alert("无法读取光标来源与授权说明。")
		return
	}
	r, _, _ := shellOpen.Call(a.owner, uintptr(unsafe.Pointer(wide("open"))), uintptr(unsafe.Pointer(wide(path))), 0, 0, 1)
	if r <= 32 {
		alert("无法打开授权说明。\n" + path)
	}
}
