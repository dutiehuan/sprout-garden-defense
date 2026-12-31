import unittest

from PIL import Image

if __package__:
    from . import art_dom as dom
else:
    import art_dom as dom


class DomIconTests(unittest.TestCase):
    def setUp(self):
        self.art = Image.new('RGBA', (8, 8), (230, 40, 0, 255))
        self.art.paste((140, 180, 255, 255), (4, 0, 8, 8))
        self.frame = Image.new('RGB', (12, 12))
        self.frame.paste(self.art, (2, 2))

    def test_flat_cover_and_swapped_pixels_lose_to_baseline(self):
        crop = self.frame.crop((2, 2, 10, 10))
        self.assertTrue(dom.score(crop, self.art)['closer'])
        for bad in [Image.new('RGB', crop.size, 'red'), crop.transpose(Image.Transpose.FLIP_LEFT_RIGHT)]:
            with self.subTest(bad=bad), self.assertRaisesRegex(ValueError, 'mode'):
                dom.score(bad.convert('L'), self.art)
            self.assertFalse(dom.score(bad, self.art)['closer'])

    def test_transparent_edge_is_excluded_and_empty_mask_rejected(self):
        crop = self.frame.crop((2, 2, 10, 10))
        crop.putpixel((0, 0), (0, 0, 0))
        self.art.putpixel((0, 0), (255, 255, 255, 239))
        self.assertEqual(dom.score(crop, self.art), dict(pixels=63, mae=0,
                         solid=round(31*(90+140+255)/(63*3), 4), closer=True))
        self.art.putalpha(0)
        with self.assertRaisesRegex(ValueError, 'empty'):
            dom.score(crop, self.art)

    def test_four_distinct_columns_and_single_reward(self):
        boxes = dom.positions('icon-heart', [152, 331, 168, 347])
        self.assertEqual([b[0] for b in boxes], [228, 704, 1180, 1656])
        self.assertTrue(all((r-x, b-y) == (24, 24) for x, y, r, b in boxes))
        self.assertEqual(dom.positions('icon-coin', [489, 424, 504.5, 439.5]), [[734, 636, 757, 659]])
        for box in ([350, 320, 360, 330], [150, 320, 149, 340], [150, 100, 160, 110]):
            with self.subTest(box=box), self.assertRaises(ValueError):
                dom.positions('icon-star', box)

    def test_offset_search_never_replaces_the_nominal_sample(self):
        shifted = Image.new('RGB', (12, 12))
        shifted.paste(self.art, (2, 3))
        result = dom.compare(shifted, self.frame, [2, 2, 10, 10], self.art, True)
        self.assertEqual(result['changed'], 8)
        self.assertGreater(result['current']['mae'], 0)
        self.assertEqual(result['previous']['mae'], 0)
        self.assertEqual(len(result['offsets']), 9)
        best = min(result['offsets'], key=lambda p: p['mae'])
        self.assertEqual((best['dx'], best['dy'], best['mae']), (0, 1, 0))
        with self.assertRaisesRegex(ValueError, 'bounds'):
            dom.compare(shifted, self.frame, [0, 2, 8, 10], self.art, True)


if __name__ == '__main__':
    unittest.main()
