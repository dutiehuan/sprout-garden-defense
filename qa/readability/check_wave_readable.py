"""Regression tests for the new isolated experiment. No browser or archive writes."""
import copy
import json
from pathlib import Path
import sys
import unittest

from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
import wave_readable as w


class WaveReadability(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.sample = json.loads((w.OUT / 'chromium.json').read_text(encoding='utf8'))['rows'][-1]
        with Image.open(w.OUT/'chromium-9190-on.png') as img:
            cls.shown = img.convert("RGB")
        with Image.open(w.OUT/'chromium-9190-off.png') as img:
            cls.erased = img.convert("RGB")
        with Image.open(w.OLD/'chromium-119-on.png') as img:
            cls.original = img.convert("RGB")

    def test_captions_and_current_digit(self):
        result = w.measure(self.shown, self.erased, self.sample['data']['labels'][0])
        self.assertEqual([result[k] for k in ('height','digit','minGap')], [11.5,9,2.5])

    def test_hidden_digit(self):
        damaged = self.shown.copy()
        damaged.paste(self.erased.crop((267, 173, 282, 196)), (267, 173))
        with self.assertRaisesRegex(ValueError, "ink bounds or count"):
            w.measure(damaged, self.erased, self.sample['data']['labels'][0])

    def test_joined_glyphs(self):
        damaged = self.shown.copy()
        damaged.paste((255,255,255), (250, 185, 280, 186))
        label = dict(self.sample['data']['labels'][0])
        label['painted'] = sum(w.rgb_delta(damaged,self.erased).crop((0,0,640,230)).histogram()[25:])
        with self.assertRaisesRegex(ValueError, "separated glyphs"):
            w.measure(damaged, self.erased, label)

    def test_progress_overlap(self):
        with self.assertRaisesRegex(ValueError, "intersects"):
            w.bar(self.shown,77,178)

    def test_lost_flag(self):
        damaged = self.shown.copy()
        damaged.paste((0,0,0), (457, 169, 472, 185))
        with self.assertRaisesRegex(ValueError, "flag absent"):
            w.bar(damaged,77,174)

    def test_lost_marker(self):
        damaged = self.shown.copy()
        damaged.paste((0,0,0), (420, 180, 430, 190))
        with self.assertRaisesRegex(ValueError, "track markers"):
            w.bar(damaged,77,174)

    def test_incorrect_kill_ratio(self):
        with self.assertRaisesRegex(ValueError, "progress fill"):
            w.bar(self.shown,53,174)

    def test_spill_detection(self):
        for point, msg in [((490,185),'top HUD'), ((595,780),'bottom HUD')]:
            with self.subTest(point=point):
                damaged = self.shown.copy()
                pixel = damaged.getpixel(point)
                damaged.putpixel(point,(pixel[0]^1, *pixel[1:]))
                with self.assertRaisesRegex(ValueError, msg):
                    w.delta(self.original, damaged)

    def test_event_and_caption(self):
        for key, value, msg in [('cells', [], 'touch target'), ('repaints', True, 'first paint'),
                                ('wave', 3, 'game clock'), ('warning', False, 'wave clock')]:
            with self.subTest(key=key):
                damaged = copy.deepcopy(self.sample)
                damaged['data'][key] = value
                with self.assertRaisesRegex(ValueError, msg):
                    w.event(damaged,9190)
        damaged = copy.deepcopy(self.sample)
        damaged['data']['labels'][0]['value'] = '第 3 / 4 波'
        with self.assertRaisesRegex(ValueError, "wave caption"):
            w.event(damaged,9190)

    def test_hash_and_composite(self):
        for key in ['hash','composite']:
            with self.subTest(key=key):
                damaged = copy.deepcopy(self.sample)
                if key == 'hash':
                    damaged['images']['off'] = '0'*64
                else:
                    damaged['data']['composite'][0]['missing'] = 1
                with self.assertRaisesRegex(ValueError, "screenshot digest|composite mismatch"):
                    w.sample(w.OUT, 'chromium', 9190, damaged['data'], damaged['images'])

    def test_provenance(self):
        script = (w.HERE/'wave-readable.cjs').read_bytes()
        orig = (w.ROOT/'萌芽保卫战.html').read_bytes()
        probe = (w.OLD/'chromium.html').read_bytes()
        for source, page in [(orig+b' ',probe), (orig,probe+b' ')]:
            with self.assertRaisesRegex(ValueError,"source hash"):
                w.build(source,script,page)


if __name__ == '__main__':
    unittest.main(verbosity=2)
