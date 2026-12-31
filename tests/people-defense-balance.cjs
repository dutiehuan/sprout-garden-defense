'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const Difficulty=require('../src/people-defense-difficulty.js');

// Shared with the browser fixture. Patch the running copy only, and fail if an
// anchor moves instead of silently simulating a different combat implementation.
function wireBattle(source){
  const start=source.indexOf('const PeopleDefenseBattle =');
  const end=source.indexOf('const createPeopleDefenseBattle=',start);
  assert.ok(start>=0&&end>start,'找不到多人战斗模块');
  let body=source.slice(start,end);
  if(body.includes('options.attackPeriod')&&body.includes('options.scaleAttack'))return source;
  function replace(before,after){
    assert.equal(body.split(before).length,2,'多人战斗锚点应唯一 '+before);
    body=body.replace(before,after);
  }
  replace('descent=.55, period=5;', 'descent=.55, defaultPeriod=5;');
  replace('function create(options={}){',
    'function create(options={}){\n    const period=Number.isFinite(options.attackPeriod)&&'+
    'options.attackPeriod>windup+descent?options.attackPeriod:defaultPeriod;');
  replace('const attack={skill:special?pick(bossSkills):basic,',
    'const baseSkill=special?pick(bossSkills):basic;\n'+
    '        const attack={skill:options.scaleAttack?options.scaleAttack(baseSkill):baseSkill,');
  return source.slice(0,start)+body+source.slice(end);
}

const read=name=>fs.readFileSync(path.join(__dirname,'../src',name+'.js'),'utf8');
const battle=vm.runInNewContext(wireBattle(read('people-battle'))+'\nPeopleDefenseBattle');
const bossHP=vm.runInNewContext(read('people-screen').match(/function peopleBossHP\([^]*?\n\}/)[0]+'\npeopleBossHP');
function rng(seed){
  let value=seed;
  return ()=>((value=Math.imul(value,1664525)+1013904223>>>0)/4294967296);
}

// Keep questions/targets and player accuracy on different random streams. A
// faster enemy should not also change the answers given by the same team.
function simulate({count,rank,key,seed=1,interval=6,accuracy=.60,skills=false}){
  const base={playerCount:count,playerHp:180,bossHp:bossHP({rank},count),random:rng(seed)};
  const opts=Difficulty.options(base,key);
  const rolls=rng(seed*7919);
  const game=battle.create(opts);
  let state=game.start();
  while(state.phase==='play'&&state.time<600){
    game.tick(interval);
    state=game.getState();
    if(state.phase!=='play')break;
    for(const p of state.players){
      const correct=rolls()<accuracy;
      if(!p.hp)continue;
      const choice=(p.question.answer+(correct?0:1))%3;
      game.answer(choice,p.index);
      if(skills&&game.skill(p.index)==='aim')game.target(p.index,p.index);
    }
  }
  assert.ok(['won','lost'].includes(state.phase),'战斗超时');
  return {won:state.phase==='won',seconds:state.time,bossHp:opts.bossHp,remaining:state.boss.hp};
}

function report(runs=300){
  const rows=[];
  for(const count of [2,3,4])for(const rank of ['boss','final']){
    for(const key of Object.keys(Difficulty.presets)){
      const idle=simulate({count,rank,key,interval:600});
      assert.ok(!idle.won&&idle.remaining===idle.bossHp);
      let wins=0,support=0,total=0;
      for(let seed=1;seed<=runs;seed++){
        const setup={count,rank,key,seed};
        const game=simulate(setup);
        wins+=Number(game.won);
        total+=game.seconds;
        support+=Number(simulate({...setup,skills:true}).won);
      }
      rows.push({count,rank,key,hp:idle.bossHp,idleSeconds:+idle.seconds.toFixed(1),
        wins,supportWins:support,avgSeconds:+(total/runs).toFixed(2)});
    }
  }
  return rows;
}
module.exports={wireBattle,battle,bossHP,simulate,report};
if(require.main===module){
  const rows=report();
  console.log('每组 300 个相同种子，180 生命/席，每 6 秒答题一次，正确概率 60%。wins 为仅答题，supportWins 为答题后可用即对自己施放技能，avgSeconds 为仅答题平均局长，idleSeconds 为完全挂机至团灭（种子 1）。');
  console.table(rows);
  for(let i=0;i<rows.length;i+=3){
    const [easy,normal,hard]=rows.slice(i,i+3);
    assert.ok(easy.idleSeconds>normal.idleSeconds&&normal.idleSeconds>hard.idleSeconds);
    // Small differences in high-win groups can saturate. Check separation
    // over all team sizes as well as ordering in the individual groups.
    assert.ok(easy.wins>=normal.wins&&normal.wins>hard.wins);
    for(const row of [easy,normal,hard])assert.ok(row.supportWins>=row.wins);
  }
  const wins=key=>rows.filter(r=>r.key===key).reduce((sum,r)=>sum+r.wins,0);
  assert.ok(wins('easy')>wins('normal')&&wins('normal')>wins('hard'));
}
