"""Validate and pin the 3.2.0 R2 evidence. No browser or mobile build is started."""
import argparse
from hashlib import sha256
import json
from pathlib import Path
import re
import struct
import subprocess
from tempfile import TemporaryDirectory
from zipfile import ZipFile

from rc_inventory import audit
from rc_revision import PAGE, RC, ROOT, PIN
from rc_suite import digest, require, OLD, ENGINES


def read(path):
    return json.loads(path.read_bytes())


def apk_parts(path):
    """Account for every byte without assuming the source of an alignment gap."""
    raw = path.read_bytes()
    with ZipFile(path) as z:
        require(z.testzip() is None, 'APK entry CRC')
        entries = sorted(z.infolist(), key=lambda f: f.header_offset)
        require(len(entries) == len(set(z.namelist())), 'duplicate APK entry')
        result = dict(web=0, dex=0, other=0, localHeaders=0, gaps=0,
                      beforeDirectory=0, directoryAndFooter=len(raw)-z.start_dir)
        end = 0
        for item in entries:
            start = item.header_offset
            require(start >= end and raw[start:start+4] == b'PK\x03\x04', 'APK entry offset')
            require(not item.flag_bits & 8, 'unexpected ZIP data descriptor')
            length, extra = struct.unpack_from('<HH', raw, start+26)
            header = 30+length+extra
            result['localHeaders'] += header
            result['gaps'] += start-end
            end = start+header+item.compress_size
            category = ('web' if item.filename == 'assets/public/index.html' else
                        'dex' if item.filename.endswith('.dex') else 'other')
            result[category] += item.compress_size
        result['beforeDirectory'] = z.start_dir-end
        require(end <= z.start_dir and sum(result.values()) == len(raw), 'APK size decomposition')
    return result


def sizes():
    data = read(RC/'checks/size.json')
    require((data['prior'], data['version']) == ('3.1.0', '3.2.0'), 'version')
    for kind in ('html', 'apk', 'ipa'):
        for side, pin in [('before', digest(OLD)), ('after', PIN)]:
            entry = data[side][kind]
            file = ROOT/entry['path']
            require(digest(file) == entry['sha256'] and file.stat().st_size == entry['bytes'], 'size manifest')
            require(entry.get('entrySha256',entry['sha256']) == pin, 'wrong package entry')
            if side == 'after' and kind != 'html':
                require(digest(RC/'release/dist'/file.name) == entry['sha256'], 'archive differs')
        a, b = (data[side][kind]['bytes'] for side in ('before', 'after'))
        require(data['delta'][kind] == dict(bytes=b-a, percent=round((b-a)*100/a,4)), 'size delta')
    a,b = (apk_parts(ROOT/data[side]['apk']['path']) for side in ('before','after'))
    return dict(delta=data['delta'], apkDelta={k:b[k]-a[k] for k in a})


def textures(data, control):
    require(data['build'] == PIN and data['script'] == digest(ROOT/'qa/rc-textures.cjs'), 'texture probe')
    require([(r['name'],r['kind']) for r in data['runs']] ==
            [(e,k) for e in ENGINES for k in ('negative','release')], 'texture runs')
    for row in data['runs']:
        negative = row['kind'] == 'negative'
        require(row['build'] == (control if negative else PIN) and row['errors'] == [], 'texture page')
        require(row['names'] == ['plant-sunflower','plant-peashooter','plant-snowpea'], 'icon mapping')
        require(row['changes'] == ([0,0,0] if negative else [3,0,3]), 'late texture invalidation')
        require([f['stage'] for f in row['frames']] == ['baseline','lost','late-event','event-only'],
                'missing texture stage')
        for i, f in enumerate(row['frames']):
            blank = negative and i > 0
            require(f['cells'] == 45 and (f['matching'],f['distinct']) == ((0,1) if blank else (45,3)),
                    'cell identity')
            require(len(f['ink']) == 3 and (f['minInk'] == 0 and not any(f['ink']) if blank else
                    0 < f['minInk'] <= min(f['ink']) and len(set(f['ink'])) == 3), 'transparent icon')


def tap_count(log, expected):
    ids = [int(n) for n in re.findall(r'^ok (\d+) - ', log, re.M)]
    require(ids == list(range(1,expected+1)) and not re.search(r'^not ok ',log,re.M), 'TAP sequence')
    for label,n in [('tests',expected),('pass',expected),('fail',0),('skipped',0),('cancelled',0)]:
        require(re.findall(r'^# '+label+r' (\d+)$',log,re.M) == [str(n)], 'TAP '+label)
    return expected


def check():
    require(digest(PAGE) == digest(ROOT/PAGE.name) == PIN, 'release pin')
    with TemporaryDirectory() as folder:
        page = Path(folder)/PAGE.name
        subprocess.run(['node','scripts/build.cjs','--out',page],cwd=ROOT,check=True,stdout=subprocess.PIPE)
        require(digest(page) == PIN, 'source build drift')
    jobs = audit(RC, [])
    require(jobs == read(RC/'inventory/summary.json') and jobs['failed'] == [] and jobs['build'] == PIN
            and jobs['jobs'] == 43 and jobs['partial'] == ['mix-webkit'], 'suite status')
    for e in ENGINES:
        report = read(RC/f'suite-main/panel-{e}/panels.json')
        require(len(report['views']) == 2 and all(v['skills'] == dict(art=4,cells=45,distinct=3,match=True)
                for v in report['views']), 'panel transition')
    probe = read(RC/'textures/summary.json')
    first = RC.parent/'rc320/release'/PAGE.name
    textures(probe, digest(first))
    source = (ROOT/'qa/rc-textures.cjs').read_text('utf8')
    body = source[source.index('function install(){'):source.index('async function run(){')].rstrip()
    marker = 'reset(profile.last,profile.deck);'
    for row in probe['runs']:
        page = first if row['kind']=='negative' else PAGE
        expected = page.read_text('utf8').replace(marker, '('+body+')();'+marker)
        file = RC/'textures'/f"{row['name']}-{row['kind']}.html"
        require(digest(file) == row['fixture'] == sha256(expected.encode()).hexdigest(), 'texture fixture')
    counts = {}
    for name,n in [('unit.tap',173),('arena-tests.tap',22)]:
        counts[name] = tap_count((RC/'checks'/name).read_text('utf-8-sig'),n)
    for name,n in [('qa-review.log',48),('qa-perf.log',5),('qa-focus.log',10),('qa-acceptance.log',6)]:
        log = (RC/'checks'/name).read_text('utf8')
        require(len(re.findall(r'^test_\w+ .* \.\.\. ok$',log,re.M))==n and
                re.search(r'Ran '+str(n)+r' tests in [\d.]+s\s+OK\s*\Z',log),name)
        counts[name] = n
    art = read(RC/'art-review/summary.json')
    require(art['build'] == PIN and art['samples'] == 80 and art['blankPerEngine'] == 24 and
            art['packages'] == jobs['packages'], 'art provenance')
    require(digest(RC/'art-review'/art['kit']['name']) == art['kit']['sha256'], 'art kit')
    board = read(RC/'art-board/summary.json')
    require(board['build'] == PIN and all(digest(RC/'art-board'/k) == v for k,v in board['output'].items()),
            'comparison board')
    windows = read(RC/'checks/windows-verified.json')
    count = len(read(RC/'checks/windows-before.json'))
    require(count > 0 and windows == dict(checked=count,unchanged=count,changed=0,missing=0),
            'windows changed')
    require(read(RC/'arena-final/review.json')['pageHash'] == read(RC/'focus-review/summary.json')['build']
            == read(RC/'wave-review/summary.json')['candidate']['build'] == PIN, 'mixed summaries')
    perf = read(RC/'perf/summary.json')
    require((perf['previous'],perf['current'],perf['windows'],perf['frames'],perf['intervals']) ==
            (digest(OLD),PIN,144,8640,8496), 'performance windows')
    # Pin inputs, result summaries, and the exact archive for offline review.
    files = [ROOT/'scripts/build.cjs',ROOT/'package.json',ROOT/'tests/engine.test.cjs',ROOT/'tests/units.test.cjs',
             RC/'arena-final/review.json',RC/'inventory/summary.json',RC/'art-board/overview.png',
             RC/'art/review.html',RC/'art-review/icons.log',RC/'checks/size.json',RC/'checks/android.log',
             RC/'checks/mobile.log',RC/'checks/ios-tests.log',RC/'checks/windows-verified.json']
    files += [RC/'checks'/name for name in counts]
    files += [RC/'checks'/name for name in ['audio-test.log','pcm/audit.json','art.log','windows-before.json']]
    files += [RC/'mobile/jvm-focus.log',RC/'arena-final/review.md',RC/'art-board/summary.md']
    files += [RC/d/'summary.md' for d in ['wave-review','focus-review','perf','tail']]
    files += list((RC/'art-review').glob('*.zip'))
    files += [RC/d/'summary.json' for d in ['textures','art-board','art-review','wave-review','focus-review','perf','tail']]
    files += list((ROOT/'qa').glob('rc*.*'))+list((ROOT/'qa').glob('check_rc*.py'))
    files += [p for p in (ROOT/'src').rglob('*') if p.suffix in ('.js','.html','.css','.webp')]
    return dict(build=PIN, packages=jobs['packages'], jobs=jobs['jobs'], partial=jobs['partial'],
                size=sizes(), tests=counts, humanReview=False, deviceTested=False,
                files={p.relative_to(ROOT).as_posix():digest(p) for p in sorted(files)})


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--write',action='store_true')
    opts = parser.parse_args()
    results = check()
    target = RC/'acceptance.json'
    if opts.write and not target.exists():
        with target.open('x', encoding='utf8') as out:
            json.dump(results,out,indent=2,ensure_ascii=False)
            out.write('\n')
    require(results == read(target),'stored results changed')
    print(PIN, results['jobs'], 'jobs, partial', results['partial'], len(results['files']), 'inputs and reports')
    print(results['size'])
