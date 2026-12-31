"""Synthetic controls for the offline audit, independent of the local archive."""
import unittest
import json
import tempfile
from pathlib import Path

from PIL import Image

if __package__:
    from . import arena_audit as audit
else:
    import arena_audit as audit


def event(kind, pointer, seat=None):
    return dict(type='pointer' + kind, id=pointer, trusted=True, seat=seat)


class TouchTests(unittest.TestCase):
    def setUp(self):
        self.events = [event('down', 5, '0'), event('down', 6, '1'), event('up', 6), event('up', 5)]

    def test_reverse_release(self):
        self.assertEqual(audit.contacts(self.events, [[0, 1]], True), 2)

    def test_pointer_reuse_after_release(self):
        taps = [event('down', 0, '0'), event('up', 0), event('down', 0, '1'), event('up', 0)]
        self.assertEqual(audit.contacts(taps, [[0, 1]], False), 2)
        with self.assertRaisesRegex(ValueError, 'sequence'):
            audit.contacts(taps, [[0, 1]], True)

    def test_wrong_seat(self):
        self.events[0]['seat'] = '1'
        with self.assertRaisesRegex(ValueError, 'wrong seat'):
            audit.contacts(self.events, [[0, 1]], True)

    def test_duplicate_or_orphan_pointer(self):
        for i, pattern in [(1, 'duplicate active'), (2, 'unpaired')]:
            with self.subTest(event=i):
                events = self.events.copy()
                events[i] = dict(events[i], id=5)
                with self.assertRaisesRegex(ValueError, pattern):
                    audit.contacts(events, [[0, 1]], True)

    def test_cancel_is_required_after_rotation(self):
        with self.assertRaisesRegex(ValueError, 'sequence'):
            audit.contacts(self.events, [[0, 1]], True, True)
        for item in self.events[2:]:
            item['type'] = 'pointercancel'
        self.assertEqual(audit.contacts(self.events, [[0, 1]], True, True), 2)

    def test_untrusted_or_missing_end(self):
        with self.assertRaisesRegex(ValueError, 'event count'):
            audit.contacts(self.events[:-1], [[0, 1]], True)
        self.events[3]['trusted'] = False
        with self.assertRaisesRegex(ValueError, 'sequence'):
            audit.contacts(self.events, [[0, 1]], True)


class EvidenceTests(unittest.TestCase):
    def test_conflicting_or_missing_job_records(self):
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp)
            (base / 'arena.done').write_text('ABC')
            jobs = base / 'tasks.log'
            jobs.write_text('arena 0\narena-extra 1\n')
            audit.verify_groups(base, 'abc', ['arena'])
            for rows in ['arena 0\narena 1', 'arena 1\narena 0', 'arena 0\narena 0', 'arena-extra 0', '']:
                jobs.write_text(rows)
                with self.subTest(rows=rows), self.assertRaisesRegex(ValueError, 'arena'):
                    audit.verify_groups(base, 'abc', ['arena'])

    def test_old_build_or_wrong_browser(self):
        for key in ('sha', 'sha256'):
            r = {key: 'current', 'engine': 'webkit'}
            audit.validate_record(r, 'webkit', 'current', 'fixture')
            with self.assertRaisesRegex(ValueError, 'wrong build'):
                audit.validate_record(r, 'webkit', 'previous', 'fixture')
            with self.assertRaisesRegex(ValueError, 'engine'):
                audit.validate_record(r, 'chromium', 'current', 'fixture')

    def test_avatar_threshold_and_restore(self):
        black = Image.new('RGB', (4, 4))
        avatar = Image.new('RGB', (4, 4), (19, 20, 0))
        restored = avatar.copy()
        restored.putpixel((0, 0), (0, 0, 0))
        self.assertEqual(audit.pixels(avatar, black, restored),
                         dict(width=4, height=4, changed=15, rows=4, drift=1))
        restored.putpixel((1, 0), (0, 0, 0))
        with self.assertRaisesRegex(ValueError, 'drift'):
            audit.pixels(avatar, black, restored)
        dim = Image.new('RGB', (4, 4), (19, 19, 19))
        with self.assertRaisesRegex(ValueError, 'invisible'):
            audit.pixels(dim, black, dim)

    def test_half_pixel_change_and_missed_paint(self):
        rows = []
        captions = ['下一波 00:05', '末波 00:04', '末波 00:04', '末波 00:03', '末波 00:02',
                    '末波 00:01', '末波 00:01', '最后一波', '最后一波', '最后一波']
        for i, (w, h, insets, ticks, r, c, mode) in enumerate(audit.TURNS):
            l, t, right, bottom = insets
            wave = 3 if i < 7 else 4
            titles = [f'第 {wave} / 4 波', '击退 0 / 97', captions[i]]
            rows.append(dict(width=w, height=h, insets=insets[:], ticks=ticks, row=r, col=c, actual=mode,
                             safe=[l, t, w-l-right, h-t-bottom], draws=i+1, cells=[[r, c]], pick=None, panel='',
                             tap=dict(trusted=True, type='touch', primary=True), wave=wave, index=wave+59,
                             until=(246-ticks)/60, warning=i > 0, visiblePixels=[3, 3, 3],
                             labels=[dict(value=v, bounds=[l+1, t+1, l+10, t+10], painted=3, covered=0,
                                          gapCss=1) for v in titles],
                             composite=[dict(visible=3, expected=3, missing=0) for _ in titles]))
        partial = [dict(expected=3, visible=2, missing=1)] + rows[0]['composite'][1:]
        data = dict(complete=True, errors=[], dpr=3, rows=rows, partialControl=partial,
                    domControl=[0]*3, control=[{}, {}, dict(painted=3, covered=3)])
        self.assertEqual(audit.wave(data, 3), (1, 90))
        for i, key, value, cause in [(4, 'insets', [12, 15, 29, 35], 'viewport'), (3, 'draws', 3, 'stale'),
                                     (7, 'wave', 3, 'wave change'), (8, 'cells', [[7, 1]], 'first touch'),
                                     (9, 'visiblePixels', [2, 3, 3], 'occluded')]:
            with self.subTest(key=key), self.assertRaisesRegex(ValueError, cause):
                mutated = rows.copy()
                mutated[i] = dict(mutated[i], **{key: value})
                audit.wave(dict(data, rows=mutated), 3)


class RotationTests(unittest.TestCase):
    """Mutate archived frames in memory, leaving the browser pass flags intact."""

    def read(self, engine='chromium'):
        path = audit.archive() / 'arena-followup' / 'rotation' / (engine + '.json')
        return json.loads(path.read_text(encoding='utf-8'))['cases']

    def test_both_engines(self):
        for engine in ('chromium', 'webkit'):
            self.assertEqual(audit.rotations(self.read(engine), engine == 'chromium'), (36, 14))

    def test_wrong_viewport_or_frame_order_with_correct_turn_count(self):
        for fault in ('viewport', 'order', 'offscreen'):
            with self.subTest(fault=fault), self.assertRaises(ValueError):
                cases = self.read()
                frames = cases[0]['frames']
                if fault == 'viewport':
                    for f in frames:
                        if f['viewport'] == [390, 401]:
                            f['viewport'] = [390, 844]
                elif fault == 'order':
                    frames[0], frames[1] = frames[1], frames[0]
                else:
                    frames[1]['crystalX'] = 900
                audit.rotations(cases, True)

    def test_wrong_skill_or_answer(self):
        for key, value in [('damage', 27), ('answer', 0), ('rng', .8), ('fullscreen', False)]:
            with self.subTest(key=key), self.assertRaises(ValueError):
                cases = self.read()
                cases[0][key] = value
                audit.rotations(cases, True)

    def test_misrouted_lock_score_heal_or_target(self):
        for name, seat, field, value in (
            ('windup', 3, 'target', False), ('first-press', 0, 'right', 1),
            ('split-lock', 0, 'locked', 3), ('split-lock', 1, 'score', 602),
            ('split-lock', 1, 'wrong', -1), ('split-lock', 0, 'hp', [201, 201]),
            ('before-impact', 1, 'streak', True), ('ready', 0, 'locked', 3),
        ):
            with self.subTest(name=name, seat=seat, field=field), self.assertRaises(ValueError):
                cases = self.read('webkit')
                frame = next(f for f in cases[0]['frames'] if f['name'] == name)
                frame['players'][seat][field] = value
                audit.rotations(cases, False)

    def test_double_hit_or_shifted_combo_after_final_rotation(self):
        for fault in ('double', 'combo'):
            with self.subTest(fault=fault), self.assertRaises(ValueError):
                cases = self.read()
                for frame in cases[2]['frames'][-2:]:
                    if fault == 'double':
                        frame['boss'] -= 244
                    else:
                        frame['players'][1]['score'] -= 305
                        frame['players'][0]['score'] += 305
                audit.rotations(cases, True)


class HeldTests(unittest.TestCase):
    """Change only in-memory copies of the browser-clock evidence."""

    def read(self, engine='chromium'):
        path = audit.archive() / 'arena-followup' / (engine + '.json')
        return json.loads(path.read_text(encoding='utf-8'))

    def test_live_records(self):
        for engine in ('chromium', 'webkit'):
            self.assertEqual(audit.held(self.read(engine), engine == 'chromium'), 12)

    def test_wrong_seat_or_stale_safe_area(self):
        for seat, field, value in ((0, 'x', 20), (0, 'id', True), (2, 'y', 200), (2, 'y', 390)):
            with self.subTest(seat=seat, field=field, value=value), self.assertRaises(ValueError):
                data = self.read()
                sample = data['samples'][0 if field == 'x' else 3]
                sample['targets'][seat][field] = value
                audit.held(data, True)

    def test_held_timing_and_replacement(self):
        for stage, key, value in ((3, 'width', 852), (1, 'time', 0), (3, 'feedback', 0),
                                  (5, 'replacements', [1, 2, 1, 1]), (16, 'hp', [1]*4)):
            with self.subTest(stage=stage), self.assertRaises(ValueError):
                data = self.read()
                data['samples'][stage][key] = value
                audit.held(data, True)

    def test_skill_observer_matches_frames(self):
        for i, key, value in ((0, 'text', ''), (1, 'time', 0), (2, 'targets', 1),
                              (2, 'visible', False), (3, 'hp', [1]*4), (3, 'width', 321)):
            with self.subTest(i=i, key=key), self.assertRaises(ValueError):
                data = self.read('webkit')
                data['events']['skills'][i][key] = value
                audit.held(data, False)

    def test_touch_window_and_patrol(self):
        for fault in ('peak', 'late', 'stationary', 'missing skill'):
            with self.subTest(fault=fault), self.assertRaises(ValueError):
                data = self.read()
                if fault == 'peak':
                    data['events']['peak'] = 1
                elif fault == 'late':
                    data['events']['inputs'][-1]['time'] = data['samples'][-1]['time']
                elif fault == 'stationary':
                    data['samples'][1]['x'] = data['samples'][0]['x']
                else:
                    data['events']['skills'].pop()
                audit.held(data, True)


class InterruptionTests(unittest.TestCase):
    def read(self, name='chromium'):
        path = audit.archive() / 'interruption'
        return json.loads((path / (name + '.json')).read_text(encoding='utf-8'))

    def test_recorded_volley(self):
        for engine in ('chromium', 'webkit'):
            skill, n = audit.interruption(self.read(engine), engine == 'chromium')
            self.assertIn(skill, audit.DAMAGE)
            self.assertEqual(n, 8)

    def test_mismatched_cancellation(self):
        data = self.read()
        data['observations'][-1]['inputs'][4]['id'] = 999
        with self.assertRaisesRegex(ValueError, 'unpaired'):
            audit.interruption(data, True)

    def test_hidden_drift(self):
        for field in ('clock', 'score', 'question', 'warning'):
            with self.subTest(field=field), self.assertRaises(ValueError):
                data = self.read()
                rotated = data['observations'][2]
                if field == 'clock':
                    rotated['contexts'][0]['time'] += .001
                elif field == 'score':
                    rotated['status']['score'][0] = '99999'
                elif field == 'question':
                    rotated['swaps'][0] += 1
                else:
                    rotated['warningInside'] = False
                audit.interruption(data, True)

    def test_double_impact(self):
        data = self.read('webkit')
        rows = data['observations']
        rows[5]['status']['hp'][2] -= audit.DAMAGE[rows[1]['status']['warning']]
        with self.assertRaisesRegex(ValueError, 'skill damage'):
            audit.interruption(data, False)


if __name__ == '__main__':
    unittest.main()
