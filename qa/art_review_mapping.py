"""Audit the release review cards and compare their archived small images to current projections."""
import argparse
from collections import Counter
from hashlib import sha256
import json
from pathlib import Path
import re

from PIL import Image, ImageChops, ImageStat


ENGINES = ('chromium', 'webkit')
SCENES = ('day', 'night-landscape')
DPR = 1.5


def require(condition, detail):
    if not condition:
        raise ValueError(detail)


def load(path):
    return json.loads(path.read_text('utf-8-sig'))


def digest(path):
    return sha256(path.read_bytes()).hexdigest()


def embedded(page, key):
    marker = 'const ' + key + '='
    require(page.count(marker) == 1, f'embedded {key}')
    return json.JSONDecoder().raw_decode(page.split(marker, 1)[1])[0]


def check_bindings(page, review, decisions, build, archive):
    require(review['build'] == build and review['decisionBuild'] == archive, 'wrong review version')
    require(review['humanReview'] is False, 'expected unfilled review')
    require(page.count(f"key='sprout.release.art.{build}'") == 1, 'storage key')
    require(page.count(f"build:'{build}',decisionBuild:'{archive}',rows") == 1, 'export versions')
    require(embedded(page, 'entries') == review['details'], 'page entries')
    require(embedded(page, 'decisions') == decisions, 'page decisions')


def check_screenshots(review, template, pair):
    require(review['build'] == pair['current'] and review['previous'] == pair['previous'] and
            review['decisionBuild'] == template['build'] and review['humanReview'] is False, 'source version')
    for card, old in zip(review['details'], template['details'], strict=True):
        require(card['key'] == old['key'] and card['original'] == old['original'], 'source image')
        for engine in ENGINES:
            for shot, reference in zip(card['samples'][engine], old['samples'][engine], strict=True):
                require(all(shot[k] == reference[k] for k in ('path','area','scene','label')) and
                        shot['source'] == '../'+reference['source'] and
                        shot['sourceHash'] == review['frames'][reference['source']]['hash'], 'source area')


def card_groups(entries, decisions):
    keys = [row['key'] for row in entries]
    require(len(entries) == len(set(keys)) == 24 and set(keys) == set(decisions), '24 unique cards')
    require(all(type(row['priority']) is bool for row in entries), 'priority flags')
    priority = [row['key'] for row in entries if row['priority']]
    focus = [key for key in keys if decisions[key]['decision'] == '复核']
    return dict(priority=priority, focus=focus, omitted=[key for key in focus if key not in priority])


def projection(image, area, box):
    x, y, r, b = area
    require(image.size == (r-x, b-y), 'crop size')
    left, top, right, bottom = [round(p*DPR) for p in box]
    require(0 <= x <= left < right <= r and 0 <= y <= top < bottom <= b, 'projection outside crop')
    return image.crop((left-x, top-y, right-x, bottom-y))


def difference(before, after):
    require(before.size == after.size, 'projection size')
    r, g, b = ImageChops.difference(before, after).split()
    diff = ImageChops.lighter(r, ImageChops.lighter(g, b))
    hist = diff.histogram()
    return dict(changed=sum(hist[1:]), over24=sum(hist[25:]), over60=sum(hist[61:]),
                maximum=diff.getextrema()[1])


def reading(picture, box):
    w, h = (round(box[i+2]-box[i], 1) for i in (0, 1))
    gray = round(ImageStat.Stat(picture.convert('L')).stddev[0], 1)
    return f'{w:g}×{h:g} · {gray:g}'


def check_comparison(compare, archived, key, engine, scene):
    links = {}
    for pose in ('on', 'off'):
        expected = f'underlay/{engine}/{key}-{scene}-{pose}.png'
        require(archived[pose] == expected, f'archive pose path {expected}')
        links[pose] = '../../zinnia/' + expected
    require(compare == {**archived, **links}, f'pose reference {key} {engine} {scene}')


def measure(folder, row, engine, manifest, contrasts):
    key = row['key']
    actor = key.startswith(('plant-', 'zombie-'))
    shots = row['samples'][engine]
    scenes = SCENES if actor else (manifest['regions'][key]['scene'],)
    require(tuple(s['scene'] for s in shots) == scenes, f'scene mapping {key} {engine}')
    result = []
    for s in shots:
        scene = s['scene']
        path = f'details/{key}-{engine}-{scene}.png'
        require(s['path'] == path and digest(folder/path) == s['hash'], f'crop {path}')
        if actor:
            records = [x for x in manifest['exposure'][scene] if x['key'] == key]
            require(len(records) == 1, 'ambiguous exposure')
            record = records[0]
            box = record['box']
        else:
            box = manifest['regions'][key]['box']
        with Image.open(folder/path) as crop:
            current = projection(crop.convert('RGB'), s['area'], box)
        sample = dict(scene=scene, path=path, size=current.size, hash=s['hash'])
        if actor:
            require(record['area'] == current.width*current.height == s['areaPixels'] and
                    record['visible'] == s['visible'] and record['noise'] == s['noise'] == 0,
                    f'visible reading {path}')
            compare = s['compare']
            check_comparison(compare, contrasts[key][engine][scene], key, engine, scene)
            for pose in ('on', 'off'):
                require(digest(folder/compare[pose]) == compare[pose+'Hash'], f'archive {pose} {path}')
            with Image.open(folder/compare['on']) as on:
                sample['delta'] = difference(on.convert('RGB'), current)
            sample['archive'] = compare['on']
        else:
            require('compare' not in s, 'unexpected pose')
            sample['reading'] = reading(current, box)
            require(row['readings'][engine] == sample['reading'], f'projection reading {path}')
        result.append(sample)
    return result


def inspect(release):
    folder = release/'art-followup'
    z = release.parent/'zinnia'
    build = load(release/'pair.json')['current']
    require(digest(release/'apk.html') == digest(release/'ipa.html') == build, 'release pages')
    review = load(folder/'art-review.json')
    archive = load(z/'decisions.json')
    assessment = load(z/'art-assessment.json')
    contrasts = load(z/'contrast.json')
    decisions = archive['rows']
    require(archive['build'] == assessment['build'] == contrasts['build'] ==
            digest(z/'check/萌芽保卫战.html'), 'archive version')
    if review.get('format') == 'screenshots':
        template = load(z/'art-review.json')
        require(template['build'] == archive['build'], 'source template')
        check_screenshots(review, template, load(release/'pair.json'))
        hashes = dict(sourceHash=digest(folder/'art-review.json'))
    else:
        page = folder/'art-review.html'
        blank = load(folder/'blank-release.json')
        require(digest(page) == review['reviewHash'] == blank['reviewHash'], 'review SHA-256')
        require(blank['build'] == build and blank['decisionBuild'] == archive['build'] and
                set(blank['engines']) == set(ENGINES) and
                all(d['pending'] == d['emptyNotes'] == d['exported'] == 24 for d in blank['engines'].values()),
                'blank export')
        check_bindings(page.read_text('utf8'), review, decisions, build, archive['build'])
        hashes = dict(reviewHash=review['reviewHash'])
    entries = review['details']
    groups = card_groups(entries, decisions)
    original = {item['key']:item for item in assessment['records']}
    require(len(original) == len(assessment['records']) == 24, 'archive inventory')
    manifests = {e:load(release/f'art-{e}/art.json') for e in ENGINES}
    for engine, m in manifests.items():
        require(m['sha256'] == build and m['engine'] == engine and m['errors'] == [], engine)
    cards = []
    for number, row in enumerate(entries, 1):
        key = row['key']
        require(re.fullmatch('[a-z-]+', key) and set(row['samples']) == set(ENGINES), 'card key or engines')
        require(all(original[key][k] == row[k] for k in ('title', 'priority', 'note')) and
                row['title'] == decisions[key]['title'], f'archive mapping {key}')
        samples = {e:measure(folder, row, e, m, contrasts['rows']) for e, m in manifests.items()}
        cards.append(dict(number=number, key=key, title=row['title'], decision=decisions[key]['decision'],
                          priority=row['priority'], samples=samples))
    stats = {}
    for engine in ENGINES:
        shots = [s for card in cards for s in card['samples'][engine]]
        poses = [s['delta'] for s in shots if 'delta' in s]
        require(len(shots) == 40 and len(poses) == 32, 'sample coverage')
        stats[engine] = dict(poses=len(poses), static=len(shots)-len(poses),
                             identical=sum(d['changed'] == 0 for d in poses),
                             over24=sum(d['over24'] for d in poses), over60=sum(d['over60'] for d in poses),
                             maximum=max(d['maximum'] for d in poses))
    return dict(build=build, decisionBuild=archive['build'], **hashes,
                humanReview=False, groups=groups, stats=stats, cards=cards)


def markdown(report):
    groups = report['groups']
    cards = report['cards']
    counts = Counter(c['decision'] for c in cards)
    omitted = '、'.join(f"{c['number']:02} {c['title']}" for c in cards if c['key'] in groups['omitted'])
    origin = ('存档' if 'sourceHash' in report else '[原评审页](../art-followup/art-review.html)')
    status = ('本表未记录真人意见。' if 'sourceHash' in report else '双端空白导出记录均为 24 项待判定。')
    lines = [
        '# 美术评审页逐项核对', '',
        f"当前网页 `{report['build']}`，角色小图和技术建议来自 `{report['decisionBuild']}`。", '',
        f"{origin}的优先名单有 {len(groups['priority'])} 项。"
        f"存档技术建议为复核 {counts['复核']} 项、已调整 {counts['已调整']} 项、保留 {counts['保留']} 项。"
        f"技术复核项中未列入原优先名单的有 {omitted or '无'}。{status}", '',
        '## 实战截图与角色小图', '',
        '对 16 个角色逐一取出本版日夜截图中的投影框，与存档角色小图比较。'
        '比较使用缩放前的设备像素，取 RGB 三通道差的最大值。每个投影框单独计数，重叠区域可能重复。', '',
        '| 引擎 | 逐像素相同 | 差值超过 24 的像素 | 超过 60 的像素 | 最大通道差 |',
        '|---|---|---|---|---|',
    ]
    for e, d in report['stats'].items():
        lines.append(f"| {e} | {d['identical']}/{d['poses']} | {d['over24']} | {d['over60']} | {d['maximum']} |")
    lines.extend(['', '本次比较跨采样时刻和版本，无法据此归因或认定版本回退。'
                  '旧角色隐藏图只核对路径和哈希，未与当前截图混算显隐对比度。', '',
                  '## 按技术建议排列的 24 项', '',
                  '序号对应评审页。链接打开本版截图裁切。角色数字按日、夜列出差值超过 24 的像素数。'
                  '其余 8 项按本版投影框复算 CSS 宽高和灰度标准差，核对两个引擎的 16 条显示值。', '',
                  '| 序号 | 项目 | 技术建议 | 原优先 | Chromium | WebKit |', '|---|---|---|---|---|---|'])
    for c in sorted(cards, key=lambda x: ('复核', '已调整', '保留').index(x['decision'])):
        cells = []
        for engine in ENGINES:
            parts = []
            for s in c['samples'][engine]:
                if 'delta' in s:
                    label = ('日 ' if s['scene'] == 'day' else '夜 ') + str(s['delta']['over24'])
                else:
                    label = s['reading']
                parts.append(f"[{label}](../art-followup/{s['path']})")
            cells.append(' / '.join(parts))
        lines.append(f"| {c['number']:02} | {c['title']} | {c['decision']} | {'是' if c['priority'] else '否'} "
                     f"| {cells[0]} | {cells[1]} |")
    return '\n'.join(lines + ['', '[逐帧数据](mapping.json) · [当前逐项说明](../art-followup/current.md)', ''])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('release', type=Path)
    release = parser.parse_args().release
    report = inspect(release)
    out = release/'art-next'
    out.mkdir(exist_ok=True)
    summary = markdown(report)
    (out/'mapping.json').write_text(json.dumps(report, ensure_ascii=False, indent=2)+'\n', 'utf8')
    for href in re.findall(r'\]\(([^)]+)\)', summary):
        require((out/href).is_file(), href)
    (out/'summary.md').write_text(summary, 'utf8')
    print(report['build'], report['groups'], report['stats'])


if __name__ == '__main__':
    main()
