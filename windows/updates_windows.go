//go:build windows && amd64

package main

import (
	"context"
	"errors"
	"time"
	"unsafe"

	"animal-cursor/internal/updater"
)

type updateResult struct {
	release *updater.Release
	pending *updater.Pending
	err     error
}
type updateState struct {
	next                         time.Time
	job                          chan updateResult
	cancel                       context.CancelFunc
	manual, downloading, alerted bool
}

func (a *app) updateMessage(text string, flags uintptr) uintptr {
	n, _, _ := messageBox.Call(a.owner, uintptr(unsafe.Pointer(wide(text))), uintptr(unsafe.Pointer(wide("动物光标 · 软件更新"))), flags)
	return n
}

func (a *app) startUpdate(manual bool, release *updater.Release) {
	u := &a.updates
	if u.job != nil {
		return
	}
	ctx, cancel := context.WithCancel(context.Background())
	ch := make(chan updateResult, 1)
	u.job, u.cancel, u.manual, u.downloading = ch, cancel, manual, release != nil
	u.next = time.Now().Add(6 * time.Hour)
	go func() {
		var r updateResult
		if release == nil {
			r.release, r.err = updater.Check(ctx)
		} else {
			r.release = release
			r.pending, r.err = release.Download(ctx)
		}
		ch <- r
	}()
}

func (u *updateState) stop() {
	if u.job == nil {
		return
	}
	u.cancel()
	r := <-u.job
	if r.pending != nil {
		r.pending.Discard()
	}
	u.job = nil
}

// Poll only on the window thread. Workers never access a window or shared
// settings, and disabling automatic updates cancels any background download.
func (a *app) pollUpdates() {
	u := &a.updates
	if u.job == nil {
		if !a.prefs.DisableAutoUpdate && !u.next.IsZero() && !time.Now().Before(u.next) {
			a.startUpdate(false, nil)
		}
		return
	}
	var result updateResult
	select {
	case result = <-u.job:
	default:
		return
	}
	u.cancel()
	u.job = nil
	if result.pending != nil {
		defer result.pending.Discard()
	}
	if !u.manual && a.prefs.DisableAutoUpdate {
		return
	}
	if result.err == nil && result.release == nil {
		if u.manual {
			a.updateMessage("已是最新版本（"+updater.Version+"）。", 0x40)
		}
		return
	}
	if result.err == nil && result.pending == nil {
		if !u.manual || a.updateMessage("发现新版本 "+result.release.Version()+"。下载、安装并重启动物光标？", 0x24) == 6 {
			a.startUpdate(u.manual, result.release)
		}
		return
	}
	if result.err == nil {
		result.err = result.pending.Install(restartVerified)
		if result.err == nil {
			a.closing = true
			postMessage.Call(a.owner, 0x10, 0, 0)
			return
		}
	}
	if u.manual || !u.alerted && (result.pending != nil || errors.Is(result.err, updater.ErrLocation)) {
		u.alerted = true
		a.updateMessage(result.err.Error()+"。\n可前往以下页面手动下载新版。\n"+updater.Releases+"/latest", 0x30)
	}
}
