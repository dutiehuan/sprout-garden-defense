"""Mutate captured UI snapshots in memory only."""
import os
import unittest
from pathlib import Path

if __package__:
    from . import audio_ui_audit as audit
    from .current_archive import current_archive
else:
    import audio_ui_audit as audit
    from current_archive import current_archive


BASE = Path(os.environ["AUDIO_ARCHIVE"]) if os.getenv("AUDIO_ARCHIVE") else current_archive()


class LiveAudioEvidence(unittest.TestCase):
    def setUp(self):
        self.sha = audit.read(BASE / "pair.json")["current"]
        self.data = audit.read(BASE / "audio/audio-ui.json")

    def test_archive(self):
        result = audit.verify(BASE)
        self.assertEqual(result["sha256"], self.sha)
        self.assertEqual(result["snapshots"], 49 + 3 + 5)
        self.assertEqual([s["cue"] for s in result["combo"]], ["hit", "hit", "nova", "hit", "thunder"])
        self.assertEqual(len(result["rotations"]), 3)

    def test_wrong_source_and_incomplete_report(self):
        with self.assertRaisesRegex(ValueError, "source"):
            audit.check(self.data, "0" * 64)
        del self.data["samples"]["bossNova"]
        with self.assertRaisesRegex(ValueError, "snapshots"):
            audit.check(self.data, self.sha)

    def test_track_and_mode_errors(self):
        for name, field, value in (("arenaLandscape", "sameTrack", False), ("adventurePortrait", "loops", 2),
                                   ("menuPortrait", "loops", True), ("fourPlayers", "mode", "menu"),
                                   ("victory", "loops", 1), ("quit", "music", 1e-6)):
            with self.subTest(name=name), self.assertRaisesRegex(ValueError, name):
                audit.check(self.data | {"samples": self.data["samples"] |
                            {name: self.data["samples"][name] | {field: value}}}, self.sha)

    def test_clock_rewinds_within_scene(self):
        self.data["samples"]["arenaLandscape"]["time"] = self.data["samples"]["arena"]["time"] - .01
        with self.assertRaisesRegex(ValueError, "arenaLandscape"):
            audit.check(self.data, self.sha)

    def test_muting_and_restoration(self):
        for name, field, value in (("muted", "sfxGain", .1), ("musicOnly", "sfx", .01),
                                   ("reloaded", "musicVolume", .2), ("sfxOnly", "musicMuted", False),
                                   ("unmuted", "music", 0), ("quickRetry", "sfx", .00001)):
            with self.subTest(name=name), self.assertRaisesRegex(ValueError, name):
                audit.check(self.data | {"samples": self.data["samples"] |
                            {name: self.data["samples"][name] | {field: value}}}, self.sha)

    def test_suspended_analyser_can_keep_old_samples(self):
        self.data["samples"]["suspended"]["sfx"] = .15
        audit.check(self.data, self.sha)
        self.data["samples"]["resumed"]["sfx"] = .15
        with self.assertRaisesRegex(ValueError, "resumed"):
            audit.check(self.data, self.sha)

    def test_recovery_warning_or_false_trust(self):
        for key, field, value in (("visibleRecovery", "warning", 0), ("hiddenDeviceRecovery", "voices", 1),
                                  ("nativeTouchRecovery", "trusted", 1), ("touchAfterRejection", "hit", 0)):
            with self.subTest(key=key), self.assertRaisesRegex(ValueError, key):
                original = self.data.get(key, self.data["samples"].get(key))
                original[field] = value
                try:
                    audit.check(self.data, self.sha)
                finally:
                    self.data = audit.read(BASE / "audio/audio-ui.json")

    def test_combo_uses_new_impact_not_lingering_cue(self):
        combo = self.data["combo"]
        for name, key, value in (("strike2", "hit", combo["strike1"]["hit"]),
                                  ("strike3", "correct", combo["strike2"]["correct"]),
                                  ("strike4", "nova", combo["strike4"]["hit"]),
                                  ("strike5", "thunder", combo["strike5"]["correct"]),
                                  ("strike1", "sfx", 0), ("strike2", "sfx", float("nan"))):
            with self.subTest(name=name), self.assertRaisesRegex(ValueError, name):
                audit.check(self.data | {"combo": combo | {name: combo[name] | {key: value}}}, self.sha)

    def test_old_boss_attack_cannot_supply_next_effect(self):
        samples = self.data["samples"]
        samples["bossFire"]["blast"] = samples["bossNova"]["blast"]
        with self.assertRaisesRegex(ValueError, "bossFire"):
            audit.check(self.data, self.sha)


if __name__ == "__main__":
    unittest.main()
