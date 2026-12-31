'use strict';
// node tests/rotation-sliver.cjs chromium|webkit [entry.html] [output-dir under .build]
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {pathToFileURL}=require('node:url'),{createHash}=require('node:crypto');
const root=path.resolve(__dirname,'..'),engine=process.argv[2]||'chromium';
const out=path.resolve(process.argv[4]||path.join(root,'.build/rotation-sliver',engine));
assert.ok(['chromium','webkit'].includes(engine)&&out.startsWith(path.join(root,'.build')+path.sep));
fs.mkdirSync(out,{recursive:true});
const html=fs.readFileSync(process.argv[3]||path.join(root,'萌芽保卫战.html'),'utf8');
const marker='reset(profile.last,profile.deck);',file=path.join(out,'probe.html');
assert.equal(html.split(marker).length,2);
function fixture(){
 const realStatus=drawWaveStatus;let waves=0;
 drawWaveStatus=()=>{waves++;realStatus()};
 window.slivers=()=>{
  closePanel();muted=true;inGarden=true;
  function cancel(){
   if(gardenFrame!==null)cancelAnimationFrame(gardenFrame);
   gardenFrame=null;
   if(pendingResize)cancelAnimationFrame(pendingResize);
   pendingResize=0;
  }
  function drive(now){frame(now);if(gardenFrame===null)throw Error('lost frame loop');cancel()}
  function tap(x,y){
   view.dispatchEvent(new PointerEvent('pointerdown',{pointerType:'touch',pointerId:1,isPrimary:true,button:0,clientX:x,clientY:y}));
  }
  const style=document.documentElement.style,v=window.visualViewport;
  function clip(w,h,via){
   style.setProperty('--safe-right',(via==='inset'?innerWidth-w:0)+'px');
   style.setProperty('--safe-bottom',(via==='inset'?innerHeight-h:0)+'px');
   for(const [key,value] of Object.entries({width:via==='viewport'?w:innerWidth,height:via==='viewport'?h:innerHeight}))
    Object.defineProperty(v,key,{value,configurable:true});
  }
  const rows=[];
  try{
   for(const via of ['viewport','inset'])for(const [w,h] of [[9,390],[10.5,390],[844,5],[844,7.5],[10,10],[12,10],[10,15],[20,10],[12,12]]){
    cancel();reset(50);clip(844,390,via);
    const t=game.times[3]-.15;
    Object.assign(game,{phase:'play',time:t,warning:true,wave:3,pick:0,plants:[],drops:[],gold:500,
     index:game.queue.findIndex(n=>n.wave===4),questionWait:30});
    priorTime=1000;lastCheckpoint=t;refreshGardenView();render();
    const b=view.getBoundingClientRect();
    const tx=b.left+(ox+midX(7)*scale)*b.width/view.width,ty=b.top+(oy+midY(4)*scale)*b.height/view.height;
    waves=0;clip(w,h,via);
    if(via==='viewport')v.dispatchEvent(new Event('resize'));else refreshGardenView();
    for(const now of [1100,1200,1300])drive(now);
    const frozen=game.time===t&&game.wave===3&&game.warning;
    const draws=waves,suspended=gardenSuspended;
    // A touch from the old gesture can still arrive in a tiny intersection.
    tap(Math.floor(w/2),Math.floor(h/2));
    const ignored=game.plants.length===0&&game.pick===0&&game.gold===500;
    clip(844,390,via);waves=0;
    // First tap in the restored layout, before any observer delivery.
    tap(tx,ty);
    const firstTap=game.plants.length===1&&findPlant({row:4,col:7})?.t===0;
    const repainted=waves>0;
    drive(2100);const restored=game.time===t&&game.wave===3&&game.warning;
    drive(2120);const resumed=Math.abs((game.time-t)-1/60)<1e-8;
    rows.push({via,w,h,frozen,draws,suspended,ignored,firstTap,repainted,restored,resumed});
   }
  }finally{
   delete v.width;delete v.height;
   style.removeProperty('--safe-right');style.removeProperty('--safe-bottom');
   cancel();refreshGardenView();
  }
  const usable=[];
  for(const [w,h] of [[284,160],[160,284],[160,160]]){
   reset(50);game.phase='play';game.wave=3;game.warning=true;
   clip(w,h,'inset');waves=0;refreshGardenView();
   usable.push({w,h,painted:!gardenSuspended&&waves===1,layout:tall?'tall':vertical?'square':'wide'});
  }
  clip(844,390,'inset');delete v.width;delete v.height;refreshGardenView();
  return {rows,usable};
 };
}
fs.writeFileSync(file,html.replace(marker,()=>'('+fixture.toString()+')();'+marker));
async function run(){
 const browser=await require('playwright')[engine].launch(engine==='chromium'?{channel:'msedge'}:{});
 const report={engine,sha256:createHash('sha256').update(html).digest('hex'),runs:[],errors:[]};
 try{
  for(const deviceScaleFactor of [1,2]){
   const page=await browser.newPage({viewport:{width:844,height:390},deviceScaleFactor,hasTouch:true,isMobile:true});
   page.on('pageerror',err=>report.errors.push(err.message));
   await page.goto(pathToFileURL(file).href);
   const {rows,usable}=await page.evaluate(()=>window.slivers());await page.close();
   report.runs.push({deviceScaleFactor,rows,usable});
  }
  assert.deepEqual(report.errors,[]);
  const all=report.runs.flatMap(r=>r.rows);
  const issues=all.filter(r=>!r.frozen||r.draws||!r.suspended||!r.ignored||!r.firstTap||!r.repainted||!r.restored||!r.resumed);
  console.log(engine,report.sha256,'cases',all.length,'failed',issues.length,'taps accepted in collapsed area',all.filter(r=>!r.ignored).length,'stale warning',all.filter(r=>!r.frozen).length);
  assert.equal(all.length,36);
  for(const {usable} of report.runs){
   assert.deepEqual(usable.map(r=>r.layout),['wide','tall','square']);
   assert.ok(usable.every(r=>r.painted));
  }
  assert.equal(issues.length,0);
 }finally{
  fs.writeFileSync(path.join(out,'result.json'),JSON.stringify(report,null,2));
  await browser.close();
 }
}
run().catch(error=>{console.error(error.message);process.exitCode=1});
