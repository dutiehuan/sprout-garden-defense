"""The release review must not reuse another version's poses or approval state."""
from copy import deepcopy
import json
import unittest
if __package__:
    from . import art_review_current as review
    from .current_archive import current_archive
else:
    import art_review_current as review
    from current_archive import current_archive

BASE = current_archive()


class CurrentReview(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.report = review.load(BASE/'art-next/underlay-audit.json')
        cls.data = review.prepare(BASE, cls.report)

    def test_current_page_matches_audited_evidence(self):
        page = (BASE/'art-next/review.html').read_text('utf8')
        self.assertEqual(json.loads(page.split('type="application/json">')[1].split('</script>')[0]), self.data)
        self.assertNotIn('zinnia/underlay', page)
        self.assertNotIn('sprout.release.art.', page)
        self.assertNotIn('verdict', json.dumps(self.data))

    def test_focus_and_priority(self):
        self.assertEqual([c['number'] for c in self.data['cards'] if c['priority']], [4,5,6,7,12,14,20,22])
        self.assertEqual([c['number'] for c in self.data['cards'] if c['recommendation']=='复核'], [12,14,22])

    def test_stale_mapping_is_rejected(self):
        source = 'sourceHash' if 'sourceHash' in self.report else 'reviewHash'
        for field in ('manifestHash', 'build', source, 'archiveBuild', 'humanReview'):
            with self.subTest(field=field), self.assertRaises(ValueError):
                review.prepare(BASE, dict(self.report, **{field:True}))

    def test_wrong_pose_and_reused_key(self):
        for what in ('on','off','duplicate'):
            copy = deepcopy(self.report)
            if what == 'duplicate':
                copy['rows'][0] = copy['rows'][1]
            else:
                copy['rows'][0][what] = copy['rows'][1][what]
            with self.subTest(what=what), self.assertRaises(ValueError):
                review.prepare(BASE, copy)

    def test_all_readings_bound_to_current_day_and_night(self):
        poses = {(p['engine'], p['key'], p['scene']):p for p in self.report['rows']}
        for item in self.data['cards']:
            for browser, samples in item['samples'].items():
                if len(samples) != 2:
                    continue
                for sample in samples:
                    pose = poses.pop((browser,item['key'],sample['scene']))
                    self.assertEqual(sample['reading'], f"{pose['strong']/pose['n']:.1%}")
                    for field in ['on','off']:
                        self.assertEqual(sample[field], 'underlay/'+pose[field])
        self.assertFalse(poses)
