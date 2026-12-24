"""The notices hold the license of every compiled package and refuse the GPL."""
from pathlib import Path
import tempfile
import unittest

from third_party_notices import texts


class NoticesTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        self.add('LICENSE', 'Main license')

    def add(self, name, text):
        path = self.root / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text)

    def test_licenses_in_the_folders_of_compiled_packages_are_included(self):
        self.add('inner/LICENSE', 'Inner license')
        self.add('inner/deep/code.go', '')
        self.add('unused/LICENSE', 'Unused license')
        text = texts('example 1.0.0', self.root, {self.root, self.root / 'inner/deep'})
        self.assertEqual(text, 'Main license\n\ninner:\n\nInner license')

    def test_the_gpl_stops_the_build_in_any_folder(self):
        for title in ['GNU General Public License', 'GNU AFFERO GENERAL PUBLIC LICENSE']:
            self.add('inner/COPYING', title)
            with self.subTest(title=title), self.assertRaisesRegex(SystemExit, 'inner/COPYING is under the GPL'):
                texts('example 1.0.0', self.root, {self.root / 'inner'})

    def test_licenses_that_only_name_the_gpl_are_accepted(self):
        for text in ['Mozilla Public License ... GNU General Public License',
                     'GNU Lesser ... GNU General Public License ... links statically or dynamically']:
            self.add('LICENSE', text)
            with self.subTest(text=text):
                self.assertEqual(texts('example 1.0.0', self.root), text)

    def test_a_component_without_a_license_stops_the_build(self):
        (self.root / 'LICENSE').unlink()
        with self.assertRaisesRegex(SystemExit, 'No license text in example'):
            texts('example 1.0.0', self.root)


if __name__ == '__main__':
    unittest.main()
