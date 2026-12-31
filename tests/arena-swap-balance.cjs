'use strict';

// Play real, independent first rounds, not a second implementation of damage.
// Only tap the public controls. Neither bot writes to the game or its clock.
const assert=require('node:assert/strict');
const {createLab}=require('./arena-swap-fixture.cjs');
const runs=Number(process.env.ARENA_SWAP_RUNS||6);
const first=Number(process.env.ARENA_SWAP_SEED||37001);
const group=process.env.ARENA_SWAP_GROUP||'';
assert.ok(Number.isSafeInteger(runs)&&runs>0&&Number.isSafeInteger(first));

// Cycle a planned sequence, banking energy for the next card. Never skip the
// expensive opener. The heavy deck has to pay the full price of its ruler.
const attacks={
 'early-spread':{cycle:[0,1,0,1,7],wide:true},
 'early-armor':{cycle:[7,1,0,1,0]},
 'all-rush':{cycle:[3,27,21,46,13]},
 'all-boss':{cycle:[49,32,47,38,7]}
};
const defences={
 cover:{deck:[0,1,2,3,4,5,10],wall:3,shooters:[1,2,5,10],suns:1},
 counter:{deck:[0,1,2,33,4,54,57],wall:33,shooters:[2,1,54,57],suns:2}
};
function random(seed){
 return ()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
}
const sum=(items,fn)=>items.reduce((total,item)=>total+fn(item),0);
const rounded=n=>Number(n.toFixed(2));
function play(name,style,seed,deck,army){
 const stage=name.split('-')[0],attack=attacks[name],defence=defences[style];
 const {Swap,seeds,L,midX}=createLab(seed,stage);
 const cellWidth=midX(1)-midX(0);
 const {rules}=Swap,cards=Swap.cards(),match=Swap.create(1);
 const opening=stage==='early';
 const wall=opening?3:defence.wall;
 const shooters=defence.shooters.filter(t=>deck.includes(t));
 if(opening&&!shooters.includes(5))shooters.push(5);
 assert.ok(army.every(id=>cards[id].open));
 assert.equal(match.start(deck,army),true,name+' / '+style);
 const s=match.state,randA=random(seed^12345),randD=random(seed^54321);
 let nextA=0,nextD=0,energy=0,gold=0,sent=0,planted=0,skills=0,cdWait=0,energyWait=0;
 const taps=[];
 const rows=[0,1,2,3,4];
 function send(){
  const t=attack.cycle[sent%attack.cycle.length],card=cards[t];
  if(s.attackCd[t]>0){cdWait++;return}
  if(s.energy+1e-8<card.cost){energyWait++;return}
  const choices=rows.filter(row=>!s.incoming.some(e=>e.row===row)).map(row=>{
   const defence=sum(s.plants.filter(p=>p.row===row),p=>Number(!!seeds[p.t].shot)+p.hp/1200);
   const count=s.foes.filter(e=>e.row===row).length;
   const rating=attack.wide?count+randA():defence-.45*count+randA()*.85;
   return {row,rating};
  });
  if(!choices.length)return;
  const {row}=choices.sort((a,b)=>a.rating-b.rating)[0];
  const before=s.energy;
  assert.equal(match.send(t,row),'');
  assert.ok(Math.abs(before-s.energy-card.cost)<1e-6);
  assert.equal(s.attackCd[t],card.cd);
  energy+=card.cost;sent++;
  taps.push([s.time,'send',t,row]);
 }
 function grow(t,row,col){
  if(col===undefined||s.cd[t]>0||s.gold<seeds[t].cost)return false;
  const before=s.gold;
  assert.equal(match.plant(t,row,col),'');
  assert.equal(before-s.gold,seeds[t].cost);
  assert.equal(s.cd[t],seeds[t].cd);
  gold+=seeds[t].cost;planted++;
  taps.push([s.time,'plant',t,row,col]);
  return true;
 }
 function defend(){
  // Rank rows from visible threats, including the attacker entry animation.
  const lanes=rows.map(row=>{
   const plants=s.plants.filter(p=>p.row===row);
   const foes=s.foes.filter(e=>e.row===row),pending=s.incoming.filter(e=>e.row===row);
   const guns=plants.filter(p=>seeds[p.t].shot);
   const gap=order=>order.find(col=>!plants.some(p=>p.col===col));
   const pressure=sum(foes,e=>e.hp)+sum(pending,e=>cards[e.t].hp);
   const head=Math.min(5.5,...foes.map(e=>(e.x-L)/cellWidth));
   const urgency=pressure/(1+guns.length)+(pressure>0?(5.5-head)*60:0)+randD()*15;
   return {row,plants,foes,guns,gap,pressure,head,urgency};
  }).sort((a,b)=>b.urgency-a.urgency);
  const counter=style==='counter';
  const sunny=s.plants.filter(p=>p.t===0);
  if(!sunny.length&&s.time<8&&grow(0,lanes.at(-1).row,2))return;
  if(s.ticket&&s.skillCd<=0&&!s.plants.some(p=>p.windup?.manual)){
   const special=s.plants.find(p=>p.t===57&&s.foes.length>=2);
   const heavy=lanes.find(l=>l.foes.length&&l.guns.length);
   const shooter=heavy?.guns.find(p=>p.t===1||p.t===54)||heavy?.guns[0];
   const caster=special||shooter||(s.time<40&&sunny[0]);
   if(caster&&!match.cast(caster.row,caster.col)){
    skills++;taps.push([s.time,'cast',caster.t,caster.row,caster.col]);return;
   }
  }
  for(const {row,plants,foes,guns,gap,head,pressure} of lanes){
   if(!pressure)continue;
   const front=[4,3,2,1,0].filter(col=>col+.5<=head);
   // A cherry should detonate on a real body, never on the entry cue.
   if(foes.length&&(head<1.6||pressure>=460||foes.length>1)&&
      grow(4,row,gap([4,3,2,1,0].filter(col=>Math.abs(col+.5-head)<=1.15))))return;
   const guarded=plants.some(p=>p.t===wall&&p.col+.5<=head);
   if(counter&&!guarded&&(pressure>=250||head<2.5)&&grow(wall,row,gap(front)))return;
   if(!guns.length||pressure>guns.length*350){
    for(const t of shooters)if(grow(t,row,gap(front.slice().reverse())))return;
   }
   if(!guarded&&pressure>=210&&grow(wall,row,gap(front)))return;
  }
  if(sunny.length<defence.suns&&s.time<35){
   const quiet=lanes.findLast(l=>!l.pressure&&!l.plants.some(p=>p.t===0));
   if(quiet&&grow(0,quiet.row,quiet.gap([2,1,0])))return;
  }
  if(!counter||s.gold>=250){
   const empty=lanes.find(l=>!l.guns.length);
   if(empty)grow(1,empty.row,empty.gap([0,1]));
  }
 }
 // Distinct human-scale input intervals. The game integrates each 250 ms
 // sample at 60 Hz, including spawn lead-in, travel, random skills and leaks.
 for(let i=0;i<=rules.seconds*4&&s.phase==='play';i++){
  if(s.time>=nextA){send();nextA=s.time+.75+randA()*.75}
  if(s.time>=nextD){defend();nextD=s.time+.75+randD()*1.25}
  match.tick(.25);
  assert.ok(s.energy>=0&&s.energy<=rules.cap&&s.gold>=0);
 }
 assert.equal(match.results.length,1);
 const {broken,tenths,life,kills,leaks}=match.results[0];
 assert.equal(life+leaks,rules.life);
 assert.equal(broken,life===0);
 assert.equal(sent,kills+leaks+s.foes.length+s.incoming.length);
 assert.ok(sent>0&&planted>0);
 assert.ok(energy<=rules.energy+rules.rate*s.time+1e-6);
 return {seed,broken,seconds:tenths/10,life,kills,leaks,sent,planted,skills,energy,gold,
  cdWait,energyWait,bank:rounded(s.energy),sun:s.gold,taps};
}

const output=[];
for(const name of Object.keys(attacks))for(const style of Object.keys(defences)){
 const scenario=name+'-'+style;
 if(!scenario.includes(group))continue;
 const deck=name.startsWith('early-')?[0,1,2,3,4,5]:defences[style].deck;
 const army=[...new Set(attacks[name].cycle)];
 const rounds=Array.from({length:runs},(_,i)=>play(name,style,first+i,deck,army));
 const breached=rounds.filter(r=>r.broken).length;
 const mean={};
 for(const key of Object.keys(rounds[0])){
  if(!['seed','broken','taps'].includes(key))mean[key]=rounded(sum(rounds,r=>r[key])/runs);
 }
 output.push({scenario,deck,army,breached,held:runs-breached,mean,rounds});
}
assert.ok(output.length,'未匹配 ARENA_SWAP_GROUP');
const summary=['early','all'].map(stage=>{
 const groups=output.filter(g=>g.scenario.startsWith(stage+'-'));
 const total=groups.length*runs;
 const breached=sum(groups,g=>g.breached);
 return {stage,total,breached,held:total-breached};
}).filter(g=>g.total);
const {Swap,seeds}=createLab(first,'all');
const used=new Set(Object.values(attacks).flatMap(a=>a.cycle));
const chosen=new Set(Object.values(defences).flatMap(d=>d.deck));
const info={
 first,runs,group,rules:Swap.rules,attacks,defences,summary,
 enemies:Swap.cards().filter(c=>used.has(c.id)).map(({id,cost,cd})=>({id,cost,cd})),
 plants:seeds.filter(c=>chosen.has(c.id)).map(({id,cost,cd})=>({id,cost,cd})),output
};
if(process.env.ARENA_SWAP_JSON==='1')console.log(JSON.stringify(info,null,2));
else{
 console.log('每组种子',first,'至',first+runs-1,Swap.rules);
 console.table(summary);
 console.table(output.map(({scenario,breached,held,mean})=>({scenario,breached,held,...mean})));
 console.log('每组首局，技能数为手动蓄力次数，等待数为因该原因未派兵的决策次数');
 console.table(output.map(({scenario,rounds})=>{
  const {taps,...result}=rounds[0];
  return {scenario,...result};
 }));
}
// Opt in after tuning. Small samples and isolated strategies may be one-sided.
if(process.env.ARENA_SWAP_REQUIRE_MIX==='1'){
 for(const {stage,breached,held} of summary){
  assert.ok(breached&&held,stage+' 样本未同时观察到攻破和守满');
 }
}
