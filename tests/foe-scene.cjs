// node tests/foe-scene.cjs chromium|webkit entry.html .build/output
// Run every combat tick and the real level 50 spawn queue. Only the starting
// formation, quiz preference, random sequence and clock are controlled in an isolated copy.
// After the win, exercise all 50 enemy types in separate one-enemy fixtures.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto'),{pathToFileURL}=require('node:url');
const root=path.resolve(__dirname,'..'),[kind,file,folder]=process.argv.slice(2);
const out=path.resolve(folder),sha=data=>createHash('sha256').update(data).digest('hex');
assert.ok(['chromium','webkit'].includes(kind)&&out.startsWith(path.join(root,'.build')+path.sep));
fs.mkdirSync(out,{recursive:true});
process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.join(root,'.build/webkit-check/browsers');
const pw=require(require.resolve('playwright',{paths:[path.join(root,'.build/webkit-check'),root]}));
const html=fs.readFileSync(file,'utf8'),marker='reset(profile.last,profile.deck);';
assert.equal(html.split(marker).length,2);

function init(native){
 // Use the real manual-only setting so all four waves can run uninterrupted.
 localStorage.setItem('sprout.garden.settings.v1',JSON.stringify({frequency:0}));
 localStorage.setItem('sprout.garden.v2',JSON.stringify({
  best:Array(49).fill(3),open:50,last:50,musicMuted:true,muted:true,sfxVolume:.08,deck:[1,5,7,14,8]
 }));
 if(native)window.addEventListener('load',()=>{
  PIXI.CanvasRenderer.prototype.init=async()=>{throw Error('Simulated init failure')};
 },{once:true});
}

function observe(){
 scheduleGardenFrame=()=>{};
 Math.random=seeded(9352);
 let measuring=null,frames=0,warningPasses=0,watch=false,trial=null;
 const timings=[],lights={motes:0,flashes:0};
 const events=[],synthesis=[],poses={sprite:0,vector:0},waves=[],boss=()=>game.foes.find(e=>e.t===49);
 const frame=()=>Math.round(game.time*60);
 if(gardenRenderer){
  const paint=gardenRenderer.render;
  gardenRenderer.render=function(stage,...args){
   if(stage.label==='garden'){
    frames++;
    const layer=stage.getChildByLabel('garden-lights');
    if(layer?.visible){
     lights.motes=Math.max(lights.motes,layer.getChildByLabel('motes').particleChildren.length);
     lights.flashes=Math.max(lights.flashes,layer.children.filter(s=>s.visible&&s.label==='impact').length);
    }
   }
   return paint.call(this,stage,...args);
  };
 }
 const play=engine.audio.play,synth=foeSkillSound,pose=foeSkillPerformance.pose;
 engine.audio.play=name=>{
  if(trial&&name.startsWith('foe:'))trial.events.push({frame:frame(),name});
  if(watch&&name.startsWith('foe:49:'))events.push({frame:frame(),phase:name.split(':')[2]});
  return play(name);
 };
 foeSkillSound=function(id,phase,...args){
  const before=audioState.effects.size,ok=synth(id,phase,...args);
  if(trial)trial.synthesis.push({frame:frame(),name:'foe:'+id+':'+phase,ok,nodes:audioState.effects.size-before});
  if(watch&&+id===49)synthesis.push({frame:frame(),phase,ok,nodes:audioState.effects.size-before});
  return ok;
 };
 foeSkillPerformance.pose=function(e,pivot){
  if(!e.tell)return pose(e,pivot);
  const before=c.getTransform();
  pose(e,pivot);
  if(before.b!==c.getTransform().b){
   poses[pivot?'vector':'sprite']++;
   if(trial&&e.t===trial.id)trial.pose=pivot?'vector':'sprite';
   if(measuring&&e.t===49)measuring.bossMoved=true;
  }
 };
 const fill=screenCtx.fillText;
 screenCtx.fillText=function(text,x,y,...rest){
  if(measuring&&typeof text==='string'){
   const p=this.getTransform().transformPoint({x,y});
   if(p.x>=0&&p.x<view.width&&p.y>=0&&p.y<view.height)measuring.labels.push(text);
  }
  return fill.call(this,text,x,y,...rest);
 };
 // Verify actual framebuffer mutations as these two layers draw. Coordinates
 // are bitmap pixels, so the same bounds also catch stale projection on turn.
 for(const name of ['warnings','strike']){
  const original=foeSkillFX[name];
  foeSkillFX[name]=function(actor,...args){
   if(name==='warnings')warningPasses++;
   if(!measuring||name==='strike'&&actor.t!==(trial?.id??49))return original(actor,...args);
   const pixels=()=>screenCtx.getImageData(0,0,view.width,view.height).data;
   const before=pixels();
   original(actor,...args);
   const after=pixels(),{left,top,right,bottom}=measuring.bounds;
   let changed=0,leak=0;
   for(let i=0;i<before.length;i+=4){
    if(before[i]===after[i]&&before[i+1]===after[i+1]&&before[i+2]===after[i+2])continue;
    const x=i/4%view.width,y=Math.floor(i/4/view.width);
    changed++;
    if(x<left||x>=right||y<top||y>=bottom)leak++;
   }
   measuring[name].push({changed,leak,ground:!!actor.ground,secondary:!!(actor.bite||actor.distance||actor.ground)});
  };
 }
 async function until(done){
  while(game.phase==='play'&&!panel&&!done()&&game.time<300){
   // Fixed interval across both late waves, independent of elapsed CPU time.
   // Yield after each draw so fast-forward doesn't fill the graphics queue.
   // Synchronous timings exclude screenshots, display sync and audible audio.
   const timed=game.wave>=3&&!watch&&(frame()+1)%30===0,start=timed?performance.now():0;
   tick(1/60);
   if(waves.at(-1)!==game.wave)waves.push(game.wave);
   if(timed&&game.phase==='play'&&!panel){
    const paint=performance.now(),passes=warningPasses,pixi=frames;
    render();
    const end=performance.now();
    timings.push({frame:frame(),wave:game.wave,foes:game.foes.length,shots:game.shots.length,
     effects:game.fx.length,tells:game.foes.filter(e=>e.tell).length,
     warningPasses:warningPasses-passes,pixiFrames:frames-pixi,
     tickMs:paint-start,drawMs:end-paint,totalMs:end-start});
   }else if(frame()%60===0)render();
   else continue;
   await new Promise(requestAnimationFrame);
  }
  if(!done())throw Error(JSON.stringify({time:game.time,panel,phase:game.phase,boss:boss()}));
 }
 function progress(){
  const e=boss();
  return {time:game.time,frame:frame(),level:game.level.id,wave:game.wave,kills:game.kills,total:game.total,
   hp:e?.hp,maxHp:e?.maxHp,tell:e?.tell,haste:e?.haste,front:game.plants.filter(p=>p.t===8).map(p=>p.hp),
   phase:game.phase,panel,renderer:gardenRenderer?'pixi':'native',webAudio:audioState?.ctx.state||null};
 }
 window.scene={
  deploy(){
   if(game.phase!=='ready'||game.level.id!==50)throw Error('Unexpected level');
   if(game.rules?.config.frequency!==0||game.rules.config.difficulty!=='normal')throw Error('Unexpected campaign settings');
   game.plants=[];
   for(let row=0;row<ROWS;row++)game.deck.forEach((id,col)=>put(id,row,col,false));
   render();
  },
  async advance(){
   if(game.phase!=='play')throw Error('Not playing');
   // Wait for the second nova. Its caster is fully on the board. Mute the
   // fast-forwarded ticks so thousands of events cannot saturate Web Audio.
   await until(()=>boss()?.x<R-CW&&boss().skillTime<=1.4);
   watch=true;
   return progress();
  },
  async step(phase){
   if(phase==='charge')await until(()=>boss()?.tell?.q>.45);
   if(phase==='release')await until(()=>boss()?.tell?.released);
   if(phase==='hit')await until(()=>game.fx.some(f=>f.kind==='foeStrike'&&f.t===49&&f.ground));
   return progress();
  },
  progress,
  sample(){
   const offset=vertical?-224:0;
   const bounds={left:Math.floor(ox+(L+offset)*scale),right:Math.ceil(ox+(R+offset)*scale),
    top:Math.floor(oy+(T+fieldY())*scale),bottom:Math.ceil(oy+(B+fieldY())*scale)};
   const sample=measuring={...progress(),bounds,width:view.width,height:view.height,
    labels:[],warnings:[],strike:[],bossMoved:false,controls:{}};
   const start=frames,passes=warningPasses;
   render();measuring=null;
   sample.pixiFrames=frames-start;sample.warningPasses=warningPasses-passes;
   for(const [name,rect] of Object.entries({map:navRect('map'),school:navRect('school'),
     ultimate:navRect('ultimate'),atlas:sideRect('atlas'),skill:sideRect('change'),pause:toolRect(3)})){
    const [x,y,w,h]=rect,p={x:x+w/2,y:y+h/2};
    const b=view.getBoundingClientRect();
    const clientX=b.left+(p.x*scale+ox)*b.width/view.width,clientY=b.top+(p.y*scale+oy)*b.height/view.height;
    sample.controls[name]=buttonAt(locate({clientX,clientY}));
    if(name==='pause')sample.pause=[clientX,clientY];
   }
   return sample;
  },
  async finish(){
   watch=false;
   await until(()=>game.phase==='won');
   return {...progress(),events,synthesis,frames,warningPasses,waves,poses,settled:game.settled,lights,timings,
    dispatched:game.index,scheduled:game.queue.length,title:sheet.querySelector('h1').textContent};
  },
  async catalog(){
   // Keep the completed level and its timings independent of this diagnostic.
   // Use tick() and the whole packaged render pass, including the actual HUD.
   const rows=[];
   for(const {id,name,rank} of foeStats){
    Math.random=seeded(350+id);
    reset(50);
    GameSettingsCampaign.prepare(GameSettings.load().settings);
    Object.assign(game,{phase:'play',queue:[],total:1,foes:[],plants:[],drops:[],gold:500});
    trial={id,name,events:[],synthesis:[],pose:null,webAudio:audioState?.ctx.state||null};
    const sign=foeSigns[id],wall=put(3,2,2),enemy=spawn(2,id,wall.x+(sign.melee?50:430));
    if(rank){
     // A warning tip can intentionally occupy this strip during an attack.
     // Verify the ordinary name and health strip before triggering that tip.
     const {labels}=window.scene.sample();
     trial.bossHud=labels.includes(name+' · 第 3 行')&&labels.includes(enemy.hp+' / '+enemy.maxHp);
    }
    // Passive guards see the regular plant's shot. Injury is what triggers
    // rage and mend. No tell, sound, strike or damage event is injected.
    if(sign.passive)put(2,2,0);
    if(sign.kind==='fire'||sign.kind==='rage')hurt(enemy,Math.ceil(enemy.maxHp/2));
    if(sign.kind==='mend')hurt(enemy,100);
    for(let i=0;i<300;i++){
     tick(1/60);
     const charging=enemy.tell?.q>=.35&&!trial.charge;
     const hit=game.fx.some(f=>f.kind==='foeStrike'&&f.t===id&&!f.bite&&!f.distance&&!f.ground);
     if(!charging&&!hit)continue;
     const sample=window.scene.sample();
     trial[hit?'hit':'charge']={frame:sample.frame,warningPasses:sample.warningPasses,
      pixiFrames:sample.pixiFrames,warnings:sample.warnings,strike:sample.strike,
      hud:['技能答题','必杀答题','击退 0 / 1'].every(t=>sample.labels.includes(t)),
      controls:Object.entries(sample.controls).every(([key,value])=>key===value),
      bossHud:rank&&!tipLeft?sample.labels.includes(name+' · 第 3 行')&&
       sample.labels.includes(enemy.hp+' / '+enemy.maxHp):null};
     await new Promise(requestAnimationFrame);
     if(hit)break;
    }
    rows.push(trial);
    trial=null;
    // Cut any still sounding tails from this time-compressed fixture, so
    // subsequent casts aren't measured through the crowd load limiter.
    engine.audio.configure({sfxMuted:true});applyAudioSettings();
   }
   return rows;
  }
 };
}

function verifyCatalog(rows,native){
 const kinds={sprite:0,vector:0};
 assert.deepEqual(rows.map(r=>r.id),Array.from({length:50},(_,i)=>i));
 assert.equal(rows.filter(r=>r.bossHud).length,20);
 for(const row of rows){
  const {id,name,charge,hit,events,synthesis,pose}=row;
  assert.ok(charge&&hit&&Object.hasOwn(kinds,pose),name+' missing pose or phase');
  kinds[pose]++;
  assert.deepEqual(events.map(e=>e.name),['charge','release','hit'].map(s=>'foe:'+id+':'+s),name);
  assert.ok(events[0].frame<=charge.frame&&charge.frame<events[1].frame&&
   events[1].frame<hit.frame&&hit.frame===events[2].frame,name+' wrong phase timing');
  if(kind==='chromium'||row.webAudio==='running'){
   assert.deepEqual(synthesis.map(({frame,name})=>({frame,name})),events,name+' mixer routing');
   assert.ok(synthesis.every(e=>e.ok&&e.nodes===3),name+' incomplete audio');
  }
  for(const sample of [charge,hit]){
   assert.ok(sample.hud&&sample.controls&&sample.bossHud!==false,name+' HUD');
   assert.equal(sample.pixiFrames,Number(!native),name);
   assert.equal(sample.warningPasses,1,name);
   for(const change of [...sample.warnings,...sample.strike])assert.equal(change.leak,0,name);
  }
  assert.ok(charge.warnings[0].changed>100&&hit.strike.some(s=>!s.secondary&&s.changed>100),name+' invisible effect');
 }
 assert.deepEqual(kinds,{sprite:8,vector:42});
}

function denseFrames(end,native){
 const q=(rows,key,fraction)=>+rows.map(r=>r[key]).sort((a,b)=>a-b)[Math.ceil(fraction*rows.length)-1].toFixed(3);
 return [3,4].map(wave=>{
  const rows=end.timings.filter(s=>s.wave===wave);
  assert.ok(rows.length>=60&&rows.some(s=>s.tells>0)&&rows.some(s=>s.shots>0));
  assert.ok(rows.every(s=>s.pixiFrames===Number(!native)&&s.warningPasses===1&&s.totalMs>=0));
  // Rank by actual actors, then projectiles and live VFX. Never select by timing.
  const dense=rows.sort((a,b)=>b.foes-a.foes||b.shots-a.shots||b.effects-a.effects).slice(0,36);
  return {wave,samples:rows.length,dense:dense.length,foes:[dense.at(-1).foes,dense[0].foes],
   maxShots:q(dense,'shots',1),maxEffects:q(dense,'effects',1),tickP95Ms:q(dense,'tickMs',.95),
   drawP95Ms:q(dense,'drawMs',.95),p50Ms:q(dense,'totalMs',.5),p95Ms:q(dense,'totalMs',.95)};
 });
}

const entry=path.join(out,'scene.html');
fs.writeFileSync(entry,html.replace(marker,()=>'('+observe.toString()+')();'+marker));
async function play(browser,native,record){
 const page=await browser.newPage({viewport:{width:844,height:390},deviceScaleFactor:2,offline:true});
 page.on('pageerror',e=>record.errors.push(e.message));
 page.on('request',r=>{if(/^https?:/.test(r.url()))record.remote.push(new URL(r.url()).host)});
 page.on('console',m=>{if(m.text().includes('PixiJS 初始化失败'))record.fallbacks++});
 const run=(key,arg)=>page.evaluate(([key,arg])=>window.scene[key](arg),[key,arg]);
 const capture=async(name,portrait)=>{
  const width=portrait?390:844,height=portrait?844:390;
  await page.setViewportSize({width,height});
  await page.waitForFunction(([w,h])=>{
   const canvas=document.querySelector('#game');
   return canvas.width===w&&canvas.height===h;
  },[width*2,height*2]);
  const row=await run('sample');
  row.image=record.mode+'-'+name+'.png';record.samples.push(row);
  await page.screenshot({path:path.join(out,row.image)});
  assert.equal(row.renderer,record.mode);assert.equal(row.pixiFrames,Number(!native));
  assert.equal(row.warningPasses,1);
  assert.ok(row.labels.some(t=>t.startsWith('星渊王 · 第 '))&&row.labels.includes(row.hp+' / '+row.maxHp));
  for(const label of ['第 4 / 4 波','最后一波','击退 '+row.kills+' / '+row.total,'技能答题','必杀答题'])
   assert.ok(row.labels.includes(label),label);
  for(const [name,found] of Object.entries(row.controls))assert.equal(found,name);
  for(const change of [...row.warnings,...row.strike])assert.equal(change.leak,0);
  if(row.tell)assert.ok(row.bossMoved&&row.warnings[0].changed>100);
  else{
   assert.equal(row.strike.filter(s=>s.ground&&s.changed>0).length,5);
   assert.ok(row.strike.some(s=>!s.ground&&s.changed>100));
  }
  return row;
 };
 try{
  await page.addInitScript(init,native);
  await page.goto(pathToFileURL(entry).href);
  await page.locator('.menu-item.green').click();
  await page.locator('[data-deploy]').click();
  await run('deploy');await page.keyboard.press('Space');
  record.before=await run('advance');
  await page.keyboard.press('m');
  if(kind==='chromium')await page.waitForFunction(()=>window.scene.progress().webAudio==='running');
  await run('step','charge');
  const first=await capture('charge-wide',false),turn=await capture('charge-tall',true);
  assert.deepEqual(turn.tell,first.tell);assert.equal(turn.frame,first.frame);
  await page.mouse.click(...turn.pause);
  const paused=record.paused=await run('progress');
  assert.equal(paused.panel,'pause');assert.deepEqual(paused.tell,turn.tell);
  await page.getByRole('button',{name:'继续游戏',exact:true}).click();
  await run('step','release');
  const release=await capture('release-tall',true);
  assert.ok(release.tell.released&&!first.tell.released);
  await run('step','hit');
  const hit=await capture('hit-tall',true),back=await capture('hit-wide',false);
  assert.equal(hit.frame,back.frame);assert.ok(hit.haste>0);
  assert.equal(release.front.length,5);
  assert.deepEqual(hit.front,release.front.map(hp=>hp-68));
  await page.keyboard.press('m');
  const end=record.end=await run('finish');
  await page.screenshot({path:path.join(out,record.mode+'-result.png')});
  assert.deepEqual(end.waves,[1,2,3,4]);assert.equal(end.kills,end.total);
  assert.equal(end.scheduled,end.dispatched);assert.equal(end.title,'五十关全胜！');
  assert.ok(end.settled&&end.poses.vector&&end.poses.sprite);
  if(native)assert.deepEqual(end.lights,{motes:0,flashes:0});
  else assert.ok(end.lights.motes>0&&end.lights.flashes>0);
  record.dense=denseFrames(end,native);
  console.log('LATE WAVES',kind,record.mode,record.dense);
  assert.deepEqual(end.events.map(e=>e.phase),['charge','release','hit']);
  assert.ok(end.events[0].frame<first.frame&&end.events[1].frame===release.frame&&end.events[2].frame===hit.frame);
  if(kind==='chromium'||first.webAudio==='running'){
   assert.deepEqual(end.synthesis.map(({frame,phase})=>({frame,phase})),end.events);
   assert.ok(end.synthesis.every(s=>s.ok&&s.nodes>0));
  }
  await page.getByRole('button',{name:'再试一次',exact:true}).click();
  await page.locator('[data-deploy]').click();
  await page.keyboard.press('m');
  if(kind==='chromium')await page.waitForFunction(()=>window.scene.progress().webAudio==='running');
  record.catalog=await run('catalog');
  verifyCatalog(record.catalog,native);
  console.log('CATALOG',kind,record.mode,record.catalog.length,'foes',
   record.catalog.reduce((n,t)=>n+t.events.length,0),'events',
   record.catalog.reduce((n,t)=>n+t.synthesis.length,0),'synth calls');
  assert.equal(record.fallbacks,Number(native));assert.deepEqual(record.errors,[]);assert.deepEqual(record.remote,[]);
  console.log('PASS',kind,record.mode,end.kills,'kills',end.poses,'poses',end.events,first.webAudio,end.synthesis);
 }catch(error){console.error(record.errors,record.samples.at(-1),record.end?.lights);throw error}
 finally{await page.close()}
}
async function main(){
 const browser=await pw[kind].launch(kind==='chromium'?{channel:'msedge'}:{});
 const report={kind,version:browser.version(),sha256:sha(html),fixtureSha256:sha(fs.readFileSync(entry)),runs:[]};
 try{
  for(const mode of ['pixi','native']){
   const run={mode,errors:[],remote:[],fallbacks:0,samples:[]};
   report.runs.push(run);await play(browser,mode==='native',run);
  }
  const outcome=({samples,end,catalog})=>({
   samples:samples.map(({frame,hp,front,tell,controls})=>({frame,hp,front,tell,controls})),
   events:end.events,kills:end.kills,time:end.time,casts:catalog.map(t=>t.events)
  });
  assert.deepEqual(outcome(report.runs[0]),outcome(report.runs[1]),'renderer changed combat results');
  assert.equal(sha(fs.readFileSync(file)),report.sha256);
  report.passed=true;
 }finally{
  fs.writeFileSync(path.join(out,'scene.json'),JSON.stringify(report,null,2)+'\n');
  await browser.close();
 }
}
main().catch(error=>{console.error(error);process.exitCode=1});
