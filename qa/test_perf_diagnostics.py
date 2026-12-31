import unittest

if __package__:
    from . import perf_diagnostics as audit
else:
    import perf_diagnostics as audit


class CrossingTests(unittest.TestCase):
    def setUp(self):
        self.blocks = [[dict(raf=17*i, ms=2 if i in (0, 59) else 1) for i in range(60)]
                       for _ in range(6)]
        self.ref = dict(measurements=[[2, 2] for _ in self.blocks], frames=[100, 159], n=12, p95=2)

    def test_ties_do_not_read_neighboring_waves(self):
        info = audit.crossing_details(self.blocks, [0, 59], 100, self.ref)
        self.assertEqual(info["otherN"], 348)
        self.assertEqual(info["otherP95"], 1)
        self.assertEqual(len(info["peaks"]), 12)
        self.assertEqual(info["peaks"][0], dict(pair=1, frame=100, ms=2, before=None, after=1, gap=17))
        self.assertEqual(info["peaks"][-1], dict(pair=6, frame=159, ms=2, before=1, after=None, gap=None))

    def test_reject_bad_rank_repeated_event_and_reordered_matrix(self):
        for events, ref in (([0, 59], dict(self.ref, p95=1)), ([0, 0], self.ref),
                            ([0, 59], dict(self.ref, frames=[159, 100]))):
            with self.subTest(events=events, ref=ref), self.assertRaises(ValueError):
                audit.crossing_details(self.blocks, events, 100, ref)
        self.blocks[2][0]["ms"] = 1
        with self.assertRaisesRegex(ValueError, "matrix"):
            audit.crossing_details(self.blocks, [0, 59], 100, self.ref)

    def test_delta_preserves_pair_order(self):
        a, b = [dict(frames=[100], measurements=[[v] for v in values])
                for values in ([1, 2, 3, 4, 5, 6], [4, 2, 3, 1, 6, 5])]
        event = dict(before=50, after=75, slots=[3])
        row, = audit.event_rows((a, b), [event])
        self.assertEqual(row["deltas"], [3, 0, 0, -3, 1, -1])
        self.assertEqual((row["lower"], row["equal"], row["higher"]), (2, 2, 2))
        with self.assertRaisesRegex(ValueError, "unpaired"):
            audit.event_rows((a, dict(b, frames=[101])), [event])


class IntervalTests(unittest.TestCase):
    def test_clusters_and_double_gap_boundaries(self):
        windows = [[(19, True, 1), (19, False, 2), (25, True, 3)],
                   [(26, True, 1), (18, False, 2), (21, False, 3), (20, True, 4), (23, True, 5)]]
        result = audit.cadence(windows)
        self.assertEqual(result, dict(n=8, p95=26, p99=26, middle=4, late=1,
                                      afterCrossing=5, middleCrossing=3,
                                      consecutive=3, longest=3, spans=6,
                                      spanP95=44, spanP99=44, over38=5))

    def test_no_delay_no_cluster_and_bad_clock(self):
        gaps = [[(16, False, 1), (16, True, 2)]]
        row = audit.cadence(gaps)
        self.assertEqual((row["longest"], row["consecutive"], row["spanP95"]), (0, 0, 32))
        with self.assertRaisesRegex(ValueError, "invalid callback"):
            audit.cadence([[(0, True, 1), *gaps[0]]])

    def test_current_archive_counts_and_independent_totals(self):
        folder = audit.continuity.current_archive()
        result = audit.audit(folder)
        raw = audit.tail.read(folder/"release-chromium/battle.json")
        self.assertEqual(len(result["rows"]), 4)
        for row in result["rows"]:
            for version in audit.BUILDS:
                expected, = [r for r in raw["summary"] if r["viewport"] == row["viewport"]
                             and r["first"] == raw["starts"][row["wave"]-3] and r["name"] == version]
                work = row["chromium"][version]
                self.assertEqual(work["p95"], expected["crossing"]["p95"])
                self.assertEqual(work["p50"], expected["crossing"]["median"])
                self.assertEqual(work["otherP95"], expected["steady"]["p95"])
                self.assertEqual(work["rank"], work["n"]-1)
                combined = row["webkit"]["repeat"][version]
                self.assertEqual((combined["n"], combined["spans"]), (708, 696))
                self.assertEqual(combined["afterCrossing"], 12*len(row["events"]))
        self.assertIn(result["current"], audit.report(result))


if __name__ == "__main__":
    unittest.main()
