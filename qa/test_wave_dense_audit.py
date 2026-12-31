"""Tampering controls for the high-density wave archive and its images."""
import copy
import tempfile
import unittest
from pathlib import Path

from PIL import Image

if __package__:
    from . import wave_dense_audit as audit
    from .arena_audit import archive
else:
    import wave_dense_audit as audit
    from arena_audit import archive


class DenseTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.base = archive()
        cls.folder = cls.base / 'wave-dense'
        cls.info = audit.provenance(cls.base)
        cls.data = audit.read(cls.folder / 'chromium.json')
        cls.source = audit.read(cls.base / 'release-chromium/battle.json')

    def verify(self, row, i=3):
        return audit.validate(row, audit.CASES[i], self.source['states'])

    def test_both_engines_and_all_frames(self):
        for engine in ('chromium', 'webkit'):
            source = audit.read(self.base / ('release-' + engine) / 'battle.json')
            data = audit.read(self.folder / (engine + '.json'))
            audit.header(engine, data, source, self.info)
            stats = [audit.validate(row, case, source['states']) for row, case in zip(data['rows'], audit.CASES)]
            self.assertEqual([f for f, _, _ in stats], [7171, 7200, 7230, 9131, 9151, 9190])
            self.assertGreater(min(m for _, m, _ in stats), 9)

    def test_version_script_and_timing_provenance(self):
        for key, value in [('complete', 1), ('errors', ['error']), ('page', 'old'), ('script', 'old'),
                           ('version', '27.2'), ('build', 'old'), ('rows', self.data['rows'][:-1])]:
            with self.subTest(key=key), self.assertRaisesRegex(ValueError, 'capture'):
                audit.header('chromium', dict(self.data, **{key: value}), self.source, self.info)
        for key, value in [('scenario', 'fixed'), ('builds', self.source['builds'][::-1]), ('starts', [7172, 9131])]:
            with self.subTest(key=key), self.assertRaisesRegex(ValueError, 'timing'):
                audit.header('chromium', self.data, dict(self.source, **{key: value}), self.info)

    def test_wrong_target_or_stale_state(self):
        for field, key, val in [('point', 0, 0), ('before', 'remaining', -22), ('data', 'wave', 3),
                                ('data', 'repaints', True), ('data', 'previous', 'tall'),
                                ('data', 'index', 81), ('data', 'safe', [0, 0, 467, 675]),
                                ('data', 'pick', 0), ('data', 'warning', 1)]:
            row = copy.deepcopy(self.data['rows'][3])
            row[field][key] = val
            with self.subTest(field=field, key=key), self.assertRaises(ValueError):
                self.verify(row)
        for key in (1, 4, 6, 7, 9):
            row = copy.deepcopy(self.data['rows'][3])
            row['before']['state'][key] = 1
            with self.subTest(key=key), self.assertRaisesRegex(ValueError, 'state'):
                self.verify(row)

    def test_touch_and_captions(self):
        for edit in ('wrong plant', 'duplicate', 'no removal', 'mouse', 'stale count', 'covered', 'false zero'):
            row = copy.deepcopy(self.data['rows'][3])
            a = row['data']
            plants = row['before']['plants']
            if edit == 'wrong plant':
                a['cells'] = plants[1:]
            if edit == 'duplicate':
                plants[1] = plants[0]
                a['cells'] = [p for p in plants if p != [1, 1]]
            if edit == 'no removal':
                a['cells'] = plants
            if edit == 'mouse':
                a['tap']['type'] = 'mouse'
            if edit == 'stale count':
                a['labels'][1]['value'] = '击退 72 / 97'
            if edit == 'covered':
                a['labels'][1]['covered'] = 1
            if edit == 'false zero':
                a['composite'][2]['missing'] = False
            with self.subTest(edit=edit), self.assertRaises(ValueError):
                self.verify(row)

    def test_archive_image_order_and_digest(self):
        row = copy.deepcopy(self.data['rows'][4])
        audit.screenshots(self.folder, 'chromium', row)
        files = row['files']
        files[0], files[2] = files[2], files[0]
        with self.assertRaisesRegex(ValueError, 'PNG mismatch'):
            audit.screenshots(self.folder, 'chromium', row)
        files[0], files[2] = files[2], files[0]
        files[0]['sha256'] = 'stale'
        with self.assertRaisesRegex(ValueError, 'PNG mismatch'):
            audit.screenshots(self.folder, 'chromium', row)

    def test_independent_pixels_defeat_plausible_counts(self):
        row = copy.deepcopy(self.data['rows'][4])
        a = row['data']
        a['labels'][1]['painted'] -= 1
        a['composite'][1]['visible'] -= 1
        a['composite'][1]['expected'] -= 1
        self.verify(row, 4)  # Numerically consistent until we read the PNGs.
        with self.assertRaisesRegex(ValueError, 'PNG contrast'):
            audit.screenshots(self.folder, 'chromium', row)

    def test_extra_ink_or_stale_bounds(self):
        with tempfile.TemporaryDirectory() as tmp:
            paths = [Path(tmp) / f'{i}.png' for i in range(4)]
            labels = [dict(bounds=[x+.5, 3.5, x+2.5, 5.5]) for x in (3, 12, 21)]
            off = Image.new('RGB', (30, 10))
            on = off.copy()
            for x in (3, 12, 21):
                on.putpixel((x, 3), (30, 0, 0))
                on.putpixel((x+2, 5), (0, 0, 40))
            for image, path in zip([on, off, on, off], paths):
                image.save(path)

            def compare(width=30):
                return audit.wave_pixels.compare(paths, labels, 1, viewport=(width, 10))

            self.assertEqual([v['expected'] for v in compare()], [2]*3)
            with self.assertRaisesRegex(ValueError, 'dimensions'):
                compare(31)
            labels[0]['bounds'][0] -= 1
            with self.assertRaisesRegex(ValueError, 'recorded box'):
                compare()
            labels[0]['bounds'][0] += 1
            on.putpixel((29, 9), (0, 25, 0))
            on.save(paths[0])
            with self.assertRaisesRegex(ValueError, 'outside'):
                compare()


if __name__ == '__main__':
    unittest.main()
