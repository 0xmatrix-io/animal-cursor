// Package updater accepts only signed AnimalCursor releases from the fixed GitHub repository.
package updater

import (
	"context"
	"crypto/ed25519"
	_ "embed"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strconv"
	"strings"
	"time"
)

const (
	Version     = "1.9.4"
	Releases    = "https://github.com/0xmatrix-io/animal-cursor/releases"
	manifestURL = Releases + "/latest/download/animal-cursor-update.json"
	filename    = "AnimalCursor-Windows-x64.exe"
	maxManifest = 64 << 10
	maxFile     = 512 << 20
)

//go:embed public.key
var publicKey string

var (
	ErrInvalid  = errors.New("更新签名、版本或文件校验失败")
	ErrNetwork  = errors.New("无法从 GitHub 下载更新")
	ErrLocation = errors.New("当前位置无法安全替换程序，请把动物光标放在本地可写的非临时文件夹")
)

type Release struct {
	version string
	size    int64
	hash    string
}

func (r Release) Version() string { return r.version }

func (r Release) url() string {
	return Releases + "/download/v" + r.version + "/" + filename
}

func numbers(s string) ([3]uint64, bool) {
	var out [3]uint64
	parts := strings.Split(s, ".")
	if len(parts) != 3 {
		return out, false
	}
	for i, p := range parts {
		n, err := strconv.ParseUint(p, 10, 32)
		if err != nil || strconv.FormatUint(n, 10) != p {
			return out, false
		}
		out[i] = n
	}
	return out, true
}

func parse(data []byte, key string) (*Release, error) {
	pub, err := base64.StdEncoding.Strict().DecodeString(strings.TrimSpace(key))
	if err != nil || len(pub) != ed25519.PublicKeySize || len(data) > maxManifest {
		return nil, ErrInvalid
	}
	var envelope struct{ Payload, Signature string }
	if json.Unmarshal(data, &envelope) != nil {
		return nil, ErrInvalid
	}
	payload, err := base64.StdEncoding.Strict().DecodeString(envelope.Payload)
	if err != nil {
		return nil, ErrInvalid
	}
	sig, err := base64.StdEncoding.Strict().DecodeString(envelope.Signature)
	if err != nil || !ed25519.Verify(pub, payload, sig) {
		return nil, ErrInvalid
	}
	var doc struct {
		Product, Version string
		Schema           int
		Windows          struct {
			Name, SHA256 string
			Size         int64
		}
	}
	if json.Unmarshal(payload, &doc) != nil || doc.Product != "animal-cursor" || doc.Schema != 1 {
		return nil, ErrInvalid
	}
	w := doc.Windows
	hash, err := hex.DecodeString(w.SHA256)
	if err != nil || len(hash) != 32 || hex.EncodeToString(hash) != w.SHA256 || w.Name != filename || w.Size < 1 || w.Size > maxFile {
		return nil, ErrInvalid
	}
	next, ok := numbers(doc.Version)
	current, valid := numbers(Version)
	if !ok || !valid {
		return nil, ErrInvalid
	}
	for i, n := range next {
		if n < current[i] {
			return nil, nil
		}
		if n > current[i] {
			return &Release{doc.Version, w.Size, w.SHA256}, nil
		}
	}
	return nil, nil
}

func redirect(req *http.Request, via []*http.Request) error {
	if len(via) > 5 || req.URL.Scheme != "https" || req.URL.User != nil {
		return ErrNetwork
	}
	switch req.URL.Host {
	case "github.com", "release-assets.githubusercontent.com", "objects.githubusercontent.com":
		return nil
	}
	return ErrNetwork
}

var client = &http.Client{Timeout: 8 * time.Minute, CheckRedirect: redirect}

func fetch(ctx context.Context, url string, limit int64) (io.ReadCloser, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return nil, ErrNetwork
	}
	req.Header.Set("User-Agent", "AnimalCursor-Windows/"+Version)
	req.Header.Set("Accept-Encoding", "identity")
	res, err := client.Do(req)
	if err != nil {
		return nil, ErrNetwork
	}
	if res.StatusCode != http.StatusOK || res.ContentLength > limit {
		res.Body.Close()
		return nil, ErrNetwork
	}
	return res.Body, nil
}

// Check returns nil without error if the signed version is not newer.
func Check(ctx context.Context) (*Release, error) {
	ctx, cancel := context.WithTimeout(ctx, 25*time.Second)
	defer cancel()
	body, err := fetch(ctx, manifestURL, maxManifest)
	if err != nil {
		return nil, err
	}
	defer body.Close()
	data, err := io.ReadAll(io.LimitReader(body, maxManifest+1))
	if err != nil {
		return nil, ErrNetwork
	}
	return parse(data, publicKey)
}
