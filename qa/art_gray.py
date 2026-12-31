"""Measure the same offline review samples at CSS scale, with and without color."""
import json
from pathlib import Path
import sys

from PIL import Image, ImageChops, ImageDraw, ImageStat

if __package__:
    from . import art_review_current as current
else:
    import art_review_current as current

require, load, digest = current.require, current.load, current.digest
evidence = current.evidence


def check_probe(record, hashes, engine):
    views = [dict(target='chromium', width=320, height=640, cards=24, toggles=32),
             dict(target='webkit', width=844, height=390, cards=24, toggles=32)]
    require(record['engine'] == engine and record['views'] == views and
            record['noteRoundTrip'] is True and record['blankExport'] == 24 and
            all(record[k] == v for k, v in hashes.items()), f'{engine} review UI evidence')


def check_page(page, expected):
    marker = '<script id="data" type="application/json">'
    require(page.count(marker) == 1, 'ambiguous review data')
    payload = page.split(marker)[1].split('</script>')[0]
    require(json.loads(payload) == expected, 'review data mismatch')


def measure_pair(on, off, expected):
    """Count pixels with a gray difference >24 among pixels with max RGB difference >24."""
    require(on.size == off.size and on.mode == off.mode == 'RGB', 'invalid pair')
    n = evidence.mapping.difference(on, off)['over24']
    require(n > 0 and n == expected, 'RGB visible count')
    # Rounded weighted means cannot differ by more than the largest channel difference.
    gray = ImageChops.difference(on.convert('L'), off.convert('L'))
    return sum(gray.histogram()[25:])


def at_css(image):
    size = tuple(round(n / evidence.DPR) for n in image.size)
    return image.resize(size, Image.Resampling.LANCZOS)


def sheet(tiles, cards):
    columns = [(e, s) for e in evidence.ENGINES for s in evidence.SCENES]
    actors = [c for c in cards if c['key'].startswith(('plant-', 'zombie-'))]
    require(set(tiles) == {(c['key'], *k) for c in actors for k in columns}, 'sheet coverage')
    width = max(im.width for im in tiles.values()) + 8
    height = max(im.height for im in tiles.values()) + 10
    board = Image.new('RGB', (148 + width*2*len(columns), 36 + height*len(actors)), '#151d22')
    draw = ImageDraw.Draw(board)
    for j, (engine, scene) in enumerate(columns):
        x = 148 + j*width*2
        draw.text((x+width, 17), engine.title()+' / '+scene.split('-')[0], anchor='mm', fill='#c6f3dd')
        for i, c in enumerate(actors):
            y = 36 + i*height
            if j == 0:
                draw.line((0, y, board.width, y), fill='#314049')
                draw.text((7, y+height//2), f"{c['number']:02}  {c['key']}", anchor='lm', fill='#d9e2ec')
            image = tiles[c['key'], engine, scene]
            dx, dy = x+(width-image.width)//2, y+(height-image.height)//2
            board.paste(image, (dx, dy))
            board.paste(image.convert('L'), (dx+width, dy))
    return board


def inspect(release):
    folder = release / 'art-next'
    page = folder / 'review.html'
    report = load(folder / 'underlay-audit.json')
    data = current.prepare(release, report)
    check_page(page.read_text('utf8'), data)
    hashes = {k: data[k] for k in ('build', 'decisionBuild', 'manifestHash')}
    hashes.update(reviewHash=digest(page), probeHash=digest(Path(__file__).with_name('art-review-ui.cjs')))
    manifest = load(folder / 'underlay/manifest.json')
    poses = evidence.inventory(manifest, {c['key'] for c in data['cards']}, data['build'], data['decisionBuild'])
    source = load(release / 'art-followup/art-review.json')
    refs = {c['key']: c for c in source['details']}
    rows, tiles = [], {}
    for engine in evidence.ENGINES:
        check_probe(load(folder / f'review-{engine}.json'), hashes, engine)
        frames = load(release / f'art-{engine}/art.json')
        require(frames['sha256'] == data['build'] and frames['engine'] == engine and frames['errors'] == [],
                f'{engine} screenshot source')
        for card in data['cards']:
            key = card['key']
            for sample, ref in zip(card['samples'][engine], refs[key]['samples'][engine], strict=True):
                scene = sample['scene']
                item = dict(key=key, engine=engine, scene=scene)
                if 'on' in sample:
                    pose = poses.pop((engine, key, scene))['compare']
                    on, off = [at_css(evidence.read_tile(folder / 'underlay', pose, engine, key, scene, mode))
                               for mode in ('on', 'off')]
                    require(on.size == (sample['w'], sample['h']), 'pose dimensions')
                    gray = measure_pair(on, off, sample['n'])
                    item.update(n=sample['n'], gray=gray, path=sample['on'])
                    tiles[key, engine, scene] = on
                else:
                    region = frames['regions'][key]
                    path = folder / sample['crop']
                    require(region['scene'] == scene and digest(path) == ref['hash'], 'crop source')
                    with Image.open(path) as im:
                        tile = evidence.mapping.projection(im.convert('RGB'), ref['area'], region['box'])
                    require(evidence.mapping.reading(tile, region['box']) == sample['reading'], 'region reading')
                    on = at_css(tile)
                    item.update(grayStd=round(ImageStat.Stat(on.convert('L')).stddev[0], 2), path=sample['crop'])
                item.update(width=on.width, height=on.height)
                rows.append(item)
    require(not poses and len(rows) == 80, 'sample coverage')
    return dict(**hashes, humanReview=False, rows=rows), data['cards'], sheet(tiles, data['cards'])


def markdown(report, cards):
    lines = ['# 美术逐项灰度复核', '', f"本版网页 `{report['build']}`。"
             '已核对[评审页](review.html)内嵌内容与 Chromium、WebKit 的界面测试记录。'
             '两端测试导出均为 24 项待判定，真人意见仍空白。', '',
             '[16 个角色的彩色与灰度对照图](gray.png)按下表序号排列。每组左彩右灰，建议以 100% 缩放查看。', '',
             '取本版显隐图或截图投影框，按 DPR 1.5 用 Lanczos 缩到 CSS 尺寸，再按 Pillow 的 L 模式转灰度。'
             '角色列按日间、夜间排列，分母为显隐 RGB 最大通道差超过 24 的像素数，分子为其中灰度差也超过 24 的像素数。'
             '背景、图标及标志缺少成对底图，只列缩图的灰度标准差 σ，不能拿它与角色占比比较。', '',
             '此处用同一阈值筛选较依赖颜色的样本。灰度测试无法模拟色觉差异或判定真人辨识度。'
             '日夜画面的尺寸与姿势不同，跨场景变化不能单独归因于背景。', '',
             '| 序号 | 项目 | Chromium | WebKit |', '|---|---|---|---|']
    for card in cards:
        cells = []
        for engine in evidence.ENGINES:
            parts = []
            for row in report['rows']:
                if (row['key'], row['engine']) != (card['key'], engine):
                    continue
                if 'n' in row:
                    label = f"{row['gray']}/{row['n']} ({row['gray']/row['n']:.1%})"
                else:
                    label = f"{row['width']}×{row['height']} σ {row['grayStd']:.2f}"
                parts.append(f"[{label}]({row['path']})")
            cells.append(' · '.join(parts))
        lines.append(f"| {card['number']:02} | {card['title']} | {cells[0]} | {cells[1]} |")
    lines.extend(['', '## 建议优先查看', ''])
    titles = {c['key']: c['title'] for c in cards}
    for engine in evidence.ENGINES:
        for scene, label in zip(evidence.SCENES, ('日间', '夜间'), strict=True):
            actors = [r for r in report['rows'] if r['engine'] == engine and r['scene'] == scene and 'n' in r]
            lowest = sorted(actors, key=lambda r: r['gray']/r['n'])[:3]
            examples = '、'.join(f"{titles[r['key']]} {r['gray']/r['n']:.1%}" for r in lowest)
            lines.append(f"- {engine} {label}占比最低的三个角色为{examples}。")
    return '\n'.join(lines + ['', '[逐项数据](gray.json) · [彩色显隐对照](underlay-audit.md)', ''])


if __name__ == '__main__':
    base = Path(sys.argv[1]).resolve()
    results, entries, board = inspect(base)
    summary = markdown(results, entries)
    board.save(base/'art-next/gray.png')
    results['sheetHash'] = digest(base/'art-next/gray.png')
    (base/'art-next/gray.json').write_text(json.dumps(results, ensure_ascii=False, indent=2)+'\n', 'utf8')
    (base/'art-next/gray.md').write_text(summary, 'utf8')
    print(results['build'], len(entries), 'cards', len(results['rows']), 'projections')
