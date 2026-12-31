"""Offline replay and negative controls for the standalone four-seat page."""
import unittest
from copy import deepcopy

if __package__:
    from . import arena_responsive as audit
else:
    import arena_responsive as audit


class ResponsiveTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.base = audit.layout.current_archive()
        cls.result = audit.inspect(cls.base)
        cls.folder = cls.base/'arena-responsive'/cls.result['folder']
        cls.data = {e:audit.read(cls.folder/(e+'.json')) for e in audit.layout.ENGINES}

    def test_release_controls_are_preserved(self):
        self.assertEqual(len({self.result[k] for k in ('release','earlier','initial','candidate')}),4)
        for e,r in self.result['engines'].items():
            self.assertEqual(r['originalFaults'],[6,8,9,10])
            self.assertAlmostEqual(r['originalCharge']['boss'],22.99,places=2)
            self.assertAlmostEqual(r['maxOriginal'],293.68,places=2)
            self.assertGreater(min(r['oldOverlap']),0)
            self.assertEqual(r['oldPoints'],8 if e=='webkit' else 0)

    def test_compact_improvement_and_limits(self):
        for e,r in self.result['engines'].items():
            self.assertEqual((r['layouts'],r['checks'],r['replay']),(24,2880,1440))
            self.assertAlmostEqual(r['charge']['height'],64.99,places=2)
            self.assertGreater(r['charge']['button'],30)
            self.assertGreater(r['minQuestionGap'],0)
            self.assertEqual(r['minFont'],9)
            self.assertIs(r['fullscreen'],e=='chromium')
            self.assertGreater(r['lag'],0)
        self.assertGreater(self.result['engines']['webkit']['maxShift'],3)

    def test_reject_unrelated_css_source_script_and_screenshot(self):
        r = self.result
        for key in ('page','sha','previous','css','script','sources','shots'):
            d = deepcopy(self.data['chromium'])
            if key == 'shots':
                d[key]['chromium-left.png'] = d[key]['chromium-charge.png']
            else:
                d[key] = 'wrong'
            with self.subTest(key=key), self.assertRaises(ValueError):
                audit.provenance(d,'chromium',self.folder,r['release'],r['candidate'],r['initial'],audit.CSS)

    def test_reject_first_layout_hud_spill_and_crossed_midline(self):
        for what in ('avatar','banner','full','question','canvas','crystal'):
            pair = deepcopy(self.data['webkit']['rows'][5])
            a = pair['sync']
            if what=='avatar':
                a['avatar'][1] = a['hud'][3]-.1
            elif what=='banner':
                a['banner'] = a['avatar']
            elif what=='full':
                a['full'] = True
            elif what=='question':
                a['seats'][0]['question'][1] = 199
            elif what=='canvas':
                pair['settled']['canvas'][0] -= 1
            else:
                a['crystal'][1] += 1
            with self.subTest(what=what), self.assertRaises(ValueError):
                audit.pair(pair,audit.COMPACT,False)

    def test_reject_stale_coordinates_even_when_each_snapshot_passes(self):
        for v in (None,[2,1],[False,0]):
            pair = deepcopy(self.data['webkit']['returned'])
            pair['replay'][0] = v
            with self.subTest(value=v), self.assertRaisesRegex(ValueError,'changed owner'):
                audit.pair(pair,audit.TABLET,False)
        old = audit.read(self.folder.parent/audit.FIRST/'webkit.json')['rows'][25]
        pair = dict(self.data['webkit']['returned'],sync=old['sync'])
        with self.assertRaisesRegex(ValueError,'changed seats'):
            audit.pair(pair,audit.TABLET,False)

    def test_bad_pointer_stream(self):
        for e in self.data:
            for index,field,value in [(2,0,'pointercancel'),(5,1,99),(1,2,'mouse'),(0,3,False),
                                      (0,4,True),(9,5,0),(8,7,662)]:
                d = deepcopy(self.data[e])
                d['events'][index][field] = value
                with self.subTest(engine=e,index=index), self.assertRaises(ValueError):
                    audit.inputs(d,e=='chromium')

    def test_health_streak_rotation_and_double_scoring(self):
        for what in ('health','cast','prompt','down','streak','damage','swap','event'):
            d = deepcopy(self.data['chromium'])
            if what=='health':
                d['impact']['seats'][0]['hp'] += 1
            elif what=='cast':
                d['charge']['seats'][3]['targeted'] = False
            elif what=='prompt':
                d['portrait']['settled']['prompts'][2] += '?'
            elif what=='down':
                d['landscape']['settled']['eventCount'] = 8
            elif what=='streak':
                d['final']['streaks'][2] = 3
            elif what=='damage':
                d['hit']['boss'] -= 92
            elif what=='swap':
                d['final']['swaps'][0] = 1
            else:
                d['events'].pop()
            with self.subTest(what=what), self.assertRaises(ValueError):
                audit.battle(d,True)

    def test_missing_turn_and_clipped_stress_text(self):
        for key in ('stress','rows','issues'):
            d = deepcopy(self.data['webkit'])
            if key == 'issues':
                d['stress'][0]['issues'] = ['glyph outside']
            else:
                d[key].pop()
            with self.subTest(key=key), self.assertRaises(ValueError):
                audit.validate(d,False)

    def test_rotation_shift_from_independent_inset_experiment(self):
        for engine,entry in self.result['engines'].items():
            phase = entry['inset']
            shifts = [s['shift'] for s in phase['rows']]
            self.assertLess(phase['residual'],.001)
            self.assertEqual(shifts[:2],[0,0])
            if engine=='webkit':
                self.assertAlmostEqual(shifts[2],1.22,places=2)
                self.assertAlmostEqual(shifts[3],-1.22,places=2)
                self.assertAlmostEqual(phase['observed'],-3.02,places=2)
            else:
                self.assertEqual(shifts[2:],[0,0])

    def test_reject_late_correction_animation_progress_and_false_projection(self):
        for mutation in ('candidate','observer','time','late','move','projection'):
            d = deepcopy(self.data['webkit'])
            stream = audit.read(self.folder.parent/'inset-webkit.json')
            samples = stream['rows'][2]['readings']
            if mutation=='candidate':
                stream['candidate'] = d['sha']
            elif mutation=='observer':
                samples.pop(2)
            elif mutation=='time':
                samples[1]['ms'] += 10
            elif mutation=='late':
                samples[-1]['avatar'][0] += 2
            elif mutation=='move':
                samples[1]['answer'] -= 1
            else:
                d['portrait']['sync']['avatar'][1] += 1
            with self.subTest(mutation=mutation), self.assertRaises(ValueError):
                audit.inset_phase(stream,d)


if __name__=='__main__':
    unittest.main()
