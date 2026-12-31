// node tests/hud-render.cjs chromium|webkit .build/dir entry.html
// Compare visible controls against direct drawing at the very same projection.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto'),{pathToFileURL}=require('node:url');
const [engine,dir,source]=process.argv.slice(2),out=path.resolve(dir);
assert.ok(['chromium','webkit'].includes(engine)&&out.startsWith(path.resolve(__dirname,'../.build')+path.sep));
fs.mkdirSync(out,{recursive:true});
const html=fs.readFileSync(source,'utf8'),marker='reset(profile.last,profile.deck);',entry=path.join(out,'hud.html');
assert.equal(html.split(marker).length,2);

function fixture(){
 const cache=typeof hudFace==='function'?hudFace:null;
 const proto=CanvasRenderingContext2D.prototype,rect=proto.roundRect;
 let rects=0;
 proto.roundRect=function(...args){rects++;return rect.apply(this,args)};
 function paint(direct){
  if(cache)hudFace=direct?((id,state,hot,paint)=>paint()):cache;
  drawBase();
  rects=0;hud();
  return rects;
 }
 // Repeated pixel reads can switch the screen's rendering backend between
 // the cached and direct passes. Read a 1:1 copy, leaving both passes untouched.
 const sample=document.createElement('canvas');
 const sampler=sample.getContext('2d',{willReadFrequently:true});
 function pixels(boxes){
  if(sample.width!==view.width||sample.height!==view.height){
   sample.width=view.width;sample.height=view.height;
  }
  sampler.drawImage(view,0,0);
  return boxes.map(([x,y,w,h])=>sampler.getImageData(
   floor(ox+(x-6)*scale),floor(oy+(y-7)*scale),
   Math.ceil((w+12)*scale),Math.ceil((h+20)*scale)).data);
 }
 window.inspectHud=left=>{
  scheduleGardenFrame=()=>{};closePanel();inGarden=true;
  document.documentElement.style.setProperty('--safe-left',left+'px');
  reset(49);resize();muted=false;speed=1;
  const rail=tall?[4,389,1208,309]:vertical?[5,169,1206,163]:[28,133,212,665];
  const wallet=tall?[27,218,404,155]:vertical?[22,333,212,81]:[40,147,188,66];
  const boxes=[rail,wallet,shovelRect(),...topIDs.map((_,i)=>toolRect(i)),...['map','school','ultimate','atlas','change'].map(navRect)];
  const rows=[];
  function compare(name){
   const cold=paint(false),warm=paint(false),a=pixels(boxes);
   const direct=paint(true),b=pixels(boxes);
   const errors=a.map((p,i)=>{
    let sum=0,large=0;
    for(let j=0;j<p.length;j++){
     const d=abs(p[j]-b[i][j]);sum+=d;if(d>32)large++;
    }
    return {mean:sum/p.length,large:large/p.length};
   });
   rows.push({name,cold,warm,direct,mean:max(...errors.map(e=>e.mean)),large:max(...errors.map(e=>e.large))});
  }
  compare('ready');
  game.phase='play';game.gold=1234;compare('start');
  muted=true;game.pick=SHOVEL;compare('mute');speed=2;game.pick=null;hover='card7';compare('fast');hover='';
  game.ticket=1;game.charge=10.01;compare('ticket');
  game.charge=10;compare('cooldown');
  game.charge=9.25;compare('same-second');
  game.charge=0;game.casts=1;compare('available');
  game.casts=0;game.ticket=0;compare('spent');
  for(const id of [...topIDs,'map','school','ultimate','atlas','skill']){
   hover=id;compare(id);
  }
  hover='';compare('leave');
  reset(50);resize();muted=false;compare('same-map-new-level');
  if(cache)hudFace=cache;
  const tiles=cache?[...hudFaces.values()].map(f=>f.tile):[];
  return {rows,vertical,tiles:tiles.length,bytes:tiles.reduce((n,t)=>n+t.width*t.height*4,0)};
 };
}
fs.writeFileSync(entry,html.replace(marker,()=>'('+fixture.toString()+')();'+marker));
async function run(){
 const browser=await require('playwright')[engine].launch(engine==='chromium'?{channel:'msedge'}:{});
 const runs=[],errors=[];
 try{
  for(const dpr of [1.25,2]){
   const page=await browser.newPage({deviceScaleFactor:dpr});
   page.on('pageerror',e=>errors.push(e.message));
   await page.goto(pathToFileURL(entry).href);
   for(const [width,height,left] of [[844,390,47.5],[390,844,0],[720,710,0],[1440,864,0],[844,390,0]]){
    await page.setViewportSize({width,height});
    const data=await page.evaluate(l=>inspectHud(l),left);
    runs.push({width,height,left,dpr,...data});
   }
   await page.close();
  }
  assert.deepEqual(errors,[]);
  const rows=runs.flatMap(r=>r.rows);
  console.log(engine,rows.length*12,'controls',Math.max(...rows.map(r=>r.mean)),'max mean',
   Math.max(...rows.map(r=>r.large)),'max large',Math.max(...runs.map(r=>r.bytes)),'max bytes',rows[0]);
  for(const {rows,tiles,vertical} of runs){
   assert.equal(rows[0].direct-rows[0].warm,vertical?47:44,'avoid rebuilding the bank, sun counter and shovel');
   assert.equal(tiles,vertical?9:8);
   for(const row of rows){
    assert.ok(row.mean<1&&row.large<.01,row.name+' differs from direct drawing');
    if(['same-second','leave'].includes(row.name))assert.equal(row.cold,row.warm,row.name+' rebuilt controls');
   }
  }
 }finally{
  await browser.close();
  fs.writeFileSync(path.join(out,'hud.json'),JSON.stringify({engine,sha256:createHash('sha256').update(html).digest('hex'),runs,errors},null,2));
 }
}
run().catch(e=>{console.error(e);process.exitCode=1});
