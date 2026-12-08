#!/bin/bash
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
target="$root/build/Tab Sweep Helper.app"
mkdir -p "$target/Contents/MacOS"
cp "$root/macOS/Info.plist" "$target/Contents/Info.plist"
for arch in arm64 x86_64; do
  xcrun swiftc -O -target "$arch-apple-macos13.0" "$root/macOS/Helper.swift" -o "$root/build/helper-$arch"
done
xcrun lipo -create "$root/build/helper-arm64" "$root/build/helper-x86_64" -output "$target/Contents/MacOS/Tab Sweep Helper"
/usr/bin/codesign --force --sign - "$target"
/usr/bin/codesign --verify --strict "$target"
echo "Built $target"
