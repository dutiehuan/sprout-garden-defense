"""Exercise the extra cross-capture checks without changing the archive."""
import unittest
from unittest.mock import patch

from PIL import Image

if __package__:
    from . import av_integrity as audit
else:
    import av_integrity as audit


class CaptionTests(unittest.TestCase):
    def setUp(self):
        self.shown = Image.new("RGBA", (10, 8), "black")
        self.erased = self.shown.copy()
        self.shown.paste("white", (2, 2, 8, 6))
        self.label = dict(bounds=[1.25, 1.25, 3.75, 2.75], painted=24, value="wave")

    def measure(self, safe=(0, 0, 5, 4)):
        return audit.ink_size(self.shown, self.erased, self.label, 2, safe)

    def test_pixel_edges_include_first_and_last_row(self):
        values = self.measure()
        self.assertEqual(values["sizePx"], [6, 4])
        self.assertEqual(values["heightCss"], 2)
        self.assertEqual(values["edgeMarginCss"], 1)

    def test_center_inside_but_edge_outside(self):
        with self.assertRaisesRegex(ValueError, "beyond safe area"):
            self.measure((1.125, 0, 3.875, 4))

    def test_hidden_rgb_is_not_visible_ink(self):
        self.shown.putpixel((5, 4), (255, 255, 255, 0))
        with self.assertRaisesRegex(ValueError, "nonopaque"):
            self.measure()

    def test_cropped_caption_with_matching_pixel_count(self):
        self.shown.paste("black", (2, 2, 8, 3))
        self.label["painted"] -= 6
        with self.assertRaisesRegex(ValueError, "extent"):
            self.measure()


class AudioTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.base = audit.current_archive()
        cls.build = audit.read(cls.base / "pair.json")["current"]
        cls.preview = audit.battle_preview(cls.base, cls.build)

    def test_reject_wrong_build_or_fictitious_webkit_mix(self):
        with self.assertRaisesRegex(ValueError, "provenance"):
            audit.battle_preview(self.base, "0"*64)
        read = audit.read
        def fake_mix(path):
            record = read(path)
            return record | {"samples":{"battle":{}}} if path.parent.name == "mix-webkit" else record
        with patch.object(audit, "read", side_effect=fake_mix), self.assertRaisesRegex(ValueError, "WebKit"):
            audit.battle_preview(self.base, self.build)

    def test_cross_rate_alignment(self):
        preview = [0, 100, 0]
        samples = [v/32767 for v in (0, 50, 100, 50)]
        self.assertEqual(audit.preview_error(samples, 2*audit.RATE, preview), 0)
        with self.assertRaisesRegex(ValueError, "short preview"):
            audit.preview_error(samples, 2*audit.RATE, preview[:2])

    def test_common_shift_not_detectable_by_intra_group_comparison(self):
        folder = self.base / "audio-focus"
        row = next(r for r in audit.read(folder/"frames.json")["rows"]
                   if r["mode"] == "clean" and r["rate"] == 48000)
        _, _, music = audit.focus.decode((folder / row["file"]).read_bytes(), row)
        self.assertLessEqual(audit.preview_error(music, row["rate"], self.preview), .51)
        with self.assertRaisesRegex(ValueError, "battle preview mismatch"):
            audit.preview_error(music[1:], row["rate"], self.preview)

    def test_step_excludes_freeze_and_second_hit_from_comparator(self):
        first, stop, fresh = audit.focus.schedule(44100)
        fx = [0.]*(fresh+1000)
        fx[first:stop] = [float(i) for i in range(stop-first)]
        fx[fresh+1] = 1500.
        result = audit.boundary((fx, fx, None), 44100)
        self.assertEqual(result["priorMaxStep"], 1)
        self.assertEqual(result["ratio"], stop-first-1)
        self.assertEqual(result["firstNonzeroOffset"], 1)
        fx[fresh-1] = .0001
        with self.assertRaisesRegex(ValueError, "residual"):
            audit.boundary((fx, fx, None), 44100)


if __name__ == "__main__":
    unittest.main()
