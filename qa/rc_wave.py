"""Offline replay audit. Candidate acceptance does not consume any old screenshots."""
import argparse
from hashlib import sha256
from io import BytesIO
import json
from math import ceil, floor
from pathlib import Path
import re

from PIL import Image, ImageChops

ROOT = Path(__file__).resolve().parents[1]
RC = ROOT / '.build/rc320'
OUT = RC / 'wave-review'
HTML = '萌芽保卫战.html'
ENGINES = ('chromium', 'webkit')
SHOTS = ('on', 'off', 'reference-on', 'reference-off')
ROUTES = {'rotated': [7171, 7200, 7230, 9131, 9151, 9190], 'fixed': [1200, 3200, 7180, 7560, 9190]}
ROTATED = {
    7171: [844, 390, [47, 0, 0, 21], [307, 298], [4, 0]],
    7200: [390, 844, [0, 47, 0, 34], [55, 400], [0, 0]],
    7230: [635, 600, [12.5, 15, 29, 35], [114, 352], [2, 0]],
    9131: [467, 675, [16, 25, 20, 25], [127, 347], [1, 1]],
    9151: [568, 320, [0, 0, 24, 18], [198, 244], [4, 1]],
    9190: [320, 480, [0, 24, 0, 24], [45, 214], [0, 0]],
}
PRIME = {'plant-sunflower': .75, 'plant-peashooter': .75, 'plant-snowpea': .75,
         'plant-wallnut': .75, 'plant-cherrybomb': .375, 'zombie-normal': .375, 'zombie-dancer': .375}
HISTORY = RC / 'wave-history'
RELEASE = RC / 'wave-release'


def need(ok, message):
    if not ok:
        raise ValueError(message)


def digest(raw):
    return sha256(raw).hexdigest()


def read(path, expected):
    raw = path.read_bytes()
    need(digest(raw) == expected, f'SHA-256 {path.name}')
    return raw


def capture(folder, kind, scripts, inputs):
    raw = (folder / 'capture.json').read_bytes()
    doc = json.loads(raw)
    need((doc['mode'], doc['dpr']) == (kind, 2), 'capture mode or DPR')
    for field, names in [('scripts', ['qa/rc-wave.cjs', 'qa/turn-wave.cjs', *scripts]), ('inputs', inputs)]:
        need(set(doc[field]) == set(names), field)
        for name in names:
            read(ROOT / name, doc[field][name])
    cases = {c['key']: c for c in doc['cases']}
    need(len(cases) == len(doc['cases']), 'duplicate case')
    return doc, cases, digest(raw)


def segment(name, start, end):
    data = (ROOT / name).read_bytes()
    i = data.index(start)
    return data[i:data.index(end, i)].strip()


def instrumentation():
    probe = segment('qa/turn-wave.cjs', b'function probe() {', b'// Rotate through')
    replay = segment('qa/wave-dense.cjs', b'function replay(campaign)', b'// [state index')
    campaign = segment('tests/battle-render.cjs', b'function campaign(', b'window.fixedBattle=')
    return b'(' + probe + b')();(' + replay + b')(' + campaign + b');'


def candidate_page(doc):
    expected = (RC / 'release/build.sha256').read_text(encoding='utf-8-sig').strip()
    need(doc['build'] == expected == next(iter(doc['inputs'].values())), 'candidate SHA')
    html = read(RC / 'release' / HTML, expected)
    read(ROOT / HTML, expected)
    marker = b'reset(profile.last,profile.deck);'
    probe = instrumentation()
    need(html.count(marker) == 1 and digest(probe) == doc['injection'], 'injection')
    reconstructed = html.replace(marker, probe + marker)
    need(doc['pages'] == {'candidate': digest(reconstructed)}, 'candidate instrumentation')
    need((RELEASE / 'candidate.html').read_bytes() == reconstructed, 'unrelated edits to candidate')


def target(row):
    l, t, r, b = row['insets']
    w, h = row['width'] - l - r, row['height'] - t - b
    tall, vertical = w*100 < 69*h, w*100 < 108*h
    width, height = (1216 if vertical else 1440), (1940 if tall else 1230 if vertical else 864)
    scale = min(w/width, h/height)
    i, j = row['cell']
    x = l + w/2 + ((116 if vertical else 340) + 112*(j + .5) - width/2)*scale
    y = t + h/2 + ((822 if tall else 458 if vertical else 166) + 118*(i + .5) - height/2)*scale
    return [l, t, w, h], 'tall' if tall else 'square' if vertical else 'wide', [floor(x+.5), floor(y+.5)]


def check_row(row):
    data, before = row['data'], row['before']
    need((data['safe'], data['actual'], row['point']) == target(row), 'first-touch projection')
    need(data['tap'] == {'trusted': True, 'type': 'touch', 'primary': True}, 'untrusted input')
    need((data['repaints'], data['panel'], data['pick']) == (1, '', None), 'first paint')
    plants = before['plants'].copy()
    time, count = before['state'][:2]
    need(time*60 == row['frame'] and len(plants) == count and plants.count(row['cell']) == 1, 'replay')
    plants.remove(row['cell'])
    need(plants == data['cells'], 'shovel target')
    # Level 50 has four waves spaced 43 seconds apart. "remaining" counts
    # down to the last wave, whereas early labels count down to the next one.
    kills, wave = before['state'][6:8]
    need(wave == min(4, floor(time/43)+1) == data['wave'] and before['warning'] == data['warning']
         and before['remaining'] == ceil(129-time), 'wave clock')
    seconds = ceil(43*wave-time)
    countdown = ('末波 ' if before['warning'] else '下一波 ') + f'{seconds//60:02}:{seconds%60:02}'
    expected = [f'第 {wave} / 4 波', f'击退 {kills} / 97', '最后一波' if wave == 4 else countdown]
    need([x['value'] for x in data['labels']] == expected, 'wave status')
    l, t, w, h = data['safe']
    for label in data['labels']:
        x, y, right, bottom = label['bounds']
        gap = min(x-l, y-t, l+w-right, t+h-bottom)
        need(gap == label['gapCss'] and gap > 0 and right > x and bottom > y, 'safe area')
        need(label['covered'] == 0 and label['painted'] > 0, 'canvas occlusion')
    need(data['labels'][1]['bounds'][2] < data['labels'][2]['bounds'][0], 'status overlap')
    return before, data['cells'], data['index']


def composite(images, bounds):
    """Repeat compareComposite in physical pixels, retaining the sign of each channel."""
    x, y, r, b = bounds
    left, top = floor(2*x)-1, floor(2*y)-1
    rect = left, top, left+ceil((r-x)*2)+3, top+ceil((b-y)*2)+3
    buffers = [images[key].crop(rect).tobytes() for key in SHOTS]
    visible = expected = missing = 0
    on, off, ref, erased = buffers
    for i in range(0, len(on), 3):
        reference = [ref[j]-erased[j] for j in range(i, i+3)]
        if max(map(abs, reference)) <= 24:
            continue
        expected += 1
        shown = [on[j]-off[j] for j in range(i, i+3)]
        visible += max(map(abs, shown)) > 24
        missing += max(abs(a-b) for a, b in zip(shown, reference)) > 4
    return dict(expected=expected, visible=visible, missing=missing)


def screenshots(folder, key, row, kinds):
    need(set(row['images']) == set(kinds), 'incomplete image group')
    images = {}
    for name in kinds:
        path = folder / f"{key}-{row['frame']}-{name}.png"
        with Image.open(BytesIO(read(path, row['images'][name]))) as image:
            need(image.format == 'PNG' and image.size == (row['width']*2, row['height']*2), 'dimensions')
            images[name] = image.convert('RGB')
    if kinds == SHOTS:
        data = row['data']
        counts = [composite(images, x['bounds']) for x in data['labels']]
        need(counts == data['composite'], 'compositor counts')
        for label, count in zip(data['labels'], counts):
            need(label['painted'] == count['visible'] == count['expected'] and count['missing'] == 0,
                 'composite occlusion')
    return images


def check_case(folder, case, engine, variant, route, states, treatment='', scales=None):
    key = '-'.join(filter(None, [engine, variant, route, treatment]))
    need((case['key'], case['engine'], case['variant'], case['route'], case['treatment'], case['scales'],
          case['errors']) == (key, engine, variant, route, treatment, scales or {}, []), key)
    need([r['frame'] for r in case['rows']] == ROUTES.get(route, [9190]), 'route')
    for row in case['rows']:
        state = check_row(row)
        n = row['frame']
        need(states.setdefault(n, state) == state, f'inconsistent state {n}')
        need([row[k] for k in ('width', 'height', 'insets', 'point', 'cell')] ==
             ROTATED[n if route == 'rotated' else 9190], 'viewport for ' + key)
        kinds = ('on',) if route == 'solo' else SHOTS if folder == RELEASE or n == 9190 else ()
        images = screenshots(folder, key, row, kinds)
    return images


def identical(a, b):
    need(a.size == b.size and not ImageChops.difference(a, b).getbbox(), 'pixel mismatch')


def candidate():
    doc, cases, sha = capture(RELEASE, 'candidate', ['qa/wave-dense.cjs', 'tests/battle-render.cjs'],
                              [(RC / 'release' / HTML).relative_to(ROOT).as_posix()])
    candidate_page(doc)
    need(set(doc['versions']) == set(ENGINES), 'browsers')
    states, summaries = {}, {}
    for engine in ENGINES:
        images, hashes, rows = [], [], []
        for route in ROUTES:
            case = cases.pop(f'{engine}-candidate-{route}')
            images.append(check_case(RELEASE, case, engine, 'candidate', route, states))
            rows.extend(case['rows'])
            hashes.append(case['rows'][-1]['images'])
        need(hashes[0] == hashes[1], 'frame 9190 PNG hashes')
        need(len(set(hashes[0].values())) == 2, 'unexpected frame 9190 composite variants')
        for k in SHOTS:
            identical(images[0][k], images[1][k])
        labels = [label for row in rows for label in row['data']['labels']]
        bounds = [r['data']['labels'][0]['bounds'] for r in rows]
        summaries[engine] = dict(version=doc['versions'][engine], touches=len(rows), labels=len(labels),
                                 pixels=sum(x['painted'] for x in labels), minGap=min(x['gapCss'] for x in labels),
                                 minHeight=min(b-y+.5 for _, y, _, b in bounds),
                                 finalHeight=bounds[-1][3]-bounds[-1][1]+.5, frame9190=hashes[0])
    need(not cases, 'unexpected release cases')
    end = states[9190][0]['state']
    need((end[1], end[2], end[6]) == (27, 7, 77), 'final battle totals')
    return dict(build=doc['build'], capture=sha, probe=doc['pages']['candidate'], engines=summaries,
                frames={k: v[0]['state'] for k, v in states.items()})


def delta(a, b):
    r, g, blue = ImageChops.difference(a, b).split()
    largest = ImageChops.lighter(r, ImageChops.lighter(g, blue))
    hist = largest.histogram()
    return largest.point([0] + [255]*255), dict(changed=sum(hist[1:]), over24=sum(hist[25:]),
                                                peak=largest.getextrema()[1])


def partition(a, b, interventions):
    """Each independent intervention must match the entire RGB triple on its own support."""
    union = Image.new('L', a.size)
    results = {}
    for name, image in interventions.items():
        mask, metrics = delta(a, image)
        need(metrics['over24'] and not ImageChops.darker(union, mask).getbbox(), 'empty or overlapping mask')
        identical(Image.composite(image, b, mask), b)
        union = ImageChops.lighter(union, mask)
        results[name] = metrics
    identical(union, delta(a, b)[0])
    return results


def history():
    if __package__:
        from .readability import wave_residual as old
    else:
        from readability import wave_residual as old
    # This branch alone checks the earlier experiment. No historic frames or
    # pinned page hashes enter the independent acceptance function above.
    doc, cases, sha = capture(HISTORY, 'history', [], ['.build/sprout-1855/wave-dense/chromium.html',
                                                     '.build/sprout-readability/wave/probe.html'])
    archived, record, probes, _ = old.pictures()
    pages = {key: read(HISTORY / (key+'.html'), val) for key, val in doc['pages'].items()}
    need([digest(pages[x]) for x in ('baseline', 'enlarged')] == probes, 'historic pages')
    drop_label = re.compile(rb'function progress\(\)\{.*?(?=const topIDs=)', re.S)
    need(drop_label.sub(b'', pages['baseline']) == drop_label.sub(b'', pages['enlarged']), 'plaque change')
    direct = b'c.drawImage(image,-width/2,-height,width,height);'
    replacement = segment('qa/rc-wave.cjs', b'if(!image.nativeTexture){', b'`);')
    need(pages['baseline'].count(direct) == 1 and
         pages['baseline'].replace(direct, b'\n   '+replacement) == pages['frozen'], 'native texture change')
    states, photos = {}, {}
    for variant in ('baseline', 'enlarged', 'frozen'):
        for route in ROUTES:
            key = f'chromium-{variant}-{route}'
            photos[variant, route] = check_case(HISTORY, cases.pop(key), 'chromium', variant, route, states)
    need(states[9190][0] == record['before'] and states[9190][1] == record['data']['cells'], 'old state')
    for name in SHOTS:
        left = photos['baseline', 'rotated'][name]
        right = photos['enlarged', 'fixed'][name]
        identical(left, archived[f'chromium-119-{name}.png'][1])
        identical(right, archived[f'chromium-9190-{name}.png'][1])
        identical(photos['frozen', 'rotated'][name], photos['frozen', 'fixed'][name])
        for route in ROUTES:
            need(all(not im.getbbox() for im in old.signed(photos['baseline', route][name],
                                                          photos['enlarged', route][name])), 'outside plaque')
        old.verify_pair(old.signed(left, right), old.signed(left, photos['baseline', 'fixed'][name]))
    treatments = {'empty': {}, 'small': dict.fromkeys(PRIME, .125), 'combined': PRIME}
    treatments.update({name: {name: scale} for name, scale in PRIME.items()})
    solo = {}
    for name, scales in treatments.items():
        case = cases.pop('chromium-baseline-solo-'+name)
        solo[name] = check_case(HISTORY, case, 'chromium', 'baseline', 'solo', states, name, scales)['on']
    need(not cases, 'unknown historic cases')
    fixed = photos['baseline', 'fixed']['on']
    rotated = photos['baseline', 'rotated']['on']
    empty, combined = solo.pop('empty'), solo.pop('combined')
    identical(solo.pop('small'), empty)
    old.verify_pair(old.signed(empty, combined), old.signed(fixed, rotated))
    for a, b in [(empty, fixed), (combined, rotated)]:
        need(all(not im.getbbox() for im in old.signed(a, b)), 'priming residual outside plaque')
        need(delta(a, b)[1] == dict(changed=418, over24=0, peak=4), 'priming residual inside plaque')
    metrics = delta(fixed, rotated)[1]
    need(metrics == dict(changed=21929, over24=237, peak=66), 'old residual')
    return dict(capture=sha, pages=doc['pages'], version=doc['versions']['chromium'], residual=metrics,
                treatments=partition(empty, combined, solo))


def markdown(current, prior=None):
    rows = ['# 波数遮挡与第 9190 帧的绘制顺序',
            '', '## 正式候选独立验收', '',
            f"[3.2.0 发行页](../release/{HTML}) SHA-256 `{current['build']}`。"
            '由发行页和四个采集脚本重建[插桩页](../wave-release/candidate.html)，检查注入区外逐字节一致。'
            '[采集记录](../wave-release/capture.json)含 88 张截图的哈希。', '',
            '| 浏览器 | 首触 | 字段 | 可见参考像素 | 最小安全间距 CSS px | 第 9190 帧波数墨迹高 CSS px |',
            '|---|---:|---:|---:|---:|---:|']
    for name, item in current['engines'].items():
        rows.append(f"| {name} {item['version']} | {item['touches']} | {item['labels']} | {item['pixels']:,} "
                    f"| {item['minGap']} | {item['finalHeight']} |")
    rows += ['', '两端均在 DPR 2 跑旋屏六次、固定尺寸五次。触摸捕获阶段改变安全区，'
             '首触按新安全区重绘一次，只铲去目标格。逐帧核对波数、击退数、倒计时或末波文本。'
             '显示与擦字两次截图各对照隐藏页面其他元素的参考图。任一通道参考差超过 24 计入墨迹，'
             '通道带符号差的偏差超过 4 计为遮挡。画布和页面合成均无超限。'
             '568×320 横屏的波数墨迹最低 7.5 CSS px，仍需真机判断可读性。', '',
             '两条路径在 320×480、第 9190 帧汇合。两端均为 27 株、7 敌、77 击退。各浏览器内部比较四种显隐，'
             '每对整图 PNG 哈希与 RGB 均一致，含木牌内外。四种显隐只产生两种独立图像内容。'
             '这是路径稳定性检验，跨版本图像仍有变化。', '']
    for engine in ENGINES:
        rows.append(' · '.join(f'[{engine} {route}](../wave-release/{engine}-candidate-{route}-9190-on.png)'
                               for route in ROUTES))
    if prior is None:
        rows += ['', '## 离线复核', '',
                 '运行 `python -B -X utf8 qa/rc_revision.py wave` 复算本次候选并比对[摘要](summary.json)。'
                 '本项只读取本次构建、插桩源码和本轮采集文件。', '',
                 '旧版第 9190 帧的[单变量归因实验](../../rc320/wave-review/summary.md#历史归因实验单独统计)'
                 '单列在旧目录。可用 `python -B -X utf8 qa/rc_wave.py --history-only` 单独复核。', '']
        return '\n'.join(rows)
    rows += ['', '## 历史归因实验（单独统计）', '',
             f"Chromium {prior['version']} 的[实验数据](../wave-history/capture.json)复现"
             '[原差异](../../sprout-readability/wave/residual.md)。排除物理像素 [224,478) × [163,211) 的木牌。'
             '相同路径仅变更木牌，框外差异为零。相同旧页改变绘制路径，框外 21,929 点不同，'
             '其中 237 点超过 24，最大 66。各显隐组均与旧截图的有符号差一致。', '',
             '再把视口和战斗帧固定，先在独立画布缩放指定原图。无预热与全部按 0.125 倍预热均重现固定路径的木牌外图像。'
             '按下表逐项干预，差异区域互不相交，合并后逐像素、逐通道精确覆盖旧差异。'
             '七项一起预热能重现旋屏路径的木牌外图像。单帧与多帧对应图的木牌内另有 418 点差异，最大 4。', '',
             '| 原图 | 预热倍数 | 有差异 | 超过 24 | 最大差 |', '|---|---:|---:|---:|---:|']
    for name, v in prior['treatments'].items():
        rows.append(f"| {name} | {PRIME[name]} | {v['changed']:,} | {v['over24']} | {v['peak']} |")
    rows += ['', '唯一改成原尺寸画布纹理的[对照页](../wave-history/frozen.html)在两条路径上整图一致。'
             '可复现的诱因是同一原图先前按不同尺度绘制。战斗随机种子固定为 2751，'
             '实验没有随机打乱绘制顺序，也无法由截图推断浏览器内部缓存策略。', '',
             '## 只读复算', '', '用 `python -B -X utf8 qa/rc_wave.py --candidate-only` 只检查候选。'
             '省略参数会分别检查候选和历史实验，再比对本报告与[摘要](summary.json)。', '']
    return '\n'.join(rows)


def main():
    parser = argparse.ArgumentParser()
    options = parser.add_mutually_exclusive_group()
    options.add_argument('--write', action='store_true')
    options.add_argument('--candidate-only', action='store_true')
    options.add_argument('--history-only', action='store_true')
    args = parser.parse_args()
    if args.history_only:
        prior = history()
        saved = json.loads((HISTORY.parent / 'wave-review/summary.json').read_bytes())
        need(prior == saved['history'], 'stale history')
        print('history', prior['residual'])
        return
    current = candidate()
    print('candidate', current['build'], {k: v['pixels'] for k, v in current['engines'].items()})
    if args.candidate_only:
        return
    # Preserve the original combined report. Revision directories have their
    # own evidence and must be verifiable with no access to the older tree.
    summary = dict(candidate=current)
    if RC == HISTORY.parent:
        summary['history'] = history()
    prior = summary.get('history')
    result = json.dumps(summary, indent=2, ensure_ascii=False)+'\n'
    for name, data in [('summary.json', result), ('summary.md', markdown(current, prior))]:
        path = OUT / name
        if args.write:
            OUT.mkdir(exist_ok=True)
            path.write_bytes(data.encode())
        need(path.read_bytes() == data.encode(), 'stale '+name)
    if prior:
        print('history', prior['residual'])


if __name__ == '__main__':
    main()
