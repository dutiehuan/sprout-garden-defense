'use strict';
// Full same-device match. Advance the actual 60 Hz simulation to its natural
// end without forcing a score, an enemy death, or a victory/defeat branch.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const fixture=require('./plant-pick-fixture.cjs');
const {seeds}=require('../src/roster');
const browserName=process.argv[2]||'chromium';
assert.ok(['chromium','webkit'].includes(browserName));
const out=fixture.out(browserName);
fs.mkdirSync(out,{recursive:true});
function inject(){
 Math.random=seeded(123);
 window.duelTest={
  saveAdventure(){
   // Store a real, restorable campaign snapshot before entering the duel.
   inGarden=true;closePanel();reset(1,profile.deck);
   // Match adventure deployment so reload does not migrate a legacy snapshot.
   GameSettingsCampaign.prepare(GameSettingsCampaign.lineupConfig(false));resize();
   act('card0');
   act('tile',{x:midX(3)-(vertical?224:0),y:midY(2)+fieldY()});
   start();
   for(let i=0;i<120;i++)tick(1/60);
   returnHome();
  },
  state(){
   return {panel,seat:game.versus?.seat,phase:game.phase,deck:game.deck,
    cards:Array.from({length:SLOT_COUNT},(_,i)=>cardType(i)),plants:game.plants.map(p=>p.t),
    pick:game.pick,gold:game.gold,cd:game.cd,queue:game.queue,initial:game.initial,
    time:game.time,kills:game.kills,used:game.used,slot:profile.slot,boss:profile.arenaBoss,
    adventure:profile.deck,save:localStorage.getItem(Profile.key)};
  },
  point(key){
   const b=view.getBoundingClientRect();
   const [x,y,w,h]=key==='go'?mainRect():key==='cell'?[midX(3)-(vertical?224:0),midY(2)+fieldY(),0,0]:
    typeof key==='number'?cardRect(key):sideRect(key);
   return [b.left+(ox+scale*(x+w/2))*b.width/view.width,b.top+(oy+scale*(y+h/2))*b.height/view.height];
  },
  advance(seconds){
   for(let i=0;i<seconds*60&&!panel&&game.phase==='play';i++){
    tick(1/60);
    if(game.time>=lastCheckpoint+5)checkpoint();
   }
   if(!panel)render();
  },
  manualSkill(){
   const caster=game.plants.find(p=>p.windup?.manual);
   const impact=game.fx.find(f=>f.impact?.manual);
   return {id:caster?.t,ticket:game.ticket,cooldown:game.skillCd,impact:impact?.txt};
  }
 };
}
const {html,meta}=fixture.mount(inject);
const report={...meta,browserName,errors:[],steps:[],layouts:[],rounds:[]};
const sizes=[[390,844,0,47,34],[844,390,47,0,21],[320,480,0,59,52],
 [480,280,30,24,24],[568,320,44,24,21],[740,360],[1024,768]];
async function run(){
 const browser=await require('playwright')[browserName].launch(browserName==='chromium'?{channel:'msedge'}:{});
 report.version=browser.version();
 try{
  const page=await browser.newPage({hasTouch:true,deviceScaleFactor:2,viewport:{width:390,height:844}});
  page.setDefaultTimeout(5000);
  page.on('pageerror',error=>{console.error(error.stack);report.errors.push(error.message)});
  await page.route('**/*',route=>route.request().url()==='http://duel.test/'?
   route.fulfill({body:html,contentType:'text/html; charset=utf-8'}):route.abort());
  await page.goto('http://duel.test/');
  const home=()=>page.waitForFunction(()=>window.duelTest?.state().panel==='home');
  const state=()=>page.evaluate(()=>duelTest.state());
  const tap=selector=>page.locator(selector).tap();
  const garden=async key=>page.touchscreen.tap(...await page.evaluate(key=>duelTest.point(key),key));
  const shot=name=>page.screenshot({path:path.join(out,'duel-'+name+'.png')});
  const deck=()=>page.locator('.pp-slot').evaluateAll(nodes=>nodes.map(n=>JSON.parse(n.dataset.value)));
  const menu='.menu-item.plant-duel',start='[data-pp-start]',fill='[data-pp-fill]';
  const wait=()=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
  async function resize([width,height,x,top,bottom]){
   await page.setViewportSize({width,height});
   await page.evaluate(([x,top,bottom])=>{
    for(const [name,value] of Object.entries({left:x,right:x,top,bottom}))
     document.documentElement.style.setProperty('--safe-'+name,(value||0)+'px');
   },[x,top,bottom]);
   await wait();
  }
  async function layouts(kind){
   for(const size of sizes){
    await resize(size);
    const issues=await page.evaluate(()=>{
     const rect=el=>el.getBoundingClientRect();
     const bounds=rect(document.querySelector('#garden-safe')),problems=[];
     for(const el of document.querySelectorAll('.menu-board,.menu-item,.content,.pp-score,.pp-duel-actions button')){
      const b=rect(el),id=el.className;
      if(b.left<bounds.left-1||b.right>bounds.right+1||b.top<bounds.top-1||b.bottom>bounds.bottom+1){
       if(!(el.matches('.content')&&document.querySelector('[data-panel=home]')))problems.push([id,'outside']);
      }
      if(el.scrollHeight>el.clientHeight+1||el.scrollWidth>el.clientWidth+1)problems.push([id,'overflow']);
      if(el.matches('.plant-duel,.people,.pp-duel-actions button')){
       if(!el.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2)))problems.push([id,'obscured']);
       if(Math.min(b.height,b.width)<43.9)problems.push([id,'small']);
      }
     }
     return problems;
    });
    report.layouts.push({kind,size,issues});
    if(issues.length||size===sizes[0]||size===sizes[3])await shot(kind+'-'+size.slice(0,2).join('-'));
   }
   await resize(sizes[0]);
  }
  await home();
  await layouts('home');
  const fresh=await state();
  await tap(menu);if(meta.integrated)await tap('[data-arena-turn]');await tap(fill);await tap(start);await tap(fill);
  await page.keyboard.press('Escape');await page.keyboard.press('Escape');
  if(meta.integrated){assert.equal((await state()).panel,'arena-menu');await page.keyboard.press('Escape')}
  assert.deepEqual(await state(),fresh);
  assert.equal(await page.evaluate(()=>localStorage.length),0);
  await tap(menu);if(meta.integrated)await tap('[data-arena-turn]');await tap(fill);await tap(start);await tap(fill);await tap(start);
  const five=await state();
  assert.deepEqual(five.cards,[0,1,2,3,4,undefined,undefined]);
  await garden(6);assert.equal((await state()).panel,'plant-duel');
  await tap('[data-duel-resume]');
  await garden('change');await tap('[data-duel-repick]');
  assert.deepEqual(await deck(),[0,1,2,3,4]);
  await tap('[data-pp-clear]');await page.keyboard.press('Escape');
  await tap('[data-duel-resume]');
  assert.deepEqual(await state(),five);
  report.steps.push('five-cancel-repick-no-adventure');
  const initial={edition:4,open:50,best:Array(50).fill(3),deck:[1,0],last:1,arenaBoss:7};
  await page.evaluate(save=>{localStorage.clear();localStorage.setItem('sprout.garden.v2',JSON.stringify(save))},initial);
  await page.reload();await home();
  await page.evaluate(()=>duelTest.saveAdventure());
  const original=(await state()).save,save=JSON.parse(original);
  assert.equal(save.slot.time,2);
  assert.equal(save.slot.rules.config.frequency,30);
  assert.equal(save.slot.dirty,true);
  assert.equal(save.slot.gold,250-seeds[1].cost);
  const verifyAdventure=s=>{
   assert.ok(s.save===original,'冒险档应逐字节保持原样');assert.deepEqual(s.slot,save.slot);
   assert.deepEqual(s.adventure,save.deck);assert.equal(s.boss,7);
  };
  const left=[6,1,0,2,3,5,4],right=[57,56,55,54,53,52,51];
  const pick=async ids=>{for(const id of ids)await tap('[data-seed="'+id+'"]')};
  await tap(menu);if(meta.integrated)await tap('[data-arena-turn]');await pick(left);await tap(start);
  await tap('[aria-label="上一页植物"]');await pick(right);
  await shot('p2');await tap(start);
  const schedule=await state();
  for(const [i,ids] of [left,right].entries()){
   await resize(sizes[i]);
   const before=await state();
   assert.equal(before.seat,i+1);assert.equal(before.phase,'ready');assert.equal(before.panel,'');
   assert.deepEqual(before.cards,ids);assert.deepEqual(before.deck,ids);
   assert.deepEqual(before.queue,schedule.queue);assert.deepEqual(before.initial,schedule.initial);
   assert.equal(before.gold,schedule.gold);assert.ok(before.cd.every(n=>n===0));
   assert.ok(before.plants.every(t=>ids.includes(t)));verifyAdventure(before);
   await garden(0);assert.equal((await state()).pick,ids[0]);
   await garden('cell');
   const after=await state(),seed=seeds[ids[0]];
   assert.deepEqual(after.plants,[...before.plants,seed.id]);
   assert.equal(after.gold,before.gold-seed.cost);assert.ok(after.cd[seed.id]>0&&after.cd[seed.id]<=seed.cd);
   await garden(0);assert.equal((await state()).pick,null);
   await shot('planted-'+(i+1));
   await garden('go');assert.equal((await state()).phase,'play');
   await page.evaluate(()=>duelTest.advance(6));
   await page.evaluate(()=>window.dispatchEvent(new Event('sproutbackground')));
   const paused=await state();
   assert.equal(paused.panel,'plant-duel');verifyAdventure(paused);
   if(!i)await layouts('pause');
   await tap('[data-duel-resume]');
   await garden('map');assert.equal((await state()).panel,'plant-duel');
   await page.keyboard.press('Escape');
   await page.evaluate(()=>duelTest.advance(240));
   const end=await state();
   assert.ok(['won','lost'].includes(end.phase),JSON.stringify([end.phase,end.time,end.panel]));
   assert.equal(end.panel,'plant-duel');verifyAdventure(end);
   report.rounds.push({seat:end.seat,deck:ids,planted:seed.id,cost:before.gold-after.gold,
    phase:end.phase,kills:end.kills,time:end.time,cartsUsed:end.used});
   assert.equal(await page.locator('.pp-score').count(),i+1);
   if(!i)await tap('[data-duel-next]');
  }
  report.steps.push('turns-same-plan-real-plant-both-advance-pause-finish');
  report.winner=await page.locator('h1').innerText();
  const [a,b]=report.rounds;
  const order=Number(a.phase==='won')-Number(b.phase==='won')||a.kills-b.kills||
   b.cartsUsed-a.cartsUsed||(a.phase==='won'?-1:1)*(Math.round(a.time*10)-Math.round(b.time*10));
  assert.equal(report.winner,order===0?'双方平手':order>0?'P1 获胜':'P2 获胜');
  await layouts('summary');
  await tap('[data-duel-replay]');assert.deepEqual(await deck(),left);
  await tap('[data-slot="0"]');await pick([7]);await tap(start);assert.deepEqual(await deck(),right);
  await tap(start);assert.deepEqual((await state()).cards,[7,...left.slice(1)]);
  await garden(0);await garden('cell');await garden('go');
  await garden('change');await garden('cell');
  const caster=await page.evaluate(()=>duelTest.manualSkill());
  assert.equal(caster.id,7);assert.equal(caster.ticket,1);
  const cast=await page.evaluate(()=>{duelTest.advance(.85);return duelTest.manualSkill()});
  assert.equal(cast.ticket,0);assert.ok(cast.cooldown>0);
  assert.ok(cast.impact.includes(seeds[7].signature.name));
  report.replaySkill={id:7,name:seeds[7].signature.name};
  report.steps.push('replay-replacement-manual-skill');
  await page.keyboard.press('p');await page.locator('.pp-duel-actions button').filter({hasText:'主菜单'}).tap();
  await home();verifyAdventure(await state());assert.equal((await state()).seat,undefined);
  await tap('.menu-item.people');assert.equal((await state()).panel,'boss-picker');
  await tap('header .close');await home();verifyAdventure(await state());
  report.steps.push('replay-memory-change-return-and-coop');
  await page.reload();await home();
  await tap('.menu-item.green');
  const restored=await state();
  assert.equal(restored.panel,'pause');assert.equal(restored.phase,'play');assert.equal(restored.time,2);
  assert.deepEqual(restored.deck,[1,0]);assert.equal(restored.seat,undefined);verifyAdventure(restored);
  report.steps.push('reload-resume-adventure');
  assert.deepEqual(report.errors,[]);
  const bad=report.layouts.filter(l=>l.issues.length);
  assert.deepEqual(bad,[]);
  report.passed=true;
  console.log(browserName,report.steps,report.winner,report.rounds.map(r=>r.phase),report.layouts.length,'layouts');
 }finally{
  await browser.close();
  fs.writeFileSync(path.join(out,'duel.json'),JSON.stringify(report,null,2));
 }
}
run().catch(error=>{console.error(error);process.exitCode=1});
