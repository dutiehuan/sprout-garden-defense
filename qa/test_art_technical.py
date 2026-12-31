"""Exercise the archived art report without a browser or release fixtures."""
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from PIL import Image, ImageColor

if __package__:
    from . import art_technical as art
else:
    import art_technical as art


class EdgeTests(unittest.TestCase):
    def test_core_and_boundary_have_distinct_masks(self):
        on = Image.new('RGB', (5, 5))
        on.paste('white', (1, 1, 4, 4))
        off = Image.new('RGB', on.size)
        edge, mask = art.edge_signal(on, off, dict(n=9, gray=9))
        self.assertEqual(edge, dict(n=8, gray=8))
        self.assertEqual(mask.getpixel((1, 2)), ImageColor.getrgb(art.KEEP))
        self.assertEqual(len({mask.getpixel((i, i)) for i in range(3)}), 3)

    def test_diagonal_hole_and_crop_boundary(self):
        on = Image.new('RGB', (5, 5), 'white')
        off = Image.new('RGB', on.size)
        with self.assertRaisesRegex(ValueError, 'no observed edge'):
            art.edge_signal(on, off, dict(n=25, gray=25))
        on.putpixel((2, 2), (0,)*3)
        edge, mask = art.edge_signal(on, off, dict(n=24, gray=24))
        self.assertEqual(edge['n'], 8)
        self.assertEqual(mask.getpixel((1, 1)), ImageColor.getrgb(art.KEEP))
        self.assertNotEqual(mask.getpixel((0, 0)), mask.getpixel((1, 1)))

    def test_strict_threshold_and_same_luminance_colours(self):
        off = Image.new('RGB', (5, 1))
        off.putpixel((3, 0), (0, 130, 0))
        on = Image.new('RGB', off.size)
        on.putdata([(24,)*3, (25,)*3, (0,)*3, (255, 0, 0), (0,)*3])
        pair = art.findings.paired(on, off, 2)
        self.assertEqual(pair, dict(n=2, gray=1, median=12.5))
        edge, mask = art.edge_signal(on, off, pair)
        self.assertEqual(edge, dict(n=2, gray=1))
        self.assertEqual(mask.getpixel((3, 0)), ImageColor.getrgb(art.WEAK))

    def test_malformed_pair_or_stale_reading(self):
        on = Image.new('RGB', (2, 1))
        on.putpixel((0, 0), (255, 255, 255))
        for off, stats in [(Image.new('RGB', (1, 2)), dict(n=1, gray=1)),
                           (Image.new('L', (2, 1)), dict(n=1, gray=1)),
                           (Image.new('RGB', (2, 1)), dict(n=2, gray=1)),
                           (Image.new('RGB', (2, 1)), dict(n=1, gray=0))]:
            with self.subTest(mode=off.mode, stats=stats), self.assertRaises(ValueError):
                art.edge_signal(on, off, stats)


class TechnicalTests(unittest.TestCase):
    def setUp(self):
        self.rows = [dict(engine=e, scene=s, edge=dict(gray=1, n=3), pair=dict(gray=2, n=4), crop='tile.png')
                     for e in art.ENGINES for s in art.SCENES]

    def test_keeps_ties_but_rejects_duplicates(self):
        text = art.actor_summary(self.rows)
        self.assertIn('4/4', text)
        self.assertIn('Chromium 日间', text)
        self.assertIn('WebKit 夜间', text)
        with self.assertRaisesRegex(ValueError, 'order'):
            art.actor_summary([self.rows[0], *self.rows[:-1]])

    def test_priority_compares_ratios_in_each_engine_and_scene(self):
        other = [dict(**s) for s in self.rows]
        other[0]['edge'] = dict(gray=2, n=10)
        other[1]['edge'] = dict(gray=1, n=1)
        lines = art.priorities([dict(title='桶', samples=self.rows), dict(title='旗', samples=other)])
        self.assertIn('7/8', lines[2])
        self.assertIn('[旗]', lines[4])
        self.assertNotIn('[桶]', lines[4])
        self.assertIn('[桶]', lines[5])
        self.assertIn('[旗]', lines[5])
        self.assertNotIn('[旗]', lines[6])

    def test_no_human_approval_or_partial_inventory(self):
        with self.assertRaisesRegex(ValueError, 'human'):
            art.markdown(dict(humanReview=True))
        with self.assertRaisesRegex(ValueError, 'inventory'):
            art.markdown(dict(humanReview=False, cards=[]))

    def test_seats_not_pooled_across_engines(self):
        seats = [dict(closerToAsset=True)] * 8
        card = dict(key='icon-heart', samples=[dict(engine='chromium', local=seats[:3]),
                                               dict(engine='webkit', local=seats[3:])])
        with self.assertRaisesRegex(ValueError, 'four seats'):
            art.static_summary(card, {})

    def test_sheet_alignment_and_coverage(self):
        tiles = {('art', s['engine'], s['scene']): (Image.new('RGB', (2, 2), 'red'),
                                                   Image.new('RGB', (2, 2), 'green')) for s in self.rows}
        cards = [dict(key='art', number=15)]
        board = art.sheet(tiles, cards)
        self.assertEqual(board.getpixel((221, 86)), (255, 0, 0))
        self.assertEqual(board.getpixel((335, 86)), (0, 128, 0))
        tiles.popitem()
        with self.assertRaisesRegex(ValueError, 'coverage'):
            art.sheet(tiles, cards)

    def test_read_only_check_detects_edited_report_and_broken_links(self):
        with tempfile.TemporaryDirectory() as directory, \
                patch.object(art, 'inspect', return_value=(dict(build='web', cards=[], humanReview=False), b'png')), \
                patch.object(art, 'markdown', return_value='[数据](technical.json)') as md, \
                patch('builtins.print'):
            root = Path(directory)
            folder = root/'art-next'
            folder.mkdir()
            art.run(root, write=True)
            art.run(root)
            (folder/'technical.md').write_text('changed', 'utf8')
            with self.assertRaisesRegex(ValueError, 'stale technical.md'):
                art.run(root)
            md.return_value = '[missing](missing.png)'
            with self.assertRaisesRegex(ValueError, 'missing.png'):
                art.run(root, write=True)
            self.assertEqual((folder/'technical.md').read_text('utf8'), 'changed')


if __name__ == '__main__':
    unittest.main()
