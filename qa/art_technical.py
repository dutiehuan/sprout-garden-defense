"""Turn archived, hash-checked art samples into a technical review separate from human decisions."""
import argparse
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path
import re

from PIL import Image, ImageChops, ImageDraw, ImageFilter

if __package__:
    from . import art_findings as findings
else:
    import art_findings as findings


require, digest = findings.require, findings.digest
ENGINES = findings.ENGINES
SCENES = findings.gray.evidence.SCENES
LABEL = {'day': '日', 'night-landscape': '夜'}
ENGINE = {'chromium': 'Chromium', 'webkit': 'WebKit'}
KEEP, WEAK = '#57dbf3', '#ffad49'


def edge_signal(on, off, pair):
    """Count only support pixels that have an observed non-support neighbour in the tile."""
    require(on.mode == off.mode == 'RGB' and on.size == off.size, 'unaligned edge pair')
    red, green, blue = ImageChops.difference(on, off).split()
    support = ImageChops.lighter(red, ImageChops.lighter(green, blue)).point(lambda v: 255 if v > 24 else 0)
    light = ImageChops.difference(on.convert('L'), off.convert('L')).point(lambda v: 255 if v > 24 else 0)
    # MinFilter replicates the tile border. A missing neighbour outside the crop is not evidence.
    core = support.filter(ImageFilter.MinFilter(3))
    edge = ImageChops.subtract(support, core)
    kept = ImageChops.multiply(edge, light)
    require(support.histogram()[255] == pair['n'] and
            ImageChops.multiply(support, light).histogram()[255] == pair['gray'], 'pair counts')
    n, gray = edge.histogram()[255], kept.histogram()[255]
    require(n > 0, 'no observed edge')
    mask = Image.new('RGB', on.size, '#111a24')
    mask.paste('#415465', mask=support)
    mask.paste(WEAK, mask=edge)
    mask.paste(KEEP, mask=kept)
    return dict(n=n, gray=gray), mask


def ratio(metric):
    return metric['gray'] / metric['n']


def actor_summary(samples):
    require([(s['engine'], s['scene']) for s in samples] ==
            [(e, scene) for e in ENGINES for scene in SCENES], 'actor sample order')
    weakest = min(samples, key=lambda s: ratio(s['edge']))
    rows = [s for s in samples if ratio(s['edge']) == ratio(weakest['edge'])]
    lower = sum(ratio(s['edge']) < ratio(s['pair']) for s in samples)
    where = '、'.join(ENGINE[s['engine']] + ' ' + LABEL[s['scene']] + '间' for s in rows)
    return f"边缘占比最低的是 {where}（{ratio(weakest['edge']):.1%}）。{lower}/4 组边缘占比低于整体。"


def priorities(actors):
    rows = [(card, s) for card in actors for s in card['samples']]
    lower = sum(ratio(s['edge']) < ratio(s['pair']) for _, s in rows)
    lines = ['## 优先查看的画面', '',
             f"共有 {lower}/{len(rows)} 组角色图在变化边缘的灰度保留比例低于整体。"
             '按引擎和日夜场景分别列出边缘占比最低的样本，供查看原图时定位。', '']
    for scene in SCENES:
        for engine in ENGINES:
            group = [(c, s) for c, s in rows if s['engine'] == engine and s['scene'] == scene]
            smallest = min(ratio(s['edge']) for _, s in group)
            names = '、'.join(f"[{c['title']}]({s['crop']})（边缘 {smallest:.1%}，整体 {ratio(s['pair']):.1%}）"
                             for c, s in group if ratio(s['edge']) == smallest)
            lines.append(f"- {ENGINE[engine]} {LABEL[scene]}间为{names}。")
    return lines + ['']


def static_summary(card, phase):
    key, samples = card['key'], card['samples']
    require([s['engine'] for s in samples] == list(ENGINES), 'static engines')
    if key == 'bg-garden-day':
        day = phase['day']['original']
        require(day['changed'] == samples[0]['changed'], 'day projection')
        slots = '、'.join(str(r['slot']) for r in day['rows'] if r['changed']) or '无'
        return (f"Chromium 两版原图变化 {day['changed']:,} 像素，涉及卡位 {slots}，"
                f"卡框外 {day['outsideCards']}。全景包含界面，不能直接归因于草地。")
    if key.startswith('bg-'):
        return ('双端投影框均与上版逐像素相同。' if not any(s['changed'] for s in samples)
                else '投影框与上版存在差异。') + '未分离背景和前景。'
    local = [p for s in samples for p in s['local']]
    if key == 'icon-coin':
        sizes = ' / '.join(str(p['comparisons']['on']['inside']['changed']) for p in phase['coins'])
        return (f"Chromium 原截图投影框变化 {samples[0]['changed']} 像素。两版定帧显示框差异为 "
                f"{sizes} 像素，原截图缺少动画时间。")
    if key in ('icon-heart', 'icon-star'):
        require(all(len(s['local']) == 4 for s in samples), 'four seats per engine')
        count = sum(p['closerToAsset'] for p in local)
        return (f"四席双端共 {count}/8 处比纯色块更接近素材。后三席位置按布局推算，"
                '仅覆盖宽屏静帧。')
    gap = min(p['gap'] for p in local)
    return f'双端局部中位差最小为 {gap:g}。无成对底图，无法分离遮挡和底色。'


def sheet(tiles, actors):
    columns = [(e, scene) for e in ENGINES for scene in SCENES]
    require(set(tiles) == {(c['key'], *col) for c in actors for col in columns}, 'edge sheet coverage')
    w = max(114, max(t[0].width for t in tiles.values()) + 12)
    h = max(t[0].height for t in tiles.values()) + 14
    board = Image.new('RGB', (164 + 8*w, 78 + len(actors)*h), '#111a24')
    draw = ImageDraw.Draw(board)
    draw.text((12, 10), 'GREYSCALE AT RGB SUPPORT EDGES    /    1 CSS pixel', fill='#f2f5f9')
    draw.text((380, 10), 'Gray change > 24', fill=KEEP)
    draw.text((540, 10), 'Gray change <= 24', fill=WEAK)
    draw.text((710, 10), 'Slate = interior   /   Dark = outside RGB support', fill='#b5c6d8')
    for j, (engine, scene) in enumerate(columns):
        x = 164 + j*2*w
        draw.text((x+w, 41), ENGINE[engine] + ' / ' + scene.split('-')[0], anchor='mm', fill='#eff4fb')
        for k, label in enumerate(('Sample', 'Edge mask')):
            draw.text((x+w*k+w//2, 61), label, anchor='mm', fill='#b5c6d8')
    for i, card in enumerate(actors):
        y = 78 + h*i
        draw.line((0, y, board.width, y), fill='#33475b')
        draw.text((12, y+h//2), f"{card['number']:02}   {card['key']}", anchor='lm', fill='#eff4fb')
        for j, col in enumerate(columns):
            for k, tile in enumerate(tiles[card['key'], *col]):
                board.paste(tile, (164 + w*(2*j+k) + (w-tile.width)//2, y+(h-tile.height)//2))
    return board


def inspect(base):
    folder = base / 'art-next'
    report = findings.inspect(base)
    phase = findings.load(folder / 'phase.json')
    require(report['humanReview'] is False and phase['humanReview'] is False and
            report['sources']['phase.json'] == digest(folder / 'phase.json'), 'review provenance')
    for engine in ENGINES:
        path = f'review-{engine}.json'
        report['sources'][path] = digest(folder / path)
    tiles, actors = {}, []
    for card in report['cards']:
        # The historical recommendation is deliberately absent from this decision aid.
        card.pop('historicalAdvice')
        samples = card['samples']
        if not card['key'].startswith(('plant-', 'zombie-')):
            card['technical'] = static_summary(card, phase)
            continue
        actors.append(card)
        for s in samples:
            on, off = [findings.gray.at_css(findings.phase.delta.release.read_frame(folder, s[k]))
                       for k in ('on', 'off')]
            s['edge'], mask = edge_signal(on, off, s['pair'])
            tiles[card['key'], s['engine'], s['scene']] = on, mask
        card['technical'] = actor_summary(samples)
    require(len(actors) == 16 and len(tiles) == 64, '64 actor poses')
    png = BytesIO()
    sheet(tiles, actors).save(png, 'PNG')
    report['sheetHash'] = sha256(png.getvalue()).hexdigest()
    return report, png.getvalue()


def reading(s):
    if 'edge' in s:
        edge, pair = s['edge'], s['pair']
        return (f"[{LABEL[s['scene']]} {edge['gray']}/{edge['n']}]({s['on']}) "
                f"[底]({s['off']}) [场景]({s['crop']}) · 整体 {ratio(pair):.1%}")
    if 'grayStd' in s:
        detail = f"σ {s['grayStd']:.2f}"
    else:
        detail = ' / '.join(f"{p['gap']:g}" for p in s['local'])
        if len(s['local']) == 1 and 'closerToAsset' in s['local'][0]:
            detail += ' · ' + ('偏素材' if s['local'][0]['closerToAsset'] else '纯色更近或持平')
    return f"[{detail}]({s['crop']}) · [全图]({s['full']}) · Δ {s['changed']:,}"


def markdown(report):
    require(report['humanReview'] is False, 'human approval')
    cards = report['cards']
    static = [c for c in cards if 'edge' not in c['samples'][0]]
    actors = [c for c in cards if 'edge' in c['samples'][0]]
    require(len(static) == 8 and len(actors) == 16, 'technical inventory')
    lines = ['# 24 项美术技术复核', '',
             f"归档网页 `{report['build']}`，上版 `{report['previous']}`。", '',
             '已回读两端评审页测试记录，空白导出各 24 项。下表沿用[评审页](review.html)序号，'
             '未填写任何真人意见。所有结论限于桌面浏览器归档画面。', '', *priorities(actors),
             '## 背景、图标和标志', '',
             'Δ 为与上版相比投影框中变化的设备像素数。背景列出 CSS 尺寸灰度标准差 σ。'
             '图标列出素材不透明核心与框内相邻底色的灰度中位数之差的绝对值，生命和得分按席位排列。'
             '按 WebP 缩到投影框后的透明度取核心 ≥240、邻域 ≤15，邻域距核心横纵各不超过 3 个设备像素。'
             '素材和纯色的误差对照见[位置核验](dom.md)，日间卡位及金币详见[定帧核验](phase.md)。', '']
    for group in (static, actors):
        if group is actors:
            lines.extend(['## 角色的日夜边缘', '',
                          '[边缘对照图](technical.png)各组左为显示图，右为变化范围。'
                          '将显示与隐藏图按 DPR 1.5 缩至 CSS 尺寸，取 RGB 最大通道差大于 24 的像素。'
                          '其中与范围外像素八邻接的一圈为边缘，图框外不补点。'
                          '边缘可含内部空隙、光晕和阴影，不能等同于完整角色轮廓。', '',
                          '分母是边缘像素数，分子是其中灰度差大于 24 的像素数，图中青色计入分子，橙色仅计入分母。'
                          '整体为同一条件在全部变化范围中的占比。点击数字看显示图，点击“底”看隐藏图。'
                          '日夜两组尺寸和姿势不同。低占比提示检查颜色依赖，不能据此判定难以辨认。', ''])
        lines.extend(['| 序号与项目 | Chromium | WebKit | 技术结论 | 待真人查看 |', '|---|---|---|---|---|'])
        for c in group:
            cells = ['<br>'.join(reading(s) for s in c['samples'] if s['engine'] == e) for e in ENGINES]
            lines.append(f"| {c['number']:02} {c['title']} | {cells[0]} | {cells[1]} | {c['technical']} | {c['focus']} |")
        lines.append('')
        if group is not actors:
            for pose in report['coins']:
                lines.append(f"Chromium 金币 [{pose['time']} ms]({pose['on']}) 与[隐藏图]({pose['off']})"
                             f"比较，框内 RGB 差大于 24 的 {pose['n']} 个设备像素中，"
                             f"{pose['gray']} 个灰度差大于 24，灰度差中位数 {pose['median']:g}。")
                lines.append('')
    return '\n'.join(lines + ['[原始读数与来源哈希](technical.json) · [灰度全图](gray.png) · '
                              '[两版截图差异](delta.md) · [角色显隐复核](underlay-audit.md)', ''])


def run(base, write=False):
    report, png = inspect(base)
    folder = base / 'art-next'
    md = markdown(report)
    files = {'technical.png': png,
             'technical.json': (json.dumps(report, ensure_ascii=False, indent=2)+'\n').encode(),
             'technical.md': md.encode()}
    for link in re.findall(r'\]\(([^)]+)\)', md):
        require(link in files or (folder/link).is_file(), f'missing {link}')
    for path, data in files.items():
        if write:
            (folder/path).write_bytes(data)
        else:
            require((folder/path).read_bytes() == data, f'stale {path}')
    print(report['build'], len(report['cards']), 'cards', sum(len(c['samples']) for c in report['cards']),
          'samples', 'humanReview', report['humanReview'])


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('archive', type=Path)
    parser.add_argument('--write', action='store_true')
    args = parser.parse_args()
    run(args.archive.resolve(), args.write)
