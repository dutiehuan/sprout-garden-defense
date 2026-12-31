// node qa/rc390_engine.cjs chromium|webkit entry.html .build/out [renderer.json]
// Pair the byte-identical, offline renderer test with a separate stress fixture.
// Timings are observations, never a phone performance guarantee.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto'),{pathToFileURL}=require('node:url');
const {execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'..'),[kind,entry,folder,existing]=process.argv.slice(2);
const out=path.resolve(folder);
assert.ok(['chromium','webkit'].includes(kind)&&out.startsWith(path.join(root,'.build')+path.sep));
fs.mkdirSync(out,{recursive:true});
process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.join(root,'.build/webkit-check/browsers');
const pw=require(require.resolve('playwright',{paths:[path.join(root,'.build/webkit-check'),root]}));
const sha=data=>createHash('sha256').update(data).digest('hex');
const html=fs.readFileSync(entry,'utf8'),digest=sha(html);
const pixi=fs.readFileSync(path.join(root,'src/vendor/pixi/pixi.min.js'),'utf8').replaceAll('\r\n','\n');
assert.ok(html.includes(pixi.replace(/\/\/# sourceMappingURL=.*$/m,'')));
assert.ok(html.includes('<meta name="application-version" content="3.9.0">'));
const renderer=path.resolve(existing||path.join(out,'renderer.json'));
if(!existing)execFileSync(process.execPath,[path.join(root,'tests/renderer.cjs'),kind,entry,out],{stdio:'inherit'});
const proof=JSON.parse(fs.readFileSync(renderer,'utf8'));
assert.equal(proof.sha256,digest);
assert.equal(proof.kind,kind);
assert.deepEqual(proof.runs.map(r=>r.mode),['normal','immediate','late']);
for(const r of proof.runs){
 assert.equal(r.version,'8.24.0');
 assert.deepEqual(r.errors,[]);
 assert.deepEqual(r.remote,[]);
 assert.equal(r.initialized,r.mode!=='immediate');
 assert.equal(r.init,1);
 assert.ok(r.strikes>0&&r.labels>0);
 if(r.mode==='normal'){
  assert.deepEqual(r.warnings,[]);
  assert.equal(r.ticker,false);
  assert.equal(r.released,2);
  assert.equal(r.lawn,r.frames.garden);
  assert.equal(r.lawnPixels.length,2);
  assert.ok(r.lawnPixels.every(p=>p.identical===p.samples&&p.samples>1000));
  assert.ok(r.fourSeatFrames>0&&r.fourSeatFrames<r.frames.arena);
  assert.equal(r.calls['arena-7'],r.fourSeatFrames);
  for(const [name,count] of Object.entries({home:1,garden:10,arena:7})){
   assert.ok(r.frames[name]>1);
   for(let i=0;i<count;i++)assert.equal(r.calls[name+'-'+i],r.frames[name]);
  }
  for(const scene of ['garden','arena']){
   const e=r.effects[scene];
   assert.ok(e.peakParticles>0&&e.particles>0&&e.animation>1);
   assert.ok(new Set(e.frames).size>1&&e.changed.particles>0&&e.changed.animation>0);
  }
 }else{
  assert.deepEqual(r.frames,{});
  assert.deepEqual(r.effects,{});
  assert.ok(r.strikes&&r.labels&&r.warnings.length===1);
 }
}

// Stress the shipping tick and paint functions. Compress one entire wave
// into the visible lanes at once, preserving enemy types, rows and health.
// Advance the same two 1/60 s ticks per draw regardless of desktop speed.
function install(){
 window.measureDense=async wave=>{
  const deck=[1,5,10,13,22,24,32];
  Math.random=seeded(3500+wave);
  inGarden=true;
  reset(50,deck);
  sheet.close();
  engine.enter('garden');
  resize();
  game.plants=[];game.foes=[];
  for(let row=0;row<ROWS;row++)for(let col=0;col<5;col++)put(deck[(row+col)%deck.length],row,col,false);
  const entries=game.queue.filter(q=>q.wave===wave);
  const lanes=Array(ROWS).fill(0);
  for(const q of entries)spawn(q.row,q.type,midX(5)+lanes[q.row]++*CW*.55);
  game.time=game.times[wave-1];game.wave=wave;
  game.index=game.queue.filter(q=>q.wave<=wave).length;
  game.kills=game.initial.length+game.index-entries.length;
  start();speed=2;
  toggleSkill();targetSkill(game.plants[12]);
  const renderer=gardenRenderer,paint=renderer.render;
  let passes=0,peakParticles=0,peakSprites=0;
  renderer.render=function(stage,...other){
   if(stage.label==='garden'){
    const light=stage.getChildByLabel('garden-lights');
    passes++;
    peakParticles=Math.max(peakParticles,light.children[0].particleChildren.length);
    peakSprites=Math.max(peakSprites,light.children.filter(c=>c.visible&&c instanceof PIXI.AnimatedSprite).length);
   }
   return paint.call(this,stage,...other);
  };
  const frames=[],flights=new Set();
  try{
   for(let i=-4;i<60;i++){
    await new Promise(requestAnimationFrame);
    const t=performance.now();
    if(i>=0){tick(1/60);tick(1/60)}
    const draw=performance.now();
    render();
    const end=performance.now();
    if(i>=0){
     frames.push({t,logicMs:draw-t,drawMs:end-draw,shots:game.shots.length,fx:game.fx.length,foes:game.foes.length});
     for(const b of game.shots)flights.add(b.flight);
    }
   }
  }finally{renderer.render=paint}
  return {level:game.level.id,wave:game.wave,foes:entries.length,lanes,plants:game.plants.length,
   boss:entries.filter(q=>foeStats[q.type].rank).map(q=>foeStats[q.type].name),passes,peakParticles,peakSprites,
   active:game.phase==='play'&&!panel,frames,flights:[...flights].sort(),simulatedSeconds:game.time-game.times[wave-1]};
 };
}
const marker='reset(profile.last,profile.deck);';
assert.equal(html.split(marker).length,2);
const fixture=path.join(out,'dense.html');
fs.writeFileSync(fixture,html.replace(marker,()=>'('+install.toString()+')();'+marker));
const round=x=>Math.round(x*100)/100;
function timing(values){
 const sorted=[...values].sort((a,b)=>a-b);
 const q=p=>round(sorted[Math.ceil(sorted.length*p)-1]);
 return {median:q(.5),p95:q(.95),max:q(1)};
}
async function run(){
 const browser=await pw[kind].launch(kind==='chromium'?{channel:'msedge'}:{});
 const report={kind,browser:browser.version(),sha256:digest,pixiSha256:sha(pixi),
  renderer:path.relative(out,renderer),rendererSha256:sha(fs.readFileSync(renderer)),errors:[],remote:[],
  stress:{description:'All level 50 enemies of one wave compressed into lanes at once. 25 plants, 4 warmup draws, 60 sampled draws, two fixed 1/60 s ticks per draw, offline desktop, audio muted.',runs:[]}};
 try{
  assert.equal(report.browser,proof.version);
  for(const [width,height] of [[844,390],[390,844]])for(const wave of [3,4]){
   const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:2,offline:true});
   page.on('pageerror',e=>report.errors.push(e.message));
   page.on('request',r=>{if(/^https?:/.test(r.url()))report.remote.push(new URL(r.url()).host)});
   await page.addInitScript(()=>localStorage.setItem('sprout.garden.v2',JSON.stringify({muted:true})));
   await page.goto(pathToFileURL(fixture).href);
   await page.waitForFunction(()=>typeof window.measureDense==='function');
   const row=await page.evaluate(w=>window.measureDense(w),wave);
   await page.close();
   const f=row.frames,intervals=f.slice(1).map((x,i)=>x.t-f[i].t);
   const stats={width,height,wave,peakShots:Math.max(...f.map(x=>x.shots)),peakFX:Math.max(...f.map(x=>x.fx)),
    intervalMs:timing(intervals),drawMs:timing(f.map(x=>x.drawMs)),logicMs:timing(f.map(x=>x.logicMs)),
    // Include delayed callbacks separately. Submitted draw time alone misses
    // compositor stalls, and neither metric is an on-device FPS reading.
    tickAndDrawMs:timing(f.map(x=>x.logicMs+x.drawMs)),
    intervalsOver50ms:intervals.filter(ms=>ms>50).length,sampledIntervals:intervals.length,
    callbackHz:round(59000/(f.at(-1).t-f[0].t))};
   report.stress.runs.push({...row,stats});
   assert.equal(f.length,60);
   assert.ok(intervals.every(ms=>Number.isFinite(ms)&&ms>0));
   assert.ok(f.every(x=>Number.isFinite(x.logicMs+x.drawMs)&&x.logicMs>=0&&x.drawMs>=0));
   assert.ok(row.active&&row.wave===wave&&row.level===50&&row.foes>=24&&row.plants===25);
   assert.ok(row.boss.length&&row.passes>=64&&row.peakParticles&&row.peakSprites);
   assert.equal(row.simulatedSeconds,2);
   assert.deepEqual(row.flights,['arc','burst','fuse','pierce','scatter','seek','straight']);
   console.log(kind,row.boss,row.foes,stats);
  }
  assert.deepEqual(report.errors,[]);assert.deepEqual(report.remote,[]);
  assert.equal(sha(fs.readFileSync(entry)),digest);
  report.passed=true;
 }finally{
  fs.writeFileSync(path.join(out,'engine.json'),JSON.stringify(report,null,2)+'\n');
  await browser.close();
 }
}
run().catch(e=>{console.error(e);process.exitCode=1});
