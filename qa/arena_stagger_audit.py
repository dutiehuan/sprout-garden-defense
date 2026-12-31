"""Reconstruct staggered contacts and scoreboard changes from arena-stagger.cjs."""
import hashlib
import sys
from pathlib import Path

if __package__:
    from .arena_audit import check, ROOT
    from .arena_drag_audit import number, read, verify_pages
else:
    from arena_audit import check, ROOT
    from arena_drag_audit import number, read, verify_pages


# Fixed-clock samples. Presses map a frame to (touch identifier, seat, choice).
TIMES = [0, 1500, 8700, 8700, 8800, 8800, 8900, 8900, 8930, 8930, 8950, 8950, 8950, 8950,
         9150, 9150, 9150, 9200, 9200, 9420, 9570, 9570, 9630, 9630, 10030, 10080, 10080, 10080, 10080]
DOWN = {3: (1, 0, 1), 5: (2, 1, 0), 7: (3, 2, 1), 9: (4, 3, 1),
        12: (3, 1, 1), 16: (3, 0, 1), 23: (2, 1, 1)}
UP = {11: 3, 13: 3, 18: 2, 21: 1, 26: 4, 27: 3, 28: 2}


def layout(frames):
    sizes = {}
    for i, f in enumerate(frames):
        w, h, rows = (844, 390, 1) if i < 15 else (390, 844, 2)
        check(f['size'] == [w, h] and f['rows'] == rows and type(f['rows']) is int
              and f['fullscreen'] is f['covered'] is f['bossInside'] is True, 'viewport')
        upper, lower, avatar, warning = (f[k] for k in ('upper', 'lower', 'avatar', 'warningBox'))
        for box in (upper, lower, avatar, warning):
            check(all(number(box[k]) for k in ('x', 'y', 'left', 'top', 'right', 'bottom', 'width', 'height'))
                  and 0 <= box['x'] == box['left'] < box['right'] <= w
                  and 0 <= box['y'] == box['top'] <= box['bottom'] <= h
                  and abs(box['x'] + box['width'] - box['right']) < .001
                  and abs(box['y'] + box['height'] - box['bottom']) < .001, 'box geometry')
        check(upper['top'] == upper['left'] == lower['left'] == 0
              and upper['width'] == lower['width'] == w and lower['bottom'] == h
              and upper['bottom'] == lower['top'], 'split')
        check(f['x'] == avatar['x'] and avatar['height'] > 40
              and avatar['bottom'] < min(upper['bottom'], h/2), 'boss bounds')
        if f['warning']:
            check(warning['height'] > 0 and warning['bottom'] <= upper['bottom'] and
                  (warning['right'] <= avatar['left'] or warning['left'] >= avatar['right'] or
                   warning['bottom'] <= avatar['top'] or warning['top'] >= avatar['bottom']), 'warning overlaps')
        points = [s['points'] for s in f['seats']]
        check(len(points) == 4 and all(len(p) == 3 for p in points), 'choice count')
        cols = 4 // rows
        for seat, buttons in enumerate(points):
            row, col = divmod(seat, cols)
            start = lower['top'] + row * lower['height']/rows
            check(all(number(p['x']) and number(p['y']) and col*w/cols < p['x'] < (col+1)*w/cols
                      and max(h/2, start) < p['y'] < start + lower['height']/rows for p in buttons)
                  and buttons[0]['y'] < buttons[1]['y'] < buttons[2]['y'], 'answer center')
        # In each orientation, feedback and question replacement must not move the targets.
        check(points == sizes.setdefault(w, points), 'choice drift')
    dx = abs(frames[1]['x'] - frames[0]['x'])
    check(dx > 50, 'patrol')
    return dx


def replay(frames):
    live = {}
    detached = []
    for i, f in enumerate(frames):
        start = i in DOWN
        count = int(start or i in UP)
        check(len(f['pointers']) == len(f['contacts']) == count, 'contact count')
        if not count:
            continue
        p, t = f['pointers'][0], f['contacts'][0]
        check(p['trusted'] is t['trusted'] is True and p['kind'] == 'touch' and type(p['id']) is int
              and p['type'] == ('pointerdown' if start else 'pointerup')
              and t['type'] == ('touchstart' if start else 'touchend'), 'input kind')
        if start:
            key, seat, choice = DOWN[i]
            check(key not in live and all(other[0] != p['id'] for other in live.values()), 'duplicate pointer')
            for hit in (p['target'], p['under']):
                check(hit == [seat, choice] and all(type(k) is int for k in hit), 'wrong target')
            origin = frames[i-1]['seats'][seat]
            point = origin['points'][choice]
            live[key] = (p['id'], seat, point, origin['swaps'])
            connected = True
        else:
            key = UP[i]
            pointer, seat, point, generation = live.pop(key)
            check(p['id'] == pointer, 'release pairing')
            delta = f['seats'][seat]['swaps'] - generation
            connected = delta == 0
            if not connected:
                detached.append(delta)
        check(all(number(p[k]) and abs(p[k]-point[k]) < .001 for k in ('x', 'y')), 'touch coordinates')
        check(t['connected'] is connected and t['changed'] == [key] and t['live'] == sorted(live)
              and all(type(k) is int for k in t['changed'] + t['live']), 'touch lifecycle')
    check(not live and detached == [2, 1, 1, 1], 'old buttons')
    return detached


def battle(frames):
    # Replay a fixed seed. A correct hit lands after 380 ms, separately from
    # the feedback timeout at 420 ms. The second choice is always correct.
    answers = [[] for _ in range(4)]
    for i, (frame, now) in enumerate(zip(frames, TIMES)):
        check(type(frame['now']) is int and frame['now'] == now, 'battle clock')
        if i in DOWN:
            _, seat, choice = DOWN[i]
            history = answers[seat]
            if not history or now >= history[-1][1]:
                history.append((now, now + (420 if choice == 1 else 730), choice))
        charge = 8600 <= now < 9450
        check(type(frame['targets']) is int and (frame['warning'], frame['targets']) ==
              (('冰晶风暴', 4) if charge else ('', 0)), 'skill')
        check(len(frame['questions']) == 4 and all(isinstance(q, str) and q.strip()
                                                    for q in frame['questions']), 'questions')
        boss = 3600
        for seat, history in enumerate(answers):
            hp = 180 - (18 if seat == 1 and now >= 5000 else 0)
            cap = 180
            score = swaps = streak = correct = 0
            wrong = -1
            for start, end, choice in history:
                swaps += now >= end
                if choice == 1:
                    correct += 1
                    streak += 1
                    heal = 18 + 3 * streak
                    if hp == cap:
                        cap += heal
                    hp = min(cap, hp + heal)
                    if now >= start + 380:
                        damage = 80 + 12 * streak
                        score += damage + 10 * streak
                        boss -= damage
                else:
                    streak = 0
                    if now < end:
                        wrong = choice
            locked = swaps < len(history)
            if history:
                score += 500 * correct // len(history)
            if now >= 10000:
                hp -= 24
            expected = dict(hp=hp, score=score, streak=streak, swaps=swaps, locked=3 if locked else 0,
                            right=1 if locked else -1, wrong=wrong)
            for key, value in expected.items():
                v = frame['seats'][seat][key]
                check(type(v) is int and v == value, f'frame {i} P{seat+1} {key}')
            if i:
                prev = frames[i-1]
                changed = frame['questions'][seat] != prev['questions'][seat]
                check(changed == (swaps != prev['seats'][seat]['swaps']), 'question replacement')
        check(type(frame['boss']) is int and frame['boss'] == boss, 'boss damage')


def validate(data, sha):
    check(data['sha'] == sha and data['engine'] == 'chromium' and data['complete'] is True
          and data['errors'] == [] and 'failure' not in data, 'archive metadata')
    for key, name in [('script', 'arena-stagger.cjs'), ('helpers', 'arena-drag.cjs')]:
        check(data[key] == hashlib.sha256((ROOT / 'qa' / name).read_bytes()).hexdigest(), key)
    frames = data['frames']
    check(len(frames) == len(TIMES), 'frame count')
    dx = layout(frames)
    battle(frames)
    return dx, replay(frames)


def audit(base):
    sha = verify_pages(base, ROOT)
    folder = base / 'arena-stagger'
    data = read(folder / 'chromium.json')
    dx, detached = validate(data, sha)
    lines = ['# 错峰四指记录独立复核', '', f'当前 SHA-256 为 {sha}。已核验两份包内页、提取页、'
             '三组标志及任务结果、采样脚本和辅助脚本。[Edge 离线记录](chromium.json)来自 APK 提取页，'
             '使用浏览器全屏、模拟触摸和固定时钟。', '',
             '| 视口 | 上下区分界 | 首领最下缘 | 最上选项中心 | 帧数 |',
             '|---|---:|---:|---:|---:|']
    for part in (data['frames'][:15], data['frames'][15:]):
        w, h = part[0]['size']
        bottom = max(f['avatar']['bottom'] for f in part)
        top = min(p['y'] for f in part for s in f['seats'] for p in s['points'])
        lines.append(f"| {w}×{h} | {part[0]['upper']['bottom']:.2f} | {bottom:.2f} | {top:.2f} | {len(part)} |")
    lines += ['', '纵坐标以 CSS 像素计。这两个视口的全部 348 个选项中心均在屏幕中线以下。'
              f'首领巡逻左缘移动 {dx:.2f} 像素，冰晶风暴预警框与头像没有交叠。其他视口没有固定等分保证。', '',
              f'复原 7 对指针及触摸事件，{len(detached)} 次抬指时原按钮已被替换，第一次跨过两次换题。'
              '逐步复算每席锁定、换题、连对、回复、伤害和分数。P2 的第二次按下发生在锁定期间，'
              '未重复计分。P2 后续答对，命中时反馈仍锁定，50 毫秒后换题。群攻每席扣 24，首领余 3128。', '',
              '[采样场景与截图](summary.md)。本次离线审计未操作真机或验证 WebKit 多指。']
    return '\n'.join(lines) + '\n'


if __name__ == '__main__':
    base = Path(sys.argv[1])
    report = audit(base)
    (base / 'arena-stagger/audit.md').write_text(report, encoding='utf-8')
    print(report)
