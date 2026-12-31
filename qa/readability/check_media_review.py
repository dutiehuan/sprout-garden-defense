"""Tests for paired archived art and the interruption-step sensitivity check."""
import re
import unittest

from PIL import Image

if __package__:
    from . import media_review as review
else:
    import media_review as review


class PairTests(unittest.TestCase):
    def test_intersect_before_choosing_largest_component(self):
        common = {(0, 0), (1, 1)}
        a = common | {(6, i) for i in range(4)}
        b = common | {(4, i) for i in range(5)}
        result = review.pair([a, b], [a, b], [[2, 3, 9, 9], [0, 0, 7, 6]])
        self.assertEqual(result['commonEdge'], 2)
        self.assertEqual(result['largest'], 2)
        self.assertEqual(result['bounds'], [0, 0, 2, 2])

    def test_different_geometry_has_no_overlap_statistic(self):
        points = [{(0, 0)}]*2
        row = review.pair(points, points, [[1, 2, 4, 5], [1, 2, 4, 6]])
        self.assertIsNone(row['shared'])
        self.assertNotIn('commonEdge', row)

    def test_unobserved_exterior_and_inclusive_gray_limit(self):
        off = Image.new('RGB', (3, 3))
        on = Image.new('RGB', (3, 3), (80, 0, 0))
        self.assertEqual(review.actor(on, off), (set(), set()))
        on.putpixel((0, 0), (24, 0, 0))
        on.putpixel((1, 1), (25, 25, 25))
        edge, weak = review.actor(on, off)
        self.assertEqual(edge, {(1, 0), (0, 1), (1, 1)})
        self.assertEqual(weak, {(1, 0), (0, 1)})

    def test_background_uses_joint_maximum_not_individual_winners(self):
        a, b = [Image.new('RGB', (13, 4)) for _ in range(2)]
        for image, x in [(a, 1), (b, 9)]:
            image.putpixel((x, 1), (255,)*3)
            image.putpixel((5, 2), (255,)*3)
        b.putpixel((10, 2), (255,)*3)
        saved = [dict(dense=9, tiles=3, area=16, bounds=[0, 0, 4, 4]),
                 dict(dense=14, tiles=3, area=16, bounds=[8, 0, 12, 4])]
        row = review.dense_masks([a, b], saved, 4)
        self.assertEqual((row['bounds'], row['shared']), ([4, 0, 8, 4], 9))


class StepTests(unittest.TestCase):
    def test_peak_includes_final_legal_window_and_excludes_stop(self):
        self.assertEqual(review.peak([0, 1, 2, 4, 100], 1, 4, 2), 6)
        with self.assertRaisesRegex(ValueError, 'reference range'):
            review.peak([0, 1], 1, 2, 2)

    def test_replace_only_seam_with_music_step(self):
        master = [0, 1, 1, 2, 2, 12, 12, 12, 13, 13, 15]
        music = [0]*5+[1]*6
        frames = [1, 5, 8]
        record = review.source.windows(master, frames, [2])[0]
        result = review.analyze(master, music, frames, record)
        self.assertEqual(result, dict(width=2, stepShare=1, above=2,
                                      musicOnlyAbove=0, musicOnlyMaxRatio=.25))
        with self.assertRaisesRegex(ValueError, 'energy mismatch'):
            review.analyze(master, music, frames, dict(record, energy=2))

    def test_music_alone_can_keep_windows_above(self):
        track = [0, 1, 1, 2, 2, 12, 12, 12, 13, 13, 15]
        frames = [1, 5, 8]
        record = review.source.windows(track, frames, [3])[0]
        row = review.analyze(track, track, frames, record)
        self.assertEqual((row['above'], row['musicOnlyAbove']), (3, 3))


class SavedReportTests(unittest.TestCase):
    def test_read_only_evidence(self):
        report = review.run()
        self.assertIs(report['humanReview'], False)
        self.assertEqual([c['number'] for c in report['art']], list(range(1, 25)))
        pairs = [r for c in report['art'] for r in c['rows']]
        self.assertEqual((len(pairs), sum(r['shared'] is None for r in pairs)), (46, 5))
        self.assertEqual(len(report['audio']), 9)
        for r in report['audio']:
            self.assertEqual([w['above'] for w in r['windows']], [12, 24, 0] if r['rate'] == 48000 else [0]*3)
            self.assertEqual([w['musicOnlyAbove'] for w in r['windows']], [0]*3)
        links = re.findall(r'\]\(([^)]+)\)', review.markdown(report))
        self.assertGreaterEqual(len(links), 92)
        for link in links:
            self.assertTrue((review.OUT/link).is_file(), link)


if __name__ == '__main__':
    unittest.main()
