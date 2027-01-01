"""Rebuild the GitHub ZIPs around the helpers from an earlier release.

Use this when the Mac helper didn't change. It is copied byte for byte, so it needs no new signature,
and so is the Windows installer unless you pass a new one. Files come from the HEAD commit.

    python scripts/repack-release.py v2.0.0 path/to/that/release [path/to/new/Tab-Sweep-Helper.msi]
"""
import hashlib
import subprocess
import sys
import time
import zipfile
from pathlib import Path

root = Path(__file__).resolve().parent.parent
MAC_SOURCE = ["macOS", "scripts/build-helper.sh"]
WINDOWS_SOURCE = ["windows/Helper.cs", "windows/Installer.wxs", "windows/com.tabsweep.helper.json"]
MAC = ["extension", "Install Tab Sweep.command", "Install Mac Helper.command", "LICENSE", "README.md", "macOS",
       "scripts/build-helper.sh", "scripts/register-host.sh", "artwork/tab-sweep.webp"]
APP = "Tab Sweep/macOS/Tab Sweep Helper.app/"


def git(*args):
    return subprocess.run(["git", "-C", str(root), *args], check=True, capture_output=True).stdout


def add(archive, name, data, mode=0o100644):
    info = zipfile.ZipInfo(name, time.localtime()[:6])
    info.create_system = 3  # Unix, so the Mac installers stay executable
    info.external_attr = mode << 16
    info.compress_type = zipfile.ZIP_DEFLATED
    archive.writestr(info, data)


def add_tracked(archive, prefix, *paths):
    for line in git("ls-tree", "-r", "-z", "HEAD", "--", *paths).decode().split("\0")[:-1]:
        details, path = line.split("\t")
        mode, _, blob = details.split()
        add(archive, prefix + path, git("cat-file", "blob", blob), int(mode, 8))


tag, previous = sys.argv[1], Path(sys.argv[2])
new_msi = Path(sys.argv[3]) if len(sys.argv) > 3 else None
if git("diff", "--name-only", tag, "HEAD", "--", *MAC_SOURCE, *([] if new_msi else WINDOWS_SOURCE)):
    sys.exit(f"The helper source changed since {tag}. Build it instead.")
published = dict(reversed(line.split()) for line in (previous / "SHA256SUMS").read_text().splitlines())
for name in ["Tab-Sweep-Mac.zip", "Tab-Sweep-Helper.msi"]:
    if hashlib.sha256((previous / name).read_bytes()).hexdigest() != published[name]:
        sys.exit(f"{name} does not match the checksum published with {tag}.")

dist = root / "dist"
dist.mkdir(exist_ok=True)
msi = (new_msi or previous / "Tab-Sweep-Helper.msi").read_bytes()
(dist / "Tab-Sweep-Helper.msi").write_bytes(msi)

with zipfile.ZipFile(previous / "Tab-Sweep-Mac.zip") as old, zipfile.ZipFile(dist / "Tab-Sweep-Mac.zip", "w") as new:
    add_tracked(new, "Tab Sweep/", *MAC)
    for item in old.infolist():
        if item.filename.startswith((APP, "__MACOSX/" + APP)):
            new.writestr(item, old.read(item))

with zipfile.ZipFile(dist / "Tab-Sweep-Windows.zip", "w") as new:
    add(new, "Tab-Sweep-Helper.msi", msi)
    add_tracked(new, "", "extension", "LICENSE")
    add(new, "INSTALL.txt", git("cat-file", "blob", "HEAD:windows/INSTALL.txt"))

names = ["Tab-Sweep-Helper.msi", "Tab-Sweep-Windows.zip", "Tab-Sweep-Mac.zip"]
sums = "".join(f"{hashlib.sha256((dist / name).read_bytes()).hexdigest()}  {name}\n" for name in names)
(dist / "SHA256SUMS").write_text(sums, newline="\n")
print(sums, end="")
