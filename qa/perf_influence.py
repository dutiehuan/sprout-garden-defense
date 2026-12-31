"""Find repeatable work peaks and test their influence on archived level-50 P95s."""
import argparse
import json

if __package__:
    from . import perf_diagnostics as diagnostics
else:
    import perf_diagnostics as diagnostics

tail, review = diagnostics.tail, diagnostics.review
check, q, BUILDS = tail.check, tail.q, tail.BUILDS
REPEATS = diagnostics.continuity.REPEATS


def common_peaks(blocks):
    """Intersect all within-run maxima. Keep ties, including the last recorded frame."""
    check(blocks and all(len(b) == 60 for b in blocks), "incomplete wave")
    common = set(range(60))
    for block in blocks:
        peak = max(f["ms"] for f in block)
        common.intersection_update(i for i, f in enumerate(block) if f["ms"] == peak)
    return sorted(common)


def gaps(blocks, omit=None):
    # Filter existing edges. Dropping a frame first would join its two neighbors.
    rows = [(b["raf"] - a["raf"], a["ms"]) for block in blocks
            for i, (a, b) in enumerate(zip(block, block[1:])) if omit not in (i, i + 1)]
    check(rows and all(g > 0 for g, _ in rows), "invalid callback window")
    threshold = q([f["ms"] for block in blocks for f in block])
    return dict(n=len(rows), p95=q([g for g, _ in rows]), over19=sum(g > 19 for g, _ in rows),
                over25=sum(g > 25 for g, _ in rows),
                workP95=threshold, lightStarts=sum(g > 19 and ms <= threshold for g, ms in rows))


def event_influence(blocks, positions, first, ref):
    check(len(positions) >= 2 and positions == sorted(set(positions))
          and 0 <= positions[0] <= positions[-1] < 60, "crossing positions")

    def measure(omit=None):
        work = [b[i]["ms"] for b in blocks for i in positions if i != omit]
        return dict(n=len(work), rank=(95 * len(work) + 99) // 100, p95=q(work))

    pooled = measure()
    check(all(ref[k] == v for k, v in pooled.items()), "crossing rank mismatch")
    return dict(**pooled, excluded=[dict(frame=first + i, **measure(i)) for i in positions])


def analyze(samples, ref):
    view, wave = ref["viewport"], ref["wave"]
    raw = samples["release-chromium"]
    first, offset = raw["starts"][wave - 3], 60 * (wave - 3)
    positions = [ev["i"] - offset for ev in raw["crossings"] if offset <= ev["i"] < offset + 60]
    chromium, webkit = {}, {}
    for version in BUILDS:
        chromium[version] = event_influence(tail.blocks(raw, view, wave, version), positions, first,
                                            ref["chromium"][version])
        original = tail.blocks(samples["release-webkit"], view, wave, version)
        repeated = [b for tag in REPEATS for b in tail.blocks(samples[tag], view, wave, version)]
        check(len(original) == 6 and len(repeated) == 12, "incomplete WebKit batches")
        all_gaps = gaps(repeated)
        saved = ref["webkit"]["repeat"][version]
        check((all_gaps["n"], all_gaps["p95"], all_gaps["over19"], all_gaps["over25"]) ==
              (saved["n"], saved["p95"], saved["middle"] + saved["late"], saved["late"]),
              "WebKit diagnostics mismatch")
        peaks = []
        for i in common_peaks(original + repeated):
            work = [b[i]["ms"] for b in repeated]
            peaks.append(dict(frame=first + i, crossing=i in positions,
                              unique=sum(sum(f["ms"] == b[i]["ms"] for f in b) == 1
                                         for b in original + repeated),
                              work=work, p50=q(work, 50), withoutTouching=gaps(repeated, i)))
        webkit[version] = dict(**all_gaps, commonPeaks=peaks)
    return dict(viewport=view, wave=wave, chromium=chromium, webkit=webkit)


def audit(folder):
    folder = diagnostics.continuity.current_archive(override=folder)
    ref = diagnostics.audit(folder)
    out = folder / "perf-audit"
    review.verify_saved(out, ref, "diagnostics.md", diagnostics.report(ref), "diagnostics.json")
    hashes = dict(ref["hashes"])
    hashes["release-webkit"] = tail.read(out / "continuity.json")["hashes"][folder.name]["release-webkit"]
    samples = {}
    for tag, digest in hashes.items():
        path = folder / tag / "battle.json"
        samples[tag] = tail.read(path)
        check(tail.digest(path) == digest, f"changed input {tag}")
    for tag, sample in samples.items():
        check(all(sample[k] == samples["release-chromium"][k] for k in
                  ("starts", "states", "crossings", "builds")), f"replay drift {tag}")
    return dict(current=ref["current"], previous=ref["previous"], hashes=hashes,
                rows=[analyze(samples, row) for row in ref["rows"]])


def report(result):
    def both(group, key):
        return " → ".join(f"{group[v][key]:g}" for v in BUILDS)

    lines = ["# 第 50 关逐帧耗时峰值与 P95 敏感性", "",
             f"基线 `{result['previous']}` → 本版 `{result['current']}`。时间单位为毫秒。",
             "复核[逐帧诊断](diagnostics.md)的 Markdown 和 JSON 后，从相同原始采样重算。"
             "固定种子 2751，DPR 2，关闭音频。[完整数据与原始文件哈希](influence.json)。", "",
             "## WebKit 每遍都达到最高耗时的模拟帧", "",
             "在[原批](../release-webkit/battle.json)和[两批复测](../webkit-tail/summary.md)的每遍 60 帧内，"
             "找出更新加绘制耗时最大的位置，保留并列。每个视口、波次和版本分别取 18 遍交集。"
             "唯一最高列为该位置独占最大值的遍数。无共同峰值记作 —。", "",
             "下表其余统计只用两批复测。峰值帧耗时取 12 遍 P50。每版每格有 708 个相邻回调间隔。"
             "短耗时起点列为超过 19 毫秒的间隔中，起点更新加绘制不超过该行 720 帧耗时 P95 的数量。"
             "敏感性分析只移去以峰值帧为起点或终点的间隔，"
             "不跨缺口拼接，不改变原统计。", "",
             "| 视口 | 波 | 版本 | 共同峰值帧 | 跨价 | 唯一最高 | 峰值帧耗时 P50 | 全帧耗时 P95 | 短耗时起点 / >19 | 间隔 P95 | 移去后数量 | 移去后 >19 | 移去后 P95 |",
             "|---|---|---|---|---|---|---|---|---|---|---|---|---|"]
    for r in result["rows"]:
        for version, label in zip(BUILDS, ("基线", "本版")):
            data = r["webkit"][version]
            for p in data["commonPeaks"] or [None]:
                peak = rest = "— | — | —"
                middle = "—"
                if p:
                    peak = f"{p['frame']} | {'是' if p['crossing'] else '否'} | {p['unique']}/18"
                    middle = f"{p['p50']:g}"
                    kept = p["withoutTouching"]
                    rest = f"{kept['n']} | {kept['over19']} | {kept['p95']:g}"
                lines.append(f"| {r['viewport']} | {r['wave']} | {label} | {peak} | {middle} | "
                             f"{data['workP95']:g} | {data['lightStarts']}/{data['over19']} | "
                             f"{data['p95']:g} | {rest} |")
    lines.append("")
    for r in result["rows"]:
        group = r["webkit"]
        excluded = [{p["frame"]: p["withoutTouching"] for p in group[v]["commonPeaks"]} for v in BUILDS]
        for frame in sorted(excluded[0].keys() & excluded[1].keys()):
            kept = {v: e[frame] for v, e in zip(BUILDS, excluded)}
            lines.append(f"- {r['viewport']} 第 {r['wave']} 波移去模拟帧 {frame} 两侧间隔前，"
                         f"回调 P95 为 {both(group,'p95')}，移去后为 {both(kept,'p95')}。"
                         f"剩余超过 19 毫秒的间隔有 {both(kept,'over19')} 个。")
    lines += ["", "## Chromium 跨价帧逐事件剔除", "",
              "对[原批](../release-chromium/battle.json)的两版同时移去同一模拟帧的全部 6 次观测，"
              "每次只移去一个位置。按向上取整秩重算更新加绘制 P95。第三波移去后只剩 18 次观测，"
              "P95 会落到最大值，变化包含秩变化的影响。", "",
              "| 视口 | 波 | 全部 P95 | 移去的帧 | 剩余秩 / 数量 | 剩余 P95 | 本版减基线 |",
              "|---|---|---|---|---|---|---|"]
    for r in result["rows"]:
        group = r["chromium"]
        for a, b in zip(group["previous"]["excluded"], group["current"]["excluded"], strict=True):
            lines.append(f"| {r['viewport']} | {r['wave']} | {both(group,'p95')} | {a['frame']} | "
                         f"{a['rank']} / {a['n']} | {a['p95']:g} → {b['p95']:g} | {b['p95']-a['p95']:+g} |")
    lines += ["", "这是同一批样本的敏感性分析。主线程计时不覆盖 GPU 完成与系统调度。"
              "峰值位置和回调间隔的对应关系无法证明卡顿成因或真机帧率。", ""]
    return "\n".join(lines)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", nargs="?", default="")
    parser.add_argument("--write", action="store_true", help="Create missing reports only")
    args = parser.parse_args()
    folder = diagnostics.continuity.current_archive(override=args.archive)
    result = audit(folder)
    out = folder / "perf-audit"
    markdown = report(result)
    if args.write:
        for name, body in (("influence.md", markdown), ("influence.json", json.dumps(result, indent=2) + "\n")):
            path = out / name
            if not path.exists():
                with path.open("x", encoding="utf-8") as stream:
                    stream.write(body)
    review.verify_saved(out, result, "influence.md", markdown, "influence.json")
    print("Verified work peaks and event sensitivity", result["current"])
