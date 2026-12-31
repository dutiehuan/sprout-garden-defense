"""Boundary cases and checks against both archived sampling sessions."""
import unittest
from unittest.mock import patch

if __package__:
    from . import perf_continuity as audit
else:
    import perf_continuity as audit


class Continuity(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.folder = audit.current_archive()
        cls.prior = audit.archive_for_hash(audit.tail.read(cls.folder / "pair.json")["previous"])

    def test_bins_count_25_once_and_do_not_cross_blocks(self):
        blocks = [[dict(raf=t) for t in times] for times in ((0, 19, 39, 64), (1000, 1026))]
        self.assertEqual(audit.intervals(blocks), dict(n=4, p95=26, p99=26, middle=2, late=1))

    def test_wave_slice_pair_exclusion_and_rank(self):
        sample = dict(crossings=[dict(i=i) for i in (59, 60, 119)], starts=[7171, 9131])
        blocks = [[dict(ms=v)] + [dict(ms=99)] * 58 + [dict(ms=v+1)] for v in (1, 5, 12)]
        with patch.object(audit.tail, "blocks", return_value=blocks):
            row = audit.crossing_times(sample, "390x844", 4, "current")
        self.assertEqual((row["n"], row["frames"], row["p95"]), (6, [9131, 9190], 13))
        self.assertEqual(row["withoutPair"], [13, 13, 6])

    def test_old_archive_not_accepted_as_live_or_its_own_baseline(self):
        with self.assertRaisesRegex(ValueError, "HTML mismatch"):
            audit.tail.audit(self.prior)
        with self.assertRaisesRegex(ValueError, "baseline"):
            audit.tail.audit(self.prior, baseline_of=self.prior)
        with self.assertRaisesRegex(ValueError, "baseline"):
            audit.tail.audit(self.folder, baseline_of=self.folder)

    def test_reject_clock_strategy_build_and_scenario_drift(self):
        old, new = [audit.tail.read(f / "release-webkit/battle.json") for f in (self.prior, self.folder)]
        for key in ("states", "sizes", "version", "order", "starts", "dpr", "scenario", "crossings"):
            with self.subTest(key=key), self.assertRaisesRegex(ValueError, key):
                audit.verify_continuity(old, dict(new, **{key: None}))
        with self.assertRaisesRegex(ValueError, "unrelated pages"):
            audit.verify_continuity(old, old)

    def test_same_html_in_different_roles_uses_different_raw_runs(self):
        result = audit.audit(self.folder)
        self.assertEqual(result["windows"], 640)
        self.assertEqual(len(result["rows"]), 4)
        for base, folder, key in [("old", self.prior, "current"), ("new", self.folder, "previous")]:
            raw = audit.tail.read(folder / "webkit-tail/audit.json")
            self.assertEqual(raw[key], result["previous"])
            label = base + ("Candidate" if key == "current" else "Baseline")
            for row, ref in zip(result["rows"], raw["rows"]["repeat"], strict=True):
                item = row[label]
                self.assertEqual(item["repeat"]["n"], 708)
                self.assertEqual(item["original"]["n"], 354)
                self.assertEqual(item["repeat"]["p95"], ref[key]["p95"])
                self.assertEqual(item["repeat"]["late"], ref[key]["over25"])
                self.assertEqual(item["chromium"]["n"], 24 if row["wave"] == 3 else 36)
                self.assertEqual(len(row["crossingDeltaWithoutPair"]), 6)
        self.assertIn(result["previous"], audit.report(result))
