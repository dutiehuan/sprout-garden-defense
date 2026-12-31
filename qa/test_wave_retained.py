import unittest
from unittest.mock import patch

if __package__:
    from . import wave_retained as audit
else:
    import wave_retained as audit


class RetainedTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.base = audit.current_archive()
        cls.folder = cls.base/'wave-retained'
        cls.sample = audit.first.read(cls.folder/'chromium.json')

    def test_all_pairs_and_controls(self):
        summary = audit.audit(self.base)
        self.assertEqual(summary.count('-reference-off.png)'), 16)
        self.assertEqual(summary.count('-246-mask-on.png)'), 2)
        total = sum(item['expected'] for engine in ('chromium', 'webkit')
                    for row in audit.first.read(self.base/'wave-first'/f'{engine}.json')['rows']
                    for item in row['data']['composite'])
        self.assertIn(f'{total} 个参考像素', summary)

    def test_changed_hash_wrong_step_and_swapped_files(self):
        files = self.sample['rows'][0]['files']
        bad = dict(files[0], sha256='f'*64)
        for items in (files[:3], [bad, *files[1:]], files[::-1], self.sample['rows'][1]['files']):
            with self.subTest(items=items), self.assertRaises(ValueError):
                audit.paths(self.folder, items, 'chromium-0')

    def test_bad_boolean_and_misreported_point(self):
        for key, value in (('ticks', False), ('point', [0, 0])):
            rows = self.sample['rows'].copy()
            rows[0] = dict(rows[0], **{key:value})
            read = audit.first.read

            def fake(path):
                return dict(self.sample, rows=rows) if path.parent == self.folder else read(path)

            with self.subTest(key=key), patch.object(audit.first, 'read', fake), self.assertRaisesRegex(
                    ValueError, key):
                audit.engine_rows(self.folder, 'chromium', self.sample['build'])

    def test_actual_unmasked_pixels_cannot_stand_in_for_control(self):
        row, = [r for r in self.sample['rows'] if r['ticks'] == 246]
        normal = audit.paths(self.folder, row['files'], 'chromium-246')
        mask = self.sample['mask']
        with patch.object(audit, 'paths', return_value=normal), self.assertRaisesRegex(
                ValueError, 'undetected'):
            audit.verify_mask(self.folder, 'chromium', mask, row['data'], mask['result'], normal)


if __name__ == '__main__':
    unittest.main()
