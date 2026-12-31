"""Read-only audit of the 601px experiment. --write creates its summaries only."""
import argparse
import hashlib
import io
import json
import subprocess
import sys
from collections import Counter
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(ROOT / "qa"))
import arena_responsive as arena
from arena_layout import box, check, number

BASE = ROOT / ".build/sprout-1855"
OUT = ROOT / ".build/sprout-readability/arena"
PRIOR = BASE / "arena-responsive/9d6fc4353e8d" / arena.PAGE
TRIAL = OUT / "萌芽保卫战-长题试验.html"
RELEASE = "6840f43ff8fb6d9c74ecc465864ccc68a16e237d723936a1a2fad1c9ec9507f8"
BEFORE = "9159b0cc235e815000ba20e79e6c85f5565d9d96e8983c563e522b452673b8c9"
AFTER = "4ba85e9e1d72950169862cbbd40212ef8854b125148311a2a92d6f7302c75106"
BANK = "0a81734e46399be2d00e40a777b92ce11ae6d4101ce5b0a0efdba09fb54749b9"
INPUTS = [*arena.INPUTS, "qa/arena-responsive.cjs", "qa/arena-responsive.css",
          "src/study.js", "src/people-battle.css", "qa/readability/arena.cjs", "qa/readability/arena.css"]
SMALL, LARGE = [320, 601, 47, 34, 0], [390, 601, 47, 34, 0]
MORE = [[321, 602, 59, 34, 0], [360, 623, 24, 24, 0], [375, 680, 44, 34, 0], [375, 681, 44, 34, 0]]
TURNS = dict(landscape=[601, 320, 0, 15, 34], portrait=LARGE, small=[601, 390, 0, 18, 32], returned=SMALL)
IDS = ["cn2-read-6", "en3-tense-5", "cn2-read-0", "math2-area-13"]
ENGINES = ("chromium", "webkit")
KINDS = ("prior", "trial")


def bank():
    # This mode enumerates the local Study.draw catalog and exits before loading Playwright.
    data = subprocess.check_output(["node", str(HERE / "arena.cjs"), "--bank"], cwd=ROOT)
    check(hashlib.sha256(data).hexdigest() == BANK, "different question bank")
    rows = json.loads(data)
    check(len(rows) == len({r["id"] for r in rows}) == 696, "question inventory")
    return rows


def provenance():
    check(arena.digest(ROOT / "萌芽保卫战.html") == RELEASE, "release changed")
    check(arena.verify_page(BASE, PRIOR.parent, arena.CSS) == BEFORE, "prior changed")
    css = (ROOT / "src/people-battle.css").read_text("utf8") + "\n" + arena.CSS.read_text("utf8")
    html = PRIOR.read_text("utf8")
    extra = (HERE / "arena.css").read_text("utf8")
    check(html.count(css) == 1 and TRIAL.read_bytes() == html.replace(css, css + "\n" + extra).encode()
          and arena.digest(TRIAL) == AFTER, "unexpected experiment diff")
    return {key: arena.digest(ROOT / key) for key in INPUTS}


def readings(row, q, seat, layout):
    r = row["readings"]
    check(type(row["seat"]) is int and row["seat"] == seat and row["id"] == q["id"]
          and len(r) == 4 and [v["text"] for v in r] == [q["prompt"], *q["choices"]], "wrong question or seat")
    card = layout["seats"][seat]
    check(r[0]["box"] == card["question"], "question frame")
    for j, v in enumerate(r):
        check(number(v["font"]) and 0 < v["font"] <= 24 and v["lines"], "invalid type or missing text")
        bounds = card["buttons"][j-1]["rect"] if j else card["zone"]
        l, t, x, y = box(v["box"], bounds)
        # fitPeopleText and the existing browser check allow one CSS px of range overhang.
        for line in v["lines"]:
            box(line, [l-1, t-1, x+1, y+1])
    return [v["font"] for v in r]


def pixels(on, off, sample):
    """Only titles change below the midline. The animated sky above it is excluded."""
    w, h = sample["size"][:2]
    check(on.size == off.size == (2*w, 2*h), "image dimensions")
    mask = ImageChops.difference(on, off).point(lambda x: 255 if x > 24 else 0)
    result = []
    for q in sample["rows"]:
        title = q["readings"][0]
        rect = tuple(round(2*v) for v in title["box"])
        region = mask.crop(rect)
        check(region.getbbox() is not None, "invisible title")
        l, t, r, b = region.getbbox()
        check(rect[1]+t >= h, "ink above midline")
        for line in title["lines"]:
            check(mask.crop(tuple(round(2*v) for v in line)).getbbox(), "empty text line")
        result.append(dict(id=q["id"], font=title["font"], lines=len(title["lines"]),
                           inkHeight=(b-t)/2, inkWidth=(r-l)/2, top=(rect[1]+t)/2))
        mask.paste((0, 0, 0), rect)
    check(not mask.crop((0, h, 2*w, 2*h)).getbbox(), "unexpected changes in lower half")
    return result


def live(d, edge):
    check(len(d["rows"]) == 2, "missing inset switch")
    plan = [[320, 601, 59, 34, 0], SMALL]
    measurements = [arena.pair(r, size, edge) for r, size in zip(d["rows"], plan, strict=True)]
    turns = {name: arena.pair(d[name], spec, edge) for name, spec in TURNS.items()}
    measurements.extend(turns.values())
    poses = {name: arena.geometry(d[name], LARGE if name in ("hit", "impact") else SMALL, edge)
             for name in "start patrol left charge down hit impact fresh final".split()}
    patrol = arena.battle(d, edge)
    return dict(patrol=patrol, fullscreen=edge, poses=poses, turns=turns,
                boss=[d[k]["boss"] for k in ("start", "hit", "final")],
                damage=[a["hp"]-b["hp"] for a, b in zip(d["hit"]["seats"], d["impact"]["seats"])],
                minButton=min(m["button"] for m in measurements), minGap=min(m["questionGap"] for m in measurements),
                lag=sum(m["canvasLag"] for m in measurements), shift=max(abs(m["dy"]) for m in measurements),
                replay=len(measurements)*4*3*len(arena.layout.SAMPLES))


def compare(old, new):
    check(len(old) == len(new) and len(old) > 0, "pair count")
    deltas = [[b-a for a, b in zip(r, s, strict=True)] for r, s in zip(old, new)]
    return dict(minBefore=min(r[0] for r in old), minAfter=min(r[0] for r in new),
                below11=[sum(r[0] < 11 for r in rows) for rows in (old, new)],
                minChoice=[min(min(r[1:]) for r in rows) for rows in (old, new)],
                up=sum(r[0] > 0 for r in deltas), down=sum(r[0] < 0 for r in deltas),
                choiceDown=sum(v < 0 for r in deltas for v in r[1:]),
                histogram=[dict(sorted(Counter(str(r[0]) for r in rows).items())) for rows in (old, new)])


def capture(d, engine, kind, sources, pool, images):
    trial, edge = kind == "trial", engine == "chromium"
    check(d["engine"] == engine and d["kind"] == kind and d["version"] and d["errors"] == []
          and d["page"] == (AFTER if trial else BEFORE) and d["sources"] == sources
          and d["bank"] == BANK and ("live" in d) is trial, "capture provenance")
    keys = [f"{w}-{suffix}" for w in (320, 390) for suffix in ("on", "off")]
    keys += ["spell"] if trial else []
    names = {key: f"{engine}-{kind}-{key}.png" for key in keys}
    check(set(d["shots"]) == set(names.values()), "screenshot inventory")
    for key, name in names.items():
        path = OUT / name
        check(arena.digest(path) == d["shots"][name], "screenshot hash")
        with Image.open(path) as im:
            check(im.format == "PNG" and im.size == (780 if key.startswith("390") else 640, 1202), "PNG")
            images[name] = im.convert("RGB")
    sizes = [SMALL, LARGE] + (MORE if trial else [])
    check([s["size"] for s in d["samples"]] == sizes and [s["size"] for s in d["surveys"]] == sizes[:2],
          "viewport plan")
    lookup = {q["id"]: q for q in pool}
    metrics, surveys = [], {}
    for i, sample in enumerate(d["samples"]):
        layout = sample["layout"]
        check(not sample["issues"] and layout["prompts"] == [lookup[k]["prompt"] for k in IDS],
              "stress layout or prompts")
        m = arena.geometry(layout, sizes[i], edge)
        m["size"] = sizes[i]
        m["fonts"] = [readings(r, lookup[key], j, layout)[0]
                      for j, (r, key) in enumerate(zip(sample["rows"], IDS, strict=True))]
        metrics.append(m)
        if i >= 2:
            continue
        w = sizes[i][0]
        m["ink"] = pixels(images[names[f"{w}-on"]], images[names[f"{w}-off"]], sample)
        rows = d["surveys"][i]["rows"]
        check(len(rows) == len(pool), "partial bank")
        surveys[w] = [readings(row, q, j % 4, layout) for j, (row, q) in enumerate(zip(rows, pool))]
    return metrics, surveys


def montage(images):
    # Keep the captured physical pixels and the same crop for each side.
    result = Image.new("RGB", (1328, 338), "#101932")
    draw = ImageDraw.Draw(result)
    for i, engine in enumerate(ENGINES):
        for j, kind in enumerate(KINDS):
            x, y = 16+j*656, 12+i*162
            draw.text((x, y), engine + "   320 x 601    " + (BEFORE if not j else AFTER)[:12], fill="#f4faff")
            result.paste(images[f"{engine}-{kind}-320-on.png"].crop((0, 556, 640, 684)), (x, y+22))
    buf = io.BytesIO()
    result.save(buf, format="PNG")
    return buf.getvalue()


def audit():
    sources, pool = provenance(), bank()
    images, result = {}, dict(release=RELEASE, prior=BEFORE, trial=AFTER, bank=BANK, count=len(pool),
                              sources=sources, raw={}, engines={}, humanReview=False, deviceReview=False)
    for engine in ENGINES:
        measurements, sizes, versions = {}, {}, []
        for kind in KINDS:
            path = OUT / f"{engine}-{kind}.json"
            d = json.loads(path.read_bytes())
            result["raw"][path.name] = arena.digest(path)
            versions.append(d["version"])
            measurements[kind], sizes[kind] = capture(d, engine, kind, sources, pool, images)
            if kind == "trial":
                game = live(d["live"], engine == "chromium")
        check(versions[0] == versions[1], "engine version changed")
        comparison = {str(w): compare(sizes["prior"][w], sizes["trial"][w]) for w in (320, 390)}
        result["engines"][engine] = dict(version=versions[0], layouts=measurements, comparison=comparison, game=game)
    png = montage(images)
    result["crop"] = hashlib.sha256(png).hexdigest()
    return result, png


def markdown(report):
    lines = ["# 四人战场 · 高 601 像素的题框和旋屏",
             "", f"发布页 `{RELEASE}` 保持原样。原[四人候选页](../../sprout-1855/arena-responsive/9d6fc4353e8d/{arena.PAGE}) "
             f"`{BEFORE}` 加上[试验 CSS](../../../qa/readability/arena.css)，得到[独立长题页]({TRIAL.name}) "
             f"`{AFTER}`。旧包与原候选页没有应用这次变更。",
             "", "## 同一道题在两个页面上的字号", "",
             "高 601、顶边 47、底边 34、左右 0，DPR 2。四席两排，题框上沿最低限为屏幕中线。"
             "试验样式只对高 601–680 且宽高比不超过 6∶5 的四席布局生效。收窄卡片内外间隙，保留三行按钮。"
             "320 宽的首席题框从 145.5×22.66 增至 150×30.16，首行卡片的题框距物理中线仅 0.34 CSS px。",
             "", f"每端每个宽度按相同顺序轮换四席，遍历内置题库 {report['count']} 题，每题量一个席位的题干及三个选项。"
             "测量使用游戏的 fitPeopleText，按原函数的 1 CSS px 容差复核每行 DOM Range 边界。"
             "11 px 取自四人模式筛选家长题的现有门槛，仅用于统计。未读取家长自定义题库。",
             "", "| 引擎 | 宽 | 最小题干字号 | 低于 11 的题数 | 放大 / 缩小 | 最小选项字号 | 缩小的选项数 |",
             "|---|---:|---:|---:|---:|---:|---:|"]
    for name, group in report["engines"].items():
        for w, m in group["comparison"].items():
            lines.append(f"| {name} | {w} | {m['minBefore']} → {m['minAfter']} | "
                         f"{m['below11'][0]} → {m['below11'][1]} | {m['up']} / {m['down']} | "
                         f"{m['minChoice'][0]:.2f} → {m['minChoice'][1]:.2f} | {m['choiceDown']} |")
    lines += ["", "## 截图与可见墨迹", "",
              "左列为原候选，右列为试验页。原物理像素裁切。[两端截图对照](comparison.png) · [字号分布与来源](summary.json)",
              "", "四个样例分别取两道 26 字语文阅读、一题英语和一道数学题。"
              "在同一布局中隐藏题干再截图，将任一通道变化大于 24 的像素计入墨迹。只比较屏幕下半部，"
              "四个题框外未见超限差异。表中列出第一席两行语文题整体的外接框高度，含描边或阴影。",
              "", "| 引擎 | 宽 | 题干字号 | 两行墨迹高 | 原候选 | 试验 |",
              "|---|---:|---:|---:|---|---|"]
    for name, group in report["engines"].items():
        for j, w in enumerate((320, 390)):
            a, b = (group["layouts"][k][j]["ink"][0] for k in KINDS)
            links = [f"[显示]({name}-{k}-{w}-on.png) · [隐藏]({name}-{k}-{w}-off.png)" for k in KINDS]
            lines.append(f"| {name} | {w} | {a['font']} → {b['font']} | {a['inkHeight']} → {b['inkHeight']} | "
                         f"{links[0]} | {links[1]} |")
    lines += ["", "## 四席触摸与技能", "",
              "实战重新开页，沿用游戏自身抽题。只在桌面浏览器离线固定战斗时钟，保留浏览器输入、布局与绘制。"
              "320×601 顶边 47→59→47，蓄力中切到 601×320，随后切到 390×601、601×390、320×601。"
              "分别核对同步读数与两次动画帧回调后的题框、12 个按钮和旧点命中。两轮输入后每席换题两次。"
              "Edge 全屏四触点按住旋屏。WebKit 非全屏，各席逐次触摸。",
              "", "| 引擎 | 首领横移跨度 | 生命变化 | 冰晶风暴各席扣血 | 最矮按钮 | 旧点复查 | 画布待更新 | 最大纵移 |",
              "|---|---:|---|---|---:|---:|---:|---:|"]
    for name, group in report["engines"].items():
        m = group["game"]
        lines.append(f"| [{name}]({name}-trial-spell.png) | {m['patrol']:.2f} | "
                     f"{' → '.join(map(str,m['boss']))} | {' / '.join(map(str,m['damage']))} | "
                     f"{m['minButton']:.2f} | {m['replay']} | {m['lag']} / 6 | {m['shift']:.3f} |")
    lines += ["", "另用四道样题在 321×602、360×623、375×680、375×681 检查排版和按钮，未遍历这些尺寸的整套题库。"
              "旋屏实战与长题静态试排分开测量。同步几何读数不能证明用户是否看到闪帧。"
              "22 px 按钮与 11 px 题干仍需真机和真人评估。未覆盖其他系统字体、全屏 WebKit 或真机多指。", "",
              "原始记录包括 " + "、".join(f"[{k}]({k})" for k in report["raw"]) + "。", ""]
    return "\n".join(lines)


def run(write=False):
    report, png = audit()
    artifacts = {"summary.md": markdown(report).encode(), "comparison.png": png,
                 "summary.json": (json.dumps(report, ensure_ascii=False, indent=2, allow_nan=False)+"\n").encode()}
    for name, data in artifacts.items():
        path = OUT / name
        if write:
            path.write_bytes(data)
        check(path.read_bytes() == data, "stale "+name)
    return report


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--write", action="store_true")
    for engine, result in run(parser.parse_args().write)["engines"].items():
        print(engine, "minimum", [v["minAfter"] for v in result["comparison"].values()],
              "replay", result["game"]["replay"], "shift", round(result["game"]["shift"], 4))
