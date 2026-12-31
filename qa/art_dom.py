"""Probe the four player HUD icons and reward medal in saved screenshots, offline."""
import json
from pathlib import Path
import sys

from PIL import Image, ImageChops, ImageStat

if __package__:
    from . import art_delta as delta
    from .current_archive import current_archive, archive_for_hash
else:
    import art_delta as delta
    from current_archive import current_archive, archive_for_hash

require, digest, load = delta.require, delta.digest, delta.load
DOM = {'icon-heart': 'team-icons', 'icon-star': 'team-icons', 'icon-coin': 'reward'}


def positions(key, box):
    # Only seat 1 has a saved DOM rect. Predict the other three from the 1280x720
    # four-column grid in people-battle.css. Keep each sample's size identical.
    dpr = delta.mapping.DPR
    edge, gap = 720 * .0125, 720 * .0105
    stride = (1280 - 2*edge + gap)/4
    x, y, r, b = [round(p*dpr) for p in box]
    require(0 < x < r < 1920 and 0 < y < b < 1080, 'icon bounds')
    if key == 'icon-coin':
        return [[x, y, r, b]]
    require(key in DOM and edge <= box[0] < box[2] <= edge + stride-gap and box[1] >= 720*.43,
            'first player column')
    lefts = [round((box[0] + i*stride)*dpr) for i in range(4)]
    return [[left, y, left+r-x, b] for left in lefts]


def score(crop, art):
    require(art.mode == 'RGBA' and crop.mode == 'RGB', 'image mode')
    ref = art.resize(crop.size, Image.Resampling.LANCZOS)
    mask = ref.getchannel('A').point(lambda v: 255 if v >= 240 else 0)
    n = mask.histogram()[255]
    require(n > 0, 'empty opaque core')
    median = tuple(ImageStat.Stat(crop, mask).median)

    def error(image):
        diff = ImageChops.difference(crop, image)
        return sum(ImageStat.Stat(diff, mask).mean)/3

    mae = error(ref.convert('RGB'))
    solid = error(Image.new('RGB', crop.size, median))
    return dict(pixels=n, mae=round(mae, 4), solid=round(solid, 4), closer=mae < solid)


def compare(frame, old, box, art, search):
    x, y, r, b = box
    margin = 1 if search else 0
    require(frame.size == old.size and margin <= x < r <= frame.width-margin and
            margin <= y < b <= frame.height-margin, 'sample bounds')
    crop, prior = frame.crop(box), old.crop(box)
    offsets = []
    if search:
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                tile = frame.crop((x+dx, y+dy, r+dx, b+dy))
                offsets.append(dict(dx=dx, dy=dy, **score(tile, art)))
    return dict(box=box, current=score(crop, art), previous=score(prior, art), offsets=offsets,
                **delta.mapping.difference(crop, prior))


def inspect(base):
    pair = load(base/'pair.json')
    old = archive_for_hash(pair['previous'], base.parent.parent)
    for folder, version in ((base, 'current'), (old, 'previous')):
        delta.release.pages(folder, pair[version])
        require((folder/'arena.done').read_text('utf-8-sig').strip().lower() == pair[version], 'arena marker')
    source = base/'art-followup/art-review.json'
    index = load(source)
    delta.mapping.check_screenshots(index, load(base.parent/'zinnia/art-review.json'), pair)
    data = load(base/'art-next/delta.json')
    require(data['sourceHash'] == digest(source) and data['humanReview'] is False and
            data['build'] == pair['current'] and data['previous'] == pair['previous'], 'delta provenance')
    rows = []
    for engine in delta.mapping.ENGINES:
        folder = 'art-' + engine
        manifest, before = [load(root/folder/'art.json') for root in (base, old)]
        for item, version in ((manifest, 'current'), (before, 'previous')):
            require(item['sha256'] == pair[version] and item['engine'] == engine and item['errors'] == [] and
                    sorted(item['dom']) == sorted(DOM), 'icon provenance')
        for scene in sorted(set(DOM.values())):
            path = f'{folder}/{scene}.png'
            frame, prior = [delta.release.read_frame(root, path) for root in (base, old)]
            require(frame.size == (1920, 1080), 'expected 1280 × 720 at DPR 1.5')
            delta.verify_frame(index['frames'][path], digest(base/path), digest(old/path), frame, prior)
            for key, target in DOM.items():
                if scene != target:
                    continue
                region = manifest['regions'][key]
                require(region == before['regions'][key] and region['scene'] == target, 'icon placement')
                card, = [c for c in index['details'] if c['key'] == key]
                ref, = [row for row in data['rows'] if row['engine'] == engine and row['key'] == key]
                boxes = positions(key, region['box'])
                require(ref['projection'] == boxes[0] and ref['frame'] == path, 'first region')
                webp = f'src/art/{key}.webp'
                require(card['original'] == digest(base/'check'/webp) == digest(old/'check'/webp) ==
                        digest(base.parent.parent/webp), 'icon file')
                with Image.open(base/'check'/webp) as art:
                    for n, box in enumerate(boxes, 1):
                        result = compare(frame, prior, box, art, key == 'icon-coin')
                        if n == 1:
                            delta.verify_delta(ref['inside'], frame.crop(box), prior.crop(box))
                        rows.append(dict(engine=engine, key=key, title=card['title'], frame=path,
                                         seat=n if len(boxes) == 4 else None, **result))
    require(len(rows) == 18, 'icon coverage')
    return dict(build=pair['current'], previous=pair['previous'], sourceHash=digest(source),
                deltaHash=digest(base/'art-next/delta.json'), humanReview=False, rows=rows)


def markdown(report):
    lines = ['# 四席生命、得分和奖励金币的像素复查', '',
             f"本版 `{report['build']}`，上版 `{report['previous']}`。", '',
             '取 1280×720、DPR 1.5 的截图。首席和金币用截图后记录的 DOM 位置，其余三席按四等列布局推算，'
             '相邻席间距为 (1280 − 2 × 9 + 7.56) / 4 CSS 像素。坐标和色差均按原始设备像素计算。', '',
             '将 WebP 用 Lanczos 缩到投影框大小，只取缩后透明度通道值 ≥ 240 的点。'
             '表中误差为 RGB 各通道绝对差的平均值，依次对照 WebP 和由截图样点各通道中位数组成的纯色块。'
             '后一项较小表示该位置的细节需复核。此对照无法证明完全无遮挡或真人能辨认。', '',
             '| 引擎 | 项目 | 席 | 左上角 | 两版变化像素 | 上版误差 | 本版误差 | 本版更接近 |',
             '|---|---|---|---|---|---|---|---|']
    offsets = []
    for row in report['rows']:
        def ratios(sample):
            return f"{sample['mae']:.2f} / {sample['solid']:.2f}"
        result = '素材' if row['current']['closer'] else '纯色或持平，复核'
        lines.append(f"| {row['engine']} | [{row['title']}](../{row['frame']}) | {row['seat'] or '—'} | "
                     f"{row['box'][:2]} | {row['changed']} | {ratios(row['previous'])} | "
                     f"{ratios(row['current'])} | {result} |")
        if row['offsets']:
            best = min(row['offsets'], key=lambda s: s['mae'])
            offsets.append(f"- {row['engine']} 金币偏移 ({best['dx']}, {best['dy']}) 时为 {ratios(best)}。")
    lines += ['', '## 金币对采样位置的敏感性', '',
              '另列本版横纵各偏移 −1、0、1 设备像素的九个位置中素材误差最小的一处。向右、向下为正。'
              '这些偏移不覆盖表中原始值，也不能推断截屏时动画进度或确认偏移成因。', '', *offsets, '',
              '[逐项数据](dom.json) · [截图差异](delta.md) · [真人评审页](review.html)', '']
    return '\n'.join(lines)


if __name__ == '__main__':
    base = current_archive(override=sys.argv[1] if len(sys.argv) > 1 else '')
    report = inspect(base)
    out = base/'art-next'
    (out/'dom.json').write_text(json.dumps(report, ensure_ascii=False, indent=2)+'\n', 'utf8')
    (out/'dom.md').write_text(markdown(report), 'utf8')
    print(report['build'], len(report['rows']), 'samples', 'review',
          [(r['engine'], r['key'], r['seat']) for r in report['rows'] if not r['current']['closer']])
