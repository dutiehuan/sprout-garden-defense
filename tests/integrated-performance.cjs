// Run serially after the other browser jobs. Read the exact APK and IPA pages.
// Observe real callbacks and actual draws separately. Preview animation has its
// own cadence, so a browser callback is not a rendered card or a phone frame.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto'),{pathToFileURL}=require('node:url');
const root=path.resolve(__dirname,'..'),dir=require('./integration-dir.cjs');
const cache=path.join(root,'.build/webkit-check');
process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.join(cache,'browsers');
const pw=require(require.resolve('playwright',{paths:[cache,root]}));
const sha=file=>createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const digest=sha(path.join(root,'萌芽保卫战.html'));
const file=path.join(dir,'serial','combined.json');
function observe(){
 localStorage.setItem('sprout.garden.v2',JSON.stringify({edition:4,open:50,best:Array(50).fill(3),last:1,muted:true}));
 const proto=CanvasRenderingContext2D.prototype,clear=proto.clearRect;
 const draws={preview:0,plant:0,field:0,detached:0};
 proto.clearRect=function(...args){
  const c=this.canvas;
  const kind=c.dataset.preview!==undefined?'preview':c.classList.contains('pa-live')?'plant':null;
  if(kind){draws[kind]++;if(!c.isConnected)draws.detached++}
  return clear.apply(this,args);
 };
 window.measureStage=async duration=>{
  const field=document.querySelector('canvas.as-field');
  const remaining=()=>parseFloat(document.querySelector('.as-play [data-time]')?.textContent);
  if(field){
   // Each arenaSwapField paint starts with exactly one full-size ground blit.
   const ctx=field.getContext('2d'),blit=ctx.drawImage;
   ctx.drawImage=function(img,...args){
    if(args.length===2&&args[0]===0&&args[1]===0&&img.width===field.width&&img.height===field.height){
     draws.field++;
     if(!field.isConnected)draws.detached++;
    }
    return blit.call(this,img,...args);
   };
  }
  const frame=()=>new Promise(done=>requestAnimationFrame(()=>done(performance.now())));
  const start=await frame();
  while((await frame())-start<500){}
  const times=[],counts=[],initial=field?remaining():null;
  do{
   times.push(await frame());
   counts.push({...draws});
  }while(times.at(-1)-times[0]<duration);
  const delta=k=>counts.at(-1)[k]-counts[0][k];
  return {times,counts,preview:delta('preview'),plant:delta('plant'),detached:delta('detached'),
   field:delta('field'),countdown:field?[initial,remaining()]:null,
   cards:document.querySelectorAll('dialog[open] canvas[data-preview]').length,seats:document.querySelectorAll('.pa-live').length};
 };
}
async function scenario(browser,input,width,height){
 const page=await browser.newPage({isMobile:true,hasTouch:true,deviceScaleFactor:2,viewport:{width,height}});
 const errors=[],requests=[],stages=[];
 page.setDefaultTimeout(12000);
 page.on('pageerror',e=>errors.push(e.message));
 page.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.resourceType())});
 await page.addInitScript(observe);
 const tap=selector=>page.locator(selector).tap();
 async function measure(name){
  const row=await page.evaluate(()=>window.measureStage(2500));
  const {times,counts,cards,seats}=row;
  const elapsed=times.at(-1)-times[0],intervals=times.slice(1).map((t,i)=>t-times[i]).sort((a,b)=>a-b);
  const n=intervals.length,hz=v=>Number((1000*v/elapsed).toFixed(2));
  assert.ok(n>1&&intervals[0]>0);
  assert.equal(row.detached,0,name+' detached canvas draws');
  assert.equal(seats,name==='coop'?4:0);
  assert.equal(cards>0,name.startsWith('pick'));
  const key=seats?'plant':cards?'preview':name==='swap'?'field':null;
  const updates=key?counts.slice(1).filter((v,i)=>v[key]>counts[i][key]).length:0;
  if(cards)assert.ok(updates>1&&row.preview===updates*cards);
  else assert.equal(row.preview,0);
  if(seats)assert.equal(row.plant,n*seats);
  else assert.equal(row.plant,0);
  if(name==='swap'){
   assert.equal(row.field,n);
   assert.ok(row.countdown[0]>row.countdown[1]);
  }else assert.equal(row.field,0);
  const stats={hz:hz(n),intervalP95:intervals[Math.ceil(.95*n)-1],intervalMax:intervals.at(-1),
   over50:intervals.filter(i=>i>50).length,over100:intervals.filter(i=>i>100).length,
   observedPaintHz:key?hz(updates):null};
  stages.push({name,...row,stats});
  console.log(width,name,stats.hz,stats.intervalP95,stats.observedPaintHz);
 }
 try{
  await page.goto(pathToFileURL(input).href);
  await page.locator('.cover[data-ready]').waitFor({state:'attached'});
  await tap('.menu-item.plant-duel');await tap('[data-arena-turn]');
  for(const p of ['pick1','pick2']){
   await tap('[data-pp-fill]');
   await measure(p);
   await tap('[data-pp-start]');
  }
  await page.keyboard.press('Space');
  await measure('duel');
  await page.keyboard.press('p');
  await page.getByRole('button',{name:'主菜单',exact:true}).tap();
  await tap('.menu-item.people');await tap('[data-seats="4"]');await tap('[data-start-boss]');
  await page.evaluate(require('./people-deploy.cjs'));
  await tap('[data-skill="0"]');await tap('[data-plant="1"]');
  await measure('coop');
  await tap('[data-action=mode]');await tap('[data-action=home]');
  await tap('.menu-item.plant-duel');await tap('[data-arena-turn]');
  assert.equal(await page.locator('.pp-slot canvas').count(),7);
  await measure('pickReturn');
  await tap('#sheet header .close');
  for(const q of ['[data-arena-swap]','[data-as-first="1"]','[data-pp-fill]','[data-pp-start]',
   '[data-asp-fill]','[data-asp-start]','[data-as-resume]','.as-play [data-plant="1"]',
   '.as-play [data-cell="16"]','.as-play [data-foe="0"]','.as-play [data-lane="3"]'])await tap(q);
  assert.ok(await page.locator('.as-play [data-plant="1"]').isDisabled());
  assert.ok(await page.locator('.as-play [data-foe="0"]').isDisabled());
  await measure('swap');
  assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
  return {width,height,stages,errors,requests};
 }finally{await page.close()}
}
async function main(){
 const data={sha256:digest,started:new Date().toISOString(),method:'Unmodified extracted HTML. DPR 2, muted, 500 ms warmup then 2500 ms minimum per stage. Intervals between browser callbacks in ms. Count preview, plant and swap field paints separately.',runs:[]};
 fs.mkdirSync(path.dirname(file),{recursive:true});
 for(const [engine,ext] of [['chromium','apk'],['webkit','ipa']]){
  const input=path.join(dir,'check',ext+'.html');
  assert.equal(sha(input),digest);
  const browser=await pw[engine].launch(engine==='chromium'?{channel:'msedge'}:{});
  try{
   for(const [width,height] of [[390,844],[844,390]]){
    const row=await scenario(browser,input,width,height);
    data.runs.push({engine,ext,version:browser.version(),...row});
   }
  }finally{await browser.close()}
 }
 data.finished=new Date().toISOString();
 data.routingPassed=true;
 fs.writeFileSync(file,JSON.stringify(data,null,2)+'\n',{flag:'wx'});
}
main().catch(e=>{console.error(e);process.exitCode=1});
