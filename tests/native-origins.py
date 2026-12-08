"""Run on macOS with the unpacked release / source-built helper app as argv[1]."""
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
with TemporaryDirectory() as host_dir:
    subprocess.run([root / "scripts/register-host.sh", app, host_dir], check=True)
    config = json.loads((Path(host_dir) / "com.tabsweep.helper.json").read_text())
    assert config["name"] == "com.tabsweep.helper" and config["type"] == "stdio"
    assert Path(config["path"]) == app / "Contents/MacOS/Tab Sweep Helper"
    assert set(config["allowed_origins"]) == allowed and len(config["allowed_origins"]) == 2

# Omitting the review token exercises the native protocol without opening Chrome menus.
frame = struct.pack("<I", 2) + b"{}"
for origin in sorted(allowed):
    data = subprocess.check_output([config["path"], origin], input=frame, timeout=8)
    assert len(data) >= 4 and struct.unpack("<I", data[:4])[0] == len(data) - 4
    reply = json.loads(data[4:])
    assert reply == {"type": "error", "message": "Missing review window.", "verified": 0}
    print("Accepted and replied:", origin)
for origin in ["chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/", next(iter(allowed)) + "extra"]:
    assert not subprocess.check_output([config["path"], origin], input=frame, timeout=8)
print("Rejected two unregistered callers.")
