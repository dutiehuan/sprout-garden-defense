// node tests/arena-motion-perf.cjs [all|chromium|webkit] [paired|baseline|candidate] [smoke]
// Run alone. Compare the byte-verified 3.6.0 control to the integrated release.
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {createHash}=require('node:crypto');
const root=path.resolve(__dirname,'..'),cache=path.join(root,'.build/webkit-check');
process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.join(cache,'browsers');
const pw=require(require.resolve('playwright',{paths:[cache,root]}));
const [target='all',mode='paired',smoke]=process.argv.slice(2);
assert.ok(['all','chromium','webkit'].includes(target)&&['paired','baseline','candidate'].includes(mode));
assert.ok(!smoke||smoke==='smoke');
const dir=path.join(require('./arena-motion-fixture.cjs').outputDir,'perf',smoke||'serial');
fs.mkdirSync(dir,{recursive:true});
const digest=s=>createHash('sha256').update(s).digest('hex');
const baseline=require('./arena-motion-fixture.cjs').baselineHtml();
const sources={baseline};
if(mode!=='baseline')sources.candidate=require('./arena-motion-fixture.cjs').candidateHtml();
const injected={};
const sizes=[[844,390],[390,844]];
const cases=[2,3,4].flatMap(count=>sizes.map(([width,height])=>({count,width,height})));

// This function runs inside peopleDefensePanel, using its actual DOM handlers,
// lockouts, engine.next callback, dt clamp, simulation, and rendering order.
function instrument(){
  const frames=[],warmup=[],renderer=gardenRenderer,paint=renderer.render;
  const canvases=[...root.querySelectorAll('.pa-plant canvas.pa-live')];
  const draws=canvases.map(()=>0);
  for(const [i,canvas] of canvases.entries()){
    const ctx=canvas.getContext('2d'),clear=ctx.clearRect;
    ctx.clearRect=function(...args){draws[i]++;return clear.apply(this,args)};
  }
  let passes=0,peakParticles=0,peakFlashes=0,volleys=0,cast=false,observed=false;
  let plantMs=0,nodes=0;
  renderer.render=function(arg,...args){
    const stage=arg.container;
    if(stage?.label==='arena'){
      passes++;
      if(!observed){
        for(let i=0;i<canvases.length;i++){
          const node=stage.getChildByLabel('arena-'+(i+3)),draw=node.render;
          if(!(node instanceof PIXI.RenderContainer))throw Error('missing seat render node '+i);
          node.render=function(...args){
            const t=performance.now();
            try{return draw.apply(this,args)}
            finally{plantMs+=performance.now()-t;nodes++}
          };
        }
        observed=true;
      }
      const layer=stage.getChildByLabel('arena-lights');
      peakParticles=Math.max(peakParticles,layer.children[0].particleChildren.length);
      peakFlashes=Math.max(peakFlashes,layer.children.filter(c=>c.visible&&c instanceof PIXI.AnimatedSprite).length);
    }
    return paint.call(this,arg,...args);
  };
  // Unlike a synthetic step loop, each sampled frame receives an unmodified
  // browser RAF timestamp. Only the initial inactive part of the battle is skipped.
  const click=button=>button.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,cancelable:true,button:0}));
  return stamp=>{
    const t=performance.now(),before=now,actions=[];
    if(before>=8.1+.45*volleys&&volleys<5&&unlock.every(t=>!t)){
      for(const p of battle.getState().players){
        click(zones[p.index].querySelector('[data-choice="'+p.question.answer+'"]'));
      }
      actions.push('answer'+(++volleys));
    }
    if(before>=9.35&&!cast){
      for(const [i,button] of skills.entries()){click(button);click(plants[i])}
      actions.push('channel');
      cast=true;
    }
    const start=performance.now();
    passes=nodes=plantMs=0;draws.fill(0);motionEvents=[];
    originalFrame(stamp);
    const end=performance.now();
    const events=motionEvents.map(e=>[e.kind,e.player,e.skill?.id,e.at,e.damage]);
    const row={stamp,t,before,now,actions,events,passes,nodes,plantMs,draws:draws.slice(),
      inputMs:start-t,tickAndDrawMs:end-start,workMs:end-t};
    (before>=8.1?frames:warmup).push(row);
    if(now>=11.1){
      engine.cancel('arena',frameId);
      renderer.render=paint;
      const state=battle.getState();
      window.finishedPerf({
        pixi:PIXI.VERSION,canvasRenderer:renderer instanceof PIXI.CanvasRenderer,
        scene:engine.scene,live:canvases.length,art:plants.map(p=>p.dataset.art),
        peakParticles,peakFlashes,boss:id,phase:state.phase,hp:state.boss.hp,
        clock:state.time,damage:state.players.map(p=>p.damage),
        correct:state.players.map(p=>p.correct),warmup,frames
      });
    }
  };
}
function fixture(html){
  function replace(marker,code){
    assert.equal(html.split(marker).length,2,marker);
    html=html.replace(marker,()=>code);
  }
  // Skip the first, single-target boss attack before mounting the arena.
  // Initialize both clocks together. The second attack and every shot, heal
  // and hit then run in real time, without modifying HP or the event queue.
  replace('const initial=battle.start();','battle.start();battle.tick(7.6);const initial=battle.getState();');
  replace('stats(initial);','fx.step(initial.time);now=initial.time;stats(initial);');
  replace('const events=battle.tick(dt);','const events=motionEvents=battle.tick(dt);');
  replace('function animate(stamp){','let motionEvents;const animate=('+instrument.toString()+')();function originalFrame(stamp){');
  const start='reset(profile.last,profile.deck);home();resize();';
  replace(start,start+`
    window.runPerf=count=>new Promise(resolve=>{
      window.finishedPerf=resolve;
      Math.random=seeded(36019+count);
      const id=foeStats.filter(f=>f.rank==='final').at(-1).id;
      let lineup;
      if(typeof PeopleDefenseDraft!=='undefined'){
        const draft=PeopleDefenseDraft.create({count});
        for(let i=0;i<count;i++)draft.recommend(i);
        lineup={decks:draft.ids,difficulty:'normal'};
        if(!draft.valid(lineup))throw Error('Invalid stress-test lineup');
      }
      peopleDefensePanel(home,count,{fullscreen:false},id,lineup);
    });
  `);
  return html;
}
const round=x=>Math.round(x*100)/100;
function stats(values){
  const a=values.slice().sort((x,y)=>x-y);
  const q=p=>round(a[Math.ceil(p*a.length)-1]);
  return {median:q(.5),p95:q(.95),max:q(1),over50:a.filter(x=>x>50).length,over100:a.filter(x=>x>100).length};
}
function summarize({frames:f}){
  const intervals=f.slice(1).map((x,i)=>x.t-f[i].t);
  const times=k=>stats(f.map(x=>x[k]));
  return {samples:f.length,callbackHz:round(1000*intervals.length/(f.at(-1).t-f[0].t)),
    intervalMs:stats(intervals),tickAndDrawMs:times('tickAndDrawMs'),withInputMs:times('workMs'),
    plantsOnlyMs:times('plantMs')};
}
function validate(row){
  const {count,frames,variant}=row;
  assert.ok(row.canvasRenderer&&row.pixi==='8.24.0'&&row.scene==='arena');
  assert.ok(row.phase==='play'&&row.clock>=11.1&&row.hp===34*count);
  assert.equal(row.live,variant==='baseline'?0:count);
  assert.ok(row.warmup.length>=4&&frames.length>1&&row.peakParticles>=24&&row.peakFlashes>=1);
  for(const [i,f] of frames.entries()){
    assert.ok(f.passes===1&&f.nodes===row.live&&f.draws.length===row.live&&f.draws.every(n=>n>0));
    assert.ok(f.now>f.before&&f.tickAndDrawMs>=0&&f.workMs>=f.tickAndDrawMs&&(!i||f.t>frames[i-1].t));
  }
  const events=frames.flatMap(f=>f.events);
  assert.ok(events.some(e=>e[0]==='windup')&&events.some(e=>e[0]==='launch'));
  for(let i=0;i<count;i++){
    const seat=events.filter(e=>e[1]===i);
    assert.equal(row.correct[i],5);assert.equal(row.damage[i],1166);
    assert.equal(seat.filter(e=>e[0]==='hurt'&&e[4]>0).length,1);
    assert.deepEqual(seat.filter(e=>e[0]==='hit').map(e=>e[2]||'basic').sort(),
      ['basic','basic','basic','garden','nova','thunder']);
  }
}
async function measure(browser,{count,width,height},variant){
  const page=await browser.newPage({isMobile:true,hasTouch:true,viewport:{width,height},deviceScaleFactor:2});
  const errors=[],requests=[];
  try{
    page.on('pageerror',e=>errors.push(e.message));
    const url='https://arena-motion.invalid/';
    await page.route('**/*',route=>{
      if(route.request().url()===url)return route.fulfill({contentType:'text/html; charset=utf-8',body:injected[variant]});
      requests.push(route.request().resourceType());return route.abort();
    });
    await page.addInitScript(()=>localStorage.setItem('sprout.garden.v2',JSON.stringify({
      muted:true,open:50,best:Array(50).fill(3)
    })));
    await page.goto(url);
    await page.waitForFunction(()=>!!window.runPerf,null,{timeout:10000});
    await page.evaluate(n=>{
      window.addEventListener('error',e=>{window.perfError=e.message},{once:true});
      window.runPerf(n).then(data=>window.perfData=data,e=>window.perfError=e.message);
    },count);
    await page.waitForFunction(()=>!!window.perfData||!!window.perfError,null,{timeout:30000,polling:250});
    const fault=await page.evaluate(()=>window.perfError);
    assert.ok(!fault,fault);
    const run=await page.evaluate(()=>window.perfData);
    return {variant,count,width,height,errors,requests,...run,stats:summarize(run)};
  }catch(e){throw new Error([e.message,...errors].join('\n'))}
  finally{await page.close()}
}
async function run(kind){
  const browser=await pw[kind].launch(kind==='chromium'?{channel:'msedge'}:{});
  const report={kind,browser:browser.version(),mode,smoke:!!smoke,started:new Date().toISOString(),
    inputSha256:Object.fromEntries(Object.entries(sources).map(([key,data])=>[key,digest(data)])),
    method:'DPR 2, mobile viewport, offline fixture, muted, skip 7.6 s before panel, warm to 8.1 s, sample real RAF to 11.1 s. All seats answer five times and cast once. Tick + draw excludes input. Intervals measure performance.now() between successive callback entries. Nearest rank p95, milliseconds. Plant node totals are nested within tick + draw. Clock resolution can round small durations to zero.',
    runs:[],passed:false};
  const file=path.join(dir,kind+'-'+mode+'.json');
  const save=()=>fs.writeFileSync(file,JSON.stringify(report,null,2)+'\n');
  try{
    for(const [i,layout] of (smoke?[cases.at(-1)]:cases).entries()){
      const variants=mode==='paired'?['baseline','candidate']:[mode];
      if(i%2)variants.reverse();
      for(const variant of variants){
        const r=await measure(browser,layout,variant);
        report.runs.push(r);save();
        const s=r.stats,work=s.tickAndDrawMs,interval=s.intervalMs;
        console.log(kind,variant,r.count+'p',r.width+'x'+r.height,s.samples,'Hz',s.callbackHz,
          'work p95/max',work.p95,work.max,'interval p95/max',interval.p95,interval.max,'>50',interval.over50,
          'plants p95/max',s.plantsOnlyMs.p95,s.plantsOnlyMs.max);
        assert.deepEqual(r.errors,[]);assert.deepEqual(r.requests,[]);validate(r);
      }
    }
    report.passed=true;
  }finally{
    report.finished=new Date().toISOString();save();
    await browser.close();
  }
}
(async()=>{
  for(const key of mode==='paired'?['baseline','candidate']:[mode])injected[key]=fixture(sources[key]);
  for(const kind of target==='all'?['chromium','webkit']:[target])await run(kind);
})().catch(e=>{console.error(e);process.exitCode=1});
