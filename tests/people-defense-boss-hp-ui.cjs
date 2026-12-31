'use strict';
// Default to the isolated 3.8.0 source overlay. --integrated explicitly tests
// the supplied page without injecting the new controls or the combat argument.
const assert=require('node:assert/strict');
const path=require('node:path');
const {launch,openPicker,enter}=require('./people-defense-fixture.cjs');
const engine=process.argv[2]||'chromium';
const integrated=process.argv.includes('--integrated')||process.env.PEOPLE_DEFENSE_REQUIRE_INTEGRATED==='1';
if(integrated){
 process.env.PEOPLE_DEFENSE_REQUIRE_INTEGRATED='1';
 delete process.env.PEOPLE_DEFENSE_BOSS_HP_SOURCE;
}else process.env.PEOPLE_DEFENSE_BOSS_HP_SOURCE='1';
const output=process.env.PEOPLE_DEFENSE_BOSS_HP_SHOTS;
const key='sprout.people-defense.v1';
const teams=[[4,1,0],[2,3,1],[0,2,4],[1,0,3]];
const levels={easy:[80,80,6],normal:[100,100,5],hard:[115,120,4.5]};
const tiers={short:['较少',85],standard:['标准',100],long:['较多',120]};
const read=page=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
const picked=page=>page.locator('[data-pd-health][aria-pressed=true]').getAttribute('data-pd-health');
const health=tier=>'[data-pd-health="'+tier+'"]';

async function rotate(page,wide){
 await page.setViewportSize(wide?{width:844,height:390}:{width:390,height:844});
 await page.evaluate(wide=>{
  for(const [name,n] of Object.entries(wide?{left:59,top:0,bottom:21}:{left:0,top:47,bottom:34}))
   document.documentElement.style.setProperty('--safe-'+name,n+'px');
  return new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done())));
 },wide);
}
async function shot(page,label){
 if(output)await page.screenshot({path:path.join(output,engine+'-'+label+'.png')});
}

// The numerical label, accessible value and the painted bar must agree on the
// impact frame. Measure the actual fill against its parent's CSS content box.
function hitFrames({max,count,finish}){
 const root=document.querySelector('.people-defense-screen');
 const box=root.querySelector('.pd-vitals'),bar=box.querySelector('.pd-meter'),fill=bar.querySelector('i');
 const css=getComputedStyle(bar);
 const width=bar.getBoundingClientRect().width-['paddingLeft','paddingRight','borderLeftWidth','borderRightWidth']
  .reduce((sum,k)=>sum+parseFloat(css[k]),0);
 let frames=0;
 function check(state,expected){
  const hp=state.boss.hp,damage=state.players.reduce((sum,p)=>sum+p.damage,0);
  const label=hp+' / '+max;
  const pixels=fill.getBoundingClientRect().width;
  if(state.boss.maxHp!==max||state.players.length!==count||hp!==expected||hp+damage!==max||
   box.querySelector('b').textContent!==label||box.getAttribute('aria-label')!=='生命 '+label||
   !(width>0)||Math.abs(pixels-width*hp/max)>.12)
   throw Error(JSON.stringify({expected,hp,damage,max,boss:state.boss,label:box.innerText,width,pixels}));
  frames++;
 }
 function answer(){
  for(const p of pdGame.getState().players){
   root.querySelector('[data-player="'+p.index+'"][data-choice="'+p.question.answer+'"]').click();
  }
 }
 check(pdGame.getState(),max);
 answer();
 check(pdStep(379),max);
 check(pdStep(1),max-92*count);
 if(finish){
  let state=pdStep(120);
  for(let i=0;i<10&&state.phase==='play';i++){
   answer();
   state=pdStep(500);
   check(state,state.boss.hp);
  }
  if(state.phase!=='won'||state.boss.hp!==0||pdGame.result().damage!==max)throw Error('结算伤害错误');
 }
 return frames;
}

async function savedGames(page){
 // Exercise an old preference and corrupted field in a real browser, then
 // simulate quota failure on the co-op key only. Reload after a successful retry.
 for(const extra of [{},{bossHealth:999}]){
  const raw={decks:teams,difficulty:'hard',...extra};
  await page.evaluate(({key,raw})=>localStorage.setItem(key,JSON.stringify(raw)),{key,raw});
  await page.reload();
  await enter(page,4);
  assert.equal(await picked(page),'standard');
  assert.ok(await page.locator('[data-pd-start]').isEnabled());
  await page.locator(health('short')).press('Space');
  assert.equal(await picked(page),'short');
  await page.locator('#sheet .close').tap();
  assert.deepEqual(await read(page),raw);
 }
 await page.locator('[data-start-boss]').tap();
 await page.locator(health('long')).press('Enter');
 await page.evaluate(k=>{
  const set=Storage.prototype.setItem;
  Storage.prototype.setItem=function(name,value){
   if(name===k)throw new DOMException('full','QuotaExceededError');
   return set.call(this,name,value);
  };
  window.restoreWrite=()=>{Storage.prototype.setItem=set};
 },key);
 await page.locator('[data-pd-start]').tap();
 assert.equal((await read(page)).bossHealth,999);
 assert.equal(await page.evaluate(()=>pdGame.getState().boss.maxHp),4968);
 await page.locator('[data-action=mode]').tap();
 await page.locator('[data-restart="2"]').tap();
 assert.equal(await picked(page),'long');
 assert.match(await page.locator('.pdp-foot [role=status]').textContent(),/暂不存档/);
 await page.evaluate(()=>restoreWrite());
 await page.locator('[data-pd-start]').tap();
 assert.equal(await page.evaluate(()=>pdGame.getState().boss.maxHp),2484);
 assert.deepEqual(await read(page),{decks:teams,difficulty:'hard',bossHealth:'long'});
 await page.reload();
 await enter(page,2);
 assert.equal(await picked(page),'long');
 await page.locator('#sheet .close').tap();
}

async function run(){
 const browser=await launch(engine),errors=[];
 let cases=0,frames=0;
 try{
  const page=await browser.newPage({hasTouch:true,viewport:{width:390,height:844},deviceScaleFactor:2});
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(12000);
  await openPicker(page,2,{clock:true,full:true});
  assert.equal(await picked(page),'standard');
  assert.equal(await read(page),null);
  await savedGames(page);
  console.log(engine,'旧档、坏字段、键盘、取消、写失败、换人数、补存、重载通过');
  for(const [id,perSeat] of [[7,900],[9,1200]])for(const count of [2,3,4]){
   for(const [level,[hp,attack,period]] of Object.entries(levels))for(const [tier,[label,percent]] of Object.entries(tiers)){
    const wide=cases%2===1;
    const finish=count===4&&level==='hard'&&tier==='long';
    const max=Math.round(perSeat*count*hp*percent/10000);
    await page.evaluate(({id,count})=>{
     const click=selector=>document.querySelector(selector).click();
     if(document.querySelector('.people-defense-screen')){
      click('[data-action=home]');
      click('.menu-item.people');
     }
     click('[data-boss="'+id+'"]');
     click('[data-seats="'+count+'"]');
     click('[data-start-boss]');
    },{id,count});
    await rotate(page,wide);
    const previous=await read(page);
    assert.equal(await picked(page),previous.bossHealth??'standard');
    const button=page.locator(health(tier));
    assert.equal(await button.getAttribute('aria-label'),'首领血量'+label+'，'+percent+'%');
    const b=await button.boundingBox();
    assert.ok(b.width>=44&&b.height>=44);
    await button.tap();
    await page.locator('[data-pd-level="'+level+'"]').tap();
    if(finish)await rotate(page,!wide);
    assert.equal(await picked(page),tier);
    assert.equal(await page.locator('.pdp-boss span').textContent(),'生命 '+max+' · 攻击 '+attack+'% · '+period+' 秒一次');
    assert.deepEqual(await read(page),previous);
    if(finish)await shot(page,id+'-pick');
    await page.locator('[data-pd-start]').tap();
    const saved=await read(page);
    assert.deepEqual(saved,{decks:teams,difficulty:level,...(tier==='standard'?{}:{bossHealth:tier})});
    assert.equal(await page.locator('.people-defense-screen').getAttribute('data-boss-id'),String(id));
    if(finish)await shot(page,id+'-battle');
    frames+=await page.evaluate(hitFrames,{max,count,finish});
    if(finish){
     await page.evaluate(()=>pdStep(1000));
     await page.locator('[data-action=again]').tap();
     assert.equal(await picked(page),tier);
     await page.locator('[data-pd-start]').tap();
     assert.equal(await page.evaluate(()=>pdGame.getState().boss.hp),max);
    }
    cases++;
    assert.deepEqual(errors,[]);
   }
   console.log(engine,{id,count,cases,frames});
  }
  assert.equal(cases,54);
  console.log(engine,{integrated,cases,frames,errors});
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1});
