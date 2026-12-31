"""Regression checks for the offline media report. Run directly from the project root."""
from hashlib import sha256
import json
import re
import struct
import unittest

from PIL import Image

if __package__:
    from . import media_detail as media
else:
    import media_detail as media


class ArtChecks(unittest.TestCase):
    def test_no_human_override_or_missing_engine(self):
        source = json.loads((media.ARCHIVE/'art-next/technical.json').read_bytes())
        with self.assertRaisesRegex(ValueError, 'art coverage'):
            media.inventory(dict(source, humanReview=True))
        source['cards'][8]['samples'].pop()
        with self.assertRaisesRegex(ValueError, 'art samples'):
            media.inventory(source)

    def test_adjacent_diagonal_and_deterministic_tie(self):
        self.assertEqual(media.cluster(set()), set())
        a = {(1, 2), (2, 3)}
        b = {(6, 3), (6, 4)}
        self.assertEqual(media.cluster(a | b), a)
        self.assertEqual(media.cluster(a | b | {(5, 5)}), b | {(5, 5)})

    def test_pair_cutoff_and_wrong_edge_totals(self):
        off = Image.new('RGB', (6, 6))
        on = off.copy()
        on.putpixel((0, 0), (24, 0, 0))
        on.putpixel((2, 2), (25, 0, 0))
        on.putpixel((3, 3), (80, 0, 0))
        on.putpixel((3, 4), (100, 100, 100))
        row, _ = media.actor(on, off, dict(n=3, gray=1))
        self.assertEqual(row, dict(edge=3, weak=2, largest=2, bounds=[2, 2, 4, 4]))
        with self.assertRaisesRegex(ValueError, 'edge replay'):
            media.actor(on, off, dict(n=4, gray=1))

    def test_icon_observable_only(self):
        tile = Image.new('RGB', (7, 7))
        alpha = Image.new('RGBA', tile.size, 'white')
        with self.assertRaisesRegex(ValueError, 'edge counts'):
            media.icon(tile, alpha)
        alpha.putpixel((0, 0), (0, 0, 0, 0))
        tile.putpixel((3, 3), (25, 25, 25))
        row, _ = media.icon(tile, alpha)
        self.assertEqual((row['edge'], row['weak'], row['largest']), (15, 14, 14))

    def test_exclude_partial_scene_tiles(self):
        tile = Image.new('RGB', (11, 4))
        tile.putpixel((5, 1), (255, 255, 255))
        row, _ = media.scene(tile, side=4)
        self.assertEqual(row, dict(tiles=2, area=16, dense=9, bounds=[4, 0, 8, 4]))


class AudioChecks(unittest.TestCase):
    def test_peak_windows_include_first_and_last_steps_and_exclude_seam(self):
        signal = [0, 1, 3, 6, 10, 0, 0, 0, 1, 3, 9]
        one, three = media.windows(signal, (1, 5, 8), (1, 3))
        self.assertEqual(one['energy'], 100)
        self.assertEqual(three['energy'], 116)
        self.assertEqual(three['before'], dict(first=2, energy=29))
        self.assertEqual(three['after'], dict(first=8, energy=41))
        self.assertEqual((three['sweepMin'], three['sweepMax'], three['aboveBoth']), (100, 125, 3))
        with self.assertRaisesRegex(ValueError, 'overlaps'):
            media.windows(signal, (1, 5, 6), (3,))

    def test_reject_tampered_pcm_and_nan(self):
        raw = struct.pack('<fff', 0, 0, float('nan'))
        row = dict(rate=1, sha256=sha256(raw).hexdigest())
        with self.assertRaisesRegex(ValueError, 'PCM evidence'):
            media.decode(row, bytes(12))
        with self.assertRaisesRegex(ValueError, 'nonfinite'):
            media.decode(row, raw)

    def test_duplicate_mode(self):
        manifest = json.loads((media.ARCHIVE/'audio-focus/frames.json').read_bytes())
        manifest['rows'][0] = manifest['rows'][1]
        with self.assertRaisesRegex(ValueError, 'matrix'):
            media.audio(manifest, {})


class EvidenceChecks(unittest.TestCase):
    def test_replay_and_local_links(self):
        report = media.run()
        self.assertIs(report['humanReview'], False)
        self.assertEqual(sum(len(c['samples']) for c in report['art']), 80)
        self.assertEqual(len(report['sources']), 239)
        peaks = [[r['rate'] for r in report['audio']
                  if r['mode'] != 'clean' and min(media.ratios(r)[i]) > 1] for i in range(3)]
        self.assertEqual(peaks, [[48000]*3, [48000]*3, []])
        paths = re.findall(r'\]\(([^)]+)\)', media.markdown(report))
        self.assertGreaterEqual(len(paths), 85)
        for path in paths:
            self.assertTrue((media.OUTPUT/path).is_file(), path)


if __name__ == '__main__':
    unittest.main()
