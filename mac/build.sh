#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p build
stage=$(mktemp -d "$PWD/build/.stage-XXXXXX")
trap 'rm -rf "$stage"' EXIT
name="动物光标.app"
app="$stage/$name"
bin="$app/Contents/MacOS"
resources="$app/Contents/Resources"
mkdir -p "$bin" "$resources"
plutil -lint Info.plist
cp Info.plist "$app/Contents/"
cp public.key "$resources/"
xcrun swiftc -parse-as-library -swift-version 6 -O -whole-module-optimization -target "arm64-apple-macosx14.0" Main.swift CatMotion.swift CatPair.swift CatPanel.swift OutputAudio.swift AnimalSettings.swift CustomCursor.swift NativePointer.swift Companion.swift Update.swift -o "$bin/AnimalCursor"
for src in ../native-assets/*.png ../native-assets/AppIcon.icns ../sound/meow*.wav ../sound/bark*.wav ../Playground.html; do
    if [[ -f "$src" ]]; then cp "$src" "$resources/"; fi
done
for style in laser paw yarn feather; do
    cp "../cursors/$style.png" "$resources/cursor-$style.png"
done
for image in ../cursors/theme-*.png; do
    cp "$image" "$resources/cursor-${image##*/}"
done
cp ../cursors/themes.json ../cursors/THIRD-PARTY-NOTICES.txt "$resources/"
codesign --force --sign - --timestamp=none "$app"
codesign --strict --verify --verbose=2 "$app"
if [[ "${1:-}" == "--check" || "${1:-}" == "--check-core" ]]; then
    "$bin/AnimalCursor" "$1"
fi
if [[ -d "build/$name" ]]; then mv "build/$name" "$stage/old.app"; fi
mv "$app" "build/$name"
echo "Built $PWD/build/$name"
