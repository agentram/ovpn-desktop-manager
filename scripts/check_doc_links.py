#!/usr/bin/env python3
"""Check local Markdown link targets in tracked documents."""
from pathlib import Path
import re
import subprocess
from urllib.parse import unquote, urlsplit

root = Path(__file__).resolve().parents[1]
tracked = {
    Path(name)
    for name in subprocess.check_output(["git", "-C", root, "ls-files", "-z"], text=True).split("\0")
    if name
}
links = re.compile(r"\]\(<?([^\s)>]+)>?(?:\s+[^)]+)?\)")
missing = []
for rel in sorted(tracked):
    if rel.suffix.lower() != ".md":
        continue
    for target in links.findall((root / rel).read_text()):
        url = urlsplit(target)
        if url.scheme or url.netloc or not url.path:
            continue
        path = root / rel.parent / unquote(url.path)
        if not path.exists():
            missing.append(f"{rel}: {target}")
if missing:
    raise SystemExit("Missing local Markdown link targets:\n" + "\n".join(missing))
print("Local Markdown links verified")
