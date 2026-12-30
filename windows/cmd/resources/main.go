// go run ./cmd/resources creates Windows resources and a random-access
// animation index from the same PNG atlases used by the Mac application.
package main

import (
	"animal-cursor/internal/cat"
	"archive/zip"
	"bytes"
	"debug/pe"
	"fmt"
	"github.com/tc-hib/winres"
	"github.com/tc-hib/winres/version"
	"image"
	"image/draw"
	"image/png"
	"os"
	"path/filepath"
	"runtime"
	"sort"
)

func check(err error) {
	if err != nil {
		panic(err)
	}
}
func read(path string) []byte { b, err := os.ReadFile(path); check(err); return b }
func load(path string) image.Image {
	f, e := os.Open(path)
	check(e)
	defer f.Close()
	im, e := png.Decode(f)
	check(e)
	return im
}
func writeResources() {
	var rs winres.ResourceSet
	// The Go runtime and golang.org/x/image share the Go Authors' BSD license.
	check(rs.Set(winres.RT_RCDATA, winres.Name("GO_LICENSE"), 0, read(filepath.Join(runtime.GOROOT(), "LICENSE"))))
	ico, e := winres.NewIconFromResizedImage(load("../AppIcon.iconset/icon_256x256.png"), []int{256, 128, 64, 48, 40, 32, 24, 20, 16})
	check(e)
	check(rs.SetIcon(winres.ID(1), ico))
	v := [4]uint16{1, 9, 3, 0}
	rs.SetManifest(winres.AppManifest{
		Identity:    winres.AssemblyIdentity{Name: "AnimalCursor.Desktop", Version: v},
		Description: "动物光标", Compatibility: winres.Win10AndAbove,
		ExecutionLevel: winres.AsInvoker, DPIAwareness: winres.DPIPerMonitorV2,
		UseCommonControlsV6: true, LongPathAware: true,
	})
	ver := version.Info{FileVersion: v, ProductVersion: v}
	for k, s := range map[string]string{"FileDescription": "动物光标 · 桌面伙伴", "ProductName": "动物光标", "InternalName": "AnimalCursor", "FileVersion": "1.9.3", "ProductVersion": "1.9.3", "OriginalFilename": "动物光标.exe"} {
		check(ver.Set(0x804, k, s))
	}
	rs.SetVersionInfo(ver)
	out, err := os.Create("resources_windows_amd64.syso")
	check(err)
	check(rs.WriteObject(out, winres.ArchAMD64))
	check(out.Close())
}

func writeFrames() {
	out, err := os.Create("assets/frames.zip")
	check(err)
	z := zip.NewWriter(out)
	list := make([]string, 0, len(cat.Clips))
	for name := range cat.Clips {
		list = append(list, name)
	}
	sort.Strings(list)
	const n = cat.Tile
	tile := image.NewRGBA(image.Rect(0, 0, n, n))
	count, atlases := 0, 0
	pack := func(file string, rows, columns int, key func(int, int) string) {
		atlas := load(filepath.Join("../native-assets", file))
		if atlas.Bounds() != image.Rect(0, 0, n*columns, n*rows) {
			panic("图集尺寸错误 " + file)
		}
		for row := 0; row < rows; row++ {
			for col := 0; col < columns; col++ {
				draw.Draw(tile, tile.Rect, atlas, image.Pt(n*col, n*row), draw.Src)
				pixels := tile.Pix
				for j := 0; j < len(pixels); j += 4 {
					pixels[j], pixels[j+2] = pixels[j+2], pixels[j]
				}
				entry, err := z.Create(key(row, col))
				check(err)
				_, err = entry.Write(pixels)
				check(err)
				count++
			}
		}
		atlases++
	}
	for _, variant := range cat.Variants {
		for _, name := range list {
			base := variant + "-" + name
			pack(base+".png", 8, cat.Clips[name].Frames, func(heading, frame int) string {
				return cat.Name(variant, cat.Pose{Name: name, Heading: heading, Frame: frame})
			})
			if columns := cat.FrontColumns(variant, name); columns > 0 {
				pack(base+"-front.png", cat.FrontPhases, columns, func(phase, frame int) string {
					return cat.FrontName(variant, name, phase, frame)
				})
			}
		}
	}
	check(z.Close())
	check(out.Close())
	fmt.Printf("Packed %d frames from %d atlases.\n", count, atlases)
}

func verify(path string) {
	exe, err := pe.Open(path)
	check(err)
	defer exe.Close()
	hdr, ok := exe.OptionalHeader.(*pe.OptionalHeader64)
	if exe.Machine != pe.IMAGE_FILE_MACHINE_AMD64 || !ok || hdr.Subsystem != pe.IMAGE_SUBSYSTEM_WINDOWS_GUI || exe.Section(".rsrc") == nil {
		panic("PE 格式错误")
	}
	f, err := os.Open(path)
	check(err)
	defer f.Close()
	rs, err := winres.LoadFromEXE(f)
	check(err)
	if _, err = rs.GetIcon(winres.ID(1)); err != nil {
		panic(err)
	}
	data := read(path)
	for _, asset := range []string{"meow.wav", "meow2.wav", "bark.wav", "bark2.wav", "Playground.html", "frames.zip"} {
		content := read(filepath.Join("assets", asset))
		if filepath.Ext(asset) == ".wav" && (len(content) < 44 || string(content[:4]) != "RIFF" || string(content[8:12]) != "WAVE") {
			panic("音效格式错误 " + asset)
		}
		if !bytes.Contains(data, content) {
			panic("未内嵌 " + asset)
		}
	}
	fmt.Printf("Verified PE32+ Windows x64 GUI, %d Win32 resources, icon, four sounds, HTML and animation data.\n", rs.Count())
}

func main() {
	if len(os.Args) > 1 && os.Args[1] == "verify" {
		verify(os.Args[2])
		return
	}
	check(os.MkdirAll("assets", 0755))
	writeResources()
	writeFrames()
}
