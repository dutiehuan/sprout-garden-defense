import sys
import unittest
from fractions import Fraction
from pathlib import Path

from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
import wave_residual as w


class ResidualTests(unittest.TestCase):
    def test_sign_flip_caught(self):
        a = Image.new("RGB", (640,960), (80,200,255))
        b = a.copy()
        b.putpixel((78,449),(200,80,0))
        with self.assertRaisesRegex(ValueError, "different signed"):
            w.verify_pair(w.signed(a,b), w.signed(b,a))

    def test_position_shift_caught(self):
        a = Image.new("RGB", (640,960))
        b,c = a.copy(),a.copy()
        b.putpixel((410,455),(120,117,29))
        c.putpixel((411,455),(120,117,29))
        with self.assertRaisesRegex(ValueError, "different signed"):
            w.verify_pair(w.signed(a,b), w.signed(a,c))

    def test_half_open_slot_and_low_error(self):
        a = Image.new("RGB", (640,960))
        b = a.copy()
        for point in [(224,163),(477,210)]:
            b.putpixel(point,(255,255,255))
        w.verify_pair(w.signed(a,b),w.signed(a,a))
        b.putpixel((478,210),(0,0,1))
        with self.assertRaises(ValueError):
            w.verify_pair(w.signed(a,b), w.signed(a,a))

    def test_projection(self):
        # Physical pixel centers y=447.5, 510.5 project to design y=553.25,
        # 672.95. The first two rows start at 458 and 576, the third at 694.
        for point,label in (((52,255),'card1'), ((438,447),'lawn1'), ((631,510),'right2'),
                            ((0,510),'left2'), ((180,340),'other'), ((90,280),'card1'),
                            ((93,280),'other'), ((98,280),'card2')):
            with self.subTest(point=point):
                self.assertEqual(w.zone(*point),label)

    def test_row_boundaries(self):
        # Independent forward projection from the archived layout constants.
        scale = min(Fraction(320,1216), Fraction(480-24-24,1230))*2
        oy = 480 - 1230*scale/2
        for i in range(6):
            edge = oy+(166+292+118*i)*scale
            y = next(n for n in range(960) if n+Fraction(1,2)>=edge)
            self.assertEqual(w.zone(100,y-1),f"lawn{i}" if i else "other")
            self.assertEqual(w.zone(100,y),f"lawn{i+1}" if i<5 else "other")
        for i in range(10):
            edge = (340-224+112*i)*scale
            x = next(n for n in range(640) if n+Fraction(1,2)>=edge)
            for pixel,expected in ((x-1,i-1),(x,i)):
                self.assertEqual((w.project(pixel,447)[0]-116*20)//(112*20),expected)

    def test_grid_state_rejects_wrong_side_of_tap(self):
        for cells in ([[0,0]], [[0,0],[0,0]], [[0,0],[3,8]]):
            with self.assertRaises(ValueError):
                w.slots(dict(before=dict(plants=cells),data=dict(cells=cells)))

    def test_grouping_threshold_and_touched_cell(self):
        row = dict(before=dict(plants=[[0,0],[2,2]]),data=dict(cells=[[2,2]]))
        delta = Image.new("L", (640,960))
        for x,y,d in [(90,443,24),(91,443,25),(210,553,30),(568,678,2)]:
            delta.putpixel((x,y),d)
        counts = w.locate(delta,row)['regions']
        self.assertEqual(counts['r1c1'],dict(group='plantedIcon',unit=0,changed=2,above24=1))
        self.assertEqual(counts['r3c3'],dict(group='plantedPlain',unit=38,changed=1,above24=1))
        self.assertEqual(counts['r5c9'],dict(group='empty',unit=None,changed=1,above24=0))

    def test_local_channel_range(self):
        a = Image.new("RGB", (7,7), (0,44,10))
        a.putpixel((4,4),(100,1,170))
        b=w.contrast(a)
        self.assertEqual(b.getpixel((3,3)),160)
        self.assertEqual(b.getpixel((2,2)),0)

    def test_actual_replay(self):
        info, png=w.audit()
        self.assertEqual(len(set(info['signedSha'].values())),1)
        self.assertEqual(len(info['sources']),8)
        self.assertEqual(info['peak'][:3],[438,447,[66,65,63]])
        self.assertEqual(set(k.rstrip('1234567') for k in info['all']),{'card','lawn','right'})
        self.assertEqual([sum(n for k,n in info['above24'].items() if k.startswith(prefix))
                          for prefix in ('card','lawn','right')],[5,203,29])
        self.assertEqual(w.digest(png),info['picture'])
        groups = info['location']['groups']
        self.assertEqual(len(set(info['sources'].values())),4)
        self.assertEqual(sum(v['changed'] for v in groups.values()),21929)
        self.assertEqual([groups[k]['above24'] for k in w.GROUPS],[5,0,191,0,12,29])
        self.assertEqual([groups[k]['regions'] for k in w.GROUPS],[5,2,19,8,18,1])
        self.assertEqual([groups[k]['affected'] for k in w.GROUPS],[5,0,19,0,3,1])


if __name__ == '__main__':
    unittest.main(verbosity=2)
