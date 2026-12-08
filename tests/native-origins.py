"""Pass the installed helper .exe on Windows or the helper .app on macOS."""
import json
from pathlib import Path
import struct
import subprocess
import sys
from tempfile import TemporaryDirectory

app = Path(sys.argv[1]).resolve(strict=True)
root = Path(__file__).resolve().parents[1]
allowed = {
    "chrome-extension://akmhckjnngnifamllnccppgceofgamlk/",
    "chrome-extension://kekjkidofljffdgdlgcandjlidbhhoog/",
}
if sys.platform == "win32":
    config = json.loads((app.parent / "com.tabsweep.helper.json").read_text())
    executable = app.parent / config["path"]
    assert executable == app
else:
    with TemporaryDirectory() as host_dir:
        subprocess.run([root / "scripts/register-host.sh", app, host_dir], check=True)
        config = json.loads((Path(host_dir) / "com.tabsweep.helper.json").read_text())
        executable = Path(config["path"])
        assert executable == app / "Contents/MacOS/Tab Sweep Helper"
assert config["name"] == "com.tabsweep.helper" and config["type"] == "stdio"
assert set(config["allowed_origins"]) == allowed and len(config["allowed_origins"]) == 2

# Omitting the review token exercises the native protocol without opening Chrome menus.
frame = struct.pack("<I", 2) + b"{}"
for origin in sorted(allowed):
    data = subprocess.check_output([executable, origin], input=frame, timeout=8)
    assert len(data) >= 4 and struct.unpack("<I", data[:4])[0] == len(data) - 4
    reply = json.loads(data[4:])
    assert reply == {"type": "error", "message": "Missing review window.", "verified": 0}
    print("Accepted and replied:", origin)
for origin in ["chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/", next(iter(allowed)) + "extra"]:
    assert not subprocess.check_output([executable, origin], input=frame, timeout=8)
print("Rejected two unregistered callers.")
