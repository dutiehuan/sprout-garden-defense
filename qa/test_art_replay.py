"""The separate replay comparison must never promote a drifted archive match."""
from copy import deepcopy
from pathlib import Path
import runpy
import unittest


audit = runpy.run_path(str(Path(__file__).with_name('art-audit.py')))


class ReplayTests(unittest.TestCase):
    def setUp(self):
        self.sample = {scene: [dict(key=f'plant-{i}', box=[1,2,11,12],
                                   area=100, visible=45, noise=0) for i in range(16)]
                       for scene in ('day', 'night-landscape')}
        self.old = deepcopy(self.sample)
        self.old['day'][0]['visible'] += 1
        self.copies = [deepcopy(self.sample) for _ in range(2)]

    def check(self):
        return audit['compare_exposure'](self.old, self.sample, self.copies)

    def test_report_drift(self):
        self.assertEqual(self.check(), [dict(scene='day', key='plant-0', archived=46, current=45)])

    def test_missing_replay(self):
        self.copies.pop()
        with self.assertRaisesRegex(AssertionError, 'both'):
            self.check()

    def test_one_pixel_mismatch(self):
        for copy in self.copies:
            copy['day'][0]['visible'] -= 1
            with self.assertRaisesRegex(AssertionError, 'replay'):
                self.check()
            copy['day'][0]['visible'] += 1

    def test_moved_box(self):
        self.old['day'][0]['box'][0] += 1
        with self.assertRaisesRegex(AssertionError, 'geometry'):
            self.check()

    def test_missing_actor(self):
        self.old['night-landscape'].pop()
        with self.assertRaisesRegex(AssertionError, 'coverage'):
            self.check()

    def test_unstable_or_hidden(self):
        for field, n in [('noise', 1), ('visible', 0), ('visible', 101)]:
            with self.subTest(field=field,n=n), self.assertRaises(AssertionError):
                for data in [self.sample,self.old,*self.copies]:
                    data['day'][0][field] = n
                self.check()
            self.setUp()


if __name__ == '__main__':
    unittest.main()
