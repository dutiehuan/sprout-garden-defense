"""Recheck the six level-50 replay frames per engine, including every saved PNG."""
import hashlib
import math
import sys
from pathlib import Path

if __package__:
    from . import wave_first_audit as first, wave_pixels
else:
    import wave_first_audit as first
    import wave_pixels

check, read, ROOT = first.check, first.read, first.ROOT
CASES = (
    (0, 844, 390, [47, 0, 0, 21], 4, 0),
    (29, 390, 844, [0, 47, 0, 34], 0, 0),
    (59, 635, 600, [12.5, 15, 29, 35], 2, 0),
    (60, 467, 675, [16, 25, 20, 25], 1, 1),
    (80, 568, 320, [0, 0, 24, 18], 4, 1),
    (119, 320, 480, [0, 24, 0, 24], 0, 0),
)
STARTS = [7171, 9131]
DPR = 2


def digest(blob):
    return hashlib.sha256(blob).hexdigest()


def section(source, start, end):
    p = source.index(start)
    return source[p:source.index(end, p)].rstrip()


def provenance(base):
    pair = read(base / 'pair.json')
    page = (ROOT / '萌芽保卫战.html').read_bytes()
    sha = digest(page)
    check(sha == pair['current'] and len(page) == pair['bytes'] and page.count(first.MARK) == 1,
          'build mismatch')
    first.verify_groups(base, sha, ['input', 'mobile', 'perf', 'dense-chromium', 'dense-webkit'])
    sampler = (ROOT / 'tests/battle-render.cjs').read_bytes()
    check(sampler == (base / 'check/tests/battle-render.cjs').read_bytes(), 'sampler changed')
    campaign = section(sampler, b'function campaign(', b'window.fixedBattle=')
    script = (ROOT / 'qa/wave-dense.cjs').read_bytes()
    replay = section(script, b'function replay(', b'// [state index')
    probe = section((ROOT / 'qa/turn-wave.cjs').read_bytes(), b'function probe()', b'// Rotate through')
    injection = b'(' + probe + b')();(' + replay + b')(' + campaign + b');'
    instrumented = page.replace(first.MARK, injection + first.MARK)
    for engine, file in (('chromium', 'apk.html'), ('webkit', 'ipa.html')):
        check((base / file).read_bytes() == page, 'extracted page ' + file)
        check((base / 'wave-dense' / (engine + '.html')).read_bytes() == instrumented,
              'replay page differs from original plus probes')
    return pair, digest(script), digest(instrumented)


def header(engine, data, source, info):
    pair, script, page = info
    builds = [{'name': key, 'sha256': pair[key]} for key in ('previous', 'current')]
    check(data['engine'] == source['engine'] == engine and data['version'] == source['version']
          and data['build'] == pair['current'] and data['script'] == script and data['page'] == page
          and data['complete'] is True and data['errors'] == source['errors'] == []
          and data['dpr'] == source['dpr'] == DPR and len(data['rows']) == len(CASES), 'capture header')
    check(source['builds'] == builds and source['scenario'] == 'crossing'
          and source['mode'] == 'total' and source['scope'] == 'update+render'
          and source['starts'] == STARTS and len(source['states']) == 120, 'timing archive')


def cells(points):
    return all(len(p) == 2 and first.integers(p) and 0 <= p[0] < 5 and 0 <= p[1] < 9
               for p in points) and len(set(map(tuple, points))) == len(points)


def validate(row, case, states):
    i, w, h, insets, r, c = case
    a, before = row['data'], row['before']
    mode, safe, point = first.project(insets, r, c, (w, h))
    previous = first.project([0]*4, r, c, (w, h))[0]
    nums = [row[k] for k in ('index', 'width', 'height', 'row', 'col')]
    check(first.integers(nums + row['point']) and nums == [i, w, h, r, c] and row['point'] == point
          and first.numeric(row['insets']) and row['insets'] == insets, 'scenario or projected point')
    check(a['previous'] == previous and a['actual'] == mode and first.numeric(a['safe'])
          and a['safe'] == safe and type(a['repaints']) is int and a['repaints'] == 1, 'layout')
    frame = STARTS[i//60] + i % 60
    s = before['state']
    check(len(s) == 12 and s == states[i] and s[9] is True and states[i][9] is True
          and first.integers(s[1:9]+s[10:]) and type(s[0]) in (int, float)
          and abs(s[0]-frame/60) < 1e-8, 'state differs from performance replay')
    # Level 50 has 43 s waves, three initial enemies and no escapes here.
    wave, remaining = 3 + int(frame >= 129*60), math.ceil((129*60-frame)/60)
    check(first.integers([before['remaining'], a['wave'], a['index']])
          and a['wave'] == s[7] == wave and a['index']+3 == s[2]+s[6]
          and remaining == before['remaining'] and before['warning'] is a['warning'] is (remaining <= 4),
          'wave timing or spawn count')
    plants = before['plants']
    tap = a['tap']
    check(tap['trusted'] is True and tap['primary'] is True and tap['type'] == 'touch'
          and a['panel'] == '' and a['pick'] is None and len(plants) == s[1] and cells(plants)
          and cells(a['cells']) and [r, c] in plants and a['cells'] == [p for p in plants if p != [r, c]],
          'first touch did not remove precisely one target')
    captions = [f'第 {wave} / 4 波', f'击退 {s[6]} / 97', '最后一波' if wave == 4 else f'下一波 00:{remaining:02}']
    check([v['value'] for v in a['labels']] == captions and len(a['composite']) == 3, 'wave text')
    stats = [first.ink(label, comp, safe, DPR) for label, comp in zip(a['labels'], a['composite'])]
    return frame, min(v[0] for v in stats), sum(v[1] for v in stats)


def screenshots(folder, engine, row):
    paths = []
    check(len(row['files']) == 4, 'four files required')
    for item, suffix in zip(row['files'], ('on', 'off', 'reference-on', 'reference-off')):
        name = f"{engine}-{row['index']}-{suffix}.png"
        path = folder / name
        check(item['name'] == name and digest(path.read_bytes()) == item['sha256'], 'PNG mismatch ' + name)
        paths.append(path)
    a = row['data']
    stats = wave_pixels.compare(paths, a['labels'], DPR, viewport=(row['width'], row['height']))
    check(stats == a['composite'], 'PNG contrast differs from report')
    return paths[0].name


def audit(base):
    info = provenance(base)
    folder = base / 'wave-dense'
    lines = ['# 第 50 关密集战斗的首触与波次栏', '',
             f"网页 SHA-256 `{info[0]['current']}`。按原记录重新拼接采样脚本，核对两份探针页和 5 个分组标志。"
             '两个引擎各重放第 3、4 波的六个状态，触摸前的 12 个状态字段逐个对照'
             '[Edge](../release-chromium/battle.json) 和 [WebKit](../release-webkit/battle.json) 计时原档。', '',
             '| 引擎 | 帧 | 视口 | 布局变化 | 击退 | 特效 | 铲除格（从零起） | 合成参考像素 | 最小边距 CSS px |',
             '|---|---:|---|---|---:|---:|---|---:|---:|']
    total, gap = 0, math.inf
    for engine, name in [('chromium', 'Edge'), ('webkit', 'WebKit')]:
        data = read(folder / (engine + '.json'))
        source = read(base / ('release-' + engine) / 'battle.json')
        header(engine, data, source, info)
        for row, case in zip(data['rows'], CASES):
            frame, margin, pixels = validate(row, case, source['states'])
            shot = screenshots(folder, engine, row)
            total, gap = total + pixels, min(gap, margin)
            i, w, h, _, r, c = case
            a, s = row['data'], source['states'][i]
            lines.append(f"| [{name}]({engine}.json) | [{frame}]({shot}) | {w}×{h} | "
                         f"{a['previous']} → {a['actual']} | {s[6]} | {s[4]} | {r},{c} | {pixels} | {margin:.2f} |")
    lines += ['', f'12 次受信首触各移除目标格一株，安全区切换后均在按下事件内重绘一次。'
              f'48 张 DPR 2 截图的 SHA-256 与记录吻合，36 个字段共 {total} 个参考像素，'
              f'可见数与参考数相同，差分超限数为零。像素中心到安全区边界最小距离 {gap:.2f} CSS px。', '',
              '逐组比对显示与擦除两帧，再对照隐藏其他页面元素的同组截图。'
              'RGB 任一通道变化大于 24 计为文字，按通道比较带符号差分，偏差大于 4 计为超限。'
              '两组的文字外接框都与记录吻合，框外未发现额外变化超过 24 的像素。', '',
              '这是固定战斗时钟、静音、跳过答题暂停的状态重放。截图在事件结束后生成。'
              '这些读数不表示实时帧率，也不能确认小屏上文字易读或物理旋屏无错位。']
    return '\n'.join(lines) + '\n'


if __name__ == '__main__':
    base = Path(sys.argv[1])
    report = audit(base)
    (base / 'wave-dense/summary.md').write_text(report, encoding='utf-8')
    print(report)
