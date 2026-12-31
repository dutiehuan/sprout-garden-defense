"""Regression tests using an existing archive. No browser or build jobs are started."""
import os
import runpy
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory


HERE = Path(__file__).resolve().parent
AUDIT = runpy.run_path(str(HERE / "perf-audit.py"))
if __package__:
    from .current_archive import current_archive
else:
    from current_archive import current_archive

BASE = current_archive(override=os.environ.get("PERF_ARCHIVE", ""))


class MeasurementAudit(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.result = AUDIT["audit"](BASE)

    def reject_sample(self, change):
        data = AUDIT["read"](BASE / "release-webkit" / "battle.json")
        change(data)
        with self.assertRaises(ValueError):
            AUDIT["audit_battle"](data, self.result["previous"], self.result["current"],
                                  "webkit", crossing=True)

    def test_projection_retains_full_transform(self):
        for column in (2, 3, 4):
            with self.subTest(column=column):
                def move(data):
                    data["sizes"]["390x844"][column] += 0.5
                self.reject_sample(move)

    def test_truncated_state(self):
        self.reject_sample(lambda data: data["states"][0].pop())

    def test_boolean_is_not_a_timing(self):
        def replace(data):
            frame = data["runs"][0]["frames"][0]
            frame["ms"] = True
        self.reject_sample(replace)

    def test_boolean_is_not_a_pair_index(self):
        self.reject_sample(lambda data: data["runs"][0].update(pair=False))

    def test_no_boolean_summary_or_crossing_values(self):
        # bool compares equal to the most frequent WebKit durations and to zero counts.
        for change in (
            lambda d: d["summary"][0]["byPair"].__setitem__(0, True),
            lambda d: d["paired"][0].update(lower=False),
            lambda d: d["paired"][0]["p95Changes"].__setitem__(0, False),
            lambda d: d["crossings"][0].update(i=False),
        ):
            with self.subTest(change=change):
                self.reject_sample(change)

    def test_no_crossing_summary_on_fixed_window(self):
        data = AUDIT["read"](BASE / "fixed-webkit-total/battle.json")
        data["summary"][0]["crossing"] = dict(n=24, p95=999)
        with self.assertRaises(ValueError):
            AUDIT["audit_battle"](data, self.result["previous"], self.result["current"], "webkit")

    def test_no_extra_layer_in_summary(self):
        data = AUDIT["read"](BASE / "fixed-chromium-layers/battle.json")
        data["summary"][0]["parts"]["unmeasured"] = dict(n=24, p95=999)
        with self.assertRaises(ValueError):
            AUDIT["audit_battle"](data, self.result["previous"], self.result["current"], "chromium", "layers")

    def test_protocol_and_units_in_modern_reports(self):
        for name in ("performance.md", "crossings.md"):
            for text in ("固定种子 2751", "DPR 2", "59 个相邻回调间隔", "时间单位为毫秒", "预热 24 帧", "音频关闭"):
                with self.subTest(file=name, label=text):
                    self.reject_report(name, text, "错误的采集说明")

    def test_sample_counts_and_scope_in_report(self):
        for name, text in (
            ("performance.md", "6 遍共 360 帧"), ("performance.md", "4 遍共 240 帧"),
            ("crossings.md", "Chromium 读取 APK 内网页"), ("crossings.md", "计时包含更新与绘制"),
            ("crossings.md", "第三波每遍 4 帧、6 张卡变化"), ("crossings.md", "24 帧、36 帧"),
            ("crossings.md", "第 21 个采样帧由 175 降到 0"),
        ):
            with self.subTest(file=name, text=text):
                self.reject_report(name, text, "错误的样本范围")

    def test_json_duplicate_and_nonfinite_values(self):
        with TemporaryDirectory() as tmp:
            path = Path(tmp) / "battle.json"
            for text in ('{"ms":3,"ms":1}', '{"gap":NaN}', '{"gap":Infinity}', '{"v":1e500}'):
                path.write_text(text, encoding="utf-8")
                with self.subTest(text=text), self.assertRaises(ValueError):
                    AUDIT["read"](path)

    def test_integral_counts_and_insets(self):
        self.reject_sample(lambda d: d["summary"][0].update(gaps=354.0))
        self.reject_sample(lambda d: d["summary"][0]["crossing"].update(n=24.0))
        self.reject_sample(lambda d: d["paired"][0].update(framesPerBuild=360.0))
        for field in ("dense", "gallery"):
            def load(folder):
                return AUDIT["read"](BASE / (folder + "-chromium") / "report.json")
            dense, gallery = load("dense"), load("gallery")
            verified = AUDIT["read"](BASE / "verify-chromium.log")
            (dense if field == "dense" else gallery)["screens"][0]["insets"][0] = False
            with self.subTest(field=field), self.assertRaises(ValueError):
                AUDIT["verify_layout_evidence"](dense, gallery, verified, "chromium", self.result["current"])

    def test_layout_evidence(self):
        name = "chromium"
        build = self.result["current"]
        for case in ("lost button throughout scene", "stale screenshot", "wrong screenshot",
                     "false tap count", "wrong mask count", "missing return"):
            dense = AUDIT["read"](BASE / "dense-chromium/report.json")
            gallery = AUDIT["read"](BASE / "gallery-chromium/report.json")
            verified = AUDIT["read"](BASE / "verify-chromium.log")
            if case == "lost button throughout scene":
                for row in dense["screens"][:14]:
                    row["controls"] -= 1
                # A comparison against the first viewport alone cannot see this.
                AUDIT["audit_dense"](dense, name, build)
            elif case == "stale screenshot":
                gallery["sha256"] = self.result["previous"]
            elif case == "wrong screenshot":
                gallery["screens"][0]["image"] = gallery["screens"][1]["image"]
            elif case == "false tap count":
                dense["immediateTaps"][0] = True
            elif case == "wrong mask count":
                verified[0]["rejectedMasks"] -= 1
            else:
                gallery["screens"].pop()
            with self.subTest(case=case), self.assertRaises(ValueError):
                AUDIT["verify_layout_evidence"](dense, gallery, verified, name, build)

    def test_summary_cannot_mix_scopes(self):
        def replace(data):
            data["summary"][0]["instrumented"] = data["summary"][0]["ms"]
        self.reject_sample(replace)

    def reject_report(self, filename, old, new):
        with TemporaryDirectory() as tmp:
            target = Path(tmp)
            for name in ("performance.md", "crossings.md", "crossings.json"):
                text = (BASE / name).read_text(encoding="utf-8-sig")
                if name == filename:
                    self.assertIn(old, text)
                    text = text.replace(old, new, 1)
                (target / name).write_text(text, encoding="utf-8")
            with self.assertRaises(ValueError):
                AUDIT["verify_reports"](target, self.result["groups"],
                                        self.result["previous"], self.result["current"])

    def test_scope_in_table_heading(self):
        self.reject_report("performance.md", "· 更新加绘制 ·", "· 分层纯绘制 ·")

    def test_engine_in_table_heading(self):
        self.reject_report("performance.md", "### chromium ", "### webkit ")

    def test_crossing_full_hash(self):
        h = self.result["current"]
        self.reject_report("crossings.md", h, h[:8] + "0" * 56)

    def test_fixed_hash_order(self):
        old, new = self.result["previous"], self.result["current"]
        self.reject_report("performance.md", old, new + " " + old)

    def test_swapped_latency_columns(self):
        self.reject_report("crossings.md", "跨价帧 P95 | 其余帧 P95", "其余帧 P95 | 跨价帧 P95")

    def test_wrong_timing_label(self):
        self.reject_report("performance.md", "间隔 P95", "绘制 P95")

    def test_missing_data_column(self):
        self.reject_report("crossings.md", "| 中位差 |", "|")

    def test_spurious_phase(self):
        self.reject_report("crossings.json", "[", '[{"phase":"stale"},')

    def test_over_count_type(self):
        def replace(data):
            row = next(r for r in data["summary"] if r["gapsOver25"] in (0, 1))
            row["gapsOver25"] = bool(row["gapsOver25"])
        self.reject_sample(replace)

    def test_adjacent_gaps_exclude_pair_boundary_and_equal_25(self):
        runs = [[{"raf": t} for t in times] for times in ([0, 25, 51], [100, 124, 149])]
        self.assertEqual(AUDIT["gap_counts"](runs), [1, 0])

    def test_paired_gaps_and_crossing_samples(self):
        source = AUDIT["read"](BASE / "release-webkit" / "battle.json")
        group = self.result["groups"]["release-webkit"]
        for row in group["rows"]:
            first = 60 * (row["wave"] - 3)
            for version in ("previous", "current"):
                windows = [r["frames"][first:first+60] for r in source["runs"]
                           if r["name"] == version and r["viewport"] == row["viewport"]]
                by_pair = [sum(b["raf"] > a["raf"] + 25 for a, b in zip(w, w[1:])) for w in windows]
                self.assertEqual(row[version]["over25ByPair"], by_pair)
                self.assertEqual(sum(by_pair), row[version]["over25"])
                positions = [x["i"] - first for x in source["crossings"] if first <= x["i"] < first+60]
                # Every subset is smaller than 20 frames, so nearest-rank P95 equals its maximum.
                self.assertEqual(row[version]["crossing"]["p95ByPair"],
                                 [round(max(w[i]["ms"] for i in positions), 3) for w in windows])


if __name__ == "__main__":
    unittest.main()
