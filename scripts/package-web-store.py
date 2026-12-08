#!/usr/bin/env python3
"""Create the extension ZIP for the Chrome Web Store developer dashboard."""
import json
import subprocess
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

root = Path(__file__).resolve().parents[1]
manifest = json.loads((root / "extension/manifest.json").read_text())
# Chrome assigns the store ID. The checked-in key preserves the unpacked install ID.
del manifest["key"]
package = root / "dist" / f"Tab-Sweep-Web-Store-{manifest['version']}.zip"
package.parent.mkdir(exist_ok=True)
files = subprocess.check_output(
    ["git", "ls-files", "-z", "--", "extension"], cwd=root
).decode().split("\0")
with ZipFile(package, "w", ZIP_DEFLATED) as archive:
    archive.writestr("manifest.json", json.dumps(manifest, indent=2) + "\n")
    for name in filter(None, files):
        relative = Path(name).relative_to("extension")
        if relative != Path("manifest.json"):
            archive.write(root / name, relative)
print(package)
