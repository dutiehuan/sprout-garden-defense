"""Recompute same-build art exposure from saved PNG pairs without replaying browsers."""
import argparse
from decimal import Decimal
from hashlib import sha256
import json
import math
from pathlib import Path
import re

from PIL import Image

if __package__:
    from . import art_review_mapping as mapping
else:
    import art_review_mapping as mapping

ENGINES, SCENES, DPR = mapping.ENGINES, mapping.SCENES, mapping.DPR
load, digest, require = mapping.load, mapping.digest, mapping.require


def count(value, expected, name):
    require(type(value) is int and value == expected, name)


def fixture_hash(source, test):
    marker = b'reset(profile.last,profile.deck);'
    begin, end = b'function fixture()', b'async function main()'
    require(source.count(marker) == test.count(begin) == test.count(end) == 1 and
            test.index(begin) < test.index(end), 'ambiguous fixture')
    fixture = test[test.index(begin):test.index(end)].strip()
    return sha256(source.replace(marker, b'(' + fixture + b')();' + marker)).hexdigest()


def inventory(manifest, cards, build, archive):
    require(manifest['build'] == build and manifest['archiveBuild'] == archive and
            manifest['dpr'] == DPR and set(manifest['engines']) == set(ENGINES), 'underlay version')
    rows = manifest['rows']
    index = {(r['engine'], r['key'], r['scene']):r for r in rows}
    actors = {k for k in cards if k.startswith(('plant-', 'zombie-'))}
    expected = {(e, k, s) for e in ENGINES for k in actors for s in SCENES}
    require(len(cards) == 24 and len(rows) == len(index) == 64 and set(index) == expected,
            'expected 16 actors × 2 engines × 2 scenes')
    return index


def read_tile(folder, compare, engine, key, scene, pose):
    name = f'{engine}/{key}-{scene}-{pose}.png'
    require(compare[pose] == name and digest(folder/name) == compare[pose+'Hash'], f'PNG binding {name}')
    with Image.open(folder/name) as image:
        require(image.format == 'PNG' and image.convert('RGBA').getextrema()[3] == (255, 255),
                f'non-opaque tile {name}')
        return image.convert('RGB')


def verify_restoration(folder, row, on):
    comp = row['compare']
    require('restored' in comp and 'restoredHash' in comp, 'missing restoration')
    image = read_tile(folder, comp, row['engine'], row['key'], row['scene'], 'restored')
    count(mapping.difference(on, image)['changed'], 0, 'restoration pixels')
    return comp['restored']


def contrast(on, off):
    device = mapping.difference(on, off)
    size = tuple(round(n/DPR) for n in on.size)
    visible, hidden = (im.resize(size, Image.Resampling.LANCZOS) for im in (on, off))
    all_pixels = mapping.difference(visible, hidden)
    top = (0, 0, size[0], size[1]//3)
    upper = mapping.difference(visible.crop(top), hidden.crop(top))
    require(device['over24'] > on.width*on.height*.08 and all_pixels['over60'] > 0, 'insufficient exposure')
    return device['over24'], dict(w=size[0], h=size[1], n=all_pixels['over24'], strong=all_pixels['over60'],
                                  topN=upper['over24'], topStrong=upper['over60'])


def percentage(metrics):
    return f"{metrics['strong']/metrics['n']:.1%}"


def check_pair(row, ref, old, frame, on, off):
    key, scene, comp = row['key'], row['scene'], row['compare']
    require(key == ref['key'] == old['key'] and scene == old['name'] == comp['scene'], 'actor mapping')
    require(row['box'] == ref['box'] == old['box'], 'projection')
    # artExposure uses Math.round on positive device coordinates, including ties.
    bounds = [math.floor(x*DPR + .5) for x in ref['box']]
    x, y, right, bottom = bounds
    require(all(type(v) is int for v in row['bounds']) and bounds == row['bounds'] and
            0 <= x < right <= frame.width and 0 <= y < bottom <= frame.height, 'device bounds')
    for record in (row, ref, old):
        count(record['noise'], 0, 'noise')
        count(record['area'], (right-x)*(bottom-y), 'area')
    count(row['restoredDiff'], 0, 'reported restoration')
    count(row['referenceVisible'], ref['visible'], 'reference exposure')
    count(row['archiveVisible'], old['visible'], 'archive exposure')
    require(mapping.difference(on, frame.crop(bounds))['changed'] == 0, 'current frame mismatch')
    count(comp['changed'], 0, 'reported frame mismatch')
    count(comp['over24'], 0, 'reported frame difference')
    require(type(comp['similarity']) in (int, float) and comp['similarity'] == 1, 'frame similarity')
    visible, metrics = contrast(on, off)
    count(row['visible'], visible, 'visible')
    count(ref['visible'], visible, 'current reference mismatch')
    for name, n in metrics.items():
        count(comp[name], n, f'CSS {name}')
    return dict(engine=row['engine'], key=key, scene=scene, visible=visible, area=row['area'],
                archiveVisible=old['visible'], on=comp['on'], off=comp['off'], **metrics)


def check_crops(release, details, engine):
    frames = {}
    for card in details:
        for sample in card['samples'][engine]:
            scene = sample['scene']
            require(scene in (*SCENES, 'menu', 'reward', 'team-icons'), 'unknown frame')
            name = f'../art-{engine}/{scene}.png'
            file = release/'art-followup'/name
            if scene not in frames:
                with Image.open(file) as shot:
                    frames[scene] = (digest(file), shot.convert('RGB'))
            hash_value, frame = frames[scene]
            require(sample['source'] == name and sample['sourceHash'] == hash_value, f'source {name}')
            x, y, r, b = sample['area']
            require(0 <= x < r <= frame.width and 0 <= y < b <= frame.height, 'crop outside frame')
            with Image.open(release/'art-followup'/sample['path']) as tile:
                require(mapping.difference(frame.crop((x, y, r, b)), tile.convert('RGB'))['changed'] == 0,
                        f"crop content {sample['path']}")
    return {scene:frame for scene, (_, frame) in frames.items()}


def check_engine(release, manifest, engine, index, details, page_hash):
    folder = release/'art-next/underlay'
    archive = release.parent/'zinnia'
    info = manifest['engines'][engine]
    require(info['errors'] == [] and info['pageHash'] == page_hash == digest(release/f'art-{engine}/art.html'),
            f'{engine} instrumented page')
    old = load(archive/f'underlay/{engine}/stats.json')
    require(old['errors'] == [] and old['engine'] == engine and old['build'] == manifest['archiveBuild'],
            'archive manifest')
    previous = {(r['key'],r['name']):r for r in old['rows']}
    exposures = load(release/f'art-{engine}/art.json')['exposure']
    refs = {(r['key'],s):r for s in SCENES for r in exposures[s]}
    expected = {(k,s) for e,k,s in index if e == engine}
    require(len(previous) == len(old['rows']) == sum(len(exposures[s]) for s in SCENES) == 32 and
            set(previous) == set(refs) == expected, 'exposure index')
    frames = check_crops(release, details, engine)
    results = []
    for card in details:
        key = card['key']
        if (key, SCENES[0]) not in refs:
            continue
        readings = []
        for sample in card['samples'][engine]:
            scene = sample['scene']
            row = index[engine, key, scene]
            on, off = (read_tile(folder, row['compare'], engine, key, scene, pose) for pose in ('on', 'off'))
            item = check_pair(row, refs[key, scene], previous[key, scene], frames[scene], on, off)
            if 'probeHash' in manifest:
                item['restored'] = verify_restoration(folder, row, on)
            archived = sample['compare']
            images = []
            for pose in ('on', 'off'):
                with Image.open(release/'art-followup'/archived[pose]) as image:
                    images.append(image.convert('RGB'))
            old_visible, old_css = contrast(*images)
            count(item['archiveVisible'], old_visible, 'archive visible')
            for field in ('w', 'h', 'n', 'strong'):
                count(archived[field], old_css[field], f'archive {field}')
            readings.append(percentage(old_css))
            item.update(archive=old_css, reading=percentage(item), oldReading=percentage(old_css))
            results.append(item)
        label = ' / '.join(readings)
        if key == 'zombie-dancer':
            label += f"（夜间上部 {old_css['topStrong']}/{old_css['topN']}）"
        require(label == card['readings'][engine], f'archive card reading {key}')
    changed = [x for x in results if x['reading'] != x['oldReading']]
    different = sum(x['visible'] != x['archiveVisible'] for x in results)
    for name, n in (('referenceDifferences', 0), ('archiveDifferences', different), ('exactFrames', len(results))):
        count(info[name], n, f'{engine} {name}')
    return results, dict(exactFrames=len(results), archiveDifferences=different,
                         changedReadings=len(changed), changedCards=len({x['key'] for x in changed}),
                         maxDisplayedDelta=float(max(abs(Decimal(x['reading'][:-1])-Decimal(x['oldReading'][:-1]))
                                                     for x in results)))


def inspect(release: Path):
    folder = release/'art-next'
    mapped = mapping.inspect(release)
    require(json.loads(json.dumps(mapped)) == load(folder/'mapping.json'), 'stale review mapping')
    manifest = load(folder/'underlay/manifest.json')
    details = load(release/'art-followup/art-review.json')['details']
    index = inventory(manifest, {x['key'] for x in details}, mapped['build'], mapped['decisionBuild'])
    root = release.parent.parent
    test = root/'tests/art-integration.cjs'
    require(digest(test) == digest(release/'check/tests/art-integration.cjs') == manifest['testHash'] and
            digest(root/'萌芽保卫战.html') == mapped['build'], 'stale test or game')
    page_hash = fixture_hash((release/'apk.html').read_bytes(), test.read_bytes())
    if 'sourceHash' in mapped:
        require(manifest.get('probeHash') == digest(Path(__file__).with_name('art-underlay.cjs')),
                'stale underlay probe')
        hashes = dict(sourceHash=mapped['sourceHash'])
    else:
        hashes = dict(reviewHash=mapped['reviewHash'])
    results, stats = [], {}
    for engine in ENGINES:
        rows, stats[engine] = check_engine(release, manifest, engine, index, details, page_hash)
        results.extend(rows)
    return dict(build=mapped['build'], archiveBuild=mapped['decisionBuild'], **hashes,
                restorations=sum('restored' in item for item in results),
                manifestHash=digest(folder/'underlay/manifest.json'), humanReview=False, stats=stats, rows=results,
                cards=[dict(number=c['number'], key=c['key'], title=c['title'], recommendation=c['decision'],
                            note=d['note'], samples=c['samples'] if len(d['samples']['chromium']) == 1 else {})
                       for c,d in zip(mapped['cards'],details)])


def markdown(report):
    names = dict(chromium='Chromium', webkit='WebKit')
    rows = {(x['engine'], x['key'], x['scene']):x for x in report['rows']}
    cards = report['cards']
    restored = report.get('restorations') == 64
    verification = ('64 张恢复图的文件哈希、尺寸和不透明度均已校验，复算恢复图与首次显示图的每一个像素，全部一致。'
                    if restored else '采集记录中的恢复差异为零，第三次恢复图未保留，无法独立重算恢复过程。')
    lines = [
        '# 本版美术显隐和实战截图逐项核对', '',
        f"网页 `{report['build']}`，对照存档来自 `{report['archiveBuild']}`。", '',
        '两个引擎合计 80 个评审裁切与对应原截图相同。64 对角色图按引擎、角色和场景匹配，'
        '显示图与本版截图投影框逐像素相同。隐藏图与同次显示图配对后，显隐计数均复现本版采集值。'
        + verification, '',
        '真人意见仍为 24 项待判定。下面的技术建议沿用旧档，像素读数取自本版。'
        '读数不能证明动态辨识度、主观美感或真机显示效果。', '',
        '## 存档读数和本版的差异', '',
        '| 引擎 | 同版显示图吻合 | 与旧档显隐像素数不同 | 强差占比显示值不同 | 涉及角色 | 最大显示差（百分点） |',
        '|---|---|---|---|---|---|',
    ]
    for engine in ENGINES:
        s = report['stats'][engine]
        lines.append(f"| {names[engine]} | {s['exactFrames']}/32 | {s['archiveDifferences']}/32 | "
                     f"{s['changedReadings']}/32 | {s['changedCards']}/16 | {s['maxDisplayedDelta']:.1f} |")
    lines.extend([
        '', '显隐像素数按设备尺寸计算，统计 RGB 任一通道差超过 24 的像素。'
        '强差占比先把显隐图分别从 DPR 1.5 缩至 CSS 尺寸，再用差值超过 60 的像素数除以超过 24 的像素数。'
        '两个指标的分辨率不同。跨存档差异不能直接归因于版本改动。', '',
        '## 24 项技术复核', '',
        '角色列按日、夜列出强差占比。百分比链接到本版显示图，底图链接到本版隐藏图。'
        '其他项目列出 CSS 宽高和灰度标准差，链接到本版裁切。', '',
        '| 序号 | 项目 | 存档建议 | Chromium | WebKit | 待观察内容 |', '|---|---|---|---|---|---|',
    ])
    for card in cards:
        key = card['key']
        cells = []
        for engine in ENGINES:
            if card['samples']:
                shot = card['samples'][engine][0]
                cells.append(f"[{shot['reading']}](../art-followup/{shot['path']})")
            else:
                pairs = []
                for scene, label in zip(SCENES, ('日', '夜')):
                    r = rows[engine, key, scene]
                    pairs.append(f"[{label} {r['reading']}](underlay/{r['on']}) [底图](underlay/{r['off']})")
                cells.append(' / '.join(pairs))
        lines.append(f"| {card['number']:02} | {card['title']} | {card['recommendation']} | "
                     f"{cells[0]} | {cells[1]} | {card['note']} |")
    lines.extend(['', '## 复核重点与证据边界', ''])
    for scene, label in zip(SCENES, ('日间', '夜间')):
        low = []
        for engine in ENGINES:
            actor = min((x for x in report['rows'] if x['scene'] == scene and x['engine'] == engine),
                        key=lambda x:x['strong']/x['n'])
            title = next(x['title'] for x in cards if x['key'] == actor['key'])
            low.append(f"{names[engine]} 中{title}最低，为 {actor['strong']}/{actor['n']}（{actor['reading']}）")
        lines.append(f"- {label}按角色强差占比比较，{'。'.join(low)}。排名仅限当前构图和姿势。")
    dancer = [rows[e,'zombie-dancer','night-landscape'] for e in ENGINES]
    lines += [
        '- 寒冰射手在旧评审优先名单之外。强差占比不能排除细茎局部亮边，仍需查看深色背景。'
        '[三项角色的多姿势样本](../art/release/poses.md)',
        '- 夜间舞者上三分之一的强差像素数和显隐像素数为 '
        + '、'.join(f"{names[d['engine']]} {d['topStrong']}/{d['topN']}" for d in dancer)
        + '。此区域包括头发周围的其他细节。',
        '- 奖励金币的原截图没有记录动画时间。单帧对照无法确定采样差异的原因。'
        '[与上一版对照](../art-followup/current.md)', '',
        '[显隐复算数据](underlay-audit.json) · [本版采集清单](underlay/manifest.json) · '
        '[存档与截图映射](summary.md)', '',
    ]
    return '\n'.join(lines)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('release', type=Path)
    release = parser.parse_args().release
    report = inspect(release)
    summary = markdown(report)
    folder = release/'art-next'
    for href in re.findall(r'\]\(([^)]+)\)', summary):
        require(href == 'underlay-audit.json' or (folder/href).is_file(), f'missing link {href}')
    (folder/'underlay-audit.json').write_text(json.dumps(report, ensure_ascii=False, indent=2)+'\n', 'utf8')
    (folder/'underlay-audit.md').write_text(summary, 'utf8')
    print(report['build'], len(report['cards']), 'cards', report['stats'])


if __name__ == '__main__':
    main()
