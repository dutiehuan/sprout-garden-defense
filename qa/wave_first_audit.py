"""Offline cross-check of wave-first.cjs capture-phase viewport changes."""
import hashlib
import json
import math
import sys
from pathlib import Path

from PIL import Image

if __package__:
    from .arena_audit import ROOT, check, verify_groups
else:
    from arena_audit import ROOT, check, verify_groups


INITIAL = [227, 47, 227, 34]
CASES = [
    ([47, 227, 0, 248], 0, 4, 8),
    ([0, 227, 47, 248], 6, 0, 0),
    ([80, 105, 116, 139], 7, 0, 8),
    ([80.5, 105, 116, 139], 65, 4, 0),
    ([190, 100, 240, 144], 245, 2, 4),
    ([190.5, 100, 240, 144], 246, 4, 8),
    ([0, 227, 47, 248], 247, 0, 0),
    (INITIAL, 307, 3, 7),
]
DPR = 1.5
MARK = b'reset(profile.last,profile.deck);'


def read(path):
    return json.loads(path.read_text(encoding='utf-8-sig'))


def verify_injection(page, probe_source, captured):
    # Function.prototype.toString preserves comments and line endings.
    start = probe_source.index(b'function probe() {')
    end = probe_source.index(b'// Rotate through', start)
    injection = b'(' + probe_source[start:end].rstrip() + b')();'
    check(page.count(MARK) == 1 and captured == page.replace(MARK, injection + MARK),
          'instrumented page differs from package plus probe')


def verify_pages(base, root):
    page = (root / '萌芽保卫战.html').read_bytes()
    sha = hashlib.sha256(page).hexdigest()
    pair = read(base / 'pair.json')
    check(pair['current'] == sha and pair['bytes'] == len(page), 'stale archive')
    verify_groups(base, sha, ['input', 'mobile', 'perf'])
    probe = (root / 'qa/turn-wave.cjs').read_bytes()
    for engine, name in [('chromium', 'apk.html'), ('webkit', 'ipa.html')]:
        check((base / name).read_bytes() == page, 'extracted page mismatch ' + name)
        verify_injection(page, probe, (base / 'wave-first' / (engine + '.html')).read_bytes())
    return sha


def project(insets, row, col, viewport=(844, 844)):
    left, top, right, bottom = insets
    w, h = viewport[0]-left-right, viewport[1]-top-bottom
    # Select exact equality at each breakpoint without rounding the ratio.
    if 100*w < 69*h:
        mode, width, height, x0, y0 = 'tall', 1216, 1940, 116, 822
    elif 100*w < 108*h:
        mode, width, height, x0, y0 = 'square', 1216, 1230, 116, 458
    else:
        mode, width, height, x0, y0 = 'wide', 1440, 864, 340, 166
    scale = min(w/width, h/height)
    x = left + (w-width*scale)/2 + (x0+112*col+56)*scale
    y = top + (h-height*scale)/2 + (y0+118*row+59)*scale
    return mode, [left, top, w, h], [math.floor(x+.5), math.floor(y+.5)]


def numeric(values):
    return all(type(v) in (int, float) and math.isfinite(v) for v in values)


def integers(values):
    return all(type(v) is int for v in values)


def counts(item):
    values = item['expected'], item['visible'], item['missing']
    check(integers(values), 'non-integer composite count')
    return values


def ink(label, composite, safe, dpr=DPR):
    x, y, xx, yy = label['bounds']
    left, top, width, height = safe
    check(numeric([x, y, xx, yy, label['gapCss']]) and x < xx and y < yy
          and all(abs(v*dpr % 1 - .5) < 1e-6 for v in (x, y, xx, yy)), 'invalid glyph bounds')
    gap = min(x-left, y-top, left+width-xx, top+height-yy)
    check(gap > 0 and abs(label['gapCss']-gap) <= .00501, 'safe gap')
    capacity = (1 + round((xx-x)*dpr)) * (1 + round((yy-y)*dpr))
    expected, visible, missing = counts(composite)
    check(integers([label['painted'], label['covered']]) and label['covered'] == 0
          and 0 < label['painted'] == expected == visible <= capacity and missing == 0,
          'canvas or composite coverage mismatch')
    return gap, visible


def mask_check(mask, reference):
    check(len(mask) == 3, 'mask length')
    for i, (item, other) in enumerate(zip(mask, reference)):
        expected, visible, missing = counts(item)
        check(expected == other['expected'], 'mask reference')
        if i == 0:
            # visible counts absolute ink > 24, missing counts contrast error > 4.
            # A changed pixel can still be visible, so these are not complements.
            check(0 < visible < expected and 0 < missing < expected, 'partial mask undetected')
        else:
            check(visible == expected and missing == 0, 'mask spillover')


def validate(record, engine, sha):
    check(record['sha256'] == sha and record['engine'] == engine and record['complete'] is True
          and record['errors'] == [] and record['viewport'] == [844, 844] and record['dpr'] == DPR,
          'wave capture header')
    rows = record['rows']
    check(len(rows) == len(CASES), 'missing first tap')
    previous = project(INITIAL, 0, 0)[0]
    gap, total = math.inf, 0
    for row, (insets, ticks, r, c) in zip(rows, CASES):
        a = row['data']
        mode, safe, point = project(insets, r, c)
        check(numeric(row['insets']) and row['insets'] == insets
              and integers([row['ticks'], row['row'], row['col'], *row['point']])
              and (row['ticks'], row['row'], row['col'], row['point']) == (ticks, r, c, point),
              'wrong scenario or projected point')
        check(numeric(a['safe']) and a['safe'] == safe and a['previous'] == previous
              and a['actual'] == mode and type(a['repaints']) is int and a['repaints'] == 1,
              'synchronous layout')
        previous = mode
        tap = a['tap']
        check(tap['trusted'] is True and tap['primary'] is True and tap['type'] == 'touch'
              and a['cells'] == [[r, c]] and integers(a['cells'][0]) and a['pick'] is None
              and a['panel'] == '', 'first touch')
        wave = 4 if ticks >= 246 else 3
        check(integers([a['wave'], a['index']]) and (a['wave'], a['index']) == (wave, wave+59)
              and a['warning'] is (ticks >= 6), 'wave transition')
        countdown = ('末波' if ticks >= 6 else '下一波') + f' 00:{(246-ticks+59)//60:02d}'
        captions = [f'第 {wave} / 4 波', '击退 0 / 97', '最后一波' if wave == 4 else countdown]
        check([v['value'] for v in a['labels']] == captions and len(a['composite']) == 3, 'wave captions')
        for label, comp in zip(a['labels'], a['composite']):
            margin, pixels = ink(label, comp, safe)
            gap, total = min(gap, margin), total+pixels
        if ticks == 246:
            mask_check(record['mask'], a['composite'])
    return gap, total


def audit(base):
    sha = verify_pages(base, ROOT)
    folder = base / 'wave-first'
    lines = ['# 安全区切换当次首触与波次栏复核', '',
             f'根网页、APK 与 IPA 提取页、input、mobile、perf 三组标志均匹配 `{sha}`。'
             '两份采样网页均逐字节匹配原页插入 turn-wave.cjs 中的 probe 函数后的结果。', '',
             '固定 844×844 CSS 像素视口，DPR 为 1.5。捕获受信触摸时改变安全区，'
             '在同一个按下事件内核对布局、一次重绘、种植格及画布文字。'
             '浏览器合成检查发生在事件结束后。', '',
             '| 样本 | 首触 | 字段 | 画布与合成参考像素 | 最小边距 | 半遮对照可见 / 参考 / 差异 |',
             '|---|---:|---:|---:|---:|---:|']
    for engine, name in [('chromium', 'Edge'), ('webkit', 'WebKit')]:
        data = read(folder / (engine + '.json'))
        gap, total = validate(data, engine, sha)
        expected, visible, missing = counts(data['mask'][0])
        with Image.open(folder / (engine + '-final-wave.png')) as image:
            check(image.size == (1266, 1266) and image.format == 'PNG', 'final wave screenshot')
            image.verify()
        lines.append(f'| [{name}]({engine}.json) · [末波]({engine}-final-wave.png) | 8 | 24 | '
                     f'{total} | {gap:.2f} CSS px | {visible} / {expected} / {missing} |')
    lines += ['', '两端各八次触摸均命中预定格。场景包括等宽安全区左右交换，'
              '在宽高比 1.08 和 0.69 两处将安全区宽度分别缩短 0.5 CSS 像素，'
              '以及第 245、246、247 步的末波切换。'
              '正常记录的画布覆盖数和合成差异数均为零。击退数固定为 0 / 97。', '',
              '第 246 步单独遮挡波次编号左半幅后，仅该字段出现差异。'
              '可见计数要求颜色变化大于 24，差异计数要求相对参考的变化偏差大于 4。'
              '同一像素可能同时计入，两者之和无需等于参考数。', '',
              '本次复核仅使用留存的记录和末波截图。合成差分的原始截图对未保留，'
              '无法离线逐像素重建差分。该探针模拟安全区变化，未验证物理旋屏或系统触控。']
    return '\n'.join(lines) + '\n'


if __name__ == '__main__':
    base = Path(sys.argv[1])
    summary = audit(base)
    (base / 'wave-first/summary.md').write_text(summary, encoding='utf-8')
    print(summary)
