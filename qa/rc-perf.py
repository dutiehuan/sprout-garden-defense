"""Serial 3.2.0 release measurements. Default invocation only verifies saved evidence."""
import argparse
from datetime import datetime, timezone
from itertools import pairwise
import json
import os
from pathlib import Path
from statistics import median
import subprocess

from webkit_tail import BUILDS, PERF, blocks, check, digest, q, read, unique_windows

ROOT = PERF["ROOT"]
RC = ROOT / ".build/rc320"
PAGE = "萌芽保卫战.html"
OLD = RC / "before" / PAGE
SAMPLER = ROOT / "tests/battle-render.cjs"
JOBS = (("chromium", "current-first"), ("webkit", "previous-first"), ("webkit", "current-first"))


def pin(current):
    check(digest(OLD) == "6840f43ff8fb6d9c74ecc465864ccc68a16e237d723936a1a2fad1c9ec9507f8",
          "wrong 3.1.0 control")
    check(current.is_relative_to(RC) and current.name == PAGE and current.read_bytes() == (ROOT / PAGE).read_bytes()
          and digest(current) != digest(OLD), "candidate differs from root entry")
    marker = current.with_name("build.sha256")
    if marker.exists():
        check(marker.read_text("utf-8-sig").strip().lower() == digest(current), "wrong build manifest")
    return {file.relative_to(ROOT).as_posix(): digest(file) for file in (OLD, current, SAMPLER)}


def sample(out, current):
    inputs = pin(current)
    out.mkdir(exist_ok=False)
    runtime = ROOT / ".build/webkit-check"
    env = dict(os.environ, NODE_PATH=str(runtime / "node_modules"),
               PLAYWRIGHT_BROWSERS_PATH=str(runtime / "browsers"))
    for engine, order in JOBS:
        path = out / f"{engine}-{order}"
        path.mkdir()
        print(path.name, "started", flush=True)
        start = datetime.now(timezone.utc)
        with (path / "sampler.log").open("xb") as log:
            subprocess.run(["node", SAMPLER, engine, path, OLD, current, "6", "total", "crossing", order],
                           env=env, cwd=ROOT, stdout=log, stderr=subprocess.STDOUT, check=True)
        end = datetime.now(timezone.utc)
        check(inputs == pin(current), "input changed during measurement")
        meta = dict(inputs=inputs, start=start.isoformat(), end=end.isoformat(),
                    raw=digest(path / "battle.json"))
        with (path / "run.json").open("x", encoding="utf8") as f:
            json.dump(meta, f, indent=2)
        print(path.name, "completed", round((end-start).total_seconds()), "s", flush=True)


def verify_pages(folder, current):
    source = SAMPLER.read_bytes()
    body = source[source.index(b"function fixture()"):source.index(b"function instrument(")].rstrip()
    marker = b"reset(profile.last,profile.deck);"
    for name, page in zip(BUILDS, (OLD, current)):
        data = page.read_bytes()
        check(data.count(marker) == 1, "ambiguous instrumentation marker")
        expected = data.replace(marker, b"(" + body + b")();" + marker)
        check((folder / (name + ".html")).read_bytes() == expected, "instrumented page mismatch")


def audit(out, current):
    inputs = pin(current)
    prior = None
    records, evidence = {}, {}
    for engine, order in JOBS:
        tag = f"{engine}-{order}"
        folder = out / tag
        verify_pages(folder, current)
        meta = read(folder / "run.json")
        raw = folder / "battle.json"
        check(inputs == meta["inputs"] and digest(raw) == meta["raw"], f"{tag} inputs or samples changed")
        begin, end = (datetime.fromisoformat(meta[key]) for key in ("start", "end"))
        check(begin.tzinfo and end.tzinfo and begin < end and (prior is None or begin >= prior), "job overlap")
        prior = end
        data = read(raw)
        PERF["audit_battle"](data, digest(OLD), digest(current), engine, crossing=True, expected_order=order)
        for other in records.values():
            check(all(data[k] == other[k] for k in ("states", "sizes", "crossings")), "simulation drift")
            if engine == other["engine"]:
                check(data["version"] == other["version"], "browser version changed between batches")
        records[tag] = data
        evidence[tag] = dict(meta, version=data["version"])
    count = unique_windows(records)
    check(count == len(JOBS)*6*2*2*2, "unexpected window count")
    return records, evidence, count


def summarize(samples, slots):
    """Accumulate only adjacent callbacks in the same 60-frame window."""
    work = [f["ms"] for sample in samples for f in sample]
    crossing = [f["ms"] for sample in samples for i, f in enumerate(sample) if i in slots]
    gaps = [b["raf"] - a["raf"] for sample in samples for a, b in pairwise(sample)]
    check(len(work) == 60*len(samples) and len(gaps) == 59*len(samples), "wave boundaries")
    totals = {
        str(limit): dict(count=sum(g > limit for g in gaps),
                         excess=round(sum(max(g - limit, 0) for g in gaps), 3))
        for limit in (19, 25, 33)
    }
    return dict(frames=len(work), p95=q(work), p99=q(work, 99), crossings=len(crossing),
                crossingP95=q(crossing), intervals=len(gaps), gapP95=q(gaps), gapP99=q(gaps, 99),
                maxGap=round(max(gaps), 3), totals=totals,
                firstFrame=[round(run[0]["ms"], 3) for run in samples],
                workByPair=[q([f["ms"] for f in run]) for run in samples],
                gapByPair=[q([b["raf"] - a["raf"] for a, b in pairwise(run)]) for run in samples])


def row(group, data, view, wave):
    samples = {name: [run for d in data for run in blocks(d, view, wave, name)] for name in BUILDS}
    slots = {r["i"] % 60 for r in data[0]["crossings"] if r["i"] // 60 == wave-3}
    result = {name: summarize(runs, slots) for name, runs in samples.items()}
    for key in ("workByPair", "gapByPair"):
        previous, current = [result[name][key] for name in BUILDS]
        delta = [round(b-a, 3) for a, b in zip(previous, current, strict=True)]
        result[key] = dict(delta=delta, median=round(median(delta), 3),
                           higher=sum(x > 0 for x in delta), lower=sum(x < 0 for x in delta))
    if len(samples["current"]) > 1:
        sensitivity = {"p95": [], "crossingP95": [], "gapP95": []}
        for i in range(len(samples["current"])):
            a, b = [summarize(runs[:i] + runs[i+1:], slots) for runs in samples.values()]
            for key in sensitivity:
                sensitivity[key].append(round(b[key] - a[key], 3))
        result["leaveOnePairOut"] = sensitivity
    return dict(group=group, view=view, wave=wave, **result)


def assemble(out, current):
    records, evidence, windows = audit(out, current)
    groups = {"chromium": [records["chromium-current-first"]],
              "webkit": [records["webkit-previous-first"], records["webkit-current-first"]]}
    groups.update({k: [v] for k, v in records.items() if k.startswith("webkit-")})
    rows = [row(tag, results, view, wave) for tag, results in groups.items()
            for view in PERF["VIEWS"] for wave in (3, 4)]
    return dict(previous=digest(OLD), current=digest(current), windows=windows, frames=windows*60,
                intervals=windows*59, evidence=evidence, rows=rows)


def markdown(data):
    lines = ["# 3.2.0 第 50 关高密度战斗与回调长尾", "",
             f"3.1.0 控制页 {data['previous']} → 3.2.0 独立候选页 {data['current']}。", "",
             "同机串行，DPR 2，种子 2751，关音频，按实战顺序种植和收集，每次回调推进 1/60 秒。"
             "每波预热 24 帧，实测 7171–7230、9131–9190，逐帧比较 12 个模拟状态字段与价格翻转位置。"
             "每帧含首领、至少 5 位敌人、18 颗子弹和 30 个特效。", "",
             f"两版合计 {data['windows']} 个不重复窗口，{data['frames']} 帧，"
             f"{data['intervals']} 个同波相邻回调间隔。"
             "每一批 6 对，两版先测顺序逐对交替，WebKit 两批首对反序。"
             "每组数字从 3.1.0 到 3.2.0，计时单位为毫秒。P95、P99 取向上取整秩，"
             "跨价帧指阳光余额变化使至少一张卡改变可购买状态的帧。", "",
             "## 更新与绘制提交", "",
             "| 浏览器 | 视口 | 波 | 每版帧数 | P95 | P99 | 跨价帧数 | 跨价 P95 | 每对 P95 差中位数 |",
             "|---|---|---:|---:|---:|---:|---:|---:|---:|"]
    pooled = [r for r in data["rows"] if r["group"] in ("chromium", "webkit")]

    def pair(r, *keys):
        values = [r[n] for n in BUILDS]
        for key in keys:
            values = [v[key] for v in values]
        return " → ".join(str(v) for v in values)

    for r in pooled:
        lines.append(f"| {r['group']} | {r['view']} | {r['wave']} | {r['current']['frames']} | "
                     f"{pair(r,'p95')} | {pair(r,'p99')} | {r['current']['crossings']} | "
                     f"{pair(r,'crossingP95')} | {r['workByPair']['median']:+g} |")
    lines += ["", "## 同一波内的回调间隔", "",
              "末两行把 WebKit 横屏第 4 波分批列出。长间隔沿用严格大于 19 ms 的观察口径，"
              "超额只累计超过 19 ms 的部分。超过 25 ms 和 33 ms 的次数另列。", "",
              "| 浏览器或批次 | 视口 | 波 | 每版间隔数 | P95 | P99 | >19 | 超额 | >25 | >33 |",
              "|---|---|---:|---:|---:|---:|---:|---:|---:|---:|"]
    for r in data["rows"]:
        if r not in pooled and (r["view"] != "844x390" or r["wave"] != 4):
            continue
        lines.append(f"| {r['group']} | {r['view']} | {r['wave']} | {r['current']['intervals']} | "
                     f"{pair(r,'gapP95')} | {pair(r,'gapP99')} | {pair(r,'totals','19','count')} | "
                     f"{pair(r,'totals','19','excess')} | {pair(r,'totals','25','count')} | "
                     f"{pair(r,'totals','33','count')} |")
    lines += ["", "## 重点窗口的敏感度", "",
              "每次同时移去两个版本的同一对，重新计算全体剩余值的 P95，"
              "以下范围为候选页减控制页。范围跨过 0 表示移去一对就可能改变方向，"
              "不能把这些重叠的子样本当作独立复测。", "",
              "| 浏览器 | 视口 | 波 | 全窗 P95 差 | 跨价 P95 差 | 间隔 P95 差 |",
              "|---|---|---:|---:|---:|---:|"]
    for r in pooled:
        if (r["view"], r["wave"]) not in (("390x844", 3), ("844x390", 4)):
            continue
        spans = [f"{min(vals):+g} 至 {max(vals):+g}" for vals in r["leaveOnePairOut"].values()]
        lines.append(f"| {r['group']} | {r['view']} | {r['wave']} | " + " | ".join(spans) + " |")
    lines += ["", "## 可复查范围", "",
              "主线程提交计时不含 GPU 完成时间。回调间隔还受浏览器调度和本机负载影响。"
              "不以桌面观测推断真机帧率，不预设时间阈值作为通过门槛。"
              "[完整逐对分解及文件哈希](summary.json)。", ""]
    for tag, value in data["evidence"].items():
        lines.append(f"- [{tag}]({tag}/battle.json) 浏览器 {value['version']}，"
                     f"[起止时间与输入摘要]({tag}/run.json)")
    return "\n".join(lines) + "\n"


def report(out, current, write):
    data = assemble(out, current)
    files = {"summary.json": json.dumps(data, ensure_ascii=False, indent=2) + "\n",
             "summary.md": markdown(data)}
    for name, body in files.items():
        file = out / name
        if write and not file.exists():
            with file.open("x", encoding="utf8", newline="\n") as f:
                f.write(body)
        check(file.read_bytes() == body.encode(), "changed summary " + name)
    print(data["current"], data["windows"], "distinct windows verified")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--sample", action="store_true", help="create a new result directory")
    parser.add_argument("--write", action="store_true", help="write the first verified summary")
    parser.add_argument("--candidate", type=Path, default=RC / "release" / PAGE)
    parser.add_argument("--out", type=Path, default=RC / "perf")
    args = parser.parse_args()
    out, current = args.out.resolve(), args.candidate.resolve()
    check(out.parent == RC and out.name.startswith("perf"), "use .build/rc320/perf*")
    if args.sample:
        sample(out, current)
    else:
        report(out, current, args.write)


if __name__ == "__main__":
    main()
