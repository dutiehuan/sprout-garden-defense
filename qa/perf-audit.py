"""Read-only audit of archived late-battle measurements. Uses only the Python stdlib."""

import argparse
import hashlib
import json
import math
import re
from copy import deepcopy
from pathlib import Path
from statistics import median

ROOT = Path(__file__).resolve().parents[1]
BUILDS = ("previous", "current")
ENGINES = ("chromium", "webkit")
VIEWS = ("844x390", "390x844")
STARTS = [7171, 9131]
STAGES = ["base", "input", "carts", "plants", "foes", "effects", "hud", "wave"]


def check(valid, detail):
    if not valid:
        raise ValueError(detail)


def unique_keys(pairs):
    obj = dict(pairs)
    check(len(pairs) == len(obj), "duplicate report key")
    return obj


def finite_float(text):
    value = float(text)
    check(math.isfinite(value), "non-finite JSON measurement")
    return value


def read(path):
    return json.loads(path.read_text(encoding="utf-8-sig"), object_pairs_hook=unique_keys,
                      parse_float=finite_float, parse_constant=finite_float)


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def number(value):
    # JSON booleans compare equal to 0 and 1 in Python.
    return type(value) in (int, float) and math.isfinite(value) and value >= 0


def no_booleans(value):
    """Numeric report trees also contain labels, but never true/false flags."""
    if isinstance(value, dict):
        return all(map(no_booleans, value.values()))
    if isinstance(value, list):
        return all(map(no_booleans, value))
    return type(value) is not bool


def verify_projection(sizes):
    # The two fixed DPR 2 windows have no safe insets. Derive the transform
    # independently so identical drift across all five samplers is detectable.
    check(set(sizes) == set(VIEWS), "viewport names")
    for view, (world_w, world_h) in zip(VIEWS, ((1440, 864), (1216, 1940))):
        width, height = [int(n) * 2 for n in view.split("x")]
        scale = min(width / world_w, height / world_h)
        expected = (width, height, scale, (width - world_w * scale) / 2, (height - world_h * scale) / 2)
        check(len(sizes[view]) == len(expected) and all(
            number(a) and math.isclose(a, b, rel_tol=0, abs_tol=1e-8)
            for a, b in zip(sizes[view], expected)), f"{view} DPR/scale/origin")


def quantile(values, percent=95):
    # Integer nearest-rank, with no interpolation between samples.
    return round(sorted(values)[(len(values) * percent - 1) // 100], 3)


def verify_stats(values, summary, where):
    check(all(number(summary[key]) for key in ("p95", "median", "mean"))
          and summary["p95"] == quantile(values) and summary["median"] == quantile(values, 50)
          and abs(summary["mean"] - sum(values) / len(values)) <= 0.000500001, where)


def verify_states(data, crossing):
    states = data["states"]
    check(len(states) == 120, "expected 120 simulation states")
    changes = []
    # Seven slot costs and pre-window balances of the seeded crossing scenario.
    costs = (50, 100, 150, 75, 175, 150, 175)
    for i, s in enumerate(states):
        w, k = divmod(i, 60)
        check(len(s) == 12 and all(number(v) for j, v in enumerate(s) if j != 9)
              and s[0] == (STARTS[w] + k) / 60 and s[7] == 3 + w and s[9] is True
              and s[8] <= s[4] and s[11] > 0
              and s[2] >= 5 and s[3] >= 18 and s[4] >= 30, f"state {i}")
        if crossing:
            before = states[i-1][10] if k else (50, 100)[w]
            after = s[10]
            slots = [j for j, cost in enumerate(costs) if (before < cost) != (after < cost)]
            if slots:
                changes.append(dict(i=i, before=before, after=after, slots=slots))
    indexes = [c["i"] for c in changes]
    if crossing:
        expected = [(0, 50, 75), (8, 75, 100), (24, 125, 150), (29, 150, 200),
                    (68, 125, 150), (76, 150, 175), (80, 175, 0), (92, 25, 50),
                    (100, 50, 75), (108, 75, 100)]
        check([(c["i"], c["before"], c["after"]) for c in changes] == expected,
              "unexpected balance transitions")
    check(no_booleans(data.get("crossings")) and data.get("crossings", []) == changes,
          "crossing metadata differs from balances")
    return indexes


def gap_counts(samples):
    """Count late callbacks within each wave of each run, never across boundaries."""
    return [sum(b["raf"] - a["raf"] > 25 for a, b in zip(block, block[1:]))
            for block in samples]


def measure(samples, summary, indexes, layers, label):
    check(all((key in summary) == bool(indexes) for key in ("crossing", "steady")),
          f"{label} crossing scope")
    flat = [f for block in samples for f in block]
    work = [f["ms"] for f in flat]
    check(all(number(f["ms"]) and number(f["raf"]) for f in flat), f"{label} invalid sample")
    # Never include the gap between waves or two different runs.
    gaps = [b["raf"] - a["raf"] for block in samples for a, b in zip(block, block[1:])]
    check(all(g > 0 for g in gaps), f"{label} invalid timing")
    verify_stats(work, summary["ms"], f"{label} time")
    verify_stats(gaps, summary["rafGap"], f"{label} gap")
    per_run = [[f["ms"] for f in block] for block in samples]
    per_p95 = [quantile(run) for run in per_run]
    late = gap_counts(samples)
    over = sum(late)
    check(all(type(summary[k]) is int for k in ("n", "gaps", "gapsOver25"))
          and summary["n"] == len(work) and summary["gaps"] == len(gaps)
          and summary["gapsOver25"] == over and summary["p95ByPair"] == per_p95
          and summary["byPair"] == [quantile(run, 50) for run in per_run], f"{label} counts/pairs")
    row = dict(n=len(work), p95=quantile(work), gaps=len(gaps), gapP95=quantile(gaps),
               over25=over, over25ByPair=late, p95ByPair=per_p95)
    if indexes:
        for name in ("crossing", "steady"):
            runs = [[v for i, v in enumerate(block) if (i in indexes) == (name == "crossing")]
                    for block in per_run]
            subset = [v for block in runs for v in block]
            verify_stats(subset, summary[name], f"{label} {name}")
            check(type(summary[name]["n"]) is int and len(subset) == summary[name]["n"],
                  f"{label} {name} count")
            row[name] = {"n": len(subset), "p95": quantile(subset),
                         "p95ByPair": [quantile(block) for block in runs]}
    if layers:
        check(set(summary["parts"]) == set(STAGES), f"{label} layer names")
        check(all(len(f["parts"]) == len(STAGES) and all(map(number, f["parts"]))
                  and abs(sum(f["parts"]) - f["ms"]) < 1e-6
                  and number(f["update"]) and number(f["instrumented"])
                  and abs(f["update"] + f["ms"] - f["instrumented"]) < 1e-6 for f in flat),
              f"{label} layer totals")
        for i, part in enumerate(STAGES):
            verify_stats([f["parts"][i] for f in flat], summary["parts"][part], f"{label} {part}")
        for key in ("update", "instrumented"):
            verify_stats([f[key] for f in flat], summary[key], f"{label} {key}")
    else:
        check("update" not in summary and "instrumented" not in summary
              and summary["parts"] == {} and all(f["parts"] == [] and "update" not in f
                                            and "instrumented" not in f for f in flat),
              f"{label} mixed timing scopes")
    return row


def sensitivity(samples, delta, current_first):
    """Describe paired-order and single-pair dependence without changing pooled P95."""
    pairs = len(delta)
    changes = []
    for omit in range(pairs):
        previous, current = [quantile([frame["ms"] for i, block in enumerate(samples[name])
                                      if i != omit for frame in block]) for name in BUILDS]
        changes.append(round(current - previous, 3))
    offset = int(current_first)
    return dict(previousFirst=round(median(delta[offset::2]), 3),
                currentFirst=round(median(delta[1-offset::2]), 3),
                leaveOnePairOut=changes)


def audit_battle(data, previous, current, engine, mode="total", crossing=False, pairs=None,
                 *, expected_order=None):
    """Check one battle.json against independent expectations. Return four version pairs."""
    layers = mode == "layers"
    if pairs is None:
        pairs = 4 if layers else 6
    if expected_order is None:
        expected_order = "current-first" if crossing else "previous-first"
    check(expected_order in ("current-first", "previous-first"), "unrecognized sampling order")
    current_first = expected_order == "current-first"
    check(data["errors"] == [] and data["engine"] == engine and data["mode"] == mode
          and data["scenario"] == ("crossing" if crossing else "late")
          and data["scope"] == ("render" if layers else "update+render")
          and data["order"] == expected_order
          and data["starts"] == STARTS and data["dpr"] == 2 and data["stages"] == STAGES,
          "invalid measurement metadata")
    check(data["builds"] == [dict(name=name, sha256=h) for name, h in zip(BUILDS, (previous, current))]
          and previous != current and all(re.fullmatch("[0-9a-f]{64}", h) for h in (previous, current)),
          "unexpected build hash")
    verify_projection(data["sizes"])
    events = verify_states(data, crossing)
    expected = [(p, v, name) for p in range(pairs) for v in VIEWS
                for name in (BUILDS[::-1] if (p % 2) != current_first else BUILDS)]
    runs = data["runs"]
    check(all(type(r["pair"]) is int for r in runs)
          and [(r["pair"], r["viewport"], r["name"]) for r in runs] == expected, "pair order")
    check(all(len(r["frames"]) == 120 for r in runs), "missing/extra frame")
    # The two waves share one page clock. Reject restarts but exclude the inter-wave
    # pause from cadence statistics, since the game fast-forwards and warms up again.
    check(all(r["frames"][0]["raf"] >= 0 and r["frames"][59]["raf"] < r["frames"][60]["raf"]
              for r in runs), "invalid clock across windows")
    check(no_booleans(data["summary"]) and no_booleans(data["paired"]), "boolean measurement")
    summary = {(s["viewport"], s["first"], s["name"]): s for s in data["summary"]}
    paired = {(s["viewport"], s["first"]): s for s in data["paired"]}
    check(len(data["summary"]) == len(summary) == 8 and len(data["paired"]) == len(paired) == 4,
          "summary cardinality")
    rows = []
    for v in VIEWS:
        for w, first in enumerate(STARTS):
            row = dict(viewport=v, wave=3+w)
            blocks = {}
            for name in BUILDS:
                samples = [r["frames"][w*60:w*60+60] for r in runs if r["viewport"] == v and r["name"] == name]
                blocks[name] = samples
                key = (v, first, name)
                row[name] = measure(samples, summary[key], {i % 60 for i in events if i // 60 == w},
                                    layers, str(key))
            delta = [round(b-a, 3) for a, b in zip(row["previous"]["p95ByPair"], row["current"]["p95ByPair"])]
            row["paired"] = dict(viewport=v, first=first, framesPerBuild=pairs*60,
                                 pooledP95=[row[k]["p95"] for k in BUILDS], p95Changes=delta,
                                 medianChange=round(median(delta), 3), lower=sum(x < 0 for x in delta),
                                 equal=delta.count(0), higher=sum(x > 0 for x in delta))
            saved = paired[v, first]
            check(all(type(saved[k]) is int for k in ("framesPerBuild", "lower", "equal", "higher"))
                  and row["paired"] == saved, f"{v} wave {3+w} paired statistics")
            row["sensitivity"] = sensitivity(blocks, delta, current_first=current_first)
            rows.append(row)
    return rows


def audit_dense(data, engine, current):
    check(data["sha256"] == current and data["engine"] == engine and data["dpr"] == 3
          and data["complete"] is True and data["errors"] == [] and data["immediateTaps"] == [1, 2, 1]
          and all(type(n) is int for n in data["immediateTaps"]),
          f"{engine} dense header")
    ids = ("home quit ended settings muted help school report practice bank editor import entries remove "
           "edit quiz feedback summary book review atlas unit foes locked map overview lineup ready confirm "
           "play skill skillQuiz ultimate random pause relocate saved overwrite incoming warning last won "
           "rare foe unlock lost revive duo four intermission ranking").split()
    cases = [(390, 844), (844, 390), (320, 568), (568, 320), (320, 480), (480, 280),
             (375, 812, 0, 44, 0, 34), (812, 375, 44, 0, 0, 21), (812, 375, 0, 0, 44, 21),
             (360, 640, 0, 24, 0, 48), (640, 360, 0, 24, 0, 24), (590, 600), (600, 590), (390, 844)]
    screens = data["screens"]
    check(len(screens) == len(ids) * len(cases), f"{engine} layout count")
    for i, s in enumerate(screens):
        scene, k = divmod(i, len(cases))
        size = cases[k]
        check(s["id"] == ids[scene] and (s["width"], s["height"]) == size[:2]
              and all(number(v) for v in s["insets"]) and tuple(s["insets"]) == (size[2:] or (0, 0, 0, 0))
              and s["issues"] == [] and s["image"] is None, f"{engine} layout {i}")
        check(type(s["controls"]) is int and s["controls"] > 0
              and all(s[key] == screens[i-k][key] for key in ("title", "panel", "controls")),
              f"{engine} scene changed at layout {i}")
    return dict(layouts=len(screens), distinct=len(ids)*len(set(cases)), returns=len(ids))


def verify_layout_evidence(dense, gallery, verified, engine, current):
    """Match DPR 3 checks against the independent DPR 2 screenshot pass, including returns."""
    counts = audit_dense(dense, engine, current)
    check(gallery["engine"] == engine and gallery["dpr"] == 2 and gallery["sha256"] == current
          and gallery["complete"] is True and gallery["errors"] == []
          and gallery["immediateTaps"] == dense["immediateTaps"]
          and all(type(n) is int for n in gallery["immediateTaps"])
          and len(gallery["screens"]) == counts["layouts"], f"{engine} gallery header")
    # Scroll extents can vary with font rounding. Compare the scene, not the scroll height.
    identity = ("id", "title", "panel", "controls", "width", "height", "insets")
    images, lists = set(), 0
    for i, (row, shot) in enumerate(zip(dense["screens"], gallery["screens"])):
        check(shot["issues"] == [] and type(shot["controls"]) is int and all(number(v) for v in shot["insets"])
              and all(row[k] == shot[k] for k in identity), f"{engine} gallery mismatch at {i}")
        suffix = "-right" if row["insets"][2] else ""
        name = f"{row['id']}-{row['width']}x{row['height']}{suffix}.png"
        # Each scene returns to the initial viewport without taking a second screenshot.
        if i % 14 == 13:
            check(shot["image"] is None and not shot.get("list"), f"{engine} return at {i}")
            continue
        check(shot["image"] == name and name not in images, f"{engine} screenshot at {i}")
        images.add(name)
        if shot.get("list"):
            check(shot["list"] == name[:-4] + "-list.png", f"{engine} list at {i}")
            lists += 1
    check(len(verified) == 1, f"{engine} gallery verification count")
    log = verified[0]
    check(log["engine"] == engine and log["sha256"] == current
          and log["states"] == counts["returns"] and log["checks"] == counts["layouts"]
          and log["images"] == counts["distinct"] == len(images) and log["lists"] == lists
          and log["waveImages"] == 52 and log["rejectedMasks"] == 416
          and number(log["minimumGapPixels"]) and log["minimumGapPixels"] > 0,
          f"{engine} gallery verification")
    return dict(counts, screenshots=len(images), lists=lists, waveGapPixels=log["minimumGapPixels"])


def values(row, key):
    def value(name):
        v = row[name][key]
        return v["p95"] if isinstance(v, dict) else v
    return " → ".join(f"{value(name):g}" for name in BUILDS)


def table_rows(section, *, crossing=False, legacy=False):
    # Checking numbers alone misses a swapped column title or a wrong unit.
    if crossing:
        header = ("引擎|尺寸|波|完整窗口 P95|跨价帧 P95|其余帧 P95|逐对整窗降 / 平 / 升|整窗差中位数|间隔 P95|超 25 毫秒"
                  if legacy else "引擎|视口|波|整窗 P95|跨价帧 P95|其余帧 P95|降 / 平 / 升|中位差|间隔 P95|超 25 毫秒")
    else:
        header = ("视口|波|P95 毫秒|中位差|降 / 平 / 升|逐对差值（毫秒）|帧间隔 P95 毫秒|超 25 毫秒"
                  if legacy else "视口|波|整窗 P95|中位差|降 / 平 / 升|逐对差值|间隔 P95|超 25 毫秒")
    rows = [[s.strip() for s in line.strip().strip("|").split("|")]
            for line in section.splitlines() if line.lstrip().startswith("|")]
    check(len(rows) >= 2 and rows[0] == header.split("|") and rows[1] == ["---"] * len(rows[0]),
          "report header or column order")
    return rows[2:]


def verify_reports(archive, groups, previous, current):
    fixed = (archive/"performance.md").read_text(encoding="utf-8-sig")
    crossing = (archive/"crossings.md").read_text(encoding="utf-8-sig")
    comparison = read(archive/"crossings.json")
    check(no_booleans(comparison), "boolean comparison")
    transition = previous[:8] + " → " + current[:8]
    check(re.findall(r"(?<![0-9a-f])[0-9a-f]{64}(?![0-9a-f])", fixed) == [previous, current],
          "performance report hashes or order")
    # The older multi-experiment report uses short hashes in each section.
    # Single-comparison reports identify both complete builds in the preamble.
    legacy = crossing.count("\n## ") > 1 and "SHA-256" not in crossing
    if not legacy:
        protocol = ("固定种子 2751，DPR 2，第三、四波从第 7171、9131 帧取样。",
                    "每遍每波预热 24 帧后记录 60 帧。每次回调推进 1/60 秒，题目暂停与音频关闭。",
                    "两版交替先跑，表内数据按基线 → 当前版列出。",
                    "P95 对同一窗口各遍合并后取向上取整秩。",
                    "间隔列只统计每遍每波内的 59 个相邻回调间隔，超过 25 毫秒另计次数。时间单位为毫秒。")
        fixed_scope = ("固定窗口第一对先跑基线。", "更新加绘制每版 6 遍共 360 帧。",
                       "分层纯绘制每版 4 遍共 240 帧，包含分段计时开销。")
        crossing_scope = ("Chromium 读取 APK 内网页，WebKit 读取 IPA 内网页。", "第一对先跑当前版。",
                          "每版每窗 6 遍，计时包含更新与绘制。",
                          "第三波每遍 4 帧、6 张卡变化，第四波每遍 6 帧、14 张卡变化，"
                          "其中第 21 个采样帧由 175 降到 0，7 张卡变色。",
                          "整窗 360 帧，跨价子集分别为 24 帧、36 帧。")
        for intro, scope in ((fixed.split("\n### ")[0], fixed_scope),
                             (crossing.split("\n## ")[0], crossing_scope)):
            check(all(intro.count(term) == 1 for term in (*protocol, *scope)), "timing protocol or units")
        hashes = re.findall(r"SHA-256\s+`([0-9a-f]{64})`", crossing)
        check(hashes == [previous, current], "crossing report hashes")
        check(len(comparison) == 8 and crossing.count("\n## ") == 1, "unexpected comparison phase")
        check(fixed.count("\n### ") == 3, "unexpected performance section")
    sections = [part for part in crossing.split("\n## ") if transition in part.splitlines()[0]]
    check(len(sections) == 1, "crossing report version")
    phase = sections[0].splitlines()[0].split(transition)[0].strip()
    final = [r for r in comparison if r["phase"] == phase]
    check(len(final) == 8, "crossings.json cardinality")
    expected_crossing = []
    for folder, group in groups.items():
        is_crossing = folder.startswith("release-")
        engine = group["engine"]
        expected = []
        for row in group["rows"]:
            v, wave, p = row["viewport"], row["wave"], row["paired"]
            counts = [str(p[k]) for k in ("lower", "equal", "higher")]
            common = [v, str(wave), values(row, "p95")]
            tail = [values(row, "gapP95"), values(row, "over25")]
            if is_crossing:
                expected_crossing.append([f"[{engine}]({folder}/battle.json)", *common, values(row, "crossing"),
                                          values(row, "steady"), "/".join(counts), f"{p['medianChange']:g}", *tail])
                stats = [[s["p95"], s["crossing"]["p95"], s["steady"]["p95"], s["gapP95"],
                          s["over25"], s["p95ByPair"]] for s in (row["previous"], row["current"])]
                check(dict(phase=phase, engine=engine, viewport=v, wave=wave, comparison=stats,
                           changes=p["p95Changes"]) in final, f"crossings.json {engine} {v} {wave}")
            else:
                expected.append([*common, f"{p['medianChange']:g}", " / ".join(counts),
                                 ", ".join(f"{x:g}" for x in p["p95Changes"]), *tail])
        if not is_crossing:
            sections_fixed = [part for part in fixed.split("\n### ") if f"({folder}/battle.json)" in part]
            scope = "分层纯绘制" if folder.endswith("-layers") else "更新加绘制"
            heading = f"{engine} {group['version']} · {scope} · {transition}"
            check(len(sections_fixed) == 1 and heading == sections_fixed[0].splitlines()[0]
                  and table_rows(sections_fixed[0], legacy=legacy) == expected, f"performance.md {folder}")
    check(table_rows(sections[0], crossing=True, legacy=legacy) == expected_crossing,
          "crossings.md integrated table")


def audit(archive):
    pair = read(archive/"pair.json")
    name = "萌芽保卫战.html"
    previous = digest(archive/"baseline"/name)
    current = digest(archive/"check"/name)
    check(pair["previous"] == previous and pair["current"] == current
          and pair["bytes"] == (archive/"check"/name).stat().st_size, "archived build mismatch")
    for p in ("apk.html", "ipa.html"):
        check(digest(archive/p) == current, p)
    for group in ("perf", "mobile", "dense-chromium", "dense-webkit", "gallery-chromium", "gallery-webkit"):
        check((archive/(group+".done")).read_text(encoding="utf-8-sig").strip().lower() == current, group+".done")
    groups, states, layouts, versions = {}, {}, {}, {}
    sizes = None
    for crossing in (False, True):
        for engine in ENGINES:
            for mode in (("total", "layers") if engine == "chromium" and not crossing else ("total",)):
                folder = f"release-{engine}" if crossing else f"fixed-{engine}-{mode}"
                path = archive/folder/"battle.json"
                data = read(path)
                rows = audit_battle(data, previous, current, engine, mode, crossing)
                check(states.setdefault(crossing, data["states"]) == data["states"], f"{folder} simulation drift")
                if sizes is None:
                    sizes = data["sizes"]
                check(data["sizes"] == sizes, f"{folder} canvas projection drift")
                check(data["version"] and versions.setdefault(engine, data["version"]) == data["version"],
                      f"{folder} browser version changed")
                groups[folder] = dict(engine=engine, version=data["version"], rawSha256=digest(path), rows=rows)
    verify_reports(archive, groups, previous, current)
    for engine in ENGINES:
        path = archive/f"dense-{engine}"/"report.json"
        gallery = archive/f"gallery-{engine}"/"report.json"
        verification = archive/f"verify-{engine}.log"
        counts = verify_layout_evidence(read(path), read(gallery), read(verification), engine, current)
        layouts[engine] = dict(counts, rawSha256=digest(path), gallerySha256=digest(gallery),
                               verificationSha256=digest(verification))
        log = (archive/f"dense-{engine}.log").read_text(encoding="utf-8-sig").strip()
        check(log == f"{engine} 714 layouts 0 screenshots 0 failed", f"{engine} dense log")
    return dict(archive=archive.name, previous=previous, current=current,
                groups=groups, layouts=layouts)


def negative_tests(archive, result):
    data = read(archive/"release-webkit"/"battle.json")
    dense = read(archive/"dense-chromium"/"report.json")
    restarted = deepcopy(data["runs"][0]["frames"])
    # Keep all 118 within-window gaps identical so summary checks alone cannot detect this.
    origin = restarted[60]["raf"]
    for frame in restarted[60:]:
        frame["raf"] -= origin
    cases = [
        ("hash", ("builds", 1, "sha256"), result["previous"]),
        ("order", ("runs", 0, "name"), "previous"),
        ("frame", ("runs", 1, "frames"), data["runs"][1]["frames"][:-1]),
        ("clock", ("runs", 0, "frames", 1, "raf"), 0),
        ("clock restart", ("runs", 0, "frames"), restarted),
        ("mixed timing scopes", ("runs", 0, "frames", 0, "parts"), [0] * len(STAGES)),
        ("work", ("summary", 0, "ms", "p95"), -1),
        ("gap", ("summary", 2, "gaps"), 359),
        ("pairs", ("paired", 1, "medianChange"), 777),
        ("slots", ("crossings", 6, "slots"), []),
        ("dropped returning layout", ("screens", 13, "width"), 844),
        ("unreported issue", ("screens", 17, "issues"), ["overlap"]),
        ("missing rotated control", ("screens", 1, "controls"), dense["screens"][0]["controls"] - 1),
        ("wrong rotated panel", ("screens", 15, "panel"), "home"),
    ]
    for label, keys, value in cases:
        layout = keys[0] == "screens"
        obj = deepcopy(dense if layout else data)
        parent = obj
        for k in keys[:-1]:
            parent = parent[k]
        parent[keys[-1]] = value
        try:
            if layout:
                audit_dense(obj, "chromium", result["current"])
            else:
                audit_battle(obj, result["previous"], result["current"], "webkit", crossing=True)
        except ValueError:
            continue
        raise AssertionError(f"missed corruption: {label}")
    return [c[0] for c in cases]


def report(result):
    lines = [f"# 高密度计时与布局审计 · {result['archive']}", "",
             f"基线 {result['previous']}", "", f"归档版本 {result['current']}", "",
             "仅核验上述归档。对照两份网页、APK 与 IPA 的网页副本，以及 perf、mobile 和两端 dense、gallery 的完成标志。"
             "基于五份 battle.json 逐帧复算，核对 performance.md、crossings.md 的整合段和 crossings.json 对应记录。"
             "历史试验分支不计入本次结果。", "",
             "下表均为基线 → 归档版本。P95 用向上取整秩，同一窗口合并各遍样本。"
             "每遍每波 60 帧、59 个相邻回调间隔，逐对交替先测版本。"
             "分层计时为纯绘制，其余计时为更新加绘制。跨价仅取余额变化使卡片可购状态翻转的帧。"
             "这些本机浏览器指标不能推断 GPU 完成时刻、整局帧率或设备表现。", "",
             "| 数据 | 视口 | 波 | 每版帧数 | 整窗 P95 ms | 跨价 P95 ms | 间隔 P95 ms | 超 25 ms 次数 | 逐对降/平/升 |",
             "|---|---|---|---|---|---|---|---|---|"]
    for folder, group in result["groups"].items():
        for row in group["rows"]:
            p = row["paired"]
            cross = values(row, "crossing") if "crossing" in row["current"] else "—"
            lines.append(f"| {folder} | {row['viewport']} | {row['wave']} | {row['current']['n']} | "
                         f"{values(row, 'p95')} | {cross} | {values(row, 'gapP95')} | {values(row, 'over25')} | "
                         f"{p['lower']}/{p['equal']}/{p['higher']} |")
    lines.extend(["", "重点复核以下窗口，主线程耗时与回调间隔分别判断。", ""])
    for folder, group in result["groups"].items():
        for row in group["rows"]:
            a, b = row["previous"], row["current"]
            changes = [f"{name} {values(row, key)} ms" for key, name in (("p95", "整窗 P95"), ("gapP95", "间隔 P95"))
                       if b[key] > a[key]]
            if "crossing" in b and b["crossing"]["p95"] > a["crossing"]["p95"]:
                changes.append(f"跨价 P95 {values(row, 'crossing')} ms")
            if b["over25"] > a["over25"]:
                changes.append(f"回调间隔超过 25 ms 的次数 {values(row, 'over25')}")
            if changes:
                lines.append(f"- {folder} {row['viewport']} 第 {row['wave']} 波，" + "，".join(changes) + "。")
    lines.extend(["", "## 版本先后次序与单对样本的影响", "",
                  "按先测版本分组，分别对各对的整窗 P95 差值取中位数。末列每次从两版同时去掉同一对，"
                  "用其余各遍的全部帧重算整窗 P95 差，列出最小值到最大值。"
                  "差值均为归档版减基线，正值表示用时增加。分组每组仅 2 或 3 对，区间仅反映本次采样的敏感性。", "",
                  "| 数据 | 视口 | 波 | 先测基线 ms | 先测归档版 ms | 逐对剔除范围 ms |",
                  "|---|---|---|---|---|---|"])
    for folder, group in result["groups"].items():
        for row in group["rows"]:
            detail = row["sensitivity"]
            changes = detail["leaveOnePairOut"]
            lines.append(f"| {folder} | {row['viewport']} | {row['wave']} | {detail['previousFirst']:g} | "
                         f"{detail['currentFirst']:g} | {min(changes):g} 至 {max(changes):g} |")
    lines.extend(["", "## 长回调间隔与跨价帧的逐对分布", "",
                  "按采集的对次从左到右排列。固定窗首对先测基线，安装包首对先测归档版，之后交替。"
                  "仅列至少一版有长间隔的窗口及所有跨价窗口。每遍每波有 59 个间隔，恰为 25 ms 的不计。"
                  "第三、四波分别每遍只有 4、6 个跨价帧，故每遍的跨价 P95 等于该遍最大值。"
                  "上表仍按全部样本计算，未剔除任何一遍。", "",
                  "| 数据 | 视口 | 波 | 基线超 25 ms 次数 | 归档版超 25 ms 次数 | 基线跨价峰值 ms | 归档版跨价峰值 ms |",
                  "|---|---|---|---|---|---|---|"])
    for folder, group in result["groups"].items():
        for row in group["rows"]:
            versions = [row[k] for k in BUILDS]
            if not any(v["over25"] or "crossing" in v for v in versions):
                continue
            counts = [", ".join(map(str, v["over25ByPair"])) for v in versions]
            peaks = [", ".join(f"{x:g}" for x in v["crossing"]["p95ByPair"]) if "crossing" in v else "—"
                     for v in versions]
            lines.append("| " + " | ".join([folder, row["viewport"], str(row["wave"]), *counts, *peaks]) + " |")
    lines.extend(["", "两端各 714 条 DPR 3 布局记录，覆盖 51 个场景 × 13 种视口与安全区组合，"
                  "另各含 51 次回到 390×844 的复查。检查页面、控件数与问题列表，均无记录失败。"
                  "同版 DPR 2 逐条对照场景、控件和安全区，核对每端 663 张截图的索引及 416 次遮挡反例记录。DPR 3 仅检查布局，没有截图。", "",
                  f"在内存中构造 {len(result['rejected'])} 个反例，审计均拒绝。详情见 audit.json。", ""])
    return "\n".join(lines)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path, nargs="?", default=ROOT/".build/zinnia")
    parser.add_argument("--out", type=Path)
    args = parser.parse_args()
    result = audit(args.archive)
    result["rejected"] = negative_tests(args.archive, result)
    out = args.out or ROOT/".build/aster/perf"
    if args.out is None and args.archive.name != "zinnia":
        out = out/args.archive.name
    out.mkdir(parents=True, exist_ok=True)
    (out/"audit.json").write_text(json.dumps(result, ensure_ascii=False, indent=2)+"\n", encoding="utf-8")
    (out/"audit.md").write_text(report(result), encoding="utf-8")
    print(f"{result['current'][:8]}: 20 windows, 714 layouts per engine, "
          f"{len(result['rejected'])} corruptions rejected")
