"""Negative controls for saved drag traces. Never write into the capture directory."""
import hashlib
import json
import tempfile
import unittest
from pathlib import Path
from zipfile import ZipFile

if __package__:
    from . import arena_drag_audit as audit
    from .arena_audit import archive
else:
    import arena_drag_audit as audit
    from arena_audit import archive


class DragTests(unittest.TestCase):
    base = archive()

    def read(self, engine='chromium'):
        return audit.read(self.base / 'arena-next' / (engine + '.json'))

    def validate(self, data, engine='chromium'):
        return audit.validate(data, engine, audit.read(self.base / 'pair.json')['current'])

    def test_saved_event_streams(self):
        for engine, expected in [('chromium', (8, 8, 4, 0)), ('webkit', (6, 4, 0, 4))]:
            row = self.validate(self.read(engine), engine)
            self.assertEqual(tuple(row[k] for k in ('presses', 'moves', 'captures', 'clicks')), expected)
            self.assertGreater(row['distance'], 80)
            self.assertEqual(row['frames'], 16)

    def test_id_pairing_not_release_order(self):
        data = self.read()
        data['events'][6:8] = reversed(data['events'][6:8])
        self.assertEqual(self.validate(data)['presses'], 8)
        data['events'][6]['id'] = data['events'][7]['id']
        with self.assertRaises(ValueError):
            self.validate(data)

    def test_id_kind_trust_and_coordinates(self):
        for index, field, value in [(1, 'id', 6), (2, 'id', 500), (2, 'under', [3, 0]),
                                   (3, 'target', [1, 0]), (4, 'x', 50), (5, 'y', float('nan')),
                                   (6, 'type', 'pointercancel'), (10, 'kind', 'mouse'),
                                   (16, 'y', 410), (16, 'target', [False, True]), (21, 'trusted', 1)]:
            with self.subTest(index=index, field=field), self.assertRaises(ValueError):
                data = self.read()
                data['events'][index][field] = value
                self.validate(data)

    def test_fresh_presses_must_be_concurrent_on_edge(self):
        data = self.read()
        events = data['events']
        events[16:] = [e for pair in zip(events[16:20], events[20:]) for e in pair]
        with self.assertRaisesRegex(ValueError, 'input sequence'):
            self.validate(data)

    def test_webkit_requires_matching_compatibility_click(self):
        for action in ('missing', 'extra', 'wrong seat'):
            with self.subTest(action=action), self.assertRaises(ValueError):
                data = self.read('webkit')
                events = data['events']
                if action == 'missing':
                    events.pop()
                elif action == 'extra':
                    events.append(events[-1])
                else:
                    events[-1]['under'] = [0, 1]
                self.validate(data, 'webkit')

    def test_ghost_answer_and_damage(self):
        for frame, seat, key, value in [(3, 1, 'locked', 3), (4, 3, 'wrong', False),
                                        (5, 0, 'score', 602), (6, 2, 'swaps', 1),
                                        (8, 0, 'swaps', 2), (9, 1, 'wrong', 1),
                                        (12, 1, 'hp', 162), (14, 3, 'score', 500),
                                        (15, 2, 'streak', 3), (15, 3, 'score', 602)]:
            with self.subTest(frame=frame, seat=seat, key=key), self.assertRaisesRegex(ValueError, key):
                data = self.read()
                data['frames'][frame]['seats'][seat][key] = value
                self.validate(data)

    def test_boss_and_screen_state(self):
        for frame, key, value in [(1, 'x', 239), (2, 'targets', 3), (3, 'warning', ''),
                                  (5, 'rows', True), (6, 'boss', 3416), (8, 'covered', False),
                                  (11, 'fullscreen', False), (14, 'bossInside', False)]:
            with self.subTest(frame=frame, key=key), self.assertRaises(ValueError):
                data = self.read()
                data['frames'][frame][key] = value
                self.validate(data)

    def test_misplaced_unpressed_button(self):
        for axis in ('x', 'y'):
            with self.subTest(axis=axis), self.assertRaises(ValueError):
                data = self.read()
                data['frames'][11]['seats'][3]['points'][0][axis] = 10
                self.validate(data)

    def test_build_and_engine_metadata(self):
        for key, value in [('complete', 1), ('name', 'ipa.html'), ('sha', 'stale'),
                           ('engine', 'webkit'), ('errors', ['error']), ('failure', '')]:
            with self.subTest(key=key), self.assertRaises(ValueError):
                self.validate(dict(self.read(), **{key: value}))


class PackageTests(unittest.TestCase):
    def test_stale_marker_extract_or_package(self):
        page = b'<html></html>'
        sha = hashlib.sha256(page).hexdigest()
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            dist, base = root / 'dist/mobile', root / 'logs'
            dist.mkdir(parents=True)
            base.mkdir()
            (root / '萌芽保卫战.html').write_bytes(page)
            (base / 'pair.json').write_text(json.dumps(dict(current=sha, bytes=len(page))))
            (base / 'tasks.log').write_text('arena 0\ninput 0\nmobile 0\n')
            for group in ('arena', 'input', 'mobile'):
                (base / (group + '.done')).write_text(sha.upper())
            for ext, entry in audit.PACKAGES.values():
                (base / (ext + '.html')).write_bytes(page)
                with ZipFile(dist / ('fixture.' + ext), 'w') as archive:
                    archive.writestr(entry, page)
            self.assertEqual(audit.verify_pages(base, root), sha)
            for name in ('arena.done', 'input.done', 'mobile.done', 'apk.html', 'ipa.html'):
                path = base / name
                original = path.read_bytes()
                path.write_bytes(b'old')
                with self.subTest(name=name), self.assertRaisesRegex(ValueError, 'stale'):
                    audit.verify_pages(base, root)
                path.write_bytes(original)
            with ZipFile(dist / 'fixture.ipa', 'w') as archive:
                archive.writestr('Payload/App.app/public/index.html', b'old')
            with self.assertRaisesRegex(ValueError, 'embedded page mismatch'):
                audit.verify_pages(base, root)


if __name__ == '__main__':
    unittest.main()
