'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=['engine','canvas','roster','levels','abilities','units','battle','skill-panel']
 .map(name=>fs.readFileSync(path.join(__dirname,'../src/'+name+'.js'),'utf8')).join('\n');

// Only accept painted projectile cores, zone outlines and contact rings.
// Text, decorative sparkles, charge circles and glow cannot satisfy a check.
// Browser combat-flights and skill-impact-render separately verify rasterization.
function paintProbe(){
 const stack=[],marks=[];
 let x=0,y=0,z=1,ellipse;
 const noop=()=>{};
 function record(color,width,opacity){
  if(!ellipse||!/^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(color)||width<2)return;
  const alpha=opacity*(color.length===9?parseInt(color.slice(7),16)/255:1);
  marks.push({...ellipse,alpha,color});
 }
 return {
  globalAlpha:1,rect:noop,clip:noop,moveTo:noop,lineTo:noop,rotate:noop,
  strokeText:noop,fillText:noop,createRadialGradient:()=>({addColorStop:noop}),
  save(){stack.push([x,y,z,this.globalAlpha,this.strokeStyle,this.fillStyle,this.lineWidth])},
  restore(){[x,y,z,this.globalAlpha,this.strokeStyle,this.fillStyle,this.lineWidth]=stack.pop()},
  translate(dx,dy){x+=z*dx;y+=z*dy},
  scale(k){z*=k},
  beginPath(){ellipse=null},
  ellipse(dx,dy,a,b){ellipse={x:x+z*dx,y:y+z*dy,size:2*z*Math.min(a,b)}},
  fill(p){if(!p)record(this.fillStyle,Infinity,this.globalAlpha)},
  stroke(p){if(!p)record(this.strokeStyle,z*this.lineWidth,this.globalAlpha)},
  capture(draw){
   marks.length=0;draw();
   assert.equal(stack.length,0);
   return marks.slice();
  }
 };
}

const canvas=paintProbe(),element={getContext:()=>canvas},motion={matches:false};
const a=vm.runInNewContext(source+`
 function sound(){}
 Math.random=seeded(356);
 function begin(rate){
  reset(1);
  speed=rate;game.phase='play';game.plants=[];game.foes=[];game.drops=[];game.ticket=1;
 }
 function charge(id,row,manual){
  const p=put(id,row,3);
  p.hp-=60;
  if(manual){game.aiming=true;targetSkill(p)}
  else{p.roll=0;skillStep(p,1/60,()=>0)}
  return p;
 }
 ({get game(){return game},seeds,begin,charge,spawn,skillStep,midX,midY,L,R,ROWS,
   drawSkillFlights,drawHits:()=>drawSkillImpacts(0),
   step:()=>engine.stepParticles(game.fx,1/60,false)})
`,{document:{getElementById:()=>element,createElement:()=>element},Path2D:class{},reducedGardenMotion:motion});

function visible(mark){
 if(!(mark.size>=14&&mark.alpha>=.55&&mark.x>=a.L&&mark.x<a.R))return false;
 for(let row=0;row<a.ROWS;row++){
  const dy=mark.y-a.midY(row);
  if(dy>=-58&&dy<41)return true;
 }
 return false;
}
function exercise(seed,manual,reduced,rate){
 a.begin(rate);motion.matches=reduced;
 const {flight,fx,name,scope,duration}=seed.signature;
 const msg=[seed.id,name,manual,reduced,rate].join('/');
 const rows=scope==='band'||scope==='near'?[1,2,3]:scope==='field'?[0,1,2,3,4]:[2];
 const enemies=rows.map(row=>a.spawn(row,10,a.midX(4)));
 const p=a.charge(seed.id,2,manual);
 assert.equal(p.windup.manual,manual,msg);
 assert.ok(duration>=.2,msg);
 const frames=[];
 for(let frame=1;frame<=48;frame++){
  for(let j=0;j<rate;j++)a.skillStep(p,1/60);
  if(!p.windup?.launched)continue;
  const shot=canvas.capture(a.drawSkillFlights).filter(visible).filter(m=>{
   // A targeting ellipse or a dark outline alone is not a projectile.
   if(flight==='pulse'||flight==='bloom')return m.color!=='#283d56';
   return m.color!=='#26395d'&&m.alpha>=.8&&m.size>=15&&m.size<=29;
  });
  if(shot.length)frames.push({frame,shot});
 }
 assert.equal(p.windup,null,msg);
 assert.equal(a.game.ticket,manual?0:1,msg);
 assert.ok(frames.length>=10,msg+' visible frames '+frames.length);
 const shot=frames[Math.floor(frames.length/2)].shot;
 if(flight==='scatter')for(const row of rows){
  assert.ok(shot.some(m=>m.x>p.x&&m.y===a.midY(row)),msg+' lane '+row);
 }
 const casts=a.game.fx.filter(f=>f.impact);
 assert.equal(casts.length,1,msg);
 const [f]=casts,{impact}=f;
 assert.ok(f.life>=.42&&f.dur===f.life&&f.txt.includes(name),msg);
 assert.equal(impact.manual,manual,msg);
 const offensive=Boolean(fx.hit||fx.slow||fx.mark||fx.freeze||fx.push||fx.burn);
 assert.equal(impact.hits.length,offensive?rows.length:0,msg);
 if(offensive)for(const e of enemies){
  assert.ok(impact.hits.some(h=>h.row===e.row&&h.x===a.midX(4)),msg);
  if(fx.hit)assert.equal(e.maxHp-e.hp,fx.hit,msg);
  if(fx.slow)assert.equal(e.slow,fx.slow,msg);
  if(fx.mark)assert.equal(e.mark,fx.mark,msg);
  if(fx.freeze)assert.equal(e.freeze,fx.freeze,msg);
  if(fx.burn)assert.equal(e.burn,fx.burn,msg);
  if(fx.push)assert.equal(e.x,a.midX(4)+fx.push,msg);
 }
 if(fx.heal)assert.ok(p.hp>seed.hp-60,msg);
 if(fx.shield)assert.equal(p.shield,fx.shield,msg);
 if(fx.gold)assert.equal(a.game.harvest,fx.gold,msg);
 const contacts=[];
 for(let frame=0;frame<=12;frame++){
  if(frame)a.step();
  if(frame%6)continue;
  const rings=canvas.capture(a.drawHits).filter(visible);
  assert.ok(rings.some(m=>m.x===p.x&&m.y===p.y&&m.size>=50),msg+' caster '+frame);
  for(const hit of impact.hits){
   const ring=rings.find(m=>m.x===hit.x&&m.y===a.midY(hit.row)&&m.size>=30);
   assert.ok(ring,msg+' impact '+frame+' lane '+hit.row);
   contacts.push(ring);
  }
  if(!offensive)contacts.push(rings.find(m=>m.x===p.x&&m.y===p.y&&m.size>=50));
 }
 const minimum=(marks,key)=>+Math.min(...marks.map(m=>m[key])).toFixed(3);
 return {manual,reduced,rate,visibleFrames:frames.length,flightMarks:shot.length,
  flightSize:minimum(shot,'size'),flightAlpha:minimum(shot,'alpha'),life:f.dur,
  hitRows:Array.from(impact.hits,h=>h.row),impact:impact.type,
  impactSize:minimum(contacts,'size'),impactAlpha:minimum(contacts,'alpha')};
}

const report=[];
assert.equal(a.seeds.length,58);
for(const seed of a.seeds){
 const {id,name,signature}=seed;
 test('专属可见性 '+id+' '+name+' · '+signature.name,()=>{
  const samples=[];
  for(const manual of [true,false])for(const reduced of [false,true])for(const rate of [1,2]){
   samples.push(exercise(seed,manual,reduced,rate));
  }
  report.push({id,name,skill:signature.name,flight:signature.flight,scope:signature.scope,samples});
 });
}
test('五排同时自动施法，后两排仍有弹芯，每株和每个命中点均有反馈',()=>{
 a.begin(1);motion.matches=false;
 const plants=[];
 for(let row=0;row<5;row++){
  a.spawn(row,10,a.midX(6));
  plants.push(a.charge(20,row,false));
 }
 for(let i=1;i<=48;i++){
  for(const p of plants)a.skillStep(p,1/60);
  if(i===42){
   const shots=canvas.capture(a.drawSkillFlights).filter(visible);
   for(const p of plants)assert.ok(shots.some(m=>m.x>p.x&&m.y===p.y),'row '+p.row);
  }
 }
 for(let i=0;i<6;i++)a.step();
 const rings=canvas.capture(a.drawHits).filter(visible);
 for(const p of plants)assert.ok(rings.some(m=>m.x===p.x&&m.y===p.y&&m.size>=50),'row '+p.row);
 assert.equal(a.game.fx.filter(f=>f.impact?.hits.length).length,5);
});
test('58 株专属检测记录齐全',()=>{
 assert.equal(report.length,58);
 assert.deepEqual(report.map(s=>s.id),Array.from({length:58},(_,i)=>i));
 if(process.env.SIGNATURE_VISIBILITY_REPORT){
  fs.writeFileSync(process.env.SIGNATURE_VISIBILITY_REPORT,JSON.stringify(report,null,2)+'\n');
 }
});
