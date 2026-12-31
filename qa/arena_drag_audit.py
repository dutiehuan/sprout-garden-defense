"""Replay the fixed-clock arena-drag.cjs evidence offline, including pointer capture."""
import hashlib
import json
import math
import sys
from pathlib import Path
from zipfile import ZipFile

from PIL import Image

if __package__:
    from .arena_audit import ROOT, check, validate_record, verify_groups
else:
    from arena_audit import ROOT, check, validate_record, verify_groups


PACKAGES = {'chromium': ('apk', 'assets/public/index.html'),
            'webkit': ('ipa', 'Payload/App.app/public/index.html')}
# Each contact goes through three different seats. WebKit dragged only the first path.
PATHS = (
    (((0, 1), (1, 0), (2, 0)), ((3, 0), (2, 1), (1, 1))),
    (((2, 1), (0, 0), (3, 2)), ((1, 2), (3, 1), (0, 1))),
)
PHASES = ('down', 'before-reflow', 'reflow', 'replaced', 'after-reflow', 'released')
LABELS = ['start', 'patrol', 'charge'] + [f'{name}-{p}' for name in ('threshold', 'portrait')
                                         for p in PHASES] + ['fresh']


def read(path):
    return json.loads(path.read_text(encoding='utf-8-sig'))


def verify_pages(base, root):
    page = (root / '萌芽保卫战.html').read_bytes()
    sha = hashlib.sha256(page).hexdigest()
    pair = read(base / 'pair.json')
    check(pair['current'] == sha and pair['bytes'] == len(page), 'stale archive')
    verify_groups(base, sha, ['arena', 'input', 'mobile'])
    for ext, entry in PACKAGES.values():
        check((base / (ext + '.html')).read_bytes() == page, 'stale extracted ' + ext)
        archives = list((root / 'dist/mobile').glob('*.' + ext))
        check(len(archives) == 1, 'ambiguous package ' + ext)
        with ZipFile(archives[0]) as archive:
            check(archive.namelist().count(entry) == 1 and archive.read(entry) == page,
                  'embedded page mismatch ' + ext)
    return sha


def number(value):
    return type(value) in (int, float) and math.isfinite(value)


def layout(frames, edge):
    check([f['label'] for f in frames] == LABELS, 'missing or reordered frame')
    for i, frame in enumerate(frames):
        w, h, rows = (552, 460, 2) if i < 5 else (553, 460, 1) if i < 11 else (390, 844, 2)
        check(frame['size'] == [w, h] and type(frame['rows']) is int and frame['rows'] == rows
              and frame['fullscreen'] is edge and frame['covered'] is True and frame['bossInside'] is True
              and number(frame['x']) and 0 <= frame['x'] < w, 'arena layout ' + frame['label'])
        seats = frame['seats']
        check(len(seats) == 4 and all(len(s['points']) == 3 for s in seats), 'answer count')
        columns = 4 // rows
        for j, seat in enumerate(seats):
            points = seat['points']
            column = j % columns
            check(all(number(p['x']) and column * w / columns < p['x'] < (column + 1) * w / columns
                      and number(p['y']) and 0 < p['y'] < h for p in points), 'answer column')
            check(points[0]['y'] < points[1]['y'] < points[2]['y'], 'answer order')
            if j >= columns:
                check(seats[j-columns]['points'][-1]['y'] < points[0]['y'], 'overlapping rows')
    distance = abs(frames[1]['x'] - frames[0]['x'])
    check(distance > 40, 'missing patrol')
    return distance


def battle(frames, edge):
    # Model this short run. Correct answers heal on down. Damage and combo
    # points settle later, separately from unlocking a replaced button.
    hp, streak, swaps, score = [180]*4, [0]*4, [0]*4, [0]*4
    boss = 3600
    for i, frame in enumerate(frames):
        winner = 0 if i < 9 else 2
        if i == 2:
            hp[1] -= 18
        if i in (3, 9):
            streak[winner] = 1
            hp[winner] += 21
            score[winner] = 500
        if i in (6, 12):
            boss -= 92
            score[winner] += 92 + 10
            swaps[winner] += 1
            if edge:
                swaps[3-winner] += 1
        if i == 12:
            hp = [v - 24 for v in hp]
        if i == 15:
            for j in range(4):
                streak[j] += 1
                swaps[j] += 1
                hp[j] += 18 + 3*streak[j]
                hit = 80 + 12*streak[j]
                boss -= hit
                # P2 and P4 previously answered incorrectly only in the two-touch run.
                accuracy_points = 250 if edge and j in (1, 3) else 500
                score[j] = (score[j] or accuracy_points) + hit + 10*streak[j]
        charge = 2 <= i <= 5
        check(type(frame['boss']) is int and frame['boss'] == boss and type(frame['targets']) is int
              and (frame['warning'], frame['targets']) == (('冰晶风暴', 4) if charge else ('', 0)),
              'boss state ' + frame['label'])
        active = {}
        if 3 <= i <= 5 or 9 <= i <= 11:
            paths = PATHS[int(i >= 9)]
            active = dict(p[0] for p in (paths if edge else paths[:1]))
        for j, seat in enumerate(frame['seats']):
            expected = dict(hp=hp[j], score=score[j], streak=streak[j], swaps=swaps[j],
                            locked=3 if j in active else 0, right=1 if j in active else -1,
                            wrong=active[j] if j in active and active[j] != 1 else -1)
            for key, value in expected.items():
                check(type(seat[key]) is int and seat[key] == value,
                      f'{frame["label"]} P{j+1} {key}')


def replay(events, frames, edge):
    """Pair active IDs by phase, allowing reversed move/up order and ID reuse."""
    cursor = 0
    counts = dict(presses=0, moves=0, captures=0, clicks=0)

    def take(kind, device):
        nonlocal cursor
        check(cursor < len(events), 'missing ' + kind)
        event = events[cursor]
        cursor += 1
        check(event['type'] == kind and event['trusted'] is True and event['kind'] == device
              and type(event['id']) is int, 'input sequence ' + kind)
        return event

    def hit(event, frame, button, target=None):
        seat, choice = button
        anchor = frames[frame]['seats'][seat]['points'][choice]
        for key, pair in [('under', button), ('target', target if target is not None else button)]:
            check(event[key] == list(pair) and all(type(x) is int for x in event[key]), 'wrong ' + key)
        # The archived WebKit events truncate CSS coordinates to integers.
        check(all(number(event[k]) and abs(event[k] - anchor[k]) < (1e-4 if edge else 1)
                  for k in ('x', 'y')), 'event center mismatch')

    def batch(paths, frame, drag):
        device = 'touch' if edge or not drag else 'mouse'
        active = {}
        for path in paths:
            event = take('pointerdown', device)
            check(event['id'] not in active, 'duplicate active pointer')
            active[event['id']] = path
            hit(event, frame, path[0])
            counts['presses'] += 1
        if drag:
            for phase, offset in [(1, 1), (2, 4)]:
                remaining = active.copy()
                for _ in paths:
                    event = take('pointermove', device)
                    check(event['id'] in remaining, 'missing or duplicate drag')
                    path = remaining.pop(event['id'])
                    captured = edge and phase == 1
                    hit(event, frame + offset, path[phase], path[0] if captured else None)
                    counts['moves'] += 1
                    counts['captures'] += int(captured)
        for _ in paths:
            event = take('pointerup', device)
            check(event['id'] in active, 'unpaired release')
            path = active.pop(event['id'])
            hit(event, frame + (5 if drag else 0), path[-1])
        if not edge and not drag:
            hit(take('click', 'mouse'), frame, path[0])
            counts['clicks'] += 1

    for paths, frame in zip(PATHS, (2, 8)):
        batch(paths if edge else paths[:1], frame, True)
    taps = [((i, 1),) for i in range(4)]
    for paths in ([taps] if edge else [[p] for p in taps]):
        batch(paths, 14, False)
    check(cursor == len(events), 'unexpected extra event')
    return counts


def validate(data, engine, sha):
    validate_record(data, engine, sha, 'arena-next')
    edge = engine == 'chromium'
    check(data['complete'] is True and data['errors'] == [] and 'failure' not in data
          and data['name'] == PACKAGES[engine][0] + '.html' and data['fullscreen'] is edge
          and data['drag'] == ('two simultaneous touches' if edge else 'one mouse'), 'drag result')
    frames = data['frames']
    distance = layout(frames, edge)
    battle(frames, edge)
    return dict(replay(data['events'], frames, edge), distance=distance, frames=len(frames),
                earliest=min(p['y'] for s in frames[0]['seats'] for p in s['points']))


def audit(base):
    sha = verify_pages(base, ROOT)
    folder = base / 'arena-next'
    lines = ['# 四人战场跨区拖动复核', '',
             f'网页、两份安装包内页、提取页和 arena、input、mobile 三组完成标志均匹配 `{sha}`。',
             '', '按原始事件逐一核对触点编号、输入类型、命中坐标和按钮归属。'
             '固定战斗时钟，浏览器负责布局与输入。每端 16 个采样状态，每次检查 12 个选项中心。',
             '', '| 环境 | 受信按下与抬起配对 | 移动 | 移动时目标仍在原席 | 兼容点击 | 巡逻左缘位移 | 552×460 首选项中心高度 |',
             '|---|---:|---:|---:|---:|---:|---:|']
    for engine, name in [('chromium', 'Edge 全屏'), ('webkit', 'WebKit 视口')]:
        row = validate(read(folder / (engine + '.json')), engine, sha)
        with Image.open(folder / (engine + '-fresh.png')) as image:
            check(image.size == (780, 1688) and image.format == 'PNG', 'final screenshot size')
            image.verify()
        lines.append(f'| [{name}]({engine}.json) · [末帧]({engine}-fresh.png) | {row["presses"]} | '
                     f'{row["moves"]} | {row["captures"]} | {row["clicks"]} | {row["distance"]:.2f} CSS px | '
                     f'{row["earliest"]:.2f} CSS px |')
    lines += ['', 'Edge 双指同时按下，一席答对、一席答错。按住后跨席滑动，换题后在第三席抬起。两轮分别经历 '
              '552×460 → 553×460 的两行转一行，以及 553×460 → 390×844 的一行转两行。'
              '首段移动时事件仍发给按下的按钮，坐标下方已是另一席。两次抬起前后均未额外换题或计分。'
              '随后四指同时作答，各席再换题一次。WebKit 两轮用单鼠标拖动，随后逐席触摸，'
              '四次兼容点击未造成重复计分。', '',
              '冰晶风暴蓄力标记四席，跨过首次布局切换后消失。第二轮换题前后各席生命值均减少 24。'
              '首领生命值依次为 3600、3508、3416、3024。', '',
              '上下区随布局变化。552×460 时首个选项中心的纵坐标见表，屏幕中线在距顶部 230 CSS px 处。'
              '记录中的上下区相接，首领位于上区，不能据此判为固定五五分屏。'
              '本项无真机、真实时间帧率或 WebKit 同时多指结论。']
    return '\n'.join(lines) + '\n'


if __name__ == '__main__':
    base = Path(sys.argv[1])
    summary = audit(base)
    (base / 'arena-next/summary.md').write_text(summary, encoding='utf-8')
    print(summary)
