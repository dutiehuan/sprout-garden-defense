"""Offline regression tests of the local evidence boundaries and link audit."""
import copy
import json
import unittest
from unittest.mock import patch

import incremental_index as i


class IndexTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.r = i.reports()

    def test_exact_index_and_file_counts(self):
        files = i.assemble()
        for path, data in files.items():
            self.assertEqual(path.read_bytes(), data, path.name)
        index = json.loads(files[i.JSON])
        self.assertEqual(len(index["pages"]), 8)
        self.assertEqual(len(index["reports"]), 8)
        self.assertEqual(index["links"]["documents"], 9)
        self.assertEqual(index["links"]["missing"], 0)
        self.assertEqual(index["links"]["count"], sum(index["links"]["byDocument"].values()))
        self.assertIn(".build/sprout-readability/turn/webkit-cross.json", index["files"])
        self.assertNotIn(i.relative(i.JSON), index["files"])
        self.assertFalse(index["humanReview"] or index["deviceReview"] or index["packaged"])

    def test_wrong_trial(self):
        bad = dict(self.r, **{"wave/summary": dict(self.r["wave/summary"], page=i.LONG)})
        with self.assertRaisesRegex(ValueError, "crossed evidence"):
            i.bounds(bad)

    def test_wrong_build(self):
        bad = copy.deepcopy(self.r)
        bad["perf/review"]["builds"][1]["sha256"] = i.WAVE
        with self.assertRaisesRegex(ValueError, "performance scope"):
            i.bounds(bad)

    def test_changed_parent(self):
        bad = dict(self.r, **{"media/review": dict(self.r["media/review"], detailSha256="0"*64)})
        with self.assertRaisesRegex(ValueError, "parent report"):
            i.bounds(bad)

    def test_mislabelled_review(self):
        for key, field in (("media/review", "humanReview"), ("turn/summary", "packaged"),
                           ("wave/summary", "realDevice")):
            bad = dict(self.r)
            bad[key] = dict(bad[key], **{field: True})
            with self.subTest(key=key), self.assertRaises(ValueError):
                i.bounds(bad)

    def test_webkit_and_edge_are_distinct(self):
        bad = copy.deepcopy(self.r)
        bad["turn/summary"]["engines"]["webkit"]["captures"]["cross"]["live"]["fullscreen"] = True
        with self.assertRaisesRegex(ValueError, "deck or fullscreen"):
            i.bounds(bad)

    def test_residual_must_sum(self):
        bad = copy.deepcopy(self.r)
        bad["wave/residual"]["location"]["groups"]["empty"]["above24"] += 1
        with self.assertRaisesRegex(ValueError, "residual count"):
            i.bounds(bad)

    def test_missing_file(self):
        with self.assertRaisesRegex(ValueError, "missing link"):
            i.audit_links(i.MD, "[missing](turn/no-such-evidence.png)")

    def test_prevent_link_escape(self):
        for path in ("%2e%2e/%2e%2e/README.md", "file:///unrelated", "//elsewhere/image.png"):
            with self.subTest(path=path), self.assertRaises(ValueError):
                i.audit_links(i.MD, f"[outside]({path})")

    def test_duplicate_page(self):
        with patch.dict(i.PINS, {"extra": i.PINS["长题页"]}):
            with self.assertRaisesRegex(ValueError, "page reuse"):
                i.pin_pages()

    def test_collector_never_called(self):
        with patch.object(i.subprocess, "run") as launch:
            i.rerun()
        self.assertEqual(len(launch.call_args_list), 8)
        for call in launch.call_args_list:
            cmd = call.args[0]
            self.assertEqual(cmd[:4], [i.sys.executable, "-B", "-X", "utf8"])
            self.assertTrue(cmd[4].endswith(".py"))
            self.assertEqual(len(cmd), 5)
            self.assertEqual(i.Path(cmd[4]).parent, i.HERE)
            self.assertTrue(call.kwargs["check"])


if __name__ == "__main__":
    unittest.main()
