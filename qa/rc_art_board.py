"""Make a side-by-side PNG from an existing rc-art.cjs capture. No browser or rebuild."""
import argparse
from base64 import b64decode
from functools import lru_cache
from hashlib import sha256
import json
from pathlib import Path
import re

from PIL import Image, ImageChops, ImageDraw, ImageFont, ImageOps, ImageStat

if __package__:
    from .rc_art_review import ENGINES, ROOT, blank_form, digest, require
else:
    from rc_art_review import ENGINES, ROOT, blank_form, digest, require


GROUPS = [(0, 3, '全景'), (3, 8, '图标与标志'), (8, 16, '植物'), (16, 24, '敌人与首领')]
WIDTH, HEADER, BAND, ROW, FOOT = 1728, 154, 68, 168, 74
INK, MUTED, GREEN = '#123c37', '#45645f', '#1a7159'
DOM = {'icon-heart', 'icon-star', 'icon-coin'}
SMALL_ART = DOM | {'icon-sun', 'logo-sprout'}


def decode_inventory(page):
    matches = re.findall(rb'<img alt="" data-clay="([a-z-]+)" src="data:image/webp;base64,([^"]+)">', page)
    art = {k.decode(): b64decode(data, validate=True) for k, data in matches}
    require(len(matches) == len(art) == len(set(art.values())) == 24, 'need 24 distinct textures')
    return art


def verify_decode(item):
    # Same 96 x 96 independent browser decode used by tests/art-integration.cjs.
    if item['name'].startswith('bg-'):
        require(item['opaque'] == 96*96 and item['transparent'] == 0, 'background alpha')
    else:
        require(item['opaque'] > 1100 and item['transparent'] > 780 and item['edge'] < 15,
                'foreground alpha')


def icon_error(tile, texture):
    """Mean RGB error over opaque texels, allowing a small inset and subpixel centering."""
    best = float('inf')
    for factor in (1, .9):
        size = tuple(round(n * factor) for n in tile.size)
        scaled = ImageOps.contain(texture, size, Image.Resampling.LANCZOS)
        mask = scaled.getchannel('A').point(lambda a: 255 if a > 240 else 0)
        require(mask.getbbox(), 'empty icon mask')
        rgb = scaled.convert('RGB')
        dx, dy = tile.width - scaled.width, tile.height - scaled.height
        for x in {dx // 2, (dx + 1) // 2}:
            for y in {dy // 2, (dy + 1) // 2}:
                patch = tile.crop((x, y, x + scaled.width, y + scaled.height))
                diff = ImageChops.difference(patch, rgb)
                best = min(best, sum(ImageStat.Stat(diff, mask).mean) / 3)
    return best


def identify_icon(tile, textures, expected):
    require(any(lo != hi for lo, hi in tile.getextrema()), 'solid icon crop')
    scores = sorted((icon_error(tile, image), key) for key, image in textures.items())
    (first, name), (second, other) = scores[:2]
    require(name == expected and first < second, 'ambiguous or swapped icon ' + expected)
    return f'{expected} {first:.2f} runner-up {other} {second:.2f}'


def check_icons(folder, cards):
    # Contrast alone can also come from a different icon or the scene underneath.
    # Read the actual projected pixels, excluding padding on the review thumbnails.
    textures = {}
    for card in cards:
        if card['key'] in SMALL_ART:
            with Image.open(folder / card['webp']) as image:
                textures[card['key']] = image.convert('RGBA')
    require(set(textures) == SMALL_ART, 'icon inventory')
    for card in cards:
        if card['key'] in textures:
            for engine in ENGINES:
                sample, = card['samples'][engine]
                with Image.open(folder / sample['full']) as frame:
                    tile = frame.crop(sample['box']).convert('RGB')
                print(engine, 'RGB MAE', identify_icon(tile, textures, card['key']))


def inventory(folder, page):
    source = page.read_bytes()
    art = decode_inventory(source)
    report = json.loads((folder / 'audit.json').read_bytes())
    pin = sha256(source).hexdigest()
    cards = report['cards']
    require(report['build'] == pin and report['humanReview'] is False, 'wrong candidate or signed')
    require([c['key'] for c in cards] == sorted(art) and
            [c['number'] for c in cards] == list(range(1, 25)), 'card order')
    validation = folder / 'validation.json'
    if validation.exists():
        manifest = json.loads(validation.read_bytes())
        require(manifest['build'] == pin, 'validation build')
        blank_form(manifest, report, (folder / 'summary.md').read_text('utf8'))
        for name, expected in manifest['files'].items():
            require(digest(folder / name) == expected, 'changed ' + name)
    hashes = {}
    for engine in ENGINES:
        raw = json.loads((folder / engine / 'art.json').read_bytes())
        require(raw['engine'] == engine and raw['sha256'] == pin and not raw['errors'], engine)
        require(sorted(raw['used']) == sorted(art.keys() - DOM) and sorted(raw['dom']) == sorted(DOM)
                and sorted(i['name'] for i in raw['assets']) == sorted(art), 'runtime inventory')
        for item in raw['assets']:
            verify_decode(item)
        hashes[engine + '/art.json'] = digest(folder / engine / 'art.json')
    hashes['audit.json'] = digest(folder / 'audit.json')
    if validation.exists():
        hashes['validation.json'] = digest(validation)
    for c in cards:
        key = c['key']
        require(c['jpegHash'] == digest(folder / c['original']) == digest(ROOT / 'assets-art' / (key+'.jpg')),
                'JPEG ' + key)
        require(c['webpHash'] == digest(folder / c['webp']) == sha256(art[key]).hexdigest()
                == digest(ROOT / 'src/art' / (key+'.webp')), 'WebP ' + key)
        hashes[c['original']], hashes[c['webp']] = c['jpegHash'], c['webpHash']
        for engine in ENGINES:
            for sample in c['samples'][engine]:
                for path in (sample['full'], sample['crop']):
                    if path not in hashes:
                        hashes[path] = digest(folder / path)
    return cards, dict(build=pin, hashes=hashes, rows=verify_samples(cards, hashes))


def verify_samples(cards, hashes):
    rows, seen = [], set()
    for c in cards:
        key = c['key']
        actor = key.startswith(('plant-', 'zombie-'))
        shots = []
        for engine in ENGINES:
            samples = c['samples'][engine]
            if actor:
                require([s['scene'] for s in samples] == ['day', 'night-landscape'], 'actor scenes')
            else:
                require(len(samples) == 1, 'UI scene')
            for s in samples:
                require(s['full'] == f"{engine}/{s['scene']}.png", 'browser swap')
                require(s['crop'] == (s['full'] if key.startswith('bg-') else
                        f"crop/{engine}/{key}-{s['scene']}.png"), 'asset swap')
                identity = (engine, s['scene'], hashes[s['crop']])
                require(identity not in seen, 'duplicate screenshot ' + key)
                seen.add(identity)
                if actor:
                    require(s['noise'] == 0 and .08*s['area'] < s['visible'] <= s['area'], 'actor exposure')
                else:
                    require(s['grayStd'] > 0, 'empty UI crop')
                shots.append(s['crop'])
        rows.append(dict(key=key, path='DOM' if key in DOM else 'Canvas', samples=shots, verdict=''))
    require(len(seen) == 80, 'expected 80 samples')
    return rows


@lru_cache(None)
def font(size, bold):
    return ImageFont.truetype('msyhbd.ttc' if bold else 'msyh.ttc', size)


def board(folder, cards, build):
    height = HEADER + len(GROUPS)*BAND + len(cards)*ROW + FOOT
    result = Image.new('RGB', (WIDTH, height), '#ffffff')
    pen = ImageDraw.Draw(result)

    def label(x, y, words, width, size=20, color=INK, bold=False, centered=False):
        face = font(size, bold)
        require(pen.textlength(words, font=face) <= width, 'text overflow ' + words)
        pen.text((x, y), words, font=face, fill=color, anchor='mm' if centered else 'lm')

    pen.rectangle((0, 0, WIDTH, HEADER), fill=INK)
    label(32, 53, '萌芽保卫战     /     美术签核对照表', 990, 43, 'white', True)
    label(32, 112, '3.2.0 候选版     ·     24 项素材     ·     80 处桌面浏览器截图     ·     请在右栏逐项填写判定', 1340, 24, '#caf4db')
    label(1360, 55, '网页 SHA-256 前 16 位', 340, 21, '#caf4db')
    label(1360, 108, build[:16], 340, 29, 'white', True)
    y = HEADER
    for group, (start, end, name) in enumerate(GROUPS):
        headings = ['原稿 JPEG']
        headings += ['包内 WebP'] if group == 0 else ['浅底贴图', '深底贴图']
        for browser in ('Edge', 'WebKit'):
            if group < 2:
                headings.append(browser + ' 截图')
            else:
                headings.extend([browser + ' 白天', browser + ' 夜晚'])
        cell = 1120 // len(headings)
        pen.rectangle((0, y, WIDTH, y+BAND), fill='#d9eee4' if group % 2 == 0 else '#e2ecf5')
        label(32, y+33, name, 183, 26, INK, True)
        for j, heading in enumerate(headings):
            label(220+j*cell+cell//2, y+33, heading, cell-6, 21, INK, True, True)
        label(1360, y+33, '复核重点与真人判定', 350, 23, INK, True)
        y += BAND
        for card in cards[start:end]:
            if card['number'] % 2 == 0:
                pen.rectangle((0, y, WIDTH, y+ROW), fill='#f5f8f6')
            label(32, y+39, f"{card['number']:02}  {card['title']}", 184, 25, INK, True)
            label(32, y+84, ' × '.join(map(str, card['size'])) + ' px', 184, 20, MUTED)
            info = card['technique'].split(' · ')[0]
            label(32, y+124, info, 184, 20, GREEN)
            tiles = [(card['original'], '#ffffff')]
            if group == 0:
                tiles.append((card['webp'], '#f4f5f6'))
            else:
                tiles.extend([(card['webp'], '#e5eadc'), (card['webp'], '#193349')])
            tiles.extend((s['crop'], '#edf1ee') for e in ENGINES for s in card['samples'][e])
            require(len(tiles) == len(headings), 'column count')
            for j, (path, bg) in enumerate(tiles):
                x = 220 + j*cell
                pen.rounded_rectangle((x+6, y+9, x+cell-6, y+ROW-9), 8, fill=bg, outline='#d2ded7')
                with Image.open(folder / path) as source:
                    tile = ImageOps.contain(source.convert('RGBA'), (cell-18, ROW-24), Image.Resampling.LANCZOS)
                result.paste(tile, (x+(cell-tile.width)//2, y+(ROW-tile.height)//2), tile)
            hint = card['hint']
            for i in range(0, len(hint), 16):
                label(1360, y+40+(i//16)*33, hint[i:i+16], 345, 21, MUTED)
            pen.line((1360, y+139, WIDTH-35, y+139), fill='#9fb7af', width=2)
            y += ROW
            pen.line((22, y-1, WIDTH-22, y-1), fill='#e0eae5')
    label(32, y+36, '贴图按比例缩放。原尺寸截图、显隐差和可导出的空白签核表见同批次 review.html。', 1640, 22, MUTED)
    return result


def summary(cards, data, folder):
    lines = ['# 萌芽保卫战 3.2.0 美术签核对照', '', f"网页 SHA-256 `{data['build']}`。",
             f'[对照图](overview.png) · [原尺寸与签核表](../{folder.name}/review.html) · [来源哈希](summary.json)',
             '', '21 项由 Canvas 使用，3 项由 DOM 图片使用。原稿和内嵌贴图逐项核对。'
             '3 张背景完整保留，21 张前景在深浅底复核透明边界。',
             '16 个角色各有两端昼夜显隐差，64 组恢复差均为 0 个超限像素。'
             '其余 16 处为截图灰度标准差，包含周围底色。小图经放大，真机动态效果待复核。', '',
             '|序号与素材|绘制|贴图|Edge|WebKit|真人判定|', '|---|---|---|---|---|---|']
    for c, row in zip(cards, data['rows'], strict=True):
        parts = [f"{c['number']:02} {c['title']}", row['path'], c['technique']]
        for engine in ENGINES:
            parts.append(' · '.join(f"[{s['label']} {s['reading']}](../{folder.name}/{s['crop']})"
                                    for s in c['samples'][engine]))
        lines.append('|' + '|'.join(parts) + '| |')
    return '\n'.join(lines) + '\n'


def verify_png(path, image):
    with Image.open(path) as saved:
        require(saved.format == 'PNG' and saved.mode == image.mode == 'RGB' and saved.size == image.size
                and ImageChops.difference(saved, image).getbbox() is None, 'board pixels')
        for j, (start, end, _) in enumerate(GROUPS):
            for i in range(start, end):
                y = HEADER + BAND*(j+1) + i*ROW
                require(saved.crop((1360, y+100, 1690, y+138)).getcolors(1), 'filled verdict')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('folder', type=Path)
    parser.add_argument('--page', type=Path)
    parser.add_argument('--write', action='store_true', help='create a new sibling art-board directory')
    args = parser.parse_args()
    folder = args.folder.resolve()
    output = folder.parent / 'art-board'
    page = args.page or folder.parent / 'release/萌芽保卫战.html'
    cards, data = inventory(folder, page)
    check_icons(folder, cards)
    image = board(folder, cards, data['build'])
    markdown = summary(cards, data, folder)
    png = output / 'overview.png'
    report, index = output / 'summary.md', output / 'summary.json'
    if args.write:
        output.mkdir(exist_ok=True)
        if not png.exists():
            with png.open('xb') as stream:
                image.save(stream, format='PNG')
        if not report.exists():
            with report.open('x', encoding='utf8', newline='\n') as stream:
                stream.write(markdown)
    verify_png(png, image)
    require(report.read_text('utf8') == markdown, 'table mismatch')
    data['output'] = {p.name: digest(p) for p in (png, report)}
    if args.write and not index.exists():
        with index.open('x', encoding='utf8', newline='\n') as stream:
            json.dump(data, stream, ensure_ascii=False, indent=2)
            stream.write('\n')
    require(json.loads(index.read_bytes()) == data, 'index mismatch')
    print(data['build'], image.size, '24 blank rows, 80 desktop samples,', data['output']['overview.png'])


if __name__ == '__main__':
    main()
