//go:build windows && amd64

package main

import (
	"errors"
	"os"
	"syscall"
	"unicode/utf16"
	"unsafe"

	"animal-cursor/internal/cat"
)

var (
	commonDialogs = systemDLL("comdlg32.dll")
	chooseFile    = commonDialogs.NewProc("GetOpenFileNameW")
	dialogError   = commonDialogs.NewProc("CommDlgExtendedError")
)

type fileDialog struct {
	size                           uint32
	owner, instance                uintptr
	filter, custom                 *uint16
	customLength, filterIndex      uint32
	filename                       *uint16
	capacity                       uint32
	fileTitle                      *uint16
	titleLength                    uint32
	initialDir, title              *uint16
	flags                          uint32
	fileOffset, fileExtension      uint16
	defaultExtension               *uint16
	data, hook, template, reserved uintptr
	reserved2, flagsEx             uint32
}

var _ [152]byte = [unsafe.Sizeof(fileDialog{})]byte{}

func choosePointerPNG(owner uintptr) (*cursorDraft, error) {
	pattern := utf16.Encode([]rune("PNG 图片 (*.png)\x00*.png\x00\x00"))
	filename := make([]uint16, 32768)
	// OFN_EXPLORER | FILEMUSTEXIST | PATHMUSTEXIST | NOCHANGEDIR |
	// HIDEREADONLY | DONTADDTORECENT. Never save the original path.
	d := fileDialog{owner: owner, filter: &pattern[0], filterIndex: 1, filename: &filename[0], capacity: uint32(len(filename)),
		defaultExtension: wide("png"), title: wide("选择光标图片"), flags: 0x80000 | 0x1000 | 0x800 | 8 | 4 | 0x02000000}
	d.size = uint32(unsafe.Sizeof(d))
	ok, _, _ := chooseFile.Call(uintptr(unsafe.Pointer(&d)))
	if ok == 0 {
		if n, _, _ := dialogError.Call(); n != 0 {
			return nil, errors.New("无法打开图片选择窗口。")
		}
		return nil, nil
	}
	file, err := os.Open(syscall.UTF16ToString(filename))
	if err != nil {
		return nil, errors.New("无法打开这张图片，请检查读取权限。")
	}
	defer file.Close()
	info, err := file.Stat()
	if err != nil || !info.Mode().IsRegular() {
		return nil, errors.New("请选择本地 PNG 文件。")
	}
	if info.Size() > maxCursorBytes {
		return nil, errors.New("请选择不超过 8 MB 的 PNG 图片。")
	}
	return importPointer(file)
}

func (p *settingsPanel) showError(text string) {
	p.menuOpen = true
	messageBox.Call(p.hwnd, uintptr(unsafe.Pointer(wide(text))), uintptr(unsafe.Pointer(wide("自定义光标"))), 0x30)
	p.menuOpen = false
}

func (a *app) editPointer() {
	p := &a.panel
	if !p.visible {
		p.dismissed = 0
		if !a.togglePanel() || !p.visible {
			return
		}
	}
	if saved := pointerArt("custom"); saved != nil {
		p.edit = &cursorDraft{art: saved, encoded: a.prefs.CursorPNG, size: a.prefs.CursorSize, x: a.prefs.CursorHotX, y: a.prefs.CursorHotY}
		a.resetEditor()
	} else {
		a.editorCommand(editorReplace)
	}
}

func (a *app) resetEditor() {
	p := &a.panel
	p.hover, p.focus, p.down = 0, 0, 0
	if p.edit != nil {
		p.items = editControls(p.edit)
	} else {
		p.items = panelControls(cat.Settings(a.prefs), a.hidden())
	}
	p.refresh()
}

func (a *app) editorCommand(id uintptr) {
	p := &a.panel
	switch id {
	case editorReplace:
		p.menuOpen = true
		draft, err := choosePointerPNG(p.hwnd)
		p.menuOpen = false
		if !p.visible {
			return
		}
		if err != nil {
			p.showError(err.Error())
			return
		}
		if draft == nil {
			return
		}
		if p.edit != nil {
			draft.size = p.edit.size
		}
		p.edit = draft
		a.resetEditor()
		return
	case editorBack:
		p.edit = nil
		a.resetEditor()
		return
	case editorSave:
		next := p.edit.apply(cat.Settings(a.prefs))
		dir, err := appDirectory()
		if err != nil || savePreferences(dir, next) != nil {
			p.showError("无法保存光标。请检查本机存储空间和写入权限。")
			return
		}
		a.pointer.restore()
		pointerImages["custom"] = p.edit.art
		a.prefs = settings(next)
		p.edit = nil
		a.resetEditor()
		a.tray(1)
		return
	case editorMinus:
		p.edit.size = max(16, p.edit.size-1)
	case editorPlus:
		p.edit.size = min(64, p.edit.size+1)
	case editorCenter:
		p.edit.x, p.edit.y = .5, .5
	}
	p.items = editControls(p.edit)
	p.refresh()
}

func (p *settingsPanel) drag(l uintptr) {
	if p.edit != nil && (p.down == editorImage || p.down == editorSize) {
		p.edit.point(p.down, p.position(l))
		p.items = editControls(p.edit)
		p.refresh()
	}
}

func (p *settingsPanel) arrow(w uintptr) bool {
	if p.edit == nil || w < 0x25 || w > 0x28 {
		return false
	}
	d := p.edit
	switch p.focus {
	case editorSize:
		delta := 1
		if w == 0x25 || w == 0x28 {
			delta = -1
		}
		d.size = min(64, max(16, d.size+delta))
	case editorImage:
		b := cursorFit(d.art.Bounds(), editBox)
		pt := hotspot(b, d.x, d.y)
		switch w {
		case 0x25:
			pt.X--
		case 0x26:
			pt.Y--
		case 0x27:
			pt.X++
		case 0x28:
			pt.Y++
		}
		d.point(editorImage, pt)
	default:
		return false
	}
	p.items = editControls(d)
	p.refresh()
	return true
}
