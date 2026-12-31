"""Fault injection against the saved visible interruption renders, in memory."""
from copy import deepcopy
import struct
import unittest

if __package__:
    from . import audio_focus as audit
else:
    import audio_focus as audit


class FocusTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.base = audit.current_archive()
        cls.folder = cls.base / "audio-focus"
        cls.capture = audit.read(cls.folder / "frames.json")
        cls.module = (cls.base / "check/src/audio.js").read_bytes()
        cls.build = audit.read(cls.base / "pair.json")["current"]
        rows = audit.validate(cls.capture, cls.build, cls.module)
        cls.rate = 44100
        cls.row = rows[cls.rate, "notice"]
        cls.raw = (cls.folder / cls.row["file"]).read_bytes()
        clean = rows[cls.rate, "clean"]
        cls.reference = audit.decode((cls.folder / clean["file"]).read_bytes(), clean)
        cls.start, cls.stop, cls.fresh = audit.schedule(cls.rate)

    def setUp(self):
        self.channels = audit.decode(self.raw, self.row)

    def compare(self):
        return audit.compare(self.rate, "notice", self.channels, self.reference)

    def test_capture_and_report(self):
        data = audit.inspect(self.base)
        self.assertEqual(data, audit.read(self.folder / "audit.json"))
        self.assertEqual(audit.markdown(data), (self.folder / "summary.md").read_text("utf8"))
        cases = [r for r in data["results"] if r["mode"] != "clean"]
        self.assertEqual(len(cases), 9)
        self.assertEqual(sum(r["afterFrames"] for r in cases), 566385)
        self.assertTrue(all(r["musicError"] == 0 for r in cases))

    def test_invalid_provenance_and_incomplete_matrix(self):
        rows = self.capture["rows"]
        for change in (dict(script=""), dict(build=""), dict(module=""), dict(rows=rows[:-1]),
                       dict(rows=rows+[rows[0]]), dict(rows=[rows[0] | {"file":"../wrong"}]+rows[1:])):
            with self.subTest(change=list(change)), self.assertRaises(ValueError):
                audit.validate(self.capture | change, self.build, self.module)

    def test_recovery_flags_and_schedule(self):
        for name, bad in (("fresh", 1), ("running", False), ("visible", False), ("cleared", False),
                          ("sameTrack", False), ("resumes", 1), ("delayed", True), ("counts", [5,1,3]),
                          ("frames", [self.start,self.stop,self.fresh+1])):
            data = deepcopy(self.capture)
            next(row for row in data["rows"] if row == self.row)[name] = bad
            with self.subTest(field=name), self.assertRaisesRegex(ValueError, "clock"):
                audit.validate(data, self.build, self.module)

    def test_pcm_integrity_and_finiteness(self):
        for raw in (self.raw[:-1], self.raw[::-1]):
            with self.assertRaisesRegex(ValueError, "size or hash"):
                audit.decode(raw, self.row)
        raw = struct.pack("<f", float("nan")) + self.raw[4:]
        with self.assertRaisesRegex(ValueError, "nonfinite"):
            audit.decode(raw, self.row | {"sha256":audit.digest(raw)})

    def test_tiny_leak_in_first_block_or_delayed_warning(self):
        for i in (self.stop, self.fresh-1, self.start+round(.31*self.rate), -1):
            self.channels[1][i] = 1e-10
            with self.subTest(index=i), self.assertRaisesRegex(ValueError, "effect leak"):
                self.compare()
            self.channels[1][i] = 0

    def test_dropped_fresh_hit(self):
        for i in range(self.fresh, len(self.channels[1])):
            self.channels[1][i] = 0
        with self.assertRaisesRegex(ValueError, "hit signal"):
            self.compare()

    def test_wrong_mix_and_hidden_residue(self):
        i = self.fresh+128
        self.channels[0][i] += .01
        with self.assertRaisesRegex(ValueError, "master sum"):
            self.compare()
        self.channels[1][i] += .01
        with self.assertRaisesRegex(ValueError, "recovery PCM"):
            self.compare()

    def test_music_dropout_before_interruption(self):
        i = self.start-1
        self.channels[2][i] += .01
        self.channels[0][i] += .01
        with self.assertRaisesRegex(ValueError, "music shifted"):
            self.compare()


if __name__ == "__main__":
    unittest.main()
