"""Audit the stored long-question turns and separate live sessions. Never opens a browser."""
import argparse
from collections import Counter
import json
from math import ceil

from PIL import Image
import arena_reading as reading
from arena_reading import arena, box, check, number, ROOT, HERE

OUT = HERE.parents[1] / ".build/sprout-readability/turn"
digest = arena.digest
PAGES = {
    "base": (reading.TRIAL, reading.AFTER),
    "guard": (OUT / "萌芽保卫战-安全区试验.html", "e55ed0533ace3a9e313f1f96884d25d906bb72b1319e9f063b93c279e7ee62bd"),
    "inset": (OUT / "萌芽保卫战-旋屏修订试验.html", "3228c3a33622f8df1298b4ee6206a74a70674d4ad04eadcd47eb38241ea05c0f"),
    "settle": (OUT / "萌芽保卫战-四席旋屏试验.html", "361495a0a65a091e595ed80fc64af53e6682c947c5770649f4e049898186140f"),
    "threshold": (OUT / "萌芽保卫战-题框定高试验.html", "8b9c9469c6a8287cec94e95c97cc386a79d4565edd053b08c5a6caa3b19ba073"),
}
LABELS = dict(base="长题原试验", fine="长题原试验小数点", guard="安全区初稿", inset="立即重排",
              settle="帧回调重排", threshold="题框定高", cross="定高实战")
BASIC = arena.INPUTS
FULL = BASIC + ["qa/arena-responsive.cjs", "src/study.js"]
SCRIPTS = dict(base="turn", guard="turn", fine="inset", inset="inset", settle="settle",
               threshold="threshold", cross="cross")
EXTRA = dict(turn=[], inset=["turn.cjs", "arena.css", "inset.css"],
             settle=["turn.cjs", "arena.cjs", "arena.css", "inset.css", "settle.css"],
             threshold=["turn.cjs", "settle.css", "threshold.css", "inset.cjs"], cross=["arena.cjs"])
PHASES = ["before", "sync", "frame1", "observer", "frame2", "frame3"]
HITS = [[p, j] for p in range(4) for j in range(3) for _ in arena.layout.SAMPLES]
TEXT = [["他踮起脚尖，轻轻关门，怕吵醒奶奶。他为什么轻声关门？", "怕吵醒奶奶", "他在睡觉", "正在看书"],
        ["My cat usually ___ on the sofa.", "Sit down, please.", "more beautiful", "children"]] * 2


def portrait(*bottoms):
    return [[320, 601, 47, b, 0] for b in bottoms]


FIRST = [[601, 320, 0, 15, 34], [390, 601, 47, 34, 0]]
BASE = FIRST + portrait(34, 35, 40, 48, 34)
FINE = portrait(34.3125, 34.34375, 34.375)
PLAN = dict(base=BASE, fine=FINE, guard=BASE,
            inset=BASE + FINE + portrait(36, 47, 49, 50, 52)
            + [[390, 601, 59, 48, 0], [320, 602, 47, 48, 0], [375, 680, 44, 48, 0]],
            settle=FIRST + portrait(34, 35, 40, 48, 49, 50, 51, 52, 34),
            threshold=portrait(35, 34, 0, 21, 33, 34.34375, 34.5, 34.75, 35, 40, 47, 48, 49, 50, 51, 52, 34)
            + [[320, 610, 47, 52, 0], [320, 611, 47, 52, 0]])
ADD = "  window.addEventListener('keydown',onKey);"
REMOVE = "    window.removeEventListener('keydown',onKey);"
QUEUE = """  let fitFrame=0;
  function queueFit(){
    if(fitFrame)return;
    fitFrame=requestAnimationFrame(()=>{
      fitFrame=0;
      if(!closed&&!paused&&!ended)zones.forEach(fitPeopleText);
    });
  }
  if(count===4)window.addEventListener('resize',queueFit);"""


def pages():
    original = reading.TRIAL.read_text("utf8")
    css = (HERE / "arena.css").read_text("utf8")
    check(original.count(css) == original.count(ADD) == original.count(REMOVE) == 1, "page anchors")
    for kind, (path, expected) in PAGES.items():
        layers = {"base": [], "guard": ["guard"], "inset": ["inset"],
                  "settle": ["inset", "settle"], "threshold": ["inset", "settle", "threshold"]}[kind]
        extra = [(HERE / (k + ".css")).read_text("utf8") for k in layers]
        html = original.replace(css, "\n".join([css, *extra]))
        if kind == "inset":
            html = html.replace(ADD, ADD + "\n  if(count===4)window.addEventListener('resize',resize);")
            html = html.replace(REMOVE, REMOVE + "\n    window.removeEventListener('resize',resize);")
        elif kind in ("settle", "threshold"):
            html = html.replace(ADD, ADD + "\n" + QUEUE)
            html = html.replace(REMOVE, REMOVE + "\n    window.removeEventListener('resize',queueFit);"
                                "\n    if(fitFrame)cancelAnimationFrame(fitFrame);")
        check(path.read_bytes() == html.encode() and digest(path) == expected, "page diff " + kind)
    return {key: val[1] for key, val in PAGES.items()}


def origin(d, engine, kind):
    script = SCRIPTS[kind]
    common = FULL if kind in ("settle", "cross") else BASIC
    files = common + ["qa/readability/" + key for key in EXTRA[script]]
    page = PAGES[dict(fine="base", cross="threshold").get(kind, kind)]
    check(d["engine"] == engine and d["version"] and d["kind"] == kind and d["errors"] == []
          and d["page"] == page[1] and d["script"] == digest(HERE / (script + ".cjs"))
          and d["inputs"] == {name: digest(ROOT / name) for name in files}, "capture provenance")
    check(("game" in d) == ("measurements" in d) == (kind in ("settle", "cross"))
          and ("rows" in d) == (kind in PLAN), "mixed captures")


def sample(t, size, edge):
    w, h, top, bottom, side = size
    f = t["layout"]
    check(f["size"] == size[:2] and f["safe"] == [top, bottom] and t["side"] == side
          and f["full"] is edge, "viewport or fullscreen")
    upper = box(f["upper"], [0, 0, w, h/2])
    check(upper[:3] == [0, 0, w] and f["lower"] == [0, upper[3], w, h], "coverage")
    hud = box(f["hud"], upper)
    limits = [side, hud[3], w-side, upper[3]]
    box(f["avatar"], limits)
    box(f["banner"], limits)
    check(hud[3] > top and f["warning"] == arena.ICE and min(arena.overlap(f)) == 0 and f["boss"] == 3600
          and all(s["targeted"] is True and s["hp"] == 324 for s in f["seats"]), "stress pose")
    if t["phase"] in ("observer", "frame2", "frame3", "before"):
        check(f["hudHeight"] == ceil(hud[3]), "HUD stale")
    m = arena.layout.choices(f["seats"], [side, upper[3], w-side, h-bottom], 2 if h >= 601 else 1, h/2)
    check(not any(m["above"]), "answer above midpoint")
    check([[v["text"] for v in card] for card in t["text"]] == TEXT, "stress text")
    excess = Counter()
    for s, card in zip(f["seats"], t["text"], strict=True):
        check(s["question"] == card[0]["box"], "question bounds")
        for i, field in enumerate(card):
            check(number(field["font"]) and 0 < field["font"] <= 24 and field["lines"], "missing glyphs")
            l, y, r, b = box(field["box"])
            for line in field["lines"]:
                x1, y1, x2, y2 = box(line)
                if max(l-x1, y-y1, x2-r, y2-b) > 1:
                    excess["SPAN" if i else "H2"] += 1
    check(all(i.startswith(("H2 overflow ", "SPAN overflow ", "people-choice overflow ",
                            "H2 text outside ", "SPAN text outside ", "B text outside ")) for i in t["issues"]),
          "unexpected browser issue")
    check(excess == Counter(i.split()[0] for i in t["issues"] if i.startswith(("H2 text", "SPAN text"))),
          "range discrepancy")
    return dict(gap=min(s["question"][1] for s in f["seats"])-h/2, button=m["height"],
                title=min(v[0]["font"] for v in t["text"]), avatarY=f["avatar"][1], issues=t["issues"])


def turns(d, kind, edge):
    rows = d["rows"]
    check([r["size"] for r in rows] == PLAN[kind], "turn plan")
    prev, last = reading.SMALL, None
    results = []
    for r in rows:
        views = r["snapshots"]
        check([t["phase"] for t in views] == PHASES, "phase sequence")
        if last:
            check(views[0]["text"] == last["text"] and views[0]["layout"]["seats"] == last["layout"]["seats"],
                  "discontinuous resize")
        values = [sample(t, prev if i == 0 else r["size"], edge) for i, t in enumerate(views)]
        check(all(t["layout"]["seats"] == views[1]["layout"]["seats"] for t in views[2:]), "seat movement")
        if kind == "threshold" and r["size"][1] == 601:
            check(all(s["question"][3]-s["question"][1] == 30 for s in views[1]["layout"]["seats"]),
                  "fixed height")
        check(all(t["text"] == views[3]["text"] and t["issues"] == views[3]["issues"] for t in views[4:]),
              "post-observer change")
        check(r["replay"] == HITS and all(type(n) is int for pt in r["replay"] for n in pt), "old point replay")
        end = values[-1]
        results.append(dict(size=r["size"], gap=end["gap"], minTitle=end["title"], button=end["button"],
                            dy=end["avatarY"]-values[1]["avatarY"],
                            issues={phase: v["issues"] for phase, v in zip(PHASES, values) if v["issues"]}))
        prev, last = r["size"], views[-1]
    return dict(rows=results, replay=len(results)*len(HITS), midline=sum(r["gap"] < 0 for r in results),
                minGap=min(r["gap"] for r in results), minTitle=min(r["minTitle"] for r in results),
                minButton=min(r["button"] for r in results), maxShift=max(abs(r["dy"]) for r in results),
                affected={key: sum(key in r["issues"] for r in results) for key in PHASES})


def live(d, edge, cross, pool):
    small = [320, 601, 59 if cross else 47, 52, 0]
    large = [320, 610, 47, 52, 0] if cross else [390, 601, 47, 48, 0]
    game = d["game"]
    p = [arena.pair(r, spec, edge) for r, spec in zip(game["rows"], [[320, 601, 59, 34, 0], small], strict=True)]
    for key, spec in dict(reading.TURNS, portrait=large, returned=small).items():
        p.append(arena.pair(game[key], spec, edge))
    for key in "start patrol left charge down hit impact fresh final".split():
        arena.geometry(game[key], large if key in ("hit", "impact") else small, edge)
    travel = arena.battle(game, edge)
    m = d["measurements"]
    check(m["size"] == small and d["bank"] == reading.BANK, "question set")
    arena.geometry(d["layout"], small, edge)
    deck = [q for q in pool if not cross or len(q["prompt"]) >= 26 or max(map(len, q["choices"])) >= 11]
    prompts = [q for q in deck for _ in range(4 if cross else 1)]
    check(len(m["rows"]) == len(prompts), "deck coverage")
    fonts = [reading.readings(r, q, i % 4, d["layout"]) for i, (r, q) in enumerate(zip(m["rows"], prompts))]
    return dict(fullscreen=edge, deck=len(deck), measurements=len(fonts), minTitle=min(f[0] for f in fonts),
                below11=sum(f[0] < 11 for f in fonts), minChoice=min(min(f[1:]) for f in fonts),
                travel=travel, boss=[game[k]["boss"] for k in ("start", "hit", "final")],
                damage=[a["hp"]-b["hp"] for a, b in zip(game["hit"]["seats"], game["impact"]["seats"])],
                swaps=game["final"]["swaps"], events=len(game["events"]), replay=len(p)*len(HITS),
                maxShift=max(abs(v["dy"]) for v in p), canvasLag=sum(v["canvasLag"] for v in p),
                minButton=min(v["button"] for v in p), minGap=min(v["questionGap"] for v in p),
                minBoss=min(v["height"] for v in p), turns=p)


def images(d):
    engine, kind = d["engine"], d["kind"]
    tags = {"inset": ["48-on", "48-off"], "settle": ["settle-spell", "settle-on", "settle-off"],
            "cross": ["cross-spell"]}.get(kind, [])
    check(set(d.get("images", {})) == {engine + "-" + tag + ".png" for tag in tags}, "image list")
    shots = {}
    for tag in tags:
        name = engine + "-" + tag + ".png"
        path = OUT / name
        check(digest(path) == d["images"][name], "image hash")
        with Image.open(path) as png:
            check(png.size == (640, 1202) and png.format == "PNG", "image dimensions")
            shots[tag] = png.convert("RGB")
    if kind in ("inset", "settle"):
        index, prefix = (5, "48") if kind == "inset" else (9, "settle")
        row = d["rows"][index]
        fields = [{"readings": card, "id": i} for i, card in enumerate(row["snapshots"][-1]["text"])]
        return reading.pixels(shots[prefix+"-on"], shots[prefix+"-off"], dict(size=row["size"], rows=fields))


def audit():
    result = dict(pages=pages(), raw={}, engines={}, humanReview=False, deviceReview=False, packaged=False)
    pool = reading.bank()
    for engine in reading.ENGINES:
        edge = engine == "chromium"
        data = {}
        versions = set()
        for kind in SCRIPTS:
            path = OUT / f"{engine}-{kind}.json"
            d = json.loads(path.read_bytes())
            origin(d, engine, kind)
            versions.add(d["version"])
            result["raw"][path.name] = digest(path)
            data[kind] = turns(d, kind, edge) if kind in PLAN else {}
            if "game" in d:
                data[kind]["live"] = live(d, edge, kind == "cross", pool)
            ink = images(d)
            if ink:
                data[kind]["ink"] = ink
        check(len(versions) == 1, "engine version mismatch")
        result["engines"][engine] = dict(version=versions.pop(), captures=data)
    return result


def markdown(d):
    engines = {e: g["captures"] for e, g in d["engines"].items()}
    lines = ["# 四席长题 · 旋屏和底部安全区", "",
             "在 320×601、顶边 47、底边 34 → 35 CSS px 时，原长题试验的首排题框越过中线。"
             "定高页在同尺寸下的 17 次切换未见题框越线或文字越界。改变视口高度时仍有同步越界记录。"
             "保留各次试验及失败读数，不合并验收。[所有来源哈希和逐次读数](summary.json)", "",
             "## 页面和范围", ""]
    for key, (path, sha) in PAGES.items():
        link = "../arena/" + path.name if key == "base" else path.name
        lines.append(f"- [{LABELS[key]}]({link}) `{sha}`")
    lines += ["", "所有页面均从[原长题试验](../arena/summary.md)派生，未修改发布包。"
              "用两道中英文压力题交替填充四席，保持冰晶风暴蓄力姿态。记录变化前、同步、首个动画帧回调、"
              "ResizeObserver、第二和第三个动画帧回调。每次变化按座位复查 12 个按钮的 60 个同步坐标。"
              "测量 DOM Range 每行与容器的距离，沿用游戏 1 px 容差。计分栏另取浏览器检查结果。", "",
              "## 临界值", "",
              "320×601、顶边 47、左右 0，屏幕中线 y = 300.5。下表为题框上沿减中线，负值表示题框进入上半屏。"
              "只列两页都实测的点。小数来自额外三个新点，旧页的整数点沿用原记录。", "",
              "| 底边 | 长题 Chromium | 长题 WebKit | 定高 Chromium | 定高 WebKit |", "|---:|---:|---:|---:|---:|"]
    def gaps(group, keys):
        return {r["size"][3]: r["gap"] for k in keys for r in group[k]["rows"] if r["size"][:3] == [320, 601, 47]}
    columns = [gaps(g, keys) for keys in (("base", "fine"), ("threshold",)) for g in engines.values()]
    for bottom in sorted(set.intersection(*(set(c) for c in columns))):
        lines.append(f"| {bottom} | " + " | ".join(f"{c[bottom]:+.5f}" for c in columns) + " |")
    lines += ["", "原页在底边 34.3125、34.34375、34.375 时的间距依次为 +0.03125、0、−0.03125 px。"
              "这三个值按布局单位注入，不表示真实设备会报告相同小数。题框越线也不等于所有文字墨迹越线。", "",
              "## 每次切换的检查阶段", "",
              "前三个计数是该阶段至少有一条浏览器检查异常的切换次数。题框越线单列。"
              "末列为同步到第三帧回调的头像纵移绝对值最大值。点击引擎查看完整记录。", "",
              "| 页面 | 引擎 | 次数 | 同步 | 首帧回调 | 观察回调 | 题框越线 | 最小间距 | 最小题干 | 旧点 | 头像纵移 |",
              "|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|"]
    for key in PLAN:
        for engine, group in engines.items():
            m = group[key]
            a = m["affected"]
            lines.append(f"| {LABELS[key]} | [{engine}]({engine}-{key}.json) | {len(m['rows'])} | "
                         f"{a['sync']} | {a['frame1']} | {a['observer']} | {m['midline']} | {m['minGap']:.5f} | "
                         f"{m['minTitle']} | {m['replay']} | {m['maxShift']:.3f} |")
    lines += ["", "- [安全区初稿](../../../qa/readability/guard.css)限制分界线上移，但底边 35、40、48 时第二排生命数字仍越界。"
              "两端各 3 次，未采用。", "- [立即重排](../../../qa/readability/inset.css)保留生命数字行高。"
              "窗口事件发生时试验还没写入新安全区，立即排字仍有首帧回调异常。底边 52 时 Chromium 第二排题干最低 10 px。"
              "底边 48 的首席两行墨迹高 24 px，见 [Chromium](chromium-48-on.png) 和 [WebKit](webkit-48-on.png)。",
              "- [帧回调重排](../../../qa/readability/settle.cjs)合并窗口事件，在下一次动画帧回调重新排字，保留尺寸观察回调。"
              "320×601 → 601×320 → 390×601 → 320×601 三次变化中，两端首帧回调均无文字越界。"
              "只改底边 34 → 35 时 WebKit 仍出现一次，原题框从 30.40625 缩到 29 px。"
              "底边 52 的首席墨迹高 24 px，见 [Chromium](chromium-settle-on.png) 和 [WebKit](webkit-settle-on.png)。",
              "- [定高页](../../../qa/readability/threshold.css)在高 601–610 的短双排范围保留 30 px 题框，缩小两排之间的间距。"
              "两端各 17 次同尺寸切换涵盖底边 0 至 52 的离散点，四席题框始终为 30 px。"
              "随后改到高 610 的 Chromium 和改到高 611 的 WebKit 各有一次同步异常，均在首帧回调时消失。", "",
              "## 四席实战和题库分开测", "",
              "桌面 Edge 全屏同时按下四个触点并保持到横屏，WebKit 非全屏逐席触摸。各端使用游戏自行出题，"
              "冻结战斗时钟后分步推进。逐条验证 16 个可信触摸指针事件、答题锁、两轮换题、巡逻反向、预警和伤害。"
              "每场复查 6 次变化、360 个旧点。顶边和底边为人工注入，DPR 2。", "",
              "| 试验 | 实战记录 | 蓄力截图 | 横移跨度 | 首领生命 | 各席扣血 | 最矮按钮 | 画布待更新 | 最大纵移 |",
              "|---|---|---|---:|---|---|---:|---:|---:|"]
    for k in ("settle", "cross"):
        for e, group in engines.items():
            m = group[k]["live"]
            lines.append(f"| {LABELS[k]} | [{e}]({e}-{k}.json) | [查看]({e}-{k}-spell.png) | "
                         f"{m['travel']:.2f} | {' → '.join(map(str,m['boss']))} | {' / '.join(map(str,m['damage']))} | "
                         f"{m['minButton']:.3f} | {m['canvasLag']}/6 | {m['maxShift']:.3f} |")
    lines += ["", "两页均从 320×601 切到 601×320。帧回调页转回 390×601，定高页转回 320×610。"
              "后续经 601×390 返回起点。两轮后每席各换题两次。两组视口路径不同，不按横移或画布次数评价优劣。", "",
              "题库另开页面试排，320×601、底边 52。帧回调页顶边 47，按顺序轮换座位，每题量一个席位。"
              "定高页顶边 59，只选题干至少 26 个字符或任一选项至少 11 个字符的题，每题量全部四席。", "",
              "| 页面 | 引擎 | 题数 | 席次 | 最小题干 | 低于 11 的席次 | 最小选项 |", "|---|---|---:|---:|---:|---:|---:|"]
    for k in ("settle", "cross"):
        for e, group in engines.items():
            m = group[k]["live"]
            lines.append(f"| {LABELS['threshold' if k == 'cross' else k]} | {e} | {m['deck']} | "
                         f"{m['measurements']} | {m['minTitle']} | {m['below11']} | {m['minChoice']:.2f} |")
    lines += ["", "11 px 是统计门槛。现有记录不能证明真机无闪帧、触控舒适性、系统字体适配或真人可读性。"
              "高 610–611 和极窄横屏仍需设备复核。波数、音乐、性能与美术均不使用这些页面作为验收证据。", ""]
    return "\n".join(lines)


def run(write=False):
    data = audit()
    files = {"summary.json": json.dumps(data, ensure_ascii=False, allow_nan=False, indent=2) + "\n",
             "summary.md": markdown(data)}
    for name, body in files.items():
        path = OUT / name
        check(path.resolve().parent == OUT.resolve() and not path.is_symlink(), "unsafe destination")
        if write:
            path.write_bytes(body.encode())
        check(path.read_bytes() == body.encode(), "stale " + name)
    return data


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--write", action="store_true")
    report = run(cli.parse_args().write)
    print(len(report["raw"]), "records,", sum(map(len, PLAN.values())), "changes per engine")
