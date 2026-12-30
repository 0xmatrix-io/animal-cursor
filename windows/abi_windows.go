//go:build windows && amd64

package main

import "unsafe"

// Verify that Go layouts still match the Windows x64 SDK before linking.
// Both sides must have identical array lengths or the build fails.
var (
	_ [976]byte = [unsafe.Sizeof(notifyData{})]byte{}
	_ [80]byte  = [unsafe.Sizeof(windowClass{})]byte{}
	_ [48]byte  = [unsafe.Sizeof(message{})]byte{}
	_ [40]byte  = [unsafe.Sizeof(bitmapHeader{})]byte{}
	_ [40]byte  = [unsafe.Sizeof(monitor{})]byte{}
	_ [16]byte  = [unsafe.Sizeof(rawDevice{})]byte{}
	_ [24]byte  = [unsafe.Sizeof(rawHeader{})]byte{}
	_ [48]byte  = [unsafe.Sizeof(rawMouse{})]byte{}
	_ [28]byte  = [unsafe.Offsetof(rawMouse{}.ButtonFlags)]byte{}
)
