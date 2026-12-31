// Run against a read-only copy of the shipping HTML served in memory. This
// injection enters the new screen without editing the real menu or build order.
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const fixture=require('./plant-pick-fixture.cjs');
const {seeds}=require('../src/roster');
const browserName=process.argv[2]||'chromium';
assert.ok(['chromium','webkit'].includes(browserName));
const out=fixture.out(browserName);
fs.mkdirSync(out,{recursive:true});
function inject(){
 let launches=0,other=null;
 window.picker={
  open(options={}){
   pickVersusPlants({...options,back:home,start:(ids,opponent)=>{
    launches++;
    closePanel();
    if(opponent){
     reset(1,opponent);
     other=Array.from({length:opponent.length},(_,i)=>cardType(i));
    }
    reset(1,ids);resize();render();
   }});
  },
  state(){
   return {launches,other,panel,time:game.time,phase:game.phase,gold:game.gold,deck:game.deck,
    slots:Array.from({length:SLOT_COUNT},(_,i)=>cardType(i)),plants:game.plants.map(p=>p.t),
    cd:game.cd,pick:game.pick,
    slot:profile.slot,boss:profile.arenaBoss,checkpoint:localStorage.getItem(Profile.key)};
  },
  point(target){
   const bounds=view.getBoundingClientRect();
   const [x,y,w,h]=target==='go'?mainRect():target==='cell'?
    [midX(3)-(vertical?224:0),midY(2)+fieldY(),0,0]:cardRect(target);
   return [bounds.left+(ox+scale*(x+w/2))*bounds.width/view.width,
    bounds.top+(oy+scale*(y+h/2))*bounds.height/view.height];
  },
  home,stage:id=>Profile.seedStage[id]
 };
}
const {html,meta}=fixture.mount(inject);
const results={browserName,...meta,layouts:[],passed:[],errors:[]};
const sizes=[[320,480],[320,480,0,47,34],[320,568],[360,640,0,24,24],[390,844,0,47,34],
 [430,932,0,59,34],[390,551,0,47,34],[441,441,0,24,24],[768,1024],[480,280],[480,280,30,24,24],
 [480,320,34,0,18],[568,320,44,24,21],[640,320],[667,375],[740,360],[812,375,44,0,21],
 [844,390,47,0,21],[915,412,32,0,24],[1024,600],[1024,768],[1280,720],[844,390,59,0,21,0],
 [481,280,30,11,16],[481,280,30,12,14],[481,280,30,10,16],[375,667,0,20,0],
 [360,568],[320,601,0,59,52],[592,336],[480,480],[720,720,0,47,34],[1366,768],
 [320,480,0,59,52],[500,500,0,28,24]];
function checkLayout(){
 const $=s=>document.querySelector(s),rect=el=>el.getBoundingClientRect();
 const root=$('#sheet'),issues=[],active=root.querySelector('.pp-main').hidden?'.pp-detail':'.pp-main';
 const area=rect($('#garden-safe'));
 const inside=(b,a)=>b.left>=a.left-1&&b.top>=a.top-1&&b.bottom<=a.bottom+1&&b.right<=a.right+1;
 const min={tap:100,art:500};
 const rendered=el=>el.getClientRects().length&&getComputedStyle(el).visibility!=='hidden';
 const buttons=[...root.querySelectorAll('button')].filter(rendered);
 for(const el of [root,...root.querySelectorAll('*')].filter(rendered)){
  const b=rect(el),name=el.className||el.tagName;
  if(!inside(b,area))issues.push([name,'safe']);
  if(el!==root&&!inside(b,rect(root)))issues.push([name,'outside']);
  if(el.scrollWidth>el.clientWidth+1||el.scrollHeight>el.clientHeight+1)
   issues.push([name,'overflow',el.scrollWidth-el.clientWidth,el.scrollHeight-el.clientHeight]);
  if(el.matches('button')){
   min.tap=Math.min(min.tap,b.width,b.height);
   if(Math.min(b.width,b.height)<43.9)
    issues.push([name,'small-target',el.getAttribute('aria-label')||el.textContent.trim(),b.width,b.height]);
   if(!el.contains(document.elementFromPoint(b.left+b.width/2,b.top+b.height/2)))issues.push([name,'obscured']);
   for(const other of buttons){
    if(other===el)continue;
    const r=rect(other);
    if(Math.min(r.right,b.right)-Math.max(r.left,b.left)>1&&Math.min(r.bottom,b.bottom)-Math.max(r.top,b.top)>1)
     issues.push([name,'overlap',other.className]);
   }
  }
  if(el.matches('.pp-portrait canvas'))min.art=Math.min(min.art,b.width,b.height);
  for(const node of el.childNodes){
   if(node.nodeType!==3||!node.textContent.trim())continue;
   const range=document.createRange();range.selectNode(node);
   const owner=el.closest('button,.pp-profile,.pp-main,header')||root;
   if(!inside(range.getBoundingClientRect(),rect(owner)))issues.push([name,'text',node.textContent]);
  }
 }
 if(min.tap<43.9||min.art<32)issues.push(['minimum',min]);
 return {active,min,count:buttons.length,issues};
}
async function run(){
 const browser=await require('playwright')[browserName].launch(browserName==='chromium'?{channel:'msedge'}:{});
 results.version=browser.version();
 try{
  const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,deviceScaleFactor:2});
  page.setDefaultTimeout(4500);
  page.on('pageerror',e=>{results.errors.push(e.message);console.error(e.stack)});
  await page.route('**/*',route=>route.request().url()==='http://sprout.test/'?
   route.fulfill({body:html,contentType:'text/html; charset=utf-8'}):route.abort());
  await page.goto('http://sprout.test/');
  await page.waitForFunction(()=>window.picker?.state().panel==='home');
  const tap=selector=>page.locator(selector).tap();
  const state=()=>page.evaluate(()=>picker.state());
  const touchGarden=async target=>page.touchscreen.tap(...await page.evaluate(t=>picker.point(t),target));
  async function plant(index){
   const before=await state(),id=before.slots[index];
   await touchGarden(index);assert.equal((await state()).pick,id);
   await touchGarden('cell');
   const after=await state();
   assert.deepEqual(after.plants,[...before.plants,id]);
   assert.equal(after.gold,before.gold-seeds[id].cost);
   assert.ok(after.cd[id]>0&&after.cd[id]<=seeds[id].cd);
   await touchGarden(index);assert.equal((await state()).pick,null);
   await touchGarden('go');assert.equal((await state()).phase,'play');
   assert.equal((await state()).checkpoint,before.checkpoint);
   return {id,cost:before.gold-after.gold,cooldown:after.cd[id]};
  }
  const open=options=>page.evaluate(options=>picker.open(options),options);
  const card=id=>'[data-seed="'+id+'"]';
  const deck=()=>page.locator('.pp-slot').evaluateAll(nodes=>nodes.map(n=>JSON.parse(n.dataset.value)));
  const start='[data-pp-start]',clear='[data-pp-clear]',fill='[data-pp-fill]',info='[data-pp-info]';
  const snapshot=name=>page.screenshot({path:path.join(out,name+'.png')});
  const waitFrames=()=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
  const reload=async progress=>{
   await page.evaluate(progress=>{localStorage.clear();localStorage.setItem('sprout.garden.v2',JSON.stringify(progress))},progress);
   await page.reload();
   await page.waitForFunction(()=>window.picker?.state().panel==='home');
  };
  const initial=await state();
  await open();await waitFrames();
  assert.equal(await page.locator('#sheet h1').textContent(),'双人擂台战选卡');
  assert.equal((await deck()).length,5);
  assert.ok(await page.locator(start).isDisabled());
  assert.ok(await page.locator(card(5)).isDisabled());
  assert.match(await page.locator(card(5)).textContent(),/通过第 1 关/);
  await page.locator(card(5)).evaluate(b=>b.click());
  assert.ok((await deck()).every(id=>id===null));
  await tap(card(2));await tap(card(2));
  await tap(card(1));await tap(card(4));
  assert.deepEqual(await deck(),[1,4,null,null,null]);
  await tap(fill);assert.deepEqual(await deck(),[0,1,2,3,4]);
  await tap(clear);
  await snapshot('locked');
  await page.keyboard.press('Escape');
  assert.deepEqual(await state(),initial);
  assert.equal(await page.evaluate(()=>localStorage.length),0);
  results.passed.push('fresh-locked-cancel');
  const save={edition:4,open:50,best:Array(50).fill(3),deck:[1,0],slot:{id:1,time:17,phase:'play'},arenaBoss:7};
  await reload(save);await open();
  await tap(fill);await tap('[data-slot="1"]');
  assert.ok(await page.locator(start).isDisabled());
  await tap(card(6));
  const chosen=[0,6,2,3,4,10,5];
  assert.deepEqual(await deck(),chosen);
  await tap(info);
  assert.ok((await page.locator('.pp-profile').textContent()).includes(seeds[6].signature.text));
  await page.keyboard.press('Escape');
  assert.deepEqual(await deck(),chosen);
  await tap(start);
  const launched=await state();
  assert.equal(launched.launches,1);
  assert.deepEqual(launched.slots,chosen);
  assert.ok(launched.plants.every(id=>chosen.includes(id)));
  assert.equal(launched.checkpoint,JSON.stringify(save));
  results.portrait=await plant(1);
  await snapshot('planted-portrait');
  await page.reload();await page.waitForFunction(()=>window.picker?.state().panel==='home');await open();
  assert.deepEqual(await deck(),chosen);
  results.passed.push('swap-start-slots-reload');
  const pref=await page.evaluate(()=>Object.keys(localStorage).find(k=>k.startsWith('sprout.plant-pick.v1.')));
  assert.ok(pref);
  await tap(clear);await tap('header .close');
  await page.evaluate(k=>localStorage.setItem(k,'{'),pref);
  await open();assert.ok(await page.locator(start).isDisabled());
  await tap(fill);
  results.passed.push('corrupt-pref');
  for(const size of sizes){
   const [width,height,x=0,top=0,bottom=0,right=x]=size;
   await page.setViewportSize({width,height});
   await page.evaluate(([left,top,bottom,right])=>{
    for(const [key,n] of Object.entries({left,top,right,bottom}))
     document.documentElement.style.setProperty('--safe-'+key,n+'px');
   },[x,top,bottom,right]);
   await waitFrames();
   const normal=await page.evaluate(checkLayout);
   const record={size,normal};
   results.layouts.push(record);
   if(normal.issues.length||[320,390,480,844,1024].includes(width))await snapshot(size.join('-'));
   await page.locator(info).evaluate(b=>b.click());await waitFrames();
   record.detail=await page.evaluate(checkLayout);
   if(record.detail.issues.length||width===390)await snapshot(size.join('-')+'-info');
   if([320,480,390,844].includes(width)){
    const samples=await page.evaluate(()=>{
     const seen=[],errors=[],next=document.querySelector('[aria-label="下一株植物"]');
     const profile=document.querySelector('.pp-profile'),detail=profile.parentElement;
     const action=detail.querySelector('button');
     for(let i=0;i<58;i++){
      const id=Number(profile.querySelector('canvas').dataset.preview);
      seen.push(id);
      const box=profile.getBoundingClientRect(),bounds=detail.getBoundingClientRect();
      const text=profile.lastElementChild.getBoundingClientRect();
      if(text.top<bounds.top-1||text.bottom>action.getBoundingClientRect().top+1||
       box.top<bounds.top-1||profile.scrollHeight>profile.clientHeight+1||profile.scrollWidth>profile.clientWidth+1)
       errors.push([id,'profile',text.top,text.bottom,action.getBoundingClientRect().top]);
      next.click();
     }
     return {count:new Set(seen).size,errors};
    });
    assert.equal(samples.count,58);
    record.profiles=samples.count;
    record.detail.issues.push(...samples.errors);
   }
   await page.locator('[data-pp-return]').evaluate(b=>b.click());
   assert.deepEqual(await deck(),[0,1,2,3,4,10,5]);
  }
  const bad=results.layouts.filter(r=>r.normal.issues.length||r.detail.issues.length);
  if(bad.length)console.error(JSON.stringify(bad.map(r=>[r.size,r.normal.issues.slice(0,3),r.detail.issues.slice(0,3)])));
  assert.equal(bad.length,0);
  await page.setViewportSize({width:390,height:844});
  await page.evaluate(()=>document.documentElement.removeAttribute('style'));
  await waitFrames();
  await tap(clear);
  const prev='[aria-label="上一页植物"]',next='[aria-label="下一页植物"]';
  const seen=await page.evaluate(()=>{
   if(document.querySelector('.pp-card').dataset.seed!=='0')throw Error('首株页错误');
   const cards=[];
   do{
    for(const b of document.querySelectorAll('.pp-card')){
     cards.push([Number(b.dataset.seed),b.disabled,b.getAttribute('aria-label')]);
    }
    document.querySelector('[aria-label="下一页植物"]').click();
   }while(document.querySelector('.pp-card').dataset.seed!=='0'&&cards.length<60);
   return cards;
  });
  assert.equal(seen.length,58);
  for(const [i,s] of seeds.entries()){
   const [id,disabled,label]=seen[i];
   assert.equal(id,i);assert.equal(disabled,false);
   for(const token of [s.name,s.role,s.cost+' 阳光',s.cd+' 秒',s.signature.name,s.signature.text])
    assert.ok(label.includes(token),label);
  }
  await tap(prev);await tap(card(57));await tap(info);
  assert.ok((await page.locator('.pp-profile').textContent()).includes(seeds[57].skill));
  await tap('[data-pp-return]');await tap(next);
  assert.deepEqual(await deck(),[57,null,null,null,null,null,null]);
  await tap(next);
  await page.setViewportSize({width:844,height:390});
  await waitFrames();
  await tap(fill);
  await tap('[data-slot="0"]');
  await page.evaluate(()=>{
   for(let i=0;i<58&&!document.querySelector('[data-seed="57"]');i++)
    document.querySelector('[aria-label="下一页植物"]').click();
  });
  await tap(card(57));await tap(start);
  results.landscape=await plant(0);
  assert.equal(results.landscape.id,57);
  await snapshot('planted-landscape');
  results.passed.push('touch-plant-sun-cooldown-start-both-orientations');
  await page.setViewportSize({width:390,height:844});
  results.passed.push('all-58-pages-stats');
  await reload(save);
  const both={localPlayers:2};
  await open(both);
  assert.equal(await page.locator('#sheet h1').textContent(),'P1 选植物');
  const pick=async ids=>{for(const id of ids)await tap(card(id))};
  const left=[6,3,1,4,2,0,5],right=[5,4,3,2,1,6,0];
  await pick(left);await tap(start);
  assert.equal(await page.locator('h1').textContent(),'P2 选植物');
  assert.equal((await state()).launches,0);
  await pick([2,0]);await tap('header .close');
  assert.deepEqual(await deck(),left);
  await page.keyboard.press('Escape');
  assert.equal((await state()).launches,0);
  assert.equal(await page.evaluate(()=>localStorage.length),1);
  await open(both);await pick(left);await tap(start);
  assert.ok((await deck()).every(id=>id===null));
  await pick(right);
  const pixels=()=>page.evaluate(()=>[...document.querySelectorAll('.pp-grid canvas,.pp-slot canvas')].map(c=>c.toDataURL()));
  const original=await pixels();
  await page.waitForFunction(base=>[...document.querySelectorAll('.pp-grid canvas,.pp-slot canvas')]
   .every((c,i)=>c.toDataURL()!==base[i]),original);
  await snapshot('player-two');
  await tap(start);
  const duel=await state();
  assert.equal(duel.launches,1);assert.deepEqual(duel.slots,left);assert.deepEqual(duel.other,right);
  assert.equal(duel.checkpoint,JSON.stringify(save));
  await page.evaluate(()=>picker.home());
  await open(both);assert.deepEqual(await deck(),left);
  await tap(start);assert.deepEqual(await deck(),right);
  await tap('[data-slot="0"]');await tap(card(7));await tap(start);
  const replay=await state();
  assert.equal(replay.launches,2);assert.deepEqual(replay.slots,left);
  assert.deepEqual(replay.other,[7,...right.slice(1)]);
  assert.equal(replay.checkpoint,JSON.stringify(save));
  results.duel={left:duel.slots,right:duel.other,replay:replay.other,animated:original.length};
  results.passed.push('two-local-cancel-memory-replay-motion');
  await reload({});
  await open({slots:4});
  const locked=await page.evaluate(()=>{
   const all=[];
   do{
    for(const b of document.querySelectorAll('.pp-card')){
     const id=Number(b.dataset.seed);
     if(b.disabled)b.click();
     all.push([id,b.disabled,b.textContent.includes('通过第 '+picker.stage(id)+' 关')]);
    }
    document.querySelector('[aria-label="下一页植物"]').click();
   }while(document.querySelector('.pp-card').dataset.seed!=='0'&&all.length<60);
   return all;
  });
  assert.equal(new Set(locked.map(r=>r[0])).size,58);
  for(const [id,disabled,condition] of locked){
   assert.equal(disabled,id>=5);
   if(disabled)assert.ok(condition,'unlock '+id);
  }
  assert.deepEqual(await deck(),[null,null,null,null]);
  await tap(fill);await tap(start);
  assert.deepEqual((await state()).slots,[0,1,2,3,undefined,undefined,undefined]);
  results.passed.push('all-53-locked-four-slots');
  assert.deepEqual(results.errors,[]);
  console.log(browserName,results.passed,results.layouts.length,'views');
 }finally{
  await browser.close();
  fs.writeFileSync(path.join(out,'report.json'),JSON.stringify(results,null,2));
 }
}
module.exports={browserName,html,meta,out,checkLayout,sizes};
if(require.main===module)run().catch(error=>{console.error(error);process.exitCode=1});
