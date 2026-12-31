import tempfile
import unittest
from pathlib import Path

from PIL import Image

if __package__:
    from . import art_phase as phase
else:
    import art_phase as phase


def manifest():
    rows = [dict(file='current-day.png', scene='day')]
    for t in phase.TIMES:
        y = 55 if t == 90 else 53
        for state in phase.STATES:
            rows.append(dict(file=f'current-{t}-{state}.png', state=state, scene='reward',
                             time=t, duration=180, opacity=.8 if t == 90 else 1,
                             visible='hidden' if state == 'off' else 'visible',
                             box=[10, y, 26, y+16], paused='paused'))
    return rows


class FrozenFrames(unittest.TestCase):
    def test_time_order_label_and_visibility(self):
        check = phase.validate_frames
        poses = check(manifest(), 'current')
        self.assertEqual(poses[180]['projection'], [15, 80, 39, 104])
        for index, change in [(0, dict(file='../current-day.png')), (1, dict(scene='day')),
                              (2, dict(state='on')), (2, dict(visible='visible')),
                              (3, dict(paused='running')), (4, dict(duration=181)),
                              (5, dict(time=90)), (6, dict(file='previous-180-restored.png'))]:
            rows = manifest()
            rows[index].update(change)
            with self.subTest(change=change), self.assertRaises(ValueError):
                check(rows, 'current')
        with self.assertRaises(ValueError):
            check(manifest()[:-1], 'current')

    def test_drift_invalid_boxes_opacity_and_swapped_phase(self):
        for index, change in [(2, dict(box=[11, 55, 27, 71])), (3, dict(opacity=.79)),
                              (1, dict(box=[10, 50, float('nan'), 66])), (1, dict(opacity=1)),
                              (4, dict(opacity=True)), (4, dict(box=[0, 53, 10, 63]))]:
            rows = manifest()
            rows[index].update(change)
            with self.subTest(change=change), self.assertRaises(ValueError):
                phase.validate_frames(rows, 'current')
        rows = manifest()
        for row in rows[4:]:
            row['box'] = [10, 60, 26, 76]
        with self.assertRaisesRegex(ValueError, 'movement'):
            phase.validate_frames(rows, 'current')

    def test_read_png_rejects_stale_wrong_size_and_alpha(self):
        with tempfile.TemporaryDirectory() as d:
            path = Path(d)/'test.png'
            for size, alpha in [((12, 12), 255), (phase.SIZE, 254), (phase.SIZE, 255)]:
                Image.new('RGBA', size, (10, 20, 30, alpha)).save(path)
                row = dict(file=path.name, sha256=phase.digest(path))
                if size == phase.SIZE and alpha == 255:
                    self.assertEqual(phase.read_png(path.parent, row).mode, 'RGB')
                else:
                    with self.assertRaises(ValueError):
                        phase.read_png(path.parent, row)
            with self.assertRaisesRegex(ValueError, 'hash'):
                phase.read_png(path.parent, dict(row, sha256='0'*64))

    def test_restoration_checks_entire_frame_and_separates_shadow(self):
        off = Image.new('RGB', (60, 60))
        on = off.copy()
        on.putpixel((21, 21), (25, 0, 0))
        on.putpixel((21, 32), (0, 61, 0))
        box = [20, 20, 30, 30]
        result = phase.exposure([on, off, on], box)
        self.assertEqual(result['full']['changed'], 2)
        self.assertEqual(result['inside']['over24'], 1)
        self.assertEqual(result['inside']['over60'], 0)
        wrong = on.copy()
        wrong.putpixel((0, 0), (1, 1, 1))
        for group in ([on, off, wrong], [wrong, off, wrong], [on, on, on]):
            with self.subTest(group=group), self.assertRaises(ValueError):
                phase.exposure(group, box)
        on.putpixel((21, 21), (24, 0, 0))
        with self.assertRaisesRegex(ValueError, 'signal'):
            phase.exposure([on, off, on], box)

    def test_card_projection_preserves_fractional_rows_and_excludes_gaps(self):
        a = Image.new('RGB', phase.SIZE)
        b = a.copy()
        for x, y in [(124, 727), (192, 817), (330, 818), (124, 725), (345, 820)]:
            b.putpixel((x, y), (0, 0, 61))
        day = phase.card_deltas(a, b, list('ABCDEFG'))
        self.assertEqual(day['changed'], 5)
        self.assertEqual(day['outsideCards'], 2)
        self.assertEqual([r['changed'] for r in day['rows']], [0]*5+[1, 2])
        self.assertEqual(day['rows'][6]['outsidePortrait'], 1)
        self.assertEqual(day['rows'][5]['box'], [110, 727, 345, 810])
        self.assertEqual(day['rows'][5]['seed'], 8)
        self.assertEqual(day['rows'][6]['over60'], 2)


if __name__ == '__main__':
    unittest.main()
