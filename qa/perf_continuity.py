"""Compare an identical packaged page in consecutive archives, without pooling releases."""
import argparse
import json

if __package__:
    from . import perf_recheck as review
    from .current_archive import current_archive, archive_for_hash
else:
    import perf_recheck as review
    from current_archive import current_archive, archive_for_hash

tail = review.tail
check, q = tail.check, tail.q
REPEATS = ("webkit-tail/previous-first", "webkit-tail/current-first")


def intervals(blocks):
    # Only adjacent callbacks of the same 60-frame wave.
    gaps = [b["raf"] - a["raf"] for block in blocks for a, b in zip(block, block[1:])]
    return dict(n=len(gaps), p95=q(gaps), p99=q(gaps, 99),
                middle=sum(19 < t <= 25 for t in gaps), late=sum(t > 25 for t in gaps))


def crossing_times(sample, view, wave, build):
    start = (wave - 3) * 60
    idx = [c["i"] - start for c in sample["crossings"] if start <= c["i"] < start + 60]
    frames = tail.blocks(sample, view, wave, build)
    times = [[block[i]["ms"] for i in idx] for block in frames]
    excluded = [q([v for j, run in enumerate(times) if i != j for v in run]) for i in range(len(times))]
    pooled = [v for run in times for v in run]
    return dict(n=len(pooled), p95=q(pooled), withoutPair=excluded,
                frames=[sample["starts"][wave-3] + i for i in idx],
                measurements=[[round(v, 3) for v in run] for run in times])


def verify_continuity(older, newer):
    check(older["builds"][1]["sha256"] == newer["builds"][0]["sha256"], "unrelated pages")
    for key in ("engine", "version", "scenario", "mode", "scope", "order", "dpr", "starts",
                "sizes", "states", "crossings"):
        check(older.get(key) == newer.get(key), f"changed replay {key}")


def load_records(folder, baseline_of=None):
    order = review.verify_order(folder, baseline_of=baseline_of)
    groups = tail.read(folder / "perf-audit/audit.json")["groups"]
    records, hashes = {}, {}
    for tag in (*review.FIXED, *review.RELEASE, *REPEATS):
        path = folder / tag / "battle.json"
        sha = tail.digest(path)
        expected = order["hashes"][tag.split("/")[-1]] if tag in REPEATS else groups[tag]["rawSha256"]
        check(sha == expected, f"data changed during audit {tag}")
        hashes[tag] = sha
        records[tag] = tail.read(path)
    return records, hashes


def audit(folder):
    folder = current_archive(override=folder)
    pair = tail.read(folder / "pair.json")
    prior = archive_for_hash(pair["previous"])
    new, new_hashes = load_records(folder)
    old, old_hashes = load_records(prior, baseline_of=folder)
    for tag in new:
        verify_continuity(old[tag], new[tag])
        check((prior / tag / "current.html").read_bytes() == (folder / tag / "previous.html").read_bytes(),
              f"changed instrumented page {tag}")
    segments = tail.unique_windows({f"{a}/{k}": r for a, data in (("old", old), ("new", new))
                                    for k, r in data.items()})
    check(segments == 640, "distinct 60-frame segments")
    rows = []
    for view in review.perf["VIEWS"]:
        for wave in (3, 4):
            row = dict(viewport=view, wave=wave)
            for label, data, build in (("oldBaseline", old, "previous"), ("oldCandidate", old, "current"),
                                       ("newBaseline", new, "previous"), ("newCandidate", new, "current")):
                row[label] = dict(
                    original=intervals(tail.blocks(data["release-webkit"], view, wave, build)),
                    repeat=intervals([block for tag in REPEATS for block in tail.blocks(data[tag], view, wave, build)]),
                    chromium=crossing_times(data["release-chromium"], view, wave, build))
            a, b = [row[k]["chromium"]["withoutPair"] for k in ("newBaseline", "newCandidate")]
            row["crossingDeltaWithoutPair"] = [round(y-x, 3) for x, y in zip(a, b, strict=True)]
            rows.append(row)
    return dict(archive=folder.name, prior=prior.name, previous=pair["previous"], current=pair["current"],
                oldest=old["release-webkit"]["builds"][0]["sha256"], windows=segments, rows=rows,
                hashes={prior.name: old_hashes, folder.name: new_hashes})


def report(result):
    labels = ("oldBaseline", "oldCandidate", "newBaseline", "newCandidate")
    def series(row, group, metric):
        a, b, c, d = [row[label][group][metric] for label in labels]
        return f"{a:g} → {b:g} ｜ {c:g} → {d:g}"

    lines = ["# 两轮第 50 关计时对照", "",
             f"上一轮 [{result['prior']}](../../{result['prior']}/webkit-tail/summary.md) 和本轮"
             f" [{result['archive']}](../webkit-tail/summary.md) 各 7 批。已核对 14 份采样日志、"
             f"两轮报告和 {result['windows']} 段 60 帧数据，未发现整段复用。"
             "核对了同一版本的 7 对注入探针页、浏览器版本、模拟状态、视口、采样次序和跨价时点。"
             "[数据、逐次耗时及原始文件哈希](continuity.json)。", "",
             f"- 上轮基线为 `{result['oldest']}`。",
             f"- 上轮候选和本轮基线是同一份网页 `{result['previous']}`。",
             f"- 本轮候选为 `{result['current']}`。", "",
             "各格左侧为上轮基线 → 候选，右侧为本轮基线 → 候选。中间两数来自同一网页的两次独立采样。"
             "不合并不同轮次，不把同版波动当作校正量。时间单位为毫秒。", "",
             "## WebKit 回调间隔", "",
             "原批每格每版 354 个间隔，复测为另两批共 708 个间隔。只统计同一遍同一波内的相邻回调。"
             "P95 和 P99 均按合并后的间隔向上取整秩。分开列出大于 19 至 25 毫秒及超过 25 毫秒的次数。", "",
             "| 视口 | 波 | 原批 P95 | 复测 P95 | 复测 P99 | 复测 (19, 25] | 复测 >25 |",
             "|---|---|---|---|---|---|---|"]
    for r in result["rows"]:
        stats = [series(r, "original", "p95")] + [series(r, "repeat", k) for k in ("p95","p99","middle","late")]
        lines.append(f"| {r['viewport']} | {r['wave']} | " + " | ".join(stats) + " |")
    lines += ["", "## Chromium 跨价帧更新加绘制", "",
              "仅取余额变化导致卡片可购状态翻转的帧。最后一列从本轮两版同时移去相同的一对，"
              "对余下五对的全部跨价帧重算 P95，列出六次候选减基线的范围。主结果保留全部样本。", "",
              "| 视口 | 波 | 每版帧数 | 两轮 P95 | 本轮逐对剔除差值范围 |", "|---|---|---|---|---|"]
    for r in result["rows"]:
        d = r["crossingDeltaWithoutPair"]
        lines.append(f"| {r['viewport']} | {r['wave']} | {r['newCandidate']['chromium']['n']} | "
                     f"{series(r, 'chromium', 'p95')} | {min(d):g} 至 {max(d):g} |")
    lines += ["", "固定种子 2751，DPR 2，关闭音频与题目暂停。不同轮次的系统负载未知。"
              "回调间隔和主线程用时不能证明卡顿原因、音频开销、真机帧率或整局提速。", ""]
    return "\n".join(lines)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", nargs="?", default="")
    parser.add_argument("--write", action="store_true", help="Create missing reports only")
    args = parser.parse_args()
    folder = current_archive(override=args.archive)
    result = audit(folder)
    out = folder / "perf-audit"
    if args.write:
        for filename, content in (("continuity.json", json.dumps(result, indent=2) + "\n"),
                                  ("continuity.md", report(result))):
            path = out / filename
            if not path.exists():
                with path.open("x", encoding="utf-8") as stream:
                    stream.write(content)
    review.verify_saved(out, result, "continuity.md", report(result), "continuity.json")
    print("Verified both releases and saved continuity reports", result["current"])
