"""Synthetic callback pairs. Never starts the game or launches a browser."""
import unittest

from rc_tail import batch, check_transition, compare, crossing_profile, markdown_r2


def series(gaps=None, work=None):
    rows = []
    stamp = 10
    for i in range(60):
        rows.append(dict(raf=stamp, ms=(work or {}).get(i, 1)))
        stamp += (gaps or {}).get(i, 19)
    return rows


class TailPair(unittest.TestCase):
    def test_starting_frame_and_strict_limits(self):
        row = compare(series(), series({0: 19, 1: 20, 57: 25, 58: 26}, {1: 3, 2: 4}), 37)
        self.assertEqual(row['current']['lateStarts'], [9132, 9188, 9189])
        self.assertEqual(row['current']['shortStart'], 2)
        self.assertEqual(row['current']['over25'], 1)
        self.assertEqual(row['delta'], 14)

    def test_match_same_frame_not_adjacent(self):
        row = compare(series({3: 25, 44: 30}), series({4: 25, 44: 22}), 37)
        self.assertEqual(row['sameLateStarts'], [9175])
        self.assertEqual(row['delta'], -8)

    def test_exclude_only_peak_neighbors(self):
        row = compare(series(), series({35: 21, 36: 22, 37: 23, 38: 24}), 37)
        self.assertEqual(row['current']['nearGaps'], [22, 23])
        self.assertEqual(row['current']['nearExcess'], 7)
        self.assertEqual(row['current']['excess'], 14)

    def test_peak_ties_and_last_frame(self):
        row = compare(series(work={37: 6, 59: 6}), series(work={37: 8}), 37)
        self.assertFalse(row['previous']['uniquePeak'])
        self.assertTrue(row['current']['uniquePeak'])

    def test_clock_restart(self):
        with self.assertRaisesRegex(ValueError, 'callback order'):
            compare(series({4: 0}), series(), 37)

    def test_incomplete_wave(self):
        with self.assertRaisesRegex(ValueError, 'one complete wave'):
            compare(series()[:-1], series(), 37)


def scenario():
    runs = [dict(name=name, viewport='844x390', frames=series(work={0: 40}) +
                 series({36: 22, 38: 25} if name == 'current' else {},
                        {0: 3, 8: 2 if name == 'previous' else 5, 23: 50}))
            for _ in range(6) for name in ('previous', 'current')]
    return dict(crossings=[dict(i=i) for i in (0, 8, 60, 68)], runs=runs)


def cache_trace():
    hit = dict(frame=9168, slot=32, type=38, age=.3, previous=7, earlier=7)
    previous = dict(target=[dict(hit, miss=True, added=1)],
                    changes=[dict(frame=i, added=1) for i in [7147]*5 + [9107]*2 + [9168]])
    current = dict(target=[dict(hit, miss=False, added=0)],
                   changes=[dict(frame=7147, earlier=0, cached=45, added=45)])
    return previous, current


class RevisionTail(unittest.TestCase):
    def test_remove_same_slot_in_all_six_pairs(self):
        row = crossing_profile(scenario(), '844x390', 4)
        self.assertEqual(row['frames'], [9131, 9139])
        self.assertEqual(row['previous']['p95'], 3)
        self.assertEqual(row['current']['p95'], 5)
        self.assertEqual(row['deltaWithoutSlot'], [3, 0])
        self.assertEqual(row['current']['msBySlot'], [[3]*6, [5]*6])

    def test_no_partial_pairs(self):
        d = scenario()
        d['runs'].pop()
        with self.assertRaisesRegex(ValueError, 'missing crossing samples'):
            crossing_profile(d, '844x390', 4)

    def test_r2_rejects_runtime_bed_rewrite(self):
        a, b = cache_trace()
        check_transition(a, b)
        b['target'][0]['added'] = 1
        with self.assertRaisesRegex(ValueError, 'cache transition'):
            check_transition(a, b)

    def test_cache_prebuilt_before_any_read(self):
        for field, bad in [('earlier', 1), ('cached', 44), ('frame', 7171)]:
            with self.subTest(field=field):
                a, b = cache_trace()
                b['changes'][0][field] = bad
                with self.assertRaisesRegex(ValueError, 'atlas'):
                    check_transition(a, b)

    def test_r2_report_uses_actual_direction_and_excludes_neighbors(self):
        d = scenario()
        batches = [batch(dict(d, order=order), 37) for order in ('previous-first', 'current-first')]
        for result in batches:
            self.assertEqual(result['total']['current']['restCount'], 342)
            self.assertEqual(result['total']['current']['uniquePeak'], 0)
        report = markdown_r2(dict(windows=144, crossings=[crossing_profile(d, '844x390', 4)], batches=batches))
        self.assertEqual(report.count('总超额差 +54，移除邻接后为 +36'), 2)
        self.assertNotIn('反向', report)
        self.assertIn('--r2', report)


if __name__ == "__main__":
    unittest.main()
