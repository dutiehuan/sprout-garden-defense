"""Locate crossing-frame outliers and consecutive WebKit delays in validated archives."""
import argparse
from itertools import groupby
import json

if __package__:
    from . import perf_continuity as continuity
else:
    import perf_continuity as continuity

tail, review = continuity.tail, continuity.review
check, q, BUILDS = tail.check, tail.q, tail.BUILDS


def crossing_details(blocks, events, first, version):
    """Keep all observations, including ties at the reported (0.001 ms) P95."""
    check(all(len(b) == 60 for b in blocks) and len(blocks) == 6, "crossing windows")
    check(events and list(events) == sorted(set(events)) and 0 <= events[0] <= events[-1] < 60,
          "crossing locations")
    costs = [[round(block[i]["ms"], 3) for i in events] for block in blocks]
    check(version["measurements"] == costs and version["frames"] == [first+i for i in events],
          "crossing matrix")
    pooled = [v for run in costs for v in run]
    cutoff = q(pooled)
    check(cutoff == version["p95"] and len(pooled) == version["n"], "crossing rank")
    peaks = []
    for pair, (block, row) in enumerate(zip(blocks, costs, strict=True), 1):
        for i, ms in zip(events, row, strict=True):
            if ms >= cutoff:
                # The prior callback of the first recorded frame is not in this sample.
                peaks.append(dict(pair=pair, frame=first+i, ms=ms,
                                  before=round(block[i-1]["ms"], 3) if i else None,
                                  after=round(block[i+1]["ms"], 3) if i < 59 else None,
                                  gap=round(block[i+1]["raf"]-block[i]["raf"], 3) if i < 59 else None))
    steady = [f["ms"] for b in blocks for i, f in enumerate(b) if i not in events]
    return dict(n=len(pooled), p95=cutoff, rank=(95*len(pooled)+99)//100, p50=q(pooled, 50),
                otherN=len(steady), otherP95=q(steady), peaks=peaks)


def event_rows(versions, crossings):
    a, b = versions
    check(a["frames"] == b["frames"] and len(crossings) == len(a["frames"]), "unpaired events")
    rows = []
    for k, event in enumerate(crossings):
        x, y = [[run[k] for run in version["measurements"]] for version in versions]
        deltas = [round(n-m, 3) for m, n in zip(x, y, strict=True)]
        rows.append(dict(frame=a["frames"][k], before=event["before"], after=event["after"],
                         slots=len(event["slots"]), previous=q(x, 50), current=q(y, 50),
                         lower=sum(d < 0 for d in deltas), equal=deltas.count(0),
                         higher=sum(d > 0 for d in deltas), deltas=deltas))
    return rows


def cadence(windows):
    """Two adjacent gaps share one callback. Never join different waves or runs."""
    gaps = [g for window in windows for g, _, _ in window]
    spans = [a[0]+b[0] for win in windows for a, b in zip(win, win[1:])]
    sequences = [sum(1 for _ in run) for win in windows
                 for slow, run in groupby(win, lambda g: g[0] > 19) if slow]
    check(gaps and spans and min(gaps) > 0, "invalid callback windows")
    middle = sum(19 < g <= 25 for g in gaps)
    late = sum(g > 25 for g in gaps)
    check(middle+late == sum(sequences), "unclassified gap")
    return dict(n=len(gaps), p95=q(gaps), p99=q(gaps, 99), middle=middle, late=late,
                afterCrossing=sum(c for win in windows for _, c, _ in win),
                middleCrossing=sum(c and 19 < g <= 25 for win in windows for g, c, _ in win),
                consecutive=sum(n for n in sequences if n > 1), longest=max(sequences, default=0),
                spans=len(spans), spanP95=q(spans), spanP99=q(spans, 99),
                over38=sum(s > 38 for s in spans))


def analyze(samples, ref):
    view, wave = ref["viewport"], ref["wave"]
    offset = 60*(wave-3)
    data = samples["release-chromium"]
    crossings = [c for c in data["crossings"] if offset <= c["i"] < offset+60]
    positions = [c["i"]-offset for c in crossings]
    versions = [ref[k]["chromium"] for k in ("newBaseline", "newCandidate")]
    work = {name: crossing_details(tail.blocks(data, view, wave, name), positions, data["starts"][wave-3], v)
            for name, v in zip(BUILDS, versions)}
    webkit = {}
    batches = {tag: list(review.pair_windows(tag, samples[tag], view, wave)) for tag in continuity.REPEATS}
    batches["repeat"] = [p for group in batches.values() for p in group]
    for tag, pairs in batches.items():
        webkit[tag] = {name: cadence([p["groups"][name] for p in pairs]) for name in BUILDS}
    for name, key in zip(BUILDS, ("newBaseline", "newCandidate")):
        merged = webkit["repeat"][name]
        check(all(merged[k] == v for k, v in ref[key]["repeat"].items()), "WebKit interval mismatch")
        for field in ("n", "middle", "late", "afterCrossing", "middleCrossing", "consecutive", "spans", "over38"):
            check(merged[field] == sum(webkit[tag][name][field] for tag in continuity.REPEATS),
                  "batch boundary")
    return dict(viewport=view, wave=wave, chromium=work,
                events=event_rows(versions, crossings), webkit=webkit)


def audit(folder):
    folder = continuity.current_archive(override=folder)
    ref = continuity.audit(folder)
    review.verify_saved(folder/"perf-audit", ref, "continuity.md", continuity.report(ref), "continuity.json")
    hashes, samples = {}, {}
    for tag in ("release-chromium", *continuity.REPEATS):
        path = folder/tag/"battle.json"
        hashes[tag] = ref["hashes"][folder.name][tag]
        samples[tag] = tail.read(path)
        check(tail.digest(path) == hashes[tag], f"changed input {tag}")
    return dict(current=ref["current"], previous=ref["previous"], hashes=hashes,
                rows=[analyze(samples, row) for row in ref["rows"]])


def report(result):
    def both(row, key):
        return " → ".join(f"{row[b][key]:g}" for b in BUILDS)

    def label(row):
        return f"{row['viewport']} | {row['wave']}"

    def show(n):
        return "—" if n is None else f"{n:g}"

    rows = result["rows"]
    lines = ["# 第 50 关跨价帧和连续回调间隔", "",
             f"基线 `{result['previous']}` → 本版 `{result['current']}`。", "",
             "对照[两轮计时](continuity.md)后，仅拆分本轮[Chromium 原批](../release-chromium/battle.json)"
             "与 [WebKit 两批复测](../webkit-tail/summary.md)。每波记录 60 帧，前面有 24 帧预热。"
             "固定种子，关闭音频。单位为毫秒。分位数按向上取整秩计算。[数据与原始记录哈希](diagnostics.json)。", "",
             "## Chromium 更新加绘制", "",
             "按余额变动使卡片可购状态翻转的帧分组。每版每个视口各 6 遍，跨价 P95 均落在第二高的样本上。"
             "其余帧包含未跨价的余额变化。", "",
             "| 视口 | 波 | 跨价秩 / 数量 | 跨价 P50 | 跨价 P95 | 其余数量 | 其余 P95 |",
             "|---|---|---|---|---|---|---|"]
    for row in rows:
        data = row["chromium"]
        a = data["previous"]
        lines.append(f"| {label(row)} | {a['rank']} / {a['n']} | {both(data,'p50')} | "
                     f"{both(data,'p95')} | {a['otherN']} | {both(data,'otherP95')} |")
    lines += ["", "### 本版达到跨价 P95 的帧", "",
              "保留按 0.001 ms 对齐后同值的全部样本。对次从 1 开始。前后帧限同一遍同一波，"
              "缺失记为 —。末列为该帧到下一次回调的间隔。", "",
              "| 视口 | 波 | 对次 | 模拟帧 | 前帧 | 跨价帧 | 后帧 | 回调间隔 |",
              "|---|---|---|---|---|---|---|---|"]
    for row in rows:
        for p in row["chromium"]["current"]["peaks"]:
            lines.append(f"| {label(row)} | {p['pair']} | {p['frame']} | {show(p['before'])} | "
                         f"{show(p['ms'])} | {show(p['after'])} | {show(p['gap'])} |")
    lines += ["", "### 逐事件配对", "",
              "按视口、模拟帧号与对次配对，在 0.001 ms 精度下计数。降、平、升均指本版相对基线用时。", "",
              "| 视口 | 波 | 模拟帧 | 余额 | 翻转卡位数 | P50 | 降 / 平 / 升 |",
              "|---|---|---|---|---|---|---|"]
    for row in rows:
        for ev in row["events"]:
            lines.append(f"| {label(row)} | {ev['frame']} | {ev['before']} → {ev['after']} | "
                         f"{ev['slots']} | {ev['previous']:g} → "
                         f"{ev['current']:g} | {ev['lower']} / {ev['equal']} / {ev['higher']} |")
    lines += ["", "## WebKit 连续回调", "",
              "沿用[两轮计时](continuity.md)的 19 和 25 ms 分界，统计 (19, 25] 中起点跨价与其余间隔。"
              "连续列为超过 19 ms 且与至少一个同类间隔相邻的间隔数，每个间隔只计一次。"
              "双间隔为连续三次回调中首尾时间戳的差，每遍每波有 58 个重叠窗口，均不跨遍或跨波。"
              "38 ms 对应两个间隔的平均值 19 ms。", "",
              "两批按第一对的起测版本命名，后面逐对交替。每批每版 354 个间隔，合计 708 个间隔。"
              "合计行沿用同一批观测。", "",
              "| 视口 | 波 | 批次 | P95 | (19, 25] 跨价后 | (19, 25] 其余 | >25 | 连续 | 双间隔 P95 | 双间隔 >38 |",
              "|---|---|---|---|---|---|---|---|---|---|"]
    for row in rows:
        for tag, title in zip((*continuity.REPEATS, "repeat"), ("先基线", "先本版", "合计")):
            data = row["webkit"][tag]
            other = " → ".join(str(data[k]["middle"]-data[k]["middleCrossing"]) for k in BUILDS)
            lines.append(f"| {label(row)} | {title} | {both(data,'p95')} | {both(data,'middleCrossing')} | "
                         f"{other} | {both(data,'late')} | {both(data,'consecutive')} | "
                         f"{both(data,'spanP95')} | {both(data,'over38')} |")
    lines += ["", "这些统计只描述本次采样。跨价位置、帧耗时、回调间隔不能单独确定成因，"
              "重叠窗口不能当作独立样本。未测系统负载、GPU 完成时刻与真机帧率。", ""]
    return "\n".join(lines)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", nargs="?", default="")
    parser.add_argument("--write", action="store_true", help="Write missing diagnostics only")
    args = parser.parse_args()
    folder = continuity.current_archive(override=args.archive)
    result = audit(folder)
    out = folder/"perf-audit"
    content = report(result)
    if args.write:
        for filename, body in (("diagnostics.md", content), ("diagnostics.json", json.dumps(result, indent=2)+"\n")):
            path = out/filename
            if not path.exists():
                with path.open("x", encoding="utf8") as stream:
                    stream.write(body)
    review.verify_saved(out, result, "diagnostics.md", content, "diagnostics.json")
    print("Verified paired crossings and WebKit intervals", result["current"])
