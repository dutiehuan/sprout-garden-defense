"""Build a versioned evidence index and audit Markdown links without recapturing."""
import argparse
import json
import re
import unittest
import urllib.parse
from pathlib import Path

if __package__:
    from . import (arena_audit, arena_crosscheck, arena_drag_audit, arena_layout, arena_responsive,
                    arena_stagger_audit, art_phase, art_technical, av_integrity, perf_influence)
    from .release_evidence import audit as release_audit
else:
    import arena_audit, arena_crosscheck, arena_drag_audit, arena_layout, arena_responsive
    import arena_stagger_audit, art_phase, art_technical, av_integrity, perf_influence
    from release_evidence import audit as release_audit


LINK = re.compile(r"!?\[[^\]]*\]\(([^)]+)\)")
HISTORICAL_PREFIX = ".build/sprout-1727/"


def parse_links(text):
    """Return Markdown destinations, excluding anchors and web links."""
    result = []
    for raw in LINK.findall(text):
        target = raw.strip().split()[0] if raw.strip() else ""
        if not target or target.startswith(("#", "http:", "https:", "mailto:")):
            continue
        result.append(target)
    return result


def resolve_link(source, target, project_root):
    """Resolve archive-root links and ordinary document-relative links."""
    path = urllib.parse.unquote(target.split("#", 1)[0])
    if path.startswith(".build/"):
        return (project_root / path).resolve()
    return (source.parent / path).resolve()


def audit_links(project_root, documents, previews=None):
    """Audit links and keep intentional old-archive references separate."""
    rows = []
    project_root = project_root.resolve()
    previews = previews or {}
    documents = set(map(Path,documents))
    for source in sorted(documents, key=lambda p: p.as_posix()):
        text = previews[source] if source in previews else source.read_text("utf-8", errors="replace")
        for target in parse_links(text):
            resolved = resolve_link(source, target, project_root)
            if resolved.exists():
                status = "ok"
            elif resolved.is_relative_to(project_root / HISTORICAL_PREFIX):
                status = "historical-missing"
            else:
                status = "missing"
            rows.append({
                "source": source.relative_to(project_root).as_posix(),
                "target": target,
                "resolved": resolved.relative_to(project_root).as_posix()
                if resolved.is_relative_to(project_root) else str(resolved),
                "status": status,
            })
    return {
        "documents": len(documents),
        "links": len(rows),
        "ok": sum(row["status"] == "ok" for row in rows),
        "historicalMissing": sum(row["status"] == "historical-missing" for row in rows),
        "missing": sum(row["status"] == "missing" for row in rows),
        "rows": rows,
    }


def suite_ids(folder):
    """Discover case names without running tests or collecting any new measurements."""
    def visit(suite):
        for case in suite:
            if isinstance(case, unittest.TestSuite):
                yield from visit(case)
            else:
                yield case.id()
    loader = unittest.TestLoader()
    names = list(visit(loader.discover(str(folder), pattern="test_*.py")))
    if loader.errors or not names or len(set(names)) != len(names):
        raise ValueError("unreliable QA test inventory")
    return set(names)


def test_result(path, sources=(), expected=None):
    """A stale, partial, concatenated or non-passing verbose log cannot certify a suite."""
    if not path.is_file():
        return "缺失", "找不到单测日志。"
    data = path.read_text("utf-8-sig", errors="replace")
    if any(p.stat().st_mtime_ns > path.stat().st_mtime_ns for p in sources):
        return "待复核", "有 QA 源文件比单测日志更新。"
    summaries = re.findall(r"^Ran \d+ tests? in ", data, re.M)
    match = re.search(r"^Ran ([1-9]\d*) tests? in \d+(?:\.\d+)?s\s+OK\s*\Z", data, re.M)
    cases = re.findall(r"^\S+ \(([^)\n]+)\) \.\.\. ok$", data, re.M)
    if len(summaries) != 1 or not match or len(set(cases)) != len(cases) or len(cases) != int(match[1]):
        return "待复核", "未得到一份完整、无跳过且通过数与明细一致的日志。"
    if expected is not None and set(cases) != expected:
        return "待复核", "日志用例与当前全套单测清单不符。"
    return "通过", f"单测日志含 {len(cases)} 个不同的成功用例，与全套清单和运行摘要一致。"


def same_text(path, actual):
    if path.read_text("utf8").strip() != actual.strip():
        raise ValueError(f"stale report {path.parent.name}/{path.name}")


def verify_pair(stem, expected, render):
    """Recompute JSON and the reader-facing report from the same observations."""
    if json.loads(stem.with_suffix(".json").read_text("utf8")) != json.loads(json.dumps(expected, allow_nan=False)):
        raise ValueError(f"stale data {stem}")
    same_text(stem.with_suffix(".md"), render(expected))


def _check_rows(base, release):
    root = base.parent.parent
    status, detail = test_result(base/"qa-unittest.log", (root/"qa").glob("*.py"), suite_ids(root/"qa"))
    arena_crosscheck.verify(base)
    for path, audit in [("arena-audit/summary.md", arena_audit.audit),
                        ("arena-layout/summary.md", arena_layout.audit),
                        ("arena-next/summary.md", arena_drag_audit.audit),
                        ("arena-stagger/audit.md", arena_stagger_audit.audit)]:
        same_text(base/path, audit(base))
    candidate = arena_responsive.run(base)
    c, w = (candidate["engines"][k] for k in ("chromium", "webkit"))
    # This also replays the phase, underlay, DOM, delta and gray reports.
    art, png = art_technical.inspect(base)
    verify_pair(base/"art-next/technical", art, art_technical.markdown)
    if (base/"art-next/technical.png").read_bytes() != png:
        raise ValueError("stale art comparison image")
    phase = json.loads((base/"art-next/phase.json").read_text("utf8"))
    same_text(base/"art-next/phase.md", art_phase.markdown(phase))
    day = phase["day"]
    av = av_integrity.inspect(base)
    verify_pair(base/"av-integrity/summary", av, av_integrity.markdown)
    waves = av["waves"]
    ratios = [r["ratio"] for r in av["audio"] if "ratio" in r]
    perf = perf_influence.audit(base)
    verify_pair(base/"perf-audit/influence", perf, perf_influence.report)
    if {av["sha256"], phase["build"], art["build"], perf["current"], candidate["release"]} != {release["sha256"]}:
        raise ValueError("mixed release")
    def p95(engine, viewport, wave):
        [row] = [r[engine] for r in perf["rows"] if r["viewport"] == viewport and r["wave"] == wave]
        return "→".join(f"{row[v]['p95']:g}" for v in ("previous", "current"))
    def row(name, status, path, detail):
        return dict(name=name, status=status, path=path, detail=detail)
    return [
        row("发布包与来源清单", "通过", "pair.json",
            f"按清单复核 {release['groups']} 组、{release['jobs']} 个子任务、{release['packages']} 个安装包。"),
        row("qa 全套单测", status, "qa-unittest.log", detail),
        row("日间卡位与奖励金币定帧", "通过", "art-next/phase.md",
            f"两版定帧的日间差异 {day['changed']:,} 像素，卡框外 {day['outsideCards']}。金币显隐恢复逐像素复核。"),
        row("发布页四人短屏", "待关注", "arena-layout/summary.md",
            f"每端有 {len(c['originalFaults'])} 次同步越界，指定蓄力姿态头像高 {c['originalCharge']['boss']:.2f} CSS px。"),
        row("独立四人战场候选页", "局部验证", "arena-responsive/summary.md",
            f"未入包。321×400 蓄力头像高 {c['charge']['height']:.2f} CSS px。每端 {c['layouts']} 组布局未见越界。"
            f"WebKit 头像与晶核同步到回调后移动最多 {w['maxShift']:.2f} px，长题压力字号最低 {w['minFont']} px。"),
        row("发布页全屏战场与技能", "局部验证", "arena-audit/summary.md",
            "读取两端巡逻、技能、旋屏和中断数据。Chromium 全屏，WebKit 非全屏。"),
        row("发布页错峰四指", "桌面验证", "arena-stagger/audit.md", "复算 Chromium 触点归属、答题锁定与技能结算。"),
        row("发布页跨席拖动", "桌面验证", "arena-next/summary.md", "Chromium 双指拖动，WebKit 用鼠标拖动及逐席触摸。"),
        row("波数遮挡与首触", "局部验证", "wave-retained/summary.md",
            f"密集与安全区共 {len(waves)} 次首触、{sum(r['allLabels'] for r in waves):,} 个参考像素未超限。"),
        row("离线音频焦点", "局部验证", "audio-focus/summary.md", "混音与 PCM 已复算。系统音频焦点和真人听感尚未验证。"),
        row("波数字形与音效截断", "待关注", "av-integrity/summary.md",
            f"波数墨迹最低 {min(r['heightCss'] for r in waves):g} CSS px。{len(ratios)} 次模拟中断的单步变化为"
            f"此前最大值的 {min(ratios):.2f}–{max(ratios):.2f} 倍。"),
        row("第 50 关高密度 P95", "待关注", "perf-audit/diagnostics.md",
            f"Chromium 跨价帧竖三 {p95('chromium','390x844',3)} ms，横四 {p95('chromium','844x390',4)} ms。"),
        row("WebKit 帧间隔长尾", "待关注", "perf-audit/influence.md",
            f"第四波竖屏回调 P95 {p95('webkit','390x844',4)} ms，横屏 {p95('webkit','844x390',4)} ms。"
            "报告包含剔除重复峰值两侧间隔的敏感性检查。"),
        row("美术逐项技术复核", "技术材料", "art-next/technical.md",
            f"{len(art['cards'])} 项、{sum(len(r['samples']) for r in art['cards'])} 处样本和日夜边缘对照图。"),
        row("美术真人签核与 iOS", "未完成", "art-next/review.html",
            "24 项真人美术判定仍为空，iOS 包为 unsigned。"),
    ]


def inspect(base):
    """Validate the new index's destinations in memory, including on its first write."""
    base = Path(base).resolve()
    root = base.parent.parent
    release = release_audit(base)
    pair = json.loads((base/"pair.json").read_text("utf8"))
    report = dict(archive=base.name, build=release["sha256"], previous=pair["previous"],
                  humanReview=False, iosSigned=False, release=release, checks=_check_rows(base,release))
    index = base/"evidence-index.md"
    documents = {root/"HANDOFF.md", index, *base.rglob("*.md")}
    destinations = "\n".join(f"[report]({r['path']})" for r in report["checks"])
    report["links"] = audit_links(root, documents, {index:destinations})
    if parse_links(markdown(report)) != parse_links(destinations):
        raise ValueError("index links were not audited")
    return report


def markdown(report):
    lines = [
        "# 当前版本证据索引",
        "",
        f"归档 `{report['archive']}`，本版 SHA-256 `{report['build']}`，上版 `{report['previous']}`。",
        "技术证据与人工签核分开记录。`humanReview=false` 表示没有代替真人美术判定。",
        "",
        "## 证据清单",
        "",
        "| 项目 | 状态 | 报告 | 说明 |",
        "|---|---|---|---|",
    ]
    for row in report["checks"]:
        lines.append(f"| {row['name']} | {row['status']} | [{row['path']}]({row['path']}) | {row['detail']} |")
    release = report["release"]
    lines += [
        "",
        "## 发布审计摘要",
        "",
        f"{release['groups']} 组任务、{release['jobs']} 个子任务、{release['sources']} 份源码、"
        f"{release['originals']} 个美术原始文件、{release['artifacts']} 个产物、"
        f"{release['pages']} 个网页、{release['packages']} 个安装包均按当前哈希复核。",
        "",
        "## Markdown 链接审计",
        "",
        f"扫描 {report['links']['documents']} 份 Markdown，共 {report['links']['links']} 个文件链接。"
        f"当前存在 {report['links']['ok']} 个，历史旧归档缺失 {report['links']['historicalMissing']} 个，"
        f"当前版缺失 {report['links']['missing']} 个。",
        "",
        "历史旧归档链接来自 previous-handoff.md，目标是 sprout-1727，不纳入当前版本完整性。"
        "当前版缺失数必须为 0。",
        "",
        "## 链接明细",
        "",
        "| 来源 | 目标 | 状态 |",
        "|---|---|---|",
    ]
    for row in report["links"]["rows"]:
        if row["status"] != "ok":
            lines.append(f"| `{row['source']}` | `{row['target']}` | {row['status']} |")
    if report["links"]["missing"] == 0 and report["links"]["historicalMissing"] == 0:
        lines.append("| — | — | 全部存在 |")
    return "\n".join(lines) + "\n"


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", nargs="?", default=".build/sprout-1855")
    parser.add_argument("--write", action="store_true")
    args = parser.parse_args()
    report = inspect(args.archive)
    if args.write:
        base = Path(args.archive)
        (base / "evidence-index.json").write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", "utf8")
        (base / "evidence-index.md").write_text(markdown(report), "utf8")
    print(json.dumps({
        "archive": report["archive"],
        "build": report["build"],
        "checks": len(report["checks"]),
        "links": {k:v for k,v in report["links"].items() if k != "rows"},
    }, ensure_ascii=False, indent=2))
    if report["links"]["missing"] or any(row["status"] in {"缺失","待复核"} for row in report["checks"]):
        raise SystemExit(1)
