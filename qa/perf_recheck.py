"""Verify published performance audits in place and locate late WebKit callbacks."""
import argparse
import json
import re
from datetime import datetime
from pathlib import Path

if __package__:
    from . import webkit_tail as tail
else:
    import webkit_tail as tail

perf = tail.PERF
check = tail.check


def verify_saved(folder, expected, name, markdown, data_name="audit.json"):
    saved = tail.read(folder / data_name)
    # In Python a boolean and 0/1 compare equal. Keep JSON types distinct.
    check(json.dumps(saved, sort_keys=True) == json.dumps(expected, sort_keys=True),
          f"{folder.name}/{data_name} disagrees with source")
    check((folder / name).read_text("utf-8-sig") == markdown, f"{folder.name}/{name} disagrees with source")


FIXED = ("fixed-chromium-total", "fixed-chromium-layers", "fixed-webkit-total")
RELEASE = ("release-webkit", "release-chromium")


def verify_sampler_log(log, raw, tag):
    """Match the independent console copy to the previously recomputed JSON."""
    def stats(row):
        return "{ " + ", ".join(f"{k}: {row[k]}" for k in ("median", "p95", "mean")) + " }"

    expected = []
    for r in raw["summary"]:
        means = ", ".join(f"{k}: {v['mean']}" for k, v in r["parts"].items())
        layers = "{ " + means + " }" if means else "{}"
        expected.append(f"{r['viewport']} {r['first']} {r['name']} {stats(r['ms'])} "
                        f"rAF {stats(r['rafGap'])} mean by layer {layers}")
    values, _, table = log.partition("┌")
    check(values.split() == " ".join(expected).split(), f"sampler log {tag} measurements")
    lines = table.splitlines()
    check(len(lines) == 8 and lines[0].endswith("┐") and lines[2].startswith("├")
          and lines[-1].startswith("└"), f"sampler log {tag} table")
    columns = "(index) viewport first framesPerBuild pooledP95 medianChange lower equal higher".split()
    rows = [columns]
    for i, r in enumerate(raw["paired"]):
        a, b = r["pooledP95"]
        rows.append([str(i), repr(r["viewport"]), str(r["first"]), str(r["framesPerBuild"]),
                     f"[ {a}, {b} ]", *(str(r[k]) for k in columns[5:])])
    for line, row in zip([lines[1], *lines[3:-1]], rows, strict=True):
        check([cell.strip() for cell in line.split("│")] == ["", *row, ""],
              f"sampler log {tag} paired values")


def check_schedule(starts, fixed, release):
    """Require an unambiguous sequence. The sampler logs second-resolution starts and rounded durations."""
    labels = FIXED + RELEASE
    check(len(starts) == len(labels) and len(fixed) == len(FIXED) and len(release) == len(RELEASE),
          "missing or repeated timing job")
    previous = None
    for tag, begin, end in zip(labels, starts, fixed + release):
        check(begin.startswith(tag + " start ") and re.fullmatch(tag + r" 0 [1-9]\d*s", end),
              f"timing job {tag}")
        stamp = datetime.strptime(begin.removeprefix(tag + " start "), "%H:%M:%S")
        seconds = stamp.hour * 3600 + stamp.minute * 60 + stamp.second
        if previous:
            last, duration = previous
            elapsed = (seconds - last) % 86400
            check(duration - 1 <= elapsed < 43200, f"overlapping or reversed timing job {tag}")
        previous = seconds, int(end.split()[-1][:-1])


def verify_batches(archive, total):
    def lines(name):
        return (archive / name).read_text("utf-8-sig").splitlines()
    check_schedule(lines("timing.log"), lines("fixed-jobs.log"), lines("release-jobs.log"))
    # The tail audit already reconstructs the three WebKit crossing pairs of HTML pages.
    # All four additional batches use byte-identical builds, checked by perf.audit.
    tail.verify_pages(archive, (*FIXED, "release-chromium"))
    records = {}
    for tag in FIXED + RELEASE:
        raw = archive / tag / "battle.json"
        check(tail.digest(raw) == total["groups"][tag]["rawSha256"], f"changed raw data {tag}")
        records[tag] = tail.read(raw)
    for tag in ("previous-first", "current-first"):
        records[tag] = tail.read(archive / "webkit-tail" / tag / "battle.json")
    for tag, raw in records.items():
        log = (archive / (tag + ".log") if tag in FIXED + RELEASE else
               archive / "webkit-tail" / tag / "sampler.log")
        verify_sampler_log(log.read_text("utf-8-sig"), raw, tag)
    # 6 batches of 6 pairs, one of 4 pairs, 2 builds, 2 viewports, 2 waves.
    check(tail.unique_windows(records) == (6 * 6 + 4) * 2 * 2 * 2, "incomplete sample inventory")


def pair_windows(batch, data, view, wave):
    """Classify by the actual first version of each pair, not the batch name."""
    offset = 60 * (wave - 3)
    crossing = {c["i"] - offset for c in data["crossings"] if offset <= c["i"] < offset + 60}
    runs = [r for r in data["runs"] if r["viewport"] == view]
    check(len(runs) == 12, "expected six pairs")
    for pair in range(6):
        a, b = runs[2 * pair:2 * pair + 2]
        check(a["pair"] == b["pair"] == pair and {a["name"], b["name"]} == set(tail.BUILDS),
              "unmatched callback pair")
        groups = {}
        for r in (a, b):
            block = r["frames"][offset:offset + 60]
            check(len(block) == 60, "incomplete callback window")
            groups[r["name"]] = [(end["raf"] - start["raf"], i in crossing, i + data["starts"][wave - 3])
                                 for i, (start, end) in enumerate(zip(block, block[1:]))]
        yield dict(batch=batch, pair=pair + 1, first=a["name"], groups=groups)


def summarize(pairs, view, wave):
    row = dict(viewport=view, wave=wave, pairs=len(pairs))
    for version in tail.BUILDS:
        gaps = []
        late = []
        crossings = 0
        for pair in pairs:
            for gap, crossed, frame in pair["groups"][version]:
                gaps.append(gap)
                crossings += int(crossed)
                if gap > 25:
                    late.append(dict(batch=pair["batch"], pair=pair["pair"], frame=frame,
                                     gap=gap, afterCrossing=crossed))
        row[version] = dict(n=len(gaps), p95=tail.q(gaps), over25=len(late), afterCrossing=crossings,
                            lateCrossing=sum(v["afterCrossing"] for v in late), events=late)
    return row


def recheck(archive, *, baseline_of=None):
    total = perf["audit"](archive)
    total["rejected"] = perf["negative_tests"](archive, total)
    verify_saved(archive / "perf-audit", total, "audit.md", perf["report"](total))
    root = archive / "webkit-tail"
    original = tail.audit(archive, baseline_of=baseline_of)
    verify_saved(root, original, "summary.md", tail.report(original))
    verify_batches(archive, total)
    check(total["groups"]["release-webkit"]["rawSha256"] == original["hashes"]["original"],
          "different release sources")
    samples = {}
    for tag, digest in original["hashes"].items():
        raw = (archive / "release-webkit" if tag == "original" else root / tag) / "battle.json"
        check(tail.digest(raw) == digest, "changed raw source")
        samples[tag] = tail.read(raw)
    rows = []
    for group in ("original", "repeat"):
        for expected in original["rows"][group]:
            view, wave = expected["viewport"], expected["wave"]
            pairs = [p for tag, sample in samples.items() if (tag == "original") == (group == "original")
                     for p in pair_windows(tag, sample, view, wave)]
            combined = summarize(pairs, view, wave)
            for version in tail.BUILDS:
                check(all(combined[version][k] == expected[version][k] for k in ("n", "p95", "over25")),
                      "callback counts differ")
            rows.append(dict(group=group, **combined))
            if group == "repeat":
                for first in tail.BUILDS:
                    subset = [p for p in pairs if p["first"] == first]
                    check(len(subset) == 6, "unbalanced first version")
                    rows.append(dict(group=first, **summarize(subset, view, wave)))
    return dict(previous=original["previous"], current=original["current"], hashes=original["hashes"], rows=rows)


def report(result):
    lines = ["# WebKit 逐对先测顺序与跨价后的回调", "",
             f"基线 {result['previous']} → 本版 {result['current']}", "",
             "[高密度审计](../perf-audit/audit.md)和[回调复测](summary.md)的 Markdown 与 JSON "
             "均与原始记录复算一致。下表按每对记录实际先测的版本拆分两批复测。"
             "每组各含 6 对，每版 354 个间隔。每波第一个至倒数第二个回调为间隔起点，"
             "不跨波或跨遍，按全部间隔计算 P95。后两列均按基线 → 本版列出。", "",
             "| 视口 | 波 | 每对先测 | 间隔 P95 ms | 超过 25 ms 次数 |", "|---|---|---|---|---|"]
    for row in result["rows"]:
        if row["group"] in tail.BUILDS:
            first = "基线" if row["group"] == "previous" else "本版"
            lines.append(f"| {row['viewport']} | {row['wave']} | {first} | "
                         f"{perf['values'](row, 'p95')} | {perf['values'](row, 'over25')} |")
    lines += ["", "## 跨价帧到下一次回调", "",
              "分子为超过 25 ms 的间隔数，分母为同类间隔总数。只把起点发生可购状态翻转的间隔列为跨价后。"
              "[逐次明细](order.json)给出批次名、从 1 开始的对次和起点模拟帧号。"
              "复测合计与分组是相同样本的不同汇总，不重复计数。", "",
              "| 批次 | 视口 | 波 | 跨价后 基线 → 本版 | 其余 基线 → 本版 |", "|---|---|---|---|---|"]
    for row in result["rows"]:
        if row["group"] not in ("original", "repeat"):
            continue
        batch = "原批" if row["group"] == "original" else "两批复测"
        a, b = [row[v] for v in tail.BUILDS]
        crossed = " → ".join(f"{r['lateCrossing']}/{r['afterCrossing']}" for r in (a, b))
        other = " → ".join(f"{r['over25'] - r['lateCrossing']}/{r['n'] - r['afterCrossing']}" for r in (a, b))
        lines.append(f"| {batch} | {row['viewport']} | {row['wave']} | {crossed} | {other} |")
    lines += ["", "先测顺序分组只描述样本差异。间隔和起点事件的时间关系不能确定卡顿原因或真机帧率。", ""]
    return "\n".join(lines)


def verify_order(archive, *, baseline_of=None):
    result = recheck(archive, baseline_of=baseline_of)
    folder = archive / "webkit-tail"
    verify_saved(folder, result, "order.md", report(result), "order.json")
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("--verify", action="store_true", help="Verify all saved reports without writing.")
    args = parser.parse_args()
    if args.verify:
        result = verify_order(args.archive)
        print("Verified 7 batches, 14 instrumented pages, 320 windows and saved reports", result["current"])
    else:
        result = recheck(args.archive)
        folder = args.archive / "webkit-tail"
        targets = {"order.json": json.dumps(result, indent=2) + "\n", "order.md": report(result)}
        for name, text in targets.items():
            path = folder / name
            if path.exists():
                check(path.read_text("utf-8-sig") == text, f"{name} differs, preserve for inspection")
        for name, text in targets.items():
            if not (folder / name).exists():
                with (folder / name).open("x", encoding="utf-8") as out:
                    out.write(text)
        print("Verified both saved performance audits and WebKit order groups", result["current"])
