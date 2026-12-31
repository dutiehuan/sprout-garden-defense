"""Test the isolated correct-answer release and corrupt copies of its capture."""
import copy
import os
import unittest
from pathlib import Path

if __package__:
    from . import audio_release_audit as audit
    from .current_archive import archive_for_hash, current_archive
else:
    import audio_release_audit as audit
    from current_archive import archive_for_hash, current_archive


BASE = Path(os.environ["AUDIO_ARCHIVE"]) if os.getenv("AUDIO_ARCHIVE") else current_archive()
PAIR = audit.read(BASE / "pair.json")
PREVIOUS = (Path(os.environ["AUDIO_PREVIOUS"]) if os.getenv("AUDIO_PREVIOUS")
            else archive_for_hash(PAIR["previous"]))
SHA = PAIR["current"]


class ReleaseEnvelope(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.capture = audit.read(BASE / "audio-next/release" / (SHA + ".json"))

    def test_captured_pair(self):
        report = audit.verify(BASE, PREVIOUS)
        self.assertEqual(report["sha256"], SHA)
        self.assertEqual(report["before"]["cases"], 36)
        self.assertEqual(report["after"]["cases"], 36)
        self.assertEqual(report["after"]["samples"], 12 * (882 + 960 + 1920))
        self.assertEqual(report["after"]["failures"], [])
        self.assertLess(report["after"]["maxError"], 1e-6)

    def test_previous_discrepancy_is_reported(self):
        # Keep the captured failure as a permanent negative control.
        sha = "1a679223cc5e701872bc42dce16381f49115614ba77429e8b2788ec162f83cda"
        data = audit.read(archive_for_hash(sha) / "audio-next/release" / (sha + ".json"))
        result = audit.check(data, sha, baseline=True)
        self.assertEqual(len(result["failures"]), 17)
        self.assertEqual([f["end"] for f in result["failures"] if f["silent"]], [113792, 120448])
        with self.assertRaisesRegex(ValueError, "release error"):
            audit.check(data, sha)

    def test_wrong_capture(self):
        for override in ({"build": PAIR["previous"]}, {"script": "0" * 64}, {"version": ""}):
            with self.subTest(override=override), self.assertRaisesRegex(ValueError, "provenance"):
                audit.check(self.capture | override, SHA)
        with self.assertRaisesRegex(ValueError, "archive"):
            audit.verify(BASE, BASE)

    def test_order_independent_matrix(self):
        rows = list(reversed(self.capture["rows"]))
        self.assertEqual(audit.check(self.capture | {"rows": rows}, SHA),
                         audit.check(self.capture, SHA))
        for bad in (rows[:-1], rows[1:] + [rows[1]], rows + [rows[0]]):
            with self.subTest(length=len(bad)), self.assertRaisesRegex(ValueError, "cases"):
                audit.check(self.capture | {"rows": bad}, SHA)

    def test_wrong_schedule_or_untyped_fields(self):
        for key, value in (("end", 110592), ("start", 110335), ("rate", 44100.0), ("legacy", 0),
                           ("before", 0), ("param", float("nan")), ("param", False)):
            with self.subTest(field=key, value=value), self.assertRaises(ValueError):
                data = copy.deepcopy(self.capture)
                data["rows"][0][key] = value
                audit.check(data, SHA)

    def test_truncated_shifted_or_silent_release(self):
        for fault in ("truncate", "extend", "mute", "mid", "stale", "residue", "early", "type", "nan"):
            with self.subTest(fault=fault), self.assertRaises(ValueError):
                data = copy.deepcopy(self.capture)
                row = data["rows"][0]
                tail = row["tail"]
                if fault == "truncate":
                    tail.pop()
                elif fault == "extend":
                    tail.append(0)
                elif fault == "mute":
                    row["tail"] = [0] * len(tail)
                elif fault == "mid":
                    tail[235] *= .75
                elif fault == "stale":
                    tail[0] = row["param"]
                elif fault == "residue":
                    tail[-1] = 1e-10
                elif fault == "early":
                    tail[529] = 0
                elif fault == "type":
                    tail[-1] = False
                else:
                    tail[-1] = float("nan")
                audit.check(data, SHA)


if __name__ == "__main__":
    unittest.main()
