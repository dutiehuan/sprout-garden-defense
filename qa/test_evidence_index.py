import os
import tempfile
import unittest
from pathlib import Path

if __package__:
    from . import evidence_index as index
else:
    import evidence_index as index


class LinkAuditTests(unittest.TestCase):
    def test_parse_links_excludes_external_and_anchor(self):
        text = "[ok](a.md) ![image](pic.png) [web](https://example.com) [anchor](#top)"
        self.assertEqual(index.parse_links(text), ["a.md", "pic.png"])

    def test_archive_root_and_relative_links(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            archive = root / ".build" / "sprout-1"
            archive.mkdir(parents=True)
            (root / "root.md").write_text("[archive](.build/sprout-1/report.md)", "utf8")
            (archive / "report.md").write_text("ok", "utf8")
            (archive / "child.md").write_text("[report](report.md)", "utf8")
            report = index.audit_links(root, [root / "root.md", archive / "child.md"])
            self.assertEqual(report["missing"], 0)
            self.assertEqual(report["ok"], 2)

    def test_historical_missing_is_not_current_missing(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            source = root / "previous.md"
            source.write_text("[old](.build/sprout-1727/summary.md) [bad](missing.md)", "utf8")
            report = index.audit_links(root, [source])
            self.assertEqual(report["historicalMissing"], 1)
            self.assertEqual(report["missing"], 1)

    def test_in_memory_index_counts_new_links_and_exact_archive_boundary(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            page = root/"index.md"
            page.write_text("[old](index.md)", "utf8")
            other = root/"empty.md"
            other.write_text("no links", "utf8")
            report = index.audit_links(root, [page,other], {
                page:"[new](lost.md) [wrong archive](.build/sprout-17270/x) [escaped](.build/sprout-1727/../bad)"
            })
            self.assertEqual((report["documents"],report["missing"],report["historicalMissing"]), (2,3,0))

    def test_report_body_and_json_are_checked_separately(self):
        with tempfile.TemporaryDirectory() as d:
            stem = Path(d)/"data"
            def check():
                index.verify_pair(stem, {"wave":4}, lambda r:str(r["wave"]))
            stem.with_suffix(".json").write_text('{"wave":4}', "utf8")
            stem.with_suffix(".md").write_text("4\n", "utf8")
            check()
            stem.with_suffix(".md").write_text("3", "utf8")
            with self.assertRaisesRegex(ValueError,"stale report"):
                check()
            stem.with_suffix(".json").write_text('{"wave":3}', "utf8")
            with self.assertRaisesRegex(ValueError,"stale data"):
                check()


class SuiteStatusTests(unittest.TestCase):
    valid = "test_a (t.C.test_a) ... ok\ntest_b (t.C.test_b) ... ok\n\n-----\nRan 2 tests in 0.42s\n\nOK\n"

    def test_success_requires_verbose_count_and_current_log(self):
        with tempfile.TemporaryDirectory() as d:
            log = Path(d)/"qa.log"
            src = Path(d)/"test_case.py"
            self.assertEqual(index.test_result(log)[0], "缺失")
            log.write_text(self.valid,"utf8")
            self.assertEqual(index.test_result(log)[0],"通过")
            src.touch()
            os.utime(log,(1,1))
            self.assertEqual(index.test_result(log,[src])[0],"待复核")

    def test_reject_truncation_failure_skip_append_and_duplicate(self):
        with tempfile.TemporaryDirectory() as d:
            log = Path(d)/"qa.log"
            for text in ("", "Ran 0 tests in 0.1s\nOK", self.valid*2, self.valid+"FAILED",
                         self.valid.replace("test_b","test_a"), self.valid.replace("OK","OK (skipped=1)"),
                         self.valid.replace("2 tests","3 tests"), self.valid.replace("OK","FAILED")):
                with self.subTest(log=text):
                    log.write_text(text,"utf8")
                    self.assertEqual(index.test_result(log)[0],"待复核")

    def test_passing_partial_run_or_replaced_case_is_not_the_full_suite(self):
        with tempfile.TemporaryDirectory() as d:
            log = Path(d)/"qa.log"
            log.write_text(self.valid,"utf8")
            names = {"t.C.test_a","t.C.test_b"}
            self.assertEqual(index.test_result(log,expected=names)[0],"通过")
            for expected in (names | {"t.C.test_new"}, {"t.C.test_a","t.C.test_changed"}):
                self.assertEqual(index.test_result(log,expected=expected)[0],"待复核")


if __name__ == "__main__":
    unittest.main()
