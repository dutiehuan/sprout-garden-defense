"""Tampering controls for the same-event first-touch archive."""
import unittest

if __package__:
    from . import wave_first_audit as audit
    from .arena_audit import archive
else:
    import wave_first_audit as audit
    from arena_audit import archive


class WaveFirstTests(unittest.TestCase):
    base = archive()

    def read(self, engine='chromium'):
        return audit.read(self.base / 'wave-first' / (engine + '.json'))

    def validate(self, record, engine='chromium'):
        return audit.validate(record, engine, audit.read(self.base / 'pair.json')['current'])

    def test_archive_and_injection(self):
        sha = audit.verify_pages(self.base, audit.ROOT)
        for engine in ('chromium', 'webkit'):
            record = self.read(engine)
            self.assertEqual(record['sha256'], sha)
            gap, total = self.validate(record, engine)
            self.assertGreaterEqual(gap, 12)
            self.assertGreater(total, 14000)

    def test_probe_drift_or_wrong_position(self):
        source = b'function probe() {\n  return 1;\n}\n\n// Rotate through'
        page = b'ab' + audit.MARK
        insertion = b'(function probe() {\n  return 1;\n})();'
        captured = b'ab' + insertion + audit.MARK
        audit.verify_injection(page, source, captured)
        for changed in (page, captured.replace(b'1', b'2'), page+insertion, captured+b' '):
            with self.subTest(changed=changed), self.assertRaisesRegex(ValueError, 'instrumented'):
                audit.verify_injection(page, source, changed)

    def test_breakpoint_and_cell_projection(self):
        expected = [('wide', [690, 525]), ('wide', [260, 323]), ('wide', [661, 312]),
                    ('square', [192, 587]), ('square', [401, 447]), ('tall', [540, 518]),
                    ('wide', [260, 323]), ('tall', [534, 513])]
        for (insets, _, row, col), (mode, point) in zip(audit.CASES, expected):
            actual, _, target = audit.project(insets, row, col)
            self.assertEqual((actual, target), (mode, point))

    def test_wrong_engine_build_or_completion(self):
        for key, value in [('engine', 'webkit'), ('sha256', 'stale'), ('complete', 1),
                           ('errors', ['error']), ('viewport', [844, 390]), ('dpr', 3), ('rows', [])]:
            with self.subTest(key=key), self.assertRaises(ValueError):
                self.validate(dict(self.read(), **{key: value}))

    def test_scenarios_and_first_tap(self):
        for i, field, value in [(1, 'insets', [47, 227, 0, 248]), (2, 'ticks', 8),
                                (3, 'point', [193, 587]), (5, 'row', 0), (6, 'col', False)]:
            with self.subTest(i=i, field=field), self.assertRaisesRegex(ValueError, 'scenario'):
                record = self.read()
                record['rows'][i][field] = value
                self.validate(record)
        for field, value in [('cells', [[2, 4]]), ('cells', [[4, 8], [4, 8]]), ('panel', 'shop'),
                             ('pick', 0), ('trusted', 1), ('type', 'mouse'), ('primary', False)]:
            with self.subTest(field=field), self.assertRaisesRegex(ValueError, 'first touch'):
                record = self.read()
                row = record['rows'][5]['data']
                target = row if field in row else row['tap']
                target[field] = value
                self.validate(record)

    def test_delayed_paint_or_stale_safe_area(self):
        for i, key, value in [(1, 'safe', [47, 227, 797, 369]), (3, 'actual', 'wide'),
                              (4, 'previous', 'wide'), (5, 'repaints', True), (6, 'repaints', 0),
                              (7, 'repaints', 2)]:
            with self.subTest(i=i, key=key), self.assertRaisesRegex(ValueError, 'layout'):
                record = self.read()
                record['rows'][i]['data'][key] = value
                self.validate(record)

    def test_wave_timing_and_text(self):
        for i, key, value in [(0, 'warning', True), (1, 'warning', False), (4, 'index', 63),
                              (5, 'wave', 3), (6, 'index', 62), (7, 'index', 64)]:
            with self.subTest(i=i, key=key), self.assertRaisesRegex(ValueError, 'transition'):
                record = self.read()
                record['rows'][i]['data'][key] = value
                self.validate(record)
        for i, j, value in [(0, 0, '第 4 / 4 波'), (1, 1, '击退 1 / 97'), (5, 2, '末波 00:01')]:
            with self.subTest(i=i), self.assertRaisesRegex(ValueError, 'captions'):
                record = self.read()
                record['rows'][i]['data']['labels'][j]['value'] = value
                self.validate(record)

    def test_canvas_and_composite_counts(self):
        for key, value in [('painted', 472), ('covered', False), ('covered', 1), ('missing', 1),
                           ('expected', 470), ('visible', 470), ('visible', 471.0),
                           ('gapCss', float('nan')), ('gapCss', 13),
                           ('bounds', [417, 239, 417.5, 247]), ('bounds', [417, 239, 419, 241])]:
            with self.subTest(key=key, value=value), self.assertRaises(ValueError):
                record = self.read()
                row = record['rows'][0]['data']
                item = row['labels'][0] if key in row['labels'][0] else row['composite'][0]
                item[key] = value
                self.validate(record)

    def test_partial_mask_thresholds_are_independent(self):
        record = self.read()
        first = record['mask'][0]
        self.assertEqual(first['visible'] + first['missing'] - first['expected'], 9)
        self.validate(record)
        for j, key, value in [(0, 'expected', 822), (0, 'missing', 0), (0, 'missing', 824),
                              (0, 'visible', 0), (0, 'visible', 823), (0, 'visible', True),
                              (1, 'missing', 1), (2, 'visible', 1)]:
            with self.subTest(j=j, key=key, value=value), self.assertRaises(ValueError):
                altered = self.read()
                altered['mask'][j][key] = value
                self.validate(altered)


if __name__ == '__main__':
    unittest.main()
