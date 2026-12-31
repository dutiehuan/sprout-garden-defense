"""Negative controls for cross-report full-screen battle verification."""
from copy import deepcopy
import unittest

if __package__:
    from . import arena_crosscheck as audit
else:
    import arena_crosscheck as audit


class CrosscheckTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.base = audit.current_archive()
        cls.data = audit.records(cls.base)
        cls.sha = audit.read(cls.base / "pair.json")["current"]

    def test_current_archive_agrees_across_full_screen_records(self):
        result = audit.verify(self.base, self.data)
        self.assertEqual(result["sha256"], self.sha)
        self.assertEqual(set(result["engines"]), {"chromium", "webkit"})
        for engine, item in result["engines"].items():
            self.assertEqual(item["coverage"]["frames"], 9)
            self.assertEqual(item["rotation"]["cases"], 3)
            self.assertEqual(item["interruption"]["damage"], 30 if engine == "chromium" else 24)
            self.assertEqual(item["layout"]["impactDamage"], 24)

    def test_rejects_mixed_release_or_wrong_package(self):
        for path, mutation in (
            (("chromium", "coverage", "sha"), "0" * 64),
            (("webkit", "coverage", "file"), "apk.html"),
            (("chromium", "rotation", "cases"), [{"fullscreen": False}]),
            (("webkit", "interruption", "observations"), []),
            (("chromium", "layout", "impact"), {"warning": "冰晶风暴", "seats": []}),
        ):
            data = deepcopy(self.data)
            engine, section, key = path
            data[engine][section][key] = mutation
            with self.subTest(path=path), self.assertRaises(ValueError):
                audit.verify(self.base, data)

    def test_rejects_skill_damage_or_pause_state_drift(self):
        for change in ("damage", "pause", "rotation"):
            data = deepcopy(self.data)
            if change == "damage":
                data["webkit"]["interruption"]["observations"][5]["status"]["hp"][0] -= 1
            elif change == "pause":
                data["chromium"]["interruption"]["observations"][2]["paused"] = False
            else:
                data["chromium"]["interruption"]["observations"][2]["viewport"] = [844, 390]
            with self.subTest(change=change), self.assertRaises(ValueError):
                audit.verify(self.base, data)


if __name__ == "__main__":
    unittest.main()
