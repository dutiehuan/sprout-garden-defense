"""Synthetic failures of the offline art board. No capture or user decision required."""
from base64 import b64encode
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from PIL import Image

if __package__:
    from . import rc_art_board as board
else:
    import rc_art_board as board


class Textures(unittest.TestCase):
    def setUp(self):
        self.items = [f'<img alt="" data-clay="{chr(97+i)}" src="data:image/webp;base64,{b64encode(bytes([i])).decode()}">'
                      for i in range(24)]

    def test_complete_inventory(self):
        self.assertEqual(len(board.decode_inventory(''.join(self.items).encode())), 24)

    def test_duplicate_payload(self):
        self.items[1] = self.items[0].replace('clay="a"', 'clay="b"')
        with self.assertRaisesRegex(ValueError, 'distinct'):
            board.decode_inventory(''.join(self.items).encode())

    def test_missing_cutout(self):
        with self.assertRaisesRegex(ValueError, 'foreground alpha'):
            board.verify_decode(dict(name='icon-heart', opaque=96*96, transparent=0, edge=380))

    def test_transparent_background(self):
        with self.assertRaisesRegex(ValueError, 'background alpha'):
            board.verify_decode(dict(name='bg-menu', opaque=9000, transparent=216, edge=380))


class IconIdentity(unittest.TestCase):
    def setUp(self):
        self.icon = Image.new('RGBA', (30, 30), '#ff0000')
        self.icon.paste('#0000ff', (0, 0, 15, 30))
        self.icon.paste('#00000000', (0, 0, 30, 3))
        self.textures = {'a': self.icon, 'b': self.icon.transpose(Image.Transpose.FLIP_LEFT_RIGHT)}
        self.tile = Image.new('RGB', self.icon.size, '#ffcc00')
        self.tile.paste(self.icon, (0, 0), self.icon)

    def test_mask_ignores_background(self):
        self.assertEqual(board.icon_error(self.tile, self.icon), 0)
        self.assertIn('a 0.00', board.identify_icon(self.tile, self.textures, 'a'))

    def test_swapped_even_at_same_contrast(self):
        with self.assertRaisesRegex(ValueError, 'swapped icon'):
            board.identify_icon(self.tile, self.textures, 'b')

    def test_identical_icons(self):
        with self.assertRaisesRegex(ValueError, 'ambiguous'):
            board.identify_icon(self.tile, dict(a=self.icon, b=self.icon), 'a')

    def test_missing_projection(self):
        with self.assertRaisesRegex(ValueError, 'solid icon crop'):
            board.identify_icon(Image.new('RGB', self.tile.size), self.textures, 'a')

    def test_empty_mask(self):
        with self.assertRaisesRegex(ValueError, 'empty icon mask'):
            board.icon_error(self.tile, Image.new('RGBA', self.tile.size))


class Captures(unittest.TestCase):
    def setUp(self):
        self.cards, self.hashes = [], {}
        for i in range(24):
            key = ('icon-' if i < 8 else 'plant-') + str(i)
            samples = {}
            for engine in board.ENGINES:
                samples[engine] = []
                for scene in (['day'] if i < 8 else ['day', 'night-landscape']):
                    path = f'crop/{engine}/{key}-{scene}.png'
                    self.hashes[path] = path
                    samples[engine].append(dict(scene=scene, full=f'{engine}/{scene}.png',
                                                crop=path, noise=0, area=100, visible=50, grayStd=1))
            self.cards.append(dict(key=key, samples=samples))
        self.first, self.second = [c['samples']['chromium'][0] for c in self.cards[:2]]

    def test_blank_decisions(self):
        rows = board.verify_samples(self.cards, self.hashes)
        self.assertEqual([r['verdict'] for r in rows], [''] * 24)

    def test_duplicate_screenshot(self):
        self.hashes[self.first['crop']] = self.hashes[self.second['crop']]
        with self.assertRaisesRegex(ValueError, 'duplicate screenshot'):
            board.verify_samples(self.cards, self.hashes)

    def test_swapped_browser(self):
        self.first['full'] = 'webkit/day.png'
        with self.assertRaisesRegex(ValueError, 'browser swap'):
            board.verify_samples(self.cards, self.hashes)

    def test_swapped_card(self):
        self.first['crop'] = self.second['crop']
        with self.assertRaisesRegex(ValueError, 'asset swap'):
            board.verify_samples(self.cards, self.hashes)

    def test_unrestored_actor(self):
        self.cards[-1]['samples']['webkit'][1]['noise'] = 1
        with self.assertRaisesRegex(ValueError, 'actor exposure'):
            board.verify_samples(self.cards, self.hashes)

    def test_signed_or_modified_png(self):
        with TemporaryDirectory() as temp:
            path = Path(temp) / 'board.png'
            height = board.HEADER + 4*board.BAND + 24*board.ROW + board.FOOT
            image = Image.new('RGB', (board.WIDTH, height), 'white')
            image.save(path)
            board.verify_png(path, image)
            image.putpixel((1400, board.HEADER + 4*board.BAND + 23*board.ROW + 101), (0, 0, 0))
            with self.assertRaisesRegex(ValueError, 'board pixels'):
                board.verify_png(path, image)
            image.save(path)
            with self.assertRaisesRegex(ValueError, 'filled verdict'):
                board.verify_png(path, image)


if __name__ == '__main__':
    unittest.main()
