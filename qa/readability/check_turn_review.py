"""Check failed trials as well as the last trial. No collector entry points."""
import copy
import json
import unittest

import turn_review as t


def read(kind, engine="chromium"):
    return json.loads((t.OUT / f"{engine}-{kind}.json").read_bytes())


class TurnReview(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.result = t.run()
        cls.pool = t.reading.bank()
        cls.cross = read("cross")

    def test_page_identity(self):
        self.assertEqual(len(set(t.pages().values())), 5)
        d = dict(self.cross, page=t.PAGES["settle"][1])
        with self.assertRaisesRegex(ValueError, "provenance"):
            t.origin(d, "chromium", "cross")

    def test_missing_helper(self):
        d = read("threshold")
        del d["inputs"]["qa/readability/inset.cjs"]
        with self.assertRaisesRegex(ValueError, "provenance"):
            t.origin(d, "chromium", "threshold")

    def test_inset_boundary(self):
        for g in self.result["engines"].values():
            c = g["captures"]
            self.assertEqual([r["gap"] for r in c["fine"]["rows"]], [.03125, 0, -.03125])
            self.assertEqual(c["base"]["minGap"], -13.65625)
            self.assertEqual(c["base"]["affected"]["frame1"], 2)
            self.assertEqual(c["guard"]["affected"]["frame3"], 3)
            self.assertEqual(c["threshold"]["minGap"], .84375)
            self.assertEqual(c["threshold"]["replay"], 1140)
            self.assertTrue(all(not r["issues"] for r in c["threshold"]["rows"][:17]))
            self.assertEqual(c["threshold"]["affected"]["sync"], 1)
            self.assertEqual(c["threshold"]["affected"]["frame1"], 0)

    def test_intermediate_failures_retained(self):
        a, b = (self.result["engines"][e]["captures"] for e in t.reading.ENGINES)
        self.assertEqual(a["inset"]["minTitle"], 10)
        self.assertEqual(a["settle"]["affected"]["frame1"], 0)
        self.assertIn("frame1", b["settle"]["rows"][3]["issues"])
        for c in (a, b):
            for k in ("inset", "settle"):
                self.assertEqual(c[k]["ink"][0]["inkHeight"], 24)

    def test_missing_point(self):
        d = read("fine")
        d["rows"].pop()
        with self.assertRaisesRegex(ValueError, "turn plan"):
            t.turns(d, "fine", True)

    def test_out_of_order(self):
        d = read("fine")
        s = d["rows"][0]["snapshots"]
        s[2], s[3] = s[3], s[2]
        with self.assertRaisesRegex(ValueError, "phase sequence"):
            t.turns(d, "fine", True)

    def test_replay_ownership(self):
        d = read("fine")
        d["rows"][0]["replay"][-1][0] = 0
        with self.assertRaisesRegex(ValueError, "old point"):
            t.turns(d, "fine", True)

    def test_missing_range_warning(self):
        d = read("base")
        d["rows"][1]["snapshots"][1]["issues"] = []
        with self.assertRaisesRegex(ValueError, "range discrepancy"):
            t.turns(d, "base", True)

    def test_missing_chinese_text(self):
        d = read("fine")
        d["rows"][0]["snapshots"][1]["text"][0][0]["text"] = ""
        with self.assertRaisesRegex(ValueError, "stress text"):
            t.turns(d, "fine", True)

    def test_incorrect_fullscreen(self):
        with self.assertRaisesRegex(ValueError, "viewport"):
            t.turns(read("fine", "webkit"), "fine", True)

    def test_corrupt_hash(self):
        d = read("settle")
        d["images"]["chromium-settle-on.png"] = "0"*64
        with self.assertRaisesRegex(ValueError, "image hash"):
            t.images(d)

    def test_bank_split(self):
        for g in self.result["engines"].values():
            c = g["captures"]
            for key, count, n in (("settle", 696, 696), ("cross", 86, 344)):
                d = c[key]["live"]
                self.assertEqual((d["deck"], d["measurements"], d["below11"]), (count, n, 0))
                self.assertEqual(d["damage"], [24]*4)
                self.assertEqual(d["swaps"], [2]*4)
                self.assertEqual(d["boss"], [3600, 3232, 2816])
                self.assertEqual(d["replay"], 360)
                self.assertGreaterEqual(d["minButton"], 22)

    def test_missing_seat(self):
        d = copy.deepcopy(self.cross)
        d["measurements"]["rows"].pop()
        with self.assertRaisesRegex(ValueError, "deck coverage"):
            t.live(d, True, True, self.pool)

    def test_synthetic_contact(self):
        d = copy.deepcopy(self.cross)
        d["game"]["events"][1][3] = False
        with self.assertRaisesRegex(ValueError, "event type"):
            t.live(d, True, True, self.pool)

    def test_invalid_hit(self):
        d = copy.deepcopy(self.cross)
        d["game"]["impact"]["seats"][1]["hp"] += 1
        with self.assertRaisesRegex(ValueError, "health"):
            t.live(d, True, True, self.pool)


if __name__ == "__main__":
    unittest.main()
