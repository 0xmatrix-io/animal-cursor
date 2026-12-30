package updater

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
)

type Pending struct {
	exe, stage, token string
	current, staged   os.FileInfo
	release           Release
}

func inTemp(exe, temp string) bool {
	dir := strings.ToLower(filepath.Clean(temp)) + string(os.PathSeparator)
	return strings.HasPrefix(strings.ToLower(filepath.Clean(exe)), dir)
}

func (r *Release) Download(ctx context.Context) (*Pending, error) {
	exe, err := os.Executable()
	if err != nil || !filepath.IsAbs(exe) || len(filepath.VolumeName(exe)) != 2 ||
		!strings.EqualFold(filepath.Ext(exe), ".exe") || inTemp(exe, os.TempDir()) {
		return nil, ErrLocation
	}
	resolved, err := filepath.EvalSymlinks(exe)
	if err != nil || !strings.EqualFold(resolved, exe) {
		return nil, ErrLocation
	}
	if _, ok := numbers(r.version); !ok || r.size < 1 || r.size > maxFile {
		return nil, ErrInvalid
	}
	body, err := fetch(ctx, r.url(), r.size)
	if err != nil {
		return nil, err
	}
	defer body.Close()
	return stage(exe, *r, body)
}

// The backup name is derived only from our directory and a local random nonce.
func BackupName(exe, token string) string {
	b, e := hex.DecodeString(token)
	if e != nil || len(b) != 16 || hex.EncodeToString(b) != token {
		return ""
	}
	return filepath.Join(filepath.Dir(exe), ".animal-cursor-"+token+".old")
}

func stage(exe string, r Release, body io.Reader) (*Pending, error) {
	old, err := os.Lstat(exe)
	if err != nil || !old.Mode().IsRegular() || old.Mode().Perm()&0200 == 0 {
		return nil, ErrLocation
	}
	// Windows may resolve path-based FileInfo lazily. Snapshot the handle's
	// identity before starting a long download or renaming the original.
	image, err := os.Open(exe)
	if err != nil {
		return nil, ErrLocation
	}
	identity, err := image.Stat()
	image.Close()
	if err != nil || !os.SameFile(identity, old) {
		return nil, ErrLocation
	}
	var nonce [16]byte
	if _, err = rand.Read(nonce[:]); err != nil {
		return nil, ErrLocation
	}
	p := &Pending{exe: exe, current: identity, token: hex.EncodeToString(nonce[:]), release: r}
	p.stage = filepath.Join(filepath.Dir(exe), ".animal-cursor-"+p.token+".part")
	f, err := os.OpenFile(p.stage, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0700)
	if err != nil {
		return nil, ErrLocation
	}
	p.staged, err = f.Stat()
	if err != nil {
		f.Close()
		return nil, ErrLocation
	}
	hash := sha256.New()
	n, err := io.Copy(io.MultiWriter(f, hash), io.LimitReader(body, r.size+1))
	if err == nil {
		err = f.Sync()
	}
	closeErr := f.Close()
	if err != nil || closeErr != nil || n != r.size || hex.EncodeToString(hash.Sum(nil)) != r.hash {
		p.Discard()
		if err != nil || closeErr != nil {
			var pathErr *os.PathError
			if errors.As(err, &pathErr) || closeErr != nil {
				return nil, ErrLocation
			}
			return nil, ErrNetwork
		}
		return nil, ErrInvalid
	}
	return p, nil
}

func same(path string, info os.FileInfo) bool {
	got, err := os.Lstat(path)
	return err == nil && got.Mode().IsRegular() && os.SameFile(info, got)
}

func (p *Pending) Discard() {
	if same(p.stage, p.staged) {
		_ = os.Remove(p.stage)
	}
}

type moveFile func(string, string) error
type restart func(exe, token string) error

// Both renames are local and refuse to overwrite any existing file. The
// current process remains alive until the new copy confirms it is ready.
func (p *Pending) Install(start restart) error {
	return p.install(start, moveNoReplace)
}

func (p *Pending) install(start restart, move moveFile) error {
	defer p.Discard()
	backup := BackupName(p.exe, p.token)
	if backup == "" || !same(p.exe, p.current) || !same(p.stage, p.staged) {
		return ErrLocation
	}
	if move(p.exe, backup) != nil {
		return ErrLocation
	}
	if same(backup, p.current) && move(p.stage, p.exe) == nil {
		err := p.verifyAndStart(start)
		if err == nil {
			return nil
		}
		if !same(p.exe, p.staged) || move(p.exe, p.stage) != nil {
			return fmt.Errorf("新版启动失败，旧版备份保留于 %s", backup)
		}
	}
	if !same(backup, p.current) || move(backup, p.exe) != nil {
		return fmt.Errorf("更新失败，请将备份恢复为原文件名\n%s", backup)
	}
	return errors.New("无法安装或启动新版，已恢复原版本")
}

// Pin the final file against writes and renames through CreateProcess. Check
// the exact bytes at the launch path again after both moves.
func (p *Pending) verifyAndStart(start restart) error {
	f, err := pinned(p.exe)
	if err != nil {
		return ErrLocation
	}
	defer f.Close()
	info, err := f.Stat()
	if err != nil || !os.SameFile(p.staged, info) || info.Size() != p.release.size {
		return ErrInvalid
	}
	hash := sha256.New()
	n, err := io.Copy(hash, io.LimitReader(f, p.release.size+1))
	if err != nil || n != p.release.size || hex.EncodeToString(hash.Sum(nil)) != p.release.hash {
		return ErrInvalid
	}
	return start(p.exe, p.token)
}
