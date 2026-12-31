"""Audit a single candidate's two browser suites without launching any application.

Run with --rc rc320-r2 --write once. Repeat without --write to check the saved
inventory. Append --retry suite-... in chronological order for targeted reruns.
Never borrow a pass from another build or erase an earlier failure.
"""
import argparse
from datetime import datetime
from hashlib import sha256
import json
from pathlib import Path
import re
from zipfile import ZipFile

if __package__:
    from . import rc_suite as suite
else:
    import rc_suite as suite


ROOT, digest, require = suite.ROOT, suite.digest, suite.require
FIXTURES = {'ui': 'test', 'mobile-ui': 'mobile-test', 'mobile-webkit': 'mobile-webkit-test',
            'skill-chromium': 'skills', 'skill-webkit': 'skills'}


def packages(rc, pin):
    result = {}
    dist = rc / 'release/dist'
    if not dist.is_dir():
        dist = ROOT / 'dist/mobile'
    for ext, entry in suite.ENTRY.values():
        archive, = dist.glob('*3.2.0-*.' + ext)
        with ZipFile(archive) as z:
            require(z.namelist().count(entry) == 1 and sha256(z.read(entry)).hexdigest() == pin,
                    'incorrect packaged page in ' + ext)
        result[ext] = digest(archive)
    return result


def fixture(tag, folder, script, html):
    # Rebuild these five test copies in memory. Their logs don't carry a build hash.
    marker = b'reset(profile.last,profile.deck);'
    require(html.count(marker) == 1, 'ambiguous bootstrap marker')
    if tag == 'ui':
        body = script.split(b"original.replace('" + marker + b"',`", 1)[1].split(b'`));', 1)[0]
        body = body.replace(b'\r\n', b'\n')
    else:
        start = script.index(b'function fixtures(){')
        body = b'(' + script[start:script.index(b'\n}', start) + 2] + b')();' + marker
    entry = folder / (FIXTURES[tag] + '.html')
    require(entry.read_bytes() == html.replace(marker, body), tag + ' fixture differs')
    files = [entry]
    if not tag.startswith('skill-'):
        inner = folder / (tag + '.log')
        require('PASS' in inner.read_text('utf8').splitlines()[-1], tag + ' missing PASS')
        files.append(inner)
    return files


def evidence(folder, tag, script, html, pin, old):
    log = folder.with_suffix('.log')
    if tag in FIXTURES:
        return fixture(tag, folder, script, html), None
    if tag.startswith('verify-'):
        row, = json.loads(log.read_bytes())
        require(row['sha256'] == pin and row['engine'] == tag.split('-')[1]
                and row['checks'] == 714 and row['rejectedMasks'] > 0, tag + ' verification')
        return [], None
    report, = folder.glob('*.json')
    data = json.loads(report.read_bytes())
    if tag == 'orientation-acceptance':
        require(len(data) == 77 and all(x['sha256'] == pin for x in data), 'orientation layouts')
        return [report], None
    if tag != 'audio-ui':
        require(data['engine'] == tag.rsplit('-', 1)[1], tag + ' engine')
    require(not data.get('errors'), tag + ' browser errors')
    if tag.startswith(('garden-', 'map-')):
        expected = [old, pin] if tag.startswith('garden-') else [pin, old]
        require([b['sha256'] for b in data['builds']] == expected, tag + ' wrong comparison')
    else:
        require(data['sourceSha256' if tag == 'audio-ui' else 'sha256'] == pin, tag + ' page')
    if tag.startswith('foe-'):
        require(data['previous'] == old, tag + ' wrong control')
    if tag.startswith(('gallery-', 'dense-')):
        dpr = 3 if tag.startswith('dense-') else 2
        require(data['complete'] and data['dpr'] == dpr and len(data['screens']) == 714,
                tag + ' incomplete gallery')
    if tag == 'mix-webkit' and data.get('status') == 'score-only':
        require(data['capabilities']['offline'] is False and set(data['scores']) == {'menu', 'battle'}
                and 'SKIP native mix and effects' in log.read_text('utf8'), 'unexplained audio skip')
        return [report], '仅检查菜单和战斗原始音乐，WebKit 缺少 OfflineAudioContext，未测原生混音和音效'
    if tag == 'audio-ui' or tag.startswith('mix-'):
        require(data.get('passed') is True and 'SKIP ' not in log.read_text('utf8'),
                tag + ' did not pass')
    return [report], None


def audit(rc, retries):
    page = rc / 'release' / suite.NAME
    pin, old = digest(page), digest(suite.OLD)
    require(pin != old and pin == (page.parent / 'build.sha256').read_text('utf-8-sig').strip().lower(),
            'wrong release/build.sha256')
    html = page.read_bytes()
    archives = packages(rc, pin)
    runners = {digest(p) for p in [ROOT/'qa/rc_suite.py', ROOT/'qa/rc_revision.py'] if p.is_file()}
    jobs = suite.plan(rc/'suite-main')
    attempts = {tag: [] for tag in jobs}
    folders = ['suite-main', 'suite-timing', *retries]
    require(len(folders) == len(set(folders)), 'repeated suite directory')
    for index, name in enumerate(folders):
        require(re.fullmatch(r'suite-[A-Za-z0-9_-]+', name), 'invalid suite directory')
        folder = rc / name
        for ext in archives:
            require(digest(folder/(ext+'.html')) == pin, name + ' mixed package extracts')
        paths = sorted(folder.glob('*.json'))
        tags = {p.stem for p in paths}
        require(tags and tags <= jobs.keys(), name + ' empty or unknown suite')
        if index < 2:
            wanted = {k for k,v in jobs.items() if (v[0]=='timing') == (index==1)}
            require(tags == wanted, name + ' unexpected or missing jobs ' + str(sorted(tags ^ wanted)))
        for path in paths:
            tag, row = path.stem, json.loads(path.read_bytes())
            group, args, _ = jobs[tag]
            script, = [Path(x) for x in args if x.startswith('tests/')]
            log = path.with_suffix('.log')
            require((tag, group, pin, script.name, digest(log)) ==
                    (row['tag'], row['group'], row['build'], row['script'], row['log'])
                    and row['runner'] in runners and type(row['status']) is int, name + '/' + tag)
            sources = [ROOT/script, rc/'release'/script, suite.RC/'before/check'/script]
            source = next((p for p in sources if p.is_file() and digest(p) == row['source']), None)
            require(source, tag + ' unknown source hash')
            prior = attempts[tag]
            if prior:
                require(datetime.fromisoformat(prior[-1]['start']) < datetime.fromisoformat(row['start']),
                        tag + ' retries out of order')
            files, limit = [], None
            if row['status'] == 0:
                files, limit = evidence(path.with_suffix(''), tag, source.read_bytes(), html, pin, old)
            prior.append(dict(row, folder=name, record=digest(path), limitation=limit,
                              evidence={p.relative_to(rc).as_posix():digest(p) for p in files}))
    failed = [tag for tag, rows in attempts.items() if rows[-1]['status'] != 0]
    partial = [tag for tag, rows in attempts.items() if rows[-1]['limitation']]
    return dict(build=pin, control=old, packages=archives, jobs=len(jobs),
                exitZero=len(jobs)-len(failed), failed=failed, partial=partial, attempts=attempts)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--rc', default='rc320')
    parser.add_argument('--retry', action='append', default=[])
    parser.add_argument('--write', action='store_true')
    args = parser.parse_args()
    require(re.fullmatch(r'rc320(?:-r\d+)?', args.rc), 'invalid candidate')
    rc = ROOT / '.build' / args.rc
    report = audit(rc, args.retry)
    suffix = ''.join('-' + name for name in args.retry)
    dest = rc / 'inventory' / ('summary' + suffix + '.json')
    if args.write and not dest.exists():
        dest.parent.mkdir(exist_ok=True)
        with dest.open('x', encoding='utf8') as stream:
            json.dump(report, stream, ensure_ascii=False, indent=2)
            stream.write('\n')
    require(report == json.loads(dest.read_bytes()), 'stored suite inventory differs')
    print(args.rc, report['exitZero'], '/', report['jobs'], 'exit 0, failed', report['failed'],
          'partial', report['partial'])
    if report['failed']:
        raise SystemExit(1)


if __name__ == '__main__':
    main()
