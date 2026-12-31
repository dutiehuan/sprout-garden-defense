"""Negative cases for the offline review kit, independent of saved captures."""
from hashlib import sha256
from pathlib import Path
import tempfile
import unittest
from zipfile import ZipFile

from PIL import Image

if __package__:
    from .rc_art_review import ENGINES, blank_form, check_crop, verify_kit
else:
    from rc_art_review import ENGINES, blank_form, check_crop, verify_kit


class BlankForms(unittest.TestCase):
    def setUp(self):
        self.summary = '\n'.join(f'|{i:02} item| |' for i in range(1, 25))
        self.audit = dict(cards=[{} for _ in range(24)], humanReview=False)
        self.validation = dict(engines=[
            dict(engine=engine, blankExport=24, errors=[],
                 views=[dict(width=w, height=h, count=128, cards=24, overflow=0)
                        for w, h in [(320, 600), (844, 390), (1280, 720)]])
            for engine in ENGINES
        ])

    def test_match(self):
        blank_form(self.validation, self.audit, self.summary)

    def test_verdict_not_blank(self):
        with self.assertRaisesRegex(ValueError, 'filled verdict'):
            blank_form(self.validation, self.audit, self.summary.replace('| |', '|需调整|', 1))

    def test_missing_export_row(self):
        self.validation['engines'][1]['blankExport'] -= 1
        with self.assertRaisesRegex(ValueError, 'blank export'):
            blank_form(self.validation, self.audit, self.summary)

    def test_review_not_human_signed(self):
        self.audit['humanReview'] = True
        with self.assertRaisesRegex(ValueError, 'human verdict'):
            blank_form(self.validation, self.audit, self.summary)

    def test_small_view_overflow(self):
        self.validation['engines'][0]['views'][0]['overflow'] = 1
        with self.assertRaisesRegex(ValueError, 'review layout'):
            blank_form(self.validation, self.audit, self.summary)


class KitContents(unittest.TestCase):
    def test_crop_pixels_and_bounds(self):
        with tempfile.TemporaryDirectory() as folder:
            tile = Path(folder) / 'crop.png'
            frame = Image.new('RGB', (8, 8))
            frame.putpixel((3, 2), (255, 0, 0))
            frame.crop((1, 1, 6, 6)).save(tile)
            check_crop(frame, (1, 1, 6, 6), tile)
            with self.assertRaisesRegex(ValueError, 'crop pixels'):
                check_crop(frame, (2, 1, 7, 6), tile)
            with self.assertRaisesRegex(ValueError, 'crop bounds'):
                check_crop(frame, (-1, 1, 4, 6), tile)

    def test_kit_entries(self):
        with tempfile.TemporaryDirectory() as folder:
            kit = Path(folder) / 'review.zip'
            with ZipFile(kit, 'x') as z:
                z.writestr('review.html', b'abc')
            files = {'review.html': sha256(b'abc').hexdigest()}
            verify_kit(kit, files)
            with self.assertRaisesRegex(ValueError, 'kit bytes'):
                verify_kit(kit, {'review.html': sha256(b'wrong').hexdigest()})
            with self.assertRaisesRegex(ValueError, 'kit inventory'):
                verify_kit(kit, {**files, 'missing.png': ''})
            with ZipFile(kit, 'a') as z:
                z.writestr('unexpected.cjs', b'')
            with self.assertRaisesRegex(ValueError, 'kit inventory'):
                verify_kit(kit, files)


if __name__ == '__main__':
    unittest.main()
