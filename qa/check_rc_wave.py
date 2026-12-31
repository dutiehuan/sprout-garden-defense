"""Tests for the candidate replay verifier, independent of previous runs."""
from copy import deepcopy
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from PIL import Image

if __package__:
    from . import rc_wave as audit
else:
    import rc_wave as audit


def picture(*levels):
    im = Image.new('RGB', (len(levels), 1))
    for i, v in enumerate(levels):
        im.putpixel((i, 0), (v, 0, 0))
    return im


class Pixels(unittest.TestCase):
    def test_threshold_and_signed_occlusion(self):
        # 24 is ignored, 25 counts. Error 4 is tolerated. Reversing
        # the contrast still counts as visible, but must be flagged.
        photos = dict(zip(audit.SHOTS, (picture(0, 29, 30, 0), picture(0, 0, 0, 25),
                                       picture(24, 25, 25, 25), picture(0, 0, 0, 0))))
        self.assertEqual(audit.composite(photos, (0, 0, 2, 1)), dict(expected=3, visible=3, missing=2))

    def test_partition(self):
        result = audit.partition(picture(0, 66), picture(25, 0),
                                 dict(a=picture(25, 66), b=picture(0, 0)))
        self.assertEqual([v['peak'] for v in result.values()], [25, 66])

    def test_duplicate_masks(self):
        with self.assertRaisesRegex(ValueError, 'overlapping'):
            audit.partition(picture(0), picture(60), dict(a=picture(60), b=picture(60)))

    def test_residual_below_threshold_must_be_explained(self):
        with self.assertRaisesRegex(ValueError, 'pixel mismatch'):
            audit.partition(picture(0, 0), picture(60, 1), dict(a=picture(60, 0)))

    def test_wrong_direction(self):
        with self.assertRaisesRegex(ValueError, 'pixel mismatch'):
            audit.partition(picture(128), picture(188), dict(a=picture(68)))

    def test_bad_digest(self):
        with TemporaryDirectory() as d:
            path = Path(d) / 'sample'
            path.write_bytes(b'corrupt')
            with self.assertRaisesRegex(ValueError, 'SHA-256'):
                audit.read(path, audit.digest(b'good'))


class Revisions(unittest.TestCase):
    def test_revision_requires_its_own_capture(self):
        rc = audit.ROOT / '.build/rc320-r2'
        with TemporaryDirectory() as d, patch.object(audit, 'RC', rc), patch.object(audit, 'RELEASE', Path(d)):
            # Even if the bytes happened to match, the manifest must name this build.
            with patch.object(audit, 'capture', side_effect=ValueError('probe')) as capture:
                with self.assertRaisesRegex(ValueError, 'probe'):
                    audit.candidate()
            self.assertEqual(capture.call_args.args[3], ['.build/rc320-r2/release/' + audit.HTML])

    def test_report_never_reads_prior_candidate(self):
        with TemporaryDirectory() as d, patch.object(audit, 'RC', Path(d)), \
                patch.object(audit, 'OUT', Path(d)), patch.object(audit, 'history') as history, \
                patch.object(audit, 'candidate', return_value=dict(build='new', engines={})), \
                patch('sys.argv', ['wave', '--write']), patch('builtins.print'):
            audit.main()
            history.assert_not_called()
            summary = audit.json.loads((Path(d) / 'summary.json').read_bytes())
            self.assertEqual(summary, dict(candidate=dict(build='new', engines={})))
            report = (Path(d) / 'summary.md').read_text('utf8')
            self.assertIn('qa/rc_revision.py wave', report)
            self.assertNotIn('](../wave-history/', report)


class Touch(unittest.TestCase):
    def setUp(self):
        self.sample = dict(frame=1200, width=320, height=480, insets=[0, 24, 0, 24], point=[45, 214],
                           cell=[0, 0], before=dict(plants=[[0, 0]], state=[20, 1, 0, 0, 0, 0, 5, 1],
                                                    remaining=109, warning=False),
                           data=dict(tap=dict(trusted=True, primary=True, type='touch'),
                                     safe=[0, 24, 320, 432], actual='square', repaints=1,
                                     warning=False, index=6, wave=1, panel='', pick=None, cells=[],
                                     labels=[dict(value=v, covered=0, painted=30, bounds=box, gapCss=10)
                                             for v, box in zip(('第 1 / 4 波', '击退 5 / 97', '下一波 00:23'),
                                                               ([10, 56, 50, 60], [10, 430, 81, 446],
                                                                [100, 430, 182, 446]))]))
        audit.check_row(self.sample)

    def test_stale_projection(self):
        self.sample['data']['actual'] = 'tall'
        with self.assertRaisesRegex(ValueError, 'projection'):
            audit.check_row(self.sample)

    def test_wrong_clock(self):
        self.sample['data']['labels'][2]['value'] = '下一波 01:49'
        with self.assertRaisesRegex(ValueError, 'wave status'):
            audit.check_row(self.sample)

    def test_incomplete_removal(self):
        self.sample['data']['cells'] = [[0, 0]]
        with self.assertRaisesRegex(ValueError, 'shovel'):
            audit.check_row(self.sample)

    def test_overlap(self):
        self.sample['data']['labels'][1]['bounds'][2] = 107
        with self.assertRaisesRegex(ValueError, 'overlap'):
            audit.check_row(self.sample)

    def test_canvas_mask(self):
        self.sample['data']['labels'][1]['covered'] = 1
        with self.assertRaisesRegex(ValueError, 'occlusion'):
            audit.check_row(self.sample)

    def test_cross_route_mismatch(self):
        case = dict(key='chromium-baseline-solo', engine='chromium', variant='baseline', route='solo',
                    treatment='', scales={}, errors=[], rows=[deepcopy(self.sample)])
        with self.assertRaisesRegex(ValueError, 'route'):
            audit.check_case(Path(), case, 'chromium', 'baseline', 'solo', {})

    def test_fixed_geometry_cannot_claim_a_rotated_frame(self):
        sample = deepcopy(self.sample)
        sample['frame'] = 7171
        rows = [dict(sample, frame=n) for n in audit.ROUTES['rotated']]
        case = dict(key='chromium-candidate-rotated', engine='chromium', variant='candidate', route='rotated',
                    treatment='', scales={}, errors=[], rows=rows)
        with patch.object(audit, 'check_row', return_value=()):
            with self.assertRaisesRegex(ValueError, 'viewport'):
                audit.check_case(Path(), case, 'chromium', 'candidate', 'rotated', {})


if __name__ == '__main__':
    unittest.main()
