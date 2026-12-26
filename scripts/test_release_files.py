"""A release has all four packages of one commit, with matching checksums and notes."""
import hashlib
import io
import json
from pathlib import Path
import tarfile
import tempfile
import unittest
import zipfile

from release_files import PACKAGES, collect, write

APP, CORE = 'a' * 40, 'c' * 40
CHANGELOG = '# Changelog\n\n## 7.8.9\n\n- New thing.\n\n## 7.8.8\n\n- Old thing.\n'


class ReleaseFilesTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        self.packages = self.root / 'packages'
        for target in PACKAGES:
            self.add(*target)

    def add(self, system, arch, **changed):
        record = {'version': '7.8.9', 'workerVersion': '1.13.0', 'os': system, 'arch': arch, 'appCommit': APP,
                  'coreCommit': CORE, 'workerVersionVerified': True, 'workerHandshakeVerified': True, **changed}
        contents = json.dumps(record).encode()
        directory = self.packages / f'{system}-{arch}'
        directory.mkdir(parents=True, exist_ok=True)
        archive = directory / f'xraykeeper-desk-7.8.9-{system}-{arch}{".zip" if system == "windows" else ".tar.gz"}'
        if system == 'windows':
            with zipfile.ZipFile(archive, 'w') as zipped:
                zipped.writestr('BUILD.json', contents)
        else:
            with tarfile.open(archive, 'w:gz') as tar:
                item = tarfile.TarInfo('BUILD.json')
                item.size = len(contents)
                tar.addfile(item, io.BytesIO(contents))
        digest = hashlib.sha256(archive.read_bytes()).hexdigest()
        (directory / 'SHA256SUMS.txt').write_text(f'{digest}  {archive.name}\n')
        return archive

    def collect(self):
        return collect(self.packages, '7.8.9', APP, CORE)

    def test_release_has_every_package_with_its_checksum_and_the_warnings(self):
        out = self.root / 'release'
        notes = write(self.collect(), out, '7.8.9', CHANGELOG)
        names = [name for name, _ in PACKAGES.values()]
        self.assertEqual(sorted(path.name for path in out.iterdir()), sorted([*names, 'SHA256SUMS.txt']))
        lines = dict(reversed(line.split()) for line in (out / 'SHA256SUMS.txt').read_text().splitlines())
        self.assertEqual(lines, {name: hashlib.sha256((out / name).read_bytes()).hexdigest() for name in names})
        for text in [*names, 'New thing.', 'not signed', 'not notarized', 'Open Anyway', APP, CORE,
                     '/blob/7.8.9/docs/install.md#build-from-source']:
            self.assertIn(text, notes)
        self.assertNotIn('Old thing.', notes)

    def test_changelog_entry_is_required(self):
        with self.assertRaisesRegex(ValueError, 'CHANGELOG'):
            write(self.collect(), self.root / 'release', '7.8.9', '# Changelog\n\n## 7.8.8\n\n- Old thing.\n')

    def test_a_missing_package_stops_the_release(self):
        (self.packages / 'windows-amd64/SHA256SUMS.txt').unlink()
        with self.assertRaisesRegex(ValueError, 'Missing packages: xraykeeper-desk-windows-amd64.zip'):
            self.collect()

    def test_a_changed_archive_stops_the_release(self):
        with self.add('linux', 'amd64').open('ab') as archive:
            archive.write(b'x')
        with self.assertRaisesRegex(ValueError, 'Checksum'):
            self.collect()

    def test_a_package_of_another_build_stops_the_release(self):
        for changed in [{'version': '7.8.8'}, {'appCommit': 'b' * 40}, {'coreCommit': 'b' * 40},
                        {'workerVersionVerified': False}, {'workerHandshakeVerified': False}]:
            with self.subTest(changed=changed):
                self.add('darwin', 'amd64', **changed)
                with self.assertRaisesRegex(ValueError, next(iter(changed))):
                    self.collect()


if __name__ == '__main__':
    unittest.main()
