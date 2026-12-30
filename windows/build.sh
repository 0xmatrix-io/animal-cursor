#!/bin/sh
# Cross-build on macOS/Linux, or run in Git Bash with Go 1.23+ on Windows.
set -eu
cd "$(dirname "$0")"
if [ -x "$PWD/toolchain/go/bin/go" ]; then
  export PATH="$PWD/toolchain/go/bin:$PATH"
  export GOPATH="$PWD/toolchain/pkg" GOCACHE="$PWD/toolchain/cache"
  export GOENV=off GOTELEMETRY=off GOTOOLCHAIN=local
fi
if ! command -v go >/dev/null; then echo '请先安装 Go 1.23 或更高版本' >&2; exit 1; fi
mkdir -p assets build
for file in ../sound/meow.wav ../sound/meow2.wav ../sound/bark.wav ../sound/bark2.wav ../Playground.html; do
  test -s "$file" || { echo "缺少资源 $file" >&2; exit 1; }
  cp "$file" assets/
done
mkdir -p cursors
for style in laser paw yarn feather; do cp "../cursors/$style.png" "cursors/$style.png"; done
cp ../cursors/themes.json ../cursors/theme-*.png ../cursors/THIRD-PARTY-NOTICES.txt cursors/
go run ./cmd/resources
go test -count=1 -v . ./internal/...
GOOS=windows GOARCH=amd64 CGO_ENABLED=0 go vet ./...
GOOS=windows GOARCH=amd64 CGO_ENABLED=0 go build -trimpath -buildvcs=false -ldflags="-s -w -H=windowsgui" -o build/动物光标.exe .
go run ./cmd/resources verify build/动物光标.exe
