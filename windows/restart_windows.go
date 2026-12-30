//go:build windows && amd64

package main

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"syscall"
	"time"
	"unsafe"

	"animal-cursor/internal/updater"
)

var (
	createEvent = kernel.NewProc("CreateEventW")
	openEvent   = kernel.NewProc("OpenEventW")
	signalEvent = kernel.NewProc("SetEvent")
)

type handoff struct {
	event             uintptr
	backup, eventName string
	old               os.FileInfo
}

func updateLaunch() bool { return len(os.Args) == 3 && os.Args[1] == "--animal-cursor-restart" }

// Both processes derive the event name from the random nonce and the exact
// file identity. No filename, executable path or command is accepted via argv.
func newHandoff(exe, token string) (*handoff, error) {
	path := updater.BackupName(exe, token)
	info, err := os.Lstat(path)
	if err != nil || !info.Mode().IsRegular() {
		return nil, updater.ErrLocation
	}
	f, err := os.Open(path)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	old, err := f.Stat()
	if err != nil || !os.SameFile(old, info) {
		return nil, updater.ErrLocation
	}
	var id syscall.ByHandleFileInformation
	if err = syscall.GetFileInformationByHandle(syscall.Handle(f.Fd()), &id); err != nil {
		return nil, err
	}
	name := fmt.Sprintf("Local\\AnimalCursor.Ready.%s.%08x%08x%08x", token, id.VolumeSerialNumber, id.FileIndexHigh, id.FileIndexLow)
	return &handoff{backup: path, eventName: name, old: old}, nil
}

func joinHandoff() (*handoff, error) {
	exe, err := os.Executable()
	if err != nil {
		return nil, err
	}
	h, err := newHandoff(exe, os.Args[2])
	if err != nil {
		return nil, err
	}
	event, _, e := openEvent.Call(2, 0, uintptr(unsafe.Pointer(wide(h.eventName))))
	if event == 0 {
		return nil, e
	}
	h.event = event
	return h, nil
}

func (h *handoff) ready() error {
	if ok, _, err := signalEvent.Call(h.event); ok == 0 {
		return err
	}
	// The old image can remain mapped until the parent has finished exiting.
	go func() {
		for i := 0; i < 60; i++ {
			time.Sleep(500 * time.Millisecond)
			info, err := os.Lstat(h.backup)
			if err != nil || !info.Mode().IsRegular() || !os.SameFile(h.old, info) {
				return
			}
			if os.Remove(h.backup) == nil {
				return
			}
		}
	}()
	return nil
}

// The old app keeps the single-instance mutex and stays usable if the child
// fails. Only the verified copy at our original executable path can be started.
func restartVerified(exe, token string) error {
	h, err := newHandoff(exe, token)
	if err != nil {
		return err
	}
	event, _, e := createEvent.Call(0, 1, 0, uintptr(unsafe.Pointer(wide(h.eventName))))
	if event == 0 {
		return e
	}
	defer closeHandle.Call(event)
	if e == syscall.ERROR_ALREADY_EXISTS {
		return updater.ErrLocation
	}
	var si syscall.StartupInfo
	si.Cb = uint32(unsafe.Sizeof(si))
	var pi syscall.ProcessInformation
	line := syscall.EscapeArg(exe) + " --animal-cursor-restart " + token
	if err = syscall.CreateProcess(wide(exe), wide(line), nil, nil, false, 0, nil, wide(filepath.Dir(exe)), &si, &pi); err != nil {
		return err
	}
	syscall.CloseHandle(pi.Thread)
	defer syscall.CloseHandle(pi.Process)
	for i := 0; i < 200; i++ {
		signaled, err := syscall.WaitForSingleObject(syscall.Handle(event), 100)
		if err != nil {
			break
		}
		if signaled == syscall.WAIT_OBJECT_0 {
			return nil
		}
		if state, _ := syscall.WaitForSingleObject(pi.Process, 0); state == syscall.WAIT_OBJECT_0 {
			return errors.New("新版初始化失败")
		}
	}
	// Only terminate the exact child created above on a failed startup.
	_ = syscall.TerminateProcess(pi.Process, 1)
	syscall.WaitForSingleObject(pi.Process, 3000)
	return errors.New("新版启动超时")
}
