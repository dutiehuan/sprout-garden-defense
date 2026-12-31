"""Small isolated PNG controls for the archived composite checker."""
import tempfile
import unittest
from pathlib import Path

from PIL import Image

if __package__:
    from .wave_pixels import compare
else:
    from wave_pixels import compare


class WavePixelTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.paths = [Path(tmp.name) / f'{i}.png' for i in range(4)]
        self.labels = [dict(bounds=[x, 3, x+3, 6]) for x in (2, 10, 18)]
        self.images = [Image.new('RGB', (26, 10)) for _ in self.paths]
        for x in (2, 10, 18):
            self.pixel(x, 3, 50, 0, 50, 0)

    def pixel(self, x, y, *values):
        for image, value in zip(self.images, values):
            image.putpixel((x, y), (value,)*3 if isinstance(value, int) else value)

    def run_compare(self, dpr=1):
        for image, path in zip(self.images, self.paths):
            image.save(path)
        return compare(self.paths, self.labels, dpr)

    def test_half_and_full_mask(self):
        self.pixel(3, 3, 30, 30, 50, 0)
        self.pixel(10, 3, 80, 80, 50, 0)
        self.assertEqual(self.run_compare(), [
            dict(visible=1, expected=2, missing=1),
            dict(visible=0, expected=1, missing=1),
            dict(visible=1, expected=1, missing=0)])

    def test_reversal_and_channel_swap(self):
        self.pixel(2, 3, 0, 255, 255, 0)
        self.pixel(10, 3, (0, 0, 40), 0, (0, 40, 0), 0)
        self.pixel(18, 3, 0, 255, 0, 255)
        rows = self.run_compare()
        self.assertEqual([r['visible'] for r in rows], [1, 1, 1])
        self.assertEqual([r['missing'] for r in rows], [1, 1, 0])

    def test_strict_thresholds(self):
        self.pixel(3, 3, 255, 0, 24, 0)  # No reference ink, ignored.
        self.pixel(4, 3, 24, 0, 25, 0)   # Below shown cutoff, contrast still close.
        self.pixel(10, 3, 0, 46, 0, 50)  # Difference of four is allowed.
        self.pixel(18, 3, 0, 45, 0, 50)  # Visible yet changed.
        self.assertEqual(self.run_compare(), [
            dict(visible=1, expected=2, missing=0),
            dict(visible=1, expected=1, missing=0),
            dict(visible=1, expected=1, missing=1)])

    def test_fractional_dpr_and_padding(self):
        # First CSS interval maps to [1, 7) in both dimensions after padding.
        self.labels = [dict(bounds=[x/1.5, 1.5, (x+2.25)/1.5, 3]) for x in (2.25, 10.25, 18.25)]
        for x, y in [(1, 1), (6, 6), (0, 3), (3, 0), (7, 3), (3, 7)]:
            self.pixel(x, y, 0, 0, 40, 0)
        self.assertEqual(self.run_compare(1.5)[0], dict(visible=1, expected=3, missing=2))

    def test_empty_reference_field(self):
        self.pixel(10, 3, 50, 0, 24, 0)
        with self.assertRaisesRegex(ValueError, 'empty reference'):
            self.run_compare()

    def test_invalid_input(self):
        for dpr in (0, True, float('inf'), float('nan'), -1):
            with self.subTest(dpr=dpr), self.assertRaisesRegex(ValueError, 'DPR'):
                compare(self.paths, self.labels, dpr)
        for paths, labels in [(self.paths, []), (self.paths[:3], self.labels)]:
            with self.assertRaisesRegex(ValueError, 'four PNGs'):
                compare(paths, labels, 1)

    def test_padding_or_bounds_invalid(self):
        for bounds in ([0, 3, 5, 6], [2, 0, 4, 5], [2, 3, 25, 6], [2, 3, 5, 9],
                       [2, 3, 2, 5], [2, 5, 4, 3], [2, 3, 4, float('nan')], []):
            self.labels[0]['bounds'] = bounds
            with self.subTest(bounds=bounds), self.assertRaises(ValueError):
                self.run_compare()

    def test_viewport_changed(self):
        self.images[-1] = Image.new('RGB', (27, 10))
        with self.assertRaisesRegex(ValueError, 'viewport changed'):
            self.run_compare()


if __name__ == '__main__':
    unittest.main()
