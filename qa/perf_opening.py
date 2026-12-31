"""Recompute the existing menu and early-battle captures without launching a browser."""
import argparse
import math
from pathlib import Path

if __package__:
    from . import webkit_tail as tail
else:
    import webkit_tail as tail

check, read, digest = tail.check, tail.read, tail.digest
number = tail.PERF["number"]


def rounded(value):
    return math.floor(value * 100 + .5) / 100


def rank(values, percent):
    return rounded(sorted(values)[(len(values) * percent - 1) // 100])


def summarize(build, expected_name, expected_hash, size):
    rows = build["runs"]
    check(build["name"] == expected_name and build["sha256"] == expected_hash
          and build["bytes"] == size and len(rows) == 8, "opening build or run count")
    draws, fps = [], []
    samples = {False: [], True: []}
    for i, row in enumerate(rows):
        check(row["portrait"] is (i % 4 >= 2) and row["ready"] == "1"
              and number(row["menuReadyMs"]) and ("draws" in row) == (i % 2 == 0),
              f"menu/viewport {i}")
        counters = ["lawns", "callbacks"]
        if i % 2 == 0:
            counters.extend(["lawnsInSettings", "pauseCallbacks", "carts", "cardPaints"])
        check(all(type(row[k]) is int and row[k] == 0 for k in counters), f"idle work {i}")
        if i % 2:
            continue
        check(all(row[k] is True for k in ("backdrop", "frozen", "resumed")) and
              row["phase"] == "play" and row["resumeFrames"] == 8 and number(row["settingsMs"]),
              f"pause/resume {i}")
        drops = row["drops"]
        check(drops == dict(n=20, initial=dict(lookups=1, lit=[0]), overlap=dict(lookups=1, lit=[20]),
                            collected=25, correct=True) and drops["correct"] is True
              and all(type(drops[key]["lookups"]) is int and type(drops[key]["lit"][0]) is int
                      for key in ("initial", "overlap")), f"pickup {i}")
        raw = row["draws"]
        check(len(raw) == 60 and all(len(f) == 2 and all(map(number, f)) for f in raw), f"draws {i}")
        gaps = [b[0] - a[0] for a, b in zip(raw, raw[1:])]
        check(min(gaps) > 0, f"clock {i}")
        fps.append(rounded(59000 / (raw[-1][0] - raw[0][0])))
        check(fps[-1] == row["fps"], f"draw rate {i}")
        draws.extend(d for _, d in raw)
        samples[row["portrait"]].append((raw, gaps))
    summary = dict(menuReadyMs=rank([r["menuReadyMs"] for r in rows], 50),
                   settingsMs=rank([r["settingsMs"] for r in rows[::2]], 50), fps=fps,
                   drawMs=rank(draws, 50), drawP95Ms=rank(draws, 95), lawnsOnHome=0,
                   lawnsInSettings=0, homeFrames=0, pauseFrames=0, cartDraws=0, cardPaints=0)
    check(tail.PERF["no_booleans"](build["summary"]) and build["summary"] == summary, "opening summary")
    views = {}
    for portrait, runs in samples.items():
        work = [d for raw, _ in runs for _, d in raw]
        gaps = [d for _, intervals in runs for d in intervals]
        views["390x844" if portrait else "844x390"] = (
            rank(work, 95), rank(gaps, 95), rank(gaps, 99), rounded(max(gaps)), sum(d > 25 for d in gaps))
    return views


def audit(archive):
    pair = read(archive / "pair.json")
    current = pair["current"]
    check(digest(tail.PERF["ROOT"] / "萌芽保卫战.html") == current and
          (archive / "perf.done").read_text("utf-8-sig").strip().lower() == current, "opening candidate")
    test = (archive / "check/tests/garden-performance.cjs").read_bytes()
    check(test == (tail.PERF["ROOT"] / "tests/garden-performance.cjs").read_bytes(), "opening sampler")
    fixture = test[test.index(b"function fixture()"):test.index(b"function make(")].rstrip()
    marker = b"reset(profile.last,profile.deck);"
    lines = ["# 主菜单与开局绘制复算", "", f"基线 {pair['previous']} → 本版 {current}", "",
             "按引擎和版本分别核对 8 次菜单、4 次开局、暂停及恢复、重叠阳光拾取和两份注入探针的网页。"
             "各视口每版 2 遍，共 120 次绘制、118 个相邻绘制起点间隔。每遍 60 次绘制，遍与遍之间不连算。"
             "以下均按基线 → 本版列出，时间单位为毫秒。起点取 render 调用时的 performance.now()，"
             "与第 50 关固定模拟的 rAF 时间戳口径不同。", "",
             "| 引擎 | 视口 | 纯绘制 P95 | 起点间隔 P95 | P99 | 最长 | 超过 25 ms 次数 |",
             "|---|---|---|---|---|---|---|"]
    for engine in tail.PERF["ENGINES"]:
        folder = archive / ("perf-" + engine)
        data = read(folder / "performance.json")
        fixed = read(archive / f"fixed-{engine}-total/battle.json")
        check(data["engine"] == engine and data["version"] == fixed["version"] and
              len(data["builds"]) == 2 and data["errors"] == [], "opening header")
        results = []
        for build, name, source in zip(data["builds"], tail.BUILDS, ("baseline", "check")):
            path = archive / source / "萌芽保卫战.html"
            html = path.read_bytes()
            check(digest(path) == pair[name] and html.count(marker) == 1, "opening source")
            probe = html.replace(marker, b"(" + fixture + b")();" + marker)
            probe = probe.replace(b"</script>", b"window.menuReadyMs=performance.now();</script>", 1)
            check((folder / (name + ".html")).read_bytes() == probe, "opening injected page")
            results.append(summarize(build, name, pair[name], len(html)))
        for view in tail.PERF["VIEWS"]:
            values = [f"{a:g} → {b:g}" for a, b in zip(results[0][view], results[1][view])]
            lines.append(f"| [{engine}](perf-{engine}/performance.json) | {view} | " +
                         " | ".join(values) + " |")
    lines += ["", "开局样本较短，不能用来推断整局帧率、真机性能或长间隔的具体原因。", ""]
    return "\n".join(lines)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    args = parser.parse_args()
    result = audit(args.archive)
    target = args.archive / "opening.md"
    if target.exists():
        check(target.read_text("utf-8-sig") == result, "opening.md changed")
    else:
        with target.open("x", encoding="utf-8") as stream:
            stream.write(result)
    print(result)
