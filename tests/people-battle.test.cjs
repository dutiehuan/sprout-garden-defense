'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../src/people-battle.js'),'utf8');
const {create,bossSkills,comboSkills}=vm.runInNewContext(source+'\nPeopleDefenseBattle');
const questions=Array.from({length:10},(_,i)=>({id:'q'+i,prompt:'问题'+i,choices:['甲','乙','丙'],answer:i%3}));
const make=(options={})=>create({random:()=>0,bossHp:5000,questions,...options});
function play(b,i=0,correct=true){
 const q=b.getState().players[i].question;
 return b.answer((q.answer+Number(!correct))%q.choices.length,i);
}
test('initial state, question normalization, snapshot isolation and invalid input',()=>{
 const b=make({questions:[{prompt:'skip',choices:['a','b','c','d','e'],answer:4}]});
 assert.equal(b.getState().phase,'ready');
 const s=b.start();
 assert.equal(s.question.id,'pd-empty');
 s.players[0].question.choices[0]='changed';
 for(const x of [-1,'',null,NaN,4,.5])assert.ok(b.answer(x).ignored);
 assert.ok(b.answer(0,1).ignored);
 assert.equal(b.getState().answered,0);
 assert.equal(b.getState().question.choices[0],'2');
});
test('four independent decks, no round barrier, no simultaneous duplicate questions',()=>{
 const b=make({playerCount:4});
 const first=b.start().players;
 for(let i=0;i<15;i++){
  play(b,0,false);
  const ps=b.getState().players;
  assert.equal(new Set(ps.map(p=>p.question.id)).size,4);
  assert.deepEqual(ps.slice(1),first.slice(1));
 }
 assert.equal(b.getState().players[0].answered,15);
 assert.equal(b.getState().time,0);
});
test('answer heals now, hit lands on arrival and damage is capped at remaining HP',()=>{
 const b=make({bossHp:40,players:[{hp:60,maxHp:80}]});
 b.start();
 const good=play(b);
 assert.equal(good.heal.healed,20);
 assert.equal(good.heal.capRaised,false);
 assert.equal(b.getState().boss.hp,40);
 assert.equal(b.tick(.37).length,0);
 const [hit]=b.tick(.01);
 assert.equal(hit.damage,40);
 assert.equal(b.result().damage,40);
 assert.equal(b.result().won,true);
 assert.equal(b.tick(500).length,0);
 assert.ok(b.answer(0).ignored);
});
test('full health raises max HP, a miss resets only that player, best streak persists',()=>{
 const b=make({playerCount:2});
 b.start();
 for(let i=0;i<2;i++){
  assert.ok(play(b,i).heal.capRaised);
  assert.equal(b.getState().players[i].hp,141);
 }
 assert.equal(b.tick(.38).length,2);
 play(b,0,false);
 assert.equal(b.getState().players[0].streak,0);
 assert.equal(b.getState().players[1].streak,1);
 assert.equal(b.result().ranking[1].streak,1);
});
test('three and five in each uninterrupted five-answer chain cast distinct skills',()=>{
 const b=make({bossHp:20000});
 b.start();
 const skills=Array.from({length:10},()=>{const a=play(b);b.tick(.4);return a.skill?.id||'-'});
 assert.deepEqual(skills,['-','-',comboSkills[0].id,'-',comboSkills[1].id,'-','-','nova','-','thunder']);
 assert.equal(b.result().ranking[0].streak,10);
});
test('unanswered timer telegraphs, launches and strikes in order, then random skill hits all',()=>{
 const b=make({playerCount:2,random:()=>.99});
 b.start();
 assert.equal(b.tick(3.59).length,0);
 assert.equal(b.tick(.01)[0].kind,'windup');
 assert.equal(b.getState().casting.targets[0],1);
 assert.equal(b.tick(.85)[0].kind,'launch');
 assert.equal(b.getState().casting,null);
 b.tick(.54);
 assert.equal(b.getState().players[1].hp,120);
 const [hit]=b.tick(.01);
 assert.equal(hit.kind,'hurt');
 assert.equal(b.getState().players[1].hp,120-hit.damage);
 const area=b.tick(5);
 assert.equal(area[0].skill.id,bossSkills.at(-1).id);
 assert.equal(area.filter(e=>e.kind==='hurt').length,2);
 assert.equal(b.getState().answered,0);
});
test('defeated players cannot answer or heal, teammates continue until wiped',()=>{
 const b=make({players:[{hp:1},{hp:50}]});
 b.start(); b.tick(5);
 assert.equal(b.getState().players[0].hp,0);
 assert.equal(b.getState().phase,'play');
 assert.ok(b.answer(0,0).ignored);
 assert.equal(b.healPlayer(0,20),null);
 assert.ok(play(b,1).correct);
 b.tick(50);
 assert.equal(b.getState().phase,'lost');
 assert.equal(b.result().ranking[0].index,1);
 assert.ok(b.answer(0,1).ignored);
});
test('two simultaneous hits, damage ranking, score components and individual accuracy',()=>{
 const b=make({playerCount:2});
 b.start();
 play(b,0,false); play(b,1);play(b,0);
 b.tick(.4);
 play(b,1);b.tick(.4);
 const r=b.result();
 assert.equal(r.ranking.length,2);
 assert.equal(r.ranking[0].rank,1);
 assert.equal(r.ranking[0].index,1);
 assert.ok(r.ranking[0].damage>r.ranking[1].damage);
 assert.equal(r.ranking[0].accuracy,100);
 assert.equal(r.ranking[1].accuracy,50);
 assert.equal(r.ranking[0].streak,2);
 assert.equal(r.score,r.damageScore+r.accuracyScore+r.comboScore);
 assert.equal(r.accuracy,75);
});

for(const count of [2,4])test(count+' simultaneous five-answer streaks split the last hit regardless of touch order',()=>{
 const order=Array.from({length:count},(_,i)=>i);
 for(const players of [order,[...order].reverse()]){
  const b=make({playerCount:count,bossHp:900*count});
  b.start();
  for(let round=1;round<=5;round++){
   for(const i of players)play(b,i);
   const hits=b.tick(.5);
   assert.deepEqual(Array.from(hits,e=>e.player),players);
   assert.ok(hits.every(e=>e.at===hits[0].at&&e.damage===[92,104,244,128,332][round-1]));
  }
  const r=b.result();
  assert.ok(r.won);
  assert.equal(r.damage,900*count);
  assert.equal(r.score,r.comboScore+r.damage+500*count);
  for(const [i,p] of r.ranking.entries()){
   assert.equal(p.index,i);
   assert.equal(p.damage,900);
   assert.equal(p.comboScore,10+20+61+40+83);
   assert.equal(p.score,1614);
  }
 }
});
test('last volley uses largest remainders, including a final HP smaller than the party',()=>{
 for(const order of [[0,1],[1,0]]){
  const b=make({playerCount:2,bossHp:132});
  b.start();play(b);b.tick(.5);
  for(const i of order)play(b,i);
  const hits=b.tick(.4);
  assert.deepEqual(Array.from(hits,e=>e.damage),order.map(i=>i===0?21:19));
  assert.deepEqual(Array.from(b.result().ranking,p=>p.damage),[113,19]);
 }
 const b=make({playerCount:4,bossHp:1});
 b.start();
 for(const i of [3,2,1,0])play(b,i);
 const hits=b.tick(.4);
 assert.deepEqual(Array.from(hits,e=>e.damage),[0,0,0,1]);
 assert.equal(b.result().comboScore,10);
 assert.equal(b.result().damage,1);
 assert.equal(b.tick(.4).length,0);
});
test('different arrival times in a single frame still resolve in order',()=>{
 const b=make({playerCount:2,bossHp:91});
 b.start();play(b,1);b.tick(.001);play(b,0);
 const hits=b.tick(.4);
 assert.deepEqual(Array.from(hits,e=>[e.player,e.damage]),[[1,91]]);
 assert.equal(b.result().ranking[0].index,1);
});
test('a winning shot interrupts a charged boss skill and clears all pending attacks',()=>{
 const b=make({bossHp:92,playerCount:2});
 b.start();b.tick(8.6);
 assert.equal(b.getState().casting.targets.length,2);
 play(b,0);
 b.tick(.2);
 play(b,1);
 const events=b.tick(.18);
 assert.deepEqual(Array.from(events,e=>[e.kind,e.player]),[['hit',0]]);
 const state=b.getState();
 assert.equal(state.phase,'won');
 assert.equal(state.casting,null);
 assert.equal(b.tick(10).length,0);
 assert.deepEqual(b.getState(),state);
});

for(const n of [1,2,3,4])test(n+' co-op channels keep the source of damage and can protect any living plant',()=>{
 const b=make({playerCount:n});
 const initial=b.start(),order=Array.from({length:n},(_,i)=>i).reverse();
 assert.equal(initial.players.length,n);
 assert.ok(initial.players.every(p=>p.question.choices.length===3));
 for(const i of order)assert.equal(b.skill(i),'aim');
 assert.equal(b.target(0,n),false);
 assert.equal(b.cancelAim(0),true);
 assert.equal(b.target(0,0),false);
 assert.equal(b.skill(0),'aim');
 for(const i of order){
  assert.equal(b.target(i,(i+1)%n),true);
  assert.equal(b.target(i,i),false);
  assert.equal(b.skill(i),'charging');
 }
 assert.equal(b.cancelAim(),false);
 assert.equal(b.tick(.799).length,0);
 const charging=b.getState();
 assert.equal(charging.boss.hp,5000);
 assert.ok(charging.players.every(p=>p.damage===0&&p.energy===1&&p.channel.at===.8&&p.hp===120));
 const hits=b.tick(.001);
 assert.equal(hits.length,n);
 assert.ok(hits.every(h=>h.heal.player===(h.player+1)%n&&h.at===.8&&h.heal.healed===30));
 assert.ok(b.getState().players.every(p=>!p.channel&&p.energy===0&&p.hp===150&&p.damage===150));
 assert.equal(b.result().damage,150*n);
 assert.equal(b.skill(0),'cooling');
 b.tick(6);
 assert.equal(b.skill(0),'empty');
 play(b,0,false);
 assert.equal(b.skill(0),'empty');
 play(b,0);
 assert.equal(b.skill(0),'aim');
 assert.equal(b.skill(0),'cancel');
 assert.equal(b.target(0,0),false);
});

test('a fallen caster or plant interrupts linked channels only, with no spend or stray heal',()=>{
 const b=make({players:[{hp:1},{hp:50},{hp:80}]});
 b.start();
 const [warning,launch]=b.tick(4.5);
 assert.equal(warning.kind,'windup');
 assert.equal(launch.kind,'launch');
 for(const i of [0,1,2]){b.skill(i);b.target(i,[1,0,2][i])}
 const [hurt]=b.tick(.5);
 assert.equal(hurt.kind,'hurt');
 assert.deepEqual(Array.from(hurt.interrupted),[0,1]);
 assert.equal(b.skill(0),'down');
 assert.equal(b.skill(1),'aim');
 assert.equal(b.target(1,0),false);
 const impacts=b.tick(.3);
 assert.equal(impacts.length,1);
 assert.equal(impacts[0].player,2);
 assert.deepEqual(Array.from(b.getState().players,p=>[p.energy,p.hp]),[[1,0],[1,50],[0,110]]);
});

test('settlement cancels locks and active channels, simultaneous casts split a small boss fairly',()=>{
 const b=make({bossHp:80,playerCount:3});
 b.start();b.skill(0);b.target(0,2);b.skill(1);play(b,2);
 b.tick(.38);
 assert.equal(b.getState().phase,'won');
 assert.ok(b.getState().players.every(p=>!p.channel&&!p.aiming&&p.energy));
 assert.equal(b.tick(1).length,0);
 const last=make({bossHp:9,playerCount:4});
 last.start();
 for(const i of [3,2,1,0]){last.skill(i);last.target(i,1)}
 last.tick(.8);
 assert.deepEqual(Array.from(last.getState().players,p=>p.damage),[3,2,2,2]);
});
