'use strict';
// SKILL_ENGINE=chromium|webkit SKILL_TEST_DIR=.build/... node tests/skill-layout.cjs [entry.html]
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {pathToFileURL}=require('node:url'),{createHash}=require('node:crypto');
const engine=process.env.SKILL_ENGINE||'webkit';
const browserType=require('playwright')[engine];
const build=path.resolve(__dirname,'..','.build');
const dir=path.resolve(process.env.SKILL_TEST_DIR||path.join(build,'plant-check',engine));
assert.ok(dir.startsWith(build+path.sep));
fs.mkdirSync(dir,{recursive:true});
const entry=path.join(dir,'skills.html');
const html=fs.readFileSync(process.argv[2]||path.join(__dirname,'..','萌芽保卫战.html'),'utf8');
const init='reset(profile.last,profile.deck);';
assert.equal(html.split(init).length,2);
function fixture(){
 // Advance the production simulation at fixed ticks, allowing exact input
 // checks one frame before impact, including on a slow CI host.
 scheduleGardenFrame=()=>{};
 let chargingHint=false;
 const write=label;
 label=(text,...args)=>{
  if(typeof text==='string'&&text.includes('再点技能取消'))chargingHint=true;
  write(text,...args);
 };
 const status=()=>{
  const p=manualCaster();
  return {panel,dialog:sheet.open,phase:game.phase,aiming:game.aiming,charging:p?.t??null,left:p?.windup.left??0,chargingHint,
   gold:game.gold,ticket:game.ticket,cd:game.skillCd,answered:game.answered,tip,speed,
   manual:game.fx.filter(f=>f.impact?.manual).length};
 };
 const step=n=>{for(let i=0;i<n;i++)tick(1/60);chargingHint=false;render();return status()};
 function prepare(){
  closePanel();Math.random=seeded(602);muted=true;profile.last=1;inGarden=true;
  reset(1);start();resize();render();return status();
 }
 function points(){
  resize();render();
  const bounds=view.getBoundingClientRect(),safe=gardenBounds.getBoundingClientRect();
  function center([x,y,w,h]){
   const left=bounds.left+(ox+x*scale)*bounds.width/view.width,top=bounds.top+(oy+y*scale)*bounds.height/view.height;
   const width=w*scale*bounds.width/view.width,height=h*scale*bounds.height/view.height;
   if(left<safe.left-1||top<safe.top-1||left+width>safe.right+1||top+height>safe.bottom+1)
    throw Error('target outside safe area');
   const p=[left+width/2,top+height/2];
   if(document.elementFromPoint(...p)!==view)throw Error('target blocked');
   return p;
  }
  const cell=(row,col)=>center([midX(col)-(vertical?224:0),midY(row)+fieldY(),0,0]);
  return {tool:center(sideRect('change')),sun:cell(1,0),empty:cell(4,0),pea:cell(0,2),shovel:center(shovelRect()),go:center(mainRect()),
   speed:center(toolRect(topIDs.indexOf('speed')))};
 }
 window.skills={status,prepare,step,points,
  pause(){pausePanel();return status()},
  load(){resumeGarden();return status()},
  resume(){closePanel();render();return status()},
  sweep(){
   const fail=[],types=new Set();
   for(const s of seeds){
    game.plants=[];game.foes=[];game.drops=[];game.fx=[];game.skillCd=0;game.ticket=1;
    const row=s.id%5,col=s.id%9,p=put(s.id,row,col,false);
    p.hp-=50;spawn(row,10,p.x+40);
    act('skill');
    const target={x:p.x-(vertical?224:0),y:p.y+fieldY()};
    act(buttonAt(target),target);
    if(panel||sheet.open||manualCaster()!==p)fail.push([s.id,'target']);
    for(let i=0;i<47;i++)skillStep(p,1/60);
    if(game.ticket!==1||game.fx.length)fail.push([s.id,'early']);
    skillStep(p,1/60);
    if(game.ticket||!game.fx.at(-1)?.impact?.manual||game.skillCd!==2)fail.push([s.id,'impact']);
    types.add(game.fx.at(-1)?.impact?.type);
   }
   return {fail,types:types.size,plants:seeds.length};
  },
  overlap(){const p=findPlant({row:1,col:0});game.drops[0].x=p.x;game.drops[0].y=p.y;render()},
  auto(){
   const p=findPlant({row:1,col:0});
   p.roll=0;skillStep(p,1/60,()=>0);
   return p.windup;
  },
  clearLane(){game.foes=game.foes.filter(e=>e.row!==0)},
  interrupt(){damagePlant(manualCaster(),999)},
  ice(){
   prepare();
   const target={x:midX(1)-(vertical?224:0),y:midY(2)+fieldY()};
   spawn(2,10,midX(6));act('skill');act(buttonAt(target),target);return step(52);
  }
 };
}
fs.writeFileSync(entry,html.replace(init,()=> '('+fixture.toString()+')();'+init));
const report={engine,sha256:createHash('sha256').update(html).digest('hex'),views:[],errors:[]};
async function run(){
 const browser=await browserType.launch(engine==='chromium'?{channel:'msedge'}:{});
 try{
  const page=await browser.newPage({isMobile:true,hasTouch:true,deviceScaleFactor:2});
  page.on('pageerror',e=>report.errors.push(e.message));
  const open=async()=>{
   await page.goto(pathToFileURL(entry).href);
   await page.waitForFunction(()=>window.skills&&document.querySelector('#sheet').open);
  };
  const get=(name,arg)=>page.evaluate(([name,arg])=>window.skills[name](arg),[name,arg]);
  const tap=async name=>{
   const points=await get('points');
   await page.touchscreen.tap(...points[name]);
   const s=await get('status');
   assert.ok(!s.panel&&!s.dialog&&!s.answered,JSON.stringify(s));
   return s;
  };
  const shot=async name=>page.screenshot({path:path.join(dir,name+'.png')});
  await open();
  for(const [width,height,x=0,top=0,bottom=0] of [
   [568,260,0,24,24],[568,260],[480,280,0,24,24],[568,280,0,24,24],[480,280,44,0,21],
   [568,280,32,0,24],[640,320,0,24,24],[480,480],[480,280],[568,320],[640,360],
   [812,375,44,0,21],[844,390,47,0,21],[915,412,32,0,24],[1024,600],[1200,720],
   [320,480],[320,568],[360,640,0,24,24],[390,844,0,47,34],[768,1024]
  ]){
   await page.setViewportSize({width,height});
   await page.evaluate(([x,t,b])=>{
    const root=document.documentElement.style;
    for(const [side,v] of Object.entries({left:x,right:x,top:t,bottom:b}))root.setProperty('--safe-'+side,v+'px');
   },[x,top,bottom]);
   const start=await get('prepare');
   assert.equal(start.ticket,1);
   assert.equal((await tap('sun')).charging,null);
   assert.ok((await tap('tool')).aiming);
   if(width===844||width===390)await shot('aim-'+width);
   assert.equal((await tap('empty')).aiming,false);
   assert.ok((await tap('tool')).aiming);
   await get('overlap');
   const charge=await tap('sun');
   assert.equal(charge.charging,0);assert.equal(charge.gold,start.gold);
   const halfway=await get('step',24);
   assert.ok(Math.abs(halfway.left-.4)<1e-8);
   if(width===844||width===390)await shot('charge-'+width);
   const before=await get('step',23);
   assert.equal(before.ticket,1);assert.equal(before.gold,start.gold);assert.equal(before.manual,0);
   const hit=await get('step',1);
   assert.equal(hit.ticket,0);assert.equal(hit.gold,start.gold+50);assert.equal(hit.manual,1);
   assert.equal(hit.cd,2);assert.equal((await tap('tool')).aiming,false);
   if(width===844||width===390){
    await get('step',6);await shot('impact-'+width);
    assert.equal((await get('ice')).manual,1);await shot('ice-'+width);
   }
   report.views.push({width,height,x,top,bottom,charge:charge.left,before:before.left,damageFrames:48});
  }
  await get('step',121);
  const empty=await tap('tool');
  assert.ok(!empty.aiming&&!empty.cd&&!empty.ticket&&empty.tip.includes('随机题'));
  await get('prepare');await tap('tool');await tap('sun');
  const underway=await get('step',26);
  for(const plant of ['sun','pea']){
   const repeated=await tap(plant);
   assert.equal(repeated.charging,0);assert.equal(repeated.left,underway.left);
   assert.equal(repeated.ticket,1);assert.equal(repeated.manual,0);
  }
  const canceled=await tap('tool');
  assert.equal(canceled.charging,null);assert.equal(canceled.ticket,1);
  const afterCancel=await get('step',48);
  assert.equal(afterCancel.manual,0);assert.equal(afterCancel.gold,underway.gold);
  await tap('tool');await tap('sun');await tap('shovel');
  const removed=await tap('sun');
  assert.equal(removed.charging,null);assert.equal(removed.ticket,1);
  await get('prepare');await tap('tool');await tap('sun');
  const pending=await get('step',21);
  await get('pause');assert.equal((await get('step',90)).left,pending.left);
  await page.reload();
  await page.waitForFunction(()=>window.skills&&document.querySelector('#sheet').open);
  const restored=await get('load');
  assert.equal(restored.panel,'pause');assert.equal(restored.left,pending.left);
  await get('resume');
  const resumed=await get('step',26);
  assert.equal(resumed.ticket,1);assert.equal(resumed.chargingHint,true);
  const fired=await get('step',1);assert.equal(fired.ticket,0);assert.equal(fired.gold,pending.gold+50);
  // Taking over an automatic charge starts a new 0.8 s count. Switch
  // speed while it runs, then test recovery at 2x and a single debit.
  const ready=await get('prepare');
  assert.deepEqual(await get('auto'),{left:.8,manual:false});
  await get('step',39);await tap('tool');
  assert.equal((await tap('sun')).left,.8);
  await get('step',18);assert.equal((await tap('speed')).speed,2);
  const delayed=await get('step',59);
  assert.equal(delayed.manual,0);assert.equal(delayed.gold,ready.gold);
  assert.equal(delayed.chargingHint,true,'speeding up must preserve the cancel prompt until release');
  const released=await get('step',1);
  assert.equal(released.ticket,0);assert.equal(released.gold,ready.gold+50);
  assert.equal(released.manual,1);
  assert.ok((await get('step',239)).cd>0);
  assert.equal((await get('step',1)).cd,0);
  await get('prepare');await tap('speed');await tap('tool');await tap('sun');
  await get('step',24);
  assert.equal((await tap('speed')).speed,1);
  const slowed=await get('step',36);
  assert.equal(slowed.manual,1);
  assert.equal(slowed.chargingHint,false,'slowing down must remove the cancel prompt at release');
  // Restart from the actual pause menu with one tick left, then let the
  // replacement battle run well past the discarded charge's deadline.
  await get('prepare');await tap('tool');await tap('sun');await get('step',47);
  await get('pause');
  await page.getByRole('button',{name:'重新开始',exact:true}).tap();
  await page.locator('[data-deploy]').tap();
  const fresh=await get('status');
  assert.equal(fresh.phase,'ready');assert.equal(fresh.charging,null);assert.equal(fresh.ticket,0);
  await tap('go');
  const restart=await get('step',60);
  assert.equal(restart.phase,'play');assert.equal(restart.ticket,0);
  assert.equal(restart.manual,0);assert.equal(restart.gold,fresh.gold);
  assert.equal(restart.chargingHint,false);
  await get('prepare');await tap('tool');await tap('pea');await get('step',47);
  await get('clearLane');
  const missed=await get('step',1);
  assert.equal(missed.ticket,1);assert.equal(missed.cd,0);assert.equal(missed.charging,null);
  assert.ok(missed.tip.includes('没有有效目标'));
  await tap('tool');await tap('sun');await get('step',47);await get('interrupt');
  const lost=await get('step',1);
  assert.equal(lost.ticket,1);assert.equal(lost.cd,0);assert.equal(lost.charging,null);
  assert.ok(lost.tip.includes('蓄力中断'));
  await get('prepare');
  report.sweep=await get('sweep');assert.deepEqual(report.sweep,{fail:[],types:7,plants:58});
  assert.deepEqual(report.errors,[]);
  report.checks=['zero energy','repeat tap','cancel','shovel','pause','reload','single settlement',
   'manual override','speed change','charge prompt','recovery','restart','target lost','caster lost'];
  console.log(engine,report.sha256,report.views.length,'layouts, 58 plants, 7 effects,',report.checks.join(', '));
 }finally{
  fs.writeFileSync(path.join(dir,'report.json'),JSON.stringify(report,null,2));
  await browser.close();
 }
}
run().catch(e=>{console.error(e);process.exitCode=1});
