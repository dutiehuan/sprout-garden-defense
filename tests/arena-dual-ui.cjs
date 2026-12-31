'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const fixture=require('./arena-dual-fixture.cjs');
const engine=process.argv[2]||'chromium',out=fixture.out(engine);
const {html,meta}=fixture.mount();
fs.mkdirSync(out,{recursive:true});
const report={...meta,engine,errors:[],steps:[],rounds:[],input:engine==='chromium'?'CDP touchStart × 2':'Touch taps + overlapping PointerEvents'};
async function run(){
 const browser=await require('playwright')[engine].launch(engine==='chromium'?{channel:'msedge'}:{});
 report.version=browser.version();
 try{
  const page=await browser.newPage({hasTouch:true,viewport:{width:390,height:844},deviceScaleFactor:2});
  const session=engine==='chromium'?await page.context().newCDPSession(page):null;
  page.setDefaultTimeout(6000);
  page.on('pageerror',e=>{report.errors.push(e.message);console.error(e.message)});
  const url='http://dual-ui.test/';
  await page.route('**/*',r=>r.request().url()===url?r.fulfill({body:html,contentType:'text/html; charset=utf-8'}):r.abort());
  const tap=selector=>page.locator(selector).first().tap();
  const shot=name=>page.screenshot({path:path.join(out,'ui-'+name+'.png')});
  const state=()=>page.evaluate(()=>dualTest.state());
  const save=()=>page.evaluate(()=>dualTest.save);
  const advance=n=>page.evaluate(n=>dualTest.advance(n),n);
  const cards=()=>page.locator('.pp-slot').evaluateAll(nodes=>nodes.map(n=>JSON.parse(n.dataset.value)));
  const first='[data-pp-start]',fill='[data-pp-fill]',pick='[data-dual-pick]',exit='[data-dual-exit]';
  const open=async()=>{
   // Integrated mode requires a real menu route, never a call to the module.
   if(meta.integrated){
    await tap(process.env.ARENA_DUAL_MENU||'.menu-item.plant-duel');
    if(!await page.locator(pick).count())await tap(process.env.ARENA_DUAL_ENTRY||'[data-arena-dual]');
   }else await tap('.menu-item.plant-duel');
   await page.locator(pick).waitFor({state:'visible'});
   assert.match(await page.locator('.ad-modal').innerText(),/请找一位伙伴/);
   await tap(pick);
  };
  async function pair(a,b,cross=false){
   const selectors=[a,b].map((s,i)=>'.ad-lane[data-side="'+i+'"] '+s);
   const points=await page.evaluate(list=>list.map((s,i)=>{
    const r=document.querySelector(s).getBoundingClientRect();
    return {x:r.left+r.width/2,y:r.top+r.height/2,id:i+1,radiusX:4,radiusY:4,force:1};
   }),selectors);
   if(session){
    const touch=(type,touchPoints)=>session.send('Input.dispatchTouchEvent',{type,touchPoints});
    await touch('touchStart',points);
    if(cross)await touch('touchMove',points.map((p,i)=>({...points[1-i],id:p.id})));
    await touch('touchEnd',[]);
   }else await page.evaluate(({points,cross})=>{
    function fire(type,i,point){
     document.elementFromPoint(point.x,point.y).dispatchEvent(new PointerEvent(type,{
      pointerType:'touch',pointerId:i+10,clientX:point.x,clientY:point.y,isPrimary:i===0,button:0,
      bubbles:true,cancelable:true,buttons:type==='pointerup'?0:1}));
    }
    for(let i=0;i<2;i++)fire('pointerdown',i,points[i]);
    for(let i=0;i<2;i++){
     if(cross)fire('pointermove',i,points[1-i]);
     fire('pointerup',i,points[cross?1-i:i]);
    }
   },{points,cross});
  }
  const tick=()=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
  async function conclude(winner){
   await page.evaluate(()=>dualTest.finish());
   await page.locator('.ad-result').waitFor();
   const end=await state(),r=end.result;
   assert.equal(end.phase,'over');assert.equal(r.winner,winner);
   const content=await page.locator('.ad-modal').innerText();
   assert.ok(content.includes(winner===null?'双方平手':'P'+(winner+1)+' 获胜'));
   assert.ok(content.includes(r.time.toFixed(1)+' 秒'));
   assert.match(content,/同一帧失守判平/);
   for(let i=0;i<2;i++){
    const row=await page.locator('.ad-score').nth(i).innerText();
    for(const [label,key] of [['击杀','kills'],['漏怪','leaks'],['生命','hp']])
     assert.ok(row.includes(label+' '+r.scores[i][key]));
   }
   await tick();assert.deepEqual(await state(),end);
   report.rounds.push(r);
   await shot('result-'+winner);
  }
  await page.goto(url);
  await page.waitForFunction(()=>window.dualTest);
  await open();
  assert.equal(await page.locator('.pp-slot').count(),5);
  assert.ok(await page.locator('[data-seed]:disabled').count());
  await tap(fill);await tap(first);await tap(fill);
  await page.keyboard.press('Escape');await page.keyboard.press('Escape');
  await tap(exit);
  if(meta.integrated){assert.equal((await state()).panel,'arena-menu');await tap('#sheet .close')}
  assert.equal(await page.evaluate(()=>localStorage.length),0);
  report.steps.push('新档锁卡、双人取消无写入');
  await page.evaluate(()=>{dualTest.unlock();dualTest.saveAdventure();dualTest.hold(true)});
  const original=await save();
  assert.ok(original&&await page.evaluate(()=>dualTest.slot.time>1.99));
  const decks=[[1,0,2,3,4,5,6],[2,1,3,0,4,6,5]];
  await open();
  for(const deck of decks){
   for(const id of deck){
    const selector='[data-seed="'+id+'"]';
    if(!await page.locator(selector).count())await tap('[aria-label="下一页植物"]');
    await tap(selector);
   }
   assert.deepEqual(await cards(),deck);
   await tap(first);
  }
  await tick();
  const before=await state();
  assert.deepEqual(before.lanes.map(l=>l.deck),decks);
  assert.deepEqual(before.lanes[0].foes,before.lanes[1].foes);
  report.decks=decks;
  assert.deepEqual(await page.evaluate(()=>[1,2].map(i=>JSON.parse(localStorage.getItem('sprout.plant-pick.v1.dual-p'+i+'.7')))),decks);
  assert.equal(await save(),original);
  report.steps.push('两套有序七槽、冒险存档逐字节保留');
  await pair('[data-card="0"]','[data-card="0"]',true);
  assert.deepEqual((await state()).lanes.map(l=>l.pick),[0,0]);
  await pair('[data-cell="0"]','[data-cell="2"]');
  const planted=await state();
  assert.deepEqual(planted.lanes.map(l=>l.gold),[150,100]);
  assert.deepEqual(planted.lanes.map(l=>l.cd[0]),[4,7]);
  assert.equal(planted.lanes[0].plants[0].id,1);
  assert.equal(planted.lanes[1].plants[2].id,2);
  assert.equal(planted.lanes[0].plants[2],null);
  assert.equal(planted.lanes[1].plants[0],null);
  const pixels=()=>page.evaluate(()=>[...document.querySelectorAll('.ad-live')].map((el,i)=>{
   const r=document.querySelectorAll('.ad-cells')[i].getBoundingClientRect();
   const bounds=el.getBoundingClientRect(),k=el.width/bounds.width;
   const x=(r.left-bounds.left+r.width/4*(i===0?.5:2.5))*k,y=el.height*.59;
   const data=el.getContext('2d').getImageData(x-42,y-42,84,84).data;
   let count=0,sum=0;
   for(let j=3;j<data.length;j+=4){if(data[j]>60)count++;sum=(sum*31+data[j]+data[j-1]+data[j-2])>>>0}
   return {count,sum};
  }));
  await advance(1);
  const idle=await pixels();
  await advance(3);
  const next=await pixels();
  for(let i=0;i<2;i++){assert.ok(idle[i].count>100);assert.notEqual(idle[i].sum,next[i].sum)}
  report.motion={idle,next};
  await advance(3);
  assert.ok((await state()).lanes.every(l=>l.shots===0&&l.plants.some(p=>p?.pose.wind>0)));
  await advance(10);
  assert.ok((await state()).lanes.every(l=>l.shots>0&&l.plants.some(p=>p?.pose.fire>0)));
  await shot('fire');
  await page.setViewportSize({width:844,height:390});await tick();
  await pair('[data-cell="0"]','[data-cell="2"]');
  await advance(30);
  assert.ok((await state()).lanes.every(l=>l.skillCd>0&&l.plants.some(p=>p?.pose.focus>0)));
  await shot('charge');
  await advance(2);
  assert.ok((await state()).lanes.every(l=>l.plants.some(p=>p?.pose.cast>0)));
  await advance(8);await shot('skill');
  await advance(8);
  const impact=await state();
  assert.equal(impact.lanes[0].kills,1);
  assert.ok(impact.lanes[1].foes[0].freeze>0);
  const sounds=await page.evaluate(()=>dualTest.events);
  for(const cue of ['shoot','frost','plant:1:release','plant:2:hit'])assert.ok(sounds.includes(cue),cue);
  report.steps.push('双指跨区、双方种植、局部动态像素、前摇发射、旋屏双技能、命中和双侧音效');
  await page.evaluate(()=>window.dispatchEvent(new Event('sproutbackground')));
  await page.locator('[data-dual-resume]').waitFor();
  const paused=await state();assert.equal(paused.phase,'paused');
  await advance(150);assert.deepEqual(await state(),paused);
  await tap('[data-dual-resume]');await tick();
  assert.deepEqual(await state(),impact);
  await tap('[data-pause]');await tap('[data-dual-restart]');
  assert.deepEqual(await state(),before);
  await conclude(null);
  await tap('[data-dual-restart]');
  await tap('[data-side="0"] [data-card="0"]');await tap('[data-side="0"] [data-cell="0"]');
  await tap('[data-side="0"] [data-card="3"]');await tap('[data-side="0"] [data-cell="3"]');
  await conclude(0);
  await tap('[data-dual-repick]');
  assert.deepEqual(await cards(),decks[0]);await tap(first);
  assert.deepEqual(await cards(),decks[1]);await tap(first);
  await tap('[data-side="1"] [data-card="1"]');await tap('[data-side="1"] [data-cell="0"]');
  await tap('[data-side="1"] [data-card="2"]');await tap('[data-side="1"] [data-cell="3"]');
  await conclude(1);
  await tap('[data-dual-restart]');
  await advance(90);await page.keyboard.press('Escape');await tap(exit);
  const left=await state();
  await page.evaluate(()=>{
   window.orphanFrames=0;
   dualTest.measure(()=>window.orphanFrames++);
   dualTest.hold(false);window.dispatchEvent(new Event('sproutbackground'));
  });
  await tick();await tick();
  assert.equal(await page.evaluate(()=>window.orphanFrames),0);
  assert.deepEqual(await state(),left);
  assert.equal(await page.locator('.ad-live').count(),0);
  assert.equal(await save(),original);
  report.steps.push('后台与手动暂停、重开、自然平局与双方胜出、换卡记忆、中途退出');
  await page.reload();await page.waitForFunction(()=>window.dualTest);
  assert.equal(await save(),original);
  await page.locator('.menu-item.green.wide').tap();
  assert.equal((await state()).panel,'pause');
  assert.ok(await page.evaluate(()=>dualTest.slot.time>1.99));
  report.steps.push('重载继续冒险');
  assert.deepEqual(report.errors,[]);
  report.passed=true;
  console.log(engine,report.steps,report.rounds);
 }finally{
  fs.writeFileSync(path.join(out,'ui.json'),JSON.stringify(report,null,2));
  await browser.close();
 }
}
run().catch(error=>{console.error(error);process.exitCode=1});

