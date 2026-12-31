'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const fs=require('node:fs');
const vm=require('node:vm');
const difficulty=require('../src/people-defense-difficulty.js');
const {battle,bossHP,wireBattle,simulate}=require('./people-defense-balance.cjs');
const read=name=>fs.readFileSync(require.resolve('../src/'+name+'.js'),'utf8');
const table=[
  ['easy','简单',80,80,6,14,[24,19,22]],
  ['normal','普通',100,100,5,18,[30,24,27]],
  ['hard','困难',115,120,4.5,22,[36,29,32]]
];

test('难度名单固定，非法键回退普通，试调和重赛不重复缩放',()=>{
  for(const key of [null,'3','toString','__proto__',['easy'],{},Symbol(),undefined]){
    assert.equal(difficulty.normalize(key),'normal');
    assert.equal(difficulty.options({bossHp:1800},key).bossHp,1800);
  }
  const base=Object.freeze({bossHp:690,playerHp:180,playerCount:2});
  const hard=difficulty.options(base,'hard');
  assert.equal(hard.bossHp,794);
  assert.equal(difficulty.options(hard,'hard').bossHp,794);
  assert.equal(difficulty.options(hard,'easy').bossHp,552);
  assert.equal(difficulty.options(hard,'normal').bossHp,690);
  assert.throws(()=>difficulty.options({bossHp:NaN},'easy'),RangeError);
  assert.throws(()=>{difficulty.presets.easy.hpPercent=0},TypeError);
});

test('独立僵灵生命按比例保留，复原和倒下状态不重复应用',()=>{
  const foe={hp:345,maxHp:690};
  assert.equal(difficulty.scaleFoe(foe,'hard'),foe);
  assert.deepEqual(foe,{hp:397,maxHp:794,scaledFor:'hard'});
  assert.deepEqual(difficulty.scaleFoe(JSON.parse(JSON.stringify(foe)),'hard'),foe);
  assert.deepEqual(difficulty.scaleFoe({hp:0,maxHp:100},'easy'),{hp:0,maxHp:80,scaledFor:'easy'});
  assert.throws(()=>difficulty.scaleFoe({hp:1,maxHp:0},'easy'),RangeError);
});

test('设置路键名、标签、生命倍率和普通僵灵接口兼容',t=>{
  if(!fs.existsSync(__dirname+'/../src/game-settings-difficulty.js'))return t.skip('尚未合并设置路');
  const settings=require('../src/game-settings-difficulty.js');
  const linked=vm.runInNewContext(read('people-defense-difficulty')+'\nPeopleDefenseDifficulty',
    {GameSettingsDifficulty:settings});
  assert.deepEqual(Object.keys(settings.presets),Object.keys(difficulty.presets));
  for(const [key,profile] of Object.entries(settings.presets)){
    for(const field of ['label','hpMultiplier','hpPercent']){
      assert.equal(difficulty.presets[key][field],profile[field]);
    }
    const foe={hp:345,maxHp:690};
    const expected=settings.scaleFoe({...foe},key);
    assert.deepEqual(linked.scaleFoe({...foe},key),expected);
    assert.deepEqual(difficulty.scaleFoe({...foe},key),expected);
  }
});

for(const [key,label,hp,attack,period,orb,special] of table){
  test(label+' · 2–4 人两种首领，真实蓄力、发射、扣血、普攻和三种群攻',()=>{
    const preset=difficulty.presets[key];
    assert.deepEqual([preset.label,preset.hpPercent,preset.attackPercent,preset.attackPeriod],[label,hp,attack,period]);
    for(const count of [2,3,4])for(const rank of ['boss','final']){
      const base=bossHP({rank},count);
      for(const [i,damage] of special.entries()){
        const options=difficulty.options({bossHp:base,playerCount:count,playerHp:180,random:()=>i/3},key);
        const instance=battle.create(options);
        const state=instance.start();
        assert.equal(state.boss.hp,(rank==='final'?1200:900)*count*hp/100);
        assert.equal(state.boss.maxHp,state.boss.hp);
        const events=instance.tick(2*period);
        const hurts=events.filter(e=>e.kind==='hurt');
        assert.equal(hurts.length,1+count);
        assert.ok(Math.abs(hurts[0].at-period)<1e-8);
        assert.equal(hurts[0].damage,orb);
        assert.equal(hurts[0].skill.id,'orb');
        for(const event of hurts.slice(1)){
          assert.ok(Math.abs(event.at-2*period)<1e-8);
          assert.equal(event.damage,damage);
          assert.equal(event.skill.id,battle.bossSkills[i].id);
        }
        for(const event of events.filter(e=>e.kind==='windup'||e.kind==='launch')){
          assert.equal(event.skill.damage,event.skill.id==='orb'?orb:damage);
        }
        for(const p of instance.getState().players){
          assert.equal(p.hp,180-damage-(p.index===hurts[0].player?orb:0));
          assert.equal(instance.answer(p.question.answer,p.index).shot.damage,92);
        }
      }
    }
    assert.deepEqual(Array.from(battle.bossSkills,s=>s.damage),[30,24,27]);
  });
}

test('普通档与未指定难度行为一致，错误节奏不会造成无穷事件',()=>{
  const source=read('people-battle');
  assert.equal(wireBattle(wireBattle(source)),wireBattle(source));
  const original=vm.runInNewContext(source+'\nPeopleDefenseBattle');
  const base={playerCount:4,playerHp:180,bossHp:3600,random:()=>.65};
  function play(api,options){
    const round=api.create(options);
    round.start();
    return JSON.stringify([round.tick(120),round.result()]);
  }
  const reference=play(original,base);
  assert.equal(play(battle,difficulty.options(base,'normal')),reference);
  for(const attackPeriod of [undefined,0,-2,1,Infinity,NaN])assert.equal(play(battle,{...base,attackPeriod}),reference);
});

test('同种子复现，完美答题能过困难，挂机三档依次更早团灭',()=>{
  for(const count of [2,3,4])for(const rank of ['boss','final']){
    const entry={count,rank,key:'hard',seed:37};
    assert.deepEqual(simulate(entry),simulate(entry));
    assert.ok(simulate({...entry,accuracy:1}).won);
    const [easy,normal,hard]=table.map(([key])=>simulate({...entry,key,interval:600}).seconds);
    assert.ok(easy>normal&&normal>hard);
  }
});
