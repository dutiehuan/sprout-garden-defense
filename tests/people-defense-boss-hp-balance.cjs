'use strict';
const assert=require('node:assert/strict');
const {battle,bossHP}=require('./people-defense-balance.cjs');
const difficulty=require('../src/people-defense-difficulty.js');

// 与原多人平衡基线使用同一组种子。答题正误与抽题、首领选人使用独立随机流。
const runs=300;
const profiles={
  quiz:{interval:6,accuracy:.60,skills:false},
  support:{interval:6,accuracy:.60,skills:true},
  fluent:{interval:5,accuracy:.75,skills:false}
};
function rng(seed){
  let value=seed;
  return ()=>((value=Math.imul(value,1664525)+1013904223>>>0)/4294967296);
}

function play(options,seed,{interval,accuracy,skills}){
  const roll=rng(seed*7919);
  const game=battle.create({...options,random:rng(seed)});
  let state=game.start();
  assert.equal(state.boss.maxHp,options.bossHp);
  assert.equal(state.boss.hp,state.boss.maxHp);
  while(state.phase==='play'&&state.time<600){
    game.tick(interval);
    state=game.getState();
    if(state.phase!=='play'||state.time>=600)break;
    for(const p of state.players){
      const correct=roll()<accuracy;
      if(!p.hp)continue;
      game.answer((p.question.answer+(correct?0:1))%3,p.index);
      if(skills&&game.skill(p.index)==='aim')assert.ok(game.target(p.index,p.index));
    }
  }
  assert.ok(['won','lost'].includes(state.phase),'模拟超时，种子 '+seed);
  assert.equal(state.boss.hp,options.bossHp-game.result().damage);
  return {won:state.phase==='won',seconds:state.time,remaining:state.boss.hp};
}

// 开局即按、每 420 ms 全员答对，首轮各自施放一次技能。独立检查最短答对锁，
// 避免把正常阅读时间误算为没有秒杀的保证。
function opening(options){
  const game=battle.create({...options,random:rng(1)});
  game.start();
  let afterThree;
  for(let turn=1;turn<=12;turn++){
    for(const p of game.getState().players){
      assert.ok(game.answer(p.question.answer,p.index).correct);
      if(turn===1){
        assert.equal(game.skill(p.index),'aim');
        assert.ok(game.target(p.index,p.index));
      }
    }
    game.tick(.42);
    const state=game.getState();
    if(turn<=3)assert.equal(state.phase,'play','前 '+turn+' 答过早击败首领');
    if(turn===3){
      afterThree=state.boss.hp;
      assert.equal(afterThree,options.bossHp-options.playerCount*(92+104+244+150));
      assert.ok(afterThree>0);
    }
    if(state.phase==='won')return {afterThree,turns:turn,seconds:+state.time.toFixed(2)};
  }
  assert.fail('全员连续答对 12 次仍未通关');
}

function sample(options,profile){
  let wins=0,total=0;
  const times=[];
  for(let seed=1;seed<=runs;seed++){
    const game=play(options,seed,profile);
    wins+=Number(game.won);
    times.push(game.seconds);
    total+=game.seconds;
  }
  times.sort((a,b)=>a-b);
  return {wins,winPct:+(100*wins/runs).toFixed(2),avgSeconds:+(total/runs).toFixed(2),
    p95Seconds:+times[Math.ceil(runs*.95)-1].toFixed(2)};
}

function report(){
  const rows=[];
  for(const count of [2,3,4])for(const rank of ['mini','final'])for(const key of ['easy','normal','hard']){
    const base={playerCount:count,playerHp:180,bossHp:bossHP({rank},count)};
    let previous;
    for(const health of ['short','standard','long']){
      const percent=difficulty.healthPresets[health].percent;
      const options=difficulty.options(base,key,health);
      const hp=options.bossHp;
      const label=[count,rank,key,health].join('/');
      assert.equal(hp,Math.round((rank==='final'?1200:900)*count*{easy:80,normal:100,hard:115}[key]*percent/10000),label);
      const {afterThree,turns,seconds}=opening(options);
      const fast=play(options,1,{interval:2,accuracy:1,skills:true});
      const idle=play(options,1,{interval:600});
      assert.ok(fast.won&&fast.seconds>=8&&fast.seconds<=24,label+' 快手时长异常');
      assert.ok(!idle.won&&idle.remaining===hp,label+' 挂机异常');
      const row={count,rank,key,health,percent,hp,afterThree,limitTurns:turns,limitSeconds:seconds,fastSeconds:+fast.seconds.toFixed(2),
        idleSeconds:+idle.seconds.toFixed(2)};
      for(const [name,profile] of Object.entries(profiles))row[name]=sample(options,profile);
      // 困难档允许低正确率队伍战败，但每组均须存在仅答题通关路径。
      assert.ok(row.quiz.wins>0&&row.support.wins>=row.quiz.wins,label+' 技能收益异常');
      assert.ok(row.support.wins>=.9*runs&&row.fluent.wins>=.75*runs,label+' 难以通关');
      assert.ok(row.support.p95Seconds<=120&&row.fluent.p95Seconds<=120,label+' 战斗过长');
      if(previous){
        assert.equal(row.idleSeconds,previous.idleSeconds,label+' 血量档改变了首领攻击');
        assert.ok(hp>previous.hp&&row.support.avgSeconds>previous.support.avgSeconds,label+' 档位未拉开');
        for(const name of Object.keys(profiles))
          assert.ok(row[name].wins<=previous[name].wins,label+' 血量增加反而更易取胜');
      }
      rows.push(row);
      previous=row;
    }
  }
  return {runs,profiles,rows};
}

if(require.main===module){
  const result=report();
  if(process.argv.includes('--json'))console.log(JSON.stringify(result));
  else{
    console.log('每组种子 1–'+runs+'，每格为胜率 / 平均局长（秒，含败局）。技能在答题后可用即自施。');
    console.log('另以种子 1 验证开局 420 毫秒连续全对加首次技能、每 2 秒全对加技能和全员挂机。');
    const cell=group=>group.winPct+'% / '+group.avgSeconds;
    console.table(result.rows.map(r=>({
      人数:r.count,首领:r.rank,难度:r.key,血量档:r.percent+'%',满血:r.hp,三答余血:r.afterThree,
      极限轮数:r.limitTurns,极限秒:r.limitSeconds,快手秒:r.fastSeconds,挂机秒:r.idleSeconds,
      '6秒60%':cell(r.quiz),'6秒60%+技能':cell(r.support),'5秒75%':cell(r.fluent)
    })));
  }
}
module.exports={report};
