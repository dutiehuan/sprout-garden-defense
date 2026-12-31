// node qa/skill_perf330.cjs .build/rc330-close/perf [candidate.html]
// Hold the 3.3.0 battlefield constant, swapping only the cast that generates
// the visual records. R2 records still use the ordinary text/frost paths.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto'),{pathToFileURL}=require('node:url');
const root=path.resolve(__dirname,'..'),out=path.resolve(process.argv[2]);
const hash=s=>createHash('sha256').update(s).digest('hex');
const reference=fs.readFileSync(path.join(root,'.build/rc320-r2/release/萌芽保卫战.html'),'utf8');
const source=fs.readFileSync(process.argv[3]||path.join(root,'萌芽保卫战.html'),'utf8');
assert.equal(hash(reference),'64df5d46b6eacdb0b4c0c843c5de19fc83f06dd26580d9b7daa72686dd749711');
const oldCast=reference.match(/function signatureCast\(p,manual\)[\s\S]*?(?=function skillStep\()/)[0];
const marker='reset(profile.last,profile.deck);';
assert.equal(source.split(marker).length,2);
assert.ok(out.startsWith(path.join(root,'.build')+path.sep));
process.env.NODE_PATH ||= path.join(root,'.build/webkit-check/node_modules');
process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.join(root,'.build/webkit-check/browsers');
const pw=require(require.resolve('playwright',{paths:[process.env.NODE_PATH,root]}));

function fixture(){
 scheduleGardenFrame=()=>{};
 const next=()=>new Promise(requestAnimationFrame);
 function setup(n,targets,seed){
  closePanel();muted=true;inGarden=true;ambient=0;Math.random=seeded(seed);
  reset(50,[0,1,2,3,5,11,57]);resize();
  game.phase='play';game.ticket=1;game.foes=[];game.plants=[];game.drops=[];
  const casters=[];
  for(let col=0;col<5;col++)for(let row=0;row<5;row++){
   const i=col*5+row;
   const p=put(i<n?(i?57:11):[0,1,2,5,3][col],row,col,false);
   // Keep normal attack timers beyond the window to isolate the volley.
   p.timer=3;
   if(i<n)casters.push(p);
  }
  for(let i=0;i<targets;i++)spawn(i%5,10,midX(5)+(i/5|0)*(R-midX(5))*5/targets);
  return cast=>casters.forEach((p,i)=>{if(!cast(p,i===0))throw Error('missed cast')});
 }
 // Untimed saturation pass. Count what reaches the canvas, not just the queue.
 window.bounds=()=>{
  setup(11,45,101)(signatureCast);
  const draw=drawSkillImpact,txt=label,spark=star;
  const report={queue:game.fx.length,names:[],damage:[],glints:0,manual:false,hits:0};
  star=(...args)=>{if(args[2]===25)report.glints++;spark(...args)};
  drawSkillImpact=(f,...args)=>{
   report.names.push(f.txt);report.manual||=f.impact.manual;
   report.hits=max(report.hits,f.impact.hits.length);draw(f,...args);
  };
  label=(t,...args)=>{if(String(t).startsWith('−'))report.damage.push(t);txt(t,...args)};
  try{drawFX()}finally{drawSkillImpact=draw;label=txt;star=spark}
  report.hp=game.foes.map(e=>e.hp);
  for(let i=0;i<74;i++)engine.stepParticles(game.fx,1/60,false);
  report.remaining=game.fx.length;
  return report;
 };
 window.measure=async({casts,targets,seed,mode})=>{
  const fire=setup(casts,targets,seed),cast=mode==='r2'?referenceCast:signatureCast;
  const frames=[];
  for(let i=0;i<5;i++){await next();render()}
  for(let i=0;i<78;i++){
   await next();
   const t=performance.now();
   if(!i)fire(cast);
   tick(1/60);
   render();
   const dt=performance.now()-t;
   frames.push([t,dt,game.fx.length]);
  }
  const state=[game.time,game.gold,game.plants,game.foes,game.ticket,Math.random()];
  return {frames,state};
 };
}

function stats(values){
 const sorted=values.slice().sort((a,b)=>a-b);
 const percentile=q=>+sorted[Math.ceil(q*sorted.length)-1].toFixed(2);
 return {n:values.length,p50:percentile(.5),p95:percentile(.95),p99:percentile(.99),max:percentile(1),
  over25:values.filter(v=>v>25).length,over33:values.filter(v=>v>33).length};
}
function summary(runs){
 const times=runs.flatMap(r=>r.frames.map(f=>f[1]));
 const gaps=runs.flatMap(r=>r.frames.slice(1).map((f,i)=>f[0]-r.frames[i][0]));
 return {submitMs:stats(times),callbackMs:stats(gaps)};
}
async function sample(kind,file){
 const browser=await pw[kind].launch(kind==='chromium'?{channel:'msedge'}:{});
 const viewport={width:844,height:390},deviceScaleFactor=2;
 const data={kind,version:browser.version(),viewport,deviceScaleFactor,sha256:hash(source),
  reference:hash(reference),cast:hash(oldCast),probe:hash(fs.readFileSync(file)),runs:[],errors:[]};
 try{
  const page=await browser.newPage({viewport,deviceScaleFactor,reducedMotion:'no-preference'});
  page.on('pageerror',e=>data.errors.push(e.message));
  await page.goto(pathToFileURL(file).href);
  const b=data.bounds=await page.evaluate(()=>bounds());
  assert.deepEqual([b.queue,b.names.length,b.damage.length,b.glints,b.manual,b.hits,b.remaining],[638,3,5,10,true,5,0]);
  assert.deepEqual(b.hp,Array(45).fill(1135));
  for(const mode of ['r2','enhanced'])await page.evaluate(params=>measure(params),{casts:3,targets:25,seed:101,mode});
  for(let i=0;i<4;i++)for(const casts of i%2?[3,1]:[1,3]){
   const params={casts,targets:casts===1?15:25,seed:755+i};
   let paired;
   for(const mode of i===1||i===2?['enhanced','r2']:['r2','enhanced']){
    const run=await page.evaluate(params=>measure(params),{...params,mode});
    const {frames}=run;
    assert.equal(frames.length,78);
    assert.equal(frames[0][2],(params.targets+13)*casts);
    assert.equal(frames[73][2],0);
    assert.ok(frames.every(([t,dt,n],j)=>dt>=0&&(!j||(t>frames[j-1][0]&&n<=frames[j-1][2]))));
    const state=hash(JSON.stringify(run.state)),queue=frames.map(f=>f[2]);
    if(paired)assert.deepEqual({state,queue},paired);
    paired={state,queue};
    data.runs.push({...params,mode,state,frames});
   }
  }
  assert.deepEqual(data.errors,[]);
  data.summary={};
  for(const casts of [1,3])for(const mode of ['r2','enhanced']){
   const rows=data.runs.filter(r=>r.casts===casts&&r.mode===mode);
   data.summary[casts+'-'+mode]=summary(rows);
  }
  console.log(kind,JSON.stringify(data.summary));
 }finally{
  await browser.close();
  fs.writeFileSync(path.join(out,kind+'.json'),JSON.stringify(data,null,2));
 }
}
async function main(){
 fs.mkdirSync(path.dirname(out),{recursive:true});fs.mkdirSync(out);
 const file=path.join(out,'probe.html');
 const probe=oldCast.replace('function signatureCast','function referenceCast')+'('+fixture.toString()+')();';
 fs.writeFileSync(file,source.replace(marker,()=>probe+marker));
 for(const kind of ['chromium','webkit'])await sample(kind,file);
}
main().catch(e=>{console.error(e);process.exitCode=1});
