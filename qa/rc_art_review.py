"""Read back the 3.2.0 art evidence without launching browsers or converting assets.

--write creates a portable review kit once. All other invocations are read-only.
"""
import argparse
from base64 import b64decode
from hashlib import sha256
import json
from pathlib import Path
import re
import runpy
from zipfile import ZipFile, ZipInfo

from PIL import Image, ImageStat


ROOT = Path(__file__).resolve().parents[1]
RC = ROOT / '.build/rc320'
ART = RC / 'art'
OUT = RC / 'art-review'
KIT = OUT / '萌芽保卫战-3.2.0-美术签核.zip'
BUILD = 'ad40b2a02eb807b873014851196be022160eb335d85dd78e6959be4df9d85f5c'
MANIFEST = '9fcf5e83f21b1af0452cf077dbadabc0902cca79d4ffc5d330bd1e74322d08b0'
ENGINES = ('chromium', 'webkit')
SCENES = {'bg-garden-day': 'day', 'bg-garden-night': 'night-landscape', 'bg-menu': 'menu',
          'icon-coin': 'reward', 'icon-heart': 'team-icons', 'icon-star': 'team-icons',
          'icon-sun': 'day', 'logo-sprout': 'menu'}
DOCS = {'review.html', 'overview.jpg', 'summary.md', 'audit.json', 'validation.json'}


def require(condition, message):
    if not condition:
        raise ValueError(message)


def digest(path):
    return sha256(path.read_bytes()).hexdigest()


def release():
    entry = '萌芽保卫战.html'
    page = (RC / 'release' / entry).read_bytes()
    require((RC / 'release/build.sha256').read_text('utf-8-sig').strip().lower()
            == BUILD == sha256(page).hexdigest(), 'release pin')
    require(page == (ROOT / entry).read_bytes() == (ROOT / 'mobile/www/index.html').read_bytes(),
            'web copies')
    packages = {}
    sizes = json.loads((RC / 'checks/size.json').read_bytes())['after']
    for ext, local in [('apk', 'assets/public/index.html'), ('ipa', 'Payload/App.app/public/index.html')]:
        path, = (ROOT / 'dist/mobile').glob('*3.2.0-*.' + ext)
        require(digest(path) == sizes[ext]['sha256'], ext + ' package changed')
        with ZipFile(path) as z:
            require(z.namelist().count(local) == 1 and z.read(local) == page, ext + ' page')
        packages[ext] = sizes[ext]['sha256']
    return page, packages


def blank_form(validation, audit, summary):
    require(audit['humanReview'] is False and len(audit['cards']) == 24, 'human verdict')
    lines = [line for line in summary.splitlines() if re.match(r'^\|\d{2} ', line)]
    require(len(lines) == 24 and all(line.endswith('| |') for line in lines), 'filled verdict')
    require([v['engine'] for v in validation['engines']] == list(ENGINES), 'missing browser')
    for run in validation['engines']:
        require(run['blankExport'] == 24 and run['errors'] == [], 'blank export')
        require(run['views'] == [dict(width=w, height=h, count=128, cards=24, overflow=0)
                                 for w, h in [(320, 600), (844, 390), (1280, 720)]], 'review layout')


def evidence(page):
    require(digest(ART / 'validation.json') == MANIFEST, 'validation manifest')
    validation = json.loads((ART / 'validation.json').read_bytes())
    for name, expected in validation['files'].items():
        require(digest(ART / name) == expected, name)
    audit = json.loads((ART / 'audit.json').read_bytes())
    require(audit['build'] == validation['build'] == BUILD, 'art candidate')
    for name, expected in audit['scripts'].items():
        require(digest(ROOT / name) == expected, name)
    script = (ROOT / 'tests/art-integration.cjs').read_bytes()
    fixture = script[script.index(b'function fixture()'):script.index(b'async function main()')].rstrip()
    marker = b'reset(profile.last,profile.deck);'
    require(page.count(marker) == 1, 'ambiguous fixture')
    experiment = page.replace(marker, b'(' + fixture + b')();' + marker)
    records = {}
    for engine in ENGINES:
        require((ART / engine / 'art.html').read_bytes() == experiment, engine + ' fixture')
        record = records[engine] = json.loads((ART / engine / 'art.json').read_bytes())
        require(record['engine'] == engine and record['sha256'] == BUILD and not record['errors'], engine)
    summary = (ART / 'summary.md').read_text('utf8')
    blank_form(validation, audit, summary)
    data = json.dumps(audit, ensure_ascii=False, indent=2).replace('<', r'\u003c')
    template = (ROOT / 'qa/rc-art.html').read_text('utf8')
    require((ART / 'review.html').read_text('utf8') == template.replace('/*DATA*/', data), 'form')
    with Image.open(ART / 'overview.jpg') as board:
        require(board.format == 'JPEG' and board.size == (1632, 1960), 'overview dimensions')
        board.load()
    return audit, records, set(re.findall(r'\]\(([^)]+)\)', summary))


def check_crop(frame, box, path):
    x, y, r, b = box
    require(0 <= x < r <= frame.width and 0 <= y < b <= frame.height, 'crop bounds')
    with Image.open(path) as asset:
        require(asset.size == (r-x, b-y) and asset.convert('RGB').tobytes() == frame.crop(box).tobytes(),
                'crop pixels ' + path.name)


def samples(engine, record, cards, files):
    keys = sorted(c['key'] for c in cards)
    require(sorted(record['used'] + record['dom']) == sorted(a['name'] for a in record['assets'])
            == sorted(record['regions']) == keys, 'runtime inventory')
    frames = {}
    for scene in set(SCENES.values()):
        with Image.open(ART / engine / (scene + '.png')) as frame:
            frames[scene] = frame.convert('RGB')
    for card in cards:
        key = card['key']
        rows = card['samples'][engine]
        expected = [SCENES[key]] if key in SCENES else ['day', 'night-landscape']
        require([r['scene'] for r in rows] == expected, key + ' scenes')
        for row in rows:
            scene = row['scene']
            frame = frames[scene]
            require(row['full'] == f'{engine}/{scene}.png', 'scene link')
            if key in SCENES:
                source = record['regions'][key]
                gray = ImageStat.Stat(frame.crop(row['box']).convert('L')).stddev[0]
                require(source['scene'] == scene and gray == row['grayStd'] > 0, 'scene contrast')
            else:
                source, = [s for s in record['exposure'][scene] if s['key'] == key]
                x, y, r, b = row['box']
                require((r-x)*(b-y) == source['area'] == row['area'] and
                        .08 * row['area'] < source['visible'] == row['visible'] <= row['area'] and
                        source['noise'] == row['noise'] == 0, 'actor exposure')
            require(row['box'] == [int(v*1.5+.5) for v in source['box']], 'projection')
            if key.startswith('bg-'):
                require(row['crop'] == row['full'], 'background link')
            else:
                require(row['crop'] == f'crop/{engine}/{key}-{scene}.png', 'crop link')
                check_crop(frame, row['cropBox'], ART / row['crop'])
            files.update((row['full'], row['crop']))


def audit_assets():
    page, packages = release()
    audit, records, links = evidence(page)
    renderer = runpy.run_path(str(ROOT / 'qa/rc-art.py'))
    keys = list(renderer['NOTES'])
    require([c['key'] for c in audit['cards']] == keys == sorted(p.stem for p in
            (ROOT / 'assets-art').glob('*.jpg')), 'original inventory')
    entries = re.findall(rb'<img alt="" data-clay="([a-z-]+)" src="data:image/webp;base64,([^"]+)">', page)
    require(sorted(k.decode() for k, _ in entries) == keys, 'embedded inventory')
    textures = {k.decode(): b64decode(data, validate=True) for k, data in entries}
    files = set(DOCS)
    for card in audit['cards']:
        key = card['key']
        require(digest(ROOT / 'assets-art' / (key + '.jpg')) == card['jpegHash'], 'original ' + key)
        require(textures[key] == (ROOT / 'src/art' / (key + '.webp')).read_bytes()
                == (ART / 'webp' / (key + '.webp')).read_bytes(), 'texture ' + key)
        captures = {engine: {key: card['samples'][engine]} for engine in ENGINES}
        desc = renderer['describe'](ART, key, captures)
        require(json.loads(json.dumps(desc)) == card, 'card ' + key)
        files.update((card['original'], card['webp']))
    for engine, record in records.items():
        samples(engine, record, audit['cards'], files)
    require(links <= files and len(files) == 137, 'missing review materials')
    return dict(build=BUILD, packages=packages, manifest=MANIFEST, samples=80,
                blankPerEngine=24, files={name: digest(ART / name) for name in sorted(files)})


def verify_kit(path, files):
    with ZipFile(path) as archive:
        require(sorted(archive.namelist()) == sorted(files), 'kit inventory')
        for name, expected in files.items():
            require(sha256(archive.read(name)).hexdigest() == expected, 'kit bytes ' + name)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--write', action='store_true')
    args = parser.parse_args()
    result = audit_assets()
    if args.write:
        OUT.mkdir(exist_ok=True)
        if not KIT.exists():
            with ZipFile(KIT, 'x') as archive:
                for name in result['files']:
                    archive.writestr(ZipInfo(name), (ART / name).read_bytes())
    verify_kit(KIT, result['files'])
    result['kit'] = dict(name=KIT.name, sha256=digest(KIT), bytes=KIT.stat().st_size)
    output = OUT / 'summary.json'
    if args.write and not output.exists():
        with output.open('x', encoding='utf8') as stream:
            json.dump(result, stream, ensure_ascii=False, indent=2)
    require(json.loads(output.read_bytes()) == result, 'summary mismatch')
    print(BUILD, '24 JPEGs, 24 embedded WebPs, APK + IPA, 80 samples, 2 blank exports, 137 kit files')


if __name__ == '__main__':
    main()
