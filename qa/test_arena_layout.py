"""Negative controls for the short-screen capture and independent layout model."""
import unittest

if __package__:
    from . import arena_layout as layout
else:
    import arena_layout as layout


class ShortScreenTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        base = layout.current_archive()
        cls.sha = layout.verify_pages(base, layout.ROOT)
        cls.folder = base/'arena-layout'

    def read(self, engine='chromium'):
        return layout.read(self.folder/f'{engine}.json')

    def test_css_thresholds_and_clamp(self):
        self.assertEqual([layout.split(*p)[0] for p in layout.PLAN[:8]], [1,2,2,1,1,2,1,2])
        self.assertEqual([layout.split(*p)[1] for p in layout.PLAN[7:11]], [124,130,96,124])
        with self.assertRaisesRegex(ValueError, 'unsupported'):
            layout.split(390, 844, 0, 0)

    def test_measured_boundaries_both_engines(self):
        for engine in layout.ENGINES:
            data = self.read(engine)
            layout.images(self.folder, data, engine)
            rows, charge = layout.validate(data, engine, self.sha)
            self.assertEqual(sum(a['spill'] > 0 for a, _ in rows), 4)
            self.assertAlmostEqual(rows[9][0]['over'], 293.68, places=2)
            self.assertAlmostEqual(rows[9][1]['center'], 167.10, places=2)
            self.assertEqual(rows[9][1]['above'], [4,4,2])
            self.assertEqual(rows[10][1]['above'], [4,2,2])
            self.assertEqual(charge['center'], 182.5)
            self.assertEqual(charge['height'], 22)
            self.assertTrue(all(f['spill'] == 0 for _, f in rows))

    def test_missing_frame_changed_capture_or_mismatched_package(self):
        data = self.read()
        for key, value in [('file','ipa.html'), ('errors',['network']), ('sha','stale'), ('script','old'),
                           ('helper','stale'), ('frames',data['frames'][:-1]), ('frames',data['frames'][::-1])]:
            with self.subTest(key=key), self.assertRaises(ValueError):
                layout.validate(dict(data, **{key:value}), 'chromium', self.sha)
        data['shots']['chromium-1.png'] = data['shots']['chromium-10.png']
        with self.assertRaisesRegex(ValueError, 'digest'):
            layout.images(self.folder, data, 'chromium')

    def test_reject_missing_or_displaced_hit_points(self):
        for field, value in [(0, 4), (1, float('nan')), (2, 2), (3, 2), (2, True), (3, False)]:
            data = self.read()
            hits = data['frames'][8]['sync']['seats'][1]['buttons'][0]['hits']
            hits[4][field] = value
            with self.subTest(field=field, value=value), self.assertRaisesRegex(ValueError, 'sample point|wrong hit'):
                layout.validate(data, 'chromium', self.sha)
        hits.pop()
        with self.assertRaisesRegex(ValueError, 'hit count'):
            layout.validate(data, 'chromium', self.sha)

    def test_reject_overlaps_and_stale_hud_after_two_callbacks(self):
        for kind in ('question', 'button', 'warning', 'inset', 'hud', 'avatar', 'seat', 'sync'):
            data = self.read()
            frame = data['frames'][9]
            f = frame['settled']
            seat = f['seats'][0]
            if kind == 'question':
                seat['question'][3] = seat['buttons'][0]['rect'][1] + 1
            elif kind == 'button':
                seat['buttons'][0]['rect'][3] -= 1
            elif kind == 'warning':
                f['banner'] = f['avatar']
            elif kind == 'inset':
                f['safe'][1] = 0
            elif kind == 'hud':
                f['hudHeight'] = frame['sync']['hudHeight']
            elif kind == 'avatar':
                f['avatar'] = frame['sync']['avatar']
            elif kind == 'seat':
                f['seats'][1]['zone'][0] = seat['zone'][2] - 1
            else:
                frame['sync'] = f
            with self.subTest(kind=kind), self.assertRaises(ValueError):
                layout.validate(data, 'chromium', self.sha)

    def test_reject_stale_warning_and_incorrect_impact(self):
        for kind in ('warning', 'target', 'hp', 'pose'):
            data = self.read('webkit')
            if kind == 'warning':
                data['impact']['warning'] = data['charge']['warning']
            elif kind == 'target':
                data['charge']['seats'][0]['targeted'] = False
            elif kind == 'hp':
                data['impact']['seats'][2]['hp'] -= 24
            else:
                data['charge'] = data['frames'][-1]['settled']
            with self.subTest(kind=kind), self.assertRaises(ValueError):
                layout.validate(data, 'webkit', self.sha)


if __name__ == '__main__':
    unittest.main()
