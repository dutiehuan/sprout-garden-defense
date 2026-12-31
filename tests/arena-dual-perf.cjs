'use strict';
// Exercise the entire live page. No manual rendering, skipping effects, forced
// frame intervals or screenshots during the measurement window.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const fixture=require('./arena-dual-fixture.cjs');
const {html,meta}=fixture.mount();
const engine=process.argv[2]||'chromium',out=fixture.out(engine);
fs.mkdirSync(out,{recursive:true});
const report={...meta,engine,dpr:2,muted:true,runs:[],errors:[]};
function summary(v){
 const a=v.slice().sort((a,b)=>a-b);
 return {p95:+a[Math.ceil(a.length*.95)-1].toFixed(2),peak:+a.at(-1).toFixed(2)};
}
async function run(){
 const browser=await require('playwright')[engine].launch(engine==='chromium'?{channel:'msedge'}:{});
 report.version=browser.version();
 try{
  for(const [width,height] of [[844,390],[390,844]]){
   const page=await browser.newPage({hasTouch:true,viewport:{width,height},deviceScaleFactor:2});
   page.on('pageerror',err=>report.errors.push(err.message));
   const url='http://dual-perf.test/';
   await page.route('**/*',r=>r.request().url()===url?r.fulfill({body:html,contentType:'text/html; charset=utf-8'}):r.abort());
   await page.goto(url);
   await page.waitForFunction(()=>window.dualTest);
   await page.evaluate(wide=>{
    for(const [key,px] of Object.entries({left:wide?47:0,right:wide?47:0,top:wide?0:47,bottom:wide?21:34}))
     document.documentElement.style.setProperty('--safe-'+key,px+'px');
    dualTest.mute();dualTest.unlock();dualTest.hold(true);
    for(const n of [1,2])localStorage.setItem('sprout.plant-pick.v1.dual-p'+n+'.7',JSON.stringify([32,7,5,11,0,3,57]));
    dualTest.open();
   },width>height);
   for(const key of ['dual-pick','pp-start','pp-start'])await page.locator('[data-'+key+']').tap();
   await page.waitForSelector('.ad-live');
   const counts=await page.evaluate(()=>{
    const m=dualTest.match;
    for(const [i,l] of m.lanes.entries()){
     l.gold=1000;
     for(let j=0;j<4;j++)if(!m.select(i,j)||!m.cell(i,j))throw Error('压力场种植失败');
     // Keep the eight casters on screen under sustained bites. No damage,
     // animation or sound path is bypassed. Only the test HP pool changes.
     for(const p of l.plants)p.hp=2000;
     // Simulate a late push. Use the real collision, walking, biting, projectile,
     // cooldown and impact paths with 12 extra-wave armoured enemies per side.
     const walker=l.foes[0];
     l.foes=Array.from({length:12},(_,j)=>({...walker,t:2,hp:1080,maxHp:1080,speed:22,
      stride:j*.67,serial:j,seed:j*.8,x:1.04+j*.335}));
    }
    dualTest.hold(false);
    return m.lanes.map(l=>[l.plants.filter(Boolean).length,l.foes.length]);
   });
   assert.deepEqual(counts,[[4,12],[4,12]]);
   await page.waitForTimeout(650);
   const records=await page.evaluate(()=>new Promise((resolve,reject)=>{
    const rows=[];
    const timeout=setTimeout(()=>reject(Error('未收到实战帧')),9500);
    dualTest.measure(({start,end,update,lanes})=>{
     const metrics=lanes.map(l=>[l.plants.filter(Boolean).length,l.foes.length,l.shots.length,l.fx.length]);
     rows.push({start,work:end-start+update,metrics,tm:dualTest.match.time});
     if(rows.length===1)for(let i=0;i<2;i++)dualTest.match.cell(i,1);
     if(start-rows[0].start>=3300){
      dualTest.measure(null);clearTimeout(timeout);resolve(rows);
     }
    });
   }));
   const dt=records.slice(1).map((r,i)=>r.start-records[i].start);
   const hz=1000*dt.length/(records.at(-1).start-records[0].start);
   const totals=records.map(({metrics:[a,b]})=>a.map((v,i)=>v+b[i]));
   const peak=totals[0].map((_,i)=>Math.max(...totals.map(r=>r[i])));
   const low=totals[0].map((_,i)=>Math.min(...totals.map(r=>r[i])));
   const stats={width,height,frames:records.length,hz:+hz.toFixed(2),gap:summary(dt),work:summary(records.map(r=>r.work)),
    over50:dt.filter(v=>v>50).length,over100:dt.filter(v=>v>100).length,peak,low};
   console.log(JSON.stringify(stats));
   report.runs.push({...stats,records});
   assert.equal(peak[0],8);
   assert.equal(low[0],8);
   assert.ok(peak[1]>=20&&peak[2]>0&&peak[3]>0);
   assert.ok(records.at(-1).tm>records[0].tm+2);
   await page.screenshot({path:path.join(out,'dense-'+width+'.png')});
   await page.close();
  }
  assert.deepEqual(report.errors,[]);
  if(process.env.ARENA_DUAL_MIN_HZ)for(const r of report.runs)assert.ok(r.hz>=Number(process.env.ARENA_DUAL_MIN_HZ));
 }finally{
  fs.writeFileSync(path.join(out,'perf.json'),JSON.stringify(report,null,2));
  await browser.close();
 }
}
run().catch(e=>{console.error(e);process.exitCode=1});

