#!/bin/bash
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
helper="$root/build/Tab Sweep Helper.app"
[[ -d "$helper" ]] || "$root/scripts/build-helper.sh"
/usr/bin/codesign --verify --strict "$helper"
mkdir -p "$root/dist"
stage=$(mktemp -d "$root/build/package.XXXXXXXX")
trap 'rm -r "$stage"' EXIT
bundle="$stage/Tab Sweep"
mkdir -p "$bundle/macOS" "$bundle/scripts" "$bundle/artwork"
cp -R "$root/extension" "$bundle/extension"
cp "$root/Install Tab Sweep.command" "$root/LICENSE" "$root/README.md" "$bundle/"
cp "$root/macOS/Helper.swift" "$root/macOS/Info.plist" "$bundle/macOS/"
cp "$root/scripts/build-helper.sh" "$bundle/scripts/"
cp "$root/artwork/tab-sweep.webp" "$bundle/artwork/"
ditto --norsrc --noextattr "$helper" "$bundle/macOS/Tab Sweep Helper.app"
ditto -c -k --norsrc --noextattr --noqtn --keepParent "$bundle" "$stage/Tab-Sweep-Mac.zip"
mv "$stage/Tab-Sweep-Mac.zip" "$root/dist/Tab-Sweep-Mac.zip"
(cd "$root/dist" && shasum -a 256 Tab-Sweep-Mac.zip > SHA256SUMS)
