"""Audit two independent, counterbalanced WebKit runs against the archived release."""
import json
import runpy
import sys
from datetime import datetime
from itertools import groupby
from pathlib import Path

PERF = runpy.run_path(str(Path(__file__).with_name("perf-audit.py")))
check, read, digest, q = (PERF[k] for k in ("check", "read", "digest", "quantile"))
BUILDS = PERF["BUILDS"]
ORDERS = {"original": "current-first", "previous-first": "previous-first", "current-first": "current-first"}


def blocks(data, view, wave, version):
    start = (wave - 3) * 60
    return [r["frames"][start:start + 60] for r in data["runs"]
            if r["name"] == version and r["viewport"] == view]


def distribution(runs):
    gaps = [[b["raf"] - a["raf"] for a, b in zip(block, block[1:])] for block in runs]
    pooled = [t for g in gaps for t in g]
    work = [f["ms"] for block in runs for f in block]
    preceding = [block[i]["ms"] for block, g in zip(runs, gaps) for i, t in enumerate(g) if t > 25]
    streak = max((sum(1 for _ in group) for g in gaps for late, group in
                  groupby(g, lambda t: t > 25) if late), default=0)
    return dict(n=len(pooled), p95=q(pooled), p99=q(pooled, 99), maximum=max(pooled), longestStreak=streak,
                over25=len(preceding), over25ByPair=PERF["gap_counts"](runs),
                workP95=q(work), maxBeforeLate=max(preceding, default=None),
                p95ByPair=[q(g) for g in gaps])


def compare(records, view, wave):
    samples = {name: [run for data in records for run in blocks(data, view, wave, name)] for name in BUILDS}
    row = {name: distribution(sample) for name, sample in samples.items()}
    a, b = [row[k]["p95ByPair"] for k in BUILDS]
    row["delta"] = [y - x for x, y in zip(a, b)]
    row["leaveOneOut"] = []
    for omit in range(len(a)):
        old, new = [distribution(s[:omit] + s[omit+1:])["p95"] for s in samples.values()]
        row["leaveOneOut"].append(new - old)
    return dict(row, viewport=view, wave=wave)


def unique_windows(records):
    """Reject even one replayed wave, including reordering or a clock offset."""
    seen = {}
    for tag, data in records.items():
        for run in data['runs']:
            for i in (0, 60):
                frames = run['frames'][i:i + 60]
                key = tuple((f['raf'] - frames[0]['raf'], f['ms']) for f in frames)
                label = (tag, run['viewport'], run['pair'], run['name'], 3 + i // 60)
                check(key not in seen, f"duplicate batch window: {seen.get(key)} / {label}")
                seen[key] = label
    return len(seen)


def verify_jobs(log):
    lines = log.splitlines()
    check(len(lines) == 4, "incomplete or repeated WebKit jobs")
    previous = None
    for line, order, status in zip(lines, ['previous-first']*2 + ['current-first']*2,
                                   ['start', 'exit 0']*2):
        prefix, stamp = line.rsplit(' ', 1)
        time = datetime.fromisoformat(stamp)
        check(prefix == f"{order} {status}" and time.tzinfo is not None and
              (previous is None or time > previous), "invalid WebKit job history")
        previous = time


def verify_pages(directory, folders=('release-webkit', 'webkit-tail/previous-first', 'webkit-tail/current-first')):
    # The saved pages must match the instrumented build, not merely its JSON label.
    test = (directory/'check/tests/battle-render.cjs').read_bytes()
    check(test == (PERF['ROOT']/'tests/battle-render.cjs').read_bytes(), "sampler changed")
    marker = b'reset(profile.last,profile.deck);'
    probe = test[test.index(b'function fixture()'):test.index(b'function instrument(')].rstrip()
    for name, file in zip(BUILDS, ['baseline/萌芽保卫战.html', 'ipa.html']):
        html = (directory/file).read_bytes()
        check(html.count(marker) == 1, "ambiguous fixture target")
        expected = html.replace(marker, b'(' + probe + b')();' + marker)
        for folder in folders:
            check((directory/folder/(name+'.html')).read_bytes() == expected, f"sample page {folder} {name}")


def audit(directory, *, baseline_of=None):
    out = directory / "webkit-tail"
    pair = read(directory / "pair.json")
    base, current = pair["previous"], pair["current"]
    live = PERF["ROOT"] / "萌芽保卫战.html"
    if baseline_of is not None:
        # History may only supply the exact baseline of the active release.
        successor = read(baseline_of / "pair.json")
        check(successor["current"] == digest(live) != current and successor["previous"] == current,
              "archive is not the baseline of the live release")
        live = baseline_of / "baseline" / live.name
    check(digest(directory / "baseline" / "萌芽保卫战.html") == base and
          digest(directory / "ipa.html") == current and digest(live) == current,
          "HTML mismatch")
    records, hashes = {}, {}
    for tag, order in ORDERS.items():
        path = (directory / "release-webkit" if tag == "original" else out / tag) / "battle.json"
        value = read(path)
        PERF["audit_battle"](value, base, current, "webkit", crossing=True, expected_order=order)
        if records:
            ref = records["original"]
            check(all(value[k] == ref[k] for k in ("states", "sizes", "version", "crossings")), "replay drift")
            check(all(value["runs"] != data["runs"] for data in records.values()), "duplicate batch")
        hashes[tag] = digest(path)
        records[tag] = value
    count = unique_windows(records)
    verify_jobs((out/'jobs.log').read_text('utf-8-sig'))
    verify_pages(directory)
    for group in ('perf', 'mobile', 'dense-webkit', 'gallery-webkit'):
        check((directory / (group + '.done')).read_text('utf-8-sig').strip().lower() == current, group + '.done')
    groups = {tag: [data] for tag, data in records.items()}
    groups["repeat"] = [records["previous-first"], records["current-first"]]
    return dict(previous=base, current=current, version=records["original"]["version"], hashes=hashes, distinctWindows=count,
                rows={tag: [compare(data, view, wave) for view in PERF["VIEWS"] for wave in (3, 4)]
                      for tag, data in groups.items()})


def report(result):
    lines = [f"# WebKit {result['version']} 高密度回调复测", "",
             f"基线 {result['previous']} → 本版 {result['current']}", "",
             "沿用第 50 关第 3、4 波跨价场景，DPR 2，固定种子 2751，音频关闭。"
             "每批独立启动 WebKit，每对交替先测的版本。每遍每波保留 60 帧，只取同一遍同一波的 59 个回调间隔。"
             "P95 和 P99 按全部间隔向上取整秩，严格大于 25 ms 才计入长间隔。"
             "两批复测合并时不计原批。没有删除首对或异常值。", "",
             "[原批](../release-webkit/battle.json) · [先基线](previous-first/battle.json) · "
             "[先本版](current-first/battle.json) · [逐对数据](audit.json) · [执行记录](jobs.log)", "",
             "各列按基线 → 本版列出。时间单位为毫秒，间隔数为每版数量。", "",
             "| 批次 | 视口 | 波 | 间隔数 | 间隔 P95 | P99 | 最长 | 超 25 次数 | 更新加绘制 P95 |",
             "|---|---|---|---|---|---|---|---|---|"]
    labels = ["原批", "先基线", "先本版", "两批复测"]
    for tag, rows in zip(labels, result["rows"].values()):
        for r in rows:
            values = [PERF["values"](r, k) for k in ("p95", "p99", "maximum", "over25", "workP95")]
            lines.append(f"| {tag} | {r['viewport']} | {r['wave']} | {r['current']['n']} | " + " | ".join(values) + " |")
    lines += ["", "## 复测逐对差异", "",
              "比较每一对的回调间隔 P95。末列每次同时去掉两版的同一对，重算其余各遍合并 P95 的本版减基线差值，"
              "仅用于衡量对单对样本的敏感性。", "",
              "| 视口 | 波 | 降 / 平 / 升 | 基线超 25 次数 | 本版超 25 次数 | 逐对剔除范围 ms |",
              "|---|---|---|---|---|---|"]
    for r in result["rows"]["repeat"]:
        d, leave = r["delta"], r["leaveOneOut"]
        trend = f"{sum(x < 0 for x in d)} / {d.count(0)} / {sum(x > 0 for x in d)}"
        counts = [" ".join(map(str, r[k]["over25ByPair"])) for k in BUILDS]
        lines.append(f"| {r['viewport']} | {r['wave']} | {trend} | {counts[0]} | {counts[1]} | "
                     f"{min(leave):g} 至 {max(leave):g} |")
    lines += ["", "## 超过 25 ms 的相邻回调", "",
              f"已对照两批起止时间、六份注入计时探针的网页和 {result['distinctWindows']} 段独立的 60 帧记录。"
              "逐段按相对时间戳和主线程耗时检查，未发现整段复用。"
              "连续次数不跨波或跨遍。前帧耗时取长间隔起点对应的更新加绘制最大值，无长间隔记为 —。", "",
              "| 批次 | 视口 | 波 | 最长连续次数 | 前帧耗时上限 ms |", "|---|---|---|---|---|"]
    for label, group in [('原批', 'original'), ('两批复测', 'repeat')]:
        for row in result['rows'][group]:
            duration = " → ".join("—" if row[k]['maxBeforeLate'] is None else
                                  f"{row[k]['maxBeforeLate']:g}" for k in BUILDS)
            lines.append(f"| {label} | {row['viewport']} | {row['wave']} | "
                         f"{PERF['values'](row, 'longestStreak')} | {duration} |")
    lines += ["", "回调间隔受浏览器调度等因素影响，更新加绘制只反映主线程提交耗时。"
              "以上观测无法确定长间隔的起因或推断真机帧率。", ""]
    return "\n".join(lines)


if __name__ == "__main__":
    folder = Path(sys.argv[1])
    result = audit(folder)
    dest = folder / "webkit-tail"
    (dest / "audit.json").write_text(json.dumps(result, indent=2) + "\n", encoding="utf8")
    (dest / "summary.md").write_text(report(result), encoding="utf8")
    print("WebKit tail audit complete", result["current"])
