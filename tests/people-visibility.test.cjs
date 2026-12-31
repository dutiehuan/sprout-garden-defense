'use strict';
const assert=require('node:assert/strict'),test=require('node:test');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const src=['engine','people-battle','people-effects'].map(file=>
 fs.readFileSync(path.join(__dirname,'../src/'+file+'.js'),'utf8')).join('\n');
const {PeopleDefenseBattle:battle,peopleEffects}=vm.runInNewContext(src+'\n;({PeopleDefenseBattle,peopleEffects})',{
 window:{devicePixelRatio:2},matchMedia:()=>({matches:reduced}),sound(){},peopleScenery:()=>()=>{}
});
let reduced=false;
const results=[];
const box=(x,y,width,height)=>({getBoundingClientRect:()=>({
 left:x-width/2,right:x+width/2,top:y-height/2,bottom:y+height/2,width,height
})});

// Record painted radial cores (not creation of gradients, text or ambient
// particles). The source and the target have separate anchors on this canvas.
function field(count,width,height){
 const glows=[],labels=[],stack=[];
 const ctx=new Proxy({
  globalAlpha:1,
  clearRect(){glows.length=labels.length=0},
  save(){stack.push([this.globalAlpha,this.fillStyle])},
  restore(){[this.globalAlpha,this.fillStyle]=stack.pop()},
  createRadialGradient(){
   const stops={};
   return {stops,addColorStop(t,color){stops[t]=color}};
  },
  beginPath(){this.disc=null},
  arc(x,y,r){this.disc={x,y,r}},
  fill(){
   const stops=this.fillStyle?.stops;
   if(this.disc&&stops)glows.push({...this.disc,alpha:this.globalAlpha,core:stops[0],color:stops[.28]});
  },
  fillText(s){labels.push(s)}
 },{get:(target,k)=>k in target?target[k]:()=>{}});
 const floor=height*.42,hud=36;
 const zones=Array.from({length:count},(_,i)=>box((i+.5)*width/count,(floor+height)/2,width/count,height-floor));
 const plants=zones.map((_,i)=>({...box((i+.5)*width/count,floor-22,32,32),dataset:battle.plantFor(count,i)}));
 const bossX=width/2,bossY=(floor+hud)*.5;
 const nodes={
  '.pd-effects':{getContext:()=>ctx,clientWidth:width,clientHeight:height},
  '.pd-hud':box(bossX,hud/2,width,hud),'.people-boss-zone':box(bossX,floor/2,width,floor),
  '.people-boss-stage':box(bossX,bossY,70,60),'.people-boss-monster .pa-pulse':box(bossX,bossY,20,20),
  '.pd-warning':{textContent:''},'.pa-body':{animate:()=>({pause(){},cancel(){}})}
 };
 const fx=peopleEffects({querySelector:s=>nodes[s],querySelectorAll:s=>s==='.pa-plant'?plants:[]},zones);
 fx.resize();
 function sample(color,minRadius,minAlpha){
  fx.paint();
  assert.equal(glows.length,1);
  const [g]=glows;
  assert.equal(g.core,'#fff');
  assert.equal(g.color,color);
  assert.match(color,/^#[\da-f]{6}$/i);
  assert.ok(g.r>=minRadius&&g.alpha>=minAlpha&&g.alpha<=1);
  assert.ok(g.y>hud&&g.y<floor&&g.x>0&&g.x<width);
  return g;
 }
 return {fx,labels,plants,sample,bossX,bossY};
}

function verify(count,seat,skill,width,height){
 const sim=battle.create({playerCount:count,bossHp:9999,random:()=>0});
 sim.start();
 const right=()=>sim.answer(sim.getState().players[seat].question.answer,seat);
 const {fx,labels,plants,sample,bossX,bossY}=field(count,width,height);
 const plant=plants[seat].dataset;
 let duration,color,start=0;
 if(skill==='garden'){
  const caster=(seat+1)%count;
  assert.equal(sim.skill(caster),'aim');
  assert.equal(sim.target(caster,seat),true);
  duration=battle.channelTime;
  color=plant.color;
  fx.channel(caster,seat,duration);
  start=.512;
 }else{
  // Set up the streak on the real combat clock before attaching this shot.
  for(let i=0;i<({basic:0,nova:2,thunder:4})[skill];i++){right();sim.tick(.43)}
  const {shot,heal}=right();
  assert.equal(shot.skill?.id||'basic',skill);
  duration=shot.duration;
  color=shot.skill?.color||plant.color;
  fx.fire(seat,shot,heal);
 }
 const travel=duration-start;
 assert.ok(travel>=.25);
 const advance=dt=>{fx.step(dt);return sim.tick(dt)};
 if(start){
  assert.equal(advance(start/2).length,0);
  assert.equal(sample(color,24,.9).x,(seat+.5)*width/count);
  assert.equal(advance(start/2).length,0);
 }
 const min=skill==='basic'?15:22;
 const samples=[];
 for(let i=0;i<4;i++){
  samples.push(sample(color,min,.9));
  if(i<3)assert.equal(advance(travel/4).length,0);
 }
 assert.equal(samples[0].x,(seat+.5)*width/count);
 for(let i=1;i<samples.length;i++)assert.ok(samples[i].y<samples[i-1].y);
 const hits=advance(travel/4);
 assert.equal(hits.length,1);
 const [hit]=hits;
 assert.equal(hit.kind,'hit');
 assert.ok(hit.damage>0);
 if(start)assert.equal(hit.heal.player,seat);
 fx.react(hit);
 fx.step(.12);
 const impact=sample(color,35,.7);
 assert.equal(impact.x,bossX);assert.equal(impact.y,bossY);
 assert.ok(labels.some(s=>s.endsWith('−'+hit.damage)));
 fx.step(.12);
 sample(color,40,.45);
 results.push({count,seat,art:plant.art,skill,width,height,reduced,
  flightMs:Math.round(travel*1000),samples,impact,damage:hit.damage});
}

// Co-op has four fixed seat plants, independent of the campaign's 58 seeds.
for(const count of [2,3,4])test(count+' players: visible bolts, combos and ally channels on every seat',()=>{
 assert.equal(battle.plantSkills.length,4);
 for(const motion of [false,true]){
  reduced=motion;
  for(const [w,h] of [[568,320],[390,844]])for(let seat=0;seat<count;seat++){
   for(const skill of ['basic','nova','thunder','garden'])verify(count,seat,skill,w,h);
  }
 }
});
test.after(()=>{
 if(process.env.ARENA_VISIBILITY_REPORT&&results.length===144)
  fs.writeFileSync(process.env.ARENA_VISIBILITY_REPORT,JSON.stringify(results,null,2)+'\n');
});
