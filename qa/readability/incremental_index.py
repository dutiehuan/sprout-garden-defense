"""Verify the eight local reports without launching a browser. --write updates only this index."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys
from urllib.parse import unquote, urlsplit

import turn_review as turn

HERE, ROOT = turn.HERE, turn.ROOT
OUT = ROOT / ".build/sprout-readability"
MD, JSON = OUT / "evidence-index.md", OUT / "evidence-index.json"
RELEASE, PRIOR, LONG = turn.reading.RELEASE, turn.reading.BEFORE, turn.reading.AFTER
WAVE = "6ed4a7c4109bf44ad568d169f67f8c5059de44113c64145bf9e5cfebf0741b0b"
REPORTS = {
    "arena/summary": ("arena_reading", "长题字号与截图", "独立长题页", "局部验证"),
    "turn/summary": ("turn_review", "长题旋屏、底边与四席实战", "四席各次试验分列", "仍有同步偏差"),
    "wave/summary": ("wave_readable", "波数墨迹与首触遮挡", "独立波数页", "局部验证"),
    "wave/residual": ("wave_residual", "木牌外差分", "波数页对原版", "待归因"),
    "media/detail": ("media_detail", "美术逐项与音乐轨", "发布存档", "技术材料"),
    "media/review": ("media_review", "共同弱边和音效接缝", "发布存档", "待真人评审"),
    "perf/tail-pairs": ("perf_tail_pairs", "第 50 关配对 P95", "发布存档对基线", "待归因"),
    "perf/review": ("perf_review", "跨价和回调耗时分解", "发布存档对基线", "待归因"),
}
PINS = {"发布页": (ROOT / "萌芽保卫战.html", RELEASE), "原四席候选": (turn.reading.PRIOR, PRIOR),
        "长题页": (turn.reading.TRIAL, LONG), "波数页": (OUT / "wave/波数试验.html", WAVE)}
PINS.update({turn.LABELS[k]: pair for k, pair in turn.PAGES.items() if k != "base"})
check, digest = turn.check, turn.digest


def relative(p):
    return p.relative_to(ROOT).as_posix()


def pin_pages():
    result = {}
    for name, (path, expected) in PINS.items():
        check(digest(path) == expected, "page hash " + name)
        result[name] = {"file": relative(path), "sha256": expected}
    check(len(set(v["sha256"] for v in result.values())) == len(PINS), "page reuse")
    return result


def reports():
    return {key: json.loads((OUT / (key + ".json")).read_bytes()) for key in REPORTS}


def bounds(r):
    check(set(r) == set(REPORTS), "report set")
    a, t, w, residual, detail, media, tail, perf = (r[k] for k in REPORTS)
    for item in (a, t, w, residual, detail, media):
        check(item["humanReview"] is False, "human sign-off")
    check(a["deviceReview"] is t["deviceReview"] is t["packaged"] is w["realDevice"]
          is residual["realDevice"] is False, "device or package claim")
    check(a["release"] == w["release"] == residual["releasePage"] == detail["build"] == media["build"]
          == RELEASE and a["prior"] == PRIOR and a["trial"] == LONG and w["page"] == residual["trialPage"] == WAVE,
          "crossed evidence")
    check(t["pages"] == {k: pair[1] for k, pair in turn.PAGES.items()}, "turn scope")
    check(media["detailSha256"] == digest(OUT/"media/detail.json")
          and perf["indexSha256"] == digest(OUT/"perf/tail-pairs.json"), "parent report hash")
    check(tail["builds"] == perf["builds"] and perf["builds"][1] == {"name": "current", "sha256": RELEASE},
          "performance scope")
    for e in turn.reading.ENGINES:
        c = t["engines"][e]["captures"]
        check(c["settle"]["live"]["deck"] == 696 and c["cross"]["live"]["deck"] == 86
              and c["cross"]["live"]["measurements"] == 344 and c["cross"]["live"]["fullscreen"] is (e == "chromium"),
              "deck or fullscreen")
        check([x["frame"] for x in w["engines"][e]["rows"]] == [1200, 3200, 7180, 7560, 9190],
              "wave frames")
    check(len(detail["art"]) == len(media["art"]) == 24 and sum(len(a["samples"]) for a in detail["art"]) == 80
          and len(detail["audio"]) == 12 and len(media["audio"]) == 9, "media inventory")
    counts = residual["location"]["groups"]
    check(sum(residual["above24"].values()) == sum(v["above24"] for v in counts.values())
          == w["engines"]["chromium"]["difference"]["outsideAbove24"] == 237, "residual count")
    return [
        "320 和 390 宽时，两端各 696 题。低于 11 px 的题干分别由 177、140 降至 0。",
        "原长题页底边 34.34375 px 贴线。定高页每端 17 次同尺寸切换无越线，实战仍有画布延后。"
        "定高页按 86 题各测四席，帧回调页按 696 题轮席。",
        f"10 次首触，三字段共 {sum(row['ink']['allPixels'] for g in w['engines'].values() for row in g['rows']):,} 个参考像素。"
        "末波行高 11.5 px、数字 9 px。",
        f"Chromium 第 9190 帧 237 个超限像素中，{counts['icon']['above24']+counts['plantedIcon']['above24']} 个"
        "在有插图映射的卡片或种植格。WebKit 木牌外相同。",
        "24 项美术、80 处样本，12 条音乐轨与对照吻合。真人签核仍为空。",
        f"按席位展开 {sum(len(v['rows']) for v in media['art'])} 对。48 kHz 中断的两个短窗受接缝单步主导，未验证扬声器输出。",
        "Chromium 竖三与横四跨价 P95 分别为 " + "、".join(
            " → ".join(map(str, v["full"]["p95"])) for v in tail["chromium"]) + " ms。",
        f"WebKit 横四 708 对回调间隔 P95 为 19 → 21 ms，累计差 {perf['webkit']['pooled']['delta']['total']:+g} ms。"
        "累计差不能说明单帧瓶颈。",
    ]


def audit_links(doc, body):
    links = re.findall(r"\[[^\]\n]*\]\(([^)\n]+)\)", body)
    check(len(links) == body.count("]("), "unparsed link")
    for link in links:
        u = urlsplit(link)
        name = unquote(u.path)
        check(name and not (u.scheme or u.netloc or u.query or u.fragment or "\\" in name or Path(name).is_absolute()),
              "nonlocal link")
        target = (doc.parent / name).resolve()
        allowed = (OUT, turn.reading.BASE, HERE)
        check(any(target.is_relative_to(base) for base in allowed) or target == ROOT / "萌芽保卫战.html",
              "outside evidence")
        pending = doc == MD and target == JSON
        check(pending or target.is_file(), "missing link " + name)
    return len(links)


def inventory():
    # The machine index omits its own bytes. Rebuild both files on every read.
    files = [p for p in OUT.rglob("*") if p.is_file() and p not in (JSON, MD)]
    files += [p for p in HERE.iterdir() if p.suffix in {".cjs", ".css", ".py"}]
    for p in files:
        check(not p.is_symlink() and p.resolve() == p, "unexpected indirection")
    return {relative(p): digest(p) for p in sorted(files)}


def rerun():
    for module, *_ in REPORTS.values():
        # Default mode of every report compares its outputs byte for byte.
        subprocess.run([sys.executable, "-B", "-X", "utf8", str(HERE / (module + ".py"))],
                       check=True, cwd=ROOT, stdout=subprocess.DEVNULL)


def assemble():
    pages = pin_pages()
    notes = bounds(reports())
    expected = {OUT / (key + ".md") for key in REPORTS}
    check(set(OUT.rglob("*.md")) - {MD} == expected, "unindexed Markdown")
    counts = {relative(p): audit_links(p, p.read_text("utf8")) for p in sorted(expected)}
    lines = ["# 萌芽保卫战 · 可读性增量证据", "",
             "本目录独立于 [sprout-1855 发布记录](../sprout-1855/evidence-index.md)。"
             "桌面离线试验未入包，原版验收仅适用于原版。各页按自己的记录列示，真人美术、真机多人触摸、"
             "系统音频焦点、听感及 iOS 签名仍待完成。", "",
             "## 报告", "", "| 报告 | 依据 | 状态 | 关键结果 |", "|---|---|---|---|"]
    for (key, (_, title, scope, status)), note in zip(REPORTS.items(), notes, strict=True):
        lines.append(f"| [{title}]({key}.md) | {scope} | {status} | {note} |")
    lines += ["", "## 页面 SHA-256", ""]
    for name, (path, sha) in PINS.items():
        link = Path(os.path.relpath(path, OUT)).as_posix()
        lines.append(f"- [{name}]({link}) `{sha}`")
    lines += ["", "## 离线核验", "", "运行 `python -B -X utf8 qa/readability/incremental_index.py`。"
              "程序只读复算八份报告，核对页面、原始记录和脚本摘要。"
              "[逐文件摘要及链接计数](evidence-index.json)不含索引 JSON 自身。", ""]
    counts[relative(MD)] = audit_links(MD, "\n".join(lines))
    total = sum(counts.values())
    files = inventory()
    lines += [f"共 {len(counts)} 份 Markdown，{total} 个本地文件链接，缺失 0。"
              f"记录 {len(files)} 个增量目录文件和脚本的 SHA-256，另计本页摘要。", ""]
    body = "\n".join(lines).encode()
    index = dict(pages=pages, reports=list(REPORTS), files=files, markdownSha256=hashlib.sha256(body).hexdigest(),
                 links=dict(documents=len(counts), count=total, missing=0, byDocument=counts),
                 humanReview=False, deviceReview=False, packaged=False)
    return {MD: body, JSON: (json.dumps(index, ensure_ascii=False, indent=2) + "\n").encode()}


def run(write=False):
    rerun()
    files = assemble()
    for path in files:
        check(path.parent == OUT and path.resolve() == path and not path.is_symlink(), "unsafe index target")
    if write:
        for path, data in files.items():
            path.write_bytes(data)
    for path, data in files.items():
        check(path.read_bytes() == data, "stale " + path.name)
    return json.loads(files[JSON])


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--write", action="store_true")
    data = run(parser.parse_args().write)
    print(len(data["reports"]), "reports,", len(data["files"]), "files,", data["links"]["count"], "links")
