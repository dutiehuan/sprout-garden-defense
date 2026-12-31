// node tests/map-render.cjs chromium|webkit output-dir [entry.html] [previous.html]
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url'),{createHash}=require('node:crypto');
const root=path.resolve(__dirname,'..'),engine=process.argv[2]||'chromium';
const dir=path.resolve(process.argv[3]||path.join(root,'.build','map-'+engine));
assert.ok(['chromium','webkit'].includes(engine)&&dir.startsWith(path.join(root,'.build')+path.sep));
fs.mkdirSync(dir,{recursive:true});
function fixture(){
 const original=Cartography.paint;
 let paints=0;
 Cartography.paint=(...args)=>{paints++;return original(...args)};
 const wait=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())));
 const el=s=>sheet.querySelector(s);
 window.mapReturns=async()=>{
  paints=0;
  profile.open=50;profile.best.fill(3);profile.last=50;
  inGarden=true;reset(50);game.phase='play';
  mapPanel(home);await wait();
  const original=el('.geography');
  const state=()=>({left:el('.terrain').scrollLeft,top:el('.terrain').scrollTop,
   overview:!!el('.overview'),same:el('.geography')===original,paints});
  const trip=async selector=>{
   const view=el('.terrain');
   view.scrollLeft=107;view.scrollTop=69;
   const b=el(selector);b.focus({preventScroll:true});
   const before=state();
   b.click();await wait();
   const destination=panel,t=performance.now();
   el('.close').click();
   const ms=performance.now()-t;
   await wait();
   return {before,after:state(),destination,ms,focused:document.activeElement===b};
  };
  const atlas=await trip('.map-bottom button');
  el('[data-zoom]').click();
  const confirm=await trip('[data-level="1"]');
  el('.map-bottom button').click();
  return {atlas,confirm};
 };
 window.returnRotated=async()=>{
  el('.close').click();await wait();
  const v=el('.terrain').getBoundingClientRect(),b=el('.current b').getBoundingClientRect();
  return {visible:b.left>=v.left&&b.top>=v.top&&b.right<=v.right&&b.bottom<=v.bottom,
   overview:!!el('.overview'),paints};
 };
 window.mapUnlock=async()=>{
  profile.open=5;profile.last=5;profile.best.fill(0,5);
  profile.nextGate=GameSettingsRules.gateFor(profile.open,profile.best,null,1);
  mapPanel(home);await wait();
  const before=paints;
  el('[data-map="1"]').click();
  const q=Study.review(recent.at(-1));
  const correct=q.choices[q.answer];
  [...sheet.querySelectorAll('.choice')].find(b=>b.textContent.slice(1)===correct).click();
  el('[data-next]').click();
  const destination=panel;
  el('.close').click();await wait();
  return {destination,opened:profile.open,gate:profile.nextGate,paints:paints-before,
   visible:!!el('[data-map="1"].open')&&!!el('[data-level="6"].open')};
 };
 window.paintTerrain=async open=>{
  const canvas=document.createElement('canvas');
  canvas.width=3380;canvas.height=1456;
  // Use a CPU readback surface. GPU dithering can give different hashes even
  // when the same old page draws the same map twice.
  const ctx=canvas.getContext('2d',{willReadFrequently:true}),clip=ctx.rect.bind(ctx);
  let regions=0;
  ctx.rect=(x,y,w,h)=>{
   if(w===520&&h===560)regions++;
   clip(x,y,w,h);
  };
  const t=performance.now();
  Cartography.paint(canvas,open);
  const drawMs=performance.now()-t;
  const pixels=ctx.getImageData(0,0,canvas.width,canvas.height).data;
  canvas.width=0;
  const hash=await crypto.subtle.digest('SHA-256',pixels);
  return {open,regions,drawMs,hash:Array.from(new Uint8Array(hash))};
 };
}
async function run(){
 const browser=await require('playwright')[engine].launch(engine==='chromium'?{channel:'msedge'}:{});
 const report={engine,errors:[],builds:[]};
 try{
  const pages=[];
  for(const file of [process.argv[4]||path.join(root,'萌芽保卫战.html'),process.argv[5]].filter(Boolean)){
   const html=fs.readFileSync(file,'utf8'),marker='reset(profile.last,profile.deck);';
   const target=path.join(dir,'map'+pages.length+'.html');
   assert.equal(html.split(marker).length,2);
   fs.writeFileSync(target,html.replace(marker,()=>'('+fixture.toString()+')();'+marker));
   const page=await browser.newPage();
   page.on('pageerror',e=>report.errors.push(e.message));
   await page.goto(pathToFileURL(target).href);
   pages.push(page);
   report.builds.push({sha256:createHash('sha256').update(html).digest('hex'),maps:[]});
  }
  // Every transition into a newly visible province plus the fully unlocked route.
  for(const open of [1,6,11,16,21,26,31,36,41,46,50]){
   for(const [i,page] of pages.entries()){
    const row=await page.evaluate(n=>paintTerrain(n),open);
    row.hash=Buffer.from(row.hash).toString('hex');
    report.builds[i].maps.push(row);
   }
  }
  const page=pages[0];
  await page.setViewportSize({width:390,height:667});
  report.returns=await page.evaluate(()=>mapReturns());
  await page.setViewportSize({width:844,height:390});
  report.rotated=await page.evaluate(()=>returnRotated());
  report.unlock=await page.evaluate(()=>mapUnlock());
  assert.deepEqual(report.errors,[]);
  const [current,previous]=report.builds;
  for(const [i,map] of current.maps.entries()){
   assert.equal(map.regions,Math.ceil(map.open/5),'绘制了迷雾下的区域，第 '+map.open+' 关');
   if(previous)assert.equal(map.hash,previous.maps[i].hash,'地图像素变化，第 '+map.open+' 关');
  }
  assert.equal(new Set(current.maps.map(m=>m.hash)).size,current.maps.length);
  for(const [key,trip] of Object.entries(report.returns)){
   assert.equal(trip.destination,key);
   assert.ok(trip.before.left>0);
   assert.deepEqual(trip.after,trip.before);
   assert.ok(trip.focused);
  }
  assert.deepEqual(report.rotated,{visible:true,overview:true,paints:1});
  assert.deepEqual(report.unlock,{destination:'confirm',opened:6,gate:null,paints:1,visible:true});
 }finally{
  fs.writeFileSync(path.join(dir,'map.json'),JSON.stringify(report,null,2));
  await browser.close();
 }
}
run().catch(e=>{console.error(e);process.exitCode=1});
