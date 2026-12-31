"""Recompute short-screen layout, hit tests and transient boss geometry."""
import hashlib
import math
import sys

from PIL import Image

if __package__:
    from .arena_audit import ROOT, check, current_archive
    from .arena_drag_audit import number, read, verify_pages
else:
    from arena_audit import ROOT, check, current_archive
    from arena_drag_audit import number, read, verify_pages


# Width, height, top inset and bottom inset, in CSS pixels.
PLAN = [(553, 460, 0, 0), (552, 460, 0, 0), (551, 460, 0, 0), (552, 459, 0, 0),
        (441, 400, 0, 0), (440, 400, 0, 0), (321, 399, 59, 34), (321, 400, 0, 0),
        (321, 400, 59, 0), (321, 400, 0, 34), (321, 400, 59, 34), (321, 401, 59, 34),
        (321, 400, 59, 34)]
SAMPLES = [(.5, .5), (.16, .5), (.84, .5), (.5, .2), (.5, .8)]
ENGINES = {'chromium': 'apk.html', 'webkit': 'ipa.html'}
SHOTS = (1, 7, 10)


def split(w, h, top, bottom):
    # Model only the short-screen media queries used in PLAN.
    check(399 <= h <= 480 and 321 <= w <= 553, 'unsupported viewport')
    half = (top + bottom) / 2
    if (h >= 400 and (w <= 440 or w <= h)) or (h >= 460 and 5*w <= 6*h):
        rows = 2
        arena = max(65 + half, min(h - 270 - half, .31*h))
    else:
        rows = 1
        arena = .38*h - .3*half if h < 400 and w <= 440 else .43*h
    return rows, arena + (top - bottom) / 2


def box(rect, inside=None):
    check(len(rect) == 4 and all(number(n) for n in rect)
          and rect[0] < rect[2] and rect[1] < rect[3], 'invalid box')
    if inside is not None:
        check(inside[0] <= rect[0] and inside[1] <= rect[1] and
              rect[2] <= inside[2] and rect[3] <= inside[3], 'outside parent')
    return rect


def choices(seats, bounds, rows, mid):
    check(len(seats) == 4 and rows in (1, 2), 'seat count')
    cols = 4 // rows
    buttons = []
    for i, seat in enumerate(seats):
        check(type(seat['id']) is int and seat['id'] == i and len(seat['buttons']) == 3, 'seat')
        zone = box(seat['zone'], bounds)
        if i % cols:
            left = seats[i-1]['zone']
            check(left[2] <= zone[0] and left[1::2] == zone[1::2], 'seat column')
        if i >= cols:
            above = seats[i-cols]['zone']
            check(above[3] <= zone[1] and above[::2] == zone[::2], 'seat row')
        prev = box(seat['question'], zone)[3]
        for j, button in enumerate(seat['buttons']):
            l, t, r, b = box(button['rect'], zone)
            check(prev <= t and b-t >= 21.99, 'overlap or short button')
            prev = b
            check(len(button['hits']) == len(SAMPLES), 'hit count')
            for hit, (u, v) in zip(button['hits'], SAMPLES):
                x, y, owner, choice = hit
                check(number(x) and number(y) and abs(l + (r-l)*u - x) < .001
                      and abs(t + (b-t)*v - y) < .001, 'sample point')
                check(type(owner) is type(choice) is int and (owner, choice) == (i, j), 'wrong hit')
            buttons.append((t, (t+b)/2, b))
    return dict(top=min(t for t, _, _ in buttons), center=min(y for _, y, _ in buttons),
                above=[sum(btn[i] < mid for btn in buttons) for i in range(3)],
                height=min(b-t for t, _, b in buttons))


def measure(f, spec, edge, sync=False, impact=False):
    w, h, top, bottom = spec
    rows, cut = split(*spec)
    check(f['size'] == [w, h] and f['safe'] == [top, bottom] and f['full'] is edge, 'viewport')
    upper, lower = box(f['upper']), box(f['lower'])
    check(upper[:3] == [0, 0, w] and lower == [0, upper[3], w, h]
          and abs(upper[3] - cut) < .02, 'split')
    hud = box(f['hud'], upper)
    expected = math.ceil(hud[3] - hud[1])
    check(hud[:3] == [0, 0, w] and hud[3] > top and type(f['hudHeight']) is int
          and f['hudHeight'] > 0 and (sync or expected == f['hudHeight']), 'HUD')
    avatar = box(f['avatar'])
    spill = max(0, hud[3] - avatar[1], avatar[3] - upper[3], -avatar[0], avatar[2] - w)
    check(sync or (not spill and avatar[3] < h/2), 'boss out of bounds')
    seats = f['seats']
    check(f['boss'] == 3600 and [s['hp'] for s in seats] == ([156,138,156,156] if impact else [180,162,180,180])
          and all(s['targeted'] is (not impact) for s in seats), 'skill targets or damage')
    if impact:
        check(f['warning'] == '' and f['banner'] == [0, hud[3], w, hud[3]], 'lingering warning')
    else:
        banner = box(f['banner'], [0, hud[3], w, upper[3]])
        check(f['warning'] == '冰晶风暴' and (banner[2] <= avatar[0] or avatar[2] <= banner[0]
              or banner[3] <= avatar[1] or avatar[3] <= banner[1]), 'warning overlap')
    result = choices(seats, [0, lower[1], w, h-bottom], rows, h/2)
    return dict(**result, rows=rows, cut=upper[3], boss=avatar[3]-avatar[1], spill=spill,
                hud=f['hudHeight'], expected=expected, over=max(0, avatar[3]-upper[3]))


def validate(data, engine, sha):
    check(data['sha'] == sha and data['engine'] == engine and data['file'] == ENGINES[engine]
          and data['version'] and data['errors'] == [], 'capture metadata')
    for key, name in [('script', 'arena-layout.cjs'), ('helper', 'arena-drag.cjs')]:
        check(data[key] == hashlib.sha256((ROOT/'qa'/name).read_bytes()).hexdigest(), key)
    check(len(data['frames']) == len(PLAN), 'frame count')
    edge = engine == 'chromium'
    rows = []
    for spec, frame in zip(PLAN, data['frames']):
        a, b = frame['sync'], frame['settled']
        first = measure(a, spec, edge, sync=True)
        after = measure(b, spec, edge)
        check(a['seats'] == b['seats'] and a['banner'] == b['banner'], 'changed after resize')
        if rows and spec[:2] == PLAN[len(rows)-1][:2]:
            # Inset writes and synchronous reads share the same JS task.
            check(first['hud'] == rows[-1][1]['hud'], 'unexpected synchronous HUD height')
        if first['hud'] == after['hud']:
            check(a['avatar'] == b['avatar'], 'unexplained avatar drift')
        rows.append((first, after))
    check(data['frames'][10]['settled'] == data['frames'][12]['settled'], 'round trip drift')
    charge = measure(data['charge'], PLAN[-1], edge)
    measure(data['impact'], PLAN[-1], edge, impact=True)
    check(charge['boss'] < rows[-1][1]['boss'] and data['charge']['seats'] == b['seats'], 'charge pose')
    return rows, charge


def images(folder, data, engine):
    files = {f'{engine}-{i}.png': PLAN[i][:2] for i in SHOTS}
    check(set(data['shots']) == set(files), 'shot list')
    for name, (w, h) in files.items():
        file = folder/name
        check(hashlib.sha256(file.read_bytes()).hexdigest() == data['shots'][name], 'screenshot digest')
        with Image.open(file) as image:
            check(image.format == 'PNG' and image.size == (2*w, 2*h), 'screenshot size')
            image.verify()


def audit(base):
    sha = verify_pages(base, ROOT)
    folder = base/'arena-layout'
    lines = ['# 四人蓄力时的短屏布局与安全区', '', f'网页 SHA-256 为 `{sha}`。核对了两份安装包内页及提取页。'
             'Edge 启用浏览器全屏，WebKit 使用满屏视口。桌面离线模拟，DPR 为 2，表中均为 CSS 像素。', '',
             '使用固定战斗时钟和题目种子，在 8700 毫秒冰晶风暴蓄力期间改变视口和安全区。'
             '写入上下安全区后立即读取 DOM，再等待两次动画帧回调复查。同步读取会强制布局，'
             '不能说明当时已绘制或肉眼可见。每次对四席各三个按钮做中心及四周命中检测，'
             '每端共 28 份布局记录和 1680 个 elementFromPoint 结果，未派发触摸事件。', '',
             '表内记录回调后的分界、头像高度、最高按钮的上缘与中心。上方数依次为上缘、中心、下缘严格高于'
             '物理中线的按钮数。末列是同步读取时头像矩形越过 HUD 底边或首领区边界的最大距离。', '']
    for engine in ENGINES:
        data = read(folder/f'{engine}.json')
        rows, charge = validate(data, engine, sha)
        images(folder, data, engine)
        lines += [f"## [{engine} {data['version']}]({engine}.json)", '',
                  '| 视口 | 上 / 下 | 行 | 分界 | 头像高 | 按钮上缘 / 中心 | 上方数 | 同步越界 |',
                  '|---|---|---|---|---|---|---|---|']
        for i, ((w, h, t, b), (a, f)) in enumerate(zip(PLAN, rows)):
            name = f'{w}×{h}'
            if i in SHOTS:
                name = f'[{name}]({engine}-{i}.png)'
            lines.append(f"| {name} | {t} / {b} | {f['rows']} | {f['cut']:.2f} | {f['boss']:.2f} | "
                         f"{f['top']:.2f} / {f['center']:.2f} | {' / '.join(map(str,f['above']))} | {a['spill']:.2f} |")
        sync, settled = rows[9]
        compact = rows[10][1]
        lines += ['', f"同步越界 {sum(a['spill'] > 0 for a, _ in rows)} 次。321×400 从上 59 下 0 改为上 0 下 34 时，"
                  f"同步读出的 `--hud-height` 为 {sync['hud']}，头像下缘超出上区 {sync['over']:.2f}。"
                  f"两次回调后变量为 {settled['hud']}，上区内已容纳整个头像。"
                  f"上 59 下 34 时有 {compact['above'][2]} 个按钮完全高于中线，最小按钮高度为 {compact['height']:.2f}。"
                  f"最后一组再推进 382 毫秒，头像高 {charge['boss']:.2f}。再过 948 毫秒预警消失，四席各扣 24 点。", '']
    lines += ['## 结论与边界', '',
              '四人短屏没有固定五五分屏。people-battle.css 在高 460 且宽高比降到 6∶5 时切换为两行，'
              '上区由 43% 转为 31% 上限。高 400 且宽不超过 440 时也进入两行，'
              '上区受安全区、65 像素下限和为答题预留 270 像素的规则共同影响。', '',
              '两次回调后，各席的题目框和按钮框没有交叠，头像与预警框均在上区。'
              '同步读取时按钮位置及命中归属与回调后相同，但部分头像沿用旧 HUD 高度。'
              'people-screen.js 的 resize() 由 ResizeObserver 更新这个变量。'
              '此处仅检验 DOM 几何与采样点，未确认文字细节、真机闪帧或头像辨识度。', '',
              '[错峰四指与首领巡逻](../arena-stagger/audit.md) · [旋屏与技能结算](../arena-audit/rotation-replay.md)'
              ' · [第 50 关波次字形复核](../wave-dense/summary.md)', '']
    return '\n'.join(lines)


if __name__ == '__main__':
    import argparse
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('archive', nargs='?', default='')
    parser.add_argument('--write', action='store_true')
    args = parser.parse_args()
    base = current_archive(override=args.archive)
    report = audit(base)
    if args.write:
        (base/'arena-layout'/'summary.md').write_text(report, encoding='utf8')
    else:
        sys.stdout.write(report)
