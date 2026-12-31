"""Offline negative tests, no browser or sampler."""
import json
import os
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

if __package__:
    from . import perf_recheck as audit
    from .current_archive import current_archive
else:
    import perf_recheck as audit
    from current_archive import current_archive


BASE = current_archive(override=os.environ.get("PERF_ARCHIVE", ""))


class PerformanceRecheck(unittest.TestCase):
    def test_sampler_logs_match_frames_including_pair_table_and_layers(self):
        for tag in (*audit.FIXED, *audit.RELEASE, "webkit-tail/previous-first", "webkit-tail/current-first"):
            folder = BASE / tag
            path = folder / "sampler.log" if "/" in tag else BASE / (tag + ".log")
            log = path.read_text("utf-8-sig")
            raw = audit.tail.read(folder / "battle.json")
            audit.verify_sampler_log(log, raw, tag)
            wrong = [log.replace("p95:", "p99:", 1), log.replace("previous", "current", 1),
                     log.replace("│ 360 ", "│ 240 ", 1) if raw["mode"] == "total" else
                     log.replace("base:", "wave:", 1), log.split("┌")[0], log + log,
                     log.replace("medianChange", "meanChange", 1), log.replace("rAF", "GPU", 1)]
            for index, bad in enumerate(wrong):
                with self.subTest(tag=tag, index=index), self.assertRaisesRegex(ValueError, "sampler log"):
                    audit.verify_sampler_log(bad, raw, tag)

    def test_saved_digest_does_not_substitute_for_console_output(self):
        original = Path.read_text
        def replaced(path, *args, **kwargs):
            if path == BASE / "release-webkit.log":
                return "truncated"
            return original(path, *args, **kwargs)
        with patch.object(Path, "read_text", replaced), self.assertRaisesRegex(ValueError, "release-webkit"):
            audit.verify_order(BASE)

    def test_schedule_rejects_wrong_order_overlap_and_retries(self):
        labels = audit.FIXED + audit.RELEASE
        # Midnight rollover and rounding to the nearest second should not cause false positives.
        times = ("23:59:00", "00:00:15", "00:01:06", "00:02:21", "00:03:36")
        starts = [f"{tag} start {t}" for tag, t in zip(labels, times)]
        jobs = [f"{tag} 0 {seconds}s" for tag, seconds in zip(labels, [75, 52, 75, 75, 75])]
        audit.check_schedule(starts, jobs[:3], jobs[3:])
        for changed in (starts[:-1], starts + starts[:1], starts[::-1],
                        [*starts[:2], starts[2].replace("01:06", "00:40"), *starts[3:]]):
            with self.subTest(starts=changed), self.assertRaises(ValueError):
                audit.check_schedule(changed, jobs[:3], jobs[3:])
        for last in (jobs[3:] * 2, jobs[3:][::-1], [jobs[3], jobs[4].replace(" 0 ", " 1 ")]):
            with self.subTest(jobs=last), self.assertRaises(ValueError):
                audit.check_schedule(starts, jobs[:3], last)

    def test_chromium_and_fixed_pages_must_have_correct_injection(self):
        read = Path.read_bytes
        for folder in (*audit.FIXED, "release-chromium"):
            def replaced(path):
                if path == BASE / folder / "current.html":
                    return read(path.with_name("previous.html"))
                return read(path)
            with self.subTest(folder=folder), patch.object(Path, "read_bytes", replaced), \
                    self.assertRaisesRegex(ValueError, "sample page"):
                audit.tail.verify_pages(BASE, (*audit.FIXED, "release-chromium"))

    def test_saved_order_report_cannot_substitute_another_audit(self):
        with TemporaryDirectory() as tmp:
            archive = Path(tmp)
            folder = archive / "webkit-tail"
            folder.mkdir()
            result = dict(previous="before", current="after", rows=[])
            md = audit.report(result)
            (folder / "audit.json").write_text(json.dumps(result), encoding="utf-8")
            with patch.object(audit, "recheck", return_value=result):
                for data, text in (({}, md), (result, md + "stale")):
                    (folder / "order.json").write_text(json.dumps(data), encoding="utf-8")
                    (folder / "order.md").write_text(text, encoding="utf-8")
                    with self.assertRaisesRegex(ValueError, "order"):
                        audit.verify_order(archive)
                (folder / "order.md").write_text(md, encoding="utf-8")
                self.assertEqual(audit.verify_order(archive), result)

    def test_saved_reports_reject_drift_duplicate_keys_and_boolean_counts(self):
        with TemporaryDirectory() as tmp:
            folder = Path(tmp)
            (folder / "audit.md").write_text("ok", encoding="utf-8")
            expected = {"count": 1}
            for bad in ('{"count":true}', '{"count":2}', '{"count":7,"count":1}'):
                (folder / "audit.json").write_text(bad, encoding="utf-8")
                with self.subTest(bad=bad), self.assertRaises(ValueError):
                    audit.verify_saved(folder, expected, "audit.md", "ok")
            (folder / "audit.json").write_text(json.dumps(expected), encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "audit.md"):
                audit.verify_saved(folder, expected, "audit.md", "stale")

    def test_schedule_changes_within_batch(self):
        raw = audit.tail.read(BASE / "webkit-tail/previous-first/battle.json")
        pairs = list(audit.pair_windows("sample", raw, "390x844", 4))
        self.assertEqual([p["first"] for p in pairs], ["previous", "current"] * 3)
        self.assertEqual([p["pair"] for p in pairs], list(range(1, 7)))

    def test_broken_pair_rejected_even_with_six_runs_per_version(self):
        raw = audit.tail.read(BASE / "release-webkit/battle.json")
        raw["runs"][0]["pair"] = 1
        with self.assertRaisesRegex(ValueError, "unmatched"):
            list(audit.pair_windows("sample", raw, "844x390", 3))

    def test_crossing_origin_and_no_boundary_gap(self):
        raw = audit.tail.read(BASE / "release-webkit/battle.json")
        raw["crossings"] = [dict(i=i) for i in (59, 60, 62, 119)]
        for run in raw["runs"]:
            run["frames"] = [dict(raf=i * 25 + 500 * (i >= 60) + (i >= 61) + (i >= 62)) for i in range(120)]
        for wave in (3, 4):
            pairs = list(audit.pair_windows("sample", raw, "390x844", wave))
            result = audit.summarize(pairs, "390x844", wave)["current"]
            self.assertEqual((result["n"], result["over25"], result["afterCrossing"], result["lateCrossing"]),
                             (354, 0, 0, 0) if wave == 3 else (354, 12, 12, 6))
            if wave == 4:
                self.assertEqual([v["frame"] for v in result["events"]], [9131, 9132] * 6)

    def test_partition_preserves_all_events(self):
        result = audit.recheck(BASE)
        rows = result["rows"]
        self.assertEqual(len(rows), 16)
        for pooled in (r for r in rows if r["group"] == "repeat"):
            groups = [r for r in rows if r["group"] in audit.tail.BUILDS
                      and (r["viewport"], r["wave"]) == (pooled["viewport"], pooled["wave"])]
            self.assertEqual([r["pairs"] for r in groups], [6, 6])
            for name in audit.tail.BUILDS:
                self.assertCountEqual(pooled[name]["events"], [e for r in groups for e in r[name]["events"]])
                self.assertEqual(pooled[name]["afterCrossing"], 48 if pooled["wave"] == 3 else 72)
        self.assertEqual(audit.report(result).count("\n|"), 20)


if __name__ == "__main__":
    unittest.main()
