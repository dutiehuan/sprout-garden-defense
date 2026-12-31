// node tests/plant-visibility.cjs chromium|webkit extracted.html .build/out [previous.html]
// A/B the same frozen frame, changing ONLY the drawing of the action in
// question. The transparent target measures coverage and alpha. The second
// check reads back the actual lawn, including sprites, lighting and HUD.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto'),{pathToFileURL}=require('node:url');
const basicCase=require('./plant-visibility-fixture.cjs');
const [kind,input,folder,previous]=process.argv.slice(2);
const root=path.resolve(__dirname,'..'),out=path.resolve(folder);
assert.ok(['chromium','webkit'].includes(kind)&&out.startsWith(path.join(root,'.build')+path.sep));
process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.join(root,'.build/webkit-check/browsers');
const pw=require(require.resolve('playwright',{paths:[path.join(root,'.build/webkit-check'),root]}));
const hash=b=>createHash('sha256').update(b).digest('hex');
const marker='reset(profile.last,profile.deck);';

function install(){
 scheduleGardenFrame=()=>{};
 const tmp=document.createElement('canvas');
 tmp.width=1440;tmp.height=864;
 const pen=tmp.getContext('2d',{willReadFrequently:true});
 pen.lineJoin=pen.lineCap='round';
 const page=()=>view.toDataURL('image/png').split(',')[1];
 function check(test,msg){if(!test)throw Error(msg)}
 function setup(){
  closePanel();Math.random=seeded(356);inGarden=true;muted=true;
  reset(1);resize();ambient=0;pointer={x:-1,y:-1};render();
  return {renderer:gardenRenderer?PIXI.VERSION:'native',ratio,scale,vertical};
 }
 // Measure the ink at game resolution. Drop text so a label by itself can
 // never rescue an invisible delivery or a missing hit.
 function ink(draw){
  const saved=c,write=label;
  try{
   c=pen;label=()=>{};
   pen.clearRect(0,0,1440,864);draw();
  }finally{c=saved;label=write}
  const width=R-L,height=B-T,rgba=pen.getImageData(L,T,width,height).data;
  let opaque=0,alpha=0,x0=width,x1=0,y0=height,y1=0;
  const lanes=[0,0,0,0,0];
  for(let k=3;k<rgba.length;k+=4){
   const a=rgba[k];
   if(a<160)continue;
   const i=k>>2,x=i%width,y=floor(i/width);
   lanes[floor(y/CH)]++;
   opaque++;alpha=max(alpha,a);x0=min(x0,x);x1=max(x1,x);y0=min(y0,y);y1=max(y1,y);
  }
  return {opaque,alpha,width:x1-x0+1,height:y1-y0+1,lanes};
 }
 function bounds(x,y,w,h){
  const px=ox+(vertical?-224*scale:0),py=oy+fieldY()*scale;
  return [Math.round(px+x*scale),Math.round(py+y*scale),Math.round(w*scale),Math.round(h*scale)];
 }
 function delta(draw,region){
  const saved=drawFX;
  try{
   drawFX=()=>{};render();
   const a=screenCtx.getImageData(...region).data;
   drawFX=draw;render();
   const b=screenCtx.getImageData(...region).data;
   let changed=0;
   for(let i=0;i<a.length;i+=4)if(max(abs(a[i]-b[i]),abs(a[i+1]-b[i+1]),abs(a[i+2]-b[i+2]))>=48)changed++;
   return changed/(ratio*ratio);
  }finally{drawFX=saved}
 }
 function prove(draw,where,stage){
  const m=ink(draw);
  check(m.opaque>=90&&m.alpha>=200&&m.width>=12&&m.height>=10,
   where+' '+stage+' insufficient ink '+JSON.stringify(m));
  m.contrast=delta(draw,bounds(L,T,R-L,B-T));
  check(m.contrast>=9,where+' '+stage+' insufficient contrast '+JSON.stringify(m));
  return m;
 }
 function strip(){
  const tile=document.createElement('canvas');
  tile.width=4*380;tile.height=216;
  const ctx=tile.getContext('2d');
  return {
   take(i){ctx.drawImage(view,...bounds(midX(2)-CW,midY(2)-1.5*CH,5.3*CW,3*CH),i*380,0,380,216)},
   save(){return tile.toDataURL('image/png').split(',')[1]}
  };
 }
 function plant(id,save){
  const sheet=save&&strip(),s=seeds[id];
  function inspect({stage,entities,kind},pointBlank=false){
   const {fx,shots,drops}=game;
   // Isolate only the named entity, excluding enemy bites, flashes,
   // secondary sparks and all unrelated fire from the same volley.
   game.fx=fx.filter(f=>entities.includes(f));
   game.shots=shots.filter(b=>entities.includes(b));
   game.drops=drops.filter(d=>entities.includes(d));
   try{
    const m=prove(drawFX,s.name,stage);
    if(kind==='moonRing'||(kind==='scatter'&&['spread','impact','after'].includes(stage)))
     for(const row of [1,2,3])check(m.lanes[row]>=80,s.name+' '+stage+' absent lane '+row+' '+JSON.stringify(m));
    if(sheet&&!pointBlank&&(stage===(kind==='scatter'?'spread':'sustain')||stage==='after')){
     // Reassemble instant area and its contacts for the review strip.
     game.fx=fx;game.shots=shots;game.drops=drops;render();
     sheet.take(stage==='after'?1:0);
    }
    return m;
   }finally{game.fx=fx;game.shots=shots;game.drops=drops}
  }
  const baseline=basicCase(id,inspect);
  const close=s.shot?basicCase(id,event=>inspect(event,true),true):null;
  reset(1);game.phase='play';game.ticket=1;game.aiming=true;
  game.foes=[];game.plants=[];game.drops=[];game.shots=[];game.fx=[];
  const p=put(id,2,2,false);
  p.hp-=60;
  const rows=s.signature.scope==='band'||s.signature.scope==='near'?[1,2,3]:[2];
  for(const row of rows)spawn(row,0,p.x+CW);
  targetSkill(p);
  const signature={name:s.signature.name,flight:s.signature.flight};
  for(let f=1;f<=48;f++){
   skillStep(p,1/60);
   if(!signature.cast&&p.windup?.launched&&p.windup.left<=s.signature.duration*.56){
    signature.cast=prove(drawSkillFlights,s.name,'skill flight');
    if(id===12)for(const r of rows)check(signature.cast.lanes[r]>120,'月蚀 '+r);
    if(sheet)sheet.take(2);
   }
  }
  check(signature.cast&&game.ticket===0&&game.fx.some(f=>f.impact),s.name+' cast failed');
  engine.stepParticles(game.fx,.12,false);
  signature.impact=prove(()=>drawSkillImpacts(0),s.name,'skill impact');
  if(sheet){render();sheet.take(3)}
  return {baseline,close,signature,strip:sheet?sheet.save():null};
 }
 // Compare the old/new screens in the same scene, including three injured
 // enemies. Probe the space BETWEEN plant and target, not just enemy flashes.
 function moon(level,row=2,col=2,age=10){
  Math.random=seeded(356);reset(level,[1,2,3,4,6,10,12]);resize();
  game.phase='play';game.plants=[];game.drops=[];game.foes=[];game.fx=[];game.shots=[];
  const p=put(12,row,col,false);
  const enemies=[];
  for(let r=max(0,row-1);r<=min(4,row+1);r++){
   if(col<7)put(3,r,col+1,false).roll=99;
   enemies.push(spawn(r,0,min(foeEntryX,p.x+(r===row?3.65:2.95)*CW)));
  }
  p.timer=0;p.roll=99;
  plantStep(1/60,true);
  const frames=game.fx.map(f=>[f.kind,f.dur]);
  engine.stepParticles(game.fx,age/60,false);
  const zones=enemies.map(e=>delta(drawFX,bounds(p.x+40,midY(e.row)-36,min(1.95*CW,e.x-p.x-86),72)));
  const contacts=enemies.map(e=>delta(drawFX,bounds(e.x-36,midY(e.row)-41,72,78)));
  const img=page();
  return {level,row,col,age,zones,contacts,frames,shots:game.shots.length,
   hits:enemies.map(e=>[e.maxHp-e.hp,e.slow]),img};
 }
 window.visibility={setup,plant,moon};
}

async function run(){
 fs.mkdirSync(out,{recursive:true});
 const errors=[],remote=[],runs=[];
 const browser=await pw[kind].launch(kind==='chromium'?{channel:'msedge'}:{});
 const source=fs.readFileSync(input,'utf8');
 async function execute(file,legacy,width,height,reducedMotion,fallback=false){
  const html=fs.readFileSync(file,'utf8');
  assert.equal(html.split(marker).length,2);
  const dest=path.join(out,(legacy?'previous':fallback?'fallback':'probe')+'.html');
  let code=html.replace(marker,()=>basicCase.toString()+'\n('+install.toString()+')();\n'+marker);
  if(fallback)code=code.replace("const gardenRenderer=await loadGardenRenderer(document.getElementById('game'));","const gardenRenderer=null;");
  fs.writeFileSync(dest,code);
  const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:2,reducedMotion,hasTouch:true,offline:true});
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(/^https?:/.test(r.url()))remote.push(r.url())});
  await page.goto(pathToFileURL(dest).href);
  await page.waitForFunction(()=>!!window.visibility);
  const capture=await page.evaluate(()=>visibility.setup());
  assert.equal(capture.renderer,fallback?'native':'8.24.0');
  const row={legacy,width,height,reducedMotion,...capture,sha256:hash(html),moon:[],plants:[]};
  const key=(legacy?'previous':fallback?'fallback':'current')+'-'+width;
  for(const args of [[1,2,2,10],[50,2,2,22],[1,0,8,12],[50,4,1,8]]){
   const {img,...m}=await page.evaluate(a=>visibility.moon(...a),args);
   const filename=key+'-'+args.join('-')+'.png';
   fs.writeFileSync(path.join(out,filename),Buffer.from(img,'base64'));
   assert.ok(m.hits.every(([d,t])=>d===28&&t===2.6));
   assert.equal(m.shots,0);
   if(!legacy){
    assert.equal(m.frames.filter(([k])=>k==='moonRing').length,1);
    assert.equal(m.frames.filter(([k])=>k==='iceBloom').length,m.hits.length);
    assert.ok(m.contacts.every(n=>n>=25),JSON.stringify(m));
    assert.ok(m.zones.every(n=>n>=10),JSON.stringify(m));
   }
   row.moon.push({...m,filename});
  }
  if(!legacy)for(let id=0;id<58;id++){
   const {strip,...result}=await page.evaluate(a=>visibility.plant(...a),[id,width===390&&!fallback]);
   if(strip)fs.writeFileSync(path.join(out,'plant-'+id+'.png'),Buffer.from(strip,'base64'));
   row.plants.push(result);
  }
  await page.close();
  console.log(kind,key,'plants',row.plants.length,'moon gap',row.moon[0].zones);
  runs.push(row);
  fs.writeFileSync(path.join(out,'measurements.json'),JSON.stringify({sha256:hash(source),kind,errors,remote,runs},null,2));
 }
 try{
  if(previous)await execute(previous,true,390,844,'no-preference');
  await execute(input,false,390,844,'no-preference');
  await execute(input,false,844,390,'reduce');
  await execute(input,false,360,800,'reduce',true);
  assert.deepEqual(errors,[]);assert.deepEqual(remote,[]);
  for(const row of runs.filter(r=>!r.legacy)){
   assert.deepEqual(row.plants.map(r=>r.baseline.id),Array.from({length:58},(_,i)=>i));
   assert.equal(row.plants.filter(r=>r.close).length,36);
  }
  console.log('PASS',kind,hash(source));
 }finally{await browser.close()}
}
run().catch(err=>{console.error(err);process.exitCode=1});
