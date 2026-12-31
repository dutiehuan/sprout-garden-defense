'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createLab}=require('./arena-swap-fixture.cjs');

const deck=[0,1,2,3,4,5,6],army=[0,1,2,3,49];
const frame=1/60;
function start(first=1,ids=army){
 const sounds=[],lab=createLab(37001,'all',sounds),match=lab.Swap.create(first);
 assert.equal(match.start(deck,ids),true);
 return {...lab,match,s:match.state,sounds};
}
function unchanged(state,act){
 const before=JSON.stringify(state);
 assert.ok(act(),'非法操作必须返回原因');
 assert.equal(JSON.stringify(state),before,'拒绝操作不应消耗资源、清除选择或改变冷却');
}
test('抽签边界、指定先攻、卡组长度及解锁限制',()=>{
 const {Swap,profile}=createLab(1,'early');
 assert.deepEqual([0,.499,.5,.999].map(x=>Swap.draw(()=>x)),[1,1,2,2]);
 for(const n of [0,3,'1',undefined])assert.throws(()=>Swap.create(n),RangeError);
 const pick=Swap.create(2),plants=profile.deck.slice(),foes=[0,1,7];
 assert.deepEqual(Swap.cards().filter(c=>c.open).map(c=>c.id),foes);
 for(const list of [[0,1,2,3,4,6],[0,1,2,3,4,4],plants.slice(1),deck,[],null]){
  assert.equal(pick.start(list,foes),false);
 }
 for(const list of [[0,1,2],[0,1,1],[0,1],['0',1,7],army,[],null]){
  assert.equal(pick.start(plants,list),false);
 }
 assert.equal(pick.state,null);
 assert.equal(pick.start(plants,foes),true);
 const s=pick.state;
 assert.equal(pick.start(plants,foes),false);
 plants[0]=6;foes[0]=2;
 assert.deepEqual([s.attack,s.defend,s.round,s.deck[0],s.attackDeck[0]],[2,1,1,0,0]);
 unchanged(s,()=>pick.plant(6,0,0));
 unchanged(s,()=>pick.send(2,0));
 const all=createLab().Swap.create(1);
 assert.equal(all.start([...deck,7],army),false);
 assert.equal(all.start(deck,[...army,7]),false);
});

test('普通派兵逐帧前摇、同路互斥、能量恢复与精确冷却',()=>{
 const {match,s,Swap,sounds,midX}=start(),card=Swap.cards()[0],r=Swap.rules;
 for(const row of [-1,.5,5,'1'])unchanged(s,()=>match.send(0,row));
 unchanged(s,()=>match.send(7,1));
 unchanged(s,()=>match.send(49,0));
 match.tick(3);
 assert.equal(match.send(0,2),'');
 assert.ok(Math.abs(s.energy-(r.energy+r.rate*3-card.cost))<1e-7);
 assert.equal(s.attackCd[0],card.cd);
 assert.equal(s.incoming[0].duration,.7);
 assert.match(match.attackProblem(0),/冷却/);
 unchanged(s,()=>match.send(1,2));
 assert.equal(match.send(1,4),'');
 assert.match(match.attackProblem(2),/能量/);
 match.tick(41*frame);
 assert.deepEqual([s.foes.length,s.incoming.length],[0,2]);
 match.tick(frame);
 assert.deepEqual(s.foes.map(e=>[e.t,e.row]),[[0,2],[1,4]]);
 assert.equal(s.incoming.length,0);
 assert.ok(s.foes.every(e=>e.x<=midX(r.columns)&&e.x>midX(r.columns-1)));
 assert.deepEqual(sounds.filter(s=>s.startsWith('foe:0:')),['foe:0:charge','foe:0:release']);
 match.tick(card.cd-.7-frame);
 assert.match(match.attackProblem(0),/冷却/);
 match.tick(frame);
 assert.equal(s.attackCd[0],0);
 assert.equal(match.send(0,0),'');
});

test('能量上限、首领长冷却与共享冷却取较长值，普通卡不受限',()=>{
 const {match,s,Swap}=start(1,[0,4,7,8,49]),r=Swap.rules,heavy=Swap.cards()[49];
 match.tick(20);
 assert.equal(s.energy,r.cap);
 assert.equal(match.send(49,1),'');
 assert.deepEqual([s.energy,s.attackCd[0],s.attackCd[4],s.attackCd[7],s.attackCd[8],s.attackCd[49]],
  [r.cap-heavy.cost,0,r.bossCd,r.bossCd,r.bossCd,heavy.cd]);
 assert.equal(s.incoming[0].duration,1.2);
 match.tick(71*frame);
 assert.equal(s.foes.length,0);
 match.tick(frame);
 assert.equal(s.foes[0].t,49);
 match.tick(r.bossCd-1.2-frame);
 assert.equal(match.attackProblem(0),'');
 unchanged(s,()=>match.send(7,2));
 match.tick(frame);
 assert.equal(s.attackCd[49],heavy.cd-r.bossCd);
 assert.equal(match.send(7,2),'');
 assert.equal(s.attackCd[49],Math.max(heavy.cd-r.bossCd,r.bossCd));
 assert.equal(s.attackCd[8],r.bossCd);
});

test('五列种植、阳光与卡冷却、技能中断和重新蓄力',()=>{
 const {match,s,seeds,SHOVEL,Swap}=start();
 for(const [row,col] of [[5,0],[0,-1],[0,5],[0,1.2]])unchanged(s,()=>match.plant(0,row,col));
 unchanged(s,()=>match.plant(SHOVEL,0,0));
 unchanged(s,()=>match.plant(7,0,0));
 assert.equal(match.plant(0,4,4),'');
 assert.equal(s.gold,Swap.rules.gold-seeds[0].cost);
 unchanged(s,()=>match.plant(1,4,4));
 assert.equal(match.cast(4,4),'');
 unchanged(s,()=>match.cast(4,4));
 assert.equal(match.plant(SHOVEL,4,4),'');
 assert.equal(s.gold,Swap.rules.gold-Math.ceil(seeds[0].cost/2));
 assert.equal(s.ticket,1);
 match.tick(seeds[0].cd-frame);
 unchanged(s,()=>match.plant(0,4,4));
 match.tick(frame);
 assert.equal(match.plant(0,4,4),'');
 assert.equal(match.plant(2,1,1),'');
 unchanged(s,()=>match.plant(5,2,2));
 assert.equal(match.cast(4,4),'');
 match.tick(.8);
 assert.deepEqual([s.ticket,s.skillCd],[0,Swap.rules.skill]);
 match.tick(Swap.rules.skill-frame);
 unchanged(s,()=>match.cast(4,4));
 match.tick(frame);
 assert.deepEqual([s.ticket,s.skillCd],[1,0]);
 assert.ok(s.harvest>0);
});

test('暂停时冻结战斗、输入与前摇，恢复后只走实际步数',()=>{
 const {match,s}=start();
 assert.equal(match.plant(0,1,1),'');
 assert.equal(match.send(0,2),'');
 match.tick(.15);
 match.pause(true);
 const before=JSON.stringify(s);
 match.tick(100);
 assert.ok(match.cast(1,1));
 assert.ok(match.send(1,0));
 assert.ok(match.plant(1,0,0));
 assert.equal(JSON.stringify(s),before);
 match.pause(false);
 for(const dt of [-1,0,NaN,Infinity])match.tick(dt);
 match.tick(.55);
 assert.deepEqual([s.time,s.foes.length],[.7,1]);
});

test('最后一帧四只同时越线，先判攻破，仅消耗三只',()=>{
 const {match,s,L}=start();
 match.tick(89.1);
 for(let i=0;i<4;i++)assert.equal(match.send(i,i),'');
 match.tick(53*frame);
 assert.equal(s.phase,'play');
 assert.equal(s.foes.length,4);
 // Synchronise only positions. All four used actual costs and entry delays.
 for(const e of s.foes)e.x=L;
 match.tick(frame);
 assert.deepEqual(match.results,[{attack:1,defend:2,life:0,kills:0,leaks:3,broken:true,tenths:900}]);
 assert.equal(s.kills+s.leaks+s.foes.length+s.incoming.length,4);
 assert.equal(s.foes.length,1);
 match.tick(1);
 assert.equal(match.results.length,1);
});

test('越线时间四舍五入到 0.1 秒，换边清除在途派兵和技能冷却',()=>{
 for(const [frames,tenths] of [[452,75],[453,76],[459,77]]){
  const {match,s,L}=start();
  assert.equal(match.plant(0,4,4),'');
  assert.equal(match.cast(4,4),'');
  for(let i=0;i<3;i++){
   if(i)match.tick(3);
   assert.equal(match.send(0,i),'');
  }
  match.tick((frames-361)*frame);
  assert.equal(match.send(1,3),'');
  for(const e of s.foes)e.x=L;
  match.tick(frame);
  assert.equal(match.results[0].tenths,tenths);
  assert.ok(s.skillCd>0&&s.attackCd[1]>0&&s.incoming.length===1);
  assert.ok(match.start(deck,army));
  assert.equal(match.state.incoming.length,0);
  assert.equal(match.state.skillCd,0);
  assert.equal(match.state.ticket,1);
  assert.equal(match.attackProblem(1),'');
  match.tick(1);
  assert.equal(match.state.foes.length,0);
 }
});

test('提前攻破、换边深重置、守满 90.0 秒、两局封盘',()=>{
 const {match,s,Swap}=start(2);
 for(let i=0;i<3;i++){
  assert.equal(match.send(0,i),'');
  match.tick(3);
 }
 assert.equal(match.plant(0,4,4),'');
 match.tick(90);
 assert.ok(s.time<90);
 assert.equal(match.results[0].tenths,Math.round(s.time*10));
 assert.ok(match.results[0].broken);
 const saved=match.results[0];
 assert.ok(Object.isFrozen(saved));
 match.results.length=0;
 assert.equal(match.results.length,1);
 const nextDeck=[1,2,3,4,5,6,7],nextArmy=[1,2,3,4,5];
 assert.equal(match.start([],nextArmy),false);
 assert.equal(match.start(nextDeck,nextArmy),true);
 const fresh=Swap.create(1);
 assert.ok(fresh.start(nextDeck,nextArmy));
 assert.deepEqual(match.state,{...fresh.state,round:2,versus:match.state.versus});
 for(const key of Object.keys(s))if(s[key]&&typeof s[key]==='object')assert.notEqual(match.state[key],s[key],key);
 match.tick(90-frame);
 assert.equal(match.state.phase,'play');
 match.tick(frame);
 assert.deepEqual(match.results,[saved,{attack:1,defend:2,life:3,kills:0,leaks:0,broken:false,tenths:900}]);
 assert.equal(match.start(deck,army),false);
 unchanged(match.state,()=>match.send(1,0));
 assert.equal(Swap.score(match.results).winner,2);
});

test('计分保留十分之一秒，击杀可扳平，差 0.1 分判胜',()=>{
 const {Swap}=createLab();
 const a={attack:1,defend:2,life:0,kills:2,leaks:3,broken:true,tenths:512};
 const b={attack:2,defend:1,life:0,kills:1,leaks:3,broken:true,tenths:522};
 assert.deepEqual(Swap.score([a,b]),{totals:[339.8,339.8],winner:0});
 assert.deepEqual(Swap.score([a,{...b,tenths:521}]),{totals:[339.8,339.9],winner:2});
 assert.deepEqual(Swap.score([a,{...b,life:1,leaks:2,broken:false,tenths:900}]),{totals:[439.8,202],winner:1});
});

test('临时借用主线状态，正常退出及绘制异常均还原，存档无写入',()=>{
 const lab=createLab(19),{Swap,game,memory,profile}=lab;
 const before=JSON.stringify([game,profile,[...memory]]);
 const match=Swap.create(1);
 assert.ok(match.start(deck,army));
 assert.equal(match.plant(0,0,0),'');
 assert.equal(match.cast(0,0),'');
 assert.equal(match.send(0,4),'');
 match.tick(1);
 assert.equal(lab.game,game);
 assert.throws(()=>match.paint({paint(state){
  assert.equal(lab.game,state);
  assert.equal(state,match.state);
  throw Error('绘制中断');
 }}),/绘制中断/);
 assert.equal(lab.game,game);
 assert.equal(JSON.stringify([game,profile,[...memory]]),before);
});
