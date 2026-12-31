import json
import unittest

from PIL import Image

if __package__:
    from .art_review_mapping import card_groups, check_bindings, check_comparison, difference, projection, reading
else:
    from art_review_mapping import card_groups, check_bindings, check_comparison, difference, projection, reading


class CardTests(unittest.TestCase):
    def setUp(self):
        self.entries = [dict(key=f'art-{i}', priority=i < 7) for i in range(24)]
        self.decisions = {row['key']:dict(decision=('复核' if i in (1, 2, 14) else '保留'))
                          for i, row in enumerate(self.entries)}
        self.review = dict(build='new', decisionBuild='old', humanReview=False, details=self.entries)
        self.page = (f"const entries={json.dumps(self.entries)},key='sprout.release.art.new';"
                     f"const decisions={json.dumps(self.decisions)};"
                     "JSON.stringify({build:'new',decisionBuild:'old',rows})")

    def verify(self, page):
        check_bindings(page, self.review, self.decisions, 'new', 'old')

    def test_distinct_priority_and_focus(self):
        self.verify(self.page)
        groups = card_groups(self.entries, self.decisions)
        self.assertEqual(len(groups['priority']), 7)
        self.assertEqual(groups['focus'], ['art-1', 'art-2', 'art-14'])
        self.assertEqual(groups['omitted'], ['art-14'])

    def test_duplicate(self):
        self.entries[-1] = self.entries[0]
        with self.assertRaisesRegex(ValueError, 'unique cards'):
            card_groups(self.entries, self.decisions)

    def test_non_boolean_priority(self):
        self.entries[1]['priority'] = 'false'
        with self.assertRaisesRegex(ValueError, 'priority flags'):
            card_groups(self.entries, self.decisions)

    def test_stale_storage_key(self):
        with self.assertRaisesRegex(ValueError, 'storage key'):
            self.verify(self.page.replace('art.new', 'art.old'))

    def test_stale_export(self):
        with self.assertRaisesRegex(ValueError, 'export versions'):
            self.verify(self.page.replace("decisionBuild:'old'", "decisionBuild:'new'"))

    def test_swapped_cards(self):
        self.entries[0], self.entries[1] = self.entries[1], self.entries[0]
        with self.assertRaisesRegex(ValueError, 'page entries'):
            self.verify(self.page)

    def test_wrong_technical_decision(self):
        self.decisions['art-1']['decision'] = '保留'
        with self.assertRaisesRegex(ValueError, 'page decisions'):
            self.verify(self.page)


class ProjectionTests(unittest.TestCase):
    def test_pose_path_and_engine(self):
        archive = {p:f'underlay/webkit/plant-a-day-{p}.png' for p in ('on', 'off')}
        compare = {p:'../../zinnia/' + path for p, path in archive.items()}
        check_comparison(compare, archive, 'plant-a', 'webkit', 'day')
        with self.assertRaisesRegex(ValueError, 'archive pose path'):
            check_comparison(compare, archive, 'plant-a', 'chromium', 'day')
        compare['on'], compare['off'] = compare['off'], compare['on']
        with self.assertRaisesRegex(ValueError, 'pose reference'):
            check_comparison(compare, archive, 'plant-a', 'webkit', 'day')

    def test_offset_crop_and_rounding(self):
        crop = Image.new('RGB', (5, 6))
        crop.putpixel((1, 2), (1, 2, 3))
        frame = projection(crop, [2, 2, 7, 8], [2, 3, 4, 5])
        self.assertEqual(frame.size, (3, 4))
        self.assertEqual(frame.getpixel((0, 0)), (1, 2, 3))

    def test_reject_outside_or_shifted(self):
        crop = Image.new('RGB', (4, 4))
        with self.assertRaisesRegex(ValueError, 'outside crop'):
            projection(crop, [3, 2, 7, 6], [1, 2, 4, 4])
        with self.assertRaisesRegex(ValueError, 'crop size'):
            projection(crop, [2, 2, 7, 6], [2, 2, 4, 4])
        with self.assertRaisesRegex(ValueError, 'projection size'):
            difference(crop, Image.new('RGB', (5, 4)))

    def test_strict_channel_thresholds(self):
        before = Image.new('RGB', (5, 1))
        after = before.copy()
        after.putdata([(0, 0, 0), (0, 24, 0), (25, 22, 0), (0, 0, 60), (0, 61, 25)])
        self.assertEqual(difference(before, after), dict(changed=4, over24=3, over60=1, maximum=61))

    def test_projected_size_and_gray(self):
        image = Image.new('RGB', (2, 1))
        image.putpixel((1, 0), (255, 255, 255))
        self.assertEqual(reading(image, [8, 1, 9.33, 1.68]), '1.3×0.7 · 127.5')


if __name__ == '__main__':
    unittest.main()
