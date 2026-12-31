"""Negative cases for rc_focus. Use only synthetic signals and local evidence."""
from copy import deepcopy
import sys
import unittest
from unittest.mock import patch

if __package__:
    from . import rc_focus as focus
else:
    import rc_focus as focus


class Recordings(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.rows = focus.read(focus.PCM / "audit.json")["rows"]

    def test_incomplete_or_duplicate_matrix(self):
        for rows in (self.rows[:-1], self.rows + self.rows[-1:], self.rows[1:] + self.rows[:1]):
            with self.assertRaisesRegex(ValueError, "recording"):
                focus.matrix(rows)

    def test_frozen_clock_and_playhead(self):
        for key, value in (("sameTrack", False), ("frames", [5632, 6528, 6655]),
                           ("counts", [5, 1, 3]), ("delayed", 2), ("resumes", 1)):
            rows = deepcopy(self.rows)
            rows[1][key] = value
            with self.assertRaisesRegex(ValueError, "schedule"):
                focus.matrix(rows)

    def test_capture_code_includes_shutdown(self):
        code = focus.capture_code(focus.PROBE.read_bytes())
        self.assertIn(b"async suspend()", code)
        with self.assertRaisesRegex(ValueError, "clock"):
            focus.capture_code(code.replace(b"async resume()", b"resume()") + b"async function main()")

    def test_invalid_pcm_bytes(self):
        row = self.rows[0]
        data = (focus.PCM / row["file"]).read_bytes()
        for invalid in (data[:-1], data[:-1] + bytes([data[-1]^1])):
            with self.assertRaisesRegex(ValueError, "hash"):
                focus.decode(invalid, row)


class Release(unittest.TestCase):
    def setUp(self):
        self.rate = 44100
        self.start, self.stop, self.fresh = focus.schedule(self.rate)
        length = self.rate*115//100
        self.music = [.02]*length
        self.effects = [0.]*length
        self.effects[self.fresh] = .1
        self.reference = self.channels()
        self.effects[self.start:self.stop] = [.04]*(self.stop-self.start)
        self.effects[self.stop:self.stop+2] = [.03, .015]

    def channels(self):
        return [m+e for m, e in zip(self.music, self.effects)], self.effects[:], self.music[:]

    def measure(self):
        return focus.metrics(self.channels(), self.reference, self.rate, "notice")

    def test_boundaries(self):
        self.assertEqual(self.measure()["tail"], 2)
        # The collector allows one sample after rounding up a millisecond.
        self.effects[self.stop+45] = 1e-8
        self.assertEqual(self.measure()["tail"], 46)
        self.effects[self.stop+46] = 1e-8
        with self.assertRaisesRegex(ValueError, "release"):
            self.measure()

    def test_hard_cut(self):
        self.effects[self.stop:self.stop+2] = [0., 0.]
        with self.assertRaisesRegex(ValueError, "release"):
            self.measure()

    def test_delayed_warning(self):
        self.effects[self.fresh+int(.31*self.rate)] = 1e-8
        with self.assertRaisesRegex(ValueError, "late"):
            self.measure()

    def test_track_restart(self):
        self.music[self.stop] += 1e-10
        with self.assertRaisesRegex(ValueError, "music drift"):
            self.measure()

    def test_second_hit(self):
        self.effects[self.fresh] += 1e-4
        with self.assertRaisesRegex(ValueError, "second impact drift"):
            self.measure()


class PackagedBridge(unittest.TestCase):
    def test_missing_hooks(self):
        page = (focus.RC / "release/萌芽保卫战.html").read_bytes()
        with patch.object(focus, "check_dex") as check:
            focus.packaged_bridge(page)
        text = check.call_args.args[0]
        focus.check_dex(text)
        for marker in (".registerPlugin:", "CapacitorPlugin", "AudioFocusState;.pause:",
                       "SproutAudio;.notifyListeners:", "AudioManager;.abandonAudioFocusRequest:",
                       "AudioManager;.requestAudioFocus:(Landroid/media/AudioManager$OnAudioFocusChangeListener;"):
            with self.assertRaisesRegex(ValueError, "bridge missing"):
                focus.check_dex(text.replace(marker, ""))


if __name__ == "__main__":
    if "--r2" in sys.argv:
        sys.argv.remove("--r2")
        import rc_revision
        focus.RC = rc_revision.RC
        focus.OUT = focus.RC / "focus-review"
        focus.PCM = focus.RC / "checks/pcm"
    unittest.main()
