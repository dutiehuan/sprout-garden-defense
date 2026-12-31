"""Negative tests for R2 packaging, texture and log checks."""
import tempfile
import unittest
from pathlib import Path
from zipfile import ZipFile

if __package__:
    import sys
    sys.path.insert(0,str(Path(__file__).resolve().parent))
import rc_acceptance as rc


class Acceptance(unittest.TestCase):
    def test_missing_texture_notification(self):
        data=rc.read(rc.RC/'textures/summary.json')
        data['runs'][1]['changes'][1]=1
        with self.assertRaisesRegex(ValueError,'late texture'):
            rc.textures(data,data['runs'][0]['build'])

    def test_blank_even_with_distinct_urls(self):
        data=rc.read(rc.RC/'textures/summary.json')
        data['runs'][-1]['frames'][2]['minInk']=0
        with self.assertRaisesRegex(ValueError,'transparent icon'):
            rc.textures(data,data['runs'][0]['build'])

    def test_control_cannot_pass_as_release(self):
        data=rc.read(rc.RC/'textures/summary.json')
        data['runs'][1]['build']=data['runs'][0]['build']
        with self.assertRaisesRegex(ValueError,'texture page'):
            rc.textures(data,data['runs'][0]['build'])

    def test_partial_suite(self):
        tap=(rc.RC/'checks/unit.tap').read_text('utf8')
        with self.assertRaisesRegex(ValueError,'TAP sequence'):
            rc.tap_count(tap.replace('ok 3 -','ok 2 -'),173)

    def test_hidden_skip(self):
        tap=(rc.RC/'checks/unit.tap').read_text('utf8')
        with self.assertRaisesRegex(ValueError,'TAP skipped'):
            rc.tap_count(tap.replace('# skipped 0','# skipped 1'),173)

    def test_zip_layout(self):
        with tempfile.TemporaryDirectory() as folder:
            path=Path(folder)/'sample.apk'
            with ZipFile(path,'w') as z:
                z.writestr('classes2.dex',b'123')
                z.writestr('assets/public/index.html',b'hello')
                z.writestr('other',b'!')
            result=rc.apk_parts(path)
            self.assertEqual((result['gaps'],result['web'],result['dex'],result['other']),(0,5,3,1))
            self.assertEqual(sum(result.values()),path.stat().st_size)


if __name__=='__main__':
    unittest.main()
