// node tests/people-skill-rotation.cjs chromium|webkit extracted.html .build/path/to/report
// Exercise target selection, a mixed volley across rotation, cooldown and a teammate heal.
// Only the arena clock and a read-only state snapshot are exposed in the test copy.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto'),{pathToFileURL}=require('node:url');
const [kind,input,dest]=process.argv.slice(2);
const folder=path.resolve(dest),entry=path.join(folder,'clock.html');
assert.ok(['chromium','webkit'].includes(kind)&&folder.startsWith(path.resolve(__dirname,'../.build')+path.sep));
fs.mkdirSync(folder,{recursive:true});
const html=fs.readFileSync(input,'utf8'),digest=data=>createHash('sha256').update(data).digest('hex');
const probe=html.replaceAll("frameId=engine.next('arena',animate);",'nextFrame=animate;')
 .replace('const initial=battle.start();',`
 let stamp=2000,nextFrame;
 window.readState=battle.getState;
 window.stepMs=ms=>{
  while(ms>0&&nextFrame){
   const frame=nextFrame,part=Math.min(ms,50);
   nextFrame=null;
   frame(stamp+=part);
   ms-=part;
  }
  return readState();
 };
 const initial=battle.start();`)
 .replace('return battle;\n}', 'animate(stamp);return battle;\n}');
assert.ok(probe.includes('animate(stamp);return battle;'));
fs.writeFileSync(entry,probe);
const report={kind,sha256:digest(html),cases:[],errors:[]};

// The plinth has a stone top and a cyan inlaid ring. Locate both below the
// avatar in the actual scenery bitmap, independent of the HUD above it.
function stageSample(){
 const node=s=>document.querySelector(s),rect=s=>node(s).getBoundingClientRect();
 const meadow=node('.pa-meadow'),stage=rect('.people-boss-stage'),field=rect('.people-boss-zone');
 const w=meadow.width,h=meadow.height,ctx=meadow.getContext('2d');
 const y=Math.round((stage.bottom-.06*stage.height-field.top)/field.height*h);
 const radius=Math.round(.05*h),pixels=ctx.getImageData(0,y-radius,w,2*radius).data;
 let left=0,right=0,stone=0;
 for(let i=0;i<pixels.length;i+=4){
  const x=i/4%w;
  if(Math.abs(x-w/2)>w*.32)continue;
  const r=pixels[i],g=pixels[i+1],b=pixels[i+2];
  if(g>180&&b>184&&b-r>45&&g-r>35){if(x<w/2)left++;else right++}
  // The luminous centre is a translucent cyan glaze over the purple stone.
  // Check its footprint and tone, independent of DPR and gradient rounding.
  const dy=Math.abs(Math.floor(i/4/w)-radius);
  if(Math.abs(x-w/2)<20&&dy<radius*.6&&r>=101&&r<=125&&g>=110&&g<182&&b>=124&&b<196&&b-r>=7&&b-g>=8)stone++;
 }
 const avatar=node('.pa-avatar'),actor=rect('.pa-avatar'),hud=rect('.pd-hud');
 const centerAlpha=avatar.getContext('2d').getImageData(avatar.width/2,avatar.height/2,1,1).data[3];
 const plants=[...document.querySelectorAll('.pa-plant')].map(e=>e.getBoundingClientRect());
 const front=plants.every(p=>p.top>actor.bottom-1&&p.bottom<=field.bottom);
 return {left,right,stone,centerAlpha,front,bossHeight:actor.height,above:actor.top>=hud.bottom-1,
  name:node('.pd-title strong span').textContent,hp:node('.pd-title b').textContent,
  meter:rect('.pd-vitals .pd-meter i').width,rows:new Set([...document.querySelectorAll('.people-player-zone')].map(e=>e.getBoundingClientRect().top)).size};
}
function volleySample(){
 const c=document.querySelector('.pd-effects'),ctx=c.getContext('2d'),labels=[],bolts=[];
 const hud=document.querySelector('.pd-hud').getBoundingClientRect();
 const field=document.querySelector('.people-boss-zone').getBoundingClientRect();
 const safe=[...document.querySelectorAll('.people-player-zone')].map(e=>e.getBoundingClientRect());
 const text=ctx.fillText,gradient=ctx.createRadialGradient;
 const unit=Math.min(2,Math.max(.73,Math.min(c.clientWidth,c.clientHeight)/415));
 ctx.fillText=function(s,x,y,width){
  if(s.includes('−')){
   const half=Math.min(width,this.measureText(s).width)/2;
   labels.push({s,x,y,inside:x-half>=safe[0].left&&x+half<=safe.at(-1).right&&y>hud.bottom&&y<field.bottom});
  }
  return text.apply(this,arguments);
 };
 ctx.createRadialGradient=function(x,y,r,u,v,outer){
  if(Math.abs(outer-12*unit*2.6)<.01)bolts.push({x,y});
  return gradient.apply(this,arguments);
 };
 try{stepMs(1)}finally{delete ctx.fillText;delete ctx.createRadialGradient}
 const row=Math.ceil(field.bottom*c.height/c.clientHeight);
 const bottom=ctx.getImageData(0,row,c.width,c.height-row).data;
 for(const b of bolts)b.alpha=ctx.getImageData(Math.floor(b.x*c.width/c.clientWidth),Math.floor(b.y*c.height/c.clientHeight),1,1).data[3];
 return {labels,bolts,overAnswers:bottom.some((n,i)=>i%4===3&&n>0)};
}
async function run(){
 const browser=await require('playwright')[kind].launch(kind==='chromium'?{channel:'msedge'}:{});
 try{
  report.browser=browser.version();
  const page=await browser.newPage({isMobile:true,hasTouch:true,offline:true,deviceScaleFactor:2});
  page.on('pageerror',e=>report.errors.push(e.message));
  page.setDefaultTimeout(8500);
  const session=kind==='chromium'?await page.context().newCDPSession(page):null;
  report.input=session?'simultaneous':'sequential, same battle time';
  await page.addInitScript(()=>{
   localStorage.setItem('sprout.garden.v2',JSON.stringify({best:Array(50).fill(3),open:50,arenaBoss:49}));
   let seed=8123;Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  });
  const touch=async list=>{
   const points=await page.evaluate(list=>list.map((selector,id)=>{
    const b=document.querySelector(selector).getBoundingClientRect();
    return {id:id+1,x:b.x+b.width/2,y:b.y+b.height/2,radiusX:4,radiusY:4,force:1};
   }),list);
   if(!session){for(const p of points)await page.touchscreen.tap(p.x,p.y);return}
   await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:points});
   await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  };
  const setView=async landscape=>{
   const dims=landscape?[852,393,59,0,21]:[393,852,0,59,34];
   await page.setViewportSize({width:dims[0],height:dims[1]});
   await page.evaluate(async([w,h,x,t,b])=>{
    document.querySelector('main').style.cssText='--safe-x:'+x+'px;--safe-top:'+t+'px;--safe-bottom:'+b+'px';
    window.dispatchEvent(new Event('orientationchange'));
    await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
    if(w!==innerWidth||h!==innerHeight)throw Error('Wrong arena size');
   },dims);
  };
  const step=ms=>page.evaluate(ms=>stepMs(ms),ms);
  const buttons=()=>page.locator('.pd-skill').evaluateAll(ns=>ns.map(n=>n.disabled?'disabled:'+n.textContent:n.textContent));
  for(const count of [2,3,4])for(const landscape of [true,false]){
   const name=count+'p-to-'+(landscape?'landscape':'portrait');
   const row={name,count};report.cases.push(row);
   await page.setViewportSize({width:852,height:393});
   await page.goto(pathToFileURL(entry).href);
   for(const s of ['.menu-item.people','[data-seats="'+count+'"]','[data-boss="49"]','[data-start-boss]'])await page.locator(s).tap();
   await page.evaluate(require('./people-deploy.cjs'));
   await setView(!landscape);
   const initial=await step(0),seats=initial.players.map(p=>p.index),hp=count*1200;
   const skills=seats.map(i=>'[data-skill="'+i+'"]'),plants=seats.map(i=>'[data-plant="'+i+'"]');
   const choices=indices=>touch(indices.map((j,i)=>'[data-player="'+i+'"][data-choice="'+j+'"]'));
   await touch(plants);
   assert.deepEqual(await step(0),initial);
   await touch(skills);await touch(skills);
   assert.deepEqual(await step(0),initial);
   await touch(skills);
   const aiming=await step(0);
   assert.ok(aiming.players.every(p=>p.aiming&&!p.channel));
   await page.locator('[data-action=mode]').tap();
   assert.equal(await page.locator('.pa-plant:disabled').count(),count);
   await touch(plants);
   assert.deepEqual(await step(0),aiming);
   await page.locator('[data-action=resume]').tap();
   assert.equal(await page.locator('.pa-plant:enabled').count(),count);
   // First frame after resume sets a fresh animation timestamp.
   assert.deepEqual(await step(1),aiming);
   row.pausedSelection=true;
   await touch(plants);
   assert.ok((await step(300)).players.every(p=>p.channel?.plant===p.index&&p.energy&&p.answered===0));
   await choices(initial.players.map(p=>p.question.answer));
   await step(210);
   await setView(landscape);
   row.stage=await page.evaluate(stageSample);
   const s=row.stage;
   assert.ok(s.left>8&&s.right>8&&s.stone>=20&&s.centerAlpha===255&&s.front&&s.above&&s.meter>0,JSON.stringify(s));
   assert.equal(s.rows,landscape||count===2?1:count===3?3:2);
   assert.equal(s.name,'星渊王');assert.equal(s.hp,hp+' / '+hp);
   assert.equal((await step(169)).boss.hp,hp);
   assert.equal((await step(1)).boss.hp,hp-count*92);
   await step(49);row.volley=await page.evaluate(volleySample);
   const {labels,bolts,overAnswers}=row.volley;
   assert.equal(labels.length,count);assert.equal(bolts.length,count);assert.equal(overAnswers,false);
   for(const i of seats){
    assert.equal(labels[i].s,(count===2?'':'P'+(i+1)+' ')+'−92');
    assert.ok(labels[i].inside&&bolts[i].alpha>0);
    if(i)assert.ok(labels[i].x>labels[i-1].x&&bolts[i].x>bolts[i-1].x);
   }
   const snap=path.join(folder,name+'.png');
   row.capture=digest(await page.screenshot({path:snap}));
   const before=await step(69),hit=await step(1);
   row.hp=[before.boss.hp,hit.boss.hp];
   assert.ok(before.players.every(p=>p.energy===1&&p.damage===92&&p.channel));
   assert.ok(hit.players.every(p=>!p.energy&&p.damage===242&&!p.channel&&p.hp===231));
   assert.equal(hit.boss.hp,hp-count*242);
   assert.equal(await page.locator('.pd-title b').textContent(),hit.boss.hp+' / '+hp);
   const ratio=await page.locator('.pd-vitals .pd-meter i').evaluate(n=>parseFloat(n.style.width)/100);
   assert.ok(Math.abs(ratio-hit.boss.hp/hp)<.0001);
   row.cooldown=[await buttons()];
   assert.deepEqual(row.cooldown[0],seats.map(()=>'disabled:6s'));
   const next=await step(100);
   await choices(next.players.map(p=>p.question.answer));
   const last=await step(5899);
   assert.ok(last.players.every(p=>p.energy&&p.damage===346&&!p.aiming));
   await touch(skills);assert.deepEqual(await step(0),last);
   row.cooldown.push(await buttons());
   assert.deepEqual(row.cooldown[1],seats.map(()=>'disabled:1s'));
   const ready=await step(1);
   row.cooldown.push(await buttons());assert.deepEqual(row.cooldown[2],seats.map(()=>'技能'));
   await touch([skills[0]]);await touch([plants[1]]);
   const locked=await step(799);
   assert.equal(locked.players[0].channel?.plant,1);
   assert.equal(locked.boss.hp,ready.boss.hp);
   const ally=await step(1);
   assert.equal(ally.players[0].damage,ready.players[0].damage+150);
   assert.equal(ally.players[0].hp,ready.players[0].hp);
   const p=ready.players[1];
   row.heal=ally.players[1].hp-p.hp;
   assert.equal(row.heal,p.hp===p.maxHp?30:Math.min(30,p.maxHp-p.hp));
   assert.equal(ally.players[1].damage,p.damage);
   assert.equal(ally.players[1].energy,1);
   for(let j=0;j<3;j++){
    await choices(seats.map(()=>j));
    const check=await step(800);
    assert.ok(check.players.every(p=>p.answered===j+3));
   }
   assert.equal(await page.locator('dialog[open]').count(),0);
   row.allTapped=true;
   console.log('PASS',kind,name,row.hp,row.heal);
  }
  assert.deepEqual(report.errors,[]);
  report.passed=true;
 }finally{
  fs.writeFileSync(path.join(folder,'result.json'),JSON.stringify(report,null,2)+'\n');
  await browser.close();
 }
}
run().catch(error=>{console.error(error);process.exitCode=1});
