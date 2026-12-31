"""Validate 3.9.0 feature receipts against the release page and raw measurements."""
from hashlib import sha256
from math import ceil, isfinite
from pathlib import Path
import json
import re

from rc390_copy import audit as copy_audit


ROOT = Path(__file__).resolve().parents[1]
D = ROOT / '.build/integration390'
SPECIAL = D / 'special'
ENGINES = ('chromium', 'webkit')


def read(path):
    return json.loads(path.read_text('utf-8-sig'))


def digest(path):
    return sha256(path.read_bytes()).hexdigest()


def check_new(page, base=D / 'new'):
    """Link the three 3.9.0 changes to the actual test, release and output bytes."""
    receipts = {}

    def report(name, script, *args):
        path = base / (name + '.json')
        record = read(path)
        command = ['node', 'tests/' + script + '.cjs', *args]
        assert record['cmd'] == command and record['name'] == name, name
        assert record['code'] == 0 and record['sha256'] == page, name
        assert record['probe'] == digest(ROOT / command[1]), name
        log = path.with_suffix('.log')
        assert record['output'] == digest(log), name
        receipts[name] = digest(path)
        return log.read_text('utf8')

    bank = report('bank-verify', 'question-bank-fixture', '--verify', str(D / 'candidate.html'))
    assert '1812 题，题干差异 0 解析差异 0' in bank
    family = re.search(r'家长题 9000 抽，页面 ([0-9/]+) 源码 ([0-9/]+)', bank)
    assert family and family[1] == family[2]
    hits = list(map(int, family[1].split('/')))
    assert len(hits) == 5 and sum(hits) == 9000 and all(x > y > 0 for x, y in zip(hits, hits[1:]))
    battle = [json.loads(row) for row in report('settings-balance', 'game-settings-balance').splitlines()]
    modes = {'easy': 80, 'normal': 100, 'hard': 115}
    assert len(battle) == 6 and {(r['mode'], r['allowUltimate']) for r in battle} == {
        (mode, allow) for mode in modes for allow in (False, True)}
    assert all(r['total'] == 150 and r['openingWins'] == 15 for r in battle)
    hp = json.loads(report('hp-balance', 'people-defense-boss-hp-balance', '--json'))
    ranks = {'mini': 900, 'final': 1200}
    levels = {'short': 85, 'standard': 100, 'long': 120}
    assert hp['runs'] == 300 and set(hp['profiles']) == {'quiz', 'support', 'fluent'}
    assert len(hp['rows']) == 54 and {(r['count'], r['rank'], r['key'], r['health']) for r in hp['rows']} == {
        (n, rank, mode, health) for n in (2, 3, 4) for rank in ranks for mode in modes for health in levels}
    for row in hp['rows']:
        pct = levels[row['health']]
        raw = ranks[row['rank']] * row['count'] * modes[row['key']] * pct
        assert row['percent'] == pct and row['hp'] == (raw + 5000) // 10000
    engines = {}
    for engine in ENGINES:
        def probe(name, *flags):
            return report(name + '-' + engine, name, engine, *flags)

        scene = probe('game-settings-scene')
        assert '已接入发布页' in scene and '15/30/60 秒首题与第二题' in scene
        match = re.search(engine + r' 战场触控 \{ screens: (\d+), full: (\d+), protectedHits: (\d+), expanded: (\d+) \}', scene)
        assert match, engine
        views, full, protected, expanded = map(int, match.groups())
        assert views >= 24 and full == 2 * views and min(protected, expanded) > 0
        layout = probe('game-settings-layout')
        assert layout.startswith(engine + ' ') and 'sizes: 63, layouts: 434, controls: 4092, min: 44' in layout
        quiz = probe('game-settings-quiz-layout')
        assert quiz.startswith(engine + ' ') and all(s in quiz for s in (
            'integrated: true', 'states: 182', 'minSize: 44', 'errors: 0'))
        boss = probe('people-defense-boss-hp-ui', '--integrated')
        assert engine + ' { integrated: true, cases: 54, frames: 175, errors: [] }' in boss
        engines[engine] = dict(views=views, targets=full, protected=protected, expanded=expanded,
                               layouts=434, controls=4092, quizStates=182, bossCases=54, bossFrames=175)
    return dict(jobs=len(receipts), receipts=receipts, engines=engines, familyHits=hits,
                campaignRuns=sum(r['total'] for r in battle),
                bossRuns=len(hp['rows']) * len(hp['profiles']) * hp['runs'])


def check_callbacks(times, hz, p95, peak, over50, over100=None):
    """Recompute browser callback statistics from each probe's raw timestamps."""
    gaps = sorted(b - a for a, b in zip(times, times[1:]))
    assert gaps and all(isfinite(ms) and ms > 0 for ms in gaps)
    # Some probes round the result to two decimals in JavaScript.
    assert abs(1000 * len(gaps) / (times[-1] - times[0]) - hz) <= 0.005001
    assert abs(gaps[ceil(0.95 * len(gaps)) - 1] - p95) <= 0.005001
    assert abs(gaps[-1] - peak) <= 0.005001
    assert sum(ms > 50 for ms in gaps) == over50
    if over100 is not None:
        assert sum(ms > 100 for ms in gaps) == over100


def receipts(page):
    names = {'swap', 'coop-balance', 'ice-static'}
    for engine in ENGINES:
        names.update(f'{task}-{engine}' for task in (
            'dual-ui', 'dual-layout', 'dual-perf', 'coop-ui', 'coop-layout',
            'coop-arena', 'coop-recovery', 'ice-web', 'ice-mobile', 'hub'))
    results = {}
    for name in sorted(names):
        path = SPECIAL / (name + '.json')
        record = read(path)
        assert record['name'] == name and record['code'] == 0 and record['sha256'] == page, name
        env = record['environment']
        for flag in ('ARENA_DUAL', 'ARENA_SWAP', 'PEOPLE_DEFENSE'):
            assert env[flag + '_REQUIRE_INTEGRATED'] == '1', name
        script = ROOT / next(p for p in record['cmd'] if p.startswith('tests/'))
        assert digest(script) == record['probe'], name
        log = path.with_suffix('.log')
        assert log.stat().st_size > 0, name
        results[name] = dict(receipt=digest(path), log=digest(log), probe=record['probe'])
    return results


def ice(page, engine, target):
    report = read(SPECIAL / f'ice-{target}-{engine}/render.json')
    assert report['engine'] == engine and report['mode'] == '--integrated'
    assert report['sha256'] == page and not report['errors']
    results = report['results']
    assert set(results) == {'large', 'landscape', 'portrait'}
    total = {'intact': 0, 'screenshot': 0}
    for row in results.values():
        for key in ('icon', 'detail', 'battle', 'slot'):
            r = row[key]
            assert r['visible'] and r['mirrored'] and r['inside']
            assert len(r['samples']) == 8
            for metric, pixels in [('intact', 'pixel'), ('screenshot', 'screenPixel')]:
                hits = sum(s[pixels][3] >= 235 and
                           all(abs(a-b) <= 12 for a,b in zip(s[pixels][:3], s['rgb']))
                           for s in r['samples'])
                assert hits == r[metric] and hits >= 7, (target, engine, key, metric)
                total[metric] += hits
    return dict(points=96, **total)


def arena(page, engine):
    hub = read(SPECIAL / f'hub-{engine}.log')
    assert hub['engine'] == engine and hub['source'] == page and hub['version'] == '3.9.0'
    assert hub['integrated'] and not hub['errors']
    assert [r['cleared'] for r in hub['runs']] == [False, True]
    for row in hub['runs']:
        assert row['fixture'] == page and row['saveUnchanged']
        assert {'arena-menu', 'plant-pick', 'arena-dual', 'arena-swap-hall',
                'atlas', 'help', 'boss-picker'} <= set(row['steps'])
    base = ROOT / '.build/arena-dual/integrated' / page[:12] / engine
    ui, layout, perf = [read(base / (n+'.json')) for n in ('ui','layout','perf')]
    for r in (ui, layout, perf):
        assert r['integrated'] and r['fixture'] == r['source'] == page and not r['errors']
    assert ui['passed'] and {r['winner'] for r in ui['rounds']} == {None, 0, 1}
    assert layout['passed'] and len(layout['layouts']) == 110 and layout['minTap'] >= 43.99
    assert all(not r['issues'] for r in layout['layouts'])
    assert {(r['width'], r['height']) for r in perf['runs']} == {(844,390),(390,844)}
    for run in perf['runs']:
        frames = run['records']
        assert len(frames) == run['frames'] and frames[-1]['start'] - frames[0]['start'] >= 3300
        assert run['low'][0] == 8 and run['peak'][1] >= 20 and min(run['peak'][2:]) > 0
        check_callbacks([f['start'] for f in frames], run['hz'], run['gap']['p95'],
                        run['gap']['peak'], run['over50'], run['over100'])
    return dict(hub=len(hub['runs']), layouts=len(layout['layouts']), minTap=layout['minTap'],
                perf=[{k:v for k,v in r.items() if k != 'records'} for r in perf['runs']])


def coop(engine):
    def log(name):
        return (SPECIAL / f'coop-{name}-{engine}.log').read_text('utf8')
    ui = log('ui')
    cases = re.findall(r'^'+engine+r' ([234]) (portrait|landscape) (easy|normal|hard) OK$', ui, re.M)
    assert len(cases) == 6 and {(n,v) for n,v,_ in cases} == {
        (n,v) for n in '234' for v in ('portrait','landscape')}
    assert {level for _,_,level in cases} == {'easy','normal','hard'} and 'errors: []' in ui
    for name, label in [('layout','layouts: 126'), ('arena','battleLayouts: 132')]:
        assert label in log(name) and 'failed: 0' in log(name)
    assert 'moving: 58' in log('recovery') and 'errors: []' in log('recovery')
    return dict(cases=cases, pickerLayouts=126, battleLayouts=132, moving=58)


def check(page):
    copy = copy_audit()
    assert copy['sha256'] == page and copy['version'] == '3.9.0'
    reports = receipts(page)
    swap = read(ROOT / '.build/arena-swap/integrated/check.json')
    assert swap['strict'] and swap['integrated'] and swap['passed']
    assert swap['source'] == swap['fixture'] == page and len(swap['balance']) == 3
    for group in swap['balance']:
        assert len(group['groups']) == 8
        assert all(b > 0 and h > 0 and b+h == 20 for _,b,h in group['groups'])
    bank = (D/'bank-ui.log').read_text('utf8')
    assert bank.count('integrated=true sha256='+page) == 2
    assert bank.count('战斗必杀新题、错答即时存档和重载通过') == 2
    distributions = re.findall(r'新题重启后抽取 36000 次，错 / 新 / 对 1、4、9 次 ([\d /]+)', bank)
    assert len(distributions) == 2
    for row in distributions:
        hits = list(map(int, row.split('/')))
        assert len(hits) == 5 and all(x > y > 0 for x, y in zip(hits, hits[1:]))
    replay = (D/'bank-replay.log').read_text('utf8')
    assert all(f'{k} {n}' in replay for k,n in [('tests',28),('pass',28),('fail',0),('skipped',0)])
    assert all(re.search(r'^\d\d:\d\d:\d\d bank-'+job+' 0$', (D/'progress.log').read_text('utf8'), re.M)
               for job in ('ui','replay'))
    engines = {}
    for engine in ENGINES:
        assert re.search('^'+engine+r' .*横屏状态 3624$', bank, re.M)
        assert engine + ' 18 池正常抽题接口 5880 次，覆盖 1812 题，其中扩充 1116' in bank
        s = swap['engines'][engine]
        assert (s['plants'], s['foes'], s['layouts'], s['pages']) == (58,50,153,1029)
        engines[engine] = dict(arena=arena(page,engine), swap=s, coop=coop(engine), bankStates=3624,
                               ice={t:ice(page,engine,t) for t in ('web','mobile')})
    return dict(jobs=len(reports), receipts=reports, copy=copy, engines=engines,
                balance=swap['balance'], bankReplay=28, bankLog=digest(D/'bank-ui.log'))
