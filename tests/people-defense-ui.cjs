'use strict';
const assert=require('node:assert/strict');
const {launch,openPicker,enter}=require('./people-defense-fixture.cjs');
const {presets}=require('../src/people-defense-difficulty');
const engine=process.argv[2]||'chromium';
const key='sprout.people-defense.v1';
const seat=i=>'[data-pd-seat="'+i+'"] ';
const card=id=>'[data-pd-card="'+id+'"]';
const lineup=[[57,2,0],[57,3,5],[4,1,12],[8,14,0]];
const state=page=>page.evaluate(()=>pdGame.getState());
const step=(page,ms)=>page.evaluate(ms=>pdStep(ms),ms);
const memory=page=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
const trays=page=>page.locator('[data-pd-seat]').evaluateAll(panels=>panels.map(p=>
 [...p.querySelectorAll('[data-pd-slot]')].map(s=>s.hasAttribute('data-seed')?+s.dataset.seed:null)));
const active=page=>page.locator('.pa-plant').evaluateAll(buttons=>buttons.map((b,i)=>{
 const current=document.querySelectorAll('.pdr-deck')[i].querySelectorAll('[aria-current=true]');
 if(current.length!==1||current[0].dataset.seed!==b.dataset.seed||
   b.querySelector('.pa-live').dataset.seed!==b.dataset.seed||
   b.getAttribute('aria-label')!=='P'+(i+1)+' '+pdLab.seeds[b.dataset.seed].name)
  throw Error('场上植物、席位和卡槽不同步 P'+(i+1));
 return +b.dataset.seed;
}));

async function rotate(page,wide){
 await page.setViewportSize(wide?{width:844,height:390}:{width:390,height:844});
 await page.evaluate(wide=>{
  const arena=document.querySelector('.people-defense-screen');
  const target=arena||document.documentElement;
  for(const [name,n] of Object.entries(arena?
   {x:wide?59:0,top:wide?0:47,bottom:wide?21:34}:
   {left:wide?59:0,right:0,top:wide?0:47,bottom:wide?21:34}))
   target.style.setProperty('--safe-'+name,n+'px');
  return new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())));
 },wide);
}

// Use one real multi-contact gesture in Edge. WebKit exposes native single taps
// through Playwright. Those taps share the same instant on the combat clock.
async function touchDriver(page){
 const session=engine==='chromium'?await page.context().newCDPSession(page):null;
 return async function tap(selectors,cross=false){
  const points=await page.evaluate(selectors=>selectors.map((selector,id)=>{
   const b=document.querySelector(selector);
   if(!b||b.disabled)throw Error('不可点 '+selector);
   const box=b.getBoundingClientRect(),x=Math.round(box.left+box.width/2),y=Math.round(box.top+box.height/2);
   if(!b.contains(document.elementFromPoint(x,y)))throw Error('触控遮挡 '+selector);
   return {x,y,id};
  }),selectors);
  if(!session){
   for(const p of points)await page.touchscreen.tap(p.x,p.y);
   return;
  }
  const send=(type,touchPoints)=>session.send('Input.dispatchTouchEvent',{type,touchPoints});
  await send('touchStart',points);
  if(cross)await send('touchMove',points.slice().reverse().map((p,id)=>({...p,id})));
  await send('touchEnd',[]);
 };
}

async function seek(page,ids){
 await page.evaluate(ids=>{
  for(const [i,id] of ids.entries()){
   const panel=document.querySelector('[data-pd-seat="'+i+'"]');
   for(let page=0;!panel.querySelector('[data-pd-card="'+id+'"]');page++){
    if(page>=pdLab.seeds.length)throw Error('卡片不可达 '+id);
    panel.querySelector('[data-pd-next]').click();
   }
  }
 },ids);
}

// Compare live pixels, including after the panel or scene changes. Inline CSS
// transforms of one still bitmap cannot satisfy this check.
async function moving(page,selector,expected){
 const result=await page.evaluate(async selector=>{
  const nodes=Array.from(document.querySelectorAll(selector));
  const read=n=>n.getContext('2d').getImageData(0,0,n.width,n.height).data;
  const before=nodes.map(read);
  if(pdLab.panel==='people-defense')pdStep(200);
  else await new Promise(resolve=>setTimeout(resolve,260));
  return nodes.map((n,i)=>{
   const after=read(n);
   return n.isConnected&&before[i].some(v=>v)&&after.some(v=>v)&&after.some((v,j)=>v!==before[i][j]);
  });
 },selector);
 assert.deepEqual(result,Array(expected).fill(true),selector+' 位图没有更新');
}

async function select(page,tap,count,wide,level){
 const decks=lineup.slice(0,count),seats=decks.map((_,i)=>i);
 const previous=await memory(page);
 await page.locator('[data-pd-clear]:enabled').evaluateAll(bs=>bs.forEach(b=>b.click()));
 assert.ok(await page.locator('[data-pd-start]').isDisabled());
 for(const j of [0,1,2]){
  const ids=decks.map(row=>row[j]);
  await seek(page,ids);
  await tap(ids.map((id,i)=>seat(i)+card(id)),j===0);
  assert.deepEqual(await trays(page),decks.map(row=>row.map((v,k)=>k<=j?v:null)));
  assert.equal(await page.locator('[data-pd-start]').isDisabled(),j!==2);
  if(j===0)await rotate(page,!wide);
 }
 await rotate(page,wide);
 await tap(seats.map(i=>seat(i)+'[data-pd-slot="1"]'));
 assert.ok(await page.locator('[data-pd-start]').isDisabled());
 await seek(page,decks.map(row=>row[1]));
 await tap(decks.map((row,i)=>seat(i)+card(row[1])));
 // A second compatibility click must not undo the press.
 await page.locator(seat(0)+card(decks[0][1])).evaluate(b=>
  b.dispatchEvent(new MouseEvent('click',{bubbles:true,detail:1})));
 assert.deepEqual(await trays(page),decks);
 await moving(page,'[data-pd-slot] canvas',3*count);
 await page.locator('[data-pd-level="'+level+'"]').tap();
 const preset=presets[level],preview=await page.locator('.pdp-boss span').textContent();
 assert.equal(preview,'生命 '+900*count*preset.hpPercent/100+' · 攻击 '+preset.attackPercent+'% · '+preset.attackPeriod+' 秒一次');
 assert.deepEqual(await memory(page),previous);
 await page.locator('[data-pd-start]').tap();
 assert.deepEqual(await memory(page),{decks,difficulty:level});
 assert.equal(await page.locator('.people-defense-screen').count(),1);
 assert.equal(await page.locator('.people-defense-screen').getAttribute('data-difficulty'),level);
 assert.equal((await state(page)).boss.hp,900*count*preset.hpPercent/100);
 assert.deepEqual(await active(page),decks.map(row=>row[0]));
 assert.equal(new Set(await page.locator('.pa-plant').evaluateAll(bs=>bs.map(b=>b.dataset.color))).size,count);
 return decks;
}

async function play(page,tap,decks,wide){
 const count=decks.length,seats=decks.map((_,i)=>i),ids=n=>decks.map(row=>row[n]);
 const answer=async(wrong=false)=>{
  const before=await state(page);
  await tap(before.players.map(p=>'[data-player="'+p.index+'"][data-choice="'+((p.question.answer+Number(wrong))%3)+'"]'));
 };
 await moving(page,'.pa-live,.pdr-deck canvas',4*count);
 await tap(seats.map(i=>'[data-skill="'+i+'"]'));
 await tap(seats.map(i=>'[data-plant="'+i+'"]'));
 assert.ok((await state(page)).players.every(p=>p.channel?.plant===p.index));
 await answer();
 await answer(true);
 const before=await step(page,379);
 assert.ok(before.players.every(p=>p.answered===1&&p.damage===0));
 await page.locator('[data-action=mode]').tap();
 await rotate(page,!wide);
 assert.deepEqual(await step(page,900),before);
 await page.locator('[data-action=resume]').tap();
 assert.deepEqual(await step(page,1),before);
 const landed=await step(page,1);
 assert.ok(landed.players.every(p=>p.damage===92&&p.channel));
 assert.deepEqual(await active(page),ids(0));
 await step(page,419);
 assert.deepEqual(await active(page),ids(0));
 const after=await step(page,1);
 assert.ok(after.players.every(p=>p.damage===242&&!p.channel&&p.hp===231));
 assert.deepEqual(await active(page),ids(1));
 const voices=await page.evaluate(()=>pdSounds.filter(s=>s.startsWith('plant:')));
 assert.deepEqual(voices.sort(),ids(0).flatMap(id=>['charge','release','hit'].map(phase=>'plant:'+id+':'+phase)).sort());
 await answer(true);
 const missed=await step(page,800);
 assert.ok(missed.players.every(p=>p.correct===1&&p.answered===2&&p.damage===242));
 assert.deepEqual(await active(page),ids(1));
 await answer();
 await step(page,379);
 assert.deepEqual(await active(page),ids(1));
 await step(page,1);
 assert.deepEqual(await active(page),ids(2));
 await step(page,100);
 await answer();
 await step(page,500);
 assert.deepEqual(await active(page),ids(0));
 for(let i=0;i<5&&(await state(page)).phase==='play';i++){
  await answer();
  await step(page,500);
 }
 const end=await step(page,1100);
 assert.equal(end.phase,'won');
 assert.equal(end.players.reduce((sum,p)=>sum+p.damage,0),end.boss.maxHp);
 assert.equal(await page.locator('.people-rank-row').count(),count+1);
 assert.equal(await page.locator('.pd-summary h2').textContent(),'防御成功');
 await page.locator('[data-action=again]').tap();
 assert.deepEqual(await trays(page),decks);
 assert.equal(await page.locator('.people-defense-screen').count(),0);
 assert.equal(await page.evaluate(()=>document.documentElement.classList.contains('pd-active')),false);
 assert.equal(await page.locator('[data-pd-level][aria-pressed=true]').getAttribute('data-pd-level'),(await memory(page)).difficulty);
 await page.locator('[data-pd-start]').tap();
 assert.deepEqual(await active(page),ids(0));
 assert.equal((await state(page)).boss.hp,end.boss.maxHp);
 await page.locator('[data-action=mode]').tap();
 const next=count===4?2:count+1;
 await page.locator('[data-restart="'+next+'"]').tap();
 assert.equal(await page.locator('[data-pd-seat]').count(),next);
 assert.deepEqual((await trays(page)).slice(0,count),decks.slice(0,next));
 assert.equal(await page.locator('.people-defense-screen').count(),0);
 await page.keyboard.press('Escape');
 await page.locator('#sheet[data-panel=boss-picker] .close').tap();
 await page.locator('.menu-item.people').waitFor();
}

async function run(){
 const browser=await launch(engine),errors=[];
 try{
  const page=await browser.newPage({hasTouch:true,viewport:{width:390,height:844},deviceScaleFactor:2});
  page.setDefaultTimeout(10000);
  page.on('pageerror',e=>errors.push(e.message));
  const tap=await touchDriver(page);
  let cases=0;
  for(const count of [2,3,4])for(const wide of [false,true]){
   const level=Object.keys(presets)[cases%3];
   if(!cases){
    await openPicker(page,count,{clock:true,full:true,level:'easy'});
    assert.equal(await memory(page),null);
   }else await enter(page,count);
   // Only the first visit inherits the campaign setting. A committed
   // cooperative difficulty takes precedence when entering again.
   const expected=(await memory(page))?.difficulty??'easy';
   assert.equal(await page.locator('[data-pd-level][aria-pressed=true]').getAttribute('data-pd-level'),expected);
   await rotate(page,wide);
   const decks=await select(page,tap,count,wide,level);
   await play(page,tap,decks,wide);
   assert.deepEqual(errors,[]);
   console.log(engine,count,wide?'landscape':'portrait',level,'OK');
   cases++;
  }
  console.log(engine,{cases,errors,touch:engine==='chromium'?'multi-touch':'native sequential'});
 }finally{await browser.close()}
}
run().catch(error=>{console.error(error);process.exitCode=1});
