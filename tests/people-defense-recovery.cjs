'use strict';
const assert=require('node:assert/strict');
const {seeds}=require('../src/roster');
const {launch,openPicker,enter}=require('./people-defense-fixture.cjs');
const engine=process.argv[2]||'chromium';
const key='sprout.people-defense.v1';
const slots=page=>page.locator('[data-pd-seat]').evaluateAll(seats=>seats.map(s=>
 Array.from(s.querySelectorAll('[data-pd-slot]'),b=>b.dataset.seed===undefined?null:+b.dataset.seed)));
const saved=page=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
const actors=page=>page.locator('.pa-live').evaluateAll(nodes=>nodes.map(n=>+n.dataset.seed));

async function catalog(page){
 const ids=await page.locator('[data-pd-seat="0"]').evaluate(async seat=>{
  const seen=[],read=c=>c.getContext('2d').getImageData(0,0,c.width,c.height).data;
  do{
   const cards=[...seat.querySelectorAll('[data-pd-card]')];
   if(!cards.length)throw Error('空图鉴页');
   const before=cards.map(b=>read(b.querySelector('canvas')));
   await new Promise(resolve=>setTimeout(resolve,320));
   for(const [i,b] of cards.entries()){
    const id=Number(b.dataset.pdCard),after=read(b.querySelector('canvas'));
    if(b.disabled||!before[i].some(v=>v)||!after.some(v=>v)||!after.some((v,j)=>v!==before[i][j]))
     throw Error('未解锁、空画布或静态卡片 '+id);
    seen.push(id);
   }
   seat.querySelector('[data-pd-next]').click();
  }while(seen.length<pdLab.seeds.length);
  return seen;
 });
 assert.deepEqual(ids,seeds.map(s=>s.id));
 return ids.length;
}

async function stale(page){
 // Keep the campaign on its first boss while the co-op preference still
 // contains a locked plant, a duplicate, and an invalid row from a prior save.
 const corrupt={decks:[[5,57,5],[0,1,2],[0,1,2,3],[2,1,0]],difficulty:'other'};
 await page.evaluate(({key,corrupt})=>{
  localStorage.setItem(key,JSON.stringify(corrupt));
  localStorage.setItem('sprout.garden.v2',JSON.stringify({edition:4,open:2,best:[3],grade:5}));
 },{key,corrupt});
 await page.reload();
 await enter(page,4);
 const initial=[[5,null,null],[0,1,2],[null,null,null],[2,1,0]];
 assert.deepEqual(await slots(page),initial);
 assert.ok(await page.locator('[data-pd-start]').isDisabled());
 const seat=page.locator('[data-pd-seat="0"]');
 await seat.locator('[data-pd-prev]').tap();
 const locked=seat.locator('[data-pd-card]:disabled').first();
 await locked.dispatchEvent('pointerdown',{button:0,pointerType:'touch',isPrimary:false});
 assert.deepEqual(await slots(page),initial);
 await seat.locator('[data-pd-next]').tap();
 await seat.locator('[data-pd-card="1"]').press('Enter');
 await seat.locator('[data-pd-card="2"]').press('Space');
 await page.locator('[data-pd-seat="2"] [data-pd-fill]').tap();
 assert.deepEqual((await slots(page))[0],[5,1,2]);
 assert.ok(await page.locator('[data-pd-start]').isEnabled());
 await page.evaluate(()=>pdLab.profile.cards.splice(pdLab.profile.cards.indexOf(5),1));
 await page.locator('[data-pd-start]').tap();
 assert.equal(await page.locator('.people-defense-screen').count(),0);
 assert.ok(await page.locator('[data-pd-start]').isDisabled());
 assert.deepEqual((await slots(page))[0],[null,null,null]);
 assert.deepEqual(await saved(page),corrupt);
 await page.locator('[data-pd-fill]').evaluateAll(list=>list.forEach(b=>b.click()));
 await page.locator('[data-pd-level=hard]').tap();
 await page.locator('#sheet .close').tap();
 assert.deepEqual(await saved(page),corrupt);
 await page.locator('[data-start-boss]').tap();
 assert.ok(await page.locator('[data-pd-start]').isDisabled());
 return corrupt;
}

async function interruption(page,corrupt){
 await page.locator('[data-pd-fill]').evaluateAll(list=>list.forEach(b=>b.click()));
 const decks=await slots(page);
 await page.locator('[data-pd-level=hard]').tap();
 await page.evaluate(key=>{
  const set=Storage.prototype.setItem;
  Storage.prototype.setItem=function(k,v){
   if(k===key)throw new DOMException('full','QuotaExceededError');
   return set.call(this,k,v);
  };
  window.restoreStorage=()=>{Storage.prototype.setItem=set};
  // P2 takes every basic attack; the group attack is always frost.
  pdLab.random=()=>.45;
 },key);
 await page.locator('[data-pd-start]').tap();
 assert.deepEqual(await saved(page),corrupt);
 const before=await page.evaluate(()=>pdStep(35300));
 assert.deepEqual(before.players.map(p=>p.hp),[93,5,93,93]);
 // P1 channels on P2 while P4 channels on P3. Both recipients fire and
 // heal before the lethal impact, so the second card is pending on both.
 for(const [caster,target] of [[0,1],[3,2]]){
  await page.locator('[data-skill="'+caster+'"]').tap();
  await page.locator('[data-plant="'+target+'"]').tap();
  await page.locator('[data-player="'+target+'"][data-choice="'+before.players[target].question.answer+'"]').tap();
 }
 const flying=await page.evaluate(()=>pdStep(699));
 assert.deepEqual(flying.players.map(p=>p.damage),[0,92,92,0]);
 assert.deepEqual(await actors(page),decks.map(row=>row[0]));
 const fatal=await page.evaluate(()=>pdStep(1));
 assert.equal(fatal.players[1].hp,0);
 assert.equal(fatal.players[0].channel,null);
 assert.equal(fatal.players[3].channel.plant,2);
 assert.deepEqual(await actors(page),decks.map(row=>row[0]));
 const complete=await page.evaluate(()=>pdStep(100));
 assert.deepEqual(complete.players.map(p=>p.damage),[0,92,92,150]);
 assert.deepEqual(await actors(page),decks.map((row,i)=>row[i===2?1:0]));
 assert.deepEqual(await page.evaluate(()=>pdSounds.filter(id=>/^plant:.*:hit$/.test(id))),
  ['plant:'+decks[2][0]+':hit']);
 const lost=await page.evaluate(()=>pdStep(60000));
 assert.equal(lost.phase,'lost');
 assert.equal(await page.locator('.pd-summary h2').textContent(),'防线失守');
 await page.locator('[data-action=again]').tap();
 assert.deepEqual(await slots(page),decks);
 assert.match(await page.locator('.pdp-foot [role=status]').textContent(),/暂不存档/);
 await page.evaluate(()=>restoreStorage());
 await page.locator('[data-pd-start]').tap();
 assert.deepEqual(await saved(page),{decks,difficulty:'hard'});
 await page.locator('[data-action=home]').tap();
 await page.reload();
 await enter(page,4);
 assert.deepEqual(await slots(page),decks);
 assert.equal(await page.locator('[data-pd-level=hard]').getAttribute('aria-pressed'),'true');
 assert.equal(await page.evaluate(()=>pdLab.profile.grade),5);
}

async function run(){
 const browser=await launch(engine),errors=[];
 try{
  const page=await browser.newPage({hasTouch:true,viewport:{width:844,height:390},reducedMotion:'reduce'});
  page.setDefaultTimeout(10000);
  page.on('pageerror',e=>errors.push(e.message));
  await openPicker(page,2,{clock:true,full:true});
  const moving=await catalog(page);
  const corrupt=await stale(page);
  await interruption(page,corrupt);
  assert.deepEqual(errors,[]);
  console.log(engine,{moving,stale:'OK',interrupted:'OK',defeat:'OK',replay:'OK',errors});
 }finally{await browser.close()}
}
run().catch(error=>{console.error(error);process.exitCode=1});
