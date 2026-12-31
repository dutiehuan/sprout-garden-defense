"""Regression controls for archive selection across consecutive builds."""
import hashlib
import json
import tempfile
import unittest
from pathlib import Path

if __package__:
    from .current_archive import archive_for_hash, current_archive
else:
    from current_archive import archive_for_hash, current_archive


class CurrentArchiveTests(unittest.TestCase):
    def test_ambiguous_hash_fields_and_noninteger_size(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / '萌芽保卫战.html').write_bytes(b'x')
            archive = root / '.build/sprout-1'
            archive.mkdir(parents=True)
            sha = hashlib.sha256(b'x').hexdigest()
            for content in ('{"current":"stale","current":"%s","bytes":1}' % sha,
                            '{"current":"%s","bytes":true}' % sha,
                            '{"current":"%s","bytes":1.0}' % sha):
                (archive / 'pair.json').write_text(content, encoding='utf-8')
                with self.subTest(content=content), self.assertRaises(ValueError):
                    current_archive(root)

    def test_match_archive_by_page_not_directory_order(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            page = b'<html></html>'
            (root / '萌芽保卫战.html').write_bytes(page)
            sha = hashlib.sha256(page).hexdigest()
            old, current, duplicate = [root / '.build' / ('sprout-' + n) for n in ['9000', '5000', '1000']]
            previous = hashlib.sha256(b'old').hexdigest()
            for folder, digest in [(old, previous), (current, sha)]:
                folder.mkdir(parents=True)
                (folder / 'pair.json').write_text(json.dumps(dict(current=digest, bytes=len(page))))
            self.assertEqual(current_archive(root, ''), current)
            self.assertEqual(archive_for_hash(previous, root), old)
            with self.assertRaisesRegex(ValueError, 'complete'):
                archive_for_hash(previous[:8], root)
            with self.assertRaisesRegex(ValueError, 'current archive'):
                archive_for_hash(sha, root, size=1)
            with self.assertRaisesRegex(ValueError, 'current archive'):
                current_archive(root, old)
            duplicate.mkdir()
            (duplicate / 'pair.json').write_bytes((current / 'pair.json').read_bytes())
            with self.assertRaisesRegex(ValueError, 'current archive'):
                current_archive(root, '')
            self.assertEqual(current_archive(root, current), current)
