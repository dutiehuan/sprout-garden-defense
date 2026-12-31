import unittest

from PIL import Image

if __package__:
    from . import art_delta as delta
else:
    import art_delta as delta


class ArtDeltaTests(unittest.TestCase):
    def setUp(self):
        self.current = Image.new('RGB', (12, 14))
        self.prior = self.current.copy()
        for x, y, channel in [(0, 0, 255), (1, 2, 60), (3, 3, 24), (5, 4, 25), (6, 6, 61)]:
            self.prior.putpixel((x, y), (0, 0, channel))
        self.sample = dict(area=[1, 2, 9, 10], previous=dict(changed=4, over24=3, over60=1, maximum=61))

    def check(self, sample, box=(2, 2, 4, 4)):
        return delta.regions(self.current, self.prior, sample, box)

    def test_absolute_bounds_and_projection_exclude_margins(self):
        result = self.check(self.sample)
        self.assertEqual(result['bounds'], [1, 2, 7, 7])
        self.assertEqual(result['projection'], [3, 3, 6, 6])
        self.assertEqual(result['inside'], dict(changed=2, over24=1, over60=0, maximum=25))

    def test_identical_crop_has_no_bounds(self):
        result = self.check(dict(area=[8, 8, 12, 12], previous=dict(changed=0, over24=0, over60=0, maximum=0)),
                            box=(6, 6, 8, 8))
        self.assertIsNone(result['bounds'])

    def test_invalid_projection_or_crop(self):
        for area in ([-1, 2, 9, 10], [2, 2, 4, 4], [1, 2, 99, 9], [1.0, 2, 9, 10]):
            with self.subTest(area=area), self.assertRaises(ValueError):
                self.check(dict(self.sample, area=area))

    def test_counts_cannot_be_forged_or_coerced(self):
        for key, value in [('over24', 4), ('over60', True), ('changed', 4.0), ('maximum', 60)]:
            with self.subTest(key=key), self.assertRaisesRegex(ValueError, 'delta'):
                self.check(dict(self.sample, previous={**self.sample['previous'], key: value}))

    def test_swapped_or_stale_previous_frame(self):
        item = dict(hash='a', previousHash='b', changed=5, over24=4, over60=2, maximum=255)
        delta.verify_frame(item, 'a', 'b', self.current, self.prior)
        for current, prior in [('b', 'a'), ('a', 'a'), ('a', 'stale')]:
            with self.assertRaisesRegex(ValueError, 'hash'):
                delta.verify_frame(item, current, prior, self.current, self.prior)
        with self.assertRaisesRegex(ValueError, 'delta'):
            delta.verify_frame(dict(item, over60=1), 'a', 'b', self.current, self.prior)
