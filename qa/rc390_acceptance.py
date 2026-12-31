"""Compare final package bytes and raw desktop test records for this release."""
from pathlib import Path
from hashlib import sha256
from zipfile import ZipFile
import os, sys, json, re, subprocess
from PIL import Image
from rc390_special import check as check_special, check_callbacks, check_new

ROOT=Path(__file__).resolve().parents[1]
D=ROOT/'.build/integration390'
C=D/'check'
PAGE=ROOT/'萌芽保卫战.html'
sha=lambda p: sha256(p.read_bytes()).hexdigest()
def read(p):
    return json.loads(p.read_text(encoding='utf-8-sig'))

def verify_sources():
    package=read(C/'verify.log')
    # Exercise both the PowerShell label and the Python child with redirected
    # output. A successful code alone cannot detect a garbled app name.
    redirected=subprocess.run([sys.executable,'-B','qa/rc390_mobile.py'],cwd=ROOT,
        env={**os.environ,'PYTHONIOENCODING':'cp936'},stdout=subprocess.PIPE,check=True)
    assert json.loads(redirected.stdout.decode('utf8'))==package
    assert package['passed'] and (package['version'],package['build'])==('3.9.0',30900)
    lock = read(ROOT/'mobile/package-lock.json')
    assert lock['version'] == lock['packages']['']['version'] == package['version']
    xcode = (ROOT/'mobile/ios/App/App.xcodeproj/project.pbxproj').read_text('utf8')
    for key, value in [('MARKETING_VERSION',package['version']), ('CURRENT_PROJECT_VERSION',str(package['build']))]:
        assert re.findall(r'(?m)^\s*'+key+r'\s*=\s*([^;]+);', xcode) == [value, value], key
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
    assert listen['entry']==digest and listen['version']=='3.9.0' and listen['page']==sha(D/'listen/index.html')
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
    subprocess.run(['node','qa/rc390_plants.cjs','--check'],cwd=ROOT,check=True)
    audit=read(D/'plants/summary.json')
    assert audit['sha256']==digest and audit['version']=='3.9.0'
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
    sources=[D/'signatures.json',D/'arena.json',D/'plants/summary.json',ROOT/'qa/rc390_plants.md']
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
    assert renderer==(folder/'renderer.json').resolve()
    assert e['passed'] and e['sha256']==digest and e['rendererSha256']==sha(renderer)
    proof=read(renderer)
    assert proof['sha256']==digest and [r['mode'] for r in proof['runs']]==['normal','immediate','late']
    live,*fallback=proof['runs']
    assert live['version']=='8.24.0' and not live['fallback']
    for label,n in [('home',1),('garden',10),('arena',7)]:
        assert live['frames'][label]>1 and all(live['calls'][label+'-'+str(i)]==live['frames'][label] for i in range(n))
    assert 0<live['fourSeatFrames']==live['calls']['arena-7']<live['frames']['arena']
    assert all(p['samples']==p['identical']>1000 for p in live['lawnPixels'])
    assert all(r['fallback'] and not r['frames'] and r['strikes'] and r['labels'] for r in fallback)
    assert all(not r['errors'] and not r['remote'] for r in proof['runs'])
    stats=[r['stats'] for r in e['stress']['runs']]
    assert len(stats)==4
    assert {(s['width'],s['height'],s['wave']) for s in stats}=={
        (w,h,wave) for w,h in ((844,390),(390,844)) for wave in (3,4)}
    for run in e['stress']['runs']:
        s=run['stats']
        assert len(run['frames'])==60 and s['sampledIntervals']==59 and s['wave']==run['wave']
        check_callbacks([f['t'] for f in run['frames']],s['callbackHz'],s['intervalMs']['p95'],
                        s['intervalMs']['max'],s['intervalsOver50ms'])
    return dict(version=live['version'],frames=live['frames'],lawn=live['lawnPixels'],
                changed={k:v['changed'] for k,v in live['effects'].items()},stress=stats)

def flight(kind,digest,base=C):
    report=read(base/('flight-stress-'+kind)/'results.json')
    assert report['sha256']==digest and len(report['rows'])==2 and not report['errors']
    for row in report['rows']:
        assert row['unchanged'] and row['advanced'] and row['initial']['shots']==57
        assert [t['pick'] for t in row['taps']]==[0,1,2] and all(t['count']==1 and t['frozen'] for t in row['taps'])
    return [{k:row[k] for k in ('resumedViewport','initial','p95Ms','shotCostMs')} for row in report['rows']]

def features(digest):
    # Receipts are deliberately separate from the historical 97-job suite.
    base=D/'features'
    logs={}
    names={'plant-pick-regression','track-and-people','frames','enemies','gallery','gallery-check',
           'frame-evidence','paired','tables','combined','plants','plant-check','plant-review'}
    engines=['chromium','webkit']
    names.update(task+'-'+kind for kind in engines for task in
                 ['rotation','crowded','plant-pick-ui','plant-pick-layout','plant-pick-duel'])
    for name in sorted(names):
        record=read(base/(name+'.json'))
        assert record['code']==0 and record['sha256']==digest and record['name']==name,name
        for key in ['PLANT_PICK_PIXELS','PLANT_PICK_REQUIRE_INTEGRATED','ARENA_MOTION_REQUIRE_INTEGRATED']:
            assert record['environment'][key]=='1'
        log=base/record['log']
        logs[name]=sha(log)
        if name in ('plant-pick-regression','track-and-people'):
            counts={k:int(n) for k,n in re.findall(r'^# (tests|pass|fail|skipped|cancelled|todo) (\d+)',log.read_text('utf8'),re.M)}
            assert counts['tests']==counts['pass']>=(187 if name=='plant-pick-regression' else 53)
            assert not any(counts[k] for k in ('skipped','todo','cancelled','fail'))
    baseline=sha(D/'previous-3.6.0.html')
    assert baseline==sha(ROOT/'.build/integration360/independent.html')=='98285b4f94fc5437afca6ffd6ea0b4d0408e4ac7394e150001f5b4ab3f96d16a'
    old=read(ROOT/'.build/integration360/acceptance.json')['files']
    for name,meta in old.items():
        if name!=PAGE.name:assert sha(ROOT/name)==meta['sha256']
    a=D/'arena-motion'
    info={}
    for kind in engines:
        folder=D/'plant-pick'/kind
        ui,layout,duel=[read(folder/(n+'.json')) for n in ('report','layout','duel')]
        for report in [ui,layout,duel]:
            assert report['integrated'] is True and report['source']==report['fixture']==digest
            assert report['passed'] and not report['errors'] and report['browserName']==kind
        assert len(ui['passed'])==7 and len(ui['layouts'])==35
        rows=layout['layouts']
        assert len(rows)==256 and layout['views']==128 and all(not v['issues'] for v in rows)
        assert sum(v['profiles'] for v in rows)==8064 and min(v['tap'] for v in rows)>=43.9
        assert len(duel['layouts'])==21 and len(duel['steps'])==5 and duel['replaySkill']['id']==7
        assert [(r['seat'],r['planted'],r['cost']) for r in duel['rounds']]==[(1,6,125),(2,57,250)]
        raw=read(a/kind/'frames.json')
        assert raw['sourceHash']==digest and len(raw['cases'])==6 and len(raw['extra'])==42
        assert [r['id'] for r in raw['roster']]==list(range(58))
        seats=raw['roster']+[s for group in raw['cases']+raw['extra'] for s in group['seats']]
        assert len(seats)==228 and all(len(s['poses'])==43 and min(s['minDiff'],s['jointDiff'])>0 for s in seats)
        enemy=read(a/'enemies'/digest[:12]/(kind+'.json'))
        assert enemy['identical'] and enemy['candidate']==digest and enemy['baseline']==baseline and len(enemy['rgbaHashes'])==380
        rotation=read(a/'compat'/digest[:12]/'rotation'/kind/'result.json')
        assert rotation['passed'] and rotation['sha256']==digest and len(rotation['cases'])==6
        checks=read(a/'gallery/review.json')[kind]['checks']
        assert len(checks)==3 and all(r['states']==128 and r['tiles']==1216 for r in checks)
        paired=read(a/'perf/serial'/(kind+'-paired.json'))
        assert paired['passed'] and paired['mode']=='paired' and not paired['smoke']
        assert paired['inputSha256']=={'baseline':baseline,'candidate':digest}
        runs=paired['runs']
        assert len(runs)==12 and {(r['variant'],r['count'],r['width']) for r in runs}=={
            (v,n,w) for v in ('baseline','candidate') for n in (2,3,4) for w in (390,844)}
        for r in runs:
            n=r['count']
            assert r['damage']==[1166]*n and r['correct']==[5]*n and r['frames']
            assert not r['errors'] and not r['requests']
            assert all(f['passes']==1 and f['nodes']==(n if r['variant']=='candidate' else 0) for f in r['frames'])
            s=r['stats']
            gaps=s['intervalMs']
            assert len(r['frames'])==s['samples']
            check_callbacks([f['t'] for f in r['frames']],s['callbackHz'],gaps['p95'],gaps['max'],
                            gaps['over50'],gaps['over100'])
        info[kind]=dict(integrated=True,layoutChecks=sum(r['count'] for r in rows),rounds=duel['rounds'],
             winner=duel['winner'],poses=sum(len(s['poses']) for s in seats),
             performance=[dict(count=r['count'],width=r['width'],variant=r['variant'],stats=r['stats']) for r in runs])
    perf=read(D/'serial/combined.json')
    assert perf['sha256']==digest and perf['routingPassed'] and len(perf['runs'])==4
    assert {(r['engine'],r['width'],r['height']) for r in perf['runs']}=={
        (k,w,h) for k in engines for w,h in ((390,844),(844,390))}
    stages=[]
    for row in perf['runs']:
        assert not row['errors'] and not row['requests']
        assert row['ext']=={'chromium':'apk','webkit':'ipa'}[row['engine']]
        assert [s['name'] for s in row['stages']]==['pick1','pick2','duel','coop','pickReturn','swap']
        for stage in row['stages']:
            assert not stage['detached'] and stage['times'][-1]-stage['times'][0]>=2500
            times,counts,s=stage['times'],stage['counts'],stage['stats']
            check_callbacks(times,s['hz'],s['intervalP95'],s['intervalMax'],s['over50'],s['over100'])
            assert len(counts)==len(times)
            for key in ('preview','plant','field','detached'):
                assert counts[-1][key]-counts[0][key]==stage[key]
            stages.append(dict(engine=row['engine'],version=row['version'],width=row['width'],height=row['height'],
                               name=stage['name'],samples=len(times),**s))
            assert bool(stage['preview'])==stage['name'].startswith('pick')
            assert bool(stage['plant'])==(stage['name']=='coop')
            assert bool(stage['field'])==(stage['name']=='swap')
            if stage['name']=='coop':
                assert stage['seats']==4 and stage['plant']==4*(len(times)-1)
            if stage['name']=='swap':
                assert stage['field']==len(stage['times'])-1 and stage['countdown'][0]>stage['countdown'][1]
    return dict(jobs=len(names),logs=logs,engines=info,combined=sha(D/'serial/combined.json'),stages=stages)


def webkit_measurements(summary):
    # A successful probe certifies coverage. Report long intervals separately.
    runs=summary['features']['engines']['webkit']['performance']
    candidate=[r['stats'] for r in runs if r['variant']=='candidate']
    dense=summary['serial']['engines']['webkit']['stress']
    def span(values):
        return [min(values),max(values)]
    return dict(coopHz=span([s['callbackHz'] for s in candidate]),
                coopP95Ms=span([s['intervalMs']['p95'] for s in candidate]),
                intervals=sum(s['samples']-1 for s in candidate),
                over100ms=sum(s['intervalMs']['over100'] for s in candidate),
                level50IsolatedP95Ms=span([s['intervalMs']['p95'] for s in dense]),
                level50IsolatedOver50ms=sum(s['intervalsOver50ms'] for s in dense))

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
    serial=D/'isolated'
    repeated=['foe-scene-webkit']+[name+'-'+k for k in kinds for name in ('engine','flight-stress')]
    for name in repeated:
        repeat=read(serial/(name+'.json'))
        assert repeat['code']==0 and repeat['sha256']==digest,name
        if 'probe' in repeat:
            assert repeat['probe']==sha(ROOT/repeat['cmd'][1])
    log=(C/'unit.log').read_text('utf8')
    counts={k:int(n) for k,n in re.findall(r'^# (tests|pass|fail|skipped|cancelled|todo) (\d+)',log,re.M)}
    assert counts['pass']==counts['tests']>=552 and not any(counts[x] for x in ('fail','cancelled','skipped','todo'))
    ios=(C/'ios-unit.log').read_text('utf8')
    # unittest writes to stderr. A buffered IPA diagnostic on stdout can
    # appear after its final OK when both streams go to one file.
    assert re.search(r'^Ran 6 tests in [\d.]+s\s+OK$', ios, re.M)
    assert not re.search(r'^(?:FAIL|ERROR|FAILED)\b', ios, re.M)
    assert read(D/'gallery/comparison.json')['sha256']==digest
    art=read(D/'art/audit.json')
    assert art['build']==digest and len(art['cards'])==24 and not art['humanReview']
    multi=read(D/'multi-review/report.json')
    assert read(D/'multi-review/recheck.json')['comparison']['page']==digest
    boards=read(D/'multi-review/boards-integration390.json')
    assert boards['sha256']==digest and boards['panels']==20 and boards['links']==43
    assert multi['sha256']==digest and len(multi['cases'])==6
    for kind in kinds:
        checks=multi['checks'][kind]
        assert (checks['questionStates'],checks['uiPasses'],checks['rotations'])==(16776,45,6)
        rotation=read(C/('people-skill-rotation-'+kind)/'result.json')
        assert rotation['sha256']==digest and len(rotation['cases'])==6
        assert all(v['pausedSelection'] and v['allTapped'] for v in rotation['cases'])
    views=read(C/'viewport-check.log')
    assert len(views)==2 and all(r['sha256']==digest and r['checks']==700 and r['rejectedMasks']==416 for r in views)
    summary=dict(files=files,new=check_new(digest),features=features(digest),special=check_special(digest),checks=len(records),unit=counts,iosTests=6,history=read(D/'multi-review/history.json')['preview'],
                 arena=multi['checks'],viewport=views,audio=check_audio(digest),visibility=check_plants(digest,log),
                 scenes={k:scene(k,digest) for k in kinds},flight={k:flight(k,digest) for k in kinds},
                 engines={k:engine(k,digest) for k in kinds},pending=['Android device','iOS signing and device','24 artwork approvals'],
                 receipts={n:sha(C/(n+'.json')) for n in sorted(records)})
    summary['serial']=dict(checks=len(repeated),scene=scene('webkit',digest,serial),
                           engines={k:engine(k,digest,serial) for k in kinds},
                           flight={k:flight(k,digest,serial) for k in kinds})
    wk=summary['desktopWebKit']=webkit_measurements(summary)
    if 'SKIP native mix' in (C/'audio-mix-webkit.log').read_text('utf8'):
        summary['pending'].append('WebKit native audio mix')
    if wk['over100ms']:
        summary['pending'].append('Desktop WebKit co-op smoothness review')
    if wk['level50IsolatedOver50ms']:
        summary['pending'].append('WebKit level 50 long callback intervals')
    (D/'acceptance.json').write_text(json.dumps(summary,indent=2,ensure_ascii=False)+'\n',encoding='utf8')
    (D/'SHA256SUMS.txt').write_text(''.join(m['sha256']+'  '+n+'\n' for n,m in files.items()),encoding='utf8')
    print('PASS',len(records),'jobs',summary['features']['jobs'],'feature jobs',
          summary['special']['jobs'],'special jobs',summary['new']['jobs'],'3.9.0 jobs',counts['pass'],'unit cases, APK & IPA',digest)
    print('Isolated probes',len(repeated),'desktop WebKit callback measurements',wk)
    return 0

if __name__=='__main__':
    sys.exit(accept())
