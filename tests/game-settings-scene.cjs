'use strict';
// Exercise the actual menu, canvas pointers, quizzes, inventory, campaign
// saves and map. Only the clock and the length of the final wave are driven.
const assert=require('node:assert/strict'),path=require('node:path');
const {mount}=require('./game-settings-fixture.cjs');
const root=path.resolve(__dirname,'..'),tools=path.join(root,'.build','webkit-check');
process.env.PLAYWRIGHT_BROWSERS_PATH ||=path.join(tools,'browsers');
const pw=require(require.resolve('playwright',{paths:[tools,root]}));

function observe(){
 const draw=Study.drawFor;
 let offered;
 Study.drawFor=(...args)=>{
  const q=draw(...args);
  offered={answer:q.answer,source:args[4]?.source,difficulty:args[4]?.difficulty};
  return q;
 };
 // Let the test advance actual 60 Hz ticks, independent of the GPU and the
 // time taken by touch gestures or a viewport change.
 scheduleGardenFrame=()=>{};
 Math.random=seeded(3721);
 function state(){
  const r=game.rules;
  return {panel,phase:game.phase,offered,time:game.time,wait:game.questionWait,
   rules:r,skill:game.ticket,ultimate:game.casts,charge:game.charge,skillCd:game.skillCd,
   aiming:game.aiming,windup:!!manualCaster(),gold:game.gold,base:game.level.gold,
   foes:game.foes.map(e=>[e.maxHp,foeStats[e.t].hp,e.hp]),index:game.index,
   hud:r&&['skill','ultimate'].map(GameSettingsCampaign.hudText),
   answered:game.answered,right:game.right,tip,gate:profile.nextGate,open:profile.open,
   log:profile.data.log.map(row=>row[3]),slot:profile.slot&&{
    retry:profile.slot.rules?.retry,ticket:profile.slot.ticket,casts:profile.slot.casts,
    wait:profile.slot.questionWait,windup:profile.slot.plants.some(p=>p.windup?.manual)}};
 }
 function coords(id){
  resize();render();
  const bounds=view.getBoundingClientRect();
  const [x,y,w,h]=id==='sun'?[midX(0)-(vertical?224:0),midY(1)+fieldY(),0,0]:
   id==='pause'?toolRect(3):navRect(id==='skill'?'change':id);
  return [bounds.left+(ox+(x+w/2)*scale)*bounds.width/view.width,
   bounds.top+(oy+(y+h/2)*scale)*bounds.height/view.height];
 }
 // Sample a strip 44 CSS pixels wide through each real button. Compare the
 // campaign hit test with the unextended HUD at each point. The available
 // height stops at the safe edge, a neighbouring control or the lawn.
 function targets([left=0,top=0,bottom=0,right=left]){
  for(const [key,v] of Object.entries({left,top,bottom,right}))
   document.documentElement.style.setProperty('--safe-'+key,v+'px');
  resize();
  const safe=gardenBounds.getBoundingClientRect(),bounds=view.getBoundingClientRect();
  const config=game.rules;
  let protectedHits=0,expanded=0;
  function measure(id){
   const [x,y,w,h]=navRect(id==='skill'?'change':id);
   const cx=bounds.left+(ox+(x+w/2)*scale)*bounds.width/view.width;
   const cy=bounds.top+(oy+(y+h/2)*scale)*bounds.height/view.height;
   let best=0,room=0,run=0,available=0;
   for(let dy=-44;dy<44;dy++){
    let hit=true,free=true;
    for(let dx=-22;dx<22;dx++){
     const clientX=cx+dx+.5,clientY=cy+dy+.5;
     if(clientX<safe.left||clientX>=safe.right||clientY<safe.top||clientY>=safe.bottom){
      hit=free=false;break;
     }
     const p=locate({clientX,clientY},bounds);
     game.rules=null;
     const original=buttonAt(p,null);
     game.rules=config;
     const target=buttonAt(p,null);
     if(original&&original!==id){
      protectedHits++;
      if(original!==target)throw Error('误触 '+original+' → '+target);
      free=false;
     }
     if(!original&&target===id){
      expanded++;
      if(buttonAt(p,{})!=='collect')throw Error('遮挡阳光');
     }
     if(target!==id)hit=false;
    }
    run=hit?run+1:0;best=Math.max(best,run);
    available=free?available+1:0;room=Math.max(room,available);
   }
   return {best,room};
  }
  // Check every card, tool and tile, including controls far from the bottom
  // strip. Both drawing and hit testing must follow the portrait relocation.
  function check(id,[x,y,w,h]){
   const actual=buttonAt({x:x+w/2,y:y+h/2},null);
   if(actual!==id)throw Error('命中错误 '+id+' → '+actual);
  }
  for(const id of ['map','school','atlas'])check(id,navRect(id));
  topIDs.forEach((id,i)=>check(id,toolRect(i)));
  for(let i=0;i<SLOT_COUNT;i++)check('card'+i,cardRect(i));
  check('card7',shovelRect());
  for(let r=0;r<ROWS;r++)for(let j=0;j<COLS;j++){
   check('tile',[midX(j)-(vertical?224:0),midY(r)+fieldY(),0,0]);
  }
  return {skill:measure('skill'),ultimate:measure('ultimate'),protectedHits,expanded};
 }
 window.gs={state,coords,targets,
  step(frames){for(let i=0;i<frames;i++)tick(1/60);return state()},
  damage(){hurt(game.foes.find(e=>e.hp>1),1);return state()},
  // Keep one living enemy on the board across the whole interval so that
  // changing wave gaps, kills, or an early victory cannot affect the clock.
  stationary(){
   game.plants=[];game.queue=[];game.foes.length=1;game.foes[0].speed=0;
  },
  finishWave(){
   game.index=game.queue.length;
   for(const e of game.foes)hurt(e,e.hp);
   tick(1/60);
  },
  earlyReward(){return reward('level',profile.open+1)}
 };
}

async function run(kind){
 assert.ok(['chromium','webkit'].includes(kind));
 const {html,integrated}=mount(observe);
 const browser=await pw[kind].launch(kind==='chromium'?{channel:'msedge'}:{});
 const errors=[];
 try{
  const page=await browser.newPage({hasTouch:true,deviceScaleFactor:2,viewport:{width:390,height:844}});
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
  page.setDefaultTimeout(5000);
  await page.route('**/*',route=>route.fulfill({contentType:'text/html; charset=utf-8',body:html}));
  const state=()=>page.evaluate(()=>gs.state());
  const step=n=>page.evaluate(n=>gs.step(n),n);
  const tap=selector=>page.locator(selector).tap();
  const button=text=>page.getByRole('button',{name:text,exact:true}).tap();
  const home=text=>page.locator('.menu-item').filter({hasText:text}).tap();
  const exit=()=>tap('button.close');
  const next=()=>tap('[data-next]');
  const panel=async name=>assert.equal((await state()).panel,name);
  const hit=async(id,dy=0)=>{
   const [x,y]=await page.evaluate(key=>gs.coords(key),id);
   await page.touchscreen.tap(x,y+dy);
  };
  const choose=(field,value)=>tap('[data-gs-field="'+field+'"][data-gs-value="'+value+'"]');
  async function options(settings){
   await tap('[data-gs-open]');
   for(const [key,value] of Object.entries(settings))await choose(key,value);
   assert.equal(await page.locator('.gs-save').innerText(),'已保存');
   await exit();
   await panel('settings');
   await exit();
  }
  async function reload(){
   await page.reload();
   await page.waitForSelector('.menu-item');
   await panel('home');
  }
  async function resume(){
   await home('继续');await panel('pause');
   await button('继续游戏');await panel('');
   return state();
  }
  async function deploy(){
   await home('开始游戏');
   await tap('[data-level="1"]');
   const preview=await page.locator('.brief span').innerText();
   await tap('[data-deploy]');
   if((await state()).panel==='confirm')await button('确认布阵');
   await panel('');
   const ready=await state();
   assert.equal(ready.phase,'ready');
   assert.equal(preview,'初始阳光 '+ready.gold);
   await hit('go');
   const begun=await state();
   assert.equal(begun.phase,'play');
   assert.deepEqual([begun.skill,begun.ultimate],[0,0]);
   assert.deepEqual(begun.hud,['技能答题','必杀答题']);
   return begun;
  }
  async function answer(source,correct=true){
   const before=await state();
   assert.equal(before.panel,'quiz');
   assert.equal(await page.locator('.quiz-stage[data-gs-quiz]').count(),1);
   assert.equal(before.offered.source,source);
   assert.equal(await page.locator('.choice:enabled').count(),3,'弹题时不得穿透点击或自动代答');
   if(source!=='unlock')assert.equal(before.offered.difficulty,before.rules.config.difficulty);
   await tap('[data-index="'+((before.offered.answer+Number(!correct))%3)+'"]');
   const after=await state();
   assert.equal(after.log.length,before.log.length+1);
   assert.equal(after.log.at(-1),source);
   assert.equal(after.time,before.time);
   if(source==='unlock')assert.deepEqual([after.answered,after.right],[before.answered,before.right],
    '地图与结算解锁只写学习记录和解锁进度');
   assert.equal(await page.locator('.choice:enabled').count(),0);
   assert.equal(await page.locator('.choice.bad').count(),Number(!correct));
   return after;
  }
  async function earn(source,previous){
   await hit(source);
   if(previous){
    await panel('game-stock');
    assert.equal(await page.locator('.gs-counter b').innerText(),'可用 '+previous+' 次');
    await tap('[data-gs-earn]');
   }
   const first=await answer(source);
   assert.equal(first[source],previous);
   assert.equal(first.rules[source+'Right'],1);
   assert.match(await page.locator('.hint').innerText(),/还差 1 题/);
   await next();
   const second=await answer(source);
   assert.equal(second[source],previous+1);
   assert.equal(second.rules[source+'Right'],0);
   assert.match(await page.locator('.explain h2').innerText(),new RegExp('已攒 '+(previous+1)+' 次'));
   await next();await panel('');
   assert.equal((await state())[source],previous+1,'答对后不可自动消耗');
   await step(120);
  }
  await page.goto('http://garden-settings.test/');
  await page.waitForSelector('.menu-item');
  const config={difficulty:'hard',frequency:60,skillNeed:2,ultimateNeed:2,gateNeed:3};
  await home('设置');
  assert.equal(await page.locator('[data-audio-volume]').count(),2);
  await options(config);
  await reload();
  await home('设置');await tap('[data-gs-open]');
  const selected=await page.locator('[data-gs-field][aria-pressed=true]').evaluateAll(list=>
   Object.fromEntries(list.map(b=>[b.dataset.gsField,b.dataset.gsValue])));
  for(const [k,v] of Object.entries(config))assert.equal(selected[k],String(v));
  await exit();await exit();
  let s=await deploy();
  assert.equal(s.gold,s.base-25);
  assert.deepEqual(s.rules.config,config);
  assert.ok(s.foes.length&&s.foes.every(([hp,base])=>hp===Math.round(base*115/100)));
  const screens=[
   [390,844,0,47,34],[844,390,47,0,21],[844,390,59,0,21,0],[932,430,59,0,21],
   [740,360],[667,375],[640,360],[480,320],[375,667],[412,915],[768,1024],[1024,768],
   [1280,720],[568,320],[320,480],[320,568],[360,640],[600,600],[360,480],
   [320,320],[320,480,0,24,20],[568,320,0,24,24],[480,280],[390,844]
  ];
  let full=0,protectedHits=0,expanded=0;
  for(const [width,height,...insets] of screens){
   await page.setViewportSize({width,height});
   const area=await page.evaluate(args=>gs.targets(args),insets);
   protectedHits+=area.protectedHits;expanded+=area.expanded;
   for(const id of ['skill','ultimate']){
    const {best,room}=area[id];
    assert.ok(best>=44,JSON.stringify({width,height,insets,id,best,room}));
    if(best>=44)full++;
   }
  }
  assert.equal(full,screens.length*2);
  assert.ok(protectedHits>0&&expanded>0);
  console.log(kind,'战场触控',{screens:screens.length,full,protectedHits,expanded});
  await hit('skill');
  assert.equal((await step(200)).time,0);
  s=await answer('skill',false);
  assert.deepEqual([s.skill,s.rules.skillRight,s.slot.retry],[0,0,5]);
  await next();await hit('ultimate');
  await panel('');assert.match((await state()).tip,/答题冷却/);
  await step(299);await hit('skill');await panel('');
  await step(1);await hit('ultimate');await panel('quiz');
  assert.equal((await state()).slot.retry,5);
  await reload();s=await resume();
  assert.deepEqual([s.rules.retry,s.ultimate,s.log.length],[5,0,1]);
  await step(300);
  // The first wave and the 60 second timer must survive the old 38 s limit.
  s=await state();
  assert.ok(s.index>0&&s.foes.length&&s.foes.every(([hp,base])=>hp===Math.round(base*115/100)));
  assert.ok(s.wait>49.99&&s.wait<50.01);
  await earn('ultimate',0);await earn('ultimate',1);
  await page.setViewportSize({width:844,height:390});
  await earn('skill',0);await earn('skill',1);
  s=await page.evaluate(()=>gs.damage());
  assert.ok(s.foes.some(([max,,hp])=>hp>0&&hp<max));
  assert.deepEqual(s.hud,['技能×2','必杀×2']);
  assert.deepEqual([s.answered,s.right],[9,8]);
  await hit('pause');await button('设置');
  await options({difficulty:'easy',frequency:0,gateNeed:1});
  await panel('pause');
  await reload();const restored=await resume();
  assert.deepEqual(restored.rules.config,config);
  assert.equal(restored.gold,s.gold);
  assert.deepEqual(restored.foes,s.foes);assert.equal(restored.wait,s.wait);
  assert.deepEqual(restored.hud,s.hud);
  await hit('skill');await tap('[data-gs-use]');await hit('sun');
  assert.ok((await step(12)).windup);
  await hit('skill');
  assert.equal((await state()).skill,2,'取消蓄力保留机会');
  await hit('skill');await tap('[data-gs-use]');await hit('sun');
  await step(15);await hit('pause');
  await reload();s=await resume();
  assert.ok(s.windup&&s.slot.windup,'多次库存可恢复主动蓄力');
  assert.equal((await step(32)).skill,2);
  s=await step(1);
  assert.deepEqual([s.skill,s.slot.ticket,s.skillCd],[1,1,2]);
  await hit('ultimate');await tap('[data-gs-use]');
  s=await state();
  assert.deepEqual([s.ultimate,s.slot.casts,s.charge],[1,1,25]);
  await hit('ultimate');
  assert.equal(await page.locator('[data-gs-use]').isDisabled(),true);
  assert.equal(await page.locator('[data-gs-earn]').isEnabled(),true);
  await exit();
  console.log(kind,'主菜单、暂停设置、真题、误答与重开冷却、双库存、取消与恢复蓄力、两种扣次通过');
  await page.evaluate(()=>gs.finishWave());
  await panel('result');
  assert.deepEqual((await state()).gate,{id:2,need:3,right:0});
  assert.match(await page.locator('.result-overview').innerText(),/还差 3 题/);
  assert.equal(await page.evaluate(()=>gs.earlyReward()),false);
  await button('答题开启下一关');
  s=await answer('unlock');
  assert.equal(s.offered.difficulty,'easy','关外答题采用当前难度');
  assert.deepEqual([s.open,s.gate.right],[1,1]);
  assert.doesNotMatch(await page.locator('.explain h2').innerText(),/解锁/);
  await button('稍后再答');
  await button('主菜单');await reload();
  await home('开始游戏');
  const node=page.locator('[data-level="2"]');
  assert.match(await node.innerText(),/还差 2 题/);
  await node.tap();
  s=await answer('unlock',false);
  assert.deepEqual([s.open,s.gate.right],[1,1]);
  await next();await answer('unlock');await exit();
  assert.match(await node.innerText(),/还差 1 题/,'返回缓存地图时更新余题');
  await node.tap();await exit();
  assert.equal((await state()).gate.right,2);
  await node.tap();s=await answer('unlock');
  assert.deepEqual([s.open,s.gate],[2,null]);
  await next();await panel('lineup');
  await reload();
  assert.equal((await state()).open,2);
  console.log(kind,'结算与地图共用三题门槛、退出重开、答错及改设置不绕关、永久解锁通过');

  const presets=[['easy',50,80],['normal',0,100],['hard',-25,115],['normal',0,100]];
  for(const [i,seconds] of [0,15,30,60].entries()){
   const [difficulty,delta,percent]=presets[i];
   await home('设置');
   await options({frequency:seconds,difficulty,skillNeed:seconds===15?2:1});
   s=await deploy();
   assert.equal(s.gold,s.base+delta);
   assert.ok(s.foes.length&&s.foes.every(([hp,base])=>hp===Math.round(base*percent/100)));
   assert.equal(s.wait,seconds);
   await page.evaluate(()=>gs.stationary());
   if(!seconds){
    assert.equal((await step(7200)).panel,'');
    // Land just outside the small painted button on a landscape phone.
    await hit('skill',-17);await panel('quiz');await exit();
    assert.equal((await state()).rules.retry,5);
    await step(300);await hit('ultimate',-17);await panel('quiz');
    await exit();await step(300);
   }else{
    assert.equal((await step(seconds*60-1)).panel,'');
    s=await step(1);
    assert.deepEqual([s.panel,s.wait,s.offered.source],['quiz',seconds,'random']);
    assert.equal((await step(120)).time,s.time);
    s=await answer('random');
    if(seconds===15){
     assert.deepEqual([s.skill,s.rules.skillRight],[0,1]);
     await next();s=await answer('skill');
    }
    assert.deepEqual([s.skill,s.ultimate,s.slot.ticket],[1,0,1]);
    await next();
    assert.equal((await step(seconds*60-1)).panel,'');
    await step(1);
    s=await answer('random',seconds!==15);
    assert.equal(s.skill,seconds===15?1:2,'已有库存仍会自动弹题，答错保留原次数');
    await next();
   }
   await hit('pause');await button('主菜单');
  }
  console.log(kind,'三档难度、仅手动 120 秒、15/30/60 秒首题与第二题、自动接主动、触控扩展通过');

  // Start from a genuine saved battle and remove fields unavailable before
  // this feature. Old "2 casts remaining" never becomes two earned casts.
  await page.evaluate(()=>{
   const key='sprout.garden.v2',raw=JSON.parse(localStorage.getItem(key));
   delete raw.slot.rules;
   Object.assign(raw.slot,{ticket:1,casts:2,questionWait:21,charge:-7});
   localStorage.setItem(key,JSON.stringify(raw));
  });
  await reload();s=await resume();
  assert.deepEqual([s.skill,s.ultimate,s.rules.config.difficulty,s.wait],[1,0,'normal',30]);
  assert.equal(s.charge,0);
  console.log(kind,'3.8.0 旧档迁移通过');

  await hit('pause');await button('主菜单');await home('设置');
  await options({frequency:0,skillNeed:5,ultimateNeed:4,gateNeed:5});
  await deploy();
  await page.keyboard.press('s');
  await answer('skill');await exit();
  await page.keyboard.press('q');
  await answer('ultimate');await next();
  s=await answer('ultimate',false);
  assert.deepEqual([s.ultimate,s.skill,s.rules.skillRight,s.rules.ultimateRight,s.slot.retry],[0,0,1,1,5]);
  await next();await reload();s=await resume();
  assert.deepEqual([s.rules.skillRight,s.rules.ultimateRight,s.rules.retry],[1,1,5]);
  await step(300);
  await hit('skill');
  for(let n=2;n<=5;n++){
   s=await answer('skill');
   assert.deepEqual([s.skill,s.rules.skillRight,s.rules.ultimateRight],[Number(n===5),n%5,1]);
   if(n<5)await next();
  }
  await button('选择植物');assert.ok((await state()).aiming);
  await hit('sun');
  s=await step(48);
  assert.deepEqual([s.skill,s.slot.ticket,s.skillCd],[0,0,2]);
  await step(72);
  await hit('ultimate');
  for(let n=2;n<=4;n++){
   s=await answer('ultimate');
   assert.deepEqual([s.ultimate,s.rules.ultimateRight,s.slot.casts],[Number(n===4),n%4,Number(n===4)]);
   if(n<4)await next();
  }
  await button('释放必杀');
  s=await state();
  assert.deepEqual([s.ultimate,s.slot.casts,s.charge],[0,0,25]);
  await step(120);
  await hit('ultimate');
  // Casting is cooling down but the player can already earn another charge.
  for(let n=1;n<=4;n++){
   s=await answer('ultimate');
   assert.equal(s.ultimate,Number(n===4));
   if(n<4)await next();
  }
  assert.ok(s.charge>0);
  assert.equal(await page.getByRole('button',{name:'释放必杀'}).count(),0);
  await exit();assert.equal((await state()).ultimate,1);
  console.log(kind,'S/Q、两种进度重开、防刷、5/4 题即用或保留、释放冷却中从零再攒通过');

  // Emulate an existing frontier between maps. The level 6 marker is hidden
  // by fog, so both the province and the map action must expose its progress.
  // Leave the garden first. Its beforeunload checkpoint would otherwise
  // overwrite the prepared save with the still-running level 1 profile.
  await hit('pause');await button('主菜单');await panel('home');
  await page.evaluate(()=>{
   const key='sprout.garden.v2',raw=JSON.parse(localStorage.getItem(key));
   raw.open=5;raw.best.fill(3,0,5);raw.nextGate={id:6,need:5,right:2};
   localStorage.setItem(key,JSON.stringify(raw));
  });
  await reload();s=await resume();
  assert.equal(s.open,5);
  assert.deepEqual(s.gate,{id:6,need:5,right:2});
  const counts=[s.answered,s.right,s.skill,s.ultimate];
  await hit('pause');await button('冒险地图');
  await panel('map');
  const fog=page.locator('.province.quiz');
  assert.match(await fog.innerText(),/还差 3 题/);
  await button('驱雾 · 还差 3 题');
  await answer('unlock');await button('稍后再答');
  assert.match(await fog.innerText(),/还差 2 题/);
  await tap('.map-bottom button:not(.primary)');await panel('pause');
  await reload();s=await resume();
  assert.deepEqual(s.gate,{id:6,need:5,right:3});
  assert.deepEqual([s.answered,s.right,s.skill,s.ultimate],counts);
  console.log(kind,'跨区域驱雾和暂停局统计隔离通过');
  assert.deepEqual(errors,[]);
  console.log(kind,browser.version(),integrated?'已接入发布页':'只读页面 + 内存接点');
 }finally{await browser.close()}
}
run(process.argv[2]||'chromium').catch(e=>{console.error(e);process.exitCode=1});
