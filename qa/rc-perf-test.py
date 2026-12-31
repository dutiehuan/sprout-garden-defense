"""Small adversarial checks for the candidate audit, no browser or archive required."""
import runpy
import unittest
from pathlib import Path

PERF = runpy.run_path(str(Path(__file__).with_name("rc-perf.py")))


def series(begin, step=19, work=1):
    return [dict(ms=work, raf=begin + i*step) for i in range(60)]


class CandidateTiming(unittest.TestCase):
    def test_gap_boundaries(self):
        first, second = series(0), series(100000)
        first[-1]["raf"] += 6
        second[-1]["raf"] += 15
        row = PERF["summarize"]([first, second], {0, 8, 24, 29})
        self.assertEqual(row["intervals"], 118)
        self.assertEqual(row["maxGap"], 34)
        self.assertEqual(row["totals"]["19"], dict(count=2, excess=21))
        self.assertEqual(row["totals"]["25"], dict(count=1, excess=9))
        self.assertEqual(row["totals"]["33"], dict(count=1, excess=1))

    def test_price_changes_are_local_to_each_wave(self):
        previous, current = series(0) + series(2000), series(0) + series(2000)
        previous[8]["ms"], previous[68]["ms"], current[68]["ms"] = 50, 7, 1
        records = dict(crossings=[dict(i=0), dict(i=68)], runs=[
            dict(name="previous", frames=previous, viewport="844x390"),
            dict(name="current", frames=current, viewport="844x390")])
        row = PERF["row"]("test", [records], "844x390", 4)
        self.assertEqual(row["previous"]["crossingP95"], 7)
        self.assertEqual(row["current"]["crossingP95"], 1)
        self.assertEqual(row["previous"]["p95"], 1)
        self.assertEqual(row["workByPair"]["median"], 0)

    def test_pooled_quantiles_and_pair_order(self):
        runs = [dict(name=name, frames=series(0, step, step/10), viewport="390x844")
                for name, step in (("current", 10), ("previous", 20),
                                   ("previous", 10), ("current", 50))]
        row = PERF["row"]("test", [dict(crossings=[dict(i=0)], runs=runs)], "390x844", 3)
        self.assertEqual(row["workByPair"]["delta"], [-1, 4])
        self.assertEqual(row["workByPair"]["median"], 1.5)
        self.assertEqual(row["current"]["p95"], 5)
        self.assertEqual(row["gapByPair"]["delta"], [-10, 40])
        self.assertEqual(row["leaveOnePairOut"]["gapP95"], [40, -10])
        self.assertEqual(row["leaveOnePairOut"]["crossingP95"], [4, -1])

    def test_duplicate_with_different_clock(self):
        def data(offset):
            return dict(runs=[dict(viewport="844x390", name="current", pair=0,
                                   frames=series(offset) + series(offset+2000, 20))])
        with self.assertRaisesRegex(ValueError, "duplicate"):
            PERF["unique_windows"]({"a": data(0), "b": data(1000)})

    def test_partial_replay(self):
        with self.assertRaisesRegex(ValueError, "wave boundaries"):
            PERF["summarize"]([series(0)[:-1]], {0})


if __name__ == "__main__":
    unittest.main()
