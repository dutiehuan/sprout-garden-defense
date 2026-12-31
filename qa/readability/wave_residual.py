"""Locate Chromium frame-9190 residuals across the four archived compositions."""
import argparse
from collections import Counter
import hashlib
import io
import json
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / ".build/sprout-readability/wave"
OLD = ROOT / ".build/sprout-1855/wave-dense"
INPUT_SHA = ("106b685d3beaec7460472d19cb69fa5f21217e44eedadf15825377ba295d44b2",
             "730e4617d35c00638c3db7c4736a1c44f2429f5cbc81510425312fe8ddfcbc29")
PAIRS = ["on", "off", "reference-on", "reference-off"]
SLOT = (224, 163, 478, 211)
GROUPS = {"icon": "有插图映射的卡片", "plain": "无插图映射的卡片",
          "plantedIcon": "有插图映射的种植格", "plantedPlain": "无插图映射的种植格",
          "empty": "未种植格", "right": "草坪右侧同高区"}


def require(condition, why):
    if not condition:
        raise ValueError(why)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def project(x, y):
    # Exact inverse of the 640x960 backing projection at pixel centers.
    # 320 x 432 usable CSS px, centered at (160,240); fit = 320 / 1216.
    u = (2*x+1)*19
    v = (2*y+1-960)*19 + 615*20
    return u, v


def zone(x, y):
    u, v = project(x, y)
    if 182*20 <= v < 318*20 and 15*20 <= u < (15+170*7)*20 and (u-15*20) % 3400 < 162*20:
        return "card" + str(1+(u-15*20)//3400)
    if 458*20 <= v < 1048*20:
        return ("left" if u < 116*20 else "right" if u >= 1124*20 else "lawn") + str(1+(v-458*20)//2360)
    return "other"


def max_rgb(image):
    r, g, b = image.split()
    return ImageChops.lighter(r, ImageChops.lighter(g, b))


def contrast(image):
    return max_rgb(ImageChops.subtract(image.filter(ImageFilter.MaxFilter(3)), image.filter(ImageFilter.MinFilter(3))))


def signed(before, after):
    # Two saturated differences preserve both signs of every 8-bit RGB delta.
    parts = ImageChops.subtract(after, before), ImageChops.subtract(before, after)
    for part in parts:
        part.paste(0, SLOT)
    return parts


def verify_pair(reference, other):
    require(all(not ImageChops.difference(x, y).getbbox() for x, y in zip(reference, other, strict=True)),
            "different signed residual map")


def pictures():
    hashes = {}
    records = []
    probes, pages = [], []
    for i, (folder, frame) in enumerate(((OLD, 119), (OUT, 9190))):
        raw = (folder / "chromium.json").read_bytes()
        require(digest(raw) == INPUT_SHA[i], "unexpected replay data")
        record = json.loads(raw)
        probe = (folder/('probe.html' if i else 'chromium.html')).read_bytes()
        require(digest(probe) == (record['info']['probe'] if i else record['page']), "unexpected instrumented page")
        probes.append(digest(probe))
        pages.append(record['info']['page'] if i else record['build'])
        row = record['rows'][-1]
        records.append(row)
        for k, kind in enumerate(PAIRS):
            name = f"chromium-{frame}-{kind}.png"
            data = (folder/name).read_bytes()
            expected = row['images'][kind] if i else row['files'][k]['sha256']
            require(digest(data) == expected, "screenshot hash " + name)
            with Image.open(io.BytesIO(data)) as image:
                require(image.size == (640, 960) and image.format == 'PNG', "viewport")
                hashes[name] = (expected, image.convert("RGB"))
    require(records[0]['index'] == 119 and records[1]['frame'] == 9190 and
            records[0]['before'] == records[1]['before'] and
            records[0]['data']['cells'] == records[1]['data']['cells'], "incompatible replay states")
    return hashes, records[1], probes, pages


def slots(row):
    # Transcribed from the two hash-pinned probe pages. The campaign's first
    # coordinate is a deck index, whereas gardenInit uses the actual unit id.
    deck = [0, 1, 2, 3, 38, 4, 5]
    initial = [(1,0,2), (0,1,0), (2,2,1), (3,2,4), (0,3,0), (1,3,2)]
    plan = [(1,4,1), (1,1,1), (0,0,0), (0,2,0), (0,4,0), (4,1,2), (4,3,3), (4,2,2)]
    plan += [(2,r,3 if r == 2 else 4) for r in (0,4,1,3,2)]
    plan += [(3,r,6) for r in (2,0,4,1,3)] + [(4,r,5) for r in (0,4,2,1,3)]
    layout = initial + [(deck[s],r,c) for s,r,c in plan]
    kinds = {(r,c):t for t,r,c in layout}
    before = list(map(tuple, row['before']['plants']))
    require(len(kinds) == len(layout) and len(set(before)) == len(before) and
            set(before) <= kinds.keys(), "ambiguous plant location")
    require((0,0) in before and [p for p in before if p != (0,0)] == list(map(tuple,row['data']['cells'])),
            "pre-touch grid mismatch")
    return deck, {cell:kinds[cell] for cell in before}


def locate(delta, row):
    deck, plants = slots(row)
    # Only the five mapped ids in this particular seven-card deck.
    mapped = {0, 1, 2, 3, 4}
    regions = {}
    for i, unit in enumerate(deck, 1):
        regions[f"card{i}"] = ("icon" if unit in mapped else "plain", unit)
    for r in range(5):
        for c in range(9):
            unit = plants.get((r,c))
            group = "empty" if unit is None else "plantedIcon" if unit in mapped else "plantedPlain"
            regions[f"r{r+1}c{c+1}"] = (group, unit)
    regions["right"] = ("right", None)
    counts = {key:dict(group=group, unit=unit, changed=0, above24=0) for key,(group,unit) in regions.items()}
    for i, d in enumerate(delta.tobytes()):
        if not d:
            continue
        y, x = divmod(i, 640)
        name = zone(x,y)
        if name.startswith('lawn'):
            column = (project(x,y)[0] - 116*20)//(112*20)
            name = f"r{name[-1]}c{column+1}"
        elif name.startswith('right'):
            name = "right"
        require(name in counts, "outside classified regions")
        counts[name]['changed'] += 1
        counts[name]['above24'] += int(d > 24)
    groups = {}
    for group in GROUPS:
        members = [v for v in counts.values() if v['group'] == group]
        groups[group] = dict(regions=len(members), affected=sum(v['changed'] > 0 for v in members),
                             changed=sum(v['changed'] for v in members), above24=sum(v['above24'] for v in members))
    return dict(groups=groups, regions=counts)


def render(shot, points):
    picture = Image.new("RGB", (1120, 880), "#112126")
    draw = ImageDraw.Draw(picture)
    font = ImageFont.load_default(size=19)
    draw.text((32, 22), "Edge   /   frame 9190   /   absolute channel change > 24   /   view from (0, 220)", font=font)
    picture.paste(shot.crop((0, 220, 640, 740)).resize((960, 780), Image.Resampling.NEAREST), (32, 65))
    for x, y, _, _, _ in points:
        col = {"card":"#21eafa", "lawn":"#ff4ce2", "right":"#ffd546"}.get(zone(x,y)[:-1], "#ffffff")
        cx, cy = 32+int((x+.5)*1.5), 65+int((y-219.5)*1.5)
        draw.ellipse((cx-3,cy-3,cx+3,cy+3),outline="#15181e",width=2)
        draw.ellipse((cx-2,cy-2,cx+2,cy+2),fill=col)
    for i,(label,color) in enumerate((("Cards","#21eafa"),("Lawn","#ff4ce2"),("Right","#ffd546"))):
        draw.text((1017, 104+60*i), label, font=font, fill=color)
    out = io.BytesIO()
    picture.save(out, format="PNG")
    return out.getvalue()


def audit():
    captured, row, probes, pages = pictures()
    for frame in (119,9190):
        for state in ("on","off"):
            require(captured[f"chromium-{frame}-{state}.png"][0] ==
                    captured[f"chromium-{frame}-reference-{state}.png"][0], "reference differs")
    maps = {}
    for kind in PAIRS:
        a, b = [captured[f"chromium-{frame}-{kind}.png"][1] for frame in (119,9190)]
        maps[kind] = signed(a,b)
    for part in PAIRS[1:]:
        verify_pair(maps['on'], maps[part])
    signed_sha = {k:digest(positive.tobytes()+negative.tobytes()) for k,(positive,negative) in maps.items()}
    delta = max_rgb(ImageChops.lighter(*maps["on"]))
    old, new = [captured[f"chromium-{frame}-on.png"][1] for frame in (119,9190)]
    local_a, local_b = contrast(old), contrast(new)
    zones, high, points = Counter(), Counter(), []
    for i, d in enumerate(delta.tobytes()):
        if not d:
            continue
        y, x = divmod(i, 640)
        key = zone(x,y)
        zones[key] += 1
        if d > 24:
            high[key] += 1
            diff = [v-u for u,v in zip(old.getpixel((x,y)),new.getpixel((x,y)))]
            points.append([x,y,diff,local_a.getpixel((x,y)),local_b.getpixel((x,y))])
    require(sum(zones.values()) == 21929 and len(points) == 237, "unexpected residual count")
    peak = max(points, key=lambda p:max(map(abs,p[2])))
    graphic = render(new, points)
    info = dict(captureSha=INPUT_SHA, probeSha=probes, releasePage=pages[0], trialPage=pages[1],
                realDevice=False, humanReview=False, location=locate(delta, row),
                sources={k:v[0] for k,v in captured.items()}, signedSha=signed_sha,
                excluded=SLOT, all=zones, above24=high, thresholds={k:sum(delta.histogram()[k+1:]) for k in (0,4,8,16,24,32,48,64)},
                oldAbove96=sum(p[3]>96 for p in points), newAbove96=sum(p[4]>96 for p in points),
                oldMin=min(p[3] for p in points), peak=peak, columns=["x","y","newMinusOldRGB","old3x3Range","new3x3Range"],
                points=points, picture=digest(graphic))
    return info, graphic


def markdown(info):
    x,y,rgb,_,_ = info['peak']
    cards, lawn, right = (sum(n for key, n in info['above24'].items() if key.startswith(prefix))
                          for prefix in ('card', 'lawn', 'right'))
    lines = ["# Chromium 第 9190 帧木牌外差异", "",
             "对照[原版](../../sprout-1855/wave-dense/chromium-119-on.png)与[波数试验页](chromium-9190-on.png)。"
             "全部使用已有图像。[差异标记图](residual.png) · [输入摘要和逐点坐标](residual.json) · [试验报告](summary.md)", "",
             "显示文字、擦去文字、隐藏页面其他元素后显示文字、隐藏后擦去文字共四对。"
             "在 640×960 物理像素中排除 [224,478) × [163,211) 木牌框。每对都算试验页减原版的逐通道有符号差，"
             "分别保存正负部分并逐字节比较。四幅差分图完全一致。木牌外有 21,929 个像素有差异，"
             "其中 237 个像素至少一个通道的绝对差超过 24，四对中的坐标、方向和幅度都相同。", "",
             "因此，擦除三字段文字和隐藏页面其他元素这两项操作没有改变这批差异。四组截图来自同一时刻的图层对照，不能据此判断跨次运行的稳定性。", "",
             "| 位置 | 任意差异 | 超过 24 |","|---|---:|---:|"]
    for prefix,label in (("card","卡片"),("lawn","草坪"),("right","草坪右侧同高区域")):
        for name in sorted(k for k in info['all'] if k.startswith(prefix)):
            lines.append(f"| {label} {name[-1]} | {info['all'][name]:,} | {info['above24'].get(name,0)} |")
    lines += ["", "按像素中心反投影至方形布局。卡片按从左至右的 7 个卡框，草坪按从上至下的 5 行分区。"
              f"超过 24 的差异里，卡框内 {cards} 个，草坪内 {lawn} 个，草坪右侧同高区域 {right} 个。位置不能说明是哪一层绘制导致差异。", "",
              f"最大差在 ({x}, {y})，RGB 增量为 {rgb}。以各点为中心，取 3×3 邻域内各通道极差的最大值。"
              f"在这 237 点上，原图最小值为 {info['oldMin']}，有 {info['oldAbove96']} 个点超过 96，试验图有 {info['newAbove96']} 个点超过 96。"
              "该指标描述局部色差，不能证明存在位移、抗锯齿变化或缓存问题。仅凭现有截图仍无法确认成因。"]
    groups = info['location']['groups']
    empty = [k for k,v in info['location']['regions'].items() if v['group']=='empty' and v['changed']]
    lines += ["", "## 按触摸前的占位继续定位", "",
              "核对[原采集页](../../sprout-1855/wave-dense/chromium.html)和[试验采集页](probe.html)的哈希，"
              "两次触摸前的记录相同。两页都先重绘再执行铲除，因此使用重绘时的 27 格，包含左上格。"
              "按 gardenInit 初始植物、campaign 采购计划和牌组推算各格编号。"
              "两份记录只提供坐标，不含每株编号。空格和占位以记录为准，插图映射指 plantIllustrations 中存在对应编号。", "",
              "| 位置 | 有差异区域数 / 总数 | 任意差异 | 超过 24 |", "|---|---:|---:|---:|"]
    for key, label in GROUPS.items():
        g = groups[key]
        lines.append(f"| {label} | {g['affected']} / {g['regions']} | {g['changed']:,} | {g['above24']} |")
    lines += ["", "JSON 中 r1c1 表示第 1 行第 1 列。未种植格中有差异的是 " + "、".join(empty) + "。"
              f"木牌外 237 点中，{groups['plantedIcon']['above24']+groups['icon']['above24']} 点落在有插图映射的卡片或种植格。"
              "这可以缩小后续排查范围，但无法区分各格内的叠绘、图像缩放或绘制缓存。", "",
              "两版同一显隐状态下，隐藏其他元素前后的整图文件哈希分别相同。四组对照只含两组不同的图片内容。"
              "原记录按多个视口轮换，试验记录在固定视口切换战斗帧，缺少相同运行顺序的对照。"]
    return '\n'.join(lines)+'\n'


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--write', action='store_true')
    args = parser.parse_args()
    report, png = audit()
    for suffix, data in [('json',(json.dumps(report,ensure_ascii=False,indent=2)+'\n').encode()),
                         ('png',png),('md',markdown(report).encode())]:
        target = OUT/f"residual.{suffix}"
        if args.write:
            target.write_bytes(data)
        require(target.read_bytes()==data, "stale " + suffix)
    print(report['above24'],report['peak'],len(set(report['signedSha'].values())))
