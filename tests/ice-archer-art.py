"""Check the 1024px source masks and the actual padded WebP assets, without writing them."""
from pathlib import Path
import unittest

from PIL import Image, ImageChops, ImageOps

ROOT = Path(__file__).resolve().parents[1]
# Original JPEG coordinates. Each entry checks both subject and nearby negative space.
PROBES = {
    'snowpea': ([(365, 199), (501, 245), (561, 246), (640, 266), (630, 287),
                 (661, 313), (693, 316), (714, 840), (389, 866), (676, 876)],
                [(344, 182), (460, 253), (629, 244), (700, 263), (605, 932)]),
    'mushroom': ([(282, 322), (339, 222), (307, 318), (247, 357), (349, 680),
                  (362, 620), (691, 851), (738, 814), (702, 859)],
                 [(247, 299), (362, 201), (317, 694), (725, 789), (660, 900)]),
    'peashooter': ([(496, 860), (504, 867), (530, 879), (582, 877)],
                   [(485, 865), (615, 852), (550, 900)]),
    'cherrybomb': ([(429, 681), (621, 669), (507, 710), (518, 391), (749, 878)],
                   [(522, 592), (513, 495), (455, 585), (570, 675), (254, 895)]),
    'cactus': ([(443, 862), (493, 874), (599, 862)], [(715, 862), (653, 868)]),
    'repeater': ([(658, 883), (502, 895)], [(760, 880), (716, 875)]),
}


class PlantMasks(unittest.TestCase):
    def test_source_and_runtime(self):
        for name, (inside, outside) in PROBES.items():
            with self.subTest(plant=name):
                stem = 'plant-' + name
                source = Image.open(ROOT / 'assets-art' / (stem + '.jpg')).convert('RGB')
                with Image.open(ROOT / 'assets-art/mattes' / (stem + '.png')) as mask:
                    self.assertEqual((mask.mode, mask.size), ('L', (1024, 1024)))
                    for point in inside:
                        self.assertGreaterEqual(mask.getpixel(point), 240, f'lost {point}')
                    for point in outside:
                        self.assertLessEqual(mask.getpixel(point), 8, f'backdrop at {point}')
                    source.putalpha(mask)
                    # Broad bases need an extra three clear pixels at 96px projection.
                    border = 5 if name in ('cherrybomb', 'cactus') else 2
                    expected = ImageOps.expand(source.crop(mask.getbbox()), border, fill=(0, 0, 0, 0))
                with Image.open(ROOT / 'src/art' / (stem + '.webp')) as sprite:
                    self.assertEqual((sprite.format, sprite.mode, sprite.size),
                                     ('WEBP', 'RGBA', expected.size))
                    self.assertIsNone(ImageChops.difference(sprite.getchannel('A'),
                                                            expected.getchannel('A')).getbbox())
                    # Transparent WebP pixels may discard RGB. All visible pixels retain the JPEG.
                    delta = ImageChops.difference(sprite.convert('RGB'), expected.convert('RGB'))
                    delta.paste((0, 0, 0), mask=expected.getchannel('A').point(lambda a: 255 if not a else 0))
                    self.assertIsNone(delta.getbbox(), 'visible texture differs from original')

    def test_snow_contour(self):
        with Image.open(ROOT / 'assets-art/mattes/plant-snowpea.png') as mask:
            # Check each arc in the JPEG frame, including the smaller cap above the muzzle.
            for part, left, right, top, bottom, peak in (
                ('muzzle', 315, 411, 175, 270, 193),
                ('crown', 495, 721, 225, 355, 234),
            ):
                with self.subTest(part=part):
                    edge = []
                    for x in range(left, right):
                        y = next((i for i in range(top, bottom - 3)
                                  if mask.getpixel((x, i)) >= 128), None)
                        self.assertIsNotNone(y, f'missing snow at x={x}')
                        if edge:
                            self.assertLessEqual(abs(y - edge[-1]), 2, f'jagged edge near x={x}')
                        edge.append(y)
                        interior = mask.crop((x, y + 3, x + 1, bottom))
                        self.assertGreaterEqual(interior.getextrema()[0], 248, f'hole at x={x}')
                    self.assertAlmostEqual(min(edge), peak, delta=1)


if __name__ == '__main__':
    unittest.main()
