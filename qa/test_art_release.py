from copy import deepcopy
from pathlib import Path
import tempfile
import unittest

from PIL import Image

if __package__:
    from . import art_release as release
else:
    import art_release as release


class ReleaseIndexTests(unittest.TestCase):
    def setUp(self):
        self.pair = dict(current='today', previous='last')
        self.card = dict(key='icon-heart', original='webp', samples={})
        self.template = dict(build='archive', details=[self.card])
        for engine in release.mapping.ENGINES:
            self.card['samples'][engine] = [dict(path=f'details/icon-heart-{engine}-team-icons.png',
                source=f'art-{engine}/team-icons.png', scene='team-icons', label='四人战场', area=[0,0,5,5])]
        self.index = dict(decisionBuild='archive', build='today', previous='last', humanReview=False,
                          details=deepcopy(self.template['details']), frames={})
        for shots in self.index['details'][0]['samples'].values():
            shot, = shots
            self.index['frames'][shot['source']] = dict(hash='frame')
            shot.update(source='../'+shot['source'], sourceHash='frame')

    def verify(self, index):
        release.mapping.check_screenshots(index, self.template, self.pair)

    def test_rejects_old_or_swapped_build_and_nonblank_status(self):
        self.verify(self.index)
        for key, value in [('build','last'), ('previous','today'), ('decisionBuild','today'),
                           ('humanReview', True), ('humanReview', 0)]:
            with self.subTest(key=key), self.assertRaisesRegex(ValueError, 'source version'):
                self.verify({**self.index, key:value})

    def test_rejects_crop_shift_swapped_engine_and_missing_entry(self):
        for key, value in [('area',[0,1,5,6]), ('source','../art-chromium/team-icons.png'),
                           ('sourceHash','other'), ('label','日间'), ('scene','day')]:
            index = deepcopy(self.index)
            index['details'][0]['samples']['webkit'][0][key] = value
            with self.subTest(key=key), self.assertRaisesRegex(ValueError, 'source area'):
                self.verify(index)
        with self.assertRaises(ValueError):
            self.verify({**self.index, 'details':[]})

    def test_altered_asset(self):
        self.index['details'][0]['original'] = 'different'
        with self.assertRaisesRegex(ValueError, 'source image'):
            self.verify(self.index)

    def test_compares_same_area_and_saves_only_current_crop(self):
        shot = self.card['samples']['webkit'][0]
        images = Image.new('RGB',(8, 8)), Image.new('RGB',(8,8))
        images[0].putpixel((0,0),(0,61,0))
        images[1].putpixel((7,7),(0,255,0))  # outside the crop
        data = dict(regions={'icon-heart':dict(scene='team-icons', box=[0,0,3,3])})
        with tempfile.TemporaryDirectory() as raw:
            out = Path(raw)
            (out/'details').mkdir()
            def extract():
                return release.crop(out, 'webkit', 'icon-heart', shot, data,
                                    {'team-icons':images}, self.index['frames'], {})
            tile = extract()
            self.assertEqual(tile['previous'],dict(changed=1,over24=1,over60=1,maximum=61))
            self.assertEqual(tile['css'], [3,3])
            self.assertEqual(tile['hash'], release.digest(out/shot['path']))
            with Image.open(out/shot['path']) as cropped:
                self.assertEqual(cropped.size, (5,5))
                self.assertEqual(cropped.getpixel((0,0)), (0,61,0))
            shot['area'] = [-1,0,5,5]
            with self.assertRaisesRegex(ValueError, 'bounds'):
                extract()
            shot['path'] = '../unexpected.png'
            with self.assertRaisesRegex(ValueError, 'mapping'):
                extract()

    def test_partial_or_wrong_group_rejected(self):
        with tempfile.TemporaryDirectory() as raw:
            folder = Path(raw)
            (folder/'check').mkdir()
            for name in ('check/萌芽保卫战.html','apk.html','ipa.html'):
                (folder/name).write_bytes(b'page')
            build = release.digest(folder/'apk.html')
            (folder/'pair.json').write_text('{"current":"'+build+'"}','utf8')
            for name in ('input','mobile'):
                (folder/f'{name}.done').write_text(build, 'utf8')
            release.pages(folder, build)
            (folder/'input.done').write_text(build[:8], 'utf8')
            with self.assertRaisesRegex(ValueError, 'input'):
                release.pages(folder, build)
            (folder/'ipa.html').write_bytes(b'different')
            with self.assertRaisesRegex(ValueError, 'release pages'):
                release.pages(folder, build)


if __name__ == '__main__':
    unittest.main()
