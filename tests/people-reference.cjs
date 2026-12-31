// node tests/people-reference.cjs chromium|webkit path/to/page.html .build/output
// Drive actual touch handlers. Only replace the arena RAF and expose its clock/state.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url'),{createHash}=require('node:crypto');
const [engine,file,folder]=process.argv.slice(2),out=path.resolve(folder);
assert.ok(['chromium','webkit'].includes(engine)&&out.startsWith(path.resolve(__dirname,'../.build')+path.sep));
fs.mkdirSync(out,{recursive:true});
const html=fs.readFileSync(file,'utf8'),entry=path.join(out,'probe.html');
const hash=data=>createHash('sha256').update(data).digest('hex');
const injected=html.replaceAll("frameId=engine.next('arena',animate);",'pending=animate;')
 .replace('const initial=battle.start();',`
 let time=1000,pending;
 window.arenaState=battle.getState;
 window.advance=ms=>{
  while(ms>0&&pending){
   const frame=pending,dt=Math.min(ms,100);
   pending=null;ms-=dt;
   frame(time+=dt);
  }
 };
 const initial=battle.start();`)
 .replace('return battle;\n}', 'animate(time);return battle;\n}');
assert.ok(injected.includes('animate(time);return battle;'));
fs.writeFileSync(entry,injected);
function inspect(){
 const boxes=[...document.querySelectorAll('.people-player-zone')],issues=[];
 const rect=e=>e.getBoundingClientRect();
 const boss=rect(document.querySelector('.pa-avatar')),hud=rect(document.querySelector('.pd-hud'));
 const field=rect(document.querySelector('.people-boss-zone'));
 if(boss.top<hud.bottom-1||boss.bottom>field.bottom||boss.height<50)issues.push('boss bounds');
 const plants=[...document.querySelectorAll('.pa-plant')].map(rect);
 if(plants.some(p=>p.bottom>field.bottom||p.top<boss.bottom-2))issues.push('plants not in foreground');
 const seats=boxes.map((zone,i)=>{
  const r=rect(zone),letters=[...zone.querySelectorAll('.people-choice b')].map(e=>e.textContent).join('');
  if(letters!=='ABC')issues.push('missing ABC '+i);
  const sizes=[];
  for(const e of [zone,...zone.querySelectorAll('h2,.people-choices,.people-choice,.people-choice span,.people-choice b,.pd-skill')]){
   const b=rect(e),id=e.className||e.tagName;
   if(b.top<field.bottom-1||b.bottom>innerHeight+1||b.left<0||b.right>innerWidth+1||
      e.scrollHeight>e.clientHeight+1||e.scrollWidth>e.clientWidth+1||e.scrollTop||e.scrollLeft)
    issues.push([i,'overflow',id]);
   if(e.matches('button')&&!e.contains(document.elementFromPoint(b.left+b.width/2,b.top+b.height/2)))issues.push([i,'obscured',id]);
   if(e.matches('h2,.people-choice span,.people-choice b')){
    const range=document.createRange();range.selectNodeContents(e);
    const t=rect(range);
    if(!e.textContent||t.top<b.top-1||t.bottom>b.bottom+1||t.left<b.left-1||t.right>b.right+1)issues.push([i,'clipped',id]);
    sizes.push(parseFloat(getComputedStyle(e).fontSize));
   }
  }
  const selector=s=>zone.querySelector(s);
  const read=s=>selector(s).textContent.trim();
  const info={id:read('.pd-id'),health:read('.pd-health b'),streak:read('.pd-streak b'),score:read('.pd-score b')};
  const state=arenaState().players[i];
  if(info.id!=='P'+(i+1)||info.health!==state.hp+' / '+state.maxHp||
    +info.streak!==state.streak||+info.score!==state.score)issues.push(['stats mismatch',i,info]);
  for(const sel of ['.pd-id','.pd-health b','.pd-health .pd-meter i','.pd-score b','.pd-streak b']){
   const el=selector(sel),box=rect(el);
   if(!box.height||!box.width||box.right>r.right+1||box.left<r.left-1||
      box.top<r.top-1||box.bottom>r.bottom+1||!el.checkVisibility({checkOpacity:true,checkVisibilityCSS:true}))
    issues.push(['hidden stats',i,sel]);
  }
  return {left:r.left,top:r.top,width:r.width,height:r.height,letters,sizes,info};
 });
 const box=({x,y,width,height})=>({x,y,width,height});
 return {issues,seats,bossHeight:boss.height,fieldHeight:field.height,rows:new Set(seats.map(s=>s.top)).size,
  scene:{actor:box(boss),stage:box(rect(document.querySelector('.people-boss-stage'))),
   meter:box(rect(document.querySelector('.pd-vitals .pd-meter'))),front:plants.map(box)}};
}
async function run(){
 const browser=await require('playwright')[engine].launch(engine==='chromium'?{channel:'msedge'}:{});
 const report={engine,version:browser.version(),sha256:hash(html),cases:[],errors:[]};
 try{
  const page=await browser.newPage({viewport:{width:1024,height:576},isMobile:true,hasTouch:true,deviceScaleFactor:2,offline:true});
  page.on('pageerror',e=>report.errors.push(e.message));page.setDefaultTimeout(15000);
  const session=engine==='chromium'?await page.context().newCDPSession(page):null;
  const touch=async selectors=>{
   if(!session){for(const s of selectors)await page.locator(s).tap();return}
   const points=await page.evaluate(list=>list.map((s,i)=>{
    const b=document.querySelector(s).getBoundingClientRect();
    return {id:i+1,x:b.x+b.width/2,y:b.y+b.height/2,radiusX:4,radiusY:4,force:1};
   }),selectors);
   await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:points});
   await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  };
  const state=()=>page.evaluate(()=>arenaState()),step=ms=>page.evaluate(v=>advance(v),ms);
  // Draw the same real question sequence across orientations and browsers.
  await page.addInitScript(()=>{
   localStorage.setItem('sprout.garden.v2',JSON.stringify({best:[3]}));
   let seed=30304;
   Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  });
  for(const count of [2,3,4])for(const [width,height] of [[1024,576],[576,1024]]){
   await page.setViewportSize({width,height});
   await page.goto(pathToFileURL(entry).href);
   const name=count+'p-'+(width>height?'landscape':'portrait');
   const snap=async tag=>{
    const file=name+'-'+tag+'.png';
    await page.screenshot({path:path.join(out,file)});return file;
   };
   for(const s of ['.menu-item.people','[data-seats="'+count+'"]','[data-boss="7"]','[data-start-boss]'])
    await page.locator(s).tap();
   await page.evaluate(require('./people-deploy.cjs'));
   const row={count,width,height,name,touch:session?'simultaneous':'sequential',...await page.evaluate(inspect)};
   report.cases.push(row);
   await page.evaluate(()=>Promise.all([...document.querySelectorAll('main img')].map(el=>el.decode())));
   row.clean=await snap('ready');
   assert.equal(row.seats.length,count);
   assert.equal(row.rows,width>height||count===2?1:count===3?3:2);
   const initial=await state(),seats=initial.players.map(p=>p.index);
   assert.equal(initial.boss.hp,count*900);
   row.boss=initial.boss.name;
   row.plants=await page.locator('.pa-plant').evaluateAll(ns=>ns.map(n=>n.dataset.art));
   assert.equal(row.plants.length,count);
   assert.deepEqual(await page.locator('.pd-vitals b').allTextContents(),[initial.boss.hp+' / '+initial.boss.hp]);
   assert.ok(await page.locator('.pd-vitals .pd-meter i').isVisible());
   assert.equal(await page.locator('.pd-title strong span').textContent(),initial.boss.name);
   const answer=indices=>touch(indices.map((j,i)=>'[data-player="'+i+'"][data-choice="'+j+'"]'));
   await touch(seats.map(i=>'[data-skill="'+i+'"]'));
   assert.ok((await state()).players.every(p=>p.aiming));
   await touch(seats.map(i=>'[data-plant="'+i+'"]'));
   const charging=await state();
   assert.ok(charging.players.every(p=>p.channel?.plant===p.index&&p.question.id===initial.players[p.index].question.id));
   assert.equal(await page.locator('dialog[open]').count(),0);
   await answer(charging.players.map(p=>p.question.answer));
   await step(379);
   assert.equal((await state()).boss.hp,initial.boss.hp);
   await step(1);
   assert.equal((await state()).boss.hp,initial.boss.hp-92*count);
   await step(287);
   row.effects=await page.evaluate(()=>{
    const c=document.querySelector('.pd-effects'),ctx=c.getContext('2d'),labels=[],bolts=[];
    const text=ctx.fillText.bind(ctx),glow=ctx.createRadialGradient.bind(ctx);
    ctx.fillText=(s,x,y,w)=>{if(s.includes('−'))labels.push({s,x,y,w});text(s,x,y,w)};
    ctx.createRadialGradient=(x,y,r,u,v,r2)=>{
     const unit=Math.min(2,Math.max(.73,Math.min(c.clientWidth,c.clientHeight)/415));
     if(Math.abs(r2-12*unit*2.6)<.01)bolts.push({x,y});
     return glow(x,y,r,u,v,r2);
    };
    try{advance(1)}finally{delete ctx.fillText;delete ctx.createRadialGradient}
    const hud=document.querySelector('.pd-hud').getBoundingClientRect();
    const field=document.querySelector('.people-boss-zone').getBoundingClientRect();
    const pixels=ctx.getImageData(0,Math.ceil(field.bottom*c.height/c.clientHeight),c.width,Math.floor((innerHeight-field.bottom)*c.height/c.clientHeight)).data;
    return {labels,bolts,overAnswers:pixels.some((v,i)=>i%4===3&&v!==0),hudBottom:hud.bottom};
   });
   row.action=await snap('action');
   const hit=await page.evaluate(inspect);
   row.hitStats=hit.seats.map(s=>s.info);
   row.issues.push(...hit.issues);
   assert.ok(row.hitStats.every(info=>info.streak==='1'&&+info.score>0));
   const {labels,bolts,overAnswers,hudBottom}=row.effects;
   assert.equal(labels.length,count);assert.equal(bolts.length,count);assert.equal(overAnswers,false);
   for(const [i,label] of labels.entries()){
    assert.equal(label.s,(count===2?'':'P'+(i+1)+' ')+'−92');
    assert.ok(label.y>hudBottom&&label.y<row.fieldHeight&&label.x>0&&label.x<width);
    if(i)assert.ok(label.x>labels[i-1].x&&bolts[i].x>bolts[i-1].x);
   }
   await step(131);assert.equal((await state()).boss.hp,initial.boss.hp-92*count);
   await step(1);assert.equal((await state()).boss.hp,initial.boss.hp-(92+150)*count);
   for(const j of [0,1,2]){
    row.issues.push(...(await page.evaluate(inspect)).issues);
    await answer(seats.map(()=>j));
    assert.ok((await state()).players.every(p=>p.answered===j+2));
    await step(800);
   }
   row.abcTapped=true;
   console.log(name,JSON.stringify(row.issues));
  }
  assert.deepEqual(report.errors,[]);
  assert.deepEqual(report.cases.filter(c=>c.issues.length).map(c=>[c.name,c.issues]),[]);
  report.passed=true;
 }finally{
  fs.writeFileSync(path.join(out,'reference.json'),JSON.stringify(report,null,2)+'\n');
  await browser.close();
 }
}
run().catch(error=>{console.error(error);process.exitCode=1});
