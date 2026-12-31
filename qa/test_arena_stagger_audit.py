"""Negative controls for the fixed-clock staggered four-seat capture."""
import unittest

if __package__:
    from . import arena_stagger_audit as audit
    from .arena_audit import archive
else:
    import arena_stagger_audit as audit
    from arena_audit import archive


class StaggerTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.base = archive()
        cls.sha = audit.verify_pages(cls.base, audit.ROOT)

    def read(self):
        return audit.read(self.base / 'arena-stagger/chromium.json')

    def validate(self, data):
        return audit.validate(data, self.sha)

    def test_original_and_detached_contacts(self):
        dx, generations = self.validate(self.read())
        self.assertGreater(dx, 100)
        self.assertEqual(generations, [2, 1, 1, 1])

    def test_incomplete_or_stale_capture(self):
        data = self.read()
        for key, value in [('complete', 1), ('sha', 'old'), ('script', 'old'), ('helpers', 'old'),
                           ('engine', 'webkit'), ('failure', ''), ('errors', ['test']),
                           ('frames', data['frames'][:-1])]:
            with self.subTest(key=key), self.assertRaises(ValueError):
                self.validate(dict(data, **{key: value}))

    def test_displaced_buttons_and_overlay(self):
        for kind in ('unpressed', 'drift', 'seam', 'overlap', 'bounds', 'broken box', 'fullscreen'):
            data = self.read()
            row = data['frames'][16]
            if kind == 'unpressed':
                row['seats'][3]['points'][0]['x'] = 1
            elif kind == 'drift':
                row['seats'][2]['points'][1]['y'] += .5
            elif kind == 'seam':
                row['upper']['bottom'] -= 1
                row['upper']['height'] -= 1
            elif kind == 'overlap':
                row['warningBox'] = row['avatar']
            elif kind == 'bounds':
                row['avatar']['bottom'] += 100
                row['avatar']['height'] += 100
            elif kind == 'broken box':
                row['lower']['y'] = float('nan')
            else:
                row['fullscreen'] = 1
            with self.subTest(kind=kind), self.assertRaises(ValueError):
                self.validate(data)

    def test_mismatched_contact_lifetime_and_identity(self):
        for i, field, key, value in [
            (5, 'pointers', 'id', 6), (3, 'contacts', 'changed', [True]),
            (7, 'contacts', 'live', [1, 3]), (9, 'pointers', 'trusted', 1),
            (12, 'pointers', 'under', [1, True]), (13, 'pointers', 'type', 'pointercancel'),
            (16, 'pointers', 'target', [1, 1]), (16, 'pointers', 'x', 107),
            (18, 'contacts', 'connected', False), (21, 'contacts', 'connected', True),
            (26, 'pointers', 'id', 11), (27, 'pointers', 'x', float('nan')),
            (28, 'contacts', 'live', [2])
        ]:
            data = self.read()
            data['frames'][i][field][0][key] = value
            with self.subTest(i=i, field=field, key=key), self.assertRaises(ValueError):
                self.validate(data)

    def test_distinguishes_ghost_answer_and_early_unlock(self):
        for i, seat, key, value in [
            (3, 0, 'score', 602), (7, 3, 'locked', False), (12, 1, 'wrong', -1),
            (13, 1, 'score', 250), (15, 0, 'swaps', 2), (16, 0, 'streak', 1),
            (18, 1, 'locked', 0), (21, 0, 'score', 850), (23, 1, 'hp', 183),
            (24, 1, 'locked', 0), (24, 3, 'hp', 201), (28, 1, 'swaps', 3)
        ]:
            data = self.read()
            data['frames'][i]['seats'][seat][key] = value
            with self.subTest(i=i, key=key), self.assertRaisesRegex(ValueError, key):
                self.validate(data)

    def test_false_replacement_clock_and_skill(self):
        for i, key, value in [(2, 'warning', ''), (8, 'targets', 3), (20, 'now', 9571),
                              (21, 'boss', 3128), (25, 'questions', self.read()['frames'][24]['questions'])]:
            data = self.read()
            data['frames'][i][key] = value
            with self.subTest(i=i, key=key), self.assertRaises(ValueError):
                self.validate(data)


if __name__ == '__main__':
    unittest.main()
