#!/usr/bin/env python3
"""Check the four packages of one commit and write the files and notes of a release."""
import argparse
import hashlib
import json
from pathlib import Path
import re
import shutil
import subprocess
import tarfile
import zipfile

ROOT = Path(__file__).resolve().parents[1]
REPOSITORY = 'https://github.com/agentram/xraykeeper-desk'

# The names have no version, so links to releases/latest/download/ stay valid.
PACKAGES = {
    ('darwin', 'arm64'): ('xraykeeper-desk-macos-arm64.tar.gz', 'macOS 13+, Apple silicon'),
    ('darwin', 'amd64'): ('xraykeeper-desk-macos-amd64.tar.gz', 'macOS 13+, Intel'),
    ('windows', 'amd64'): ('xraykeeper-desk-windows-amd64.zip', 'Windows x64'),
    ('linux', 'amd64'): ('xraykeeper-desk-linux-amd64.tar.gz', 'Linux x64 (GTK 4, WebKitGTK 6)'),
}

NOTES = '''\
{changes}

## Packages

| System | File |
| --- | --- |
{table}

**The packages are not signed with a publisher certificate, and the macOS app is not notarized by Apple.** Your system warns you when you open them. Check the checksum first, and open a package only if you trust this repository. You can also [build Desk from source]({docs}#build-from-source).

Desk is used with real servers on macOS with Apple silicon. The other packages were only opened, not used with a real server; see [what is tested]({docs}#what-is-tested).

### Check the checksum

Download `SHA256SUMS.txt` to the same folder as the package.

- macOS: `shasum -a 256 --check --ignore-missing SHA256SUMS.txt`
- Linux: `sha256sum --check --ignore-missing SHA256SUMS.txt`
- Windows (PowerShell): `Get-FileHash .\\xraykeeper-desk-windows-amd64.zip`, then compare the value with the line in `SHA256SUMS.txt`

### Open the app

- **macOS:** extract the archive and open `XrayKeeper Desk.app`. macOS blocks it: close the message, open **System Settings → Privacy & Security** and select **Open Anyway**.
- **Windows:** extract all files and open `xraykeeper-desk/xraykeeper-desk.exe`. If Windows shows **Windows protected your PC**, select **More info → Run anyway**.
- **Linux:** extract the archive, install `libgtk-4-1` and `libwebkitgtk-6.0-4` (Ubuntu 24.04) and run `./xraykeeper-desk/xraykeeper-desk`.

More: [installation]({docs}).

Built from {app} with XrayKeeper Core {core_version} ({core}).
'''


def sha256(path):
    with path.open('rb') as source:
        return hashlib.file_digest(source, 'sha256').hexdigest()


def packed_record(archive):
    if archive.suffix == '.zip':
        with zipfile.ZipFile(archive) as zipped:
            return json.loads(zipped.read('BUILD.json'))
    with tarfile.open(archive) as tar:
        return json.load(tar.extractfile('BUILD.json'))


def collect(packages, version, app, core):
    """Return {target: (archive, record)} or stop when a package is missing or differs."""
    found = {}
    for sums in sorted(packages.rglob('SHA256SUMS.txt')):
        digest, name = sums.read_text().split()
        archive = sums.parent / name
        if archive.parent != sums.parent or sha256(archive) != digest:
            raise ValueError(f'Checksum does not match: {name}')
        record = packed_record(archive)
        for key, expected in [('version', version), ('appCommit', app), ('coreCommit', core),
                              ('workerVersionVerified', True), ('workerHandshakeVerified', True)]:
            if record.get(key) != expected:
                raise ValueError(f'{name}: {key} is {record.get(key)!r}, not {expected!r}')
        target = record['os'], record['arch']
        if target not in PACKAGES or target in found:
            raise ValueError(f'Unexpected package: {name}')
        found[target] = archive, record
    missing = [PACKAGES[target][0] for target in PACKAGES if target not in found]
    if missing:
        raise ValueError('Missing packages: ' + ', '.join(missing))
    return found


def changes(changelog, version):
    section = re.search(rf'^## {re.escape(version)}$\n(.*?)(?=^## |\Z)', changelog, re.M | re.S)
    if not section or not section[1].strip():
        raise ValueError(f'CHANGELOG has no entry for {version}')
    return section[1].strip()


def write(found, out, version, changelog):
    out.mkdir(parents=True)
    names = {target: name for target, (name, _) in PACKAGES.items()}
    for target, (archive, _) in found.items():
        shutil.copyfile(archive, out / names[target])
    (out / 'SHA256SUMS.txt').write_text(''.join(f'{sha256(out / name)}  {name}\n' for name in names.values()))
    record = found['darwin', 'arm64'][1]
    return NOTES.format(
        changes=changes(changelog, version),
        table='\n'.join(f'| {system} | `{name}` |' for name, system in PACKAGES.values()),
        docs=f'{REPOSITORY}/blob/{version}/docs/install.md',
        app=record['appCommit'], core=record['coreCommit'], core_version=record['workerVersion'])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--packages', required=True, type=Path, help='directory with the output of package_desktop.py for each system')
    parser.add_argument('--out', required=True, type=Path, help='new directory for the release files')
    parser.add_argument('--notes', required=True, type=Path)
    args = parser.parse_args()
    version = (ROOT / 'VERSION').read_text().strip()
    app = subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=ROOT, text=True).strip()
    found = collect(args.packages, version, app, (ROOT / 'XRAYKEEPER_CORE_COMMIT').read_text().strip())
    args.notes.write_text(write(found, args.out, version, (ROOT / 'CHANGELOG.md').read_text()))
    print((args.out / 'SHA256SUMS.txt').read_text(), end='')


if __name__ == '__main__':
    main()
