"""Audit saved release-to-release screenshot deltas and isolate the projected image from crop margins."""
import json
from pathlib import Path
import sys

from PIL import ImageChops

if __package__:
    from . import art_release as release
else:
    import art_release as release

mapping = release.mapping
require, load, digest = release.require, release.load, release.digest


def verify_delta(record, current, prior):
    counts = mapping.difference(current, prior)
    require(all(type(record[k]) is int and record[k] == n for k, n in counts.items()), 'RGB delta')
    return counts


def verify_frame(record, current_hash, prior_hash, current, prior):
    require(record['hash'] == current_hash and record['previousHash'] == prior_hash, 'frame hash')
    return verify_delta(record, current, prior)


def regions(current, prior, sample, box):
    x, y, r, b = sample['area']
    projection = [round(p * mapping.DPR) for p in box]
    left, top, right, bottom = projection
    require(current.size == prior.size and all(type(v) is int for v in sample['area']) and
            0 <= x <= left < right <= r <= current.width and
            0 <= y <= top < bottom <= b <= current.height, 'invalid crop or projection')
    a, z = (frame.crop(sample['area']) for frame in (current, prior))
    crop = verify_delta(sample['previous'], a, z)
    bounds = ImageChops.difference(a, z).getbbox()
    if bounds:
        bounds = [n + offset for n, offset in zip(bounds, (x, y, x, y), strict=True)]
    inside = mapping.difference(*(frame.crop(projection) for frame in (current, prior)))
    return dict(bounds=bounds, projection=projection, inside=inside, crop=crop)


def inspect(base, previous):
    pair = load(base/'pair.json')
    release.pages(base, pair['current'])
    release.pages(previous, pair['previous'])
    source = base/'art-followup/art-review.json'
    index = load(source)
    mapping.check_screenshots(index, load(base.parent/'zinnia/art-review.json'), pair)
    report = load(base/'art-next/underlay-audit.json')
    require(report['build'] == pair['current'] and report['sourceHash'] == digest(source) and
            report['humanReview'] is False, 'review provenance')
    rows = []
    frames = {}
    for engine in mapping.ENGINES:
        folder = 'art-' + engine
        data, before = (load(root/folder/'art.json') for root in (base, previous))
        for item, label in ((data, 'current'), (before, 'previous')):
            require(item['sha256'] == pair[label] and item['engine'] == engine and
                    item['errors'] == [] and item['regions'] == data['regions'], 'frame provenance')
        for scene in release.SCENES:
            name = f'{folder}/{scene}.png'
            current, prior = (release.read_frame(root, name) for root in (base, previous))
            frames[name] = verify_frame(index['frames'][name], digest(base/name), digest(previous/name),
                                        current, prior)
            for card in index['details']:
                for sample in card['samples'][engine]:
                    if sample['scene'] != scene:
                        continue
                    key = card['key']
                    if scene in data['exposure'] and key.startswith(('plant-', 'zombie-')):
                        def actor_box(frame):
                            row, = [r for r in frame['exposure'][scene] if r['key'] == key]
                            return row['box']
                        box = actor_box(data)
                        require(actor_box(before) == box, 'actor moved')
                    else:
                        region = data['regions'][key]
                        require(region['scene'] == scene, 'scene mapping')
                        box = region['box']
                    tile = base/'art-followup'/sample['path']
                    require(digest(tile) == sample['hash'] and
                            mapping.difference(current.crop(sample['area']),
                                               release.read_frame(base/'art-followup', sample['path']))['changed'] == 0,
                            'crop mismatch')
                    rows.append(dict(engine=engine, key=key, title=card['title'], frame=name,
                                     path=sample['path'], **regions(current, prior, sample, box)))
    require(len(frames) == len(index['frames']) == 16 and
            len(rows) == len({r['path'] for r in rows}) == 80, 'delta coverage')
    return dict(build=pair['current'], previous=pair['previous'], humanReview=False,
                sourceHash=digest(source), rows=rows, frames=frames)


def markdown(report):
    changed = [r for r in report['rows'] if r['bounds']]
    lines = [
        '# 两版截图差异定位', '',
        f"本版 `{report['build']}`，上版 `{report['previous']}`。", '',
        f"复算 16 张整图和 80 处裁切，{len(changed)} 处裁切有像素差异。"
        '每个裁切另按素材投影框计数，排除周围留白。全景的投影框含界面和角色。'
        '同一画面可有多个裁切，区域可能重叠。', '',
        '坐标为原图设备像素，依次为左、上、右、下，不含右边和下边。'
        '数值按 RGB 最大通道差依次列出大于 0、24、60 的像素数。', '',
        '| 引擎 | 项目 | 裁切中变化的包围框 | 裁切内 | 投影框 | 投影框内 |',
        '|---|---|---|---|---|---|',
    ]
    for row in changed:
        def counts(d):
            return ' / '.join(str(d[k]) for k in ('changed', 'over24', 'over60'))
        lines.append(f"| {row['engine']} | [{row['title']}](../art-followup/{row['path']}) | "
                     f"{row['bounds']} | {counts(row['crop'])} | {row['projection']} | {counts(row['inside'])} |")
    lines += ['', '画面采集没有统一动画时间。奖励弹窗的投影框取自截图后读取的布局，'
              '无法据此确定截屏瞬间的精确位置，也无法据此确认差异成因。真人意见仍待填写。', '',
              '[全部差异](delta.json) · [整图对照](../art-followup/current.md) · [逐项评审](review.html)', '']
    return '\n'.join(lines)


if __name__ == '__main__':
    if len(sys.argv) != 3:
        raise SystemExit('python qa/art_delta.py RELEASE PREVIOUS')
    base = release.current_archive(override=sys.argv[1])
    report = inspect(base, Path(sys.argv[2]).resolve())
    out = base/'art-next'
    (out/'delta.json').write_text(json.dumps(report, ensure_ascii=False, indent=2)+'\n', 'utf8')
    (out/'delta.md').write_text(markdown(report), 'utf8')
    print(report['build'], len(report['frames']), 'frames', len(report['rows']), 'regions')
