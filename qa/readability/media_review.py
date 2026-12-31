"""Pair existing art masks and isolate the single interruption step in archived PCM."""
import argparse
from array import array
from collections import deque
from hashlib import sha256
from io import BytesIO
import json
from math import fsum, isclose
from statistics import median
import sys

from PIL import Image, ImageChops, ImageFilter

if __package__:
    from . import media_detail as source
else:
    import media_detail as source


DETAIL = '20ec65c40cd78632e94e1ef6df76f502f468b0635811f3f521a5f8311805a480'
OUT = source.OUTPUT
check = source.check


def components(points):
    """Largest 8-connected component, ties by lexicographically first (x, y)."""
    left = set(points)
    best = []
    while left:
        queue = deque([left.pop()])
        found = []
        while queue:
            x, y = queue.popleft()
            found.append((x, y))
            for i in (x-1, x, x+1):
                for j in (y-1, y, y+1):
                    if (i, j) in left:
                        left.remove((i, j))
                        queue.append((i, j))
        if len(found) > len(best) or (len(found) == len(best) and min(found) < min(best)):
            best = found
    if not best:
        return dict(largest=0, bounds=None)
    x, y = zip(*best)
    return dict(largest=len(best), bounds=[min(x), min(y), max(x)+1, max(y)+1])


def actor(on, off):
    check(on.size == off.size, 'actor geometry')
    w, h = on.size
    delta = ImageChops.difference(on, off).load()
    changed = {(x, y) for x in range(w) for y in range(h) if max(delta[x, y]) > 24}
    edge = {(x, y) for x, y in changed if any(
        (i, j) not in changed for i in range(max(0, x-1), min(w, x+2))
        for j in range(max(0, y-1), min(h, y+2)))}
    gray = ImageChops.difference(on.convert('L'), off.convert('L')).load()
    return edge, {p for p in edge if gray[p] <= 24}


def icon(tile, asset):
    w, h = tile.size
    alpha = asset.resize(tile.size, Image.Resampling.LANCZOS).getchannel('A').load()
    gray = tile.convert('L').load()
    edge, weak = set(), set()
    for x in range(w):
        for y in range(h):
            if alpha[x, y] < 240:
                continue
            bg = [gray[i, j] for i in range(max(x-3, 0), min(w, x+4))
                  for j in range(max(y-3, 0), min(h, y+4)) if alpha[i, j] <= 15]
            if bg:
                edge.add((x, y))
                if abs(gray[x, y]-median(bg)) <= 24:
                    weak.add((x, y))
    return edge, weak


def pair(edges, weak, boxes):
    sizes = [(r-l, b-t) for l, t, r, b in boxes]
    row = dict(boxes=boxes, weak=list(map(len, weak)), edge=list(map(len, edges)))
    if sizes[0] != sizes[1]:
        return dict(row, shared=None)
    shared = weak[0] & weak[1]
    return dict(row, shared=len(shared), commonEdge=len(edges[0] & edges[1]), **components(shared))


def dense_masks(images, samples, side=48):
    check(images[0].size == images[1].size, 'background geometry')
    masks = []
    for img in images:
        gray = img.convert('L')
        diff = ImageChops.subtract(gray.filter(ImageFilter.MaxFilter(3)), gray.filter(ImageFilter.MinFilter(3)))
        masks.append(diff.point(lambda v: 255 if v > 24 else 0))
    w, h = images[0].size
    cells = [[x, y, x+side, y+side] for y in range(0, h-side+1, side)
             for x in range(0, w-side+1, side)]
    check(cells, 'no complete tiles')
    both = ImageChops.darker(*masks)
    counts = [[mask.crop(cell).histogram()[255] for cell in cells] for mask in [*masks, both]]
    for s, col in zip(samples, counts[:2], strict=True):
        check((max(col), cells[col.index(max(col))], len(cells), side**2) ==
              (s['dense'], s['bounds'], s['tiles'], s['area']), 'tile mismatch')
    best = counts[2].index(max(counts[2]))
    return dict(bounds=cells[best], individual=[col[best] for col in counts[:2]],
                shared=counts[2][best], area=side**2)


def artwork(cards, read):
    def image(name, css=False):
        with Image.open(BytesIO(read('art-next/'+name))) as raw:
            frame = raw.convert('RGB')
        if css:
            return frame.resize(tuple(round(n/1.5) for n in frame.size), Image.Resampling.LANCZOS)
        return frame

    results = []
    for card in cards:
        n = card['number']
        rows = []
        for scene in dict.fromkeys(s['scene'] for s in card['samples']):
            samples = [s for s in card['samples'] if s['scene'] == scene]
            check(tuple(s['engine'] for s in samples) == source.ENGINES, 'engine pairing')
            key = 'crop' if n <= 3 else 'full' if n <= 8 else 'on'
            links = [s[key] for s in samples]
            frames = [image(name, key != 'full') for name in links]
            if n <= 3:
                rows.append(dict(scene=scene, links=links, **dense_masks(frames, samples)))
                continue
            if n <= 8:
                with Image.open(BytesIO(read(f"check/src/art/{card['key']}.webp"))) as raw:
                    asset = raw.convert('RGBA')
                positions = [s['positions'] for s in samples]
            else:
                positions = [[s] for s in samples]
            for seat, records in enumerate(zip(*positions, strict=True), 1):
                boxes, edges, weak = [], [], []
                for frame, sample in zip(frames, records, strict=True):
                    if n <= 8:
                        box = sample['box']
                        edge, points = icon(frame.crop(box), asset)
                    else:
                        box = [0, 0, *frame.size]
                        edge, points = actor(frame, image(sample['off'], True))
                    proof = dict(edge=len(edge), weak=len(points), **components(points))
                    check(all(sample[k] == v for k, v in proof.items()), 'edge mismatch')
                    boxes.append(box)
                    edges.append(edge)
                    weak.append(points)
                rows.append(dict(scene=scene, links=links, seat=seat if len(positions[0]) > 1 else None,
                                 **pair(edges, weak, boxes)))
        results.append(dict(number=n, title=card['title'], key=card['key'], rows=rows))
    return results


def peak(values, lo, hi, width):
    """Rolling sum over [lo, hi), including the final legal window."""
    check(0 < width <= hi-lo and 1 <= lo < hi <= len(values), 'reference range')
    total = top = fsum(values[lo:lo+width])
    for end in range(lo+width, hi):
        total += values[end]-values[end-width]
        top = max(top, total)
    return top


def analyze(master, music, frames, record):
    first, stop, fresh = frames
    w = record['width']
    check(len(master) == len(music) and 1 <= first < stop < fresh < len(master), 'audio clock')
    sq = [0., *((b-a)**2 for a, b in zip(master, master[1:]))]
    before = peak(sq, first, stop, w)
    after = peak(sq, fresh, len(sq), w)
    ceiling = max(before, after)
    check(ceiling > 0, 'zero reference')
    sweep = [fsum(sq[i:i+w]) for i in range(stop-w+1, stop+1)]
    center = sweep[w-1-w//2]
    for observed, expected in [(before, record['before']['energy']), (after, record['after']['energy']),
                               (center, record['energy']), (min(sweep), record['sweepMin']),
                               (max(sweep), record['sweepMax'])]:
        check(isclose(observed, expected, rel_tol=1e-8, abs_tol=1e-12), 'energy mismatch')
    above = sum(v > ceiling for v in sweep)
    check(above == record['aboveBoth'] and center > 0, 'sweep count')
    music_sq = (music[stop]-music[stop-1])**2
    replaced = [v-sq[stop]+music_sq for v in sweep]
    return dict(width=w, stepShare=sq[stop]/center, above=above,
                musicOnlyAbove=sum(v > ceiling for v in replaced), musicOnlyMaxRatio=max(replaced)/ceiling)


def audio(rows, read):
    results = []
    for rate in source.RATES:
        group = [row for row in rows if row['rate'] == rate]
        check([r['mode'] for r in group] == list(source.MODES), 'recovery matrix')
        n = rate*115//100
        for row in group:
            mode = row['mode']
            samples = array('f', read(f'audio-focus/{rate}-{mode}.f32'))
            if sys.byteorder != 'little':
                samples.byteswap()
            check(len(samples) == 3*n, 'track length')
            master, effects, music = samples[:n], samples[n:2*n], samples[2*n:]
            if mode == 'clean':
                reference = music
                continue
            _, stop, fresh = row['frames']
            check(reference == music and fresh-stop == 128 and not any(effects[stop:fresh]), 'music or recovery')
            steps = [track[stop]-track[stop-1] for track in (master, effects, music)]
            check(abs(steps[0]-steps[1]-steps[2]) <= 2e-6, 'mix step')
            windows = [analyze(master, music, row['frames'], w) for w in row['master']]
            results.append(dict(rate=rate, mode=mode, stop=stop, steps=steps, windows=windows))
    return results


def location(bounds):
    if bounds is None:
        return '无'
    l, t, r, b = bounds
    return f'({l},{t}) {r-l}×{b-t}'


def markdown(report):
    base = '../../sprout-1855/art-next/'
    lines = ['# 双端共同弱边与音效中断单步复核', '',
             f"仅使用发布页 `{report['build']}` 的[已有记录](detail.json)，"
             '没有新采样，未评估任何试验页。两端[评审页]('+base+'review.html)导出仍各有 24 项空白。'
             '[复算数据](review.json)包含双端坐标、三条恢复路径及实际读取文件的哈希。', '',
             '## 接缝集中在哪一步', '',
             '读取 [Edge 离线三轨](../../sprout-1855/audio-focus/frames.json)。三种采样率下，'
             '状态通知、战斗先感知、触摸先恢复的音乐均与同采样率对照逐点一致。'
             '从冻结前最后一点到恢复后第一点，音效降到零。下表给出这一步的有符号变化，'
             '以及主输出这一步的平方差在居中窗口全部相邻平方差之和中的占比。'
             '三条路径在表中精度下相同，复用同一时钟。', '',
             '| Hz | 恢复起点（从 0 起） | 主输出 | 音效 | 音乐 | 0.25 ms | 0.5 ms | 1 ms |',
             '|---:|---:|---:|---:|---:|---:|---:|---:|']
    for rate in source.RATES:
        def step_row(r):
            cells = [str(rate), str(r['stop']), *(f'{v:+.6f}' for v in r['steps']),
                     *(f"{w['stepShare']:.2%}" for w in r['windows'])]
            return '| '+' | '.join(cells)+' |'
        values = {step_row(row) for row in report['audio'] if row['rate'] == rate}
        check(len(values) == 1, 'path values differ')
        lines.append(values.pop())
    lines += ['', '为分离单步贡献，只在统计式中把接缝这一步的主输出平方差换成音乐平方差，'
              '其余各步保持原值。沿用[原报告](detail.md)的前段及第二击后两个峰窗，'
              '参照取两者中较大值。遍历所有涵盖接缝的窗口位置，每格为超过参照的位置数'
              '（原值 → 替换后）/ 总位置数，括号为替换后的最大窗口与参照之比。三条路径合计。', '',
              '| Hz | 0.25 ms | 0.5 ms | 1 ms |', '|---:|---:|---:|---:|']
    for rate in source.RATES:
        cells = []
        for i in range(3):
            windows = [r['windows'][i] for r in report['audio'] if r['rate'] == rate]
            cells.append(f"{sum(w['above'] for w in windows)} → {sum(w['musicOnlyAbove'] for w in windows)}"
                         f" / {sum(w['width'] for w in windows)} ({max(w['musicOnlyMaxRatio'] for w in windows):.2%})")
        lines.append(f"| {rate} | {' | '.join(cells)} |")
    lines += ['', '48 kHz 下两个短窗的超出量集中在音效截断这一步。替换只用于解释读数，'
              '没有改写波形或验证修复。冻结期间没有扬声器输出记录，不能据此认定爆音、'
              '系统焦点行为、WebKit 混音或实际听感。', '',
              '## 24 项逐项定位', '',
              '共 80 处样本。按同一项目、场景和席位配对，图像链接按 Chromium、WebKit 排列。'
              '位置均写作左上角 (x,y) 和宽×高。端间逐点取交集，不平移配准。'
              '具体阈值与[单端标注](detail.png)一致。', '',
              '### 背景', '',
              '在完整的 48×48 CSS px 格中，查找两端同位置的 3×3 灰度极差都大于 24 的像素最多的一格。'
              '密集区含界面和前景，未分离底图。', '',
              '| 项目 | 共同密集格 | 两端均高 / 格面积 | 两端各自计数 | 原图 |',
              '|---|---|---:|---:|---|']
    for row in report['art']:
        n = row['number']
        if n == 4:
            lines += ['', '### 图标与标志', '',
                      '两端均为可测边缘，且与近旁透明区灰度中位数相差 ≤24 的位置记为共同弱点。'
                      '每个原图链接标注投影框。按框内设备像素比较，连片位置相对投影框。'
                      '投影尺寸不一致时保留两端单独读数。生命、得分后三席沿用布局推算位置。', '',
                      '| 项目 | 各端弱点数 | 共同弱点 / 共同边缘 | 最大八连片与位置 | Chromium | WebKit |',
                      '|---|---:|---:|---|---|---|']
        if n == 9:
            lines += ['', '### 角色', '',
                      '两端均处于显隐变化边缘，且显隐灰度差均 ≤24 的位置记为共同弱点。'
                      '原图宽高各除以 1.5 并取整后定位，以 CSS px 计。变化边缘可能有光晕或阴影。'
                      '日、夜尺寸不同，分别读数。第 17 项为花园首领。', '',
                      '| 项目 | 场景 | 共同弱点 / 共同边缘 | 占比 | 最大八连片与位置 | 显示图 |',
                      '|---|---|---:|---:|---|---|']
        for item in row['rows']:
            label = f"{n:02} {row['title']}"
            links = [f'[{name}]({base}{path})' for name, path in zip(('Chromium','WebKit'), item['links'])]
            if n <= 3:
                lines.append(f"| {label} | {location(item['bounds'])} | {item['shared']} / {item['area']} | "
                             f"{item['individual'][0]}、{item['individual'][1]} | {' · '.join(links)} |")
                continue
            count = f"{item['shared']} / {item['commonEdge']}" if item['shared'] is not None else '尺寸不同'
            region = f"{item['largest']} @ {location(item['bounds'])}" if item['shared'] else '—'
            if n <= 8:
                if item['seat']:
                    label += f" 席{item['seat']}"
                boxes = [f'[{location(b)}]({base}{p})' for b, p in zip(item['boxes'], item['links'])]
                lines.append(f"| {label} | {item['weak'][0]}、{item['weak'][1]} | {count} | {region} | "
                             f"{boxes[0]} | {boxes[1]} |")
            else:
                scene = '日' if item['scene'] == 'day' else '夜'
                lines.append(f"| {label} | {scene} | {count} | {item['shared']/item['commonEdge']:.1%} | "
                             f"{region} | {' · '.join(links)} |")
    for scene, label in [('day', '日间'), ('night-landscape', '夜间')]:
        rows = [(c['title'], row) for c in report['art'][8:] for row in c['rows'] if row['scene'] == scene]
        ratio = lambda pair: pair[1]['shared']/pair[1]['commonEdge']
        most = max(rows, key=ratio)
        title, region = max(rows, key=lambda pair: pair[1]['largest'])
        lines += ['', f"{label}共同弱点占比最高的是{most[0]}（{ratio(most):.1%}），"
                  f"最大连片出现在{title}（{region['largest']} 个像素）。"]
    lines += ['', '共同弱点仅说明同一坐标在两个引擎都满足上述阈值。尺寸、姿态和裁切会影响交集。'
              '结果用于定位待看区域，真人美术意见仍为空。']
    return '\n'.join(lines)+'\n'


def run(write=False):
    data = json.loads(source.hashed(OUT/'detail.json', DETAIL))
    check(data['humanReview'] is False and data['build'] == source.BUILD, 'archived scope')
    inputs = {}

    def read(name):
        path = (source.ARCHIVE/name).resolve()
        key = path.relative_to(source.ARCHIVE.resolve()).as_posix()
        inputs[key] = data['sources'][key]
        return source.hashed(path, inputs[key])

    for engine in source.ENGINES:
        status = json.loads(read(f'art-next/review-{engine}.json'))
        check(status['blankExport'] == 24 and status['engine'] == engine and
              status['build'] == data['build'], 'review status')
    report = dict(build=data['build'], humanReview=False, detailSha256=DETAIL,
                  art=artwork(data['art'], read), audio=audio(data['audio'], read), sources=inputs)
    files = {'review.md': markdown(report), 'review.json': json.dumps(
        report, ensure_ascii=False, indent=2, allow_nan=False)+'\n'}
    for name, text in files.items():
        path = OUT/name
        if write:
            path.write_bytes(text.encode())
        check(path.read_bytes() == text.encode(), f'stale {name}')
    return report


if __name__ == '__main__':
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('--write', action='store_true')
    report = run(cli.parse_args().write)
    print(len(report['art']), 'items,', sum(len(c['rows']) for c in report['art']), 'pairs,',
          len(report['audio']), 'interruptions,', len(report['sources']), 'verified files')
