"""Audit exported poses at CSS display size. No human verdicts are generated."""
from collections import defaultdict
from hashlib import sha256
from itertools import product
from pathlib import Path
import json
import sys

from PIL import Image, ImageChops


ENGINES = ('chromium', 'webkit')
SIZES = {390: 844, 844: 390}
NAMES = {'plant-peashooter': '单发射手', 'plant-snowpea': '寒冰射手', 'zombie-giant': '巨型敌人'}
POSES = ('摆动 0°', '摆动 45°', '摆动 90°', '摆动 135°', '摆动 180°', '半后仰', '摆动 270°', '全后仰')
GIANT = ('迈步 0°', '迈步 45°', '迈步 90°', '迈步 135°', '迈步 180°', '啃咬 0 ms', '啃咬 165 ms', '啃咬 330 ms')


def require(value, label):
    if not value:
        raise ValueError(label)


def read(path):
    return json.loads(path.read_text('utf-8-sig'))


def inventory(data, build):
    require(data['build'] == build and set(data['engines']) == set(ENGINES), 'build or engines')
    expected = set(product(ENGINES, SIZES, NAMES, (3, 4), (1, 6), range(8)))
    projections = {}
    distinct = defaultdict(set)
    for row in data['rows']:
        entry = tuple(row[k] for k in ('engine', 'width', 'key', 'col', 'level', 'i'))
        require(entry in expected, 'duplicate or unexpected pose')
        expected.remove(entry)
        engine, width, key, col, _, index = entry
        point = engine, width, key, col, index
        bounds = row['bounds']
        x, y, r, b = bounds
        require(0 <= x < r <= 2*width and 0 <= y < b <= 2*SIZES[width], 'clipped')
        require(projections.setdefault(point, bounds) == bounds, 'day/night projection')
        distinct[entry[:-1]].add(row['hashes']['on'])
    require(not expected, 'missing pose')
    require(all(len(images)>1 for images in distinct.values()), 'unchanged poses')
    return {k: min(len(v) for group, v in distinct.items() if group[2] == k) for k in NAMES}


def contrast(a, b):
    require(a.size == b.size, 'size')
    red, green, blue = ImageChops.difference(a, b).split()
    hist = ImageChops.lighter(red, ImageChops.lighter(green, blue)).histogram()
    strong, visible = sum(hist[61:]), sum(hist[25:])
    require(visible, 'invisible pose')
    return strong, visible


def load_pose(out, row, state):
    name = '-'.join(str(row[k]) for k in ('engine', 'width', 'key', 'col', 'level', 'i'))
    relative = f'poses/{name}-{state}.png'
    path = out/relative
    require(sha256(path.read_bytes()).hexdigest() == row['hashes'][state], relative)
    x, y, r, b = row['bounds']
    with Image.open(path) as image:
        require(image.size == (r-x, b-y), 'projection size')
        size = tuple(round(n/2) for n in image.size)
        return image.convert('RGB').resize(size, Image.Resampling.LANCZOS), relative


def report(release, out):
    build = read(release/'pair.json')['current']
    for package in ('apk.html', 'ipa.html'):
        require(sha256((release/package).read_bytes()).hexdigest() == build, 'packaged page')
    data = read(out/'poses.json')
    diversity = inventory(data, build)
    groups = defaultdict(list)
    for row in data['rows']:
        a, row['on'] = load_pose(out, row, 'on')
        b, row['off'] = load_pose(out, row, 'off')
        row['strong'], row['visible'] = contrast(a, b)
        row['ratio'] = row['strong']/row['visible']
        groups[row['key'], row['level'], row['col']].append(row)
    lines = [
        '# 萌芽保卫战 · 三项待复核角色的姿势对照', '',
        f'网页 SHA-256 为 `{build}`。Chromium 使用 APK 提取页，WebKit 使用 IPA 提取页。',
        '横竖屏分别为 844×390、390×844，DPR 2。固定第 3 行，日夜各取第 3、4 列（列从零起算）。',
        '每格汇总两端、两个视口各 8 个姿势。每个姿势依次显示、隐藏并恢复同一角色，检查还原图与首次绘制一致。',
        '以角色投影框为界，Lanczos 缩至 CSS 尺寸。每像素取 RGB 最大通道差，强差占比为差值超过 60 的像素数除以超过 24 的像素数。', '',
        '射手按摆动相位每 45° 取样，第 6、8 次加入半幅和全幅后仰。巨型敌人取五个迈步相位和三个啃咬时刻。',
        '固定位置，独立设置姿势。部分相位会重复同一轮廓。按引擎、视口、日夜、列分组，每组八次显示中至少得到'
        + '、'.join(f'{NAMES[k]} {n} 张' for k,n in diversity.items()) + '不同图像。',
        '下表仅反映样本范围，未模拟完整战斗或测量帧率。所有真人意见仍待填写。', '',
        '| 角色 | 场景 | 强差占比范围 | 最低样本 | 图像 |',
        '|---|---|---|---|---|'
    ]
    for (key, level, col), rows in sorted(groups.items()):
        worst = min(rows, key=lambda r:r['ratio'])
        highest = max(r['ratio'] for r in rows)
        scene = ('日间' if level == 1 else '夜间') + f' · 列 {col}'
        pose = (GIANT if key == 'zombie-giant' else POSES)[worst['i']]
        label = f"{worst['engine']} · 宽 {worst['width']} · {pose} · {worst['strong']}/{worst['visible']}"
        links = f"[显示]({worst['on']}) · [隐藏]({worst['off']})"
        lines.append(f"| {NAMES[key]} | {scene} | {worst['ratio']:.1%}–{highest:.1%} | {label} | {links} |")
    lines += ['', '[全部逐帧读数](measurements.json) · [原始文件索引](poses.json)', '']
    (out/'measurements.json').write_text(json.dumps(data, indent=2, ensure_ascii=False)+'\n', 'utf8')
    (out/'poses.md').write_text('\n'.join(lines), 'utf8')
    print(build[:8], len(data['rows']), 'poses,', len(groups), 'groups')


if __name__ == '__main__':
    if len(sys.argv) != 3:
        raise SystemExit('python qa/art-review-poses.py RELEASE OUTPUT')
    report(Path(sys.argv[1]), Path(sys.argv[2]))
