// node tests/rotation-grid.cjs chromium|webkit [entry.html] [output-dir]
// Synthetic primary pointer events, not physical touchscreen input.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto'),{pathToFileURL}=require('node:url');
const root=path.resolve(__dirname,'..'),engine=process.argv[2]||'chromium';
const dir=path.resolve(process.argv[4]||path.join(root,'.build/grid-'+engine));
assert.ok(['chromium','webkit'].includes(engine)&&dir.startsWith(path.join(root,'.build')+path.sep));
fs.mkdirSync(dir,{recursive:true});
function probe(){
 let matrix,focus,labels=[];
 const garden=drawGarden,focusFn=cellFocus,status=drawWaveStatus,text=label;
 drawGarden=function(...args){matrix=c.getTransform();garden(...args)};
 cellFocus=function(row,col,...args){focus=[row,col];focusFn(row,col,...args)};
 drawWaveStatus=function(){labels=[];status()};
 label=function(t,...args){
  text(t,...args);
  if(!/^(击退 |下一波 |第 [23] 波来袭|末波 |最后一波)/.test(t))return;
  const [x,y]=args,m=c.measureText(t),tx=c.getTransform();
  labels.push({text:t,left:tx.transformPoint({x:x-m.actualBoundingBoxLeft,y}).x,
   right:tx.transformPoint({x:x+m.actualBoundingBoxRight,y}).x});
 };
 function tap(type,pt){
  view.dispatchEvent(new PointerEvent(type,{pointerType:'touch',pointerId:1,isPrimary:true,
   clientX:Math.round(pt.x),clientY:Math.round(pt.y),button:0,buttons:type==='pointerup'?0:1}));
 }
 function setSize(w,h,l,t){
  const s=document.documentElement.style;
  for(const [k,v] of Object.entries({left:l,top:t,right:innerWidth-w-l,bottom:innerHeight-h-t}))s.setProperty('--safe-'+k,v+'px');
 }
 function target(x,y){
  const pos=matrix.transformPoint({x,y}),b=view.getBoundingClientRect();
  return {x:b.left+pos.x*b.width/view.width,y:b.top+pos.y*b.height/view.height};
 }
 window.check=function(){
  closePanel();reset(50);inGarden=true;muted=true;
  const results=[];
  // Exercise both sides of the 0.69 and 1.08 aspect ratio cutovers.
  // Obtain coordinates from the live drawing transform, then go through a
  // different paused layout and tap before the resize observer can run.
  for(const [w,h,l,t] of [[430,625,21,34],[432,625,19,31],[431.25,625,12.5,31.75],[540,500,23,14],[539.5,500,17,14],[813,361,39.5,12.25]]){
   setSize(w,h,l,t);refreshGardenView();render();
   const targets=[];
   for(let r=0;r<5;r++)for(let j=0;j<9;j++){
    const centre=target(midX(j),midY(r));
    const inside=target(midX(j)+(j%2?1:-1)*(CW/2-7),midY(r)+(r%2?1:-1)*(CH/2-7));
    targets.push({r,j,centre,inside});
   }
   const row={safe:[w,h,l,t],mode:tall?'tall':vertical?'square':'wide',cells:0,nearEdges:0,issues:[],labels:[]};
   pausePanel();setSize(706,341,11,90);refreshGardenView();
   closePanel();setSize(w,h,l,t);
   for(const {r,j,centre,inside} of targets){
    game.plants=[];game.drops=[];game.fx=[];game.cd[0]=0;game.pick=0;game.gold=999;focus=null;
    tap('pointerdown',centre);tap('pointerup',centre);
    if(game.plants.length!==1||!findPlant({row:r,col:j}))row.issues.push({case:'plant',r,j});else row.cells++;
    game.pick=SHOVEL;tap('pointermove',inside);render();
    if(!focus||focus[0]!==r||focus[1]!==j)row.issues.push({case:'hover',r,j,focus});
    tap('pointerdown',inside);tap('pointerup',inside);
    if(game.plants.length)row.issues.push({case:'remove',r,j});else row.nearEdges++;
   }
   for(const [wave,warning,banner,expect] of [[2,false,1,'第 2 波来袭'],[3,false,1,'第 3 波来袭'],[3,false,0,'下一波 00:05'],[3,true,0,'末波 00:01'],[4,true,0,'最后一波']]){
    Object.assign(game,{phase:'play',kills:game.total-1,wave,warning,banner,time:game.times[3]-(warning?.12:4.1)});
    note('第 1、2、3、4、5 行缺少火力，记得补防！',3);render();
    const [x,y,width]=waveRect(),m=c.getTransform();
    const start=m.transformPoint({x,y}).x,end=m.transformPoint({x:x+width,y}).x,mid=(start+end)/2;
    const slack=Math.min(labels[0].left-start,mid-labels[0].right,labels[1].left-mid,end-labels[1].right);
    if(labels.length!==2||labels[0].text!=='击退 96 / 97'||labels[1].text!==expect||!(slack>0))row.issues.push({case:'wave',labels,expect,slack});
    row.labels.push({wave,caption:labels[1].text,marginPx:+slack.toFixed(2)});
   }
   game.phase='ready';results.push(row);
  }
  return {dpr:devicePixelRatio,results};
 };
}
async function run(){
 const entry=process.argv[3]||path.join(root,'萌芽保卫战.html');
 const source=fs.readFileSync(entry,'utf8'),marker='reset(profile.last,profile.deck);';
 const file=path.join(dir,engine+'.html'),sha256=createHash('sha256').update(source).digest('hex');
 assert.equal(source.split(marker).length,2);
 fs.writeFileSync(file,source.replace(marker,()=>'('+probe.toString()+')();'+marker));
 const b=await require('playwright')[engine].launch(engine==='chromium'?{channel:'msedge'}:{});
 const errors=[],runs=[];
 try{
  for(const deviceScaleFactor of [1,1.25]){
   const page=await b.newPage({viewport:{width:911,height:733},deviceScaleFactor,hasTouch:true});
   page.on('pageerror',err=>errors.push(err.message));
   await page.goto(pathToFileURL(file).href);
   runs.push(await page.evaluate(()=>window.check()));await page.close();
  }
  for(const run of runs){
   assert.deepEqual(run.results.map(r=>r.mode),['tall','square','square','wide','square','wide']);
   for(const r of run.results)assert.ok(r.cells===45&&r.nearEdges===45&&r.labels.length===5);
  }
  const issues=runs.flatMap(row=>row.results.flatMap(r=>r.issues));
  fs.writeFileSync(path.join(dir,engine+'.json'),JSON.stringify({engine,sha256,runs,errors},null,2)+'\n');
  console.log(engine,sha256,'errors',errors,'issues',issues.length,issues.slice(0,3),'minimum margin in bitmap pixels',Math.min(...runs.flatMap(row=>row.results.flatMap(r=>r.labels.map(l=>l.marginPx)))));
  assert.equal(errors.length+issues.length,0);
 }finally{await b.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1});
