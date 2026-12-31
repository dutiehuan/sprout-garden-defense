'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {foeStats}=require('../src/roster');
const {options,healthPresets,normalizeHealth}=require('../src/people-defense-difficulty');
const {battle,bossHP}=require('./people-defense-balance.cjs');

// Independent expected totals. In particular 3 × 900 × 115% × 85% = 2639.25.
const totals={
 mini:{
  easy:[[1224,1440,1728],[1836,2160,2592],[2448,2880,3456]],
  normal:[[1530,1800,2160],[2295,2700,3240],[3060,3600,4320]],
  hard:[[1760,2070,2484],[2639,3105,3726],[3519,4140,4968]]
 },
 final:{
  easy:[[1632,1920,2304],[2448,2880,3456],[3264,3840,4608]],
  normal:[[2040,2400,2880],[3060,3600,4320],[4080,4800,5760]],
  hard:[[2346,2760,3312],[3519,4140,4968],[4692,5520,6624]]
 }
};
const tiers=['short','standard','long'];

test('血量档位固定，缺失、越界或错误类型均与 3.8.0 默认相同',()=>{
 assert.deepEqual(Object.keys(healthPresets),tiers);
 assert.deepEqual(tiers.map(k=>healthPresets[k].percent),[85,100,120]);
 assert.throws(()=>{healthPresets.short.percent=0},TypeError);
 for(const k of [undefined,null,'','constructor','__proto__',0,Infinity,NaN,120,'120%',{},['long'],Symbol()]){
  assert.equal(normalizeHealth(k),'standard');
  const round=options({bossHp:2700},'hard',k);
  assert.equal(round.bossHealth,'standard');
  assert.equal(round.bossHp,3105);
 }
 for(const bossHp of [NaN,Infinity,-Infinity,0,-1,'900',Number.MAX_VALUE]){
  assert.throws(()=>options({bossHp},'hard','long'),RangeError);
 }
 assert.equal(options({bossHp:1},'easy','short').bossHp,1);
 // Rounding a difficulty-adjusted 690 first would yield 675 instead of 674.
 assert.equal(options({bossHp:690},'hard','short').bossHp,674);
});

for(const rank of ['mini','final'])for(const count of [2,3,4]){
 test(count+' 人 '+rank+' · 三难度 × 三血量，预览、实战、命中、结算与重赛',()=>{
  const foes=foeStats.filter(f=>f.rank===rank);
  assert.ok(foes.length);
  const base=Object.freeze({bossHp:bossHP(foes[0],count),playerCount:count,playerHp:180});
  assert.ok(foes.every(foe=>bossHP(foe,count)===base.bossHp));
  for(const [level,rows] of Object.entries(totals[rank]))for(const [i,tier] of tiers.entries()){
   const max=rows[count-2][i],round=options(base,level,tier);
   assert.equal(round.bossHp,max);
   assert.equal(options(round,level,tier).bossHp,max);
   assert.equal(options(round,'normal','standard').bossHp,base.bossHp);
   const reference=options(base,level);
   assert.equal(round.attackPeriod,reference.attackPeriod);
   for(const skill of [{damage:18},...battle.bossSkills]){
    assert.deepEqual(round.scaleAttack(skill),reference.scaleAttack(skill));
   }
   const game=battle.create(round);
   let state=game.start();
   assert.equal(state.boss.maxHp,max);
   assert.equal(state.boss.hp,max);
   assert.ok(state.players.every(p=>p.hp===180));
   for(let n=0;n<12&&state.phase==='play';n++){
    for(const p of state.players)game.answer(p.question.answer,p.index);
    game.tick(.379);
    assert.equal(game.getState().boss.hp,state.boss.hp);
    game.tick(.121);
    state=game.getState();
    if(!n)assert.equal(state.boss.hp,max-92*count);
    assert.equal(state.boss.maxHp,max);
    assert.equal(state.boss.hp,max-state.players.reduce((sum,p)=>sum+p.damage,0));
   }
   assert.equal(state.phase,'won');
   assert.equal(state.boss.hp,0);
   assert.equal(game.result().damage,max);
  }
 });
}
