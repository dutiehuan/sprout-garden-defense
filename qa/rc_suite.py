"""Run isolated 3.2.0 browser, renderer and regression groups. Never publish or rebuild."""
import argparse
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from hashlib import sha256
import json
import os
from pathlib import Path
import subprocess
import sys
import time
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
RC = ROOT / '.build/rc320'
NAME = '萌芽保卫战.html'
NEW, OLD = RC / 'release' / NAME, RC / 'before' / NAME
RUNTIME = ROOT / '.build/webkit-check'
ENGINES = ('chromium', 'webkit')
ENTRY = {'chromium': ('apk', 'assets/public/index.html'),
         'webkit': ('ipa', 'Payload/App.app/public/index.html')}


def digest(p):
    return sha256(p.read_bytes()).hexdigest()


def require(ok, msg):
    if not ok:
        raise ValueError(msg)


def inputs():
    pin = (NEW.parent / 'build.sha256').read_text('utf-8-sig').strip().lower()
    require(pin == digest(NEW) == digest(ROOT / NAME) != digest(OLD), 'candidate changed')
    require(json.loads((ROOT/'package.json').read_text('utf8'))['version'] == '3.2.0', 'version')
    pages = {}
    for engine, (ext, entry) in ENTRY.items():
        package, = (ROOT / 'dist/mobile').glob('*3.2.0-*.' + ext)
        with ZipFile(package) as z:
            require(z.namelist().count(entry) == 1 and z.read(entry) == NEW.read_bytes(), ext)
        pages[engine] = package
    return pin, pages


def plan(out):
    # Timed groups must run alone. Other groups have independent, headless browser contexts.
    jobs = {}
    def add(tag, group, args, **env):
        jobs[tag] = group, list(map(str, args)), {k:str(v) for k,v in env.items()}
    add('audio-ui', 'sound', ['node','tests/audio-ui.cjs',NEW,out/'audio-ui'])
    for engine, (ext, _) in ENTRY.items():
        page = out / (ext + '.html')
        def check(tag, script, *args, group=None, **env):
            add(tag+'-'+engine, group or engine, ['node',f'tests/{script}.cjs',*args],**env)
        check('mix','audio-mix',out/('mix-'+engine),page,engine,group='sound')
        for case in ['paint','input','grid','sliver','cards','wave']:
            script = {'wave':'wave-clearance','cards':'card-render'}.get(case,'rotation-'+case)
            check(case,script,engine,page,out/(case+'-'+engine))
        for case in ['hud','plant','foe','effects','panel','map','lineup']:
            script = {'panel':'panel-interaction','lineup':'lineup-ui'}.get(case,case+'-render')
            sources = [OLD,page] if case=='foe' else [page,OLD] if case=='map' else [page]
            check(case,script,engine,out/(case+'-'+engine),*sources)
        check('skill','skill-layout',page,SKILL_ENGINE=engine,SKILL_TEST_DIR=out/('skill-'+engine))
        for tag,dpr in [('gallery',2),('dense',3)]:
            dest = out/(tag+'-'+engine)
            check(tag,'viewport-gallery',engine,page,dest,group='layouts-'+engine,
                  GALLERY_DPR=dpr,GALLERY_CHECK_ONLY=int(dpr==3))
            if dpr==2:
                add('verify-'+engine,'layouts-'+engine,
                    [sys.executable,'-B','-X','utf8','tests/verify-gallery.py','--mask-test',dest])
        check('garden','garden-performance',engine,out/('garden-'+engine),OLD,page,group='timing')
    add('mobile-webkit','sound',['node','tests/mobile-ui.cjs'],
        MOBILE_TEST_DIR=out/'mobile-webkit',MOBILE_TEST_ENTRY=out/'ipa.html')
    for tag, var in [('ui','GARDEN_UI_DIR'),('orientation-acceptance','ORIENTATION_TEST_DIR'),
                     ('mobile-ui','MOBILE_TEST_DIR')]:
        add(tag,'electron',[ROOT/'.build/electron/electron.exe',f'tests/{tag}.cjs'],**{var:out/tag})
    return jobs


def run(out, chosen, workers):
    pin, packages = inputs()
    jobs = plan(out)
    if chosen:
        known = set(jobs) | {v[0] for v in jobs.values()}
        require(set(chosen) <= known, 'unknown group')
        jobs = {k:v for k,v in jobs.items() if k in chosen or v[0] in chosen}
    else:
        jobs = {k:v for k,v in jobs.items() if v[0] != 'timing'}
    groups = list(dict.fromkeys(v[0] for v in jobs.values()))
    require('timing' not in groups or len(groups)==1,'timing requires its own run')
    out.mkdir()
    for e,pkg in packages.items():
        ext,entry = ENTRY[e]
        with ZipFile(pkg) as z:
            (out/(ext+'.html')).write_bytes(z.read(entry))
    def group(name):
        ok = True
        for tag,(job,args,options) in jobs.items():
            if job != name:
                continue
            require(digest(ROOT/NAME) == pin == digest(NEW), 'entry changed during run')
            env = dict(os.environ,NODE_PATH=str(RUNTIME/'node_modules'),
                       PLAYWRIGHT_BROWSERS_PATH=str(RUNTIME/'browsers'))
            env.update(options)
            started = time.monotonic()
            script, = [ROOT / a for a in args if a.startswith('tests/')]
            row = dict(tag=tag,group=job,build=pin,script=script.name,source=digest(script),
                       start=datetime.now(timezone.utc).isoformat(),runner=digest(Path(__file__)))
            log = out/(tag+'.log')
            with log.open('xb') as stream:
                try:
                    result = subprocess.run(args,cwd=ROOT,env=env,stdout=stream,stderr=subprocess.STDOUT,
                                            timeout=1200,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
                    rc = result.returncode
                except subprocess.TimeoutExpired:
                    rc = -1
            row.update(status=rc,seconds=round(time.monotonic()-started,2),log=digest(log))
            require(row['source']==digest(script), 'script changed during run')
            (out/(tag+'.json')).write_text(json.dumps(row,indent=2)+'\n','utf8')
            print(tag,rc,row['seconds'],flush=True)
            ok = ok and rc==0
        return ok
    with ThreadPoolExecutor(max_workers=workers) as pool:
        done = list(pool.map(group,groups))
    require(inputs()[0]==pin and all(done),'failed groups, see individual logs')


if __name__=='__main__':
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('folder')
    p.add_argument('groups',nargs='*')
    p.add_argument('--workers',type=int,default=3)
    a = p.parse_args()
    require(Path(a.folder).name == a.folder and a.folder.startswith('suite-'),'new suite-* folder under rc320')
    run(RC/a.folder,a.groups,a.workers)
