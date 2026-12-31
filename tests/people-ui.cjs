// Usage: node tests/people-ui.cjs [webkit|chromium]. No access to the user's saved game.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const engine=process.argv[2]||'webkit',root=path.resolve(__dirname,'..');
const base=path.resolve(process.env.ARENA_TEST_DIR||path.join(root,'.build/arena')),dir=path.join(base,'screens',engine);
fs.mkdirSync(dir,{recursive:true});
const original=process.argv[3]||path.join(root,'萌芽保卫战.html'),entry=path.join(base,engine+'-play.html');
const html=fs.readFileSync(original,'utf8');
const sizes=[[480,280],[480,300],[568,320],[640,320],[667,375],[740,360],[812,375,44,0,21],
 [844,390,47,0,21],[915,412,32,0,24],[1024,600],[1024,768],[1280,720],
 [320,480],[320,568],[360,640,0,24,24],[390,844,0,47,34],[430,932,0,59,34],[768,1024],
 [320,640,0,32,24],[360,568],[592,336],[480,320,34,0,18],[480,480],[540,428],[640,360,44,0,21],
 [320,480,0,24,16],[568,320,44,0,21],[480,400],[680,521],[690,555],[720,540],[750,605],
 [640,530,47,0,21],[810,618,44,0,21],[830,600,59,0,21],
 [390,551,0,47,34],[320,601,0,59,52],[320,610,0,47,52],[320,611,0,47,52],[441,441,0,24,24],[720,720,0,47,34]];
// Step the actual animation callback deterministically, keeping pointer input and DOM updates intact.
const injected=html
 .replaceAll("frameId=engine.next('arena',animate);",'pending=animate;')
 .replace('const initial=battle.start();',`
 window.testBattle=battle;window.fitText=fitPeopleText;
 window.testPool=questions;
 let gameClock=1000,pending;
 window.advance=ms=>{
  for(let t=0;t<ms&&pending;t+=100){
   const frame=pending;pending=null;
   frame(gameClock+=Math.min(ms-t,100));
  }
 };
 const initial=battle.start();`)
 .replace('return battle;\n}', 'animate(gameClock);return battle;\n}');
assert.ok(injected.includes('animate(gameClock);'));
fs.writeFileSync(entry,injected);

function check(){
 const root=document.querySelector('.people-defense-screen');
 const all=s=>[...root.querySelectorAll(s)].filter(el=>el.getClientRects().length&&getComputedStyle(el).visibility!=='hidden');
 const box=e=>e.getBoundingClientRect(),issues=[];
 const err=(...a)=>issues.push(a.join(' '));
 const inside=(a,b)=>a.top>=b.top-1&&a.left>=b.left-1&&a.bottom<=b.bottom+1&&a.right<=b.right+1;
 const overlap=(a,b)=>Math.min(a.right,b.right)-Math.max(a.left,b.left)>1&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>1;
 const inset=k=>parseFloat(root.style.getPropertyValue('--safe-'+k))||0;
 const safe={top:inset('top'),bottom:innerHeight-inset('bottom'),left:inset('x'),right:innerWidth-inset('x')};
 if(document.querySelector('dialog').open||root.clientWidth!==innerWidth||root.clientHeight!==innerHeight||root.scrollHeight>innerHeight+1||root.scrollWidth>innerWidth+1)
  err('viewport',innerWidth,innerHeight,'client',root.clientWidth,root.clientHeight,'scroll',root.scrollWidth,root.scrollHeight);
 const sections=all('.people-player-zone');
 if(document.elementFromPoint(innerWidth/2,innerHeight-1)?.closest('main')!==root)err('arena bottom');
 const rects=sections.map(box);
 const warning=root.querySelector('.pd-warning');
 if(warning?.textContent){
  const r=box(warning);
  if(!inside(r,safe)||overlap(r,box(root.querySelector('.pd-hud'))))err('warning');
  if(!inside(r,box(root.querySelector('.people-boss-zone')))||document.elementFromPoint(r.x+r.width/2,r.bottom-2)!==warning)
   err('warning clipped by answer or pause panel');
 }
 if(sections.length){
  const stacked=sections.length===3&&matchMedia('(orientation:portrait) and (min-height:480px)').matches;
  if(stacked){
   if(rects.slice(1).some((r,i)=>r.top<rects[i].bottom||r.left!==rects[i].left))err('three stacked seats');
  }else if(rects[0].right>rects[1].left)err('side-by-side');
  for(const z of sections){
   if(!z.classList.contains('pd-down')&&[...z.querySelectorAll('.people-choice b')].map(e=>e.textContent).join('')!=='ABC')err('ABC missing');
  }
 }
 if(sections.length){
  const b=box(root.querySelector('.people-boss-stage')),hp=box(root.querySelector('.pd-vitals'));
  if(Math.abs(b.left+b.width/2-innerWidth/2)>1||b.bottom>rects[0].top||overlap(b,hp))err('boss',b.top,hp.bottom);
  const avatar=box(root.querySelector('.pa-avatar')),crystal=box(root.querySelector('.pa-pulse'));
  if(avatar.width<=0||avatar.height<=0||avatar.left< -1||avatar.right>innerWidth+1||overlap(avatar,hp)||avatar.bottom>rects[0].top+1)
   err('avatar',avatar.left,avatar.right,avatar.top,hp.bottom);
  if(!inside(crystal,avatar))err('crystal outside avatar');
 }
 for(const node of all('.pd-hud button,.pd-vitals,.pd-title,.pd-title strong,.pd-title b,.people-player-zone,.pd-info,.pd-info>*,.pd-health span,.pd-health b,h2,.people-choices,.people-choice,.people-choice span,.people-choice b,.pd-actions button,.pd-pause-title button,.pd-combos,.pd-combos span,.people-rank-row,.people-rank-row>*')){
  const r=box(node),n=String(node.className||node.tagName);
  if(!inside(r,safe))err(n,'unsafe');
  if(!inside(r,box(node.parentElement)))err(n,'outside',node.parentElement.className);
  if(node.clientWidth&&(node.scrollWidth>node.clientWidth+1||node.scrollHeight>node.clientHeight+1))err(n,'overflow',node.scrollWidth-node.clientWidth,node.scrollHeight-node.clientHeight);
  if(node.matches('button')&&(!node.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))||r.height<21.99))err('button',n,r.height);
  if(node.matches('h2,.people-choice span,.pd-title b,.pd-info span b')){
   const range=document.createRange();range.selectNodeContents(node);
   for(const t of range.getClientRects())if(!inside(t,r))err(n,'text outside',Math.round(t.width),Math.round(t.height));
  }
 }
 for(const el of all('.pd-hud,.pd-title,.pd-vitals,.people-answer-zones,.people-player-zone,.pd-info,.people-choices,.people-choice,.pd-board,.people-rank-row,.pd-actions,.pd-summary,.pd-intermission,.pd-pause-title')){
  const list=[...el.children];
  for(let i=0;i<list.length;i++)for(let j=0;j<i;j++)if(overlap(box(list[i]),box(list[j])))err('overlap',el.className,i,j);
 }
 return issues;
}
async function keyboardPlay(page,count){
 const choice='[data-player="'+(count-1)+'"][data-choice="2"]';
 const focused=()=>page.evaluate(selector=>document.activeElement.matches(selector),choice);
 const totals=()=>page.evaluate(()=>testBattle.getState().players.map(p=>p.answered));
 await page.locator(choice).focus();
 await page.keyboard.press('Escape');
 assert.ok(await page.locator('[data-action=resume]').evaluate(el=>el===document.activeElement));
 await viewport(page,[390,844,0,47,34]);
 await page.keyboard.press('Escape');
 assert.ok(await focused(),'Resume should restore the selected answer');
 await page.locator('[data-action=mode]').click();
 await page.locator('[data-action=resume]').click();
 assert.ok(await focused(),'The pause button should preserve a keyboard selection too');
 await page.keyboard.down('Enter');
 try{
  await page.evaluate(()=>advance(1000));
  const expected=Array.from({length:count},(_,i)=>Number(i===count-1));
  assert.deepEqual(await totals(),expected);
  assert.ok(await focused(),'Next question should retain the focused option');
  await page.keyboard.down('Enter');
  assert.deepEqual(await totals(),expected,'Holding Enter must not answer twice');
 }finally{await page.keyboard.up('Enter')}
 await page.keyboard.press('Enter');
 assert.equal((await totals()).at(-1),2);
 await page.locator('[data-action=home]').click();
 assert.equal(await page.locator('#game').getAttribute('aria-hidden'),null);
 assert.equal(await page.locator('main').count(),0);
 console.log('PASS '+count+'p keyboard focus, rotation, pause, hold and release');
}
async function overlappingFeedback(page,count){
 // With the first free card always drawn, P2 would get P1's highlighted question.
 const players=await page.evaluate(()=>testBattle.getState().players);
 const tap=(i,n)=>page.locator('[data-player="'+i+'"][data-choice="'+n+'"]').tap();
 await tap(0,(players[0].question.answer+1)%3);
 await tap(1,players[1].question.answer);
 await page.evaluate(()=>advance(500));
 const prompts=()=>page.locator('.people-player-zone h2').allTextContents();
 const shown=await prompts();
 assert.equal(shown[0],players[0].question.prompt);
 assert.equal(await page.locator('[data-player="0"].pd-right').count(),1);
 assert.notEqual(shown[1],players[1].question.prompt);
 assert.equal(new Set(shown).size,count,'A teammate can still see the correct answer');
 await viewport(page,[390,844,0,47,34]);
 assert.deepEqual(await prompts(),shown);
 await page.evaluate(()=>advance(250));
 assert.notEqual((await prompts())[0],shown[0]);
 assert.equal(new Set(await prompts()).size,count);
 console.log('PASS '+count+'p different feedback durations, no answer revealed across panels or rotation');
}
async function statsUpdates(page,count){
 const writes=await page.evaluate(()=>{
  const counters=[...document.querySelectorAll('.pd-vitals b,.pd-info b')];
  const observer=new MutationObserver(()=>{});
  for(const counter of counters)observer.observe(counter,{childList:true});
  const p=testBattle.getState().players[0];
  document.querySelector('[data-player="0"][data-choice="'+p.question.answer+'"]').click();
  advance(500);
  const mutations=observer.takeRecords();
  observer.disconnect();
  return counters.map(el=>[el.textContent,mutations.filter(m=>m.target===el).length]);
 });
 // One heal, one streak increment, score at answer and hit, one boss hit.
 assert.deepEqual(writes,[[count*900-92+' / '+count*900,1],['201 / 201',1],['1',1],['602',2],
  ...Array.from({length:count-1},()=>[['180 / 180',0],['0',0],['0',0]]).flat()]);
 console.log('PASS '+count+'p own counters and boss updated, untouched players unchanged');
}
async function pauseFlash(page,count,session){
 await viewport(page,[844,390,47,0,21]);
 const answers=await page.evaluate(()=>{
  advance(3400);
  return testBattle.getState().players.map(p=>p.question.answer);
 });
 await teamTouch(page,session,answers);
 // Hits resolve at 3780 ms during the first charge, 20 ms before the next paint.
 const sample=async(dt,age)=>{
  const frame=await page.evaluate(ms=>{
   advance(ms);
   const boss=document.querySelector('.pa-body');
   const crystal=boss.querySelector('.pa-pulse').getBoundingClientRect();
   const x=crystal.left+crystal.width/2,y=crystal.top+crystal.height/2;
   const c=document.querySelector('.pd-effects');
   const alpha=c.getContext('2d').getImageData(x*c.width/c.clientWidth,y*c.height/c.clientHeight,1,1).data[3];
   const transform=getComputedStyle(boss).transform;
   return {x,y,alpha,time:Math.round(testBattle.getState().time*1000),
    effects:boss.getAnimations().map(a=>[a.playState,Math.round(a.currentTime)]),
    shift:transform==='none'?0:new DOMMatrix(transform).m41};
  },dt);
  assert.equal(frame.time,3780+age);
  assert.deepEqual(frame.effects,age<300?[['paused',age]]:[]);
  assert.ok(frame.alpha,'missing hit glow at the crystal '+JSON.stringify(frame));
  return frame;
 };
 const hit=await sample(400,20);
 assert.ok(hit.shift<0,'the boss should recoil on impact');
 await page.waitForTimeout(330);
 const still=await sample(0,20);
 assert.ok(Math.hypot(still.x-hit.x,still.y-hit.y)<.2,'recoil drift on a stalled frame');
 await viewport(page,[390,844,0,47,34]);
 await sample(0,20);
 await page.locator('[data-action=mode]').click();
 await viewport(page,[844,390,47,0,21]);
 await page.evaluate(()=>advance(500));
 await page.locator('[data-action=resume]').click();
 const resumed=await sample(100,20); // Resume establishes a fresh clock.
 assert.ok(Math.hypot(resumed.x-hit.x,resumed.y-hit.y)<.2,'resume should restore the same crystal pose');
 assert.ok((await sample(80,100)).shift>0,'the recoil should swing back as time advances');
 await sample(199,299);
 await sample(1,300);
 console.log('PASS '+count+'p simultaneous hit feedback freezes and resumes with battle during charge and rotation');
}
async function teamTouch(page,session,answers){
 if(session){
  const points=await page.evaluate(indices=>indices.map((answer,i)=>{
   const b=document.querySelector('[data-player="'+i+'"][data-choice="'+answer+'"]').getBoundingClientRect();
   return {x:b.x+b.width/2,y:b.y+b.height/2,id:i+1,radiusX:4,radiusY:4,force:1};
  }),answers);
  await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:points});
  await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 }else{
  for(const [i,answer] of answers.entries())await page.locator('[data-player="'+i+'"][data-choice="'+answer+'"]').tap();
 }
}
async function clayArena(page,count){
 await page.waitForFunction(()=>[...document.querySelectorAll('.pa-live')].every(c=>c.width===c.height&&c.width>1));
 const art=await page.evaluate(async()=>{
  const bg=document.querySelector('.people-landscape img');
  const avatar=document.querySelector('.pa-avatar');
  const icons=[...document.querySelectorAll('.pd-info img')];
  const plants=[...document.querySelectorAll('.pa-plant .pa-live')];
  const decks=[...document.querySelectorAll('.pdr-deck canvas')];
  const meadow=document.querySelector('.pa-meadow');
  const images=[bg,...icons];
  await Promise.all(images.map(i=>i.decode()));
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=64;
  const ctx=canvas.getContext('2d');
  ctx.drawImage(avatar,0,0,64,64);
  const rgba=ctx.getImageData(0,0,64,64).data;
  return {
   embedded:images.every(i=>i.src.startsWith('data:image/')&&i.naturalWidth>0),
   garden:bg.naturalWidth>bg.naturalHeight&&bg.offsetWidth===innerWidth,
   boss:avatar.width===(avatar.clientHeight*devicePixelRatio>392?784:392)&&avatar.width===avatar.height&&rgba[3]===0&&rgba[(32*64+32)*4+3]===255,
   visible:getComputedStyle(avatar).visibility==='visible'&&avatar.getBoundingClientRect().height>0,
   painted:meadow.width>0&&meadow.height>0&&meadow.getContext('2d').getImageData(0,0,meadow.width,meadow.height).data.some((value,i)=>i%4===3&&value>0),
   plants:plants.length,icons:icons.length,deck:decks.length,
   drawn:[...plants,...decks].every(c=>c.getContext('2d').getImageData(0,0,c.width,c.height).data.some((v,i)=>i%4===3&&v)),
   current:plants.every((p,i)=>p.dataset.seed===decks[i*3].dataset.seed&&decks[i*3].getAttribute('aria-current')==='true')
  };
 });
 assert.deepEqual(art,{embedded:true,garden:true,boss:true,visible:true,painted:true,plants:count,icons:count*2,deck:count*3,drawn:true,current:true});
 assert.equal(await page.locator('.pd-title strong span').textContent(),'岩盔队长');
 console.log('PASS '+count+'p clay arena',art);
}
async function victoryMotion(page,count,shot){
 // The last volley ended at impact + 130 ms. Real time and rotation must not
 // advance the fade while the injected battle clock is still.
 const sample=async(ms,age)=>{
  const f=await page.evaluate(dt=>{
   advance(dt);
   const actor=document.querySelector('.people-boss-monster');
   const patrol=actor.parentElement.getAnimations().find(a=>a.animationName==='pd-patrol');
   const fade=actor.getAnimations().find(a=>a.animationName==='pd-vanish');
   const r=actor.querySelector('.pa-pulse').getBoundingClientRect();
   const x=r.left+r.width/2,y=r.top+r.height/2,c=document.querySelector('.pd-effects');
   const alpha=c.getContext('2d').getImageData(x*c.width/c.clientWidth,y*c.height/c.clientHeight,1,1).data[3];
   return {x,y,alpha,opacity:Number(getComputedStyle(actor).opacity),
    impact:Math.round(testBattle.getState().time*1000),
    clocks:[patrol,fade].map(a=>[a.playState,Math.round(a.currentTime)])};
  },ms);
  assert.deepEqual(f.clocks,[['paused',f.impact],['paused',age]]);
  assert.ok(f.alpha,'victory burst missing at the crystal '+JSON.stringify(f));
  return f;
 };
 const first=await sample(0,130);
 await shot('victory-thunder-'+count+'p-390x844');
 await page.waitForTimeout(420);
 const still=await sample(0,130);
 assert.ok(Math.hypot(first.x-still.x,first.y-still.y)<.2,'victory crystal drift');
 await viewport(page,[844,390,47,0,21]);
 const rotated=await sample(0,130);
 assert.ok(Math.abs(rotated.opacity-first.opacity)<.001);
 await shot('victory-thunder-'+count+'p-844x390');
 const later=await sample(270,400);
 assert.ok(later.opacity<rotated.opacity,'victory animation must resume with the effects');
 await page.evaluate(()=>advance(519)); // 919 ms after impact, just before rankings.
 assert.equal(await page.locator('.pd-summary').count(),0);
 await page.evaluate(()=>advance(1));
 assert.deepEqual(await page.locator('.pd-summary h2').allTextContents(),['防御成功'],'ranking exactly 920 ms after impact');
 assert.equal(await page.locator('.pd-effects,.people-boss-stage').count(),0);
 console.log('PASS '+count+'p victory crystal, frozen clock, rotation, fade and rankings');
}
// The plants are always above the cards, even when the cards wrap into two rows.
// Match each bolt's trajectory to its plant and the moving crystal after rotation.
async function flight(page,down,split,spell){
 const frames=await page.evaluate(([down,split,spell])=>{
  const c=document.querySelector('.pd-effects'),ctx=c.getContext('2d');
  const unit=Math.min(2,Math.max(.73,Math.min(c.clientWidth,c.clientHeight)/415));
  const glow=ctx.createRadialGradient.bind(ctx);
  const boxes=[...document.querySelectorAll('.people-player-zone')].map(z=>z.getBoundingClientRect());
  if((boxes[2].top>boxes[0].bottom)!==split)throw Error('Unexpected seat layout');
  const points=[],samples=[];
  const ports=[...document.querySelectorAll('.pa-plant')].map(p=>p.getBoundingClientRect());
  if(ports.length!==4)throw Error('Expected four plants');
  ctx.createRadialGradient=(x,y,r,x2,y2,r2)=>{
   if(Math.abs(r2-(down?12:8)*unit*2.6)<.01)points.push([x,y]);
   return glow(x,y,r,x2,y2,r2);
  };
  try{
   const duration=down?(split?240:250):190;
   const step=down?10:2;
   for(let ms=0;ms<duration;ms+=step){
    points.length=0;advance(step);
    const age=ms+step;
    if(!down&&age<110){
     if(points.length)throw Error('Bolt visible during windup at '+age);
     continue;
    }
    if(points.length!==4)throw Error('Expected four bolts, got '+points.length);
    const heart=document.querySelector('.pa-pulse').getBoundingClientRect();
    const u=down?1-(age+(split?250:0))/550:(age-110)/270;
    samples.push(points.map(([x,y],i)=>{
     const p=ports[i];
     if(i&&points[i-1][0]>=x)throw Error('Crossed seats at '+[age,i,...points]);
     if(y>=boxes[0].top)throw Error('Bolt crossed answer area at '+[x,y]);
     // Meteor descends on a quadratic arc, unlike frost and shadow.
     const v=spell==='meteor'?u+.48*u*(1-u):u;
     const dy=y-((p.top+p.height/2)*(1-v)+(heart.top+heart.height/2)*v);
     if(Math.abs(dy)>1)throw Error('Bolt detached from plant or crystal '+[age,i,dy]);
     return [x,y];
    }));
   }
  }finally{delete ctx.createRadialGradient}
  return samples;
 },[down,split,spell]);
 assert.ok(frames.length>=19);
 console.log('PASS 4p '+(split?'split cards ':'')+(down?'incoming':'outgoing')+' bolts track plants, preserve seat order and clear all cards');
}
async function movingBoss(page,count,session,shot){
 await viewport(page,[1280,720]);
 const result=await page.evaluate(async()=>{
  const canvas=document.querySelector('.pd-effects'),ctx=canvas.getContext('2d');
  const monster=document.querySelector('.people-boss-monster');
  const patrol=monster.parentElement.getAnimations().find(a=>a.animationName==='pd-patrol');
  const heart=monster.querySelector('.pa-pulse');
  const gradient=ctx.createRadialGradient.bind(ctx),lights=[];
  ctx.createRadialGradient=(x,y,...rest)=>{lights.push([x,y]);return gradient(x,y,...rest)};
  const sample=ms=>{lights.length=0;advance(ms);return lights.slice()};
  try{
   advance(3200);
   const start=heart.getBoundingClientRect(),midpoint=start.left+start.width/2;
   advance(400);
   const charge=monster.getAnimations().find(a=>a.animationName==='pd-charge');
   await Promise.all([patrol.ready,charge.ready]);
   const offset=[],hits=[],clocks=[];
   // Compare the glow and DOM anchor from the same rendered frame.
   for(let t=3700;t<=4400;t+=100){
    const frame=sample(100);
    if(frame.length!==1)throw new Error('Expected one charge glow at '+t+' ms, got '+frame.length);
    const [[x,y]]=frame;
    const r=heart.getBoundingClientRect();
    if(t===3700||t===4400){
     offset.push(r.left+r.width/2);
     clocks.push([patrol,charge,monster.querySelector('.pa-rune').getAnimations()[0]].map(a=>Math.round(a.currentTime)));
    }
    hits.push(Math.hypot(x-r.left-r.width/2,y-r.top-r.height/2));
   }
   advance(500); // t = 4.9 s. A 100 ms frame crossed the 4.45 s launch.
   const impact=sample(100);
   return {midpoint,offset,hits,clocks,impact,damage:testBattle.getState().lastAttack.damage};
  }finally{delete ctx.createRadialGradient}
 });
 assert.deepEqual(result.clocks,[[3700,100,100],[4400,800,800]]);
 // The rear platform constrains the stride. Measure the patrol from the
 // centre crossing through the charge, including both charge samples.
 assert.ok(result.midpoint>result.offset[0]&&result.offset[0]>result.offset[1]&&result.midpoint-result.offset[1]>40,
  'the boss should move continuously across its platform '+JSON.stringify(result));
 assert.equal(result.hits.length,8);
 assert.ok(result.hits.every(d=>d<1),JSON.stringify(result));
 assert.equal(result.damage,18);
 assert.equal(result.impact.length,1,'only the impact glow should remain');
 assert.deepEqual(await page.evaluate(check),[]);
 console.log('PASS '+count+'p moving crystal, charge and impact timing',result);
 // Same simulation instant for all seats, including the sequential WebKit taps.
 // Rotate a half-finished volley, then check the last millisecond and actual hit.
 for(const [i,damage] of [92,104,244,128,332].entries()){
  // Win during the area skill's windup (two seats) or its descent (four).
  if(i===4)await page.evaluate(n=>advance(n===2?1600:2200),count);
  // Change between two rows and one on a short screen before a combo.
  // All four controls must accept the volley immediately at their new positions.
  if(count===4&&i===2){
   for(const size of [[320,601,0,59,52],[319,498,0,24,21],[420,320,32,0,21]]){
    await viewport(page,size);
    assert.deepEqual(await page.evaluate(check),[],'combo after rotation '+size);
    const tops=await page.locator('.people-player-zone').evaluateAll(zones=>zones.map(z=>z.getBoundingClientRect().top));
    assert.equal(new Set(tops).size,size[1]>size[0]?2:1);
   }
   await shot('short-4p-420x320');
  }
  const before=await page.evaluate(()=>testBattle.getState());
  if(i===4)assert.equal(before.casting.targets.length,count);
  await teamTouch(page,session,before.players.map(p=>p.question.answer));
  assert.equal(await page.locator('.pd-right').count(),count);
  if(count===4&&i<=1)await flight(page,false,i===1);
  else await page.evaluate(()=>advance(190));
  await viewport(page,i%2?[844,390,47,0,21]:[390,844,0,47,34]);
  assert.deepEqual(await page.evaluate(check),[]);
  const [near,hit]=await page.evaluate(final=>{
   advance(189);
   const near=testBattle.getState().boss.hp;
   // Cross the final impact by 89 ms. The ranking delay and victory effects
   // must both start at impact even when no frame landed on that instant.
   advance(final?90:1);
   return [near,testBattle.getState()];
  },i===4);
  assert.equal(near,before.boss.hp);
  assert.equal(hit.boss.hp,near-count*damage);
  assert.ok(hit.players.every((p,j)=>p.streak===i+1&&p.damage===before.players[j].damage+damage));
  if(i===4){
   const lights=await page.evaluate(()=>{
    const ctx=document.querySelector('.pd-effects').getContext('2d');
    const gradient=ctx.createRadialGradient.bind(ctx);
    let n=0;
    ctx.createRadialGradient=(...args)=>{n++;return gradient(...args)};
    try{advance(10);return n}finally{delete ctx.createRadialGradient}
   });
   assert.equal(lights,count+1,'only the team bursts and thunder should remain after victory');
   assert.equal(hit.casting,null);
   assert.equal(await page.locator('.pd-target,.pd-windup').count(),0);
  }
  await page.evaluate(ms=>advance(ms),i===4?31:120);
 }
 assert.equal(await page.locator('main').getAttribute('data-phase'),'won');
 await victoryMotion(page,count,shot);
 console.log('PASS '+count+'p five team volleys through rotation, nova, thunder and final damage');
}
async function openArena(page){
 await page.locator('.menu-item.people').click();
 // WebKit can take several frames to stabilize the picker after a resize.
 await page.locator('[data-boss="7"]').click({timeout:15000});
 await page.locator('[data-start-boss]').click();
 await page.evaluate(require('./people-deploy.cjs'));
}
async function unlockStarter(page){
 await page.addInitScript(()=>{
  const key='sprout.garden.v2',save=JSON.parse(localStorage.getItem(key)||'{}');
  save.best=[3];localStorage.setItem(key,JSON.stringify(save));
 });
}
async function fullscreenPlay(browser){
 const page=await browser.newPage({viewport:{width:1024,height:768}});
 page.setDefaultTimeout(5000);
 const action=name=>page.locator('[data-action="'+name+'"]').click();
 await unlockStarter(page);
 const paused=async()=>{
  await openArena(page);
  await action('mode');
  assert.ok(await page.locator('#game').isHidden());
  assert.deepEqual(await page.evaluate(check),[]);
 };
 const fullscreen=on=>page.waitForFunction(on=>!!document.fullscreenElement===on,on);
 await page.goto(pathToFileURL(original).href);
 await paused();
 const button=page.locator('[data-action=fullscreen]');
 if(await page.evaluate(()=>document.fullscreenEnabled)){
  const prompts=()=>page.locator('.people-player-zone h2').allTextContents();
  const questions=await prompts();
  await action('fullscreen');await fullscreen(true);
  await page.getByRole('button',{name:'退出全屏'}).waitFor();
  await action('fullscreen');await fullscreen(false);
  assert.deepEqual(await prompts(),questions);
  await action('fullscreen');await fullscreen(true);
  await action('switch');
  await page.evaluate(require('./people-deploy.cjs'));
  assert.equal(await page.locator('.people-player-zone').count(),4);
  await fullscreen(true);
  await action('home');await fullscreen(false);
  assert.ok(await page.locator('#game').isVisible());
  await page.locator('.menu-item.people').click({trial:true});
  for(const count of [2,3,4]){
   await paused();
   if(count!==2){await page.locator('[data-restart="'+count+'"]').click();await page.evaluate(require('./people-deploy.cjs'));await action('mode')}
   // Exit the arena in the same turn as a real asynchronous fullscreen request.
   // Wait for entry first so an initially empty fullscreenElement can't pass the test.
   await page.evaluate(async()=>{
    const root=document.documentElement,request=root.requestFullscreen.bind(root);
    let entered;
    root.requestFullscreen=()=>entered=request();
    try{
     document.querySelector('[data-action=fullscreen]').click();
     document.querySelector('[data-action=home]').click();
     if(!entered)throw new Error('Fullscreen was not requested');
     await entered;
    }finally{delete root.requestFullscreen}
   });
   await fullscreen(false);
   await page.locator('.menu-item.people').click({trial:true});
  }
  console.log('PASS 2p, 3p and 4p return during fullscreen entry, menu remains tappable');
  // Simulate a host already in fullscreen before the menu opens. Entering
  // fullscreen on top of a modal hides that modal behind the page in WebKit.
  await page.evaluate(async()=>{
   const menu=document.querySelector('dialog');
   menu.close();
   await document.documentElement.requestFullscreen();
   menu.showModal();
  });
  await paused();await action('home');await fullscreen(true);
  await page.evaluate(()=>document.exitFullscreen());
  console.log('PASS browser fullscreen, switch, return, pre-existing fullscreen preserved');
 }else{
  assert.equal(await button.count(),0);
  await action('home');
  console.log('PASS viewport fallback without Fullscreen API');
 }
 await page.evaluate(()=>{
  Object.defineProperty(document,'fullscreenEnabled',{value:true});
  document.documentElement.requestFullscreen=()=>Promise.reject(new Error('denied'));
 });
 await paused();
 await action('fullscreen');
 await page.locator('[data-action=fullscreen]:disabled').waitFor();
 await action('resume');
 assert.deepEqual(await page.evaluate(check),[]);
 await action('home');
 assert.ok(await page.locator('#game').isVisible());
 await page.close();
 console.log('PASS fullscreen denial fallback');
}
async function viewport(page,[width,height,x=0,top=0,bottom=0]){
 await page.setViewportSize({width,height});
 await page.waitForFunction(([w,h])=>innerWidth===w&&innerHeight===h,[width,height]);
 await page.evaluate(([x,t,b])=>{
  document.querySelector('main').style.cssText='--safe-x:'+x+'px;--safe-top:'+t+'px;--safe-bottom:'+b+'px';
  // A safe-area update can occur without any change to the viewport.
  // Inspect the very first layout, before ResizeObserver or the next frame.
  const warning=document.querySelector('.pd-warning');
  if(warning?.textContent){
   const r=warning.getBoundingClientRect(),hud=document.querySelector('.pd-hud').getBoundingClientRect();
   if(r.top<hud.bottom||r.bottom>warning.parentElement.getBoundingClientRect().bottom+1)
    throw Error('warning outside boss area on inset change '+[innerWidth,innerHeight,t,b,hud.bottom,r.top,r.bottom]);
  }
 },[x,top,bottom]);
 await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
}
async function play(page,count,tap,shot,errors){
 const state=()=>page.evaluate(()=>testBattle.getState());
 const step=ms=>page.evaluate(ms=>advance(ms),ms);
 const action=name=>tap('[data-action="'+name+'"]');
 const zone=i=>'[data-player-zone="'+i+'"]';
 const effect=async(name,painted=true)=>{
  const pixels=await page.locator('.pd-effects').evaluate(c=>{
   const rgba=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
   let total=0;
   for(let i=3;i<rgba.length;i+=4)if(rgba[i])total++;
   return total;
  });
  assert.equal(pixels>0,painted,name+' effect layer');
  const issues=await page.evaluate(check);
  if(issues.length)errors.push([name,count,...issues.slice(0,5)]);
  if(painted)await shot('fx-'+count+'p-'+name);
 };
 async function checkCharge(label){
  // No clock tick between a layout change and the next paint. The current
  // windup must already be visible at the new boss position.
  const samples=await page.locator('.pd-effects').evaluate(async c=>{
   const read=()=>{
    const b=document.querySelector('.people-boss-monster .pa-pulse').getBoundingClientRect();
    const x=(b.left+b.width*.5)*c.width/c.clientWidth;
    const y=(b.top+b.height*.5)*c.height/c.clientHeight;
    return {x,y,alpha:c.getContext('2d').getImageData(x,y,1,1).data[3]};
   };
   const before=read();
   // Let the browser's animation timeline run without advancing the simulation.
   await new Promise(resolve=>setTimeout(resolve,320));
   return [before,read()];
  });
  const [a,b]=samples;
  assert.ok(a.alpha&&b.alpha&&Math.hypot(a.x-b.x,a.y-b.y)<.2,
   count+'p charge drift on '+label+' '+JSON.stringify(samples));
 }
 async function answer(i,right=true){
  const q=(await state()).players[i].question;
  const choice=(q.answer+Number(!right))%q.choices.length;
  const selector=zone(i)+' [data-choice="'+choice+'"]';
  await tap(selector);
  assert.equal(await page.locator(selector+(right?'.pd-right':'.pd-wrong')).count(),1);
  assert.equal(await page.locator(zone(i)+' [data-choice="'+q.answer+'"].pd-right').count(),1);
 }
 async function overlay(name){
  const overlays=sizes.filter(([w,h])=>(w===480&&h===280)||(w===320&&h===480)||w===390||w===844);
  for(const size of [...overlays,[480,280,0,24,24],[440,360,0,24,24],
                       [390,401,0,59,34],[455,459,0,59,34],[480,480,0,59,34]]){
   await viewport(page,size);
   const tag=name+'-'+count+'p-'+size[0]+'x'+size[1]+(size[0]===480&&size.length>2?'-inset':'');
   const issues=await page.evaluate(check);
   if(issues.length||size[0]===320||size[0]===844)await shot(tag);
   if(issues.length)errors.push([tag,...issues.slice(0,5)]);
  }
 }
 async function finish(phase){
  assert.equal(await page.locator('.pd-summary h2').textContent(),phase==='won'?'防御成功':'防线失守');
  assert.equal(await page.locator('.people-choice,.pd-effects').count(),0);
  const result=await page.evaluate(()=>testBattle.result());
  assert.equal(result.phase,phase);
  assert.equal(result.ranking.length,count);
  const rows=await page.locator('.people-rank-row').evaluateAll(list=>list.slice(1).map(row=>[...row.children].map(n=>n.textContent)));
  assert.deepEqual(rows,result.ranking.map(p=>[String(p.rank),'P'+(p.index+1),String(p.damage),String(p.score),p.accuracy+'%',String(p.streak)]));
  await overlay(phase);
  return result;
 }
 await viewport(page,[568,320]);
 const initial=await state();
 await answer(0,false);
 // Deliver a real second touch even though aria-disabled tells Playwright to wait.
 await page.locator(zone(0)+' .people-choice').first().tap({force:true});
 const missed=await state();
 assert.equal(missed.answered,1);
 assert.equal(missed.correct,0);
 assert.deepEqual(missed.players.slice(1),initial.players.slice(1));
 await answer(1);
 const flying=await state();
 assert.equal(flying.boss.hp,initial.boss.hp);
 assert.ok(flying.players[1].hp>initial.players[1].hp);
 await action('mode');
 await overlay('pause');
 await step(6000);
 assert.deepEqual(await state(),flying);
 await action('resume');
 await step(190);
 await effect('outgoing');
 await step(360);
 assert.ok((await state()).boss.hp<initial.boss.hp);
 assert.equal(await page.locator(zone(0)+' .pd-wrong').count(),1);
 assert.equal(await page.locator(zone(1)+' .pd-right').count(),0);
 await step(300);
 assert.equal(await page.locator(zone(0)+' .pd-wrong').count(),0);
 for(let i=2;i<count;i++)await answer(i,false);
 await answer(0);
 assert.ok((await state()).players.every(p=>p.answered>0));
 for(let n=2;n<=20;n++){
  await answer(1);
  await step(500);
  if((await state()).phase==='won')break;
  assert.equal(await page.locator(zone(1)+' .pd-chain .lit').count(),(n-1)%5+1);
  if(n===3||n===5)await effect(n===3?'nova':'thunder');
  assert.equal(await page.locator(zone(1)+' .pd-streak b').textContent(),String(n));
 }
 await step(1100);
 const win=await finish('won');
 assert.equal(win.damage,initial.boss.maxHp);
 assert.equal(win.ranking[0].index,1);
 assert.ok(win.ranking[0].streak>=5);
 assert.equal(win.ranking[1].accuracy,50);
 await action('again');
 await page.evaluate(require('./people-deploy.cjs'));
 const next=await state();
 assert.equal(next.players.length,count);
 assert.equal(next.answered,0);
 assert.equal(next.boss.hp,initial.boss.maxHp);
 await page.evaluate(()=>{
  Object.defineProperty(document,'hidden',{value:true,configurable:true});
  try{document.dispatchEvent(new Event('visibilitychange'))}
  finally{delete document.hidden;document.dispatchEvent(new Event('visibilitychange'))}
 });
 assert.ok(await page.locator('.pd-intermission').isVisible());
 await step(5000);
 assert.deepEqual(await state(),next);
 await page.keyboard.press('Escape');
 assert.equal(await page.locator('.pd-intermission').count(),0);
 await step(100); // First frame after resuming establishes a fresh clock.
 await step(3800);
 assert.equal(await page.locator('.pd-target').count(),1);
 assert.equal(await page.locator('.pd-warning').textContent(),'暗影弹');
 await effect('windup');
 await viewport(page,[390,844,0,47,34]);
 await checkCharge('portrait rotation');
 await viewport(page,[844,390,47,0,21]);
 await checkCharge('landscape rotation');
 const charging=await state();
 for(const size of [[428,380,0,47,34],[420,420,0,47,34],[420,420,0,59,34],[420,420,0,47,34]]){
  await viewport(page,size);
  assert.deepEqual(await page.evaluate(check),[],'active controls during warning at '+size);
  assert.deepEqual(await state(),charging);
 }
 await action('mode');
 for(const size of [[320,568,0,24,16],[390,844,0,47,34],[440,360,0,24,24],[428,380,0,47,34],
                     [420,420,0,47,34],[420,420,0,59,34],[844,390,47,0,21]]){
  await viewport(page,size);
  assert.equal(await page.locator('.pd-warning').textContent(),'暗影弹');
  assert.deepEqual(await page.evaluate(check),[],'warning over paused controls at '+size);
  await step(1000);
  assert.deepEqual(await state(),charging);
 }
 await action('resume');
 await checkCharge('resume');
 await step(100);
 console.log('PASS '+count+'p paused boss warning, rotation and tappable controls');
 await step(880);
 await effect('descending');
 await step(420);
 await effect('hurt');
 assert.equal((await state()).players.filter(p=>p.hp===162).length,1);
 await step(1100);
 await effect('clear',false);
 await step(2600);
 assert.equal(await page.locator('.pd-target').count(),count);
 const beforeRotate=await state();
 await viewport(page,[390,844,0,47,34]);
 await step(50);
 assert.deepEqual((await state()).players,beforeRotate.players);
 await effect('rotated');
 if(count===4){
  await step(600); // t = 9450 ms. All bolts start at the same crystal.
  await viewport(page,[844,390,47,0,21]);
  await flight(page,true,false,beforeRotate.casting.skill.id);
  await viewport(page,[390,844,0,47,34]);
 }else await step(850);
 await effect('skill');
 // A 100 ms frame crosses the 10 s area impact by 40 ms. Pause, rotate
 // and stall the document for longer than a whole damage animation.
 const checkFlash=async age=>{
  const states=await page.locator('.people-player-zone').evaluateAll(nodes=>
   nodes.map(z=>z.getAnimations().filter(a=>a.effect.getKeyframes().some(k=>k.boxShadow))
    .map(a=>[a.playState,Math.round(a.currentTime)])));
  assert.deepEqual(states,Array.from({length:count},()=>age<460?[['paused',age]]:[]));
 };
 if(count===4)await flight(page,true,true,beforeRotate.casting.skill.id);
 else await step(240);
 assert.equal(Math.round((await state()).time*1000),9940);
 await step(100);
 await checkFlash(40);
 await page.waitForTimeout(500);
 await checkFlash(40);
 await action('mode');
 await viewport(page,[844,390,47,0,21]);
 await action('resume');
 await step(100);
 await checkFlash(40);
 await viewport(page,[390,844,0,47,34]);
 await step(160);
 await checkFlash(200);
 assert.ok((await state()).players.every((p,i)=>p.hp<beforeRotate.players[i].hp));
 await effect('area');
 await step(259);
 await checkFlash(459);
 await step(1);
 await checkFlash(460);
 console.log('PASS '+count+'p area damage follows battle time through late frames, rotation and pause');
 const defeat=await page.evaluate(()=>{
  for(let i=0;i<900&&testBattle.getState().phase==='play';i++)advance(100);
  const s=testBattle.getState(),actor=document.querySelector('.people-boss-monster');
  const patrol=actor.parentElement.getAnimations().find(a=>a.animationName==='pd-patrol');
  const idle=actor.getAnimations().find(a=>a.animationName==='pd-breathe');
  const read=()=>[patrol,idle].map(a=>[a.playState,Math.round(a.currentTime)]);
  const atImpact=read();
  advance(350);
  return {phase:s.phase,impact:Math.round(s.time*1000),atImpact,later:read()};
 });
 assert.equal(defeat.phase,'lost');
 assert.deepEqual(defeat.atImpact,[['paused',defeat.impact],['paused',550]]);
 assert.deepEqual(defeat.later,defeat.atImpact,'defeat should hold the last pose during settlement');
 await step(90000);
 const loss=await finish('lost');
 assert.ok(loss.ranking.every(p=>!p.hp&&!p.score&&!p.answered));
 await action('home');
 assert.equal(await page.locator('.people-defense-screen').count(),0);
 assert.ok(await page.locator('dialog[open] .menu-item.people').isVisible());
 console.log('PASS '+count+'p feedback, pause, rotation, combo, victory, replay, background, boss attacks, defeat, rankings, home');
}
function stress(long){
 const zones=[...document.querySelectorAll('.people-player-zone')];
 for(const [i,z] of zones.entries()){
  z.querySelector('h2').textContent=long?'春'.repeat(249)+'？':i%2?'My cat usually ___ on the sofa.':'他踮起脚尖，轻轻关门，怕吵醒奶奶。他为什么轻声关门？';
  for(const [j,span] of [...z.querySelectorAll('.people-choice span')].entries())
   span.textContent=long?'夏'.repeat(99)+j:i%2?['Sit down, please.','more beautiful','children'][j]:['怕吵醒奶奶','他在睡觉','正在看书'][j];
  z.querySelector('.pd-streak b').textContent='12';
  z.querySelector('.pd-score b').textContent='4988';
  z.querySelector('.pd-health b').textContent='324 / 420';
  fitText(z);
 }
 return Math.min(...[...document.querySelectorAll('.people-choice span,.people-player-zone h2')].map(el=>parseFloat(getComputedStyle(el).fontSize)));
}
async function run(){
 const browser=await require('playwright')[engine].launch(engine==='chromium'?{channel:'msedge',headless:true}:{});
 try{
  await fullscreenPlay(browser);
  const page=await browser.newPage({isMobile:true,hasTouch:true,deviceScaleFactor:2,viewport:{width:844,height:390}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(5000);
  const shot=name=>page.screenshot({path:path.join(dir,name+'.png')});
  const tap=s=>page.locator(s).first().tap();
  await unlockStarter(page);
  const go=async (file,firstCard=false)=>{
   await page.goto(pathToFileURL(file).href);
   if(firstCard)await page.evaluate(()=>{Math.random=()=>0});
   assert.equal(await page.title(),require('../package.json').productName);
   await openArena(page);
   await page.locator('.people-choice').first().waitFor();
  };
  async function selectPlayers(count){
   if(count!==2){await tap('[data-action=mode]');await tap('[data-restart="'+count+'"]');await page.evaluate(require('./people-deploy.cjs'))}
   assert.equal(await page.locator('.people-player-zone').count(),count);
  }
  const session=engine==='chromium'?await page.context().newCDPSession(page):null;
  for(const count of [2,3,4]){
   await page.setViewportSize({width:844,height:390});
   await go(original);
   await selectPlayers(count);
   await clayArena(page,count);
   const before=await page.locator('.people-player-zone h2').allTextContents();
   assert.equal(new Set(before).size,count);
   for(const size of [[480,280,44,0,21],[480,280,0,24,24],[440,360,0,24,24],[844,390,47,0,21],[390,844,0,47,34]]){
    await viewport(page,size);
    assert.deepEqual(await page.evaluate(check),[]);
    assert.deepEqual(await page.locator('.people-player-zone h2').allTextContents(),before);
    await shot('live-'+count+'p-'+size[0]+'x'+size[1]+(size[0]===480?'-'+size[2]:''));
   }
   await teamTouch(page,session,Array(count).fill(0));
   await page.waitForFunction(a=>[...document.querySelectorAll('.people-player-zone h2')].every((el,i)=>el.textContent!==a[i]),before);
   assert.equal(await page.locator('.pd-right,.pd-wrong').count(),0);
   console.log('PASS original entry, '+count+(session?' simultaneous touches':' independent taps'));
   await go(entry,true);
   await selectPlayers(count);
   await overlappingFeedback(page,count);
   await go(entry);
   await selectPlayers(count);
   await statsUpdates(page,count);
   await go(entry);
   await selectPlayers(count);
   await movingBoss(page,count,session,shot);
   await go(entry);
   await selectPlayers(count);
   await pauseFlash(page,count,session);
   await go(entry);
   await selectPlayers(count);
   await play(page,count,tap,shot,errors);
   await openArena(page);
   await selectPlayers(count);
   await keyboardPlay(page,count);
   await openArena(page);
   await selectPlayers(count);
   let minimum=100;
   if(count===4){
    // Three-digit health and four-digit scores compete for width with cutouts.
    for(const size of [
     [420,320,32,0,21],[440,320,0,0,21],[432,300,0,0,18],[420,310,0,0,21],[400,300,0,0,21],
     [375,320],[400,340,0,31,21],[319,498,0,24,21],[320,320],[320,398,0,42,34],[320,400,0,42,34],
     [480,280,50,0,24],[428,380,0,47,34],[440,360,0,24,24],
     [480,401,44,0,21],[460,400,32,0,21],[456,320,44,0,21],[444,322,44,0,21],[486,386,46,0,21],
     [394,298,42,0,21]
    ]){
     await viewport(page,size);
     const font=await page.evaluate(stress,false);
     assert.ok(font>=9,JSON.stringify({size,font}));
     assert.deepEqual(await page.evaluate(check),[],JSON.stringify(size));
    }
    // A short four-column board should keep the boss clear of both system bars.
    // Check the smallest charging pose together with long text and full scores.
    for(const size of [[320,400,0,59,34],[390,401,0,59,34],[440,400,0,59,34],[390,401,0,47,34],
                      [441,441,0,59,34],[501,460,0,59,34]]){
     await viewport(page,size);
     const font=await page.evaluate(stress,false);
     assert.ok(font>=9,JSON.stringify({size,font}));
     assert.deepEqual(await page.evaluate(check),[],JSON.stringify(size));
     const height=await page.evaluate(()=>{
      const boss=document.querySelector('.people-boss-zone');
      const monster=boss.querySelector('.people-boss-monster');
      const small=monster.style.transform;
      try{
       // Match the compressed keyframe during the charge, including reduced motion.
       monster.style.setProperty('transform','scale(1.08,.89)','important');
       return boss.querySelector('.pa-avatar').getBoundingClientRect().height;
      }finally{monster.style.transform=small}
     });
     assert.ok(height>=50,JSON.stringify({size,height}));
    }
    console.log('PASS compact four-player answers and scores with insets');
   }
   for(const size of sizes){
    const [width,height]=size;
    await viewport(page,size);
    const tag=count+'p-'+width+'x'+height+(size.length>2?'-inset':'');
    const normal=await page.evaluate(stress,false);
    minimum=Math.min(minimum,normal);
    const issues=await page.evaluate(check);
    if(issues.length||[320,480,568,390,844,1280].includes(width))await shot('layout-'+tag);
    const tiny=await page.evaluate(stress,true);
    const extreme=await page.evaluate(check);
    if(issues.length||extreme.length)errors.push([tag,...issues.slice(0,5),'long',...extreme.slice(0,5)]);
    console.log(tag,'min font',normal,'max-length bank',tiny,JSON.stringify(issues.slice(0,5)),JSON.stringify(extreme.slice(0,4)));
   }
   console.log(count+'p built-in stress minimum px',minimum);
  }
  await page.setViewportSize({width:568,height:320});
  const bank=Array.from({length:10},(_,i)=>({
   id:'family-cn-'+(i+1),prompt:i?'春'.repeat(248)+i+'？':'春天之后是哪个季节？',
   correct:'夏天',wrong1:i?'秋'.repeat(100):'秋天',wrong2:'冬天',subject:'cn',grade:1,explanation:''
  }));
  const saved=JSON.stringify({subject:'cn',grade:1,prefer:true,bank});
  await page.evaluate(v=>localStorage.setItem('sprout.garden.v2',v),saved);
  await go(entry);
  const pool=await page.evaluate(()=>testPool);
  assert.ok(pool.length>=8);
  assert.deepEqual(pool.filter(q=>q.id.startsWith('family-')).map(q=>q.id),['family-cn-1']);
  assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('sprout.garden.v2')).bank),bank);
  console.log('PASS family text fitting, short custom question retained, oversized text skipped, original bank preserved');
  console.log('errors',JSON.stringify(errors));
  assert.deepEqual(errors,[]);
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1});
