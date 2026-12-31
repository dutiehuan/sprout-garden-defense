"""Check archived preview provenance and compare a fresh pair of arena captures.

From the repository root, use Python with -B -X utf8. Supply a build folder
with candidate.html and check/people-reference-{chromium,webkit}, or a pilot
folder with pilot.html and {chromium,webkit}. No source or report is modified.
"""
from hashlib import sha256
from pathlib import Path
import json
import re
import sys
from PIL import Image

qa = Path(__file__).resolve().parent
root = qa.parents[1]
archive = root / '.build/integration352/multi'
read = lambda f: f.read_text(encoding='utf8')
load = lambda f: json.loads(read(f))
digest = lambda f: sha256(f.read_bytes()).hexdigest()
engines = ('chromium', 'webkit')


def preview_check():
    historical = load(archive / 'inputs.json')
    frozen = load(archive / 'verified.json')
    for name, value in frozen['hashes'].items():
        source = archive / Path(name).name if name.startswith('../../src/') else qa / name
        assert digest(source) == value, name
    base = root / '.build/rc352/close/pre/pilot.html'
    assert historical['base'] == digest(base)
    preview = read(base)
    css = read(archive / 'people-layout.css')
    garden = read(archive / 'people-garden.js')
    # Recover the historical block from the hash-checked pilot. The current
    # stylesheet can change independently of this archived preview.
    first = preview.index('/* Full-viewport co-op arena.')
    last = preview.index('\ndialog[data-panel=boss-picker]', first)
    battle_css = preview[first:last]
    assert sha256(battle_css.encode()).hexdigest() == '4ff74130bad3aa3c545c061a21b88821f014c571302f0e1f59aa2fb75919fc42'
    end = 'c.fillRect(0,413,W,87);'
    entry = 'function peopleScenery(canvas){'
    for anchor, result in (
        (entry, garden + '\n' + entry),
        (end, end + '\n    peopleGardenFinish(c,{W,H,foot,platform,wide,duel,glow,oval,shape,grass,flower});'),
        (battle_css, battle_css + '\n' + css),
    ):
        assert preview.count(anchor) == 1
        preview = preview.replace(anchor, result)
    assert sha256(preview.encode()).hexdigest() == historical['preview'] == frozen['preview']
    assert len(historical['inputs']) == 8
    for engine in engines:
        for suite in ('questions', 'reference', 'skill-rotation', 'ui'):
            name = f'{engine}/{suite}/input.json'
            data = load(qa / 'final' / name)
            assert data == historical['inputs'][name] and data['engine'] == engine
            assert data['exit'] == 0 and data['baseline'] == historical['base']
            assert data['preview'] == historical['preview']
            assert data['css'] == sha256(css.encode()).hexdigest()
            assert data['garden'] == sha256(garden.encode()).hexdigest()
    page = read(qa / 'index.html')
    links = re.findall(r'(?:src|href)="([^"]+)"', page)
    assert len(links) == historical['links']
    for link in links:
        assert f'id="{link[1:]}"' in page if link.startswith('#') else (qa / link).is_file()
    return {'preview': historical['preview'], 'inputs': 8, 'links': len(links),
            'hashes': len(frozen['hashes']), 'results': frozen['engines']}


def gauge(path):
    # The red life gauge spans the centreline. Sample it at 0.25% intervals,
    # excluding warm lamps at the screen edges and isolated red specks.
    with Image.open(path) as frame:
        pixels = frame.convert('RGB').resize((400, 400), Image.Resampling.BILINEAR).load()
    rows = []
    for y in range(85):
        red = [x for x in range(108, 292) for r, g, b in [pixels[x, y]]
               if r > 140 and r > g * 1.48 and r > b * 1.35]
        if len(red) < 25 or red[0] > 198 or red[-1] < 202:
            continue
        bands = []
        for i, x in enumerate(red):
            if x >= 200:
                break
            for j in range(len(red) - 1, i, -1):
                if red[j] < 201:
                    break
                if j - i > .7 * (red[j] - x):
                    bands.append(red[j] - x)
                    break
        if bands and max(bands) > 22:
            rows.append((max(bands), y))
    peak = max(rows)[0]
    centre = [y for width, y in rows if width > .8 * peak]
    return (min(centre) + max(centre) + 1) / 8


def compare(d):
    d = d.resolve()
    assert d.is_relative_to(root / '.build')
    release = (d / 'candidate.html').is_file()
    page = d / ('candidate.html' if release else 'pilot.html')
    reference = load(qa / 'comparison.json')['cases']
    result = {'page': digest(page), 'cases': {}}
    for engine in engines:
        folder = d / 'check' / ('people-reference-' + engine) if release else d / engine
        report = load(folder / 'reference.json')
        assert report['sha256'] == result['page'] and report['passed'] and not report['errors']
        assert len(report['cases']) == len(reference) == 6
        for row in report['cases']:
            name, n = row['name'], row['count']
            scene = row['scene']
            actor, meter = scene['actor'], scene['meter']
            gap = min(p['y'] for p in scene['front']) - actor['y'] - actor['height']
            centre = 100 * (meter['y'] + meter['height'] / 2) / row['height']
            assert gap > 0 and abs(meter['x'] + meter['width'] / 2 - row['width'] / 2) < 1
            assert meter['y'] + meter['height'] < actor['y']
            assert not row['issues'] and row['abcTapped'] and all(s['letters'] == 'ABC' for s in row['seats'])
            assert len(row['effects']['bolts']) == len(row['effects']['labels']) == n
            assert not row['effects']['overAnswers']
            item = result['cases'].setdefault(name, {})
            refs = []
            for file, meta in reference[name]['references'].items():
                original = root / '参考图-多人防御战' / file
                assert digest(original) == meta['sha256']
                refs.append(gauge(original))
            band = gauge(folder / row['clean'])
            assert min(refs) - .5 <= band <= max(refs) + .5, (name, engine, refs, band)
            item[engine] = {'referencePct': refs, 'redPct': band, 'meterCentrePct': round(centre, 3),
                            'fieldPct': round(row['fieldHeight'] / row['height'] * 100, 2),
                            'gapPx': round(gap, 2), 'rows': row['rows'], 'shotsAndLabels': n,
                            'ready': digest(folder / row['clean']), 'action': digest(folder / row['action'])}
    assert result['cases'].keys() == reference.keys()
    return result


if __name__ == '__main__':
    assert len(sys.argv) == 2, 'Supply the captures folder'
    print(json.dumps({'history': preview_check(), 'comparison': compare(Path(sys.argv[1]))}, indent=2))
