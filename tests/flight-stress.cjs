// node tests/flight-stress.cjs chromium|webkit entry.html .build/output
// Stress the real campaign clock and renderer in a local copy. Time spent
// inside JS is a desktop observation, not an estimate of phone frame rate.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto'),{pathToFileURL}=require('node:url');
const root=path.resolve(__dirname,'..'),[kind,file,folder]=process.argv.slice(2);
const out=path.resolve(folder);
assert.ok(['chromium','webkit'].includes(kind)&&out.startsWith(path.join(root,'.build')+path.sep));
process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.join(root,'.build/webkit-check/browsers');
const pw=require(require.resolve('playwright',{paths:[path.join(root,'.build/webkit-check'),root]}));
const html=fs.readFileSync(file,'utf8'),marker='reset(profile.last,profile.deck);';
assert.equal(html.split(marker).length,2);

function install(){
 scheduleGardenFrame=()=>{};
 const paint=drawFX;
 let fxMs=0,passes=0,control=false;
 drawFX=function(...args){
  const shots=game.shots;
  if(control)game.shots=[];
  try{
   const t=performance.now();paint(...args);
   fxMs+=performance.now()-t;passes++;
  }finally{if(control)game.shots=shots}
 };
 const state=()=>JSON.stringify([game.time,game.shots,game.foes,game.plants,game.ticket,game.fx]);
 let frozen;
 window.flight={
  setup(){
   closePanel();inGarden=true;Math.random=seeded(5353);
   const deck=[1,13,25,32,54,24,22];
   reset(50,deck);resize();game.foes=[];game.plants=[];game.drops=[];game.fx=[];
   for(let row=0;row<5;row++){
    for(let i=0;i<5;i++)spawn(row,10,R+7+i*10);
    for(let col=0;col<9;col++)put(deck[(row+col)%deck.length],row,col,false).timer=0;
   }
   start();render();
   for(let i=0;i<10;i++)tick(1/60);
   render();
   frozen=state();
   return {renderer:gardenRenderer?PIXI.VERSION:null,plants:game.plants.length,foes:game.foes.length,
    shots:game.shots.length,kinds:[...new Set(game.shots.map(b=>b.flight))].sort()};
  },
  stop(){askUltimate()},
  paused(){
   for(let i=0;i<60;i++)tick(1/60);
   const controls=Array.from(sheet.querySelectorAll('.choice'),el=>{
    const b=el.getBoundingClientRect();
    const points=[[.5,.5],[.2,.25],[.8,.25],[.2,.75],[.8,.75]];
    return !el.disabled&&points.every(([u,v])=>el.contains(document.elementFromPoint(b.x+b.width*u,b.y+b.height*v)));
   });
   return {panel,controls,frozen:frozen===state()};
  },
  answered(){
   for(let i=0;i<60;i++)tick(1/60);
   const selection=sheet.querySelector('.choice.bad')||sheet.querySelector('.choice.good');
   return {panel,pick:Number(selection?.dataset.index),count:game.answered,frozen:frozen===state()};
  },
  async resume(){
   const unchanged=frozen===state(),samples=[];
   const next=()=>new Promise(requestAnimationFrame);
   function draw(hide){
    control=hide;fxMs=0;passes=0;
    const t=performance.now();
    try{render()}finally{control=false}
    return {render:performance.now()-t,fx:fxMs,passes};
   }
   for(let i=0;i<4;i++){await next();draw(false)}
   for(let i=0;i<144;i++){
    await next();
    const t=performance.now();tick(1/60);
    const tickMs=performance.now()-t;
    // Every fourth tick, replay only the paint on the same state. Swap
    // order to avoid rewarding the second draw for warm caches.
    const paired=i%4===0,controlFirst=i%8===0;
    const before=paired&&state(),a=draw(controlFirst);
    if(paired)await next();
    const b=paired&&draw(!controlFirst),full=controlFirst?b:a;
    if(paired&&state()!==before)throw Error('Render modified combat state');
    samples.push({tick:tickMs,...full,total:tickMs+full.render,shots:game.shots.length,
      splash:game.fx.some(f=>f.kind==='splash'),ground:game.shots.some(b=>b.wait&&b.age>=b.landing),
      control:paired?{first:controlFirst,...(controlFirst?a:b)}:null});
   }
   return {unchanged,panel,phase:game.phase,advanced:frozen!==state(),samples};
  }
 };
}

async function run(){
 fs.mkdirSync(out,{recursive:true});
 const entry=path.join(out,'stress.html'),errors=[],rows=[];
 fs.writeFileSync(entry,html.replace(marker,()=>'('+install.toString()+')();'+marker));
 const browser=await pw[kind].launch(kind==='chromium'?{channel:'msedge'}:{});
 try{
  for(const [width,height] of [[844,390],[390,844]]){
   const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:2,hasTouch:true,offline:true});
   page.on('pageerror',e=>errors.push(e.message));
   await page.goto(pathToFileURL(entry).href);
   await page.waitForFunction(()=>!!window.flight);
   const initial=await page.evaluate(()=>flight.setup());
   assert.equal(initial.renderer,'8.24.0');
   assert.equal(initial.plants,45);assert.equal(initial.foes,25);
   assert.deepEqual(initial.kinds,['arc','burst','fuse','pierce','scatter','seek','straight']);
   await page.screenshot({path:path.join(out,width+'-volley.png')});
   await page.evaluate(()=>flight.stop());
   const paused=[];
   for(const [w,h] of [[width,height],[height,width]]){
    await page.setViewportSize({width:w,height:h});
    await page.waitForFunction(w=>document.querySelector('#game').width===w*2,w);
    const result=await page.evaluate(()=>flight.paused());
    assert.deepEqual(result,{panel:'quiz',controls:[true,true,true],frozen:true});
    paused.push(result);
    await page.screenshot({path:path.join(out,width+'-quiz-'+w+'.png')});
   }
   await page.locator('#sheet .close').click();
   const {unchanged,panel,phase,advanced,samples}=await page.evaluate(()=>flight.resume());
   assert.ok(unchanged&&advanced&&!panel&&phase==='play');
   assert.ok(samples.every(s=>s.passes===1&&s.shots>0));
   assert.ok(samples.some(s=>s.splash)&&samples.some(s=>s.ground));
   const paired=samples.filter(s=>s.control);
   assert.equal(paired.length,36);
   assert.equal(paired.filter(s=>s.control.first).length,18);
   assert.ok(paired.every(s=>s.control.passes===1));
   const quantile=(list,q)=>+list.sort((a,b)=>a-b)[Math.ceil(q*list.length)-1].toFixed(3);
   const p95=key=>quantile(samples.map(s=>s[key]),.95);
   const p95Ms={tick:p95('tick'),render:p95('render'),fx:p95('fx'),total:p95('total')};
   const shotCostMs={median:quantile(paired.map(s=>s.fx-s.control.fx),.5),
    p95:quantile(paired.map(s=>s.fx-s.control.fx),.95)};
   const resumedViewport=page.viewportSize();
   console.log(kind,resumedViewport,initial.shots,'shots, paused twice, p95 ms',p95Ms,'paired FX delta',shotCostMs);
   // Replay the same volley for each real touch. A correct answer changes
   // the fight only after confirmation, so the feedback view stays frozen.
   const taps=[];
   for(let i=0;i<3;i++){
    await page.setViewportSize({width,height});
    await page.waitForFunction(w=>document.querySelector('#game').width===w*2,width);
    const replay=await page.evaluate(()=>{const start=flight.setup();flight.stop();return start});
    assert.deepEqual(replay,initial);
    await page.setViewportSize(resumedViewport);
    await page.waitForFunction(w=>document.querySelector('#game').width===w*2,resumedViewport.width);
    assert.deepEqual(await page.evaluate(()=>flight.paused()),{panel:'quiz',controls:[true,true,true],frozen:true});
    await page.locator('#sheet .choice').nth(i).tap();
    await page.locator('#sheet .quiz-feedback').waitFor({timeout:3000});
    const result=await page.evaluate(()=>flight.answered());
    assert.deepEqual(result,{panel:'quiz',pick:i,count:1,frozen:true});
    taps.push(result);
   }
   rows.push({width,height,resumedViewport,initial,paused,taps,unchanged,advanced,phase,p95Ms,shotCostMs,samples});
   await page.close();
  }
  assert.deepEqual(errors,[]);
 }finally{
  const sha256=createHash('sha256').update(html).digest('hex');
  fs.writeFileSync(path.join(out,'results.json'),JSON.stringify({kind,sha256,errors,rows},null,2));
  await browser.close();
 }
}
run().catch(e=>{console.error(e);process.exitCode=1});
