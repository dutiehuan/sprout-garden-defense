"""Check new PNGs against the archived event records, without overwriting either."""
import argparse
import hashlib
import json

if __package__:
    from . import wave_first_audit as first, wave_pixels
    from .current_archive import current_archive
else:
    import wave_first_audit as first
    import wave_pixels
    from current_archive import current_archive

check = first.check
SUFFIXES = ('on', 'off', 'reference-on', 'reference-off')


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def match(actual, reference, label):
    # Boolean values in a JSON file must not stand in for integer counts.
    check(json.dumps(actual, sort_keys=True) == json.dumps(reference, sort_keys=True), label)


def paths(folder, items, prefix):
    check(len(items) == 4, 'expected four captures')
    shots = []
    for suffix, item in zip(SUFFIXES, items):
        name = f'{prefix}-{suffix}.png'
        file = folder/name
        check(item['name'] == name and item['sha256'] == digest(file), f'PNG mismatch {name}')
        shots.append(file)
    return shots


def verify_mask(folder, engine, mask, data, reference, normal):
    shots = paths(folder, mask['files'], f'{engine}-246-mask')
    # The DOM blocker is hidden in the reference images. In the actual images
    # it intentionally changes one bounding box, so do not apply _full_mask.
    check(all(digest(a) == digest(b) for a, b in zip(shots[2:], normal[2:])),
          'masked reference differs from unmasked pair')
    result = wave_pixels.compare(shots, data['labels'], first.DPR)
    first.mask_check(result, data['composite'])
    match(mask['result'], result, 'masked PNG measurements')
    match(result, reference, 'original mask differs')
    return result[0]['missing']


def engine_rows(folder, engine, sha):
    original = folder.parent/'wave-first'
    source = original/f'{engine}.json'
    old, record = first.read(source), first.read(folder/source.name)
    check(record['build'] == sha and record['engine'] == engine and record['version'] == old['version']
          and record['source'] == digest(source) and record['page'] == digest(original/f'{engine}.html')
          and record['script'] == digest(first.ROOT/'qa/wave-retained.cjs')
          and record['helper'] == digest(first.ROOT/'qa/turn-wave.cjs') and record['errors'] == [],
          'capture provenance')
    check(len(record['rows']) == len(old['rows']) == len(first.CASES), 'missing tap')
    rows = []
    for row, ref in zip(record['rows'], old['rows']):
        ticks, data = ref['ticks'], row['data']
        for key in ('ticks', 'insets', 'point', 'data'):
            match(row[key], ref[key], f'{engine} {ticks} {key} changed')
        files = paths(folder, row['files'], f'{engine}-{ticks}')
        counts = wave_pixels.compare(files, data['labels'], first.DPR, viewport=(844, 844))
        match(counts, data['composite'], 'normal PNG measurements')
        masked = None
        if ticks == 246:
            check(digest(files[0]) == digest(original/f'{engine}-final-wave.png'), 'different final wave')
            masked = verify_mask(folder, engine, record['mask'], data, old['mask'], files)
        rows.append(dict(engine=engine, ticks=ticks, wave=data['wave'], files=files,
                         pixels=sum(c['expected'] for c in counts), masked=masked))
    return rows


def audit(base):
    initial = first.audit(base)
    check((base/'wave-first/summary.md').read_text('utf-8-sig') == initial, 'original report mismatch')
    sha = first.read(base/'pair.json')['current']
    folder = base/'wave-retained'
    rows = [r for engine in ('chromium', 'webkit') for r in engine_rows(folder, engine, sha)]
    lines = ['# 安全区变动首触的合成截图复现', '',
             f'本版网页 `{sha}`。[首批记录](../wave-first/summary.md)仅保存末波显示截图，'
             '本次对同一批探针页重新发送 16 次浏览器受信触摸，留存新的截图对。'
             '采用原浏览器版本、844×844 CSS 像素视口、DPR 1.5、固定战斗时钟和静音设置。', '',
             '按下事件捕获阶段切换安全区。每次的布局、重绘、命中格、波次、出怪索引和三项文字记录均与首批一致。'
             '随后截取显示与擦除两图，再隐藏画布外的页面元素截取同组参考图。'
             '两端第 246 步显示图与首批末波图片逐字节相同。', '',
             '| 记录 | 步 | 波 | 参考像素 | 实际 | 参考 | 半遮反例差异像素 |',
             '|---|---|---|---|---|---|---|']
    for row in rows:
        engine = row['engine']
        links = [f'[{title}]({path.name})' for path, title in zip(row['files'], ('显示', '擦除')*2)]
        mask = f"[{row['masked']}]({engine}-246-mask-on.png)" if row['masked'] else '—'
        lines.append(f"| [{engine}]({engine}.json) | {row['ticks']} | {row['wave']} | {row['pixels']} | "
                     f"{links[0]} · {links[1]} | {links[2]} · {links[3]} | {mask} |")
    total = sum(r['pixels'] for r in rows)
    lines += ['', f'已核对 64 张正常图和 8 张反例图的 SHA-256。正常图的 48 个字段共 {total} 个参考像素，'
              '合成差异超限数为零，参考图与实际图的文字边界均与记录吻合。'
              'RGB 任一通道变化超过 24 计入文字，实际与参考的带符号差分相差超过 4 计为超限。'
              '第 246 步遮住波数左半幅时，仅波数字段出现差异，隐藏遮挡层的参考图与正常参考图一致。', '',
              '合成图来自按下事件结束后的复现，未恢复首批缺失的截图。'
              '探针模拟安全区变化，未验证真实设备的旋屏、易读性或系统手势。', '']
    return '\n'.join(lines)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('archive', nargs='?', default='')
    parser.add_argument('--write', action='store_true')
    args = parser.parse_args()
    base = current_archive(override=args.archive)
    result = audit(base)
    report = base/'wave-retained/summary.md'
    if args.write and not report.exists():
        with report.open('x', encoding='utf8') as stream:
            stream.write(result)
    check(report.read_text('utf-8-sig') == result, 'retained report mismatch')
    print('Verified 16 replayed taps, 64 normal screenshots and 8 controls')
