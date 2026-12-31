"""Recreate the pinned 3.1.0 QA workspace separately from release acceptance.

No current entry, test, screenshot or hash substitutes for a historical one.
Only the absolute root prefix in the four inventory copies is relocated.
After the first run, the default action verifies the saved result read-only.
"""
import ast
from pathlib import Path
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
DEST = ROOT / '.build/rc320/history310'
ARCHIVE = Path('.build/sprout-1855')
PRE = ROOT / '.build/rc320/before'
ENTRY = '萌芽保卫战.html'
PIN = '6840f43ff8fb6d9c74ecc465864ccc68a16e237d723936a1a2fad1c9ec9507f8'
SUITES = {'qa': ('qa', 'test_*.py', 307), 'readability': ('qa/readability', 'check_*.py', 94)}


def sha(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def copy(source, rel, digest):
    if sha(source) != digest.lower():
        raise ValueError('historical digest mismatch ' + str(rel))
    target = DEST / rel
    target.parent.mkdir(parents=True,exist_ok=True)
    shutil.copyfile(source,target)


def skip_archived_files(folder, names):
    # Offline audits need both gallery reports, not several GB of unrelated
    # gallery pixels, installers, interactive UI recordings or prior backups.
    path = Path(folder)
    if path.name in ('gallery-chromium', 'gallery-webkit'):
        return set(names) - {'report.json'}
    if path.parent == ROOT / '.build':
        return set(names) & {'before', 'people-chromium', 'people-webkit',
                             'ui', 'orientation', 'mobile-electron', 'mobile-webkit'}
    return set()


def stage():
    DEST.mkdir()
    for label in ['sprout-1727','sprout-1855','sprout-readability']:
        folder = Path('.build') / label
        shutil.copytree(ROOT/folder, DEST/folder, ignore=skip_archived_files)
    # test_art_replay imports art-audit.py, which reads this older reference
    # at module load. Its decisionBuild was recorded by the 3.1.0 review.
    review = json.loads((ROOT/ARCHIVE/'art-followup/art-review.json').read_bytes())
    art = Path('.build/zinnia/check') / ENTRY
    copy(ROOT/art, art, review['decisionBuild'])
    shutil.copytree(ROOT/'qa', DEST/'qa', ignore=shutil.ignore_patterns('__pycache__','rc-*','rc_*','check_rc*'))
    for name in ['sources.json', 'baseline/sources.json', 'originals.json', 'artifacts.json']:
        rows = json.loads((ROOT/ARCHIVE/name).read_text('utf-8-sig'))
        for row in rows:
            rel = Path(row['Path']).resolve().relative_to(ROOT)
            row['Path'] = str(DEST/rel)
            if name=='baseline/sources.json':
                continue
            if name=='sources.json':
                source = PRE/'check'/rel
            elif name=='originals.json':
                source = ROOT/rel
            elif rel.is_relative_to(ARCHIVE):
                continue
            elif rel.suffix=='.html':
                source = PRE/ENTRY
                if row['Hash'].lower()!=PIN:
                    raise ValueError(str(rel))
            elif rel.suffix=='.exe':
                source = PRE/'windows'/rel.name
            elif rel.suffix=='.json':
                source = PRE/rel.name
            else:
                source = PRE/'dist'/rel.name
            copy(source,rel,row['Hash'])
        (DEST/ARCHIVE/name).write_text(json.dumps(rows,ensure_ascii=False,indent=2),'utf8')
    copy(PRE/'check/package.json', Path('package.json'), sha(ROOT/ARCHIVE/'check/package.json'))
    (DEST/'staged.txt').write_text(PIN,'utf8')


def cases(log, count):
    data = log.read_text('utf-8-sig')
    tests = re.findall(r'^(test_\w+) \(([\w.]+)\) \.\.\. ok$', data, re.M)
    ids = {name for _, name in tests}
    if (len(tests) != count or len(ids) != count or data.count('\nRan ') != 1 or
            any(label != name.split('.')[-1] for label, name in tests) or
            not re.search(rf'\nRan {count} tests in \d+(?:\.\d+)?s\s+OK\s*\Z', data)):
        raise ValueError(f'expected {count} distinct passing cases in {log.name}')
    return ids


def readable_cases():
    index = json.loads((ROOT/'.build/sprout-readability/evidence-index.json').read_bytes())
    ids = set()
    for path in (DEST/'qa/readability').glob('check_*.py'):
        if sha(path) != index['files'][path.relative_to(DEST).as_posix()]:
            raise ValueError(f'changed historical test {path.name}')
        for cls in ast.parse(path.read_bytes()).body:
            if isinstance(cls, ast.ClassDef):
                ids.update(f'{path.stem}.{cls.name}.{method.name}' for method in cls.body
                           if isinstance(method, ast.FunctionDef) and method.name.startswith('test_'))
    return ids


def validate_workspace():
    if ((DEST/'staged.txt').read_text('utf8') != PIN or sha(DEST/ENTRY) != PIN or
            json.loads((DEST/'package.json').read_bytes())['version'] != '3.1.0'):
        raise ValueError('unexpected historical workspace')
    for name in ('sources.json', 'baseline/sources.json', 'originals.json', 'artifacts.json'):
        expected = json.loads((ROOT/ARCHIVE/name).read_text('utf-8-sig'))
        actual = json.loads((DEST/ARCHIVE/name).read_text('utf-8-sig'))
        for source, staged in zip(expected, actual, strict=True):
            rel = Path(source['Path']).resolve().relative_to(ROOT)
            if staged != dict(source, Path=str(DEST/rel)):
                raise ValueError(f'changed historical inventory {name}')
            file = (DEST/ARCHIVE/'baseline' if name.startswith('baseline/') else DEST) / rel
            if sha(file) != source['Hash'].lower():
                raise ValueError(f'changed historical file {rel}')


def result():
    suites = {}
    for tag, (_, _, count) in SUITES.items():
        path = DEST/(tag+'.log')
        passed = cases(path, count)
        expected = cases(ROOT/ARCHIVE/'qa-unittest.log', count) if tag == 'qa' else readable_cases()
        if passed != expected:
            raise ValueError(f'changed 3.1.0 {tag} inventory')
        suites[tag] = dict(passed=len(passed), log=path.name, sha256=sha(path))
    return dict(version='3.1.0', historical=True, build=PIN, suites=suites)


def main():
    if not DEST.exists():
        stage()
    validate_workspace()
    report = DEST/'summary.json'
    if report.exists():
        if json.loads(report.read_bytes()) != result():
            raise ValueError('changed 3.1.0 summary or logs')
        print('3.1.0 historical only, 307 QA and 94 readability cases verified offline')
        return
    env = {k:v for k,v in os.environ.items()
           if not k.startswith(('AUDIO_', 'ARENA_', 'ART_', 'PERF_')) and k != 'PYTHONPATH'}
    env['NODE_PATH'] = str(ROOT/'.build/webkit-check/node_modules')
    failures = []
    for tag, (folder, pattern, _) in SUITES.items():
        path = DEST/(tag+'.log')
        with path.open('xb') as log:
            proc = subprocess.run([sys.executable,'-B','-X','utf8','-m','unittest','discover','-v','-s',
                                   folder,'-p',pattern],cwd=DEST,env=env,stdout=log,stderr=subprocess.STDOUT)
        print('3.1.0 only',tag,proc.returncode,flush=True)
        if proc.returncode:
            failures.append(tag)
    if failures:
        raise SystemExit(', '.join(failures))
    data = result()
    with report.open('x', encoding='utf8') as output:
        json.dump(data, output, indent=2)


if __name__ == '__main__':
    main()
