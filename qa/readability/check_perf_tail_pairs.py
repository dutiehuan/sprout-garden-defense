"""Focused tests, outside the historical release's unittest discovery set."""
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

if __package__:
    from . import perf_tail_pairs as perf
else:
    import perf_tail_pairs as perf


def fake_sample():
    runs = []
    for i in range(6):
        for name in perf.VERSIONS if i % 2 == 0 else perf.VERSIONS[::-1]:
            frames = [dict(raf=j * 16 + (999 if j >= 60 else 0), ms=1) for j in range(120)]
            runs.append(dict(name=name, pair=i, viewport="844x390", frames=frames))
    return dict(order="previous-first", runs=runs, starts=[7171, 9131],
                crossings=[dict(i=60 + i) for i in (8, 16, 20, 32, 40, 48)])


class TestTailPairs(unittest.TestCase):
    def test_reject_reordered_pairs_and_missing_version(self):
        for field, value in (("pair", 1), ("name", "current"), ("pair", False)):
            raw = fake_sample()
            raw["runs"][0][field] = value
            with self.subTest(field=field, value=value), self.assertRaisesRegex(ValueError, "unpaired"):
                list(perf.edges(raw, "fixture"))

    def test_reject_dropped_frames_and_duplicate_crossings(self):
        raw = fake_sample()
        raw["runs"][0]["frames"].pop()
        with self.assertRaisesRegex(ValueError, "incomplete"):
            list(perf.edges(raw, "fixture"))
        raw = fake_sample()
        raw["crossings"][1] = raw["crossings"][0]
        with self.assertRaisesRegex(ValueError, "crossing"):
            list(perf.edges(raw, "fixture"))

    def test_reject_invalid_timing(self):
        for field, value in (("ms", float("nan")), ("ms", True), ("ms", -1), ("raf", 0)):
            raw = fake_sample()
            raw["runs"][0]["frames"][61][field] = value
            with self.subTest(field=field, value=value), self.assertRaises(ValueError):
                list(perf.edges(raw, "fixture"))

    def test_never_bridge_wave_or_run_boundaries(self):
        rows = list(perf.edges(fake_sample(), "fixture"))
        self.assertEqual(len(rows), 354)
        self.assertEqual({r["current"]["gap"] for r in rows}, {16})
        self.assertEqual([rows[i]["frame"] for i in (0, 58, 59, -1)], [9131, 9189, 9131, 9189])
        self.assertEqual((rows[0]["first"], rows[59]["first"]), perf.VERSIONS)

    def test_neighbor_median_excludes_crossings_and_wrapping(self):
        frames = [dict(ms=100)] * 60
        frames[1:3] = [dict(ms=1), dict(ms=2)]
        self.assertEqual(perf.event(frames, 0, [0]), dict(ms=100, local=1.5, neighbors=2, excess=98.5))
        self.assertEqual(perf.event(frames, 0, [0, 1])["local"], 2)
        with self.assertRaisesRegex(ValueError, "neighbors"):
            perf.event(frames, 0, [0, 1, 2])

    def test_strict_delay_and_inclusive_work_boundaries(self):
        rows = list(perf.edges(fake_sample(), "fixture"))[:4]
        for row, old, new in zip(rows, [19, 20, 19, 21], [19, 19, 25, 26]):
            row["previous"]["gap"] = old
            row["current"].update(gap=new, start=2, end=2)
        self.assertEqual(perf.interval_stats(rows), dict(n=4, p95=[21, 26], previousOnly=1,
                                                         currentOnly=1, both=1, neither=1))
        self.assertEqual(perf.work_stats(rows, "current")["lightOver25"], 1)
        self.assertTrue(all(map(perf.quiet, rows)))
        rows[0]["previous"]["start"] = 3
        rows[1]["current"]["end"] = 3
        rows[2]["crossingStart"] = True
        rows[3]["crossingEnd"] = True
        self.assertFalse(any(map(perf.quiet, rows)))

    def test_preserve_ceil_rank(self):
        self.assertEqual([perf.rank(i) for i in (16, 20, 24, 36)], [16, 19, 23, 35])
        with self.assertRaisesRegex(ValueError, "empty"):
            perf.p95([])

    def test_reject_changed_input(self):
        with TemporaryDirectory() as tmp:
            path = Path(tmp) / "influence.json"
            path.write_bytes(b"{}")
            with self.assertRaisesRegex(ValueError, "changed source"):
                perf.checked_bytes(path, perf.PINS["perf-audit/influence.json"])

    def test_reject_unrelated_output(self):
        with TemporaryDirectory() as tmp, patch.object(perf, "OUTPUT", Path(tmp)):
            with self.assertRaisesRegex(ValueError, "unsafe output"):
                perf.verify({}, write=True)
            self.assertFalse(list(Path(tmp).iterdir()))

    def test_archive_and_report_roundtrip(self):
        data = perf.audit()
        portrait, landscape = data["chromium"]
        self.assertEqual(portrait["full"]["p95"], [1.7, 2.6])
        self.assertEqual(landscape["full"]["p95"], [1.5, 2.1])
        self.assertEqual(len(portrait["omitTwo"]), 15)
        self.assertTrue(all(r["change"] > 0 for r in portrait["omitTwo"]))
        self.assertEqual([r["omit"] for r in landscape["omitTwo"] if r["change"] <= 0], [[3, 6]])
        web = data["webkit"]
        self.assertEqual(web["full"], dict(n=708, p95=[19, 21], previousOnly=27,
                                           currentOnly=58, both=6, neither=617))
        self.assertEqual(len(web["tails"]), 91)
        self.assertEqual(web["work"]["current"]["lightStarts"], 57)
        self.assertEqual(web["quiet"], dict(n=528, p95=[19, 20], previousOnly=18,
                                            currentOnly=40, both=2, neither=468))
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            out = root / "sprout-readability" / "perf"
            with patch.object(perf, "ROOT", root), patch.object(perf, "OUTPUT", out):
                perf.verify(data, write=True)
                perf.verify(data)
                for path in out.iterdir():
                    original = path.read_bytes()
                    path.write_bytes(b"stale")
                    with self.assertRaisesRegex(ValueError, "stale report"):
                        perf.verify(data, write=True)
                    self.assertEqual(path.read_bytes(), b"stale")
                    path.write_bytes(original)


if __name__ == "__main__":
    unittest.main()
