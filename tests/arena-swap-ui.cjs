'use strict';
// No injected scores, unit positions, damage or battle resources. Exercise
// the same DOM handlers, game clock, portraits and canvas as the local page.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {ui,enter,mount}=require('./arena-swap-fixture.cjs');
const browserName=process.argv[2]||'chromium';
const {out,launch}=ui(browserName);
const {html,meta}=mount(function(){
 Math.random=seeded(37001);
 const create=ArenaSwapModel.create,drawPlantFrame=drawPeoplePlant,drawEnemy=foeArt;
 let match,step,realTime=false,painted=0;
 const poses={},incoming=[];
 ArenaSwapModel.create=seat=>{
  match=create(seat);step=match.tick;
  match.tick=dt=>{if(realTime)step(dt)};
  return match;
 };
 drawPeoplePlant=function(id,pose,...args){
  if(panel==='arena-swap-live'){poses[id]=pose;painted++}
  return drawPlantFrame(id,pose,...args);
 };
 foeArt=function(e,t,preview){
  if(preview&&c.canvas.classList.contains('as-field')){
   const {x,row,stride}=e;
   incoming.push({x,row,stride});
  }
  return drawEnemy(e,t,preview);
 };
 window.swapTest={
  adventure(){
   inGarden=true;closePanel();reset(1,profile.deck);
   // Match adventure deployment so reload does not migrate a legacy snapshot.
   GameSettingsCampaign.prepare(GameSettingsCampaign.lineupConfig(false));resize();
   act('card0');
   act('tile',{x:midX(3)-(vertical?224:0),y:midY(2)+fieldY()});
   start();
   for(let i=0;i<120;i++)tick(1/60);
   returnHome();
  },
  live(on){realTime=on},
  step(dt){step(dt)},
  state(){
   const s=match?.state;
   return {panel,painted,poses,incoming:incoming.at(-1),results:match?.results,
    battle:s&&{attack:s.attack,defend:s.defend,round:s.round,time:s.time,paused:s.paused,
     energy:+s.energy.toFixed(4),gold:s.gold,pick:s.pick,attackPick:s.attackPick,
     cd:s.cd,attackCd:s.attackCd,skill:s.skillCd,life:s.life,aiming:s.aiming,
     plants:s.plants.map(p=>[p.t,p.row,p.col]),foes:s.foes.map(f=>[f.t,f.row]),
     shots:s.shots.length,entering:s.incoming.map(f=>[f.t,f.row])}};
  },
  campaign(){
   return {raw:localStorage.getItem(Profile.key),slot:profile.slot,deck:profile.deck,boss:profile.arenaBoss,
    time:game.time,plants:game.plants.map(p=>[p.t,p.row,p.col]),gold:game.gold};
  },
  motion(){
   // Render on the live board's scale in a separate surface. A fresh match
   // per ID pays the normal cost. Sun drops and sprites have real lifetimes.
   const canvas=document.createElement('canvas');
   canvas.style.cssText='position:fixed;left:0;top:0;width:336px;height:295px;pointer-events:none';
   document.body.append(canvas);
   const field=arenaSwapField(canvas),roster=ArenaSwapModel.cards(),plants=[],foes=[];
   const frame=(m,col)=>{
    m.paint(field);
    const w=canvas.width/6,h=canvas.height/5;
    return canvas.getContext('2d').getImageData(w*col,h*2,w,h).data;
   };
   const diff=(a,b)=>{
    let n=0;
    for(let i=0;i<a.length;i+=4)if(Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2])>12)n++;
    return n;
   };
   function fresh(t,f){
    const m=create(1);
    const deck=Array.from({length:7},(_,i)=>(i+t)%seeds.length);
    const attack=Array.from({length:5},(_,i)=>(i+f)%roster.length);
    if(!m.start(deck,attack))throw Error('unavailable deck '+t+'/'+f);
    return m;
   }
   try{
    for(const {id} of seeds){
     const m=fresh(id,0);
     if(m.plant(id,2,2))throw Error('plant '+id);
     // After planting particles expire, sample independent idle motion.
     // The cherry detonates in 680 ms, so sample its final fuse instead.
     m.tick(id===4?.55:.65);
     const a=frame(m,2);m.tick(id===4?.1:.37);
     const change=diff(a,frame(m,2));
     plants.push({id,change});
    }
    for(const {id,lead} of roster){
     const m=fresh(0,id);
     m.tick(20);
     if(m.send(id,2))throw Error('send '+id);
     m.tick(.1);const a=frame(m,5);
     m.tick(lead-.2);const b=frame(m,5);
     if(m.state.foes.length||m.state.incoming.length!==1)throw Error('early spawn '+id);
     m.tick(.1);
     if(m.state.foes[0]?.t!==id||m.state.incoming.length)throw Error('late spawn '+id);
     const live=frame(m,5);m.tick(.3);
     foes.push({id,lead,entry:diff(a,b),walk:diff(live,frame(m,5))});
    }
    return {plants,foes};
   }finally{field.destroy();canvas.remove()}
  },
  // Sample a single cell, away from resource counters and card animations.
  sample([x,y]){
   const el=sheet.querySelector('.as-field'),w=Math.floor(el.width/6),h=Math.floor(el.height/5);
   const a=el.getContext('2d').getImageData(w*x,h*y,w,h).data;
   let hash=0;
   for(let i=0;i<a.length;i++)hash=(Math.imul(hash,31)+a[i])>>>0;
   return hash;
  }
 };
});
const report={...meta,browserName,steps:[],errors:[]};
async function run(){
 const browser=await launch();
 report.version=browser.version();
 try{
  const page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:2,hasTouch:true});
  page.setDefaultTimeout(6000);
  page.on('pageerror',e=>{report.errors.push(e.message);console.error(e.message)});
  await page.route('**/*',r=>r.request().url()==='http://swap.test/'?
   r.fulfill({body:html,contentType:'text/html; charset=utf-8'}):r.abort());
  const locator=q=>page.locator(q);
  const tap=async(...selectors)=>{for(const q of selectors)await locator(q).tap()};
  const wait=()=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
  const state=()=>page.evaluate(()=>swapTest.state());
  const battle=async()=>(await state()).battle;
  const campaign=()=>page.evaluate(()=>swapTest.campaign());
  const storage=()=>page.evaluate(()=>Object.fromEntries(Object.entries(localStorage)));
  const sample=(x,y)=>page.evaluate(pos=>swapTest.sample(pos),[x,y]);
  const step=async dt=>{await page.evaluate(s=>swapTest.step(s),dt);await wait()};
  const shot=name=>page.screenshot({path:path.join(out,'ui-'+name+'.png')});
  const home=async()=>{
   if(!await locator('[data-panel=home]').count()){
    for(const q of JSON.parse(process.env.ARENA_SWAP_HOME||'[]'))await tap(q);
   }
   await page.locator('[data-panel=home]').waitFor();
  };
  const choose=['[data-pp-fill]','[data-pp-start]','[data-asp-fill]','[data-asp-start]'];
  const resume='[data-as-resume]',exit='[data-as-exit]',first='[data-as-first="1"]',second='[data-as-first="2"]';
  await page.goto('http://swap.test/');
  await home();
  await enter(page);
  await locator('[data-as-locked]').waitFor();
  await tap('[data-as-locked]');await home();
  async function progress(n){
   await page.evaluate(n=>{
    localStorage.clear();
    localStorage.setItem('sprout.garden.v2',JSON.stringify({edition:4,open:Math.min(n+1,50),
     best:Array(n).fill(3),deck:[1,0],last:1,arenaBoss:7,muted:true}));
   },n);
   await page.reload();await home();
  }
  await progress(1);
  const early=await campaign();
  await enter(page);await tap('[data-as-draw]');
  assert.match(await locator('#sheet h1').innerText(),/^P[12] 守方$/);
  async function locked(card,slot,size){
   assert.equal(await locator(slot).count(),size);
   const button=locator(card+':disabled').first();
   assert.ok(await button.isDisabled());
   assert.match(await button.getAttribute('aria-label'),/未解锁|隐藏植物/);
   const ids=()=>locator(slot).evaluateAll(all=>all.map(x=>x.dataset.value));
   const before=await ids();
   await button.evaluate(b=>b.click());assert.deepEqual(await ids(),before);
  }
  await locked('[data-seed]','.pp-slot',6);
  await tap(...choose.slice(0,2));
  await locked('[data-asp-card]','.asp-slot',3);
  await tap('[data-asp-card="0"]','[data-asp-info]');
  assert.match(await locator('.asp-profile').innerText(),/18.*冷却 3 秒/);
  assert.match(await locator('.asp-profile').innerText(),/出场 0\.7 秒/);
  await tap('[data-asp-next]','[data-asp-toggle]','[data-asp-return]');
  assert.ok(await locator('[data-asp-start]').isDisabled());
  await tap('[data-asp-fill]','[data-asp-slot="1"]','[data-asp-card="1"]');
  assert.ok(await locator('[data-asp-start]').isEnabled());
  for(let i=0;i<3;i++)await page.keyboard.press('Escape');
  await home();
  assert.deepEqual(await campaign(),early);
  assert.equal(await page.evaluate(()=>localStorage.length),1);
  report.steps.push('fresh-lock, draw, disabled plants and foes, edit, cancel');
  await progress(50);
  report.frames=await page.evaluate(()=>swapTest.motion());
  assert.equal(report.frames.plants.length,58);
  assert.equal(report.frames.foes.length,50);
  for(const sample of report.frames.plants)assert.ok(sample.change>30,'plant '+JSON.stringify(sample));
  for(const sample of report.frames.foes)assert.ok(sample.entry>30&&sample.walk>30,'foe '+JSON.stringify(sample));
  report.steps.push('58 live plants and 50 enemy entrances and gaits');
  await page.evaluate(()=>swapTest.adventure());
  const saved=await campaign();
  const before=await storage();
  assert.equal(saved.slot.time,2);assert.equal(saved.slot.dirty,true);
  assert.equal(saved.slot.rules.config.frequency,30);
  await enter(page);await tap(second,...choose);
  assert.equal((await battle()).attack,2);
  await tap(resume);
  // Verify that the live clock actually runs and is stopped on background.
  await page.evaluate(()=>swapTest.live(true));
  await page.waitForFunction(()=>swapTest.state().battle.time>=.15);
  await tap('[data-plant="0"]','[data-cell="0"]','[data-foe="0"]','[data-lane="4"]');
  await page.evaluate(()=>window.dispatchEvent(new Event('sproutbackground')));
  const frozen=await battle();
  assert.ok(frozen.paused);
  await step(90);assert.deepEqual(await battle(),frozen);
  await page.evaluate(()=>swapTest.live(false));
  await tap(resume);await page.keyboard.press('Escape');
  await tap('[data-as-restart]');
  await tap(first,...choose,resume);
  assert.equal((await battle()).time,0);
  await tap('[data-plant="1"]','[data-cell="5"]','[data-pause]',exit);
  await home();
  const stopped=(await state()).painted;
  await wait();assert.equal((await state()).painted,stopped);
  assert.deepEqual(await campaign(),saved);
  assert.deepEqual(await storage(),before);
  report.steps.push('P2 first, live clock, background, Escape, restart, early exit, campaign intact');
  await enter(page);await tap(first,...choose);
  const initial=await battle();
  assert.equal(initial.plants.length,0);assert.equal(initial.paused,true);
  assert.equal(initial.cd.every(x=>x===0),true);
  await tap(resume);
  await tap('[data-foe="7"]');
  assert.match(await locator('[data-raid]').innerText(),/能量不足/);
  assert.equal((await battle()).attackPick,null);
  // Commit contacts only at pointerdown. Move both held touches across to
  // the opposite side and release there, then check for extra placements.
  const cdp=browserName==='chromium'?await page.context().newCDPSession(page):null;
  async function pair(a,b){
   const points=await page.evaluate(qs=>qs.map((q,id)=>{
    const r=document.querySelector(q).getBoundingClientRect();
    return {id:id+1,x:r.left+r.width/2,y:r.top+r.height/2};
   }),[a,b]);
   if(cdp){
    const send=(type,touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
    await send('touchStart',points);
    await send('touchMove',points.map((p,i)=>({...points[1-i],id:p.id})));
    await send('touchEnd',[]);
   }else{
    await page.evaluate(points=>{
     const buttons=points.map(p=>document.elementFromPoint(p.x,p.y));
     for(const type of ['pointerdown','pointermove','pointerup','click']){
      for(const [i,p] of points.entries()){
       const at=type==='pointerdown'?i:1-i,to=points[at];
       buttons[at].dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,detail:type==='click'?1:0,
        pointerType:'touch',pointerId:p.id,isPrimary:i===0,clientX:to.x,clientY:to.y,button:0}));
      }
     }
    },points);
   }
  }
  await pair('[data-plant="1"]','[data-foe="0"]');
  const marked=await battle();
  assert.deepEqual([marked.pick,marked.attackPick],[1,0]);
  await pair('[data-cell="10"]','[data-lane="2"]');
  await step(.1);
  const deployed=await battle();
  assert.ok(await locator('[data-lane="2"]').isDisabled());
  assert.equal(await locator('[data-lane="2"] small').innerText(),'0.6s');
  assert.equal(await locator('[data-lane="1"]').isEnabled(),true);
  assert.deepEqual(deployed.entering,[[0,2]]);assert.deepEqual(deployed.plants,[[1,2,0]]);
  assert.deepEqual([deployed.energy,deployed.gold,deployed.pick,deployed.attackPick],[30.6,225,null,null]);
  assert.ok(await locator('[data-plant="1"]').isDisabled());
  assert.ok(await locator('[data-foe="0"]').isDisabled());
  const cue1=(await state()).incoming;
  const pixels1=await sample(5,2);
  await step(.4);
  const cue2=(await state()).incoming;
  assert.ok(cue1.x>cue2.x&&cue1.stride<cue2.stride&&cue2.row===2);
  assert.notEqual(pixels1,await sample(5,2));
  assert.equal((await battle()).foes.length,0);
  await shot('entering');
  await tap('[data-pause]');
  const paused=await battle();
  await page.setViewportSize({width:844,height:390});
  await step(2);assert.deepEqual(await battle(),paused);
  await tap(resume);await step(.2);
  const release=await battle();
  assert.ok(await locator('[data-lane="2"]').isEnabled());
  assert.deepEqual(release.foes,[[0,2]]);assert.equal(release.entering.length,0);
  assert.equal(release.shots,1);
  const fire=(await state()).poses[1];
  assert.ok(fire.fire>0&&fire.kick>0);
  await step(.6);
  const idle=(await state()).poses[1],still=await sample(0,2);
  await step(.25);
  const moving=(await state()).poses[1];
  assert.notEqual(still,await sample(0,2));
  assert.notEqual(moving.left,idle.left);assert.notEqual(moving.right,idle.right);
  assert.notEqual(moving.lean,idle.lean);assert.notEqual(moving.left,moving.right);
  await step(.25);
  const wind=(await state()).poses[1];
  assert.ok(wind.wind>0&&wind.kick<0);
  await step(.1);assert.ok((await state()).poses[1].fire>0);
  await tap('[data-plant="0"]','[data-cell="16"]','[data-skill]','[data-cell="16"]');
  await step(.35);
  const focus=(await state()).poses[0];assert.ok(focus.focus>0);
  await shot('charging');
  await step(.25);assert.ok((await state()).poses[0].cast>0);
  await step(.2);assert.equal((await battle()).skill,16);
  await tap('[data-dig]','[data-cell="16"]');
  assert.deepEqual((await battle()).plants,[[1,2,0]]);
  report.motion={cue1,cue2,idle,moving,wind,fire,focus};
  report.steps.push(cdp?'simultaneous browser touch contacts':'interleaved DOM pointers and synthetic click rejection',
   'entry motion, independent leaf and crown poses, charge, fire, skill, dig, pause and rotate');
  await step(.3);
  for(const row of [0,1,4]){
   await tap('[data-foe="0"]','[data-lane="'+row+'"]');
   await step(3);
  }
  await step(90);
  await locator('[data-as-next]').waitFor();
  const [one]=(await state()).results;
  assert.deepEqual(await storage(),before);
  assert.ok(one.broken&&one.leaks===3&&one.kills===1&&one.tenths<900);
  const attackPoints=(390-one.tenths/10).toFixed(1);
  assert.equal(await locator('[data-as-result] strong').innerText(),'攻破 '+(one.tenths/10).toFixed(1)+' 秒');
  assert.equal((await locator('[data-as-points]').innerText()).replace(/\s/g,''),'攻'+attackPoints+'守1.0');
  await tap('[data-as-next]');
  assert.equal(await locator('#sheet h1').innerText(),'P1 守方');
  await tap(...choose);
  const reset=await battle();
  assert.deepEqual(reset,{...initial,attack:2,defend:1,round:2});
  await page.setViewportSize({width:390,height:844});
  await tap(resume);
  await step(90);
  await locator('[data-as-replay]').waitFor();
  assert.equal(await locator('#sheet h1').innerText(),'P1 获胜');
  assert.equal(await locator('[data-as-result] strong').last().innerText(),'守满 90.0 秒');
  assert.match(await locator('[data-as-points]').last().innerText(),/攻 0\.0\s+守 300\.0/);
  const total=await locator('.as-total').innerText();
  assert.equal(total.replace(/\s/g,''),'P1'+(690-one.tenths/10).toFixed(1)+'总分1.0P2');
  report.results=(await state()).results;report.total=total;
  const after=await storage();
  const expected={...before};
  for(const who of [1,2]){
   expected['sprout.plant-pick.v1.arena-swap-p'+who+'.7']='[0,1,2,3,4,10,5]';
   expected['sprout.arena-swap.foes.p'+who]='[0,1,3,6,7]';
  }
  assert.deepEqual(after,expected);
  await shot('winner');
  await tap('[data-as-replay]');
  for(const action of [second,'[data-as-next]']){
   // The previous complete decks should be ready without filling again.
   await tap(action,'[data-pp-start]','[data-asp-start]',resume);await step(90);
  }
  await locator('[data-as-replay]').waitFor();
  assert.equal(await locator('#sheet h1').innerText(),'双方平手');
  assert.equal((await locator('.as-total').innerText()).replace(/\s/g,''),'P1300.0总分300.0P2');
  await tap(exit);await home();
  assert.deepEqual(await campaign(),saved);
  await page.reload();await home();
  await tap('.menu-item.green.wide');
  await locator('[data-panel=pause]').waitFor();
  assert.deepEqual(await campaign(),saved);
  report.steps.push('natural breach, full reset, natural hold, totals, replay draw, restore adventure after reload');
  assert.deepEqual(report.errors,[]);
  report.passed=true;
  console.log(browserName,report.steps,report.results,report.total);
 }finally{
  fs.writeFileSync(path.join(out,'ui.json'),JSON.stringify(report,null,2));
  await browser.close();
 }
}
run().catch(error=>{console.error(error);process.exitCode=1});
