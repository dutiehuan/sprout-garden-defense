// node tests/combat-flights.cjs chromium|webkit entry.html .build/output
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto'),{pathToFileURL}=require('node:url');
const [kind,input,dir]=process.argv.slice(2),out=path.resolve(dir);
assert.ok(['chromium','webkit'].includes(kind)&&out.startsWith(path.resolve(__dirname,'../.build')+path.sep));
const source=fs.readFileSync(input,'utf8'),marker='reset(profile.last,profile.deck);';
assert.equal(source.split(marker).length,2);

function fixture(){
 scheduleGardenFrame=()=>{};
 window.combatProbe=()=>{
  closePanel();Math.random=seeded(350);reset(50);inGarden=true;resize();
  game.phase='play';game.drops=[];
  let frame=0,events=[];
  // Inspect the exact cue names and combat frames at the audio boundary.
  // The separate offline audio test checks the synthesized waveforms.
  engine.audio.play=cue=>events.push({frame,cue});
  const original=c,foes=[],plants=[];
  function surface(w,h){
   const tile=document.createElement('canvas');
   tile.width=w;tile.height=h;
   return tile.getContext('2d',{willReadFrequently:true});
  }
  const scratch=surface(1440,864),sheet=surface(1520,1450);
  sheet.fillStyle='#234e31';sheet.fillRect(0,0,1520,1450);
  sheet.font='bold 16px sans-serif';sheet.fillStyle='#fff4c0';
  const clear=()=>{
   game.foes=[];game.plants=[];game.fx=[];game.shots=[];game.gold=500;
   game.ticket=1;game.skillCd=0;events=[];frame=0;
  };
  function scan(x,y,w,h){
   const pixels=scratch.getImageData(x,y,w,h).data;
   let lit=0,leak=0,hash=2166136261;
   for(let i=3;i<pixels.length;i+=4)if(pixels[i]>5){
    const X=x+floor(i/4)%w,Y=y+floor(i/(4*w));
    lit++;
    hash=Math.imul(hash^i,16777619);
    for(let k=i-3;k<=i;k++)hash=Math.imul(hash^pixels[k],16777619);
    if(X<L||X>=R||Y<T||Y>=B||(Y-T)%CH>=101)leak++;
   }
   return {lit,leak,pixelHash:(hash>>>0).toString(16)};
  }
  for(const {id,name} of foeStats){
   clear();
   const sign=foeSigns[id],wall=put(3,2,2),e=spawn(2,id,wall.x+(sign.melee?50:430));
   if(sign.passive)fireSeed(put(2,2,0));
   if(sign.kind==='fire'||sign.kind==='rage')hurt(e,Math.ceil(e.maxHp/2));
   if(sign.kind==='mend')hurt(e,100);
   const x=id%5*304,y=floor(id/5)*145;
   sheet.fillText(id+' · '+name,x+10,y+20);
   let warning,strike;
   const snap=impact=>{
    c=scratch;c.clearRect(0,0,1440,864);
    // Align all casters, phases and camera positions for pixel comparisons.
    const actor={...e,x:900,tell:{q:.45,released:false}};
    if(impact){
     at(actor.x,midY(e.row));drawFoeStrike(impact,.36);end();
    }else drawFoeTell(actor);
    const bounds=[820,midY(e.row)-59,148,118],pixels=scan(300,120,1140,680);
    const X=x+4+(impact?148:0);
    sheet.drawImage(scratch.canvas,...bounds,X,y+24,148,118);
    c=original;
    return pixels;
   };
   for(frame=1;frame<=300;frame++){
    battleStep(1/60);
    if(!warning&&e.tell){warning=snap();render()}
    const f=game.fx.find(o=>o.kind==='foeStrike'&&o.t===id&&!o.bite&&!o.ground&&!o.distance);
    if(f){strike=snap(f);render();break}
   }
   foes.push({id,name,warning,strike,events:events.filter(o=>o.cue.startsWith('foe:'))});
  }
  for(const {id,name,signature} of seeds){
   clear();
   const p=put(id,2,3);
   spawn(2,10,p.x+120);
   p.hp-=70;game.aiming=true;
   targetSkill(p);
   let flight;
   for(frame=1;frame<=48;frame++){
    skillStep(p,1/60);
    if(!flight&&p.windup?.launched&&p.windup.left<signature.duration*.45){
     c=scratch;c.clearRect(0,0,1440,864);drawSkillFlights();
     flight=scan(300,120,1140,680);c=original;
     render();
    }
   }
   plants.push({id,name,delivery:signature.flight,flight,ticket:game.ticket,
    events:events.filter(o=>o.cue.startsWith('plant:'))});
   render();
  }
  // Use a starter's piercing skill so this also exercises the normal deck
  // and save checks without granting unlocks to the isolated browser profile.
  reset(profile.last,[1,2]);game.phase='play';clear();
  const ice=put(2,2,3),victim=spawn(2,10,ice.x+60);
  game.aiming=true;targetSkill(ice);
  for(frame=1;frame<=43;frame++)skillStep(ice,1/60);
  const marked=victim.waveId;
  checkpoint();
  if(!restoreBattle())throw Error('Mid-flight checkpoint rejected');
  const [restored]=game.foes,[caster]=game.plants;
  const pending=caster.windup.crossings.includes(restored.waveId)&&restored.waveId===marked;
  const late=spawn(2,10,restored.x);
  for(;frame<=48;frame++)skillStep(caster,1/60);
  const resume={pending,damage:restored.maxHp-restored.hp,lateDamage:late.maxHp-late.hp,
   frozen:restored.freeze,remaining:game.ticket,events};
  return {plants,foes,resume,sheet:sheet.canvas.toDataURL().split(',')[1]};
 };
}

async function main(){
 fs.mkdirSync(out,{recursive:true});
 const file=path.join(out,'combat.html'),errors=[];
 fs.writeFileSync(file,source.replace(marker,()=>'('+fixture.toString()+')();'+marker));
 const browser=await require('playwright')[kind].launch(kind==='chromium'?{channel:'msedge'}:{});
 try{
  const page=await browser.newPage({viewport:{width:844,height:390},deviceScaleFactor:2});
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(pathToFileURL(file).href);
  await page.waitForFunction(()=>typeof window.combatProbe==='function');
  const {plants,foes,resume,sheet}=await page.evaluate(()=>combatProbe());
  const sha256=createHash('sha256').update(source).digest('hex');
  fs.writeFileSync(path.join(out,'foes.png'),Buffer.from(sheet,'base64'));
  fs.writeFileSync(path.join(out,'checks.json'),JSON.stringify({kind,sha256,plants,foes,resume,errors},null,2));
  assert.deepEqual(errors,[]);assert.equal(foes.length,50);assert.equal(plants.length,58);
  for(const row of [...foes,...plants]){
   const msg=JSON.stringify(row),plant='delivery' in row;
   const family=plant?'plant':'foe';
   assert.deepEqual(row.events.map(e=>e.cue),['charge','release','hit'].map(s=>family+':'+row.id+':'+s),msg);
   const [a,b,c]=row.events.map(e=>e.frame);
   assert.ok(a<b&&b<c,msg);
   if(plant){
    assert.ok(row.flight?.lit>100&&row.flight.leak===0,msg);
    assert.equal(row.ticket,0,msg);assert.equal(c,48,msg);
   }else for(const phase of [row.warning,row.strike])assert.ok(phase?.lit>100&&phase.leak===0,msg);
  }
  for(const key of ['warning','strike'])
   assert.equal(new Set(foes.map(o=>o[key].pixelHash)).size,50,key+' must render 50 distinct samples');
  assert.deepEqual(resume,{pending:true,damage:55,lateDamage:0,frozen:3,remaining:0,events:[
   {frame:0,cue:'plant:2:charge'},{frame:33,cue:'plant:2:release'},{frame:48,cue:'plant:2:hit'}
  ]});
  console.log('PASS',kind,sha256,'50 distinct warnings and strikes, 58 skills,',new Set(plants.map(o=>o.delivery)).size,'delivery types');
 }finally{await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1});
