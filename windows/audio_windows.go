package main

import (
	"animal-cursor/internal/cat"
	"math"
	"runtime"
	"syscall"
	"unsafe"
)

var (
	ole           = systemDLL("ole32.dll")
	comInit       = ole.NewProc("CoInitializeEx")
	comClose      = ole.NewProc("CoUninitialize")
	comCreate     = ole.NewProc("CoCreateInstance")
	freeMemory    = ole.NewProc("CoTaskMemFree")
	playSound     = systemDLL("winmm.dll").NewProc("PlaySoundW")
	clsEnumerator = syscall.GUID{Data1: 0xBCDE0395, Data2: 0xE52F, Data3: 0x467C, Data4: [8]byte{0x8E, 0x3D, 0xC4, 0x57, 0x92, 0x91, 0x69, 0x2E}}
	iidEnumerator = syscall.GUID{Data1: 0xA95664D2, Data2: 0x9614, Data3: 0x4F35, Data4: [8]byte{0xA7, 0x46, 0xDE, 0x8D, 0xB6, 0x36, 0x17, 0xE6}}
	iidVolume     = syscall.GUID{Data1: 0x5CDF2C82, Data2: 0x841E, Data3: 0x4546, Data4: [8]byte{0x97, 0x22, 0x0C, 0xF7, 0x40, 0x78, 0x22, 0x9A}}
)

type comObject struct{ v *[16]uintptr }

func (o *comObject) release() {
	if o != nil {
		syscall.SyscallN(o.v[2], uintptr(unsafe.Pointer(o)))
	}
}

type volumeMonitor struct {
	enumerator, endpoint           *comObject
	id                             string
	valid, muted, initialized      bool
	level                          float32
	lastRead, nextDevice, lastPlay float64
}

func (m *volumeMonitor) begin() {
	hr, _, _ := comInit.Call(0, 2) // COINIT_APARTMENTTHREADED
	m.initialized = int32(hr) >= 0
	m.lastPlay = -10
}
func (m *volumeMonitor) close() {
	m.stop()
	m.endpoint.release()
	m.enumerator.release()
	if m.initialized {
		comClose.Call()
	}
}
func (m *volumeMonitor) refresh() bool {
	if !m.initialized {
		return false
	}
	if m.enumerator == nil {
		hr, _, _ := comCreate.Call(uintptr(unsafe.Pointer(&clsEnumerator)), 0, 1, uintptr(unsafe.Pointer(&iidEnumerator)), uintptr(unsafe.Pointer(&m.enumerator)))
		if int32(hr) < 0 || m.enumerator == nil {
			return false
		}
	}
	// IMMDeviceEnumerator.GetDefaultAudioEndpoint(eRender, eMultimedia).
	var device *comObject
	hr, _, _ := syscall.SyscallN(m.enumerator.v[4], uintptr(unsafe.Pointer(m.enumerator)), 0, 1, uintptr(unsafe.Pointer(&device)))
	if int32(hr) < 0 || device == nil {
		return false
	}
	defer device.release()

	var id *uint16
	hr, _, _ = syscall.SyscallN(device.v[5], uintptr(unsafe.Pointer(device)), uintptr(unsafe.Pointer(&id)))
	if int32(hr) < 0 || id == nil {
		return false
	}
	n := 0
	for n < 4096 && *(*uint16)(unsafe.Add(unsafe.Pointer(id), n*2)) != 0 {
		n++
	}
	name := syscall.UTF16ToString(unsafe.Slice(id, n))
	freeMemory.Call(uintptr(unsafe.Pointer(id)))
	if m.endpoint != nil && m.id == name {
		return true
	}
	var endpoint *comObject
	hr, _, _ = syscall.SyscallN(device.v[3], uintptr(unsafe.Pointer(device)), uintptr(unsafe.Pointer(&iidVolume)), 23, 0, uintptr(unsafe.Pointer(&endpoint)))
	if int32(hr) < 0 || endpoint == nil {
		return false
	}
	m.endpoint.release()
	m.endpoint, m.id, m.valid = endpoint, name, false
	return true
}
func (m *volumeMonitor) reset() {
	m.endpoint.release()
	m.endpoint = nil
	m.valid = false
}
func (m *volumeMonitor) read(t float64) (changed, up bool) {
	if !m.initialized || t-m.lastRead < .12 {
		return false, false
	}
	m.lastRead = t
	if t >= m.nextDevice {
		m.nextDevice = t + 2
		if !m.refresh() {
			m.reset()
			return false, false
		}
	}
	dev := m.endpoint
	if dev == nil {
		return false, false
	}
	var volume float32
	var mute int32
	// IAudioEndpointVolume.GetMasterVolumeLevelScalar and GetMute. No setters.
	hr, _, _ := syscall.SyscallN(dev.v[9], uintptr(unsafe.Pointer(dev)), uintptr(unsafe.Pointer(&volume)))
	hrMute, _, _ := syscall.SyscallN(dev.v[15], uintptr(unsafe.Pointer(dev)), uintptr(unsafe.Pointer(&mute)))
	if int32(hr) < 0 || int32(hrMute) < 0 {
		m.reset()
		return false, false
	}
	changed = m.valid && (math.Abs(float64(volume-m.level)) > .0001 || m.muted != (mute != 0))
	up = volume >= m.level
	m.valid, m.level, m.muted = true, volume, mute != 0
	if changed && !m.audible() {
		m.stop()
	}
	return changed && m.audible(), up
}
func (m *volumeMonitor) audible() bool { return !m.valid || (!m.muted && m.level > .0001) }
func (m *volumeMonitor) stop()         { playSound.Call(0, 0, 0) }
func (m *volumeMonitor) play(shape string, up bool, t float64) {
	if !m.audible() || t-m.lastPlay < .88 {
		return
	}
	wav := voices[cat.Partner(shape).Voice(up)]
	if len(wav) < 44 {
		return
	}
	// All four embedded buffers are process-lifetime data. SND_MEMORY, SND_ASYNC,
	// SND_NODEFAULT, SND_NOSTOP. Respect mute and the active playback endpoint.
	ok, _, _ := playSound.Call(uintptr(unsafe.Pointer(&wav[0])), 0, 0x17)
	runtime.KeepAlive(wav)
	if ok != 0 {
		m.lastPlay = t
	}
}
