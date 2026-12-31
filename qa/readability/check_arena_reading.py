"""Local, browser-free tests of the 601px verification path."""
import copy
import json
import unittest
from unittest.mock import patch
from PIL import Image

import arena_reading as a


class ReadingTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.d = json.loads((a.OUT / "chromium-trial.json").read_bytes())
        cls.sample = cls.d["samples"][0]
        cls.pool = a.bank()
        cls.sources = a.provenance()
        cls.on, cls.off = [Image.open(a.OUT / f"chromium-trial-320-{tag}.png").convert("RGB")
                           for tag in ("on", "off")]

    def test_measurements_and_replay(self):
        result = a.run()
        for engine, group in result["engines"].items():
            comp = group["comparison"]
            self.assertEqual(comp["320"]["below11"], [177, 0])
            self.assertEqual(comp["390"]["below11"], [140, 0])
            self.assertEqual(comp["320"]["minAfter"], 11)
            self.assertEqual(comp["390"]["minAfter"], 12 if engine == "chromium" else 13)
            self.assertTrue(all(row["down"] == row["choiceDown"] == 0 for row in comp.values()))
            self.assertEqual(group["game"]["replay"], 360)
            self.assertEqual(group["game"]["damage"], [24]*4)

    def test_source_binding(self):
        with patch.object(a, "TRIAL", a.PRIOR):
            with self.assertRaisesRegex(ValueError, "experiment diff"):
                a.provenance()

    def test_missing_bank_question(self):
        partial = dict(self.d, surveys=[dict(self.d["surveys"][0], rows=self.d["surveys"][0]["rows"][:-1]),
                                        self.d["surveys"][1]])
        with self.assertRaisesRegex(ValueError, "partial bank"):
            a.capture(partial, "chromium", "trial", self.sources, self.pool, {})

    def test_wrong_seat_or_label(self):
        for key, value in [("seat", False), ("seat", 1), ("id", "other")]:
            row = dict(self.d["surveys"][0]["rows"][0], **{key: value})
            with self.assertRaisesRegex(ValueError, "question or seat"):
                a.readings(row, self.pool[0], 0, self.sample["layout"])

    def test_clipped_or_missing_range(self):
        for j in range(4):
            row = copy.deepcopy(self.d["surveys"][0]["rows"][0])
            field = row["readings"][j]
            field["lines"][0][1] = field["box"][1] - 1.01
            with self.assertRaisesRegex(ValueError, "outside parent"):
                a.readings(row, self.pool[0], 0, self.sample["layout"])
            field["lines"] = []
            with self.assertRaisesRegex(ValueError, "missing text"):
                a.readings(row, self.pool[0], 0, self.sample["layout"])

    def test_bad_type(self):
        for n in (0, True, float("nan"), 32):
            row = copy.deepcopy(self.d["surveys"][0]["rows"][0])
            row["readings"][2]["font"] = n
            with self.assertRaisesRegex(ValueError, "invalid type"):
                a.readings(row, self.pool[0], 0, self.sample["layout"])

    def test_comparison_preserves_losses(self):
        report = a.compare([[12, 13, 12, 11], [9, 12, 12, 12]], [[11, 12, 13, 11], [11, 12, 12, 12]])
        self.assertEqual((report["up"], report["down"], report["choiceDown"]), (1, 1, 1))

    def test_mask_and_unrelated_changes(self):
        with self.assertRaisesRegex(ValueError, "invisible title"):
            a.pixels(self.off, self.off, self.sample)
        broken = self.on.copy()
        broken.putpixel((8, 701), (255, 0, 0))
        with self.assertRaisesRegex(ValueError, "unexpected changes"):
            a.pixels(broken, self.off, self.sample)

    def test_reassigned_hit(self):
        data = copy.deepcopy(self.d["live"])
        data["returned"]["replay"][25][0] = 0
        with self.assertRaisesRegex(ValueError, "coordinate changed owner"):
            a.live(data, True)

    def test_boss_overlap(self):
        data = copy.deepcopy(self.d["live"])
        data["charge"]["avatar"][1] = data["charge"]["hud"][3]-1
        with self.assertRaisesRegex(ValueError, "outside parent"):
            a.live(data, True)

    def test_fake_contact_or_wrong_skill(self):
        data = copy.deepcopy(self.d["live"])
        data["events"][2][3] = False
        with self.assertRaisesRegex(ValueError, "event type"):
            a.live(data, True)
        data = copy.deepcopy(self.d["live"])
        data["impact"]["seats"][2]["hp"] += 1
        with self.assertRaisesRegex(ValueError, "skill or health"):
            a.live(data, True)

    def test_unexpected_fullscreen(self):
        data = copy.deepcopy(self.d["live"])
        data["portrait"]["sync"]["full"] = False
        with self.assertRaisesRegex(ValueError, "fullscreen"):
            a.live(data, True)


if __name__ == "__main__":
    unittest.main(verbosity=2)
