import runpy
import unittest
from itertools import product
from pathlib import Path

from PIL import Image


audit = runpy.run_path(str(Path(__file__).with_name('art-review-poses.py')))


class PoseTests(unittest.TestCase):
    def setUp(self):
        self.data = dict(build='one', engines=dict(chromium='', webkit=''), rows=[
            dict(engine=e, width=w, key=k, col=c, level=l, i=i, bounds=[1,1,9,9], hashes={'on':str(i)})
            for e,w,k,c,l,i in product(audit['ENGINES'], audit['SIZES'], audit['NAMES'], (3,4), (1,6), range(8))
        ])

    def test_inventory(self):
        self.assertEqual(len(self.data['rows']), 384)
        audit['inventory'](self.data, 'one')

    def test_stale_build(self):
        with self.assertRaisesRegex(ValueError, 'build'):
            audit['inventory'](self.data, 'two')

    def test_frozen_pose(self):
        for row in self.data['rows'][:8]:
            row['hashes']['on'] = 'same'
        with self.assertRaisesRegex(ValueError, 'unchanged poses'):
            audit['inventory'](self.data, 'one')

    def test_misaligned(self):
        self.data['rows'][0]['bounds'][1] += 1
        with self.assertRaisesRegex(ValueError, 'projection'):
            audit['inventory'](self.data, 'one')

    def test_missing(self):
        self.data['rows'].pop()
        with self.assertRaisesRegex(ValueError, 'missing'):
            audit['inventory'](self.data, 'one')

    def test_duplicate(self):
        self.data['rows'][-1] = self.data['rows'][0]
        with self.assertRaisesRegex(ValueError, 'duplicate'):
            audit['inventory'](self.data, 'one')

    def test_coverage(self):
        black = Image.new('RGB', (4,1))
        colors = black.copy()
        colors.putdata([(0,24,0), (25,0,0), (0,0,60), (0,61,25)])
        self.assertEqual(audit['contrast'](black, colors), (1,3))
        with self.assertRaisesRegex(ValueError, 'invisible'):
            audit['contrast'](colors, colors)


if __name__ == '__main__':
    unittest.main()
