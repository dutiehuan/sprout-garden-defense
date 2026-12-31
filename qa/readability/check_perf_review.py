"""Checks for release-only timing decomposition and report integrity."""
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

if __package__:
    from . import perf_review as review
else:
    import perf_review as review


class TestReview(unittest.TestCase):
    def test_grid_checks_and_float_noise(self):
        self.assertEqual(review.ticks(1.299999998), 13)
        for value in (1.35, True, -1, float("nan"), float("inf")):
            with self.subTest(value=value), self.assertRaises(ValueError):
                review.ticks(value)

    def test_strict_threshold_and_rank(self):
        self.assertEqual(review.split([18, 19, 19, 22], 19),
                         dict(n=4, p95=22, over=1, capped=75, excess=3, total=78))
        self.assertEqual(review.split([0.1] * 19 + [0.2], 0.1)["p95"], 0.1)
        with self.assertRaises(ValueError):
            review.split([], 19)

    def test_signed_deltas_preserve_total(self):
        rows = [dict(previous={"x": a}, current={"x": b}) for a, b in [(1.9, 0.9), (1.7, 2.3)]]
        self.assertEqual(review.compare(rows, "x", 1.7)["delta"],
                         dict(p95=0.4, total=-0.4, capped=-0.8, excess=0.4))

    def test_reject_missing_duplicate_or_mixed_frames(self):
        for key, value in (("frame", 1), ("first", "current"), ("pair", 4)):
            rows = [dict(pair=i, frame=f, first="previous", previous={"x": 1}, current={"x": 2})
                    for i in range(1, 7) for f in (1, 2)]
            rows[1][key] = value
            with self.subTest(key=key), self.assertRaisesRegex(ValueError, "paired frames"):
                review.per_pair(rows, "x", 1, [1, 2])
        with self.assertRaisesRegex(ValueError, "incomplete batch"):
            review.per_pair(rows[:-1], "x", 1, [1, 2])

    def test_reject_changed_input(self):
        with TemporaryDirectory() as tmp, patch.object(review.source, "OUTPUT", Path(tmp)):
            (Path(tmp) / "tail-pairs.json").write_bytes(b"{}")
            with self.assertRaisesRegex(ValueError, "changed source"):
                review.audit()

    def test_release_crossing_totals_and_positions(self):
        portrait, landscape = review.audit()["chromium"]
        self.assertEqual(portrait["pooled"]["delta"], dict(p95=0.9, capped=-0.9, excess=2.8, total=1.9))
        self.assertEqual(landscape["pooled"]["delta"], dict(p95=0.6, capped=0.6, excess=1.7, total=2.3))
        self.assertEqual(portrait["overByFrame"]["current"], [[7171, 4], [7179, 1]])
        for item, count in ((portrait, 3), (landscape, 4)):
            self.assertEqual(sum(r["delta"]["total"] > 0 for r in item["pairs"]), count)
            self.assertEqual(len(item["pairs"]), 6)
            for version in review.VERSIONS:
                self.assertEqual(sum(review.ticks(r[version]["total"]) for r in item["pairs"]),
                                 review.ticks(item["pooled"][version]["total"]))

    def test_span_batch_order_and_threshold_sensitivity(self):
        web = review.audit()["webkit"]
        self.assertEqual(web["pooled"]["delta"], dict(p95=2, capped=389, excess=55, total=444))
        self.assertEqual([b["pooled"]["delta"]["excess"] for b in web["batches"]], [77, -22])
        self.assertEqual([b["pooled"]["delta"]["total"] for b in web["batches"]], [422, 22])
        for b, first in zip(web["batches"], review.VERSIONS):
            self.assertEqual(b["pairs"][0]["first"], first)
            for version in review.VERSIONS:
                self.assertEqual([r[version]["n"] for r in b["pairs"]], [59] * 6)
        self.assertEqual([s["delta"]["excess"] for s in web["sensitivity"]], [111, 24, 8, -16])
        self.assertTrue(all(s["delta"]["total"] == 444 for s in web["sensitivity"]))

    def test_report_exclusive_write_and_no_default_create(self):
        data = review.audit()
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            out = root / "sprout-readability" / "perf"
            out.mkdir(parents=True)
            with patch.object(review.source, "ROOT", root), patch.object(review.source, "OUTPUT", out):
                with self.assertRaises(FileNotFoundError):
                    review.verify(data)
                self.assertEqual(list(out.iterdir()), [])
                review.verify(data, write=True)
                review.verify(data)
                self.assertEqual(json.loads((out / "review.json").read_bytes()), data)
                for name in ("review.md", "review.json"):
                    path = out / name
                    original = path.read_bytes()
                    path.write_bytes(b"stale")
                    with self.assertRaisesRegex(ValueError, "stale report"):
                        review.verify(data, write=True)
                    self.assertEqual(path.read_bytes(), b"stale")
                    path.write_bytes(original)

    def test_reject_wrong_output(self):
        with TemporaryDirectory() as tmp, patch.object(review.source, "OUTPUT", Path(tmp)):
            with self.assertRaisesRegex(ValueError, "unsafe output"):
                review.verify({}, write=True)
            self.assertFalse(list(Path(tmp).iterdir()))


if __name__ == "__main__":
    unittest.main()
