"""Tail metrics use captured callbacks, independent of the initial orchestration order."""
import os
import unittest
from copy import deepcopy
from pathlib import Path
from unittest.mock import patch

if __package__:
    from . import webkit_tail as tail
    from .current_archive import current_archive
else:
    import webkit_tail as tail
    from current_archive import current_archive


BASE = current_archive(override=os.environ.get("PERF_ARCHIVE", ""))


class CounterbalancedWebKit(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.raw = tail.read(BASE / "release-webkit/battle.json")
        cls.pair = tail.read(BASE / "pair.json")

    def verify(self, raw, **kwargs):
        return tail.PERF["audit_battle"](raw, self.pair["previous"], self.pair["current"],
                                         "webkit", crossing=True, **kwargs)

    def test_counterbalanced_order_checks_every_pair(self):
        data = deepcopy(self.raw)
        data["order"] = "previous-first"
        with self.assertRaisesRegex(ValueError, "pair order"):
            self.verify(data, expected_order=data["order"])
        runs = data["runs"]
        runs[::2], runs[1::2] = runs[1::2], runs[::2]
        rows = self.verify(data, expected_order=data["order"])
        with self.assertRaisesRegex(ValueError, "metadata"):
            self.verify(data)
        for row, source in zip(rows, self.verify(self.raw)):
            self.assertEqual(row["sensitivity"]["previousFirst"], source["sensitivity"]["currentFirst"])
            self.assertEqual(row["sensitivity"]["currentFirst"], source["sensitivity"]["previousFirst"])

    def test_unknown_schedule_is_rejected(self):
        with self.assertRaisesRegex(ValueError, "sampling order"):
            self.verify(self.raw, expected_order="unrecorded")

    def test_quantile_and_long_intervals_do_not_bridge_runs(self):
        runs = [[dict(raf=i * 25, ms=i) for i in range(60)],
                [dict(raf=5000 + i * 16, ms=i) for i in range(60)]]
        runs[1][-1]["raf"] += 11
        row = tail.distribution(runs)
        self.assertEqual((row["n"], row["p95"], row["p99"], row["maximum"]), (118, 25, 25, 27))
        self.assertEqual((row["over25ByPair"], row["maxBeforeLate"]), ([0, 1], 58))

    def test_pool_raw_gaps_not_p95s(self):
        # Five short runs and a run with five long intervals; pooled P95 is still 16.
        blocks = [[{"raf": 16*i + (20*min(i, 5) if j == 0 else 0), "ms": 2}
                   for i in range(60)] for j in range(6)]
        stats = tail.distribution(blocks)
        self.assertEqual((stats["p95"], stats["p99"], stats["over25"]), (16, 36, 5))
        self.assertEqual(stats["p95ByPair"], [36, 16, 16, 16, 16, 16])

    def test_archived_raw_data_round_trips_without_trimming(self):
        for row in self.verify(self.raw):
            rec = tail.compare([self.raw], row["viewport"], row["wave"])
            for name in tail.BUILDS:
                self.assertEqual(rec[name]["p95"], row[name]["gapP95"])
                self.assertEqual(rec[name]["over25ByPair"], row[name]["over25ByPair"])
                self.assertEqual(rec[name]["n"], 354)
            self.assertEqual(len(rec["leaveOneOut"]), 6)

    def test_reused_runs_cannot_count_as_new_evidence(self):
        reverse = deepcopy(self.raw)
        reverse["order"] = "previous-first"
        runs = reverse["runs"]
        runs[::2], runs[1::2] = runs[1::2], runs[::2]
        with patch.object(tail, "read", side_effect=[self.pair, self.raw, reverse, self.raw]), \
                patch.object(tail, "digest", side_effect=[self.pair["previous"], self.pair["current"],
                                                        self.pair["current"], "a", "b"]), \
                self.assertRaisesRegex(ValueError, "duplicate batch"):
            tail.audit(BASE)

    def test_single_copied_wave_with_offset(self):
        copy = tail.read(BASE / "webkit-tail/current-first/battle.json")
        self.assertEqual(tail.unique_windows(dict(a=self.raw, b=copy)), 96)
        wave = deepcopy(self.raw["runs"][6]["frames"][60:])
        for frame in wave:
            frame["raf"] += 100
        copy["runs"][-1]["frames"][:60] = wave
        with self.assertRaisesRegex(ValueError, "duplicate batch window"):
            tail.unique_windows(dict(a=self.raw, b=copy))

    def test_streak_resets_at_wave_boundary(self):
        blocks = [[dict(raf=t, ms=i) for i, t in enumerate(times)]
                  for times in [[0, 25, 51, 80], [120, 149, 174, 200]]]
        result = tail.distribution(blocks)
        self.assertEqual((result['longestStreak'], result['over25'], result['maxBeforeLate']), (2, 4, 2))
        self.assertEqual(tail.distribution([blocks[0][:2]])['longestStreak'], 0)

    def test_job_overlap_failure_and_missing_batch(self):
        lines = (BASE / "webkit-tail/jobs.log").read_text("utf-8-sig").splitlines()
        overlap = lines.copy()
        overlap[2] = "current-first start " + lines[0].split()[-1]
        for incorrect in (lines[:-1], overlap, [line.replace("exit 0", "exit 1") for line in lines]):
            with self.assertRaises(ValueError):
                tail.verify_jobs("\n".join(incorrect))

    def test_sampled_html_cannot_be_exchanged(self):
        read = Path.read_bytes
        def replace(path):
            if path.as_posix().endswith("current-first/current.html"):
                return read(path.with_name("previous.html"))
            return read(path)
        with patch.object(Path, "read_bytes", replace), self.assertRaisesRegex(ValueError, "sample page"):
            tail.verify_pages(BASE)


if __name__ == "__main__":
    unittest.main()
