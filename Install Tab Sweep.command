#!/bin/zsh
set -euo pipefail
package_dir="${0:A:h}"
support_dir="$HOME/Library/Application Support/Tab Sweep"
host_dir="$HOME/Library/Application Support/Google/Chrome/NativeMessagingHosts"
app_dir="$support_dir/Tab Sweep Helper.app"
helper_source="$package_dir/macOS/Tab Sweep Helper.app"
if [[ ! -d "$helper_source" || "${1:-}" == "--from-source" ]]; then
  "$package_dir/scripts/build-helper.sh"
  helper_source="$package_dir/build/Tab Sweep Helper.app"
fi
/usr/bin/codesign --verify --strict "$helper_source"
mkdir -p "$support_dir" "$host_dir"
if [[ ! -x "$app_dir/Contents/MacOS/Tab Sweep Helper" ]] || ! diff -qr "$helper_source" "$app_dir" >/dev/null; then
  ditto "$helper_source" "$app_dir"
fi
if [[ "${1:-}" != "--helper-only" ]]; then
  ditto "$package_dir/extension" "$support_dir/extension"
fi
host_file="$host_dir/com.tabsweep.helper.json"
staged_file=$(mktemp "$host_dir/.tabsweep.XXXXXX")
trap '[[ ! -e "$staged_file" ]] || unlink "$staged_file"' EXIT
/usr/bin/plutil -create xml1 "$staged_file"
/usr/bin/plutil -insert name -string com.tabsweep.helper "$staged_file"
/usr/bin/plutil -insert description -string 'Tab Sweep Mac helper' "$staged_file"
/usr/bin/plutil -insert type -string stdio "$staged_file"
/usr/bin/plutil -insert path -string "$app_dir/Contents/MacOS/Tab Sweep Helper" "$staged_file"
/usr/bin/plutil -insert allowed_origins -json '["chrome-extension://kekjkidofljffdgdlgcandjlidbhhoog/"]' "$staged_file"
/usr/bin/plutil -lint "$staged_file"
/usr/bin/plutil -convert json "$staged_file"
mv "$staged_file" "$host_file"
if [[ "${1:-}" == "--helper-only" ]]; then
  print 'Enable Tab Sweep Helper in macOS privacy settings, then return to Tab Sweep and click Check connection.'
else
  print 'Tab Sweep is ready to load.'
  print "Chrome extension folder: $support_dir/extension"
  print '1. In Chrome, open chrome://extensions and turn on Developer mode.'
  print '2. Click Load unpacked and select the extension folder revealed in Finder.'
  print '3. In macOS Accessibility settings, enable Tab Sweep Helper.'
  print '4. Click Tab Sweep in Chrome to review your saved groups.'
  open -R "$support_dir/extension"
  open -b com.google.Chrome 'chrome://extensions/'
fi
open -n -a "$app_dir" --args --permission
