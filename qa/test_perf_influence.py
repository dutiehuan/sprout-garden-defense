import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

if __package__:
    from . import perf_influence as audit
else:
    import perf_influence as audit


def wave(*peaks):
    return [dict(raf=16*i, ms=8 if i in peaks else 1) for i in range(60)]


class InfluenceTests(unittest.TestCase):
    def test_intersection_keeps_ties_and_requires_every_run(self):
        blocks = [wave(0, 59), wave(0, 12, 59)]
        self.assertEqual(audit.common_peaks(blocks), [0, 59])
        self.assertEqual(audit.common_peaks(blocks + [wave(59)]), [59])
        self.assertEqual(audit.common_peaks(blocks + [wave(12)]), [])
        for bad in ([], [wave()[:-1]], [wave() + wave()]):
            with self.assertRaisesRegex(ValueError, "incomplete wave"):
                audit.common_peaks(bad)

    def test_omit_edges_not_vertices_and_never_bridge_runs(self):
        blocks = [wave(1), wave(2)]
        for i, n in ((None, 118), (0, 116), (59, 116), (1, 114)):
            result = audit.gaps(blocks, i)
            self.assertEqual((result["n"], result["over19"], result["p95"]), (n, 0, 16))
        blocks[0][0]["raf"] = blocks[0][1]["raf"]
        with self.assertRaisesRegex(ValueError, "invalid callback"):
            audit.gaps(blocks)

    def test_classify_by_start_work_and_strict_delay_cutoffs(self):
        block = wave(2)
        for i, delay in enumerate([19, 25, 26]):
            for f in block[i+1:]:
                f["raf"] += delay - 16
        # Rank 57/59 is the third-largest gap, exactly on the strict cutoff.
        self.assertEqual(audit.gaps([block]), dict(n=59, p95=19, over19=2, over25=1,
                                                    workP95=1, lightStarts=1))
        self.assertEqual(audit.gaps([block], 2)["over19"], 0)

    def test_exclude_one_crossing_from_all_pairs_and_recompute_rank(self):
        blocks = [wave(0) for _ in range(6)]
        ref = dict(n=24, rank=23, p95=8)
        result = audit.event_influence(blocks, [0, 1, 2, 59], 100, ref)
        self.assertEqual(result["excluded"][0], dict(frame=100, n=18, rank=18, p95=1))
        self.assertEqual(result["excluded"][-1], dict(frame=159, n=18, rank=18, p95=8))
        for indexes in ([0], [0, 0], [1, 0], [0, 60]):
            with self.assertRaisesRegex(ValueError, "crossing positions"):
                audit.event_influence(blocks, indexes, 100, ref)
        with self.assertRaisesRegex(ValueError, "rank mismatch"):
            audit.event_influence(blocks, [0, 1, 2, 59], 100, dict(ref, rank=24))

    def test_current_archive_and_saved_report_tampering(self):
        root = audit.diagnostics.continuity.current_archive()
        result = audit.audit(root)
        saved = audit.tail.read(root / "webkit-tail/audit.json")
        self.assertEqual(len(result["rows"]), 4)
        for row, paired in zip(result["rows"], saved["rows"]["repeat"], strict=True):
            for version in audit.BUILDS:
                data = row["webkit"][version]
                self.assertEqual((data["n"], data["workP95"], data["p95"]),
                                 (708, paired[version]["workP95"], paired[version]["p95"]))
                for peak in data["commonPeaks"]:
                    self.assertEqual(len(peak["work"]), 12)
                    self.assertIn(peak["withoutTouching"]["n"], (684, 696))
        text = audit.report(result)
        self.assertIn(result["current"], text)
        with TemporaryDirectory() as folder:
            out = Path(folder)
            (out / "influence.json").write_text(json.dumps(result), encoding="utf8")
            (out / "influence.md").write_text(text + "stale", encoding="utf8")
            with self.assertRaisesRegex(ValueError, "influence.md disagrees"):
                audit.review.verify_saved(out, result, "influence.md", text, "influence.json")
            (out / "influence.json").write_text("{}", encoding="utf8")
            with self.assertRaisesRegex(ValueError, "influence.json disagrees"):
                audit.review.verify_saved(out, result, "influence.md", text, "influence.json")


if __name__ == "__main__":
    unittest.main()
