from hashlib import sha256
from pathlib import Path
import tempfile
import unittest

from PIL import Image

if __package__:
    from . import art_underlay_audit as audit
else:
    import art_underlay_audit as audit


class InventoryTests(unittest.TestCase):
    def setUp(self):
        actors = [f'plant-{i}' for i in range(16)]
        self.cards = set(actors + [f'icon-{i}' for i in range(8)])
        rows = [dict(key=key, engine=e, scene=s) for key in actors for e in audit.ENGINES for s in audit.SCENES]
        self.manifest = dict(build='current', archiveBuild='archive', dpr=1.5,
                             engines=dict.fromkeys(audit.ENGINES), rows=rows)

    def check(self):
        return audit.inventory(self.manifest, self.cards, 'current', 'archive')

    def test_actor_scene_matrix(self):
        self.assertEqual(len(self.check()), 64)
        self.manifest['rows'][-1] = self.manifest['rows'][0]
        with self.assertRaisesRegex(ValueError, '16 actors'):
            self.check()

    def test_substituted_actor(self):
        self.manifest['rows'][0]['key'] = 'icon-1'
        with self.assertRaisesRegex(ValueError, '16 actors'):
            self.check()

    def test_swapped_builds_or_pixel_ratio(self):
        for attr, value in [('build', 'archive'), ('archiveBuild', 'current'), ('dpr', 2)]:
            with self.subTest(attr=attr):
                old = self.manifest[attr]
                self.manifest[attr] = value
                with self.assertRaisesRegex(ValueError, 'version'):
                    self.check()
                self.manifest[attr] = old

    def test_fixture_keeps_exact_bytes(self):
        marker = b'reset(profile.last,profile.deck);'
        test = b'before function fixture(){\r\n}\r\nasync function main(){}'
        expected = sha256(b'(function fixture(){\r\n})();'+marker).hexdigest()
        self.assertEqual(audit.fixture_hash(marker, test), expected)
        with self.assertRaisesRegex(ValueError, 'ambiguous fixture'):
            audit.fixture_hash(marker*2, test)

    def test_png_checks_name_hash_and_opacity(self):
        with tempfile.TemporaryDirectory() as root:
            folder = Path(root)
            name = 'webkit/plant-a-day-on.png'
            file = folder/name
            file.parent.mkdir()
            Image.new('RGB', (9, 9)).save(file)
            comp = dict(on=name, onHash=audit.digest(file))

            def read():
                return audit.read_tile(folder, comp, 'webkit', 'plant-a', 'day', 'on')
            self.assertEqual(read().size, (9, 9))
            comp['on'] = name.replace('on.png', 'off.png')
            with self.assertRaisesRegex(ValueError, 'binding'):
                read()
            comp['on'] = name
            Image.new('RGBA', (9, 9), (0, 0, 0, 254)).save(file)
            with self.assertRaisesRegex(ValueError, 'binding'):
                read()
            comp['onHash'] = audit.digest(file)
            with self.assertRaisesRegex(ValueError, 'non-opaque'):
                read()


class ExposureTests(unittest.TestCase):
    def setUp(self):
        self.off = Image.new('RGB', (9, 9))
        self.on = Image.new('RGB', (9, 9), (0, 0, 61))
        self.frame = Image.new('RGB', (15, 15))
        self.frame.paste(self.on, (5, 5))
        self.ref = dict(key='plant-a', box=[3, 3, 9, 9], area=81, noise=0, visible=81)
        self.old = dict(self.ref, name='day', visible=80)
        comp = dict(scene='day', w=6, h=6, n=36, strong=36, topN=12, topStrong=12,
                    changed=0, over24=0, similarity=1, on='a', off='b')
        self.row = dict(self.ref, engine='webkit', scene='day', bounds=[5, 5, 14, 14], restoredDiff=0,
                        referenceVisible=81, archiveVisible=80, compare=comp)

    def check(self):
        return audit.check_pair(self.row, self.ref, self.old, self.frame, self.on, self.off)

    def test_positive_half_rounds_up_and_top_third(self):
        result = self.check()
        self.assertEqual((result['strong'], result['topStrong']), (36, 12))
        self.assertEqual((result['visible'], result['archiveVisible']), (81, 80))

    def test_unchanged_restoration_even_after_manifest_is_rehashed(self):
        with tempfile.TemporaryDirectory() as raw:
            folder = Path(raw)
            name = 'webkit/plant-a-day-restored.png'
            path = folder/name
            path.parent.mkdir()
            with self.assertRaisesRegex(ValueError, 'missing restoration'):
                audit.verify_restoration(folder, self.row, self.on)
            self.on.save(path)
            self.row['compare'].update(restored=name, restoredHash=audit.digest(path))
            self.assertEqual(audit.verify_restoration(folder, self.row, self.on), name)
            altered = self.on.copy()
            altered.putpixel((0,0), (0,0,60))
            altered.save(path)
            with self.assertRaisesRegex(ValueError, 'binding'):
                audit.verify_restoration(folder, self.row, self.on)
            self.row['compare']['restoredHash'] = audit.digest(path)
            with self.assertRaisesRegex(ValueError, 'restoration pixels'):
                audit.verify_restoration(folder, self.row, self.on)

    def test_shifted_bounds(self):
        self.row['bounds'] = [4, 4, 13, 13]
        with self.assertRaisesRegex(ValueError, 'bounds'):
            self.check()

    def test_swapped_on_and_off_even_with_same_contrast(self):
        self.on, self.off = self.off, self.on
        with self.assertRaisesRegex(ValueError, 'frame mismatch'):
            self.check()

    def test_hidden_tile_has_smaller_exposure(self):
        self.off.putpixel((1, 1), (0, 0, 37))
        with self.assertRaisesRegex(ValueError, 'visible'):
            self.check()

    def test_one_changed_channel_in_frame(self):
        self.frame.putpixel((5, 5), (1, 0, 61))
        with self.assertRaisesRegex(ValueError, 'frame mismatch'):
            self.check()

    def test_strict_counts_and_restoration(self):
        for name, value in [('restoredDiff', 1), ('noise', False), ('visible', 81.0),
                            ('referenceVisible', 80), ('archiveVisible', 81), ('area', 80)]:
            with self.subTest(name=name):
                old = self.row[name]
                self.row[name] = value
                with self.assertRaises(ValueError):
                    self.check()
                self.row[name] = old

    def test_strict_strong_threshold(self):
        self.on.paste((0, 0, 60), (0, 0, 9, 9))
        self.frame.paste(self.on, (5, 5))
        with self.assertRaisesRegex(ValueError, 'insufficient exposure'):
            self.check()

    def test_tampered_css_metrics(self):
        for name in ('n', 'strong', 'w', 'h', 'topN', 'topStrong'):
            with self.subTest(name=name):
                self.row['compare'][name] -= 1
                with self.assertRaisesRegex(ValueError, 'CSS ' + name):
                    self.check()
                self.row['compare'][name] += 1


if __name__ == '__main__':
    unittest.main()
