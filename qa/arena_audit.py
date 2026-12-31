"""Recheck archived touch streams, screenshots and wave records without a browser."""
import hashlib
import json
import math
import os
import sys
from pathlib import Path

from PIL import Image, ImageChops

if __package__:
    from .current_archive import current_archive
else:
    from current_archive import current_archive


ROOT = Path(__file__).resolve().parents[1]
DAMAGE = {'陨星坠落': 30, '冰晶风暴': 24, '暗影冲击': 27}
TURNS = [
    (390, 844, [0, 47, 0, 34], 0, 0, 0, 'tall'),
    (844, 390, [47, 0, 0, 21], 6, 4, 8, 'wide'),
    (844, 390, [0, 0, 47, 21], 7, 0, 8, 'wide'),
    (635, 600, [12, 15, 29, 35], 66, 4, 0, 'wide'),
    (635, 600, [12.5, 15, 29, 35], 126, 2, 4, 'square'),
    (467, 675, [15.5, 25, 20, 25], 186, 4, 8, 'square'),
    (467, 675, [16, 25, 20, 25], 245, 0, 0, 'tall'),
    (320, 480, [0, 24, 0, 24], 246, 4, 0, 'square'),
    (568, 320, [0, 0, 24, 18], 247, 1, 7, 'wide'),
    (390, 844, [0, 47, 0, 34], 307, 3, 8, 'tall'),
]


def check(condition, message):
    if not condition:
        raise ValueError(message)


def archive():
    return current_archive(override=os.environ.get('ARENA_ARCHIVE'))


def verify_groups(base, sha, groups):
    jobs = (base / 'tasks.log').read_text(encoding='utf-8-sig').splitlines()
    for group in groups:
        marker = (base / (group + '.done')).read_text(encoding='utf-8-sig').strip().lower()
        results = [row for row in jobs if row.split()[:1] == [group]]
        check(marker == sha and results == [group + ' 0'], 'stale group ' + group)


def contacts(events, groups, simultaneous, cancel_first=False):
    """Pair by active pointer ID. WebKit may reuse the same ID after pointerup."""
    expected = []
    for index, seats in enumerate(groups):
        end = 'pointercancel' if simultaneous and index == 0 and cancel_first else 'pointerup'
        if simultaneous:
            expected.extend([('pointerdown', str(i)) for i in seats] + [(end, None)] * len(seats))
        else:
            for i in seats:
                expected.extend([('pointerdown', str(i)), (end, None)])
    events = [e for e in events if e['type'] != 'click']
    check(len(events) == len(expected), 'event count')
    active = set()
    for event, (kind, seat) in zip(events, expected):
        check(event['type'] == kind and event['trusted'] is True, 'touch sequence')
        pointer = event['id']
        if seat is not None:
            check(event['seat'] == seat, 'wrong seat')
            check(pointer not in active, 'duplicate active pointer')
            active.add(pointer)
        else:
            check(pointer in active, 'unpaired release')
            active.remove(pointer)
        check(event.get('active', len(active)) == len(active), 'active pointer count')
    check(not active, 'stuck pointer')
    return len(events) // 2


def pixels(original, hidden, restored):
    def diff(image):
        check(image.size == original.size, 'mismatched screenshot bounds')
        r, g, b = ImageChops.difference(original, image).split()
        return ImageChops.lighter(ImageChops.lighter(r, g), b).point(lambda x: 255 if x >= 20 else 0)

    drift = diff(restored)
    visible = ImageChops.subtract(diff(hidden), drift)
    changed, unstable = visible.histogram()[255], drift.histogram()[255]
    rows = sum(visible.getprojection()[1])
    check(changed > original.width * original.height * .05 and rows > original.height * .4, 'boss invisible')
    check(unstable < changed * .1, 'background drift')
    return dict(width=original.width, height=original.height, changed=changed, drift=unstable, rows=rows)


def coverage(folder, data, simultaneous):
    frames = data['frames']
    check(data['passed'] is True and not data['errors'], 'coverage result')
    check([f['name'] for f in frames] == ['start', 'patrol', 'one-row', 'two-rows', 'five-press',
                                         'landscape', 'split', 'pre-impact', 'impact'], 'compact frames')
    for f in frames:
        check(not f['issues'] and f['fullscreen'] is simultaneous and len(f['seats']) == 4, f['name'])
        check(f['avatar']['bottom'] <= min(p['top'] for p in f['seats']), 'boss overlaps answers')
    for f, height, rows in zip(frames[2:4], [399, 400], [1, 2]):
        check(f['viewport'] == [321, height] and len({p['top'] for p in f['seats']}) == rows, 'row switch')
        check(f['warning'] == '冰晶风暴' and all(p['targeted'] for p in f['seats']), 'charge')
    centers = [f['avatar']['x'] + f['avatar']['width'] / 2 for f in frames[:2]]
    distance = abs(centers[1] - centers[0])
    check(distance > 40, 'no patrol')
    check([f['boss'] for f in frames[6:]] == [3416, 3208, 3208], 'duplicate damage')
    check([p['locked'] for p in frames[6]['seats']] == [0, 3, 0, 3], 'split lock')
    check([p['score'] for p in frames[8]['seats']] == [726, 0, 726, 0], 'score')
    check(all(a['hp'] - b['hp'] == 24 for a, b in zip(frames[7]['seats'], frames[8]['seats'])), 'ice damage')
    count = contacts(data['events'], [[0, 0, 1, 2, 3], [2, 0]], simultaneous, True)
    check([e['choice'] for e in data['events'] if e['type'] == 'pointerdown'] == list('1101211'), 'choice')
    check(len(data['pixels']) == 2, 'missing control')
    for result, stage, frame in zip(data['pixels'], ['patrol', 'charge'], [frames[1], frames[3]]):
        images = []
        for suffix in ['', '-hidden', '-restored']:
            with Image.open(folder / f"{data['engine']}-{stage}{suffix}.png") as image:
                images.append(image.convert('RGB'))
        check(images[0].size == tuple(math.ceil(frame['avatar'][k]) for k in ('width', 'height')), 'clip')
        check(result == dict(name=stage, **pixels(*images)), 'stale pixel counts')
    return count, distance, frames[3]['avatar']['height']


# qa/arena-rotation.cjs steps only the battle clock. A release, resize, and
# the next press can all share a timestamp, so keep their order explicit.
ROTATION_STEPS = [
    ('start', 0), ('patrol', 1400), ('windup', 8720), ('first-press', 8720),
    ('flight', 8910), ('portrait', 8910), ('split-lock', 9170), ('descent', 9470),
    ('release-first', 9470), ('second-press', 9470), ('landscape', 9470),
    ('before-impact', 9999), ('impact', 10040), ('rotated-impact', 10040),
    ('ready', 10230), ('release-second', 10230), ('third-press', 10230),
    ('release-third', 10230), ('last-hit', 10690), ('wide', 10690),
    ('three-press', 10690), ('three-portrait', 10690), ('three-hit', 11150),
    ('three-release', 11150),
]
ROTATION_SIZES = {
    'start': [844, 390], 'portrait': [390, 844], 'landscape': [844, 390],
    'rotated-impact': [390, 401], 'wide': [851, 390], 'three-portrait': [393, 852],
}


def rotation_battle(case):
    """Replay each seat, including the different hit and feedback deadlines."""
    count, answer, skill = case['count'], case['answer'], case['skill']
    steps = ROTATION_STEPS if count == 4 else ROTATION_STEPS[:-4]
    check([f['name'] for f in case['frames']] == [name for name, _ in steps], 'rotation order')
    players = [dict(hp=[180, 180], score=0, streak=0, right=-1, wrong=-1, locked=0, target=False)
               for _ in range(count)]
    boss = 900 * count
    # The first two rounds reverse correct/wrong seats. All active seats
    # answer correctly on the last two presses, reaching up to three in a row.
    hit_points, correct, answered, unlock = ([0] * count for _ in range(4))
    pending = {}
    viewport = ROTATION_SIZES['start']
    for (name, now), frame in zip(steps, case['frames']):
        viewport = ROTATION_SIZES.get(name, viewport)
        check(frame['viewport'] == viewport and type(frame['crystalX']) in (int, float)
              and 0 < frame['crystalX'] < viewport[0],
              f'rotation viewport {name}')
        charge = 8600 <= now < 9450
        check(frame['warning'] == (skill if charge else '')
              and type(frame['alpha']) is int and int(charge) <= frame['alpha'] <= 255,
              f'rotation warning {name}')
        if name == 'windup':
            players[int(case['rng'] * count)]['hp'][0] -= 18
        for seat, player in enumerate(players):
            player['target'] = charge
            if name == 'impact':
                player['hp'][0] -= DAMAGE[skill]
            if seat in pending and pending[seat][0] <= now:
                _, damage, bonus = pending.pop(seat)
                boss -= damage
                hit_points[seat] += damage + bonus
            if now >= unlock[seat]:
                player.update(right=-1, wrong=-1, locked=0)
            idle = name == 'three-press' and seat + 1 == case.get('idleSeat')
            if name.endswith('-press') and not idle:
                good = (seat % 2 == 0 if name == 'first-press' else
                        seat % 2 == 1 if name == 'second-press' else True)
                answered[seat] += 1
                correct[seat] += good
                streak = player['streak'] + 1 if good else 0
                player.update(right=answer, wrong=-1 if good else (answer + 1) % 3, locked=3, streak=streak)
                unlock[seat] = now + (420 if good else 730)
                if good:
                    hp, cap = player['hp']
                    heal = 18 + 3 * streak
                    if hp == cap:
                        cap += heal
                    player['hp'] = [min(cap, hp + heal), cap]
                    # Streak three uses the 2.1x special with a 25% bonus.
                    damage, bonus = (244, 61) if streak == 3 else (80 + 12 * streak, 10 * streak)
                    pending[seat] = (now + 380, damage, bonus)
            if answered[seat]:
                accuracy = math.floor(100 * correct[seat] / answered[seat] + .5)
                player['score'] = hit_points[seat] + 5 * accuracy
            actual = frame['players'][seat]
            check(actual == player and actual['target'] is charge
                  and all(type(actual[k]) is int for k in ('right', 'wrong', 'streak', 'score', 'locked'))
                  and all(type(n) is int for n in actual['hp']), f'rotation {name} P{seat+1}')
        check(type(frame['boss']) is int and frame['boss'] == boss, f'rotation boss {name}')


def rotations(cases, simultaneous):
    check([c['skill'] for c in cases] == list(DAMAGE), 'skill inventory')
    touches = turns = 0
    scenarios = [(4, 2, .1, 2), (2, None, .41, 1), (4, 3, .83, 0)]
    for case, (count, idle, rng, answer) in zip(cases, scenarios):
        check(case['passed'] is True and not case['errors'] and type(case['count']) is int
              and case['count'] == count, 'skill result')
        check(case['fullscreen'] is simultaneous and case['rng'] == rng and type(case['answer']) is int
              and case['answer'] == answer and case['damage'] == DAMAGE[case['skill']], 'rotation scenario')
        check(case.get('idleSeat') == idle, 'idle seat')
        groups = [range(count)] * 3
        if idle:
            groups.append([i for i in range(count) if i + 1 != idle])
        touches += contacts(case['contacts'], groups, simultaneous)
        frames = case['frames']
        index = {f['name']: f for f in frames}
        check(len(index) == len(frames) == (24 if idle else 20), 'rotation frames')
        check(abs(index['start']['crystalX'] - index['patrol']['crystalX']) > 40, 'patrol')
        for f in frames:
            check(not f['issues'] and f['fullscreen'] is simultaneous and len(f['players']) == count, f['name'])
            check(22 <= f['avatarHeight'] <= f['height'] < f['viewport'][1], 'arena height')
        rotation_battle(case)
        for a, b in zip(frames, frames[1:]):
            rotated = a['viewport'] != b['viewport']
            turns += rotated
            if rotated or 'release' in b['name']:
                check(all(a[k] == b[k] for k in ['players', 'boss', 'warning', 'alpha']), 'state changed on turn or release')
        for a, b in zip(index['before-impact']['players'], index['impact']['players']):
            hp, maximum = a['hp']
            check(b['hp'] == [hp - DAMAGE[case['skill']], maximum], 'wrong skill damage')
        if idle:
            check(all(f['players'][idle - 1] == index['wide']['players'][idle - 1] for f in frames[-4:]), 'idle seat changed')
    check(turns == 14, 'rotation count')
    return touches, turns


def held_layout(samples):
    # Test fixture in arena-followup/held.cjs. Bounds apply to the usable grid,
    # not a presumed 50/50 split of the entire device.
    wide = 852, 393, 47, 21, 4
    small = 321, 400, 0, 34, 2
    tall = 393, 852, 0, 34, 2
    square = 457, 460, 0, 34, 2
    sizes = [wide]*3 + [small]*3 + [tall]*2 + [wide]*2 + [square] + [small]*2 + [wide]*4
    for s, (w, h, side, bottom, columns) in zip(samples, sizes):
        check((s['width'], s['height']) == (w, h) and 0 < s['x'] < w, 'held viewport')
        check(22 <= s['bossHeight'] <= s['arenaHeight'] < h and len(s['targets']) == 4,
              'held geometry')
        width = (w - 2 * side) / columns
        height = (h - bottom - s['arenaHeight']) / (4 // columns)
        for seat, point in enumerate(s['targets']):
            left = side + (seat % columns) * width
            top = s['arenaHeight'] + (seat // columns) * height
            check(type(point['id']) is int and point['id'] == seat + 1
                  and left < point['x'] < left + width and top < point['y'] < top + height,
                  'target outside expected seat')
    check(abs(samples[1]['x'] - samples[0]['x']) > 14, 'held patrol')


def held_timeline(samples, trace, simultaneous):
    raw = trace['inputs']
    for rows in (samples, raw, trace['skills']):
        times = [row['time'] for row in rows]
        check(all(type(t) is int and t >= 0 for t in times) and times == sorted(times), 'held time')
    events = [e for e in raw if e['type'] != 'click']
    touches = contacts(events, [range(4)] * 3, simultaneous)
    check(trace['peak'] == max(e['active'] for e in events) == (4 if simultaneous else 1),
          'held peak')
    # Timestamps share one rounded performance clock. The first Edge release
    # follows the rotation, while WebKit finishes four separate taps beforehand.
    for start, before in ((0, 1), (8, 4), (16, 14)):
        batch = events[start:start+8]
        end = before + 1
        check(samples[before]['time'] <= batch[0]['time']
              and all(e['time'] <= samples[end]['time'] for e in batch if e['type'] == 'pointerdown'),
              'held press window')
        if start == 0 and simultaneous:
            check(batch[3]['time'] < samples[3]['time'] < batch[4]['time']
                  and batch[-1]['time'] <= samples[4]['time'], 'hold across rotation')
        else:
            check(batch[-1]['time'] <= samples[end]['time'], 'held release window')
    return touches


def held(data, simultaneous):
    samples = data['samples']
    check(data['ok'] is True and not data['errors'] and len(samples) == 17, 'held result')
    held_layout(samples)
    touches = held_timeline(samples, data['events'], simultaneous)
    skills = data['events']['skills']
    check(len(skills) == 4, 'expected two skill warnings and launches')
    for i, s in enumerate(samples):
        check(not s['problems'] and s['fullscreen'] is simultaneous and s['checkedPoints'] == 60, 'screen checks')
        rounds = sum(i >= k for k in (4, 6, 16))
        check(s['feedback'] == (4 if i in (2, 3, 5, 15) else 0)
              and s['replacements'] == [rounds]*4, 'replacement count')
        check(len(s['hp']) == 4 and all(type(hp) is int and hp > 0 for hp in s['hp']), 'held health')
        if i not in (0, 2, 5, 9, 14, 15):
            check(samples[i-1]['hp'] == s['hp'], 'health changed outside answer or impact')
        if i not in (7, 8, 12, 13):
            check(s['warning'] == '' and s['targeted'] == 0, 'unexpected warning')
    for i, n, (on, off) in [(7, 1, skills[:2]), (12, 4, skills[2:])]:
        a, b, c = samples[i:i+3]
        check(a['warning'] == '暗影弹' if n == 1 else a['warning'] in DAMAGE, 'skill name')
        check(a['targeted'] == b['targeted'] == n and c['targeted'] == 0, 'skill targets')
        check(a['warning'] == b['warning'] and a['hp'] == b['hp'], 'skill interrupted')
        check(samples[i-1]['time'] <= on['time'] <= a['time'] <= b['time'] <= off['time'] <= c['time']
              and on['visible'] is True and on['text'] == a['warning'] and on['targets'] == n
              and off['text'] == '' and off['targets'] == 0
              and all(event[k] == frame[k] for event, frame in [(on, a), (off, b)]
                      for k in ('width', 'height', 'hp')), 'skill observation')
        loss = sorted(x - y for x, y in zip(b['hp'], c['hp']))
        check(loss == ([0, 0, 0, 18] if n == 1 else [DAMAGE[a['warning']]] * 4), 'skill loss')
    return touches


def wave(data, dpr):
    check(data['complete'] is True and not data['errors'] and data['dpr'] == dpr, 'wave result')
    check(len(data['rows']) == len(TURNS), 'turn count')
    last_draws = ink = 0
    gap = math.inf
    for row, expected in zip(data['rows'], TURNS):
        width, height, insets, tick, r, c, mode = expected
        check(tuple(row[k] for k in ('width', 'height', 'insets', 'ticks', 'row', 'col', 'actual')) == expected,
              'viewport or cell mismatch')
        l, t, right, bottom = insets
        check(row['safe'] == [l, t, width-l-right, height-t-bottom] and row['draws'] > last_draws, 'stale paint')
        last_draws = row['draws']
        check(row['tap'] == dict(trusted=True, type='touch', primary=True) and row['cells'] == [[r, c]]
              and row['pick'] is None and not row['panel'], 'first touch')
        check((row['wave'], row['index']) == ((3, 62) if tick < 246 else (4, 63)), 'wave change')
        check(row['warning'] is (tick >= 6) and abs(row['until'] - (246-tick)/60) < 1e-8, 'wave clock')
        caption = '下一波 00:05' if tick == 0 else f'末波 00:0{math.ceil((246-tick)/60)}' if tick < 246 else '最后一波'
        check([v['value'] for v in row['labels']] == [f"第 {row['wave']} / 4 波", '击退 0 / 97', caption], 'captions')
        check(len(row['composite']) == len(row['visiblePixels']) == 3, 'glyph count')
        for label, comp, visible in zip(row['labels'], row['composite'], row['visiblePixels']):
            x, y, xx, yy = label['bounds']
            margin = min(x-l, y-t, width-right-xx, height-bottom-yy)
            check(x < xx and y < yy and margin > 0 and abs(label['gapCss']-margin) <= .00501, 'glyph bounds')
            check(label['painted'] > 0 and label['covered'] == 0 and comp['missing'] == 0
                  and comp['visible'] == comp['expected'] == visible > 0, 'glyph occluded')
            ink += visible
            gap = min(gap, margin)
    check(data['domControl'] == [0, 0, 0] and data['control'][2]['painted'] == data['control'][2]['covered'] > 0,
          'full mask control')
    partial = data['partialControl']
    check([p['expected'] for p in partial] == data['rows'][0]['visiblePixels'], 'mask reference')
    check(partial[0]['missing'] > 0 and 0 < partial[0]['visible'] < partial[0]['expected']
          and all(p['missing'] == 0 and p['expected'] == p['visible'] for p in partial[1:]), 'half mask control')
    return gap, ink


def interruption(data, simultaneous):
    """Verify the saved interrupted volley independently of the browser assertions."""
    rows = data['observations']
    check(data['complete'] is True and data['errors'] == [] and data['fullscreen'] is simultaneous,
          'interruption result')
    check([r['stage'] for r in rows] == ['charge', 'hidden', 'rotated while hidden',
          'visible but paused', 'resume', 'impact', 'first answers after impact', 'settled'],
          'missing lifecycle observation')
    for i, r in enumerate(rows):
        paused = 1 <= i <= 3
        check(r['hidden'] is (i in (1, 2)) and r['paused'] is paused
              and r['fullscreen'] is simultaneous, 'lifecycle order')
        check(r['viewport'] == ([844, 390] if i < 2 else [390, 844]) and r['bossInside']
              and (not r['status']['warning'] or r['warningInside']), 'rotation or warning')
        check(r['visible'] == (0 if paused else 12) and len(r['points']) == 4
              and all(p['hit'] is not paused and r['arenaHeight'] < p['y'] < r['viewport'][1]
                      and 0 < p['x'] < r['viewport'][0] for p in r['points']), 'answer bounds')
        check(r['swaps'] == [int(i >= 5) + int(i == 7)] * 4, 'question count')
        locked = i in (1, 2, 3, 4, 6)
        check(r['status']['feedback'] == (4 if locked else 0)
              and r['status']['locked'] == (12 if locked else 0), 'input lock')
    state = rows[1]['status']
    check(state['warning'] == rows[0]['status']['warning'] and state['warning'] in DAMAGE
          and state['targeted'] == 4 and all(r['status'] == state for r in rows[2:5]),
          'changed paused battle')
    impact = rows[5]['status']
    check(not impact['warning'] and not impact['targeted'] and len(state['hp']) == len(impact['hp']) == 4
          and [a-b for a, b in zip(state['hp'], impact['hp'])] == [DAMAGE[state['warning']]] * 4,
          'skill damage after resume')
    if simultaneous:
        check(all(len(r['contexts']) == 1 and r['contexts'][0]['state'] ==
                  ('suspended' if r['hidden'] else 'running') for r in rows)
              and rows[1]['contexts'] == rows[2]['contexts']
              and rows[-1]['contexts'][0]['time'] > rows[2]['contexts'][0]['time'], 'audio clock')
    # Exclude the pause panel's resume tap. Pointer IDs may be reused after release.
    events = [e for e in rows[-1]['inputs'] if 'seat' in e]
    count = contacts(events, [range(4), range(4)], simultaneous, cancel_first=True)
    return state['warning'], count


def validate_record(data, engine, sha, name):
    check(data['engine'] == engine and data.get('sha', data.get('sha256')) == sha, 'wrong build or engine ' + name)
    return data


def audit(base):
    sha = hashlib.sha256((ROOT / '萌芽保卫战.html').read_bytes()).hexdigest()
    def read(name):
        return json.loads((base / name).read_text('utf-8-sig'))

    check(read('pair.json')['current'] == sha, 'stale archive')
    verify_groups(base, sha, ['arena', 'input', 'mobile'])
    lines = ['# 多人触控与波次栏离线复核', '', f'当前网页和两份安装包提取页的 SHA-256 均为 `{sha}`。',
             '', '仅核对已有桌面浏览器采样。Edge 使用全屏 API 模拟多点，WebKit 逐席点按。', '']
    for engine, package in [('chromium', 'apk.html'), ('webkit', 'ipa.html')]:
        check(hashlib.sha256((base / package).read_bytes()).hexdigest() == sha, 'stale ' + package)
        def record(name):
            return validate_record(read(name), engine, sha, name)
        simultaneous = engine == 'chromium'
        compact = record(f'arena-coverage/{engine}.json')
        live = record(f'arena-followup/{engine}.json')
        check(compact['file'] == live['packageHTML'] == package, 'package mismatch')
        n, distance, height = coverage(base / 'arena-coverage', compact, simultaneous)
        m, turns = rotations(record(f'arena-followup/rotation/{engine}.json')['cases'], simultaneous)
        h = held(live, simultaneous)
        patrol_start, patrol_end = live['samples'][:2]
        shift = abs(patrol_end['x'] - patrol_start['x'])
        compact_y = min(p['y'] for p in live['samples'][3]['targets'])
        area = live['samples'][12]['warning']
        patrol, charge = compact['pixels']
        lines += [f'## {engine}', '',
                  f'[短屏切换](../arena-coverage/{engine}.json)复核 {n} 次按下。首领中心水平位移 {distance:.2f} CSS 像素。'
                  f'321×400 时首领高度 {height:.2f} CSS 像素。重复点击同一选项只计算一次，冰晶风暴每席扣 24 点。',
                  '', f'从显隐及恢复截图复算，[巡逻](../arena-coverage/{engine}-patrol.png)变化 {patrol["changed"]} 像素，'
                  f'[紧凑蓄力](../arena-coverage/{engine}-charge.png)变化 {charge["changed"]} 像素。'
                  f'恢复后分别有 {patrol["drift"]} 和 {charge["drift"]} 个像素变化。尺寸是否足够辨识仍待真人判断。',
                  '', f'[固定时钟](../arena-followup/rotation/{engine}.json)三种群攻共 {turns} 次视口变化和 {m} 次按下。'
                  f'[浏览器时钟](../arena-followup/{engine}.json)共 {h} 次按下，17 帧各检查 60 个命中点。'
                  f'共核对 {m+h+n} 组触点的按下和结束事件。', '',
                  f'在浏览器时钟记录中，开场巡逻位移 {shift:.2f} CSS 像素。暗影弹与{area}的预警、'
                  f'转向、发射和受击顺序与按席生命值一致。暗影弹仅一席扣 18 点，群攻每席扣 {DAMAGE[area]} 点。'
                  f'三轮按下、松手与四席换题次数相符。321×400 视口的四个预定触点均在各自答题区，'
                  f'最靠上的纵坐标为 {compact_y:.2f} CSS 像素，高于屏幕中线。上下区随布局变化。', '']
        for dpr in [1.25, 3]:
            name = f'wave-release/{engine}-{dpr}.json'
            margin, ink = wave(record(name), dpr)
            lines += [f'- [DPR {dpr}](../{name}) 的 10 次首触命中预期格，30 个字段共 {ink} 个参考像素无缺失，'
                      f'最小安全区边距 {margin:g} CSS 像素。']
        if (base / 'interruption').is_dir():
            item = record(f'interruption/{engine}.json')
            check(item['name'] == package, 'interruption package')
            skill, n = interruption(item, simultaneous)
            audio = ('Edge 四指取消后音频时钟停止，回到前台继续推进。' if simultaneous
                     else 'WebKit 逐席点按，本机未验证原生音频。')
            lines += ['', f'[群攻中断与恢复](../interruption/{engine}.json) 使用浏览器时钟和安装包提取页。'
                      f'在四席答题后模拟隐藏并旋转到竖屏，等待 1.6 秒后回到前台，战斗仍暂停。'
                      f'继续后{skill}每席扣 {DAMAGE[skill]} 点，前后共 {n} 次按下，每席恰好换题两次。'
                      f'{audio}[暂停画面](../interruption/{engine}-paused.png)']
        lines.append('')
    return '\n'.join(lines)


if __name__ == '__main__':
    folder = Path(sys.argv[1])
    summary = audit(folder)
    output = folder / 'arena-audit'
    output.mkdir(exist_ok=True)
    (output / 'summary.md').write_text(summary, encoding='utf-8')
    print(summary)
