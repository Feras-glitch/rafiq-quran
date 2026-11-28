"""The checksum gate must reject other bytes before treating them as the package."""
import hashlib
import importlib.util
from pathlib import Path
import tempfile
import unittest
import zipfile

spec = importlib.util.spec_from_file_location('hafs_audit', Path(__file__).resolve().parents[1] / 'scripts/verify_official_hafs.py')
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class ArchiveGateTests(unittest.TestCase):
    def make_archive(self, name='font.ttf', contents=b'fixture'):
        path = Path(self.tmp.name) / 'fixture.zip'
        with zipfile.ZipFile(path, 'w') as z:
            z.writestr(name, contents)
        return path, hashlib.sha256(path.read_bytes()).hexdigest()

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)

    def test_rejects_other_package(self):
        path, _ = self.make_archive()
        with self.assertRaisesRegex(ValueError, 'SHA-256 mismatch'):
            module.inspect_archive(path, '0' * 64)

    def test_reports_inventory_without_installing(self):
        path, digest = self.make_archive()
        report = module.inspect_archive(path, digest)
        self.assertTrue(report['publisherChecksumMatched'])
        self.assertFalse(report['installed'])
        self.assertEqual(report['textFontLayoutComparison'], 'pending')
        self.assertEqual(report['inventory'][0]['sha256'], hashlib.sha256(b'fixture').hexdigest())
        self.assertEqual([p.name for p in Path(self.tmp.name).iterdir()], ['fixture.zip'])

    def test_rejects_traversal_even_if_checksum_matches(self):
        path, digest = self.make_archive('../font.ttf')
        with self.assertRaisesRegex(ValueError, 'Unsafe'):
            module.inspect_archive(path, digest)

    def test_rejects_corrupt_member_even_if_archive_hash_matches(self):
        path, _ = self.make_archive(contents=b'fixture_content')
        path.write_bytes(path.read_bytes().replace(b'fixture_content', b'changed_content'))
        digest = hashlib.sha256(path.read_bytes()).hexdigest()
        with self.assertRaisesRegex(ValueError, 'CRC'):
            module.inspect_archive(path, digest)


if __name__ == '__main__':
    unittest.main()
