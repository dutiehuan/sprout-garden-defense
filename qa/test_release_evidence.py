"""Read-only checks of the current archive, with faults injected in memory."""
import unittest
from pathlib import Path
from unittest.mock import patch

if __package__:
    from . import release_evidence as evidence
else:
    import release_evidence as evidence


class ReleaseEvidence(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.archive = evidence.current_archive()
        cls.sha = evidence.read(cls.archive / "pair.json")["current"]

    def substitute(self, relative, edit):
        read = Path.read_text
        def changed(path, *args, **kwargs):
            text = read(path, *args, **kwargs)
            return edit(text) if path == self.archive / relative else text
        return patch.object(Path, "read_text", changed)

    def test_all_markers_are_required_by_offline_audit(self):
        for group in evidence.JOBS:
            with self.subTest(group=group), self.substitute(group + ".done", lambda _: "0"*64), \
                    self.assertRaisesRegex(ValueError, group):
                evidence.verify_groups(self.archive, self.sha)

    def test_failed_truncated_substituted_or_repeated_job(self):
        for name, change in [
            ("tasks.log", lambda t: t.replace("sound 0", "sound 1")),
            ("tasks.log", lambda t: t + "arena 0\n"),
            ("input-jobs.log", lambda t: t[:t.index("wave-webkit")]),
            ("map-jobs.log", lambda t: t.replace("map-webkit", "map-chromium")),
            ("unit-jobs.log", lambda t: t + t),
            ("electron-jobs.log", lambda t: t.replace("orientation 0", "orientation 1")),
        ]:
            with self.subTest(file=name), self.substitute(name, change), self.assertRaises(ValueError):
                evidence.verify_groups(self.archive, self.sha)

    def test_stale_or_duplicate_package_row_rejected(self):
        rows = evidence.read(self.archive / "artifacts.json")
        for bad in (rows[:-1], rows[:-1] + rows[:1], [*rows[:-1], dict(rows[-1], Hash="0"*64)]):
            with self.assertRaises(ValueError):
                evidence.verify_artifacts(self.archive, self.sha, bad)

    def test_archive_and_game_sources_are_distinct_checks(self):
        rows = evidence.read(self.archive / "sources.json")
        rows[1] = rows[0]
        with self.assertRaisesRegex(ValueError, "duplicate"):
            evidence.manifest(rows)
        rows[1] = dict(rows[1], Path=str(evidence.ROOT.parent / "foreign"))
        with self.assertRaisesRegex(ValueError, "outside"):
            evidence.manifest(rows)

    def test_current_archive_including_both_embedded_pages(self):
        result = evidence.audit(self.archive)
        self.assertEqual(result["sha256"], self.sha)
        self.assertEqual((result["groups"], result["pages"], result["packages"]), (13, 7, 2))
        self.assertEqual(result["jobs"], sum(map(len, evidence.JOBS.values())))
        self.assertEqual(result["sources"], len(evidence.read(self.archive / "sources.json")))
