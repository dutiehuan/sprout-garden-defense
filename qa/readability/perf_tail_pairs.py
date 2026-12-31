"""Offline paired sensitivity analysis for the sprout-1855 release traces only."""
from argparse import ArgumentParser
from collections import Counter
from hashlib import sha256
from itertools import combinations
import json
from math import isfinite
from pathlib import Path
from statistics import median


ROOT = Path(__file__).resolve().parents[2] / ".build"
ARCHIVE = ROOT / "sprout-1855"
OUTPUT = ROOT / "sprout-readability" / "perf"
VERSIONS = ("previous", "current")
CHROME = "release-chromium"
REPEATS = ("webkit-tail/previous-first", "webkit-tail/current-first")
TARGETS = (("390x844", 3), ("844x390", 4))
# Bind the source manifest as well as the three battle.json hashes it contains.
PINS = {
    "perf-audit/influence.json": "a85db1b5b93354b220684cf1840fd379678d6cf5b04e6a92ab37e4ef7ca84919",
    "perf-audit/influence.md": "ba7c71d9ebe4b4a65a81c87c539dc2e3e7975af1d6934f34748f44ef1b33706e",
}


def require(condition, message):
    if not condition:
        raise ValueError(message)


def checked_bytes(path, expected):
    content = path.read_bytes()
    require(sha256(content).hexdigest() == expected, f"changed source {path.name}")
    return content


def rank(n):
    return (95 * n + 99) // 100


def p95(values):
    ordered = sorted(values)
    require(ordered, "empty P95")
    return ordered[rank(len(ordered)) - 1]


def pairs(raw, viewport, wave):
    """Preserve actual run order, then align versions by pair and simulation frame."""
    runs = [r for r in raw["runs"] if r["viewport"] == viewport]
    require(len(runs) == 12, "expected six pairs")
    offset = (wave - 3) * 60
    order = VERSIONS if raw["order"] == "previous-first" else VERSIONS[::-1]
    for i in range(6):
        selected = runs[i * 2:i * 2 + 2]
        require(tuple(r["name"] for r in selected) == order and
                all(type(r["pair"]) is int and r["pair"] == i for r in selected),
                "unpaired run or wrong order")
        blocks = {}
        for run in selected:
            require(len(run["frames"]) == 120, "incomplete run")
            block = run["frames"][offset:offset + 60]
            require(all(type(f[k]) in (int, float) and isfinite(f[k]) and f[k] >= 0
                        for f in block for k in ("raf", "ms")), "invalid timing")
            require(all(a["raf"] < b["raf"] for a, b in zip(block, block[1:])),
                    "nonmonotonic callbacks")
            blocks[run["name"]] = block
        yield i + 1, order[0], blocks
        order = order[::-1]


def crossings(raw, wave):
    offset = (wave - 3) * 60
    positions = [c["i"] - offset for c in raw["crossings"] if offset <= c["i"] < offset + 60]
    require(positions == sorted(set(positions)) and len(positions) == (4 if wave == 3 else 6),
            "wrong crossing positions")
    return positions


def event(block, i, positions):
    # Only measured neighbors from this run and wave. No imputation at frame 7171.
    near = [j for j in range(max(0, i - 2), min(60, i + 3)) if j not in positions]
    require(i in positions and near, "no measured neighbors")
    cost = round(block[i]["ms"], 3)
    local = median(round(block[j]["ms"], 3) for j in near)
    return dict(ms=cost, neighbors=len(near), local=round(local, 4), excess=round(cost - local, 4))


def event_stats(rows):
    def by_version(key):
        return [p95(r[v][key] for r in rows) for v in VERSIONS]

    a, b = by_version("ms")
    delta = [round(r["current"]["ms"] - r["previous"]["ms"], 3) for r in rows]
    return dict(n=len(rows), rank=rank(len(rows)), p95=[a, b], change=round(b - a, 3),
                lower=sum(x < 0 for x in delta), equal=delta.count(0), higher=sum(x > 0 for x in delta),
                localP95=by_version("local"), excessP95=by_version("excess"))


def chromium(raw, viewport, wave, ref):
    positions = crossings(raw, wave)
    start = raw["starts"][wave - 3]
    rows = [dict(pair=i, first=first, frame=start + j,
                 **{v: event(blocks[v], j, positions) for v in VERSIONS})
            for i, first, blocks in pairs(raw, viewport, wave) for j in positions]
    full = event_stats(rows)
    for v, value in zip(VERSIONS, full["p95"]):
        require((full["n"], full["rank"], value) == tuple(ref[v][k] for k in ("n", "rank", "p95")),
                "crossing P95 differs from archive")
    orders = {v: event_stats([r for r in rows if r["first"] == v]) for v in VERSIONS}
    excluded = [dict(omit=list(omit), **event_stats([r for r in rows if r["pair"] not in omit]))
                for omit in combinations(range(1, 7), 2)]
    return dict(viewport=viewport, wave=wave, full=full, first=orders, omitTwo=excluded, events=rows)


def edges(raw, tag):
    positions = crossings(raw, 4)
    for pair, first, blocks in pairs(raw, "844x390", 4):
        for j in range(59):
            item = dict(batch=tag, pair=pair, first=first, frame=raw["starts"][1] + j,
                        crossingStart=j in positions, crossingEnd=j + 1 in positions)
            for v in VERSIONS:
                a, b = blocks[v][j:j + 2]
                item[v] = dict(gap=b["raf"] - a["raf"], start=a["ms"], end=b["ms"])
            yield item


def quiet(row):
    return (not row["crossingStart"] and not row["crossingEnd"] and
            all(max(row[v]["start"], row[v]["end"]) <= 2 for v in VERSIONS))


def interval_stats(rows):
    old, new = [{i for i, r in enumerate(rows) if r[v]["gap"] > 19} for v in VERSIONS]
    return dict(n=len(rows), p95=[p95(r[v]["gap"] for r in rows) for v in VERSIONS],
                previousOnly=len(old - new), currentOnly=len(new - old), both=len(old & new),
                neither=len(rows) - len(old | new))


def work_stats(rows, version):
    slow = [r for r in rows if r[version]["gap"] > 19]
    light = [r for r in slow if r[version]["start"] <= 2]
    heavy = [r for r in slow if r[version]["start"] > 2]
    return dict(over19=len(slow), over25=sum(r[version]["gap"] > 25 for r in slow),
                lightStarts=len(light), lightEnds=sum(r[version]["end"] <= 2 for r in light),
                lightCrossings=sum(r["crossingStart"] for r in light),
                lightOver25=sum(r[version]["gap"] > 25 for r in light),
                heavyFrames=sorted(r["frame"] for r in heavy))


def webkit(samples, ref):
    rows = [r for tag in REPEATS for r in edges(samples[tag], tag)]
    require(len({(r["batch"], r["pair"], r["frame"]) for r in rows}) == len(rows) == 708,
            "duplicate or missing intervals")
    full = interval_stats(rows)
    work = {v: work_stats(rows, v) for v in VERSIONS}
    for v, value in zip(VERSIONS, full["p95"]):
        stats = dict(n=full["n"], p95=value, workP95=2,
                     **{k: work[v][k] for k in ("over19", "over25", "lightStarts")})
        require(all(ref[v][k] == x for k, x in stats.items()), "WebKit differs from archive")
    orders = {v: interval_stats([r for r in rows if r["first"] == v]) for v in VERSIONS}
    return dict(full=full, first=orders, work=work, quiet=interval_stats([r for r in rows if quiet(r)]),
                tails=[r for r in rows if any(r[v]["gap"] > 19 for v in VERSIONS)])


def audit():
    manifest = json.loads(checked_bytes(ARCHIVE / "perf-audit/influence.json", PINS["perf-audit/influence.json"]))
    checked_bytes(ARCHIVE / "perf-audit/influence.md", PINS["perf-audit/influence.md"])
    hashes, samples = PINS.copy(), {}
    builds = [dict(name=v, sha256=manifest[v]) for v in VERSIONS]
    for tag in (CHROME, *REPEATS):
        name = tag + "/battle.json"
        hashes[name] = manifest["hashes"][tag]
        raw = json.loads(checked_bytes(ARCHIVE / name, hashes[name]))
        engine, order = ("chromium", "current-first") if tag == CHROME else ("webkit", tag.split("/")[-1])
        require(raw["builds"] == builds and raw["engine"] == engine and raw["order"] == order and
                raw["scope"] == "update+render" and raw["mode"] == "total" and raw["dpr"] == 2 and
                raw["scenario"] == "crossing" and raw["starts"] == [7171, 9131] and raw["errors"] == [],
                f"wrong source {tag}")
        if tag != CHROME:
            require(all(raw[k] == samples[CHROME][k] for k in ("crossings", "states", "sizes")),
                    "replay mismatch")
        samples[tag] = raw
    ref = {(r["viewport"], r["wave"]): r for r in manifest["rows"]}
    return dict(archive=ARCHIVE.name, builds=builds, hashes=hashes,
                chromium=[chromium(samples[CHROME], *key, ref[key]["chromium"]) for key in TARGETS],
                webkit=webkit(samples, ref[("844x390", 4)]["webkit"]))


def report(data):
    def both(values):
        return " → ".join(f"{v:g}" for v in values)

    lines = ["# 第 50 关跨价和长间隔配对复核", "",
             "只读 [sprout-1855 存档](../../sprout-1855/perf-audit/influence.md)。"
             "固定种子 2751，DPR 2，关闭音频。统计单位为毫秒，P95 按向上取整秩。"
             "数据来自发布页对照，未采集新样本，不能用于候选页验收。"
             "[三份原始记录的哈希、逐次事件与所有超限配对](tail-pairs.json)。", "",
             "基线和发布页 SHA-256 依次为 " + " → ".join("`" + b["sha256"] + "`" for b in data["builds"]) + "。", "",
             "## Chromium 跨价帧的更新加绘制", "",
             "同一视口、波、对次和模拟帧配对。按每对实际先测版本分组，每组仅三对，分组 P95 落在最大值。"
             "邻帧取同遍同波前后各两帧内未跨价帧的中位数，首个记录帧 7171 只有后两帧。"
             "先逐次计算跨价帧减邻帧中位数，再取 P95。它只描述局部耗时变化，不能分离跨价操作的开销。", "",
             "| 视口 | 波 | 先测 | 秩 / 数量 | 跨价 P95 | 配对降 / 平 / 升 | 邻帧中位数 P95 | 相对邻帧增量 P95 |",
             "|---|---|---|---|---|---|---|---|"]
    for item in data["chromium"]:
        for label, stats in (("合计", item["full"]), ("基线", item["first"]["previous"]),
                             ("发布页", item["first"]["current"])):
            lines.append(f"| {item['viewport']} | {item['wave']} | {label} | {stats['rank']} / {stats['n']} | "
                         f"{both(stats['p95'])} | {stats['lower']} / {stats['equal']} / {stats['higher']} | "
                         f"{both(stats['localP95'])} | {both(stats['excessP95'])} |")
    lines += ["", "同时移去两版相同的任意两对，穷举六对中的 15 种组合。"
              "第三波剩余 16 个样本，P95 变为最大值。第四波剩余 24 个，P95 仍取第二高。"
              "以下变化为发布页减基线。组合互相重叠，仅衡量对样本的敏感性，保留上表全部原始观测。", ""]
    for item in data["chromium"]:
        changes = [r["change"] for r in item["omitTwo"]]
        minimum = min(changes)
        removed = "、".join(" 和第 ".join(map(str, r["omit"])) for r in item["omitTwo"] if r["change"] == minimum)
        lines.append(f"- {item['viewport']} 第 {item['wave']} 波有 {sum(c > 0 for c in changes)}/15 组上升，"
                     f"变化范围 {minimum:+g} 至 {max(changes):+g}。移去第 {removed} 对时最小。")
    web = data["webkit"]
    lines += ["", "## WebKit 横屏第四波回调", "",
              "两批复测分开配对，按批次、对次和同一模拟帧起点对齐。每遍只用波内相邻的 59 个间隔。"
              "长间隔严格大于 19 ms。末行只保留两版起点与终点更新加绘制都 ≤2 ms，且两端都未跨价的配对。"
              "筛选在计算相邻间隔之后完成，不跨缺口拼接。", "",
              "| 条件 | 配对数 | P95 | 仅基线长 | 仅发布页长 | 两版均长 | 两版均未超限 |",
              "|---|---|---|---|---|---|---|"]
    for name, row in (("全部", web["full"]), ("先测基线", web["first"]["previous"]),
                      ("先测发布页", web["first"]["current"]), ("两端低耗时且未跨价", web["quiet"])):
        lines.append(f"| {name} | {row['n']} | {both(row['p95'])} | {row['previousOnly']} | "
                     f"{row['currentOnly']} | {row['both']} | {row['neither']} |")
    work = web["work"]["current"]
    heavy = "、".join(f"{frame} 共 {n} 次" for frame, n in Counter(work["heavyFrames"]).items())
    lines += ["", f"发布页 {work['over19']} 个长间隔里，{work['lightStarts']} 个起点用时 ≤2 ms。"
              f"其中 {work['lightEnds']} 个终点也 ≤2 ms，{work['lightCrossings']} 个起点跨价，"
              f"{work['lightOver25']} 个间隔超过 25 ms。这些条件可重合。"
              f"其余长间隔的起点用时超过 2 ms，分布在模拟帧 {heavy}。", "",
              "回调间隔和更新加绘制来自不同计时范围。终点耗时发生在间隔之后。"
              "相同模拟位置不保证系统负载相同，缺少 GPU 完成、浏览器调度和设备记录。"
              "即使筛选后差距仍在，也无法确定长尾成因、真机帧率或改动的因果影响。", ""]
    return "\n".join(lines)


def verify(data, write=False):
    # Exclusive creation only. Never update any file in the release archive.
    require(OUTPUT.resolve() == ROOT.resolve() / "sprout-readability" / "perf", "unsafe output")
    if write:
        OUTPUT.mkdir(parents=True, exist_ok=True)
    for name, body in (("tail-pairs.json", json.dumps(data, ensure_ascii=False, indent=2) + "\n"),
                       ("tail-pairs.md", report(data))):
        path = OUTPUT / name
        require(path.resolve().parent == OUTPUT.resolve() and not path.is_symlink(), "unsafe output")
        if write and not path.exists():
            with path.open("x", encoding="utf-8", newline="\n") as stream:
                stream.write(body)
        require(path.read_bytes() == body.encode("utf-8"), f"stale report {name}")


if __name__ == "__main__":
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("--write", action="store_true", help="Create only missing reports")
    verify(audit(), parser.parse_args().write)
    print("Verified release-crossing pairs and matched WebKit intervals")
