"""Reconcile frozen reward poses and day-card pixels with the saved Chromium captures."""
import argparse
import json
import math
from pathlib import Path
import re

from PIL import Image, ImageChops

if __package__:
    from . import art_dom as dom
else:
    import art_dom as dom

delta = dom.delta
require, load, digest = dom.require, dom.load, dom.digest
difference = delta.mapping.difference
LABELS = ('previous', 'current')
TIMES = (90, 180)
STATES = ('on', 'off', 'restored')
SIZE = (1920, 1080)
DECK = (0, 1, 2, 3, 4, 8, 12)


def validate_frames(rows, label):
    require(len(rows) == 7 and rows[0]['scene'] == 'day' and
            rows[0]['file'] == f'{label}-day.png', 'day capture')
    poses = {}
    for index, time in enumerate(TIMES):
        group = rows[1+3*index:4+3*index]
        first = group[0]
        box, opacity = first['box'], first['opacity']
        require(len(box) == 4 and all(type(v) in (int, float) and math.isfinite(v) for v in box)
                and 0 < box[0] < box[2] < 1280 and 0 < box[1] < box[3] < 720
                and math.isclose(box[2]-box[0], box[3]-box[1], abs_tol=.001), 'coin bounds')
        require(type(opacity) in (float, int) and (.5 < opacity < 1 if time == 90 else opacity == 1),
                'dialog opacity')
        for row, state in zip(group, STATES, strict=True):
            require(row['file'] == f'{label}-{time}-{state}.png' and row['scene'] == 'reward'
                    and row['state'] == state and row['time'] == time and row['duration'] == 180
                    and row['paused'] == 'paused' and row['visible'] == ('hidden' if state == 'off' else 'visible')
                    and row['box'] == box and row['opacity'] == opacity, 'reward pose')
        poses[time] = dict(box=box, opacity=opacity, projection=dom.positions('icon-coin', box)[0])
    require(poses[90]['box'][1] > poses[180]['box'][1], 'dialog movement')
    return poses


def read_png(folder, row):
    require(digest(folder/row['file']) == row['sha256'], 'phase PNG hash')
    frame = delta.release.read_frame(folder, row['file'])
    require(frame.size == SIZE, 'phase PNG size')
    return frame


def exposure(images, box):
    on, off, restored = images
    require(on.size == off.size == restored.size and not ImageChops.difference(on, restored).getbbox(),
            'reward restoration')
    x, y, r, b = box
    bounds = ImageChops.difference(on, off).getbbox()
    # The CSS shadow and resampling halo can extend beyond the DOM projection.
    require(bounds and x-6 <= bounds[0] < bounds[2] <= r+6
            and y-6 <= bounds[1] < bounds[3] <= b+6, 'unexpected hiding region')
    inside = difference(on.crop(box), off.crop(box))
    require(inside['over24'] > 0, 'no coin signal')
    return dict(bounds=list(bounds), inside=inside, full=difference(on, off), restored=True)


def card_names(folder):
    check = folder/'check'
    test = (check/'tests/art-integration.cjs').read_text('utf8')
    hud = (check/'src/hud.js').read_text('utf8')
    units = (check/'src/units.js').read_text('utf8')
    canvas = (check/'src/canvas.js').read_text('utf8')
    require('reset(id,['+','.join(map(str, DECK))+'])' in test and '[40,222+i*72,188,66]' in hud
            and 'vertical?w/2:39' in units and 'vertical?37:h/2-2' in units
            and 'vertical?31:27' in units and 'portrait(i,cx,cy+2,radius/45,hot)' in units
            and 'x-59*z,y-59*z,118*z,118*z' in units and 'nextVertical?1216:1440' in canvas
            and 'nextVertical?1230:864' in canvas, 'day layout changed')
    seeds = (check/'src/roster.js').read_text('utf8').split('const seeds=[', 1)[1]
    names = re.findall(r"\{name:'([^']+)',role:", seeds)
    return [names[i] for i in DECK]


def card_deltas(a, b, names):
    require(a.size == b.size == SIZE and len(names) == 7, 'day dimensions')
    scale = min(SIZE[0]/1440, SIZE[1]/864)
    left = (SIZE[0]-1440*scale)/2
    rows = []
    for i, (key, name) in enumerate(zip(DECK, names, strict=True)):
        y = 222 + i*72
        # Include both partially covered edge pixels. Adjacent cards have a gap.
        box = [math.floor(left+40*scale), math.floor(y*scale),
               math.ceil(left+228*scale), math.ceil((y+66)*scale)]
        cx, cy, half = left+79*scale, (y+33)*scale, 59*(27/45)*scale
        portrait = [math.floor(cx-half), box[1], math.ceil(cx+half), box[3]]
        whole = difference(a.crop(box), b.crop(box))
        face = difference(a.crop(portrait), b.crop(portrait))
        rows.append(dict(slot=i+1, seed=key, name=name, box=box, portrait=portrait,
                         **whole, outsidePortrait=whole['changed']-face['changed']))
    total = difference(a, b)
    return dict(**total, outsideCards=total['changed']-sum(r['changed'] for r in rows), rows=rows)


def inspect(base):
    pair = load(base/'pair.json')
    old = dom.archive_for_hash(pair['previous'], base.parent.parent)
    out = base/'art-next'
    folder = out/'phase'
    record = load(folder/'frames.json')
    review = load(base/'art-followup/art-review.json')
    saved = load(out/'delta.json')
    require(record['engine'] == 'chromium' and record['dpr'] == delta.mapping.DPR
            and record['version'] == load(out/'review-chromium.json')['browser']
            and record['script'] == digest(Path(__file__).with_name('art-phase.cjs')), 'phase sampler')
    require(all(r['build'] == pair['current'] and r['previous'] == pair['previous']
                and r['humanReview'] is False for r in (review, saved))
            and saved['sourceHash'] == digest(base/'art-followup/art-review.json'), 'art version')
    frames, poses, originals, names = {}, {}, {}, {}
    for label, root in zip(LABELS, (old, base), strict=True):
        delta.release.pages(root, pair[label])
        run = record[label]
        fixture = delta.release.audit.fixture_hash((root/'apk.html').read_bytes(),
                                                  (root/'check/tests/art-integration.cjs').read_bytes())
        require(run['build'] == pair[label] and run['errors'] == [] and
                fixture == run['probe'] == digest(root/'art-chromium/art.html'), 'capture source')
        poses[label] = validate_frames(run['frames'], label)
        frames[label] = [read_png(folder, r) for r in run['frames']]
        names[label] = card_names(root)
        originals[label] = {}
        for scene in ('day', 'reward'):
            key = f'art-chromium/{scene}.png'
            originals[label][scene] = delta.release.read_frame(root, key)
    require(poses['previous'] == poses['current'] and names['previous'] == names['current'], 'version layout')
    for scene, art in (('day', 'bg-garden-day'), ('reward', 'icon-coin')):
        key = f'art-chromium/{scene}.png'
        a, b = (originals[label][scene] for label in LABELS)
        counts = delta.verify_frame(review['frames'][key], digest(base/key), digest(old/key), b, a)
        require(saved['frames'][key] == counts, 'original frame delta')
        card, = [c for c in review['details'] if c['key'] == art]
        sample, = card['samples']['chromium']
        row, = [r for r in saved['rows'] if r['key'] == art and r['engine'] == 'chromium']
        require(row['frame'] == key and sample['source'] == '../'+key, 'original scene')
        region = load(base/'art-chromium/art.json')['regions'][art]
        actual = delta.regions(b, a, sample, region['box'])
        require(all(row[k] == v for k, v in actual.items()), 'original crop delta')
        if scene == 'reward':
            reward_box = row['projection']
            require(row['projection'] == poses['current'][180]['projection'], 'settled coin projection')
    day = card_deltas(frames['previous'][0], frames['current'][0], names['current'])
    day['original'] = card_deltas(*(originals[k]['day'] for k in LABELS), names['current'])
    day['versusOriginal'] = {label: {other: difference(frames[label][0], originals[other]['day'])
                                    for other in LABELS} for label in LABELS}
    coins = []
    for i, time in enumerate(TIMES):
        pose = poses['current'][time]
        box = pose['projection']
        groups = {k: frames[k][1+3*i:4+3*i] for k in LABELS}
        images = {}
        for k, group in groups.items():
            images[k] = exposure(group, box)
            images[k]['versusOriginal'] = difference(group[0].crop(reward_box),
                                                     originals[k]['reward'].crop(reward_box))
        comparisons = {}
        for state, a, b in zip(STATES, *groups.values(), strict=True):
            comparisons[state] = dict(inside=difference(a.crop(box), b.crop(box)), full=difference(a, b))
        coins.append(dict(time=time, **pose, images=images, comparisons=comparisons))
    return dict(build=pair['current'], previous=pair['previous'], humanReview=False,
                version=record['version'], framesHash=digest(folder/'frames.json'),
                deltaHash=digest(out/'delta.json'), day=day, coins=coins)


def markdown(report):
    day, coins = report['day'], report['coins']
    lines = ['# 日间卡位与奖励金币定帧核验', '',
             f"本版 SHA-256 为 {report['build']}，上版为 {report['previous']}。", '',
             f"Chromium {report['version']}，1280×720，DPR 1.5。核对两版各 7 张截图的来源、尺寸和哈希。"
             '数字为 RGB 至少一个通道改变的设备像素数。日间场景按原顺序重放，只有弹窗动画暂停在指定时间。', '',
             '## 日间卡片', '',
             '[上版重放](phase/previous-day.png) · [本版重放](phase/current-day.png) · '
             '[本版原图](../art-chromium/day.png)', '',
             '按 1440×864 横屏布局投影，卡片边界向外取整，保留边缘处覆盖不足一个像素的行。'
             '头像区域取卡框与头像缓存绘制矩形的交集，位置重合不能说明具体绘制原因。', '',
             '| 卡位 | 名称 | 两版原图差异 | 两版重放差异 | 重放差值 >24 | >60 | 重放头像区外 |',
             '|---|---|---|---|---|---|---|']
    for r, ref in zip(day['rows'], day['original']['rows'], strict=True):
        lines.append(f"| {r['slot']} | {r['name']} | {ref['changed']} | {r['changed']} | "
                     f"{r['over24']} | {r['over60']} | {r['outsidePortrait']} |")
    lines += ['', f"重放两版整图差异 {day['changed']}，卡框外 {day['outsideCards']}。"
              f"原两版整图差异 {day['original']['changed']}，卡框外 {day['original']['outsideCards']}。"]
    for k, title in zip(LABELS, ('上版', '本版')):
        row = day['versusOriginal'][k]
        lines.append(f"\n{title}重放与上版、本版原图分别相差 {row['previous']['changed']}、"
                     f"{row['current']['changed']} 个像素。")
    lines += ['', '## 奖励金币', '',
              '各组显示、隐藏、恢复时的 DOM 位置及弹窗透明度一致。恢复后与首次显示整图逐像素相同。'
              '显隐统计只取金币框内，框外投影阴影另见数据。', '',
              '| 暂停时刻 | 弹窗透明度 | 显隐变化（上版 / 本版） | 两版显示框差异 | 两版显示整图差异 |',
              '|---|---|---|---|---|']
    for row in coins:
        t = row['time']
        counts = ' / '.join(str(row['images'][k]['inside']['changed']) for k in LABELS)
        comp = row['comparisons']['on']
        lines.append(f"| [{t} ms](phase/current-{t}-on.png) | {row['opacity']} | {counts} | "
                     f"{comp['inside']['changed']} | {comp['full']['changed']} |")
    last = coins[-1]['images']
    lines += ['', f"在 180 ms 的最终位置，上版、本版显示帧与各自原截图的金币框分别相差 "
              f"{last['previous']['versusOriginal']['changed']}、{last['current']['versusOriginal']['changed']} 个像素。"
              '原截图没有记录动画时间，不能据此确定差异成因。以上结果不代替真人美术意见。', '',
              '[14 张图清单](phase/frames.json) · [逐像素统计](phase.json) · [初次差异](delta.md) · [真人评审](review.html)', '']
    return '\n'.join(lines)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('archive', nargs='?', default='')
    parser.add_argument('--write', action='store_true')
    args = parser.parse_args()
    base = dom.current_archive(override=args.archive)
    report = inspect(base)
    if args.write:
        target = base/'art-next'
        (target/'phase.json').write_text(json.dumps(report, ensure_ascii=False, indent=2)+'\n', 'utf8')
        (target/'phase.md').write_text(markdown(report), 'utf8')
    print(report['build'], 'day', report['day']['changed'], 'coin',
          [p['comparisons']['on']['inside']['changed'] for p in report['coins']])
