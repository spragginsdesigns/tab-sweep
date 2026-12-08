#!/bin/bash
set -euo pipefail
: "${TAB_SWEEP_SIGNING_IDENTITY:?Set the full Developer ID Application certificate name.}"
: "${TAB_SWEEP_NOTARY_PROFILE:?Set the matching notarytool Keychain profile name.}"
root=$(cd "$(dirname "$0")/.." && pwd)
"$root/scripts/build-helper.sh"
helper="$root/build/Tab Sweep Helper.app"
stage=$(mktemp -d "$root/build/notarize.XXXXXXXX")
trap 'rm -r "$stage"' EXIT
ditto -c -k --keepParent "$helper" "$stage/helper.zip"
xcrun notarytool submit "$stage/helper.zip" --keychain-profile "$TAB_SWEEP_NOTARY_PROFILE" --wait --output-format plist > "$stage/result.plist"
if [[ "$(plutil -extract status raw -o - "$stage/result.plist")" != Accepted ]]; then
  plutil -p "$stage/result.plist" >&2
  exit 1
fi
echo "Apple accepted submission $(plutil -extract id raw -o - "$stage/result.plist")."
xcrun stapler staple "$helper"
"$root/scripts/package.sh"
