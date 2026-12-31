"""Extract and compare release screenshots without copying a prior version's review page."""
import json
import sys
from pathlib import Path

from PIL import Image

if __package__:
    from . import art_review_mapping as mapping
    from . import art_underlay_audit as audit
    from .current_archive import current_archive
else:
    import art_review_mapping as mapping
    import art_underlay_audit as audit
    from current_archive import current_archive

load, digest, require = mapping.load, mapping.digest, mapping.require
SCENES = ('menu', 'day', 'night-landscape', 'day-portrait', 'day-square', 'team-icons', 'team-compact', 'reward')


def pages(folder, expected):
    require(load(folder/'pair.json')['current'] == expected ==
            digest(folder/'apk.html') == digest(folder/'ipa.html') ==
            digest(folder/'check/萌芽保卫战.html'), 'release pages')
    for group in ('input', 'mobile'):
        require((folder/f'{group}.done').read_text('utf-8-sig').strip().lower() == expected, group)


def read_frame(base, name):
    with Image.open(base / name) as im:
        require(im.format == 'PNG' and im.convert('RGBA').getextrema()[3] == (255, 255), name)
        return im.convert('RGB')


def scene_data(release, previous, archive, engine):
    frames, stats = {}, {}
    folder = f'art-{engine}'
    data = load(release/folder/'art.json')
    old = load(previous/folder/'art.json')
    reference = load(archive/folder/'art.json')
    for root, item in ((release, data), (previous, old), (archive, reference)):
        require(item['engine'] == engine and item['sha256'] == digest(root/'apk.html') and
                item['errors'] == [], f'{engine} version')
        for field in ('regions', 'assets', 'used', 'dom'):
            require(item[field] == data[field], f'{engine} recheck placement {field}')
    for root in (release, previous):
        source = (root/'apk.html').read_bytes()
        test = (root/'check/tests/art-integration.cjs').read_bytes()
        require(audit.fixture_hash(source, test) == digest(root/folder/'art.html'), 'fixture hash')
    for scene in SCENES:
        name = f'{folder}/{scene}.png'
        current, prior = (read_frame(root, name) for root in (release, previous))
        stats[name] = dict(hash=digest(release/name), previousHash=digest(previous/name),
                           **mapping.difference(current, prior))
        if scene not in ('day-portrait', 'day-square', 'team-compact'):
            frames[scene] = (current, prior)
    return data, frames, stats


def crop(out, engine, key, shot, data, frames, stats, contrasts):
    scene = shot['scene']
    name = f'art-{engine}/{scene}.png'
    path = f'details/{key}-{engine}-{scene}.png'
    require(shot['source'] == name and shot['path'] == path, 'crop mapping')
    current, prior = frames[scene]
    box = shot['area']
    x, y, r, b = box
    require(0 <= x < r <= current.width and 0 <= y < b <= current.height, 'crop bounds')
    tile = current.crop(box)
    tile.save(out/path)
    sample = dict(scene=scene, label=shot['label'], source='../'+name, sourceHash=stats[name]['hash'],
                  path=path, hash=digest(out/path), area=box, previous=mapping.difference(tile, prior.crop(box)))
    if key in contrasts:
        ref, = [row for row in data['exposure'][scene] if row['key'] == key]
        old = dict(contrasts[key][engine][scene])
        for pose in ('on','off'):
            old[pose] = '../../zinnia/' + old[pose]
        sample.update(compare=old, visible=ref['visible'], areaPixels=ref['area'], noise=ref['noise'])
    else:
        sample.update(css=[round(n / mapping.DPR) for n in tile.size])
        region = data['regions'][key]
        require(scene == region['scene'], 'wrong static scene')
        sample['reading'] = mapping.reading(mapping.projection(tile, box, region['box']), region['box'])
    return sample


def build_index(release, previous):
    root, archive = release.parent.parent, release.parent/'zinnia'
    pair = load(release/'pair.json')
    pages(release, pair['current'])
    pages(previous, pair['previous'])
    require(digest(root/'萌芽保卫战.html') == pair['current'], 'active build')
    template, assessment, contrasts, decisions = [load(archive/name) for name in
        ('art-review.json', 'art-assessment.json', 'contrast.json', 'decisions.json')]
    require(template['build'] == assessment['build'] == contrasts['build'] == decisions['build'] ==
            digest(archive/'check/萌芽保卫战.html') and
            assessment['humanReview'] is decisions['humanReview'] is False, 'archived evidence')
    notes = {item['key']:item for item in assessment['records']}
    out = release/'art-followup'
    require(not (out/'art-review.html').exists(), 'keep legacy evidence separate')
    (out/'details').mkdir(exist_ok=True, parents=True)
    cards, stats = [], {}
    for item in template['details']:
        key = item['key']
        require(key in notes and key == Path(key).name and
                digest(root/f'src/art/{key}.webp') == item['original'] ==
                digest(release/f'check/src/art/{key}.webp') ==
                digest(previous/f'check/src/art/{key}.webp'), 'changed image')
        cards.append(dict(key=key, original=item['original'], samples={}, readings={},
                          **{field:notes[key][field] for field in ('title','note','priority')}))
    mapping.card_groups(cards, decisions['rows'])
    for engine in mapping.ENGINES:
        data, frames, summary = scene_data(release, previous, archive, engine)
        stats.update(summary)
        for card, item in zip(cards, template['details'], strict=True):
            key = card['key']
            samples = [crop(out, engine, key, shot, data, frames, summary, contrasts['rows'])
                       for shot in item['samples'][engine]]
            card['samples'][engine] = samples
            if key in contrasts['rows']:
                old = notes[key]['measurements'][engine]
                label = ' / '.join(f"{s['strong']/s['visible']:.1%}" for s in old)
                if key == 'zombie-dancer':
                    label += f"（夜间上部 {old[1]['topStrong']}/{old[1]['topVisible']}）"
                card['readings'][engine] = label
            else:
                card['readings'][engine] = samples[0]['reading']
        del frames
    index = dict(format='screenshots', build=pair['current'], previous=pair['previous'],
                 decisionBuild=template['build'], humanReview=False, details=cards, frames=stats)
    (out/'art-review.json').write_text(json.dumps(index, ensure_ascii=False, indent=2)+'\n','utf8')
    return index


def compare(index):
    cards, frames = index['details'], index['frames']
    equal = sum(not x['changed'] for x in frames.values())
    shots = [s for c in cards for samples in c['samples'].values() for s in samples]
    require(len(frames) == 16 and len(shots) == 80, 'frame count')
    matched = sum(not s['previous']['changed'] for s in shots)
    lines = ['# 与上版的逐项截图对照', '', f"当前网页 `{index['build']}`，上一版 `{index['previous']}`。", '',
             f'{equal}/16 张整图、{matched}/80 个裁切的 RGB 逐像素相同。裁切区域可能互相重叠。'
             '各图的动画采样时间没有固定，差异不等于版本回退。', '',
             '| 当前截图 | 有变化的像素 | 通道差超过 24 的像素 | 最大通道差 |', '|---|---|---|---|']
    for name,s in frames.items():
        lines.append(f"| [{name}](../{name}) | {s['changed']} | {s['over24']} | {s['maximum']} |")
    lines += ['', '## 每个裁切内有变化的像素数', '', '每个角色按日、夜排列。其余项目为单一场景。', '',
              '| 项目 | Chromium | WebKit |', '|---|---|---|']
    for c in cards:
        cells = [' / '.join(f"[{s['previous']['changed']}]({s['path']})" for s in c['samples'][e])
                 for e in mapping.ENGINES]
        lines.append(f"| {c['title']} | {cells[0]} | {cells[1]} |")
    return '\n'.join(lines+['', '[裁切坐标与通道差数据](art-review.json)', ''])


if __name__ == '__main__':
    if len(sys.argv) != 3:
        raise SystemExit('python qa/art_release.py RELEASE PREVIOUS')
    base = current_archive(override=sys.argv[1])
    report = build_index(base, Path(sys.argv[2]).resolve())
    summary = compare(report)
    (base/'art-followup/current.md').write_text(summary, 'utf8')
    print(report['build'], summary.splitlines()[4])
