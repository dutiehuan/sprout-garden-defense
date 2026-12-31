"""Read-only audit of a detached 320x480 wave-label experiment. --write saves derived files."""
import argparse
import hashlib
import io
import json
import math
import sys
from itertools import groupby
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFont

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(HERE.parent))
import wave_first_audit as first
import wave_pixels

OLD = ROOT / ".build/sprout-1855/wave-dense"
OUT = ROOT / ".build/sprout-readability/wave"
SHA = "6840f43ff8fb6d9c74ecc465864ccc68a16e237d723936a1a2fad1c9ec9507f8"
ARCHIVE = {
    "chromium": "106b685d3beaec7460472d19cb69fa5f21217e44eedadf15825377ba295d44b2",
    "webkit": "4355543aae602899b071c599a0f84b885e806c2927fe26659a540c43fd05426c",
}
PROBE = "3a53cc43b15b3448694e2b1fc713841c8578f89919043d68572de6d5a0ee13c1"
FRAMES = [1200, 3200, 7180, 7560, 9190]
SUFFIXES = ["on", "off", "reference-on", "reference-off"]
SAFE = [0, 24, 320, 432]
VIEW = [320, 480]
DPR = 2
check = first.check


def sha(data):
    return hashlib.sha256(data).hexdigest()


def build(base, script, probe):
    check(sha(base) == SHA and sha(probe) == PROBE, "source hash")
    start = base.index(b"function progress(){")
    original = base[start:base.index(b"const topIDs=", start)]
    change = script.split(b"const change=`", 1)[1].split(b"`;", 1)[0]
    check(base.count(original) == probe.count(original) == 1, "progress match")
    return tuple(data.replace(original, change) for data in (base, probe))


def rgb_delta(a, b):
    r, g, b = ImageChops.difference(a, b).split()
    return ImageChops.lighter(r, ImageChops.lighter(g, b))


def runs(bits):
    return [(v[0], v[-1]+1) for k, s in groupby(range(len(bits)), key=bits.__getitem__) if k and (v := list(s))]


def measure(shown, erased, label):
    mask = rgb_delta(shown, erased).crop((0, 0, 640, 230)).point(lambda a: 255 if a > 24 else 0)
    left, top, right, bottom = mask.getbbox() or (0, 0, 0, 0)
    check(label['bounds'] == [(left+.5)/2, (top+.5)/2, (right-.5)/2, (bottom-.5)/2]
          and mask.histogram()[255] == label['painted'], "ink bounds or count")
    columns = runs(mask.getprojection()[0])
    check(len(columns) == 5, "need five separated glyphs")
    heights = []
    for x, xx in columns:
        _, y, _, yy = mask.crop((x, 0, xx, 230)).getbbox()
        heights.append((yy-y)/DPR)
    gap = min(b[0]-a[1] for a, b in zip(columns, columns[1:]))/DPR
    return dict(height=(bottom-top)/DPR, digit=heights[1], glyphHeights=heights,
                minGap=gap, pixels=label['painted'], inkRight=right/DPR,
                safeMargin=min(left/2, top/2-24, 320-right/2, 456-bottom/2))


def bar(shown, kills, ink_right):
    # Physical pixels at DPR 2. Sample the horizontal centerline at y=185.
    # The track runs from design x=681 to x=870. The outline starts at 676.
    gap = 676*320/1216 - ink_right
    check(gap > 0, "caption intersects progress")
    row = [shown.getpixel((i, 185)) for i in range(640)]
    markers = runs([355 <= i < 454 and r > 234 and 196 < g < 231 and b > 107
                    for i, (r, g, b) in enumerate(row)])
    check(len(markers) == 3 and all(abs((x+xx)/2-p) < 2 for (x, xx), p in
                                    zip(markers, (378, 399, 425))), "three track markers")
    flags = sum(r > 216 and g < 131 and b < 120 for r, g, b in
                (shown.getpixel((x, y)) for x in range(457, 472) for y in range(169, 185)))
    check(flags > 12, "red flag absent")
    green = [i for i, (r, g, b) in enumerate(row)
             if 355 <= i < 460 and g > r+25 and g > 160 and b < 110]
    end = (681+max(9, 189*kills/97))*640/1216
    # Near a marker, the dot and its outline hide the leading green pixels.
    tolerance = 4 if any(abs((l+r)/2-end) < 3 for l, r in markers) else 2
    check(green and min(green) < 362 and abs(green[-1]+1-end) <= tolerance, "progress fill")
    return dict(gap=gap, markerSpans=markers, flagPixels=flags,
                expectedEnd=end, lastGreen=green[-1])


def delta(old, new):
    diff = rgb_delta(old, new)
    # The top 121 CSS px include logo, toolbar and secondary navigation.
    slot = (224, 163, 478, 211)
    inside = diff.crop(slot)
    diff.paste(0, slot)
    check(inside.getbbox() and not diff.crop((0, 0, 640, 242)).getbbox(), "top HUD spill")
    check(not diff.crop((0, 710, 640, 960)).getbbox(), "bottom HUD changed")
    return dict(insideAbove24=sum(inside.histogram()[25:]), outside=sum(diff.histogram()[1:]),
                outsideAbove24=sum(diff.histogram()[25:]), outsideMax=max(diff.getextrema()),
                outsideBox=diff.getbbox())


def event(row, frame):
    a, before = row['data'], row['before']
    state = before['state']
    wave = min(4, frame//(60*43)+1)
    check(len(state) == 12 and abs(state[0]-frame/60) < 1e-8 and first.integers(state[1:9]+state[10:])
          and type(state[9]) is bool and state[7] == a['wave'] == wave
          and state[2]+state[6] == a['index']+3, "game clock or counts")
    check(before['remaining'] == math.ceil((129*60-frame)/60)
          and a['warning'] is before['warning'] is (frame >= 125*60), "wave clock")
    caption = "最后一波" if wave == 4 else ("末波 " if a['warning'] else "下一波 ") + (
        "00:%02d" % math.ceil((43*60*wave-frame)/60))
    expected = [f"第 {wave} / 4 波", f"击退 {state[6]} / 97", caption]
    check([label['value'] for label in a['labels']] == expected, "wave caption")
    check(a['previous'] == 'tall' and a['actual'] == 'square' and a['safe'] == SAFE
          and type(a['repaints']) is int and a['repaints'] == 1, "first paint")
    plants = before['plants']
    check(all(first.integers(p) and len(p) == 2 and 0 <= p[0] < 5 and 0 <= p[1] < 9 for p in plants)
          and state[1] == len(plants) == len(set(map(tuple, plants))) and [0, 0] in plants
          and a['cells'] == [p for p in plants if p != [0, 0]]
          and a['tap']['trusted'] is True and a['tap']['primary'] is True and a['tap']['type'] == 'touch'
          and a['panel'] == '' and a['pick'] is None, "touch target")


def sample(folder, engine, key, data, hashes):
    check(set(hashes) == set(SUFFIXES), "missing screenshot")
    paths = [folder / f"{engine}-{key}-{s}.png" for s in SUFFIXES]
    for path, suffix in zip(paths, SUFFIXES):
        check(sha(path.read_bytes()) == hashes[suffix], "screenshot digest " + path.name)
    counts = wave_pixels.compare(paths, data['labels'], DPR, viewport=VIEW)
    check(counts == data['composite'], "composite mismatch")
    for l, c in zip(data['labels'], counts):
        first.ink(l, c, SAFE, DPR)
    with Image.open(paths[0]) as img, Image.open(paths[1]) as removed:
        shown = img.convert('RGB')
        ink = measure(shown, removed.convert('RGB'), data['labels'][0])
    ink['allPixels'] = sum(c['visible'] for c in counts)
    return ink, shown


def sheet(strips):
    result = Image.new("RGB", (1344, 792), "#122a2c")
    pen = ImageDraw.Draw(result)
    font = ImageFont.load_default(size=20)
    pen.text((24, 13), "320 x 480   /   DPR 2   /   same crop, 2x nearest-neighbour pixels", font=font, fill="#d2eedf")
    for index, (title, pixels) in enumerate(strips):
        x, y = 24+660*(index//6), 50+122*(index % 6)
        pen.text((x, y), title, font=font, fill="#ffdc8c" if index%6 == 0 else "#def4f2")
        result.paste(pixels.resize((624, 88), Image.Resampling.NEAREST), (x, y+26))
    stream = io.BytesIO()
    result.save(stream, format="PNG")
    return stream.getvalue()

def audit():
    source = (ROOT / '萌芽保卫战.html').read_bytes()
    script = (HERE / 'wave-readable.cjs').read_bytes()
    candidate, instrumented = build(source, script, (OLD/'chromium.html').read_bytes())
    check(candidate == (OUT/'波数试验.html').read_bytes()
          and instrumented == (OUT/'probe.html').read_bytes(), "candidate or probe content")
    report = dict(release=SHA, page=sha(candidate), probe=sha(instrumented), script=sha(script),
                  realDevice=False, humanReview=False, engines={})
    strips = []
    for engine, digest in ARCHIVE.items():
        raw = (OLD/f'{engine}.json').read_bytes()
        old = json.loads(raw)
        capture = (OUT/f'{engine}.json').read_bytes()
        current = json.loads(capture)
        info = dict(engine=engine, release=SHA, page=sha(candidate), probe=sha(instrumented),
                    script=sha(script), helper=sha((HERE.parent/'turn-wave.cjs').read_bytes()),
                    baseline=digest, dpr=DPR, viewport=VIEW)
        check(sha(raw) == digest and old['build'] == SHA and old['page'] == PROBE
              and old['engine'] == engine and old['version'] == current['version']
              and old['complete'] is True and old['errors'] == current['errors'] == []
              and current['info'] == info, "sample provenance")
        check([r['frame'] for r in current['rows']] == FRAMES, "missing or repeated sample")
        ref = old['rows'][-1]
        check(ref['index'] == 119 and ref['point'] == [45, 214]
              and [ref['width'], ref['height']] == VIEW, "baseline frame")
        event(ref, 9190)
        baseline, image = sample(OLD, engine, 119, ref['data'],
                                 {s: f['sha256'] for s, f in zip(SUFFIXES, ref['files'])})
        check(baseline['height'] == 6 and baseline['digit'] == 5, "baseline size")
        name = "Edge" if engine == "chromium" else "WebKit"
        crop = (212, 163, 524, 207)
        strips.append((name+"   /   release   /   wave 4   /   6 CSS px", image.crop(crop)))
        rows = []
        for row in current['rows']:
            frame = row['frame']
            event(row, frame)
            ink, shot = sample(OUT, engine, frame, row['data'], row['images'])
            check(ink['height'] > baseline['height'] and ink['digit'] > baseline['digit'],
                  "caption or current digit did not grow")
            track = bar(shot, row['before']['state'][6], ink['inkRight'])
            rows.append(dict(frame=frame, captions=[v['value'] for v in row['data']['labels']],
                             ink=ink, track=track))
            wave = row['data']['wave']
            strips.append((f"{name}   /   frame {frame}   /   wave {wave}   /   {ink['height']} CSS px",
                           shot.crop(crop)))
            if frame == 9190:
                check(row['before'] == ref['before'] and row['data']['labels'][1:] == ref['data']['labels'][1:],
                      "different state or bottom labels at frame 9190")
                change = delta(image, shot)
        report['engines'][engine] = dict(baseline=baseline, capture=sha(capture),
                                         version=current['version'], rows=rows, difference=change)
    png = sheet(strips)
    report['comparison'] = sha(png)
    return report, png


def markdown(report):
    lines = ["# 320×480 波数试验", "",
             f"原版 `{SHA}`。独立[试验页](波数试验.html) `{report['page']}`，只替换画布的 progress()。"
             "尚未入包，与四人答题候选页独立。[逐帧结果](summary.json) · [像素对照](comparison.png)", "",
             "上下安全区各 24 CSS px。可用区域 320×432，方形布局缩放比例为 320 / 1216。"
             "只在方形布局小尺寸下按比例调大波数字号，最多从 22 增到 42 个设计单位。"
             "木牌底边和右边不动，进度条内轨由 299 缩至 189 个设计单位，保留刻度、旗帜和完整文案。", "",
             "第 50 关定时重放，桌面浏览器离线运行，DPR 2。首触时从长竖屏切为方形布局。"
             "每次按下均同步重绘一次，只铲除左上格的一株植物。第 9190 帧复用旧版留档作对照，核对触摸前状态及底部字段。"
             "其他帧只对试验页做测量。", "",
             "| 引擎 | 帧 | 波次 | 提示 | 行高 | 当前数字高 | 最小字间空隙 | 进度条间隔 | 三字段参考像素 |",
             "|---|---:|---|---|---:|---:|---:|---:|---:|"]
    notes, total = [], 0
    for engine, values in report['engines'].items():
        b, diff = values['baseline'], values['difference']
        lines.append(f"| [{engine} 原版](../../sprout-1855/wave-dense/{engine}-119-on.png) | 9190 | 第 4 / 4 波 | 最后一波 | "
                     f"{b['height']} | {b['digit']} | {b['minGap']} | — | {b['allPixels']} |")
        for r in values['rows']:
            ink, n = r['ink'], r['frame']
            total += ink['allPixels']
            lines.append(f"| [{engine}]({engine}.json) | [{n}]({engine}-{n}-on.png) | {r['captions'][0]} | {r['captions'][2]} | "
                         f"{ink['height']} | {ink['digit']} | {ink['minGap']} | {r['track']['gap']:.2f} | {ink['allPixels']} |")
        notes.append(f"- {engine} 木牌内 {diff['insideAbove24']:,} 个像素任一通道变化超过 24。"
                     f"木牌外 {diff['outside']:,} 个像素有差异，其中 {diff['outsideAbove24']:,} 个超过 24，最大通道差 {diff['outsideMax']}。")
    lines += ["", "表中高度和空隙均为墨迹外接框的 CSS px。显示与擦除图的 RGB 最大通道差超过 24 计为字形，含描边。"
              "按有墨迹的连续列分出五组，第二组是当前波数字。空隙取相邻两组之间最少的空列。"
              "进度条间隔从末字最右像素边缘量至轨道描边左界。", "",
              f"试验页共 10 次首触，30 个字段，{total:,} 个参考像素。"
              "按四图对照复核可见与隐藏其他页面元素两组的带符号差分，无通道偏差超过 4 的参考像素。"
              "逐帧检查红旗区域、三个金色刻度和绿色进度条的中心线。末端与按击退数推算的位置相差不超过 2 个物理像素，刻度附近放宽到 4。", "",
              "## 局部差异和未确认项", "",
              "第 9190 帧逐像素对照显示图。在屏幕顶端 121 CSS px 内，木牌区域以外像素完全一致。"
              "木牌区域按左上角 (224, 163) 和右下角 (478, 211) 的半开物理像素框计算。屏幕下部从第 355 CSS px 起一致。", "",
              *notes, "", "Chromium 的额外差异在卡片和战场范围内，原因未确定。"
              "不能将局部对照扩大到整屏一致。对照图用相同裁切和两倍最近邻放大，不能判断真人易读性。"
              "未测真实设备、其他字体或其他画布尺寸的显示效果，也未测本次改动的帧率。"]
    return '\n'.join(lines) + '\n'


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--write', action='store_true')
    args = parser.parse_args()
    report, image = audit()
    files = {'comparison.png': image, 'summary.md': markdown(report).encode(),
             'summary.json': (json.dumps(report, indent=2, ensure_ascii=False)+'\n').encode()}
    for name, data in files.items():
        path = OUT / name
        if args.write:
            path.write_bytes(data)
        check(path.read_bytes() == data, "stale " + name)
    print(report['page'])
    for engine, values in report['engines'].items():
        print(engine, "min height", min(r['ink']['height'] for r in values['rows']), values['difference'])


if __name__ == '__main__':
    main()
