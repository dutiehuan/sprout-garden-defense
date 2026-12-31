'use strict';

// Shared by the deterministic combat test and the two browser raster tests.
// Executed inside the game scope. Leave timers, collision, drops and bite
// resolution to production code. Disable ambient sunlight and random skills.
module.exports=function basicCase(id,inspect=()=>{},pointBlank=false){
 const s=seeds[id],kind=s.shot?s.flight:id===0||id===9||s.trait==='sun'?'sun':
  id===6||s.trait==='mend'?'remedy':id===3||s.trait==='guard'?'guard':
  id===8||s.trait==='thorns'?'counter':id===4?'boom':id===12?'moonRing':null;
 function check(condition,msg){if(!condition)throw Error(s.name+' '+msg)}
 check(kind,'unclassified');
 reset(1);game.phase='play';game.sky=99;
 game.plants=[];game.foes=[];game.drops=[];game.fx=[];game.shots=[];
 const p=put(id,2,2,false),dt=1/60;
 p.roll=99;
 const melee=kind==='counter'||kind==='guard',wide=kind==='moonRing'||kind==='scatter'||kind==='boom';
 const foes=[],friend=kind==='remedy'&&put(3,1,3,false);
 if(friend){friend.hp-=160;friend.roll=99}
 if(!friend&&kind!=='sun')for(const row of wide?[1,2,3]:[2]){
  const x=p.x+(melee||pointBlank?50:kind==='boom'?CW:3*CW);
  const e=spawn(row,0,x);
  e.maxHp=e.hp=2000;e.speed=0;
  if(melee){e.biting=true;e.bite=.05}
  foes.push(e);
 }
 let frame=0;
 function advance(n=1){
  for(let i=0;i<n;i++){
   frame++;
   plantStep(dt,true);battleStep(dt);
  }
 }
 const effects=k=>game.fx.filter(f=>f.kind===k);
 const born=()=>s.shot?game.shots.filter(b=>b.t===id):kind==='sun'?game.drops.filter(d=>!d.sky):effects(kind);
 const hitKind=s.shot?'seedHit':kind==='moonRing'?'iceBloom':kind==='sun'?'collect':friend?'heal':kind;
 const count=kind==='scatter'?3:kind==='sun'?(id===9?2:(s.power||25)/25):1;
 const result={id,name:s.name,kind,hitKind};
 function capture(stage,entities){
  check(entities.length>0,stage+' missing');
  check(entities.every(f=>Number.isFinite(f.x)&&Number.isFinite(f.y)),stage+' coordinates');
  const marks=inspect({stage,entities,p,kind,hitKind,foes,frame});
  result[stage]={frame,count:entities.length,...marks};
 }
 while(frame<780){
  advance();
  if(born().length||effects(hitKind).length)break;
 }
 if(!pointBlank){
  const release=born();
  check(release.length===count,'release '+release.length+' expected '+count);
  if(s.shot)check(release.every(b=>b.flight===s.flight),'flight');
  else if(kind!=='sun')check(release.every(f=>f.life>=.4),'short cast');
  else check(release.every(d=>d.duration>=.5),'short drop');
  capture('release',release);
  // Each release must survive until a second, independent visible frame.
  advance(10);
  const stable=born().filter(b=>release.includes(b));
  check(stable.length===count,'release expired before 167 ms');
  capture('sustain',stable);
  if(kind==='scatter'){
   // At 167 ms the diagonal blades are still crossing out of the source
   // lane. Check the same three projectiles again, before any collision.
   advance(10);
   const spread=born().filter(b=>release.includes(b));
   check(spread.length===3,'incomplete spread');
   for(const foe of foes)check(spread.some(b=>b.row===foe.row&&Math.abs(b.y-midY(foe.row))<CH/2),
    'blade did not enter row '+foe.row);
   capture('spread',spread);
  }
  if(kind==='sun'){
   for(const d of stable)collect(d);
   check(game.harvest===25*count&&game.drops.length===0,'collection');
  }
 }
 const expectedHits=kind==='moonRing'||kind==='scatter'?3:kind==='sun'?count:1;
 for(let n=0;n<100&&effects(hitKind).length<expectedHits;n++)advance();
 const impact=effects(hitKind);
 check(impact.length>=expectedHits,'contact '+impact.length+' expected '+expectedHits);
 check(impact.every(f=>f.dur>=.4&&f.life>=.18),'contact expired');
 if(kind==='guard')check(p.hp<s.hp&&foes[0].hp===foes[0].maxHp,'blocking');
 else if(friend)check(friend.hp===seeds[3].hp-160+(s.power||60),'healing');
 else if(kind!=='sun'){
  for(const e of foes){
   check(e.hp<e.maxHp,'no damage row '+e.row);
   if(kind==='counter')check(e.maxHp-e.hp===(s.power||28),'counter damage');
   if(kind==='moonRing')check(e.maxHp-e.hp===28&&e.slow>2,'frost damage/slow');
   if(kind==='boom')check(e.maxHp-e.hp===900,'blast');
  }
 }
 result.duration=Math.min(...impact.map(f=>f.dur));
 capture('impact',impact);
 advance(9);
 const remaining=effects(hitKind).filter(f=>impact.includes(f));
 check(remaining.length===impact.length,'contact removed too soon');
 capture('after',remaining);
 return result;
};
