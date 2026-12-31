"""Offline per-run accounting of release crossing costs and callback intervals."""
from argparse import ArgumentParser
from collections import Counter
import json
from math import isfinite

if __package__:
    from . import perf_tail_pairs as source
else:
    import perf_tail_pairs as source


VERSIONS = source.VERSIONS
require = source.require
INDEX = "0819ff91cdf57954081170724a8ca153403c55b0148eba395722eff967b79fad"
LABELS = {"previous": "基线", "current": "发布页"}


def ticks(ms):
    """Keep sums and differences exact on the observed 0.1 ms grid."""
    require(type(ms) in (int, float) and isfinite(ms) and ms >= 0, "invalid duration")
    value = round(ms * 10)
    require(abs(ms * 10 - value) < 1e-5, "unexpected timing precision")
    return value


def split(values, limit):
    times = [ticks(v) for v in values]
    cut = ticks(limit)
    capped = sum(min(t, cut) for t in times)
    excess = sum(max(t - cut, 0) for t in times)
    require(capped + excess == sum(times), "duration mismatch")
    return dict(n=len(times), p95=source.p95(times) / 10, over=sum(t > cut for t in times),
                capped=capped / 10, excess=excess / 10, total=sum(times) / 10)


def compare(rows, field, limit):
    a, b = [split((r[v][field] for r in rows), limit) for v in VERSIONS]
    delta = {k: (ticks(b[k]) - ticks(a[k])) / 10 for k in ("p95", "capped", "excess", "total")}
    return dict(previous=a, current=b, delta=delta)


def per_pair(rows, field, limit, frames):
    require(len(rows) == 6 * len(frames), "incomplete batch")
    result = []
    for pair in range(1, 7):
        block = [r for r in rows if r["pair"] == pair]
        require([r["frame"] for r in block] == frames and len({r["first"] for r in block}) == 1,
                "invalid paired frames")
        result.append(dict(pair=pair, first=block[0]["first"], **compare(block, field, limit)))
    return result


def chromium(item, raw):
    viewport, wave = item["viewport"], item["wave"]
    positions = source.crossings(raw, wave)
    start = raw["starts"][wave - 3]
    events = item["events"]
    limit = item["full"]["p95"][0]
    pooled = compare(events, "ms", limit)
    require([pooled[v]["p95"] for v in VERSIONS] == item["full"]["p95"], "crossing P95 mismatch")
    pairs = per_pair(events, "ms", limit, [start + j for j in positions])
    for i, first, blocks in source.pairs(raw, viewport, wave):
        row = pairs[i - 1]
        require(row["first"] == first, "crossing order mismatch")
        for v in VERSIONS:
            costs = [ticks(f["ms"]) for f in blocks[v]]
            require([costs[j] for j in positions] == [ticks(e[v]["ms"]) for e in events if e["pair"] == i],
                    "crossing cost mismatch")
            row[v]["other"] = (sum(costs) - ticks(row[v]["total"])) / 10
        row["delta"]["other"] = (ticks(row["current"]["other"]) - ticks(row["previous"]["other"])) / 10
    frames = {v: [list(x) for x in sorted(Counter(e["frame"] for e in events if e[v]["ms"] > limit).items())]
              for v in VERSIONS}
    return dict(viewport=viewport, wave=wave, limit=limit, pooled=pooled, pairs=pairs, overByFrame=frames)


def webkit(ref, samples):
    batches, all_rows = [], []
    for tag in source.REPEATS:
        raw = samples[tag]
        rows = list(source.edges(raw, tag))
        pairs = per_pair(rows, "gap", 19, list(range(9131, 9190)))
        for i, _, blocks in source.pairs(raw, "844x390", 4):
            for v in VERSIONS:
                block = blocks[v]
                require(pairs[i - 1][v]["total"] == block[-1]["raf"] - block[0]["raf"],
                        "callback span mismatch")
        batches.append(dict(tag=tag, pairs=pairs, pooled=compare(rows, "gap", 19)))
        all_rows.extend(rows)
    tails = [r for r in all_rows if any(r[v]["gap"] > 19 for v in VERSIONS)]
    require(tails == ref["tails"] and source.interval_stats(all_rows) == ref["full"],
            "callback source mismatch")
    return dict(viewport="844x390", wave=4, limit=19, batches=batches,
                pooled=compare(all_rows, "gap", 19),
                sensitivity=[dict(limit=t, **compare(all_rows, "gap", t)) for t in (18, 20, 21, 25)])


def audit():
    ref = json.loads(source.checked_bytes(source.OUTPUT / "tail-pairs.json", INDEX))
    samples = {}
    for tag in (source.CHROME, *source.REPEATS):
        name = tag + "/battle.json"
        raw = json.loads(source.checked_bytes(source.ARCHIVE / name, ref["hashes"][name]))
        require(raw["builds"] == ref["builds"] and raw["starts"] == [7171, 9131] and
                raw["scope"] == "update+render" and not raw["errors"], "wrong release scope")
        samples[tag] = raw
    return dict(builds=ref["builds"], indexSha256=INDEX,
                chromium=[chromium(item, samples[source.CHROME]) for item in ref["chromium"]],
                webkit=webkit(ref["webkit"], samples))


def both(item, key):
    return " → ".join(f"{item[v][key]:g}" for v in VERSIONS)


def aggregate(title, item):
    d = item["delta"]
    return (f"| {title} | {both(item, 'p95')} | {both(item, 'over')} | {both(item, 'total')} | "
            f"{d['capped']:+g} | {d['excess']:+g} | {d['total']:+g} |")


def report(data):
    lines = ["# 第 50 关逐对复核与耗时分解", "",
             "沿用[配对记录](tail-pairs.json)和其中三份原始计时文件，核对两版同一对次的跨价耗时、"
             "全部长间隔及每遍首尾回调时间差。[逐对分解与来源](review.json)。"
             "仅对应基线和原发布页，不涉及试验页。两版 SHA-256 依次为 "
             + " → ".join("`" + b["sha256"] + "`" for b in data["builds"]) + "（基线 → 发布页）。", "",
             "时间单位为毫秒，箭头从基线指向发布页，差值为发布页减基线。"
             "每个读数 x 按同一阈值 T 拆成 min(x,T) 和 max(x−T,0)，再分别求和。"
             "超阈值的读数也会向前一项计入 T。两项之和等于全部读数之和。"
             "P95 用全部对应读数的向上取整秩，分解仅用于累计时间。", "",
             "## Chromium 跨价帧", "",
             "每个视口用自己的基线跨价 P95 作固定阈值。每对每版取同一波 60 帧中的 4 或 6 个跨价位置。"
             "其余帧另列作同遍参照。更新加绘制的累计耗时不含回调间等待。", ""]
    table = ["| 范围 | P95 | 超阈次数 | 累计 | 截至阈值之差 | 超额之差 | 累计之差 |",
             "|---|---|---|---|---|---|---|"]
    lines += table
    for item in data["chromium"]:
        lines.append(aggregate(f"{item['viewport']} 第 {item['wave']} 波，T={item['limit']:g}", item["pooled"]))
    lines += ["", "| 视口 | 对次 | 先测 | 跨价累计 | 跨价累计之差 | 其余帧累计之差 |",
              "|---|---|---|---|---|---|"]
    for item in data["chromium"]:
        for p in item["pairs"]:
            lines.append(f"| {item['viewport']} | {p['pair']} | {LABELS[p['first']]} | {both(p, 'total')} | "
                         f"{p['delta']['total']:+g} | {p['delta']['other']:+g} |")
    lines.append("")
    for item in data["chromium"]:
        frames = "、".join(f"第 {frame} 帧 {n} 次" for frame, n in item["overByFrame"]["current"])
        higher = sum(p["delta"]["total"] > 0 for p in item["pairs"])
        lines.append(f"- {item['viewport']} 发布页超阈记录分布为{frames}。六对中有 {higher} 对跨价累计上升。")
    lines += ["", "竖屏第三波的超额增加量大于跨价累计增加量，截到阈值后的部分反而下降。"
              "横屏第四波两项都增加。每个位置只有六对，无法分离卡片状态翻转本身的成本。", "",
              "## WebKit 横屏第四波", "",
              "甲、乙按每批第一对的先测版本区分，甲先测基线，乙先测发布页，此后逐对交替。"
              "每版每对用第 9131 至 9190 帧之间连续 59 个间隔，批内六对，合计 708 个。"
              "固定 T=19，严格大于 19 计作长间隔。", ""] + table
    web = data["webkit"]
    for label, batch in zip("甲乙", web["batches"]):
        lines.append(aggregate(label, batch["pooled"]))
    lines += [aggregate("合计", web["pooled"]), "",
              "| 批次与对次 | 先测 | P95 | 长间隔数 | 首尾跨度 | 截至 19 之差 | 超额之差 | 跨度之差 |",
              "|---|---|---|---|---|---|---|---|"]
    for label, batch in zip("甲乙", web["batches"]):
        for p in batch["pairs"]:
            lines.append(aggregate(f"{label}{p['pair']} | {LABELS[p['first']]}", p))
    lines += ["", "两批发布页长间隔次数都增加。乙批的超额累计却减少，说明次数和超出幅度需要分开看。"
              f"合计跨度差 {web['pooled']['delta']['total']:g} ms 中，甲批占 "
              f"{web['batches'][0]['pooled']['delta']['total']:g} ms。"
              "十二段计时分别求差再相加，未连接相邻遍次。", "",
              "### 改动统计阈值后的合计", "",
              "| T | 超阈次数 | 截至阈值之差 | 超额之差 |", "|---|---|---|---|"]
    for item in web["sensitivity"]:
        lines.append(f"| {item['limit']} | {both(item, 'over')} | {item['delta']['capped']:+g} | "
                     f"{item['delta']['excess']:+g} |")
    lines += ["", "改用 25 ms 时，两版的超阈次数与超额之差方向都和 19 ms 时相反。"
              "改阈值只影响分解，不会改变原始 P95。两版共享模拟位置，运行负载仍可能不同。"
              "记录缺少 GPU 完成时间、系统调度与真机测量，无法据此归因或推断设备帧率。", ""]
    return "\n".join(lines)


def verify(data, write=False):
    out = source.OUTPUT
    require(out.resolve() == source.ROOT.resolve() / "sprout-readability" / "perf", "unsafe output")
    for name, body in (("review.json", json.dumps(data, ensure_ascii=False, indent=2) + "\n"),
                       ("review.md", report(data))):
        path = out / name
        require(path.resolve().parent == out.resolve() and not path.is_symlink(), "unsafe output")
        if write and not path.exists():
            with path.open("xb") as stream:
                stream.write(body.encode())
        require(path.read_bytes() == body.encode(), f"stale report {name}")


if __name__ == "__main__":
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("--write", action="store_true", help="Create missing reports only")
    verify(audit(), parser.parse_args().write)
    print("Verified per-run Chromium costs and WebKit callback spans")
