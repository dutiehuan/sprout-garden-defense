'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {presets,startingGold,scaleFoe}=require('../src/game-settings-difficulty.js');
const {foeStats}=require('../src/roster.js');
const Campaign=require('../src/levels.js');
const {laboratory,play}=require('./game-settings-balance.cjs');

test('难度说明与实际数值一致，普通保留原版，各档不改关卡和僵灵图鉴',()=>{
 const before=JSON.stringify([Campaign.levels,foeStats]);
 for(const [mode,label,percent,delta] of [['easy','简单',80,50],['normal','普通',100,0],['hard','困难',115,-25]]){
  const preset=presets[mode];
  assert.ok(Object.isFrozen(preset));
  assert.equal(preset.label,label);
  assert.equal(preset.hpMultiplier,percent/100);
  assert.equal(preset.goldDelta,delta);
  assert.equal(preset.description,'僵灵生命 '+percent+'% · 初始阳光 '+(delta<0?'−':'+')+Math.abs(delta));
  for(const {gold} of Campaign.levels)assert.equal(startingGold(gold,mode),gold+delta);
  for(const {hp,speed} of foeStats){
   const foe={hp,maxHp:hp,speed};
   assert.equal(scaleFoe(foe,mode),foe);
   assert.equal(foe.hp,Math.round(hp*percent/100));
   assert.equal(foe.maxHp,foe.hp);
   assert.equal(foe.speed,speed);
   if(mode==='normal')assert.deepEqual(foe,{hp,maxHp:hp,speed});
  }
 }
 assert.ok(Object.isFrozen(presets));
 assert.equal(JSON.stringify([Campaign.levels,foeStats]),before);
});
test('旧学习年级和无效难度回退普通，阳光非负，生命四舍五入且不会复活',()=>{
 for(const invalid of [1,2,3,'1','',undefined,null,'constructor','__proto__',['easy'],{}]){
  assert.equal(startingGold(225,invalid),225);
  assert.deepEqual(scaleFoe({hp:120,maxHp:120},invalid),{hp:120,maxHp:120});
 }
 assert.equal(startingGold(0,'hard'),0);
 assert.equal(startingGold(Number.MAX_SAFE_INTEGER,'easy'),Number.MAX_SAFE_INTEGER);
 for(const invalid of [-1,'100',.1,NaN,Infinity])assert.throws(()=>startingGold(invalid,'hard'),RangeError);
 assert.equal(scaleFoe({hp:690,maxHp:690},'hard').hp,794);
 assert.equal(scaleFoe({hp:1,maxHp:1},'easy').hp,1);
 assert.equal(scaleFoe({hp:0,maxHp:120},'easy').hp,0);
 assert.throws(()=>scaleFoe({hp:1,maxHp:0},'hard'),RangeError);
});
test('受伤状态按比例保留，存档重开和重复调用不会再次扣血或回血',()=>{
 const foe=scaleFoe({hp:60,maxHp:120},'easy');
 assert.equal(foe.maxHp,96);
 assert.equal(foe.hp,48);
 foe.hp=11;
 const resumed=JSON.parse(JSON.stringify(foe));
 assert.deepEqual(scaleFoe(resumed,'easy'),foe);
 assert.deepEqual(scaleFoe(resumed,'hard'),foe);
});
test('接入实战初始与后续出怪，50 关三档不会改变波次、路线、总数或首领',()=>{
 const api=laboratory();
 for(const {id,gold} of Campaign.levels){
  const plan=Campaign.plan(id);
  for(const mode of Object.keys(presets)){
   const g=api.begin(id,mode,2701+id);
   assert.equal(g.gold,startingGold(gold,mode));
   assert.deepEqual([g.rules.config.difficulty,g.ticket,g.casts],[mode,0,0]);
   assert.equal(g.total,plan.total);
   assert.equal(JSON.stringify(g.queue),JSON.stringify(plan.queue));
   for(const [i,{row,type}] of plan.initial.entries()){
    const foe=g.foes[i];
    assert.equal(foe.t,type);
    assert.equal(foe.row,row);
    assert.equal(foe.maxHp,Math.round(foeStats[type].hp*presets[mode].hpPercent/100));
   }
   for(let frame=0;frame<7*60;frame++)api.tick(1/60);
   const {row,type}=plan.queue[0],arrival=g.foes.at(-1);
   assert.equal(g.index,1);
   assert.equal(arrival.t,type);
   assert.equal(arrival.row,row);
   assert.equal(arrival.maxHp,Math.round(foeStats[type].hp*presets[mode].hpPercent/100));
   // Drain the remaining scheduled arrivals without movement or damage,
   // including the third-wave mini boss and each map's final boss.
   const offset=g.foes.length;
   g.time=plan.queue.at(-1).time;
   api.waveStep(0);
   assert.equal(g.index,plan.queue.length);
   assert.equal(g.foes.length,offset+plan.queue.length-1);
   for(const [j,{row:lane,type:t}] of plan.queue.slice(1).entries()){
    const e=g.foes[offset+j];
    assert.equal(e.t,t);
    assert.equal(e.row,lane);
    assert.equal(e.speed,foeStats[t].speed);
    assert.equal(e.maxHp,Math.round(foeStats[t].hp*presets[mode].hpPercent/100));
    assert.equal(e.hp,e.maxHp);
   }
  }
 }
});
test('烬羽王按本局生命上限触发半血蓄力，各难度均只触发一次',()=>{
 const api=laboratory();
 for(const mode of Object.keys(presets)){
  const g=api.begin(5,mode,2706);
  g.time=g.queue.at(-1).time;
  api.waveStep(0);
  const king=g.foes.find(e=>e.t===9);
  const half=king.maxHp/2;
  api.hurt(king,half-1);
  assert.equal(king.hp,half+1);
  assert.ok(!king.triggered&&!king.fury);
  api.hurt(king,1);
  assert.equal(king.hp,half);
  assert.ok(king.triggered&&king.fury>0);
  king.fury=0;king.hp+=1;
  api.hurt(king,1);
  assert.equal(king.fury,0);
 }
});
test('真实逐帧战斗，初始五张卡不使用必杀可打完各档第一关',()=>{
 const api=laboratory();
 for(const mode of Object.keys(presets)){
  const result=play(api,1,mode,false);
  assert.equal(result.win,true,mode);
  assert.equal(result.spent,0);
 }
});
