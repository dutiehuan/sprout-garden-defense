"""Locate weak edge clusters and compare short transient windows in sprout-1855 only."""
import argparse
from array import array
from hashlib import sha256
from io import BytesIO
from itertools import accumulate
import json
import math
from pathlib import Path
from statistics import median
import sys

from PIL import Image, ImageChops, ImageDraw, ImageFilter


ROOT = Path(__file__).resolve().parents[2]
ARCHIVE = ROOT / '.build/sprout-1855'
OUTPUT = ROOT / '.build/sprout-readability/media'
BUILD = '6840f43ff8fb6d9c74ecc465864ccc68a16e237d723936a1a2fad1c9ec9507f8'
# Frozen hashes make --write reject changes to reports, paired images or PCM inputs.
ART = '67a9bdc856aca5fba7be1e39dd7ce987425076fab69dc77ee245e8bbab4401d4'
PCM = '7ee5637c682c1bf0a2ebffd540e0994d45c68fbeaaf2ca9674a411d50af66ddc'
INDEX = '0db01297d379383262b1ee33ed2a9ba9e6a40786bd5380edd304848bc42ecfd7'
RATES = (44100, 48000, 96000)
MODES = ('clean', 'notice', 'combat', 'gesture')
WINDOWS = (.25, .5, 1)
ENGINES = ('chromium', 'webkit')


def check(test, message):
    if not test:
        raise ValueError(message)


def hashed(path, expected):
    data = path.read_bytes()
    check(sha256(data).hexdigest() == expected, f'input changed: {path.name}')
    return data


def inventory(art):
    cards = art['cards']
    check(art['humanReview'] is False and art['build'] == BUILD and
          [c['number'] for c in cards] == list(range(1, 25)) and
          len({c['key'] for c in cards}) == 24, 'art coverage')
    paths = {'art-next/technical.json', 'audio-focus/frames.json'}
    for engine in ENGINES:
        paths.add(f'art-next/review-{engine}.json')
    for c in cards:
        actor = c['number'] > 8
        samples = c['samples']
        check([s['engine'] for s in samples] == [e for e in ENGINES for _ in range(2 if actor else 1)]
              and all(('edge' in s) == actor for s in samples), 'art samples')
        for s in samples:
            for k in ('full', 'crop', 'on', 'off'):
                if k in s:
                    paths.add((ARCHIVE/'art-next'/s[k]).resolve().relative_to(ARCHIVE.resolve()).as_posix())
            if 'local' in s:
                paths.add(f"check/src/art/{c['key']}.webp")
    sources = {p: sha256((ARCHIVE/p).read_bytes()).hexdigest() for p in sorted(paths)}
    check(sha256(json.dumps(sources, sort_keys=True).encode()).hexdigest() == INDEX, 'image set')
    for e in ENGINES:
        row = json.loads((ARCHIVE/f'art-next/review-{e}.json').read_bytes())
        check(row['engine'] == e and row['build'] == BUILD and row['blankExport'] == 24, 'review status')
    return sources


def cluster(pixels):
    """Eight-neighbour connectivity on the observed weak pixels only."""
    rest = set(pixels)
    best = set()
    while rest:
        pending = [rest.pop()]
        group = set(pending)
        while pending:
            x, y = pending.pop()
            for i in range(x-1, x+2):
                for j in range(y-1, y+2):
                    if (i, j) in rest:
                        rest.remove((i, j))
                        pending.append((i, j))
                        group.add((i, j))
        if len(group) > len(best) or (len(group) == len(best) and min(group) < min(best)):
            best = group
    return best


def weak_map(tile, weak, total):
    check(0 <= len(weak) <= total and total > 0, 'edge counts')
    region = cluster(weak)
    overlay = tile.convert('L').convert('RGB')
    draw = ImageDraw.Draw(overlay)
    draw.point(sorted(weak), '#299bca')
    draw.point(sorted(region), '#ff5800')
    box = None
    if region:
        xs, ys = zip(*region)
        box = [min(xs), min(ys), max(xs)+1, max(ys)+1]
    return dict(edge=total, weak=len(weak), largest=len(region), bounds=box), (tile, overlay)


def at_css(image):
    return image.resize(tuple(round(n/1.5) for n in image.size), Image.Resampling.LANCZOS)


def actor(on, off, expected):
    check(on.size == off.size and on.mode == off.mode == 'RGB', 'unpaired actor')
    r, g, b = ImageChops.difference(on, off).split()
    support = ImageChops.lighter(r, ImageChops.lighter(g, b)).point(lambda v: 255 if v > 24 else 0)
    edge = ImageChops.subtract(support, support.filter(ImageFilter.MinFilter(3)))
    gray = ImageChops.difference(on.convert('L'), off.convert('L'))
    weak = {(i % on.width, i // on.width) for i, (hit, v) in
            enumerate(zip(edge.tobytes(), gray.tobytes())) if hit and v <= 24}
    total = edge.histogram()[255]
    check(expected == dict(n=total, gray=total-len(weak)), 'actor edge replay')
    return weak_map(on, weak, total)


def icon(tile, asset):
    # Compare only opaque pixels with an observed transparent neighbour in this projection.
    alpha = asset.resize(tile.size, Image.Resampling.LANCZOS).getchannel('A')
    gray = tile.convert('L')
    weak, n = set(), 0
    for y in range(tile.height):
        for x in range(tile.width):
            if alpha.getpixel((x, y)) < 240:
                continue
            near = [gray.getpixel((i, j)) for i in range(max(0, x-3), min(x+4, tile.width))
                    for j in range(max(0, y-3), min(y+4, tile.height)) if alpha.getpixel((i, j)) <= 15]
            if near:
                n += 1
                if abs(gray.getpixel((x, y))-median(near)) <= 24:
                    weak.add((x, y))
    return weak_map(tile, weak, n)


def scene(tile, side=48):
    """Densest tile of local light/dark changes, including any UI in the screenshot."""
    gray = tile.convert('L')
    high = gray.filter(ImageFilter.MaxFilter(3))
    low = gray.filter(ImageFilter.MinFilter(3))
    mask = ImageChops.subtract(high, low).point(lambda v: 255 if v > 24 else 0)
    boxes = [(x, y, x+side, y+side) for y in range(0, tile.height-side+1, side)
             for x in range(0, tile.width-side+1, side)]
    check(boxes, 'scene too small')
    counts = [mask.crop(b).histogram()[255] for b in boxes]
    box = boxes[counts.index(max(counts))]
    return dict(dense=max(counts), area=side**2, tiles=len(boxes), bounds=list(box)), (
        tile.crop(box), mask.crop(box).convert('RGB'))


def artwork(cards):
    results, images = [], []
    folder = ARCHIVE/'art-next'

    def load(name):
        with Image.open(folder/name) as img:
            return img.convert('RGB')

    for c in cards:
        key, samples, pairs = c['key'], [], []
        for s in c['samples']:
            row = dict(engine=s['engine'], scene=s['scene'], crop=s['crop'], full=s['full'])
            if 'edge' in s:
                metric, pair = actor(at_css(load(s['on'])), at_css(load(s['off'])), s['edge'])
                row.update(metric, on=s['on'], off=s['off'])
            elif 'local' in s:
                frame = load(s['full'])
                with Image.open(ARCHIVE/f'check/src/art/{key}.webp') as asset:
                    readings = [icon(frame.crop(p['box']), asset) for p in s['local']]
                i = max(range(len(readings)), key=lambda j: readings[j][0]['largest'])
                pair = readings[i][1]
                row.update(seat=i+1, positions=[dict(v[0], box=p['box'])
                           for v, p in zip(readings, s['local'], strict=True)], **readings[i][0])
            else:
                metric, pair = scene(at_css(load(s['crop'])))
                row.update(metric)
            samples.append(row)
            pairs.append(pair)
        results.append(dict(number=c['number'], key=key, title=c['title'], focus=c['focus'], samples=samples))
        images.append(pairs)
    return results, board(results, images)


def board(cards, images):
    heights = [max(60, max(p[0].height for p in line)+14) for line in images]
    canvas = Image.new('RGB', (1040, sum(heights)+52), '#12202c')
    draw, top = ImageDraw.Draw(canvas), 52
    draw.text((10, 10), 'SPROUT / 1855   |   01-03 dense tile   /   04-08 device px   /   09-24 CSS px', fill='white')
    for i, name in enumerate(('Chromium', 'WebKit')):
        draw.text((364+i*448, 35), name+'   (actors: day / night)', fill='#afdfef', anchor='mm')
    for c, line, h in zip(cards, images, heights, strict=True):
        draw.line((0, top, canvas.width, top), fill='#39505f')
        draw.text((10, top+h//2), f"{c['number']:02} {c['key']}", fill='white', anchor='lm')
        step = 896 // (len(line)*2)
        for j, image in enumerate(x for pair in line for x in pair):
            check(image.width <= step, 'image width')
            canvas.paste(image, (144+j*step+(step-image.width)//2, top+(h-image.height)//2))
        top += h
    out = BytesIO()
    canvas.save(out, 'PNG')
    return out.getvalue()


def windows(signal, frames, widths):
    """Index i denotes the transition from sample i-1 to sample i, i >= 1."""
    first, stop, fresh = frames
    check(1 <= first < stop < fresh < len(signal), 'audio schedule')
    sums = [0., *accumulate((b-a)**2 for a, b in zip(signal, signal[1:]))]
    readings = []
    for width in widths:
        start = stop-width//2
        check(0 < width <= stop-first and width <= fresh-stop and
              fresh+width <= len(signal), 'window overlaps fresh cue')

        def measure(i):
            return sums[i+width-1]-sums[i-1]

        def peak(lo, hi):
            j = max(range(lo, hi-width+1), key=measure)
            return dict(first=j, energy=measure(j))

        before, after = peak(first, stop), peak(fresh, len(signal))
        limit = max(before['energy'], after['energy'])
        # Include every alignment with the stop transition, even at either end.
        sweep = [measure(i) for i in range(stop-width+1, stop+1)]
        readings.append(dict(width=width, first=start, energy=measure(start),
                             before=before, after=after, sweepMin=min(sweep), sweepMax=max(sweep),
                             aboveBoth=sum(v > limit for v in sweep)))
    return readings


def decode(row, raw):
    size = 115*row['rate']//100
    check(len(raw) == size*12 and sha256(raw).hexdigest() == row['sha256'], 'PCM evidence')
    values = array('f', raw)
    if sys.byteorder != 'little':
        values.byteswap()
    check(all(math.isfinite(x) for x in values), 'nonfinite samples')
    return values[:size], values[size:2*size], values[2*size:]


def audio(manifest, sources):
    rows = {(r['rate'], r['mode']): r for r in manifest['rows']}
    check(manifest['build'] == BUILD and manifest['engine'] == 'chromium' and
          len(rows) == len(manifest['rows']) == 12 and
          set(rows) == {(r, m) for r in RATES for m in MODES}, 'audio matrix')
    results = []
    for rate in RATES:
        widths = [round(ms*rate/1000) for ms in WINDOWS]
        for mode in MODES:
            row = rows[rate, mode]
            path = f'audio-focus/{rate}-{mode}.f32'
            check(row['file'] == Path(path).name, 'capture name')
            sources[path] = row['sha256']
            master, effects, music = decode(row, (ARCHIVE/path).read_bytes())
            frames = row['frames']
            _, stop, fresh = frames
            if mode == 'clean':
                reference = master, effects, music, frames
            check(frames == reference[3] and fresh-stop == 128 and music == reference[2]
                  and not any(effects[stop:fresh]) and any(effects[fresh:]) and
                  bool(any(effects[:stop])) == (mode != 'clean') and
                  max(abs(m-a-b) for m, a, b in zip(master, effects, music)) <= 1e-6,
                  'music, effects or mix')
            for track, control in zip((master, effects), reference):
                check(max(abs(x-y) for x, y in zip(track[stop:], control[stop:])) <= 1e-6, 'restart')
            results.append(dict(rate=rate, mode=mode, frames=frames,
                                master=windows(master, frames, widths),
                                effects=windows(effects, frames, widths),
                                music=windows(music, frames, widths) if mode == 'clean' else None))
    return results


def ratios(row):
    return [(v['energy']/v['before']['energy'], v['energy']/v['after']['energy'])
            for v in row['master']]


def markdown(report):
    base = '../../sprout-1855/art-next/'
    rows = report['audio']
    cases = [r for r in rows if r['mode'] != 'clean']
    lines = ['# 音频中断短窗与 24 项美术局部对照', '',
             f'仅复算发布页 `{BUILD}` 的存档。未采集新样本，未评估候选页。'
             '[数据、原图路径与来源哈希](detail.json)。', '',
             '## 音乐与音效', '',
             '[Edge 离线混音](../../sprout-1855/audio-focus/summary.md)的 12 条音乐轨按采样率与对照完全相同。'
             '9 次中断恢复首块的 128 个音效采样均为零。主输出和音效从恢复起与无旧音源对照的绝对差不超过 10⁻⁶。'
             '为判断单步峰值能否代表较长瞬态，在主输出上比较等宽时间窗的相邻采样差平方和。', '',
             '每格为冻结接缝窗口相对于**中断前峰窗 / 第二击起至文件末尾峰窗**的倍数。'
             '按最接近的整数步数取窗，接缝步前放 ⌊步数/2⌋ 步。前段从首次预警与命中开始，'
             '两段参考均逐步滑动且不含接缝。JSON 另列音效轨与音乐对照数值，索引指向每步后一采样。', '',
             '| Hz | 恢复路径 | 0.25 ms | 0.5 ms | 1 ms |',
             '|---:|---|---:|---:|---:|']
    names = dict(notice='状态通知', combat='战斗先感知', gesture='触摸先恢复')
    for row in cases:
        values = ' | '.join(f'{a:.3f} / {b:.3f}' for a, b in ratios(row))
        lines.append(f"| {row['rate']} | {names[row['mode']]} | {values} |")
    for i, ms in enumerate(WINDOWS):
        louder = [r for r in cases if min(ratios(r)[i]) > 1]
        rates = '、'.join(str(k) for k in sorted({r['rate'] for r in louder}))
        lines.extend(['', f'{ms:g} ms 窗口中，{len(louder)}/9 次接缝高于两段峰窗。'
                      + (f'涉及 {rates} Hz。' if rates else '')])
    lines += ['', '把接缝步从窗口第一步移到最后一步，逐步扫描所有对齐方式。每格是同时超过两段峰窗的'
              '位置数 / 窗口步数。三条路径分别给出，顺序同上表。', '',
              '| Hz | 0.25 ms | 0.5 ms | 1 ms |', '|---:|---:|---:|---:|']
    for rate in RATES:
        cells = []
        for i in range(len(WINDOWS)):
            values = [r['master'][i] for r in cases if r['rate'] == rate]
            cells.append(' · '.join(f"{v['aboveBoth']}/{v['width']}" for v in values))
        lines.append(f"| {rate} | {' | '.join(cells)} |")
    lines += ['', '三条路径复用同一组场景和时钟，不能当作独立随机重复。接缝跨过冻结时段，'
              '文件没有冻结期间的扬声器输出。这些比值只刻画局部变化，未判断爆音、听感、系统音频焦点或 WebKit 混音。',
              '', '## 美术局部定位', '',
              f'[对照图](detail.png)按[评审页]({base}review.html)序号排列。各引擎每对图左为样本，右为标注。'
              '两端归档导出均为 24 项空白。技术读数不填写真人意见。', '',
              '- 背景按 1.5 倍截图缩回 CSS 尺寸，从左上角划分完整 48×48 格。'
              '统计各格中 3×3 邻域灰度极差大于 24 的像素。表列最大计数和左上角，白色标出计入的像素。包含界面和前景。',
              '- 图标与标志沿用设备像素投影。素材透明度 ≥240 且横纵 3 像素内有透明度 ≤15 的位置才计入。'
              '与这些邻近透明点对应的截图灰度中位数相差 ≤24 标为弱。生命与得分取连片最大的席位，后三席位置由布局推算。',
              '- 角色按日、夜排列。沿用[灰度边缘]('+base+'technical.md)的 CSS 尺寸显隐图。'
              'RGB 最大通道差大于 24 的变化区中，与区外八邻接且显隐灰度差 ≤24 的边缘标为弱。可能包含光晕或阴影。',
              '- 04–24 列出最大八连通弱区像素数 / 全部弱像素数。橙色标出最大连片，蓝色为其余弱点。'
              '不能跨尺寸比较清晰度。点击数字查看原图，JSON 存有左闭右开定位框，角色相对显隐图，图标相对投影框。', '',
              '| 序号与项目 | Chromium | WebKit | 留给真人观察 |', '|---|---|---|---|']
    for c in report['art']:
        cells = []
        for engine in ENGINES:
            parts = []
            for s in c['samples']:
                if s['engine'] != engine:
                    continue
                if 'dense' in s:
                    x, y = s['bounds'][:2]
                    label = f"{s['dense']} @ {x},{y}"
                else:
                    label = f"{s['largest']} / {s['weak']}"
                    if len(s.get('positions', [])) > 1:
                        label += f" · 席{s['seat']}"
                parts.append(f"[{label}]({base}{s.get('on', s['full'])})")
            cells.append(' · '.join(parts))
        lines.append(f"| {c['number']:02} {c['title']} | {cells[0]} | {cells[1]} | {c['focus']} |")
    return '\n'.join(lines+[''])


def run(write=False):
    art = json.loads(hashed(ARCHIVE/'art-next/technical.json', ART))
    manifest = json.loads(hashed(ARCHIVE/'audio-focus/frames.json', PCM))
    sources = inventory(art)
    cards, png = artwork(art['cards'])
    report = dict(build=BUILD, humanReview=False, art=cards, windowsMs=WINDOWS,
                  audio=audio(manifest, sources), sources=sources, png=sha256(png).hexdigest())
    files = {'detail.png': png, 'detail.md': markdown(report).encode(),
             'detail.json': (json.dumps(report, ensure_ascii=False, allow_nan=False, indent=2)+'\n').encode()}
    if write:
        OUTPUT.mkdir(exist_ok=True, parents=True)
    for name, data in files.items():
        path = OUTPUT/name
        if write:
            path.write_bytes(data)
        check(path.read_bytes() == data, f'stale {name}')
    return report


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--write', action='store_true')
    report = run(parser.parse_args().write)
    print(len(report['art']), 'items,', len(report['audio']), 'captures,', len(report['sources']), 'inputs')
