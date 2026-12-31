"""Offline mutations of the original opening measurements."""
import unittest
from copy import deepcopy
from pathlib import Path
from unittest.mock import patch

if __package__:
    from . import perf_opening as audit
    from .current_archive import current_archive
else:
    import perf_opening as audit
    from current_archive import current_archive


class OpeningPerformance(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.base = current_archive()
        cls.build = audit.read(cls.base / "perf-webkit/performance.json")["builds"][1]

    def summarize(self, build):
        return audit.summarize(build, "current", self.build["sha256"], self.build["bytes"])

    def test_menu_and_rendered_pages(self):
        self.assertEqual(audit.audit(self.base).count("](perf-"), 4)
        read = Path.read_bytes
        def swap(path):
            if path == self.base / "perf-chromium/current.html":
                return read(path.with_name("previous.html"))
            return read(path)
        with patch.object(Path, "read_bytes", swap), self.assertRaisesRegex(ValueError, "injected"):
            audit.audit(self.base)

    def test_corrupt_draws_and_summary(self):
        changes = [
            lambda b: b.update(sha256="0" * 64),
            lambda b: b["runs"][1].update(portrait=0),
            lambda b: b["runs"][2].update(resumeFrames=7),
            lambda b: b["runs"][4].update(pauseCallbacks=1),
            lambda b: b["runs"][6]["drops"]["overlap"].update(lit=[0]),
            lambda b: b["runs"][0]["draws"].pop(),
            lambda b: b["runs"][0]["draws"][20].__setitem__(0, 0),
            lambda b: b["runs"][2]["draws"][5].__setitem__(1, True),
            lambda b: b["runs"][4].update(fps=123),
            lambda b: b["summary"].update(drawP95Ms=42),
        ]
        for index, change in enumerate(changes):
            build = deepcopy(self.build)
            change(build)
            with self.subTest(index=index), self.assertRaises(ValueError):
                self.summarize(build)

    def test_gaps_never_bridge_runs_or_include_25ms(self):
        build = deepcopy(self.build)
        for i, row in enumerate(build["runs"][::2]):
            for j, sample in enumerate(row["draws"]):
                sample[0] = i * 5000 + j * 25 + (1 if j == 59 and i % 2 else 0)
            row["fps"] = audit.rounded(59000 / (row["draws"][-1][0] - row["draws"][0][0]))
            build["summary"]["fps"][i] = row["fps"]
        result = self.summarize(build)
        self.assertEqual(result["844x390"][1:], (25, 25, 25, 0))
        self.assertEqual(result["390x844"][1:], (25, 26, 26, 2))


if __name__ == "__main__":
    unittest.main()
