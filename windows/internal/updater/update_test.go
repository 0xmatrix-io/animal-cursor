package updater

import (
	"crypto/ed25519"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func signed(t *testing.T) (string, func(string) []byte) {
	t.Helper()
	pub, priv, e := ed25519.GenerateKey(rand.Reader)
	if e != nil {
		t.Fatal(e)
	}
	encode := base64.StdEncoding.EncodeToString
	return encode(pub) + "\n", func(doc string) []byte {
		data, _ := json.Marshal(map[string]string{"payload": encode([]byte(doc)), "signature": encode(ed25519.Sign(priv, []byte(doc)))})
		return data
	}
}

const oldImage = "old fixture"
const newImage = "new fixture"

func manifest(version string) string {
	return fmt.Sprintf("{\n  \"product\":\"animal-cursor\", \"schema\":1, \"version\":%q, \"windows\":{\"name\":\"AnimalCursor-Windows-x64.exe\",\"size\":%d,\"sha256\":\"%x\"}, \"macos\":{}}\n", version, len(newImage), sha256.Sum256([]byte(newImage)))
}

func TestSignedRelease(t *testing.T) {
	key, e := base64.StdEncoding.Strict().DecodeString(strings.TrimSpace(publicKey))
	if e != nil || len(key) != 32 {
		t.Fatal("missing production verification key")
	}
	if manifestURL != "https://github.com/0xmatrix-io/animal-cursor/releases/latest/download/animal-cursor-update.json" {
		t.Fatal("wrong channel")
	}
	pub, sign := signed(t)
	for _, v := range []string{"1.9.5", "1.10.0", "2.0.0"} {
		r, e := parse(sign(manifest(v)), pub)
		if e != nil || r == nil || r.url() != "https://github.com/0xmatrix-io/animal-cursor/releases/download/v"+v+"/AnimalCursor-Windows-x64.exe" {
			t.Fatal(v, r, e)
		}
	}
	for _, v := range []string{"0.9.10", "1.6.99", "1.7.0", "1.8.0", "1.9.0", "1.9.1", "1.9.2", "1.9.3", Version} {
		r, e := parse(sign(manifest(v)), pub)
		if r != nil || e != nil {
			t.Fatal("downgrade or repeat", v)
		}
	}
	for _, v := range []string{"1", "v2.0.0", "2.0.0.1", "1.08.0", "1.7.-1", "2.0.0-rc", "2.0.0/../x", "2.0.1?cmd", "1.4294967296.0", "2.1.0 "} {
		if r, e := parse(sign(manifest(v)), pub); r != nil || e == nil {
			t.Fatal("bad version accepted", v)
		}
	}
}

func TestReleaseSizeLimit(t *testing.T) {
	pub, sign := signed(t)
	for _, size := range []int64{310 << 20, 512 << 20, (512 << 20) + 1} {
		doc := strings.Replace(manifest("2.0.0"), fmt.Sprintf(`"size":%d`, len(newImage)), fmt.Sprintf(`"size":%d`, size), 1)
		r, err := parse(sign(doc), pub)
		if size > 512<<20 {
			if err == nil || r != nil {
				t.Fatal("accepted oversized update")
			}
		} else if err != nil || r == nil || r.size != size {
			t.Fatal("rejected supported release size", size, err)
		}
	}
}

func TestRejectInvalidSignaturesAndMetadata(t *testing.T) {
	pub, sign := signed(t)
	other, _ := signed(t)
	doc := manifest("2.0.0")
	for _, k := range []string{"", other, "aA==", publicKey} {
		if r, e := parse(sign(doc), k); r != nil || e == nil {
			t.Fatal("bad key accepted")
		}
	}
	var envelope map[string]string
	json.Unmarshal(sign(doc), &envelope)
	envelope["payload"] = base64.StdEncoding.EncodeToString([]byte(doc + " "))
	tampered, _ := json.Marshal(envelope)
	for _, b := range [][]byte{tampered, []byte("{}"), []byte("not json"), sign(doc + strings.Repeat(" ", maxManifest))} {
		if r, e := parse(b, pub); r != nil || e == nil {
			t.Fatal("bad envelope or tampering accepted")
		}
	}
	digest := fmt.Sprintf("%x", sha256.Sum256([]byte(newImage)))
	for _, pair := range [][2]string{{"animal-cursor", "other"}, {"schema\":1", "schema\":2"}, {filename, "../other.exe"}, {"size\":11", "size\":0"}, {"size\":11", "size\":9999999999"}, {digest, strings.ToUpper(digest)}, {digest, "abcd"}} {
		bad := strings.Replace(doc, pair[0], pair[1], 1)
		if r, e := parse(sign(bad), pub); r != nil || e == nil {
			t.Fatal("metadata accepted", bad)
		}
	}
}

func TestRedirectAndPaths(t *testing.T) {
	for _, url := range []string{"http://github.com/file", "https://example.org/a", "https://github.com.example.org/a", "https://github.com:8080/a", "https://user@github.com/a"} {
		req, _ := http.NewRequest("GET", url, nil)
		if redirect(req, nil) == nil {
			t.Fatal("foreign redirect", url)
		}
	}
	req, _ := http.NewRequest("GET", "https://release-assets.githubusercontent.com/a", nil)
	if redirect(req, nil) != nil || redirect(req, make([]*http.Request, 6)) == nil {
		t.Fatal("redirect policy")
	}
	if !inTemp(filepath.Join("temp", "sub", "m.exe"), "TEMP") || inTemp(filepath.Join("temp2", "m.exe"), "temp") {
		t.Fatal("temporary folder boundary")
	}
	for _, token := range []string{"", "../victim", "12345", strings.Repeat("a", 32) + "/x"} {
		if BackupName("m.exe", token) != "" {
			t.Fatal("unsafe backup path")
		}
	}
}

func fixture(t *testing.T) (string, Release) {
	t.Helper()
	dir := t.TempDir()
	exe := filepath.Join(dir, "动物光标 1.exe")
	if err := os.WriteFile(exe, []byte(oldImage), 0700); err != nil {
		t.Fatal(err)
	}
	pub, sign := signed(t)
	r, e := parse(sign(manifest("2.0.0")), pub)
	if e != nil || r == nil {
		t.Fatal(e)
	}
	return exe, *r
}

func contents(t *testing.T, path, expected string) {
	t.Helper()
	got, e := os.ReadFile(path)
	if e != nil || string(got) != expected {
		t.Fatal(path, e, string(got))
	}
}

func TestRejectTruncatedOversizeAndCorruptedDownloads(t *testing.T) {
	exe, r := fixture(t)
	for _, data := range []string{"", newImage[:5], newImage + "x", oldImage} {
		if pending, err := stage(exe, r, strings.NewReader(data)); pending != nil || err == nil {
			t.Fatal("staged bad body", data)
		}
		contents(t, exe, oldImage)
		entries, _ := os.ReadDir(filepath.Dir(exe))
		if len(entries) != 1 {
			t.Fatal("stale temporary file")
		}
	}
}

func TestReplaceAndRollback(t *testing.T) {
	for _, mode := range []string{"success", "restart", "rename", "tampered", "collision", "cancel", "replaced"} {
		t.Run(mode, func(t *testing.T) {
			exe, r := fixture(t)
			p, e := stage(exe, r, strings.NewReader(newImage))
			if e != nil {
				t.Fatal(e)
			}
			backup := BackupName(exe, p.token)
			called := false
			launch := func(path, token string) error {
				called = true
				if path != exe || token != p.token {
					t.Fatal("changed executable or backup")
				}
				contents(t, path, newImage)
				contents(t, backup, oldImage)
				if mode == "restart" {
					return errors.New("startup failed")
				}
				return nil
			}
			move := moveNoReplace
			switch mode {
			case "rename":
				move = func(a, b string) error {
					if a == p.stage {
						return os.ErrPermission
					}
					return moveNoReplace(a, b)
				}
			case "tampered":
				if err := os.WriteFile(p.stage, []byte(oldImage), 0700); err != nil {
					t.Fatal(err)
				}
			case "collision":
				if err := os.WriteFile(backup, []byte("unrelated"), 0600); err != nil {
					t.Fatal(err)
				}
			case "cancel":
				p.Discard()
			case "replaced":
				if err := os.Rename(exe, exe+".saved"); err != nil {
					t.Fatal(err)
				}
				if err := os.WriteFile(exe, []byte("unrelated"), 0700); err != nil {
					t.Fatal(err)
				}
			}
			e = p.install(launch, move)
			if (e == nil) != (mode == "success") || called != (mode == "success" || mode == "restart") {
				t.Fatal(mode, e, called)
			}
			if mode == "success" {
				contents(t, exe, newImage)
				contents(t, backup, oldImage)
			} else if mode == "replaced" {
				contents(t, exe, "unrelated")
			} else {
				contents(t, exe, oldImage)
			}
			if mode == "collision" {
				contents(t, backup, "unrelated")
			}
			if _, e = os.Stat(p.stage); !os.IsNotExist(e) {
				t.Fatal("staged file left behind")
			}
		})
	}
}
