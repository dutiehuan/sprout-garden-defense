"""Exercise the audio audit against captured evidence without opening a browser."""
import os
import unittest
from pathlib import Path
from unittest.mock import patch

if __package__:
    from . import audio_audit as audit
    from . import audio_gaps as gaps
    from .current_archive import archive_for_hash, current_archive
else:
    import audio_audit as audit
    import audio_gaps as gaps
    from current_archive import archive_for_hash, current_archive


BASE = Path(os.environ["AUDIO_ARCHIVE"]) if os.getenv("AUDIO_ARCHIVE") else current_archive()
SHA = audit.read(BASE / "pair.json")["current"]


class AudioEvidence(unittest.TestCase):
    def test_capture(self):
        report = audit.verify(BASE)
        self.assertEqual(report["sha256"], SHA)
        self.assertEqual(len(report["onsets"]), 10)
        self.assertEqual(report["hiddenWindows"], 24)
        self.assertEqual(report["mixWindows"], 116)
        self.assertEqual(report["webkit"], "score-only")
        self.assertEqual(sum(m["windows"] for m in report["controls"].values()), 16)
        self.assertTrue(all(m["maxMeterError"] <= 1e-6 for m in report["controls"].values()))

    def test_mixup(self):
        data = audit.read(BASE / "audio-after.json")
        with self.assertRaises(ValueError):
            audit.check_returns(data, audit.read(BASE / "pair.json")["previous"])

    def test_returns(self):
        for fault in ("duplicate", "gap", "nan", "wrong_fade", "signal"):
            with self.subTest(fault=fault), self.assertRaises(ValueError):
                data = audit.read(BASE / "audio-after.json")
                row = data["rows"][0]
                if fault == "duplicate":
                    data["rows"][-1] = row
                elif fault == "gap":
                    row["unmute"] += .03
                elif fault == "nan":
                    row["maxError"] = float("nan")
                elif fault == "wrong_fade":
                    row["from"] = .7
                else:
                    row["heldPeak"] = .000001
                audit.check_returns(data, SHA)

    def test_click_schedule_and_meter_types(self):
        for key, value in (("bothClocks", .05), ("volume", .75), ("level", True),
                           ("from", False), ("cachedGain", -1), ("fullError", -1),
                           ("heldPeak", False), ("settled", .0000009)):
            with self.subTest(key=key), self.assertRaises(ValueError):
                data = audit.read(BASE / "audio-after.json")
                row = next(r for r in data["rows"] if r["gap"] == .104)
                if key == "bothClocks":
                    row["mute"] += value
                    row["unmute"] += value
                else:
                    row[key] = value
                audit.check_returns(data, SHA)

    def test_incomplete_probes(self):
        for name in ("audio-arena", "audio-switch"):
            for fault in ("lost", "leak", "length", "peak", "duplicate", "type", "silent"):
                with self.subTest(name=name, fault=fault), self.assertRaises(ValueError):
                    data = audit.read(BASE / name / (SHA + ".json"))
                    row = data["rows"][0]
                    windows = row["windows"]
                    hidden = windows["hiddenAgain"]["effects"]
                    if fault == "lost":
                        del windows["hidden"]
                    elif fault == "length":
                        hidden["samples"] -= 1
                    elif fault == "leak":
                        hidden["rms"] = .00001
                    elif fault == "peak":
                        hidden["peak"] = False
                    elif fault == "duplicate":
                        data["rows"][-1] = row
                    elif fault == "type":
                        row["legacy"] = int(row["legacy"])
                    else:
                        windows["bossStrike" if name == "audio-arena" else "both"]["effects"]["rms"] = 0
                    audit.check_windows(data, SHA, name)

    def test_native_and_fallback_pairs(self):
        pairs = []
        for name in ("audio-arena", "audio-switch"):
            data = audit.read(BASE / name / (SHA + ".json"))
            data["rows"].reverse()  # Pair by sample rate and scenario, not row position.
            audit.check_windows(data, SHA, name, pairs=pairs)
        self.assertEqual(len(pairs), 6)
        self.assertEqual(sum(r["windows"] for r in pairs), 58)
        self.assertTrue(all(r["maxPeakDelta"] <= 1e-6 and r["maxRmsDelta"] <= 1e-6 for r in pairs))

    def test_event_or_clock_drift_with_unchanged_window_lengths(self):
        for name, key, value in (
                ("audio-arena", "clockAfter", 12), ("audio-arena", "launch", 1),
                ("audio-arena", "hurt", 3), ("audio-arena", "sameTrack", False),
                ("audio-arena", "hiddenEffects", False), ("audio-switch", "delayed", 1),
                ("audio-switch", "hidden", False), ("audio-switch", "mode", "battle")):
            with self.subTest(name=name, key=key), self.assertRaises(ValueError):
                data = audit.read(BASE / name / (SHA + ".json"))
                data["rows"][0]["checks"][key] = value
                audit.check_windows(data, SHA, name)
        for name in ("audio-arena", "audio-switch"):
            with self.subTest(name=name), self.assertRaisesRegex(ValueError, "schedule"):
                data = audit.read(BASE / name / (SHA + ".json"))
                for row in data["rows"]:
                    row["frames"] = {k: v + 128 for k, v in row["frames"].items()}
                audit.check_windows(data, SHA, name)

    def test_unbalanced_fallback_with_active_bus(self):
        for name, key in (("audio-arena", "bossLaunch"), ("audio-switch", "returned")):
            with self.subTest(name=name), self.assertRaisesRegex(ValueError, "fallback"):
                data = audit.read(BASE / name / (SHA + ".json"))
                row = next(r for r in data["rows"] if r["legacy"])
                row["windows"][key]["music"]["rms"] *= .8
                audit.check_windows(data, SHA, name)

    def test_same_bad_bus_in_both_paths(self):
        # Native/fallback agreement cannot validate the output of the mixer.
        for name, key, bus, fault in (
                ("audio-switch", "musicOnly", "music", "rms"),
                ("audio-switch", "effectsOnly", "effects", "peak"),
                ("audio-switch", "both", "effects", "nonzero"),
                ("audio-arena", "resumed", "music", "rms"),
                ("audio-arena", "volley", "effects", "sparse"),
                ("audio-arena", "bossLaunch", "music", "quiet")):
            with self.subTest(name=name, key=key, fault=fault), self.assertRaises(ValueError):
                data = audit.read(BASE / name / (SHA + ".json"))
                for row in data["rows"]:
                    window = row["windows"][key]
                    if fault == "nonzero":
                        window[bus]["nonzero"] = 1
                    elif fault == "sparse":
                        window[bus]["rms"] = .00011
                    elif fault == "quiet":
                        for other in ("music", "effects"):
                            window[other].update(peak=.002, rms=.001)
                    else:
                        window[bus][fault] *= .75
                audit.check_windows(data, SHA, name)

    def test_soft_limiter_can_reduce_peaks(self):
        def steady(level):
            return dict(samples=128, rms=level, peak=level)

        # A full-scale signal at the input becomes .9 at the output.
        buses = dict(music=steady(1), effects=steady(0), master=steady(.9))
        audit.check_mix(buses, "limited")
        with self.assertRaisesRegex(ValueError, "mix"):
            audit.check_mix(buses | {"music": steady(.79), "master": steady(.78)}, "linear")

    def test_impossible_render_totals(self):
        for name, total in (("audio-arena", "master"), ("audio-switch", "total")):
            for key, value in (("samples", 3000), ("peak", 1.1), ("rms", .0005)):
                with self.subTest(name=name, key=key), self.assertRaisesRegex(ValueError, "total"):
                    data = audit.read(BASE / name / (SHA + ".json"))
                    for row in data["rows"]:
                        row[total][key] = value
                    audit.check_windows(data, SHA, name)
        data = audit.read(BASE / "audio-switch" / (SHA + ".json"))
        for row in data["rows"]:
            row["total"]["nonzero"] = row["total"]["samples"]
        with self.assertRaisesRegex(ValueError, "nonzero"):
            audit.check_windows(data, SHA, "audio-switch")

    def test_bad_preview(self):
        stats = audit.read(BASE / "mix-chromium/mix.json")["samples"]["effects"]
        samples = audit.preview(BASE / "mix-chromium/effects.wav", 5.5)
        start = round(4.12 * audit.RATE)
        samples[start:start + 3528] = samples[:3528]
        with self.assertRaisesRegex(ValueError, "nova"):
            audit.check_onsets(samples, stats)

    def test_bad_length(self):
        with self.assertRaises(ValueError):
            audit.preview(BASE / "mix-chromium/menu.wav", 5.5)


class MixerControls(unittest.TestCase):
    def test_renderer_mismatch(self):
        for engine in ("chromium", "webkit"):
            source = BASE / f"mix-{engine}/mix.json"
            original = audit.read
            capture = original(source)
            capture["engine"] = "webkit" if engine == "chromium" else "chromium"
            with self.subTest(engine=engine), \
                    patch.object(audit, "read", lambda path: capture if path == source else original(path)), \
                    self.assertRaisesRegex(ValueError, "mix build|WebKit score"):
                audit.verify(BASE)

    def assert_bad_capture(self, edit):
        # Keep the successful flag, hashes and every other recording intact.
        source = BASE / "mix-chromium/mix.json"
        original = audit.read
        capture = original(source)
        edit(capture["samples"])
        with patch.object(audit, "read", lambda path: capture if path == source else original(path)), \
                self.assertRaisesRegex(ValueError, "control"):
            audit.verify(BASE)

    def test_wrong_transition_with_plausible_peak(self):
        self.assert_bad_capture(lambda s: s["transition"]["overlap"].update(rms=.45))

    def test_same_wrong_ramp_in_both_paths(self):
        # Measured with the older cached-gain mixer (sprout-1703). Neither
        # path went silent, and their RMS agreed to within 1e-6.
        def edit(samples):
            samples["sfxVolume"]["rms"] = .26792645
            samples["sfxVolumeFallback"]["rms"] = .26792646
        self.assert_bad_capture(edit)

    def test_missing_fallback_or_wrong_bus(self):
        self.assert_bad_capture(lambda s: s.pop("musicVolumeFallback"))
        self.assert_bad_capture(lambda s: s.update(sfxVolume=s["musicVolume"]))

    def test_bad_volume_step_clipping_or_settled_output(self):
        for fault, edit in (
                ("flat", lambda s: s["musicVolume"].update(maxStep=0)),
                ("jump", lambda s: s["sfxVolumeFallback"].update(maxStep=.0009)),
                ("clipping", lambda s: s["musicVolume"]["attack"].update(overs=1)),
                ("boolean", lambda s: s["musicVolume"]["attack"].update(overs=False)),
                ("leak", lambda s: s["sfxVolume"]["settled"].update(peak=.00005, rms=.00001))):
            with self.subTest(fault=fault):
                self.assert_bad_capture(edit)


class GapEvidence(unittest.TestCase):
    def setUp(self):
        self.probe = audit.read(BASE / "audio-next" / (SHA + ".gaps.json"))
        self.original = audit.read(BASE / "audio-arena" / (SHA + ".json"))

    def test_44100_discrepancy_is_reported(self):
        # Deliberately retain the pre-fix capture as a negative control.
        sha = "1a679223cc5e701872bc42dce16381f49115614ba77429e8b2788ec162f83cda"
        archive = archive_for_hash(sha)
        probe = audit.read(archive / "audio-next" / (sha + ".gaps.json"))
        original = audit.read(archive / "audio-arena" / (sha + ".json"))
        probe["rows"].reverse()
        result = gaps.compare(probe, original, sha, baseline=True)
        self.assertEqual(result["blocks"], 763)
        self.assertEqual({(d["interval"], d["bus"]) for d in result["differences"]},
                         {("seatChange", "effects"), ("seatChange", "master")})
        first = next(d for d in result["differences"] if d["bus"] == "effects")
        self.assertGreater(first["fallback"]["rms"], .01)
        self.assertLess(first["native"]["rms"], .0001)
        with self.assertRaisesRegex(ValueError, "seat release"):
            gaps.compare(probe, original, sha)

    def test_current_44100_release(self):
        self.probe["rows"].reverse()
        result = gaps.compare(self.probe, self.original, SHA)
        self.assertEqual(result["blocks"], 763)
        self.assertEqual(result["differences"], [])
        self.assertEqual(len(result["seatChange"]), 2)
        for row in result["seatChange"]:
            self.assertGreater(row["firstRms"], .01)
            self.assertEqual(row["silentEndSamples"], 22)

    def test_both_paths_silent_or_leaking(self):
        for fault in ("mute", "residue", "middle"):
            with self.subTest(fault=fault), self.assertRaisesRegex(ValueError, "seat release"):
                probe = audit.read(BASE / "audio-next" / (SHA + ".gaps.json"))
                for row in probe["rows"]:
                    segment = row["gaps"]["seatChange"]
                    if fault == "residue":
                        segment[-1]["effects"].update(peak=1e-10, rms=1e-10)
                    elif fault == "middle":
                        segment[2]["effects"].update(peak=0, rms=0)
                    else:
                        for block in segment:
                            block["effects"].update(peak=0, rms=0)
                gaps.compare(probe, self.original, SHA)

    def test_different_recording_with_same_master(self):
        for key in ("levels", "scenario"):
            with self.subTest(key=key), self.assertRaisesRegex(ValueError, "different replay " + key):
                probe = audit.read(BASE / "audio-next" / (SHA + ".gaps.json"))
                for row in probe["rows"]:
                    if key == "levels":
                        # Keep the new mix physically possible to reach the
                        # independent replay-vs-original comparison.
                        row["windows"]["volley"]["effects"]["rms"] *= .95
                    else:
                        row["checks"]["charging"] = ("frost" if row["checks"]["charging"] != "frost"
                                                       else "shadow")
                gaps.compare(probe, self.original, SHA)

    def test_gap_common_bus_error(self):
        for row in self.probe["rows"]:
            for block in row["gaps"]["fadeIn"]:
                block["music"].update(peak=0, rms=0)
        with self.assertRaisesRegex(ValueError, "mix"):
            gaps.compare(self.probe, self.original, SHA)

    def test_missing_or_displaced_render_block(self):
        for fault in ("truncate", "move", "false", "energy"):
            with self.subTest(fault=fault), self.assertRaises(ValueError):
                row = audit.read(BASE / "audio-next" / (SHA + ".gaps.json"))["rows"][0]
                segment = row["gaps"]["seatChange"]
                if fault == "truncate":
                    segment.pop()
                elif fault == "move":
                    segment[1]["start"] += 1
                elif fault == "false":
                    segment[0]["effects"]["peak"] = False
                else:
                    segment[0]["master"]["rms"] *= .9
                gaps.blocks(row)

    def test_reject_duplicate_or_wrong_build(self):
        with self.assertRaisesRegex(ValueError, "provenance"):
            gaps.compare(self.probe, self.original, "0" * 64)
        self.probe["rows"][1] = self.probe["rows"][0]
        with self.assertRaisesRegex(ValueError, "duplicate"):
            gaps.compare(self.probe, self.original, SHA)


if __name__ == "__main__":
    unittest.main()
