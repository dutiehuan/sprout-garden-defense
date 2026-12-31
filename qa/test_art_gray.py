import copy
import unittest

from PIL import Image

if __package__:
    from . import art_gray as gray
else:
    import art_gray as gray


class GrayTests(unittest.TestCase):
    def test_sheet_shows_two_versions_at_the_same_scale(self):
        actor = dict(number=9, key='plant-cactus')
        tiles = {(actor['key'], e, s): Image.new('RGB', (8, 10), 'red')
                 for e in gray.evidence.ENGINES for s in gray.evidence.SCENES}
        board = gray.sheet(tiles, [actor])
        self.assertEqual(board.getpixel((152, 41)), (255, 0, 0))
        self.assertEqual(board.getpixel((168, 41)), (76, 76, 76))
        tiles.popitem()
        with self.assertRaisesRegex(ValueError, 'coverage'):
            gray.sheet(tiles, [actor])

    def test_matched_gray_but_different_hues(self):
        on = Image.new('RGB', (1, 1), (255, 0, 0))
        off = Image.new('RGB', (1, 1), (0, 130, 0))
        self.assertEqual(gray.measure_pair(on, off, 1), 0)

    def test_difference_24_excluded_25_included(self):
        on = Image.new('RGB', (3, 1))
        on.putdata([(24,)*3, (25,)*3, (50,)*3])
        off = Image.new('RGB', (3, 1))
        self.assertEqual(gray.measure_pair(on, off, 2), 2)
        with self.assertRaisesRegex(ValueError, 'RGB'):
            gray.measure_pair(on, off, 3)

    def test_empty_or_misaligned_pair(self):
        tile = Image.new('RGB', (3, 2))
        for other in (tile, Image.new('RGB', (2, 3))):
            with self.subTest(size=other.size), self.assertRaises(ValueError):
                gray.measure_pair(tile, other, 0)

    def test_probe_must_be_current_empty_and_cover_both_engines(self):
        hashes = dict(build='web', decisionBuild='old', probeHash='probe', reviewHash='page', manifestHash='image')
        probe = dict(**hashes, engine='webkit', browser='27', blankExport=24, noteRoundTrip=True,
                     views=[dict(target='chromium', width=320, height=640, cards=24, toggles=32),
                            dict(target='webkit', width=844, height=390, cards=24, toggles=32)])
        gray.check_probe(probe, hashes, 'webkit')
        for key, value in [('blankExport', 23), ('noteRoundTrip', 1), ('engine', 'chromium'),
                           ('views', [probe['views'][0]]*2), *[(k, 'stale') for k in hashes]]:
            with self.subTest(field=key), self.assertRaises(ValueError):
                gray.check_probe({**probe, key: value}, hashes, 'webkit')

    def test_stale_review_page_or_duplicate_payload(self):
        data = dict(cards=[dict(title='金币')])
        page = '<script id="data" type="application/json">{"cards":[{"title":"金币"}]}</script>'
        gray.check_page(page, data)
        with self.assertRaises(ValueError):
            gray.check_page(page+page, data)
        wrong = copy.deepcopy(data)
        wrong['cards'][0]['title'] = '向日葵'
        with self.assertRaises(ValueError):
            gray.check_page(page, wrong)
