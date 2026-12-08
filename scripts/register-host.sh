#!/bin/bash
set -euo pipefail
app_dir=${1:?Expected the installed helper app path}
host_dir=${2:?Expected the Chrome native messaging hosts directory}
origins=$(/usr/bin/plutil -extract TabSweepAllowedOrigins json -o - "$app_dir/Contents/Info.plist")
mkdir -p "$host_dir"
staged_file=$(mktemp "$host_dir/.tabsweep.XXXXXX")
trap '[[ ! -e "$staged_file" ]] || unlink "$staged_file"' EXIT
/usr/bin/plutil -create xml1 "$staged_file"
/usr/bin/plutil -insert name -string com.tabsweep.helper "$staged_file"
/usr/bin/plutil -insert description -string 'Tab Sweep Mac helper' "$staged_file"
/usr/bin/plutil -insert type -string stdio "$staged_file"
/usr/bin/plutil -insert path -string "$app_dir/Contents/MacOS/Tab Sweep Helper" "$staged_file"
/usr/bin/plutil -insert allowed_origins -json "$origins" "$staged_file"
/usr/bin/plutil -convert json "$staged_file"
mv "$staged_file" "$host_dir/com.tabsweep.helper.json"
