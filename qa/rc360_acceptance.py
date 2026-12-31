"""Compare final package bytes and raw desktop test records for this release."""
from pathlib import Path
from hashlib import sha256
from zipfile import ZipFile
import os, sys, json, re, subprocess
from PIL import Image

ROOT=Path(__file__).resolve().parents[1]
D=ROOT/'.build/integration360'
C=D/'check'
PAGE=ROOT/'萌芽保卫战.html'
sha=lambda p: sha256(p.read_bytes()).hexdigest()
def read(p):
    return json.loads(p.read_text(encoding='utf-8-sig'))

def verify_sources():
    package=read(C/'verify.log')
    # Exercise both the PowerShell label and the Python child with redirected
    # output. A successful code alone cannot detect a garbled app name.
    redirected=subprocess.run([sys.executable,'-B','qa/rc360_mobile.py'],cwd=ROOT,
        env={**os.environ,'PYTHONIOENCODING':'cp936'},stdout=subprocess.PIPE,check=True)
    assert json.loads(redirected.stdout.decode('utf8'))==package
    assert package['passed'] and (package['version'],package['build'])==('3.6.0',30600)
    files=package['files']
    assert len(files)==3
    data=PAGE.read_bytes()
    for name,meta in files.items():
        p=ROOT/name
        assert sha(p)==meta['sha256'] and p.stat().st_size==meta['bytes']
        if p==PAGE:continue
        entry={'.apk':'assets/public/index.html','.ipa':'Payload/App.app/public/index.html'}[p.suffix]
        with ZipFile(p) as z:
            assert z.namelist().count(entry)==1 and z.testzip() is None
            assert z.read(entry)==data and meta['webSha256']==sha(PAGE)
    for p in (D/'candidate.html',D/'independent.html',C/'apk.html',C/'ipa.html',*(ROOT/n for n in package['projectPages'])):
        assert p.read_bytes()==data,p
    return files

def check_audio(digest):
    base=C/'skill-voices-chromium'
    ui=read(C/'audio-ui-chromium/audio-ui.json')
    assert ui['sourceSha256']==digest and not ui['errors']
    timing={name:ui[name] for name in ('touchTiming','earlyTiming','expiredTiming')}
    assert [(r['age'],r['played']) for r in timing.values()]==[(149,True),(149,True),(150,False)]
    sounds=read(base/'voices.json')
    cuts=read(C/'plant-interruption-chromium/interruptions.json')
    life=read(D/'lifecycle.json')
    listen=read(D/'listen/manifest.json')
    for report in (sounds,cuts,life):
        assert report['passed'] and report['entry']==digest
    assert listen['entry']==digest and listen['version']=='3.6.0' and listen['page']==sha(D/'listen/index.html')
    assert listen['source']==sounds['audio']==life['audio']
    waves={k:v['sha256'] for k,v in sounds['cues'].items()}
    waves.update({k+':full':v['sha256'] for k,v in sounds['complete'].items()})
    assert len(set(waves.values()))==len(waves)==listen['samples']==734
    for k,h in waves.items():
        path=base/(k.replace(':','-')+'.wav')
        assert sha256(path.read_bytes()[44:]).hexdigest()==h,k
    plant={f'plant:{i}:{phase}' for i in range(58) for phase in ('charge','release','hit')}
    assert plant<=waves.keys() and len(sounds['complete'])==58
    assert len(cuts['casts'])==464 and len(cuts['groups'])==12
    assert len({(x['speed'],x['id'],x['mode']) for x in cuts['casts']})==464
    for x in cuts['casts']:
        frames=x['frames']
        n={'manual':3,'automatic':3,'cancelEarly':1,'cancelLate':2}[x['mode']]
        assert len(frames)==n and frames[0]==0
        if n==3:assert 0<frames[1]<frames[2]==48*x['speed']
        if x['speed']==1:assert frames==sounds['complete']['plant:'+str(x['id'])]['frames'][:n]
    assert len({(g['rate'],g['mode'],g['quick']) for g in cuts['groups']})==12
    for g in cuts['groups']:
        assert {r['name'] for r in g['rows']}==plant and len(g['rows'])==174
        assert all(r['residual']==0 and min(r['before'],r['fresh'])>0 for r in g['rows'])
    assert life['count']==1218 and life['scheduled']==life['recovered'] and len(life['byRoute'])==7
    return dict(plantSegments=len(plant),full=58,distinctPCM=len(waves),casts=len(cuts['casts']),touch=timing,
                interruptions=cuts['summary'],routes=life['byRoute'])

def check_plants(digest,log):
    # Require the entire roster twice in TAP, then independently reconcile the
    # pixel measurements, cast combinations, package IDs and published rows.
    for prefix in ('普攻可见实体及生效反馈','专属可见性'):
        ids=re.findall(r'^ok \d+ - '+prefix+r' (\d+) ', log, re.M)
        assert list(map(int,ids))==list(range(58)),prefix
    subprocess.run(['node','qa/rc360_plants.cjs','--check'],cwd=ROOT,check=True)
    audit=read(D/'plants/summary.json')
    assert audit['sha256']==digest and audit['version']=='3.6.0'
    rows=audit['rows']
    assert [r['id'] for r in rows]==list(range(58))
    samples=[sample for r in read(D/'signatures.json') for sample in r['samples']]
    assert len(samples)==464
    seats=read(D/'arena.json')
    expected={(n,i,skill,w,h,reduce) for n in (2,3,4) for i in range(n)
              for skill in ('basic','nova','thunder','garden')
              for w,h in ((568,320),(390,844)) for reduce in (True,False)}
    assert len(seats)==len(expected)==144
    assert {(r['count'],r['seat'],r['skill'],r['width'],r['height'],r['reduced']) for r in seats}==expected
    sources=[D/'signatures.json',D/'arena.json',D/'plants/summary.json',ROOT/'qa/rc360_plants.md']
    review=read(D/'plants/review.json')
    assert review['sha256']==digest and review['html']==sha(D/'plants/index.html')
    assert [r['kind'] for r in review['checks']]==['chromium','webkit']
    for r in review['checks']:
        assert not r['errors']
        assert [(s['width'],s['height'],s['states']) for s in r['layouts']]==[(390,844,116),(1440,900,116)]
    sources.extend([D/'plants/index.html',D/'plants/review.json'])
    moon={}
    fourth=[]
    for engine in ('chromium','webkit'):
        crowded=D/('crowded-'+engine)/'crowded.json'
        sources.append(crowded)
        fourth.extend(row for run in read(crowded)['runs'] for row in run['rows'])
        folder=D/('visibility-'+engine)
        sources.append(folder/'measurements.json')
        runs=read(sources[-1])['runs']
        moon[engine]=[r['moon'][0]['zones'] for r in runs]
        for i in range(58):
            with Image.open(folder/f'plant-{i}.png') as image:
                assert image.size==(1520,216) and image.format=='PNG'
                image.verify()
    return dict(plants=len(rows),byOutcome={s:sum(r['result']==s for r in rows) for s in sorted({r['result'] for r in rows})},
                draws=audit['total'],signatureCases=len(samples),seatCases=len(seats),moonGap=moon,
                crowded=dict(cases=len(fourth),minFlight=min(r['flight'] for r in fourth),
                             minCaster=min(m['caster'] for r in fourth for m in r['marks']),
                             minHit=min(n for r in fourth for m in r['marks'] for n in m['contacts'])),
                minDraw={k:min(r['minimum'][k] for r in rows) for k in rows[0]['minimum']},
                minSkill={k:min(s[k] for s in samples) for k in ('visibleFrames','flightSize','flightAlpha','life','impactSize','impactAlpha')},
                evidence={p.relative_to(ROOT).as_posix():sha(p) for p in sources})

def scene(kind,digest,base=C):
    directory=base/('foe-scene-'+kind)
    s=read(directory/'scene.json')
    assert s['passed'] and s['sha256']==digest and s['fixtureSha256']==sha(directory/'scene.html')
    assert [r['mode'] for r in s['runs']]==['pixi','native']
    result={}
    for run in s['runs']:
        end=run['end']
        assert end['waves']==[1,2,3,4] and end['dispatched']==end['scheduled']==94
        assert end['kills']==end['total']==97 and end['settled'] and end['level']==50
        assert not run['remote'] and not run['errors'] and run['paused']['panel']=='pause'
        assert {c['id'] for c in run['catalog']}==set(range(50))
        for c in run['catalog']:
            assert [e['name'] for e in c['events']]==[f"foe:{c['id']}:{p}" for p in ('charge','release','hit')]
        result[run['mode']]=dict(kills=end['kills'],dispatched=end['dispatched'],audio=end['webAudio'],
                  events=end['events'],dense=run['dense'],foes=len(run['catalog']))
    pngs=list(directory.glob('*.png'))
    assert len(pngs)==12
    for p in pngs:
        with Image.open(p) as im:im.verify()
    return result

def engine(kind,digest,base=C):
    folder=base/('engine-'+kind)
    e=read(folder/'engine.json')
    renderer=(folder/e['renderer']).resolve()
    assert renderer==(C/('engine-'+kind)/'renderer.json').resolve()
    assert e['passed'] and e['sha256']==digest and e['rendererSha256']==sha(renderer)
    proof=read(renderer)
    assert proof['sha256']==digest and [r['mode'] for r in proof['runs']]==['normal','immediate','late']
    live,*fallback=proof['runs']
    assert live['version']=='8.24.0' and not live['fallback']
    for label,n in [('home',1),('garden',10),('arena',2)]:
        assert live['frames'][label]>1 and all(live['calls'][label+'-'+str(i)]==live['frames'][label] for i in range(n))
    assert all(p['samples']==p['identical']>1000 for p in live['lawnPixels'])
    assert all(r['fallback'] and not r['frames'] and r['strikes'] and r['labels'] for r in fallback)
    assert all(not r['errors'] and not r['remote'] for r in proof['runs'])
    stats=[r['stats'] for r in e['stress']['runs']]
    assert len(stats)==4
    return dict(version=live['version'],frames=live['frames'],lawn=live['lawnPixels'],
                changed={k:v['changed'] for k,v in live['effects'].items()},stress=stats)

def flight(kind,digest,base=C):
    report=read(base/('flight-stress-'+kind)/'results.json')
    assert report['sha256']==digest and len(report['rows'])==2 and not report['errors']
    for row in report['rows']:
        assert row['unchanged'] and row['advanced'] and row['initial']['shots']==57
        assert [t['pick'] for t in row['taps']]==[0,1,2] and all(t['count']==1 and t['frozen'] for t in row['taps'])
    return [{k:row[k] for k in ('resumedViewport','initial','p95Ms','shotCostMs')} for row in report['rows']]

def accept():
    files=verify_sources()
    digest=sha(PAGE)
    expected=set()
    for group in read(D/'groups.json'):
        args=group.split()
        if args[0]=='pack':expected.update(f'{t}-{args[1]}' for t in args[2:])
        else:expected.add('bridge' if group=='ios-bridge' else group)
    expected.update('build android ios verify unit ios-unit gallery validate timeline art art-static lifecycle listen listen-test viewport-check buttons multi-review boards recheck'.split())
    kinds=['chromium','webkit']
    for kind in kinds:
        expected.update(name+'-'+kind for name in 'foe-probe foe-performance foe-scene foe-render garden-performance battle-render engine flight-stress plant-visibility'.split())
    records={p.stem:read(p) for p in C.glob('*.json')}
    missing=expected-records.keys()
    failed=[name for name,m in records.items() if m['code']!=0 or m['sha256']!=digest or m['test']!=name or not (C/m['log']).is_file()]
    if missing or failed:
        print('pending',len(missing),sorted(missing),'failed',failed)
        return 1
    assert set(records)==expected,(records.keys()-expected)
    serial=D/'serial'
    repeated=['foe-scene-webkit']+[name+'-'+k for k in kinds for name in ('engine','flight-stress')]
    for name in repeated:
        repeat=read(serial/(name+'.json'))
        assert repeat['code']==0 and repeat['sha256']==digest,name
        if 'probe' in repeat:
            assert repeat['probe']==sha(ROOT/repeat['cmd'][1])
    log=(C/'unit.log').read_text('utf8')
    counts={k:int(n) for k,n in re.findall(r'^# (tests|pass|fail|skipped|cancelled|todo) (\d+)',log,re.M)}
    assert counts['pass']==counts['tests']>=354 and not any(counts[x] for x in ('fail','cancelled','skipped','todo'))
    ios=(C/'ios-unit.log').read_text('utf8')
    assert 'Ran 6 tests' in ios and ios.rstrip().endswith('OK')
    assert read(D/'gallery/comparison.json')['sha256']==digest
    art=read(D/'art/audit.json')
    assert art['build']==digest and len(art['cards'])==24 and not art['humanReview']
    multi=read(D/'multi-review/report.json')
    assert read(D/'multi-review/recheck.json')['comparison']['page']==digest
    boards=read(D/'multi-review/boards-integration360.json')
    assert boards['sha256']==digest and boards['panels']==20 and boards['links']==43
    assert multi['sha256']==digest and len(multi['cases'])==6
    for kind in kinds:
        rotation=read(C/('people-skill-rotation-'+kind)/'result.json')
        assert rotation['sha256']==digest and len(rotation['cases'])==6
        assert all(v['pausedSelection'] and v['allTapped'] for v in rotation['cases'])
    views=read(C/'viewport-check.log')
    assert len(views)==2 and all(r['sha256']==digest and r['checks']==700 and r['rejectedMasks']==416 for r in views)
    summary=dict(files=files,checks=len(records),unit=counts,iosTests=6,history=read(D/'multi-review/history.json')['preview'],
                 arena=multi['checks'],viewport=views,audio=check_audio(digest),visibility=check_plants(digest,log),
                 scenes={k:scene(k,digest) for k in kinds},flight={k:flight(k,digest) for k in kinds},
                 engines={k:engine(k,digest) for k in kinds},pending=['Android device','iOS signing and device','24 artwork approvals','WebKit dense-scene p95'],
                 receipts={n:sha(C/(n+'.json')) for n in sorted(records)})
    summary['serial']=dict(checks=len(repeated),scene=scene('webkit',digest,serial),
                           engines={k:engine(k,digest,serial) for k in kinds},
                           flight={k:flight(k,digest,serial) for k in kinds})
    (D/'acceptance.json').write_text(json.dumps(summary,indent=2,ensure_ascii=False)+'\n',encoding='utf8')
    (D/'SHA256SUMS.txt').write_text(''.join(m['sha256']+'  '+n+'\n' for n,m in files.items()),encoding='utf8')
    print('PASS',len(records),'jobs',counts['pass'],'unit cases, APK & IPA',digest)
    return 0

if __name__=='__main__':
    sys.exit(accept())
