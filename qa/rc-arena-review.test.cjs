'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {checkBoard,checkBattle,checkLog}=require('./rc-arena-review.cjs');
const arena=process.env.RC_ARENA_DIR||path.resolve(__dirname,'../.build/rc320/arena-final');
const ui=process.env.RC_ARENA_UI||arena+'-ui';
for(const engine of ['chromium','webkit']){
  const edge=engine==='chromium';
  const log=fs.readFileSync(path.join(ui,engine+'.log'),'utf8');
  const raw=JSON.parse(fs.readFileSync(path.join(arena,engine+'.json'),'utf8'));
  test(engine+' accepts the measured geometry, combat and UI records',()=>{
    assert.equal(checkBattle(raw,edge),138);
    assert.equal(checkLog(log,edge).passed,33);
  });
  for(const [name,change] of [
    ['overlapping choices',f=>f.seats[0].buttons[1].rect=f.seats[0].buttons[0].rect],
    ['boss enters the quiz area',f=>f.avatar[3]=f.lower[1]+3],
    ['gap between the arena and the panels',f=>f.upper[3]-=2],
    ['missing answer',f=>f.seats[2].buttons.pop()]
  ])test(engine+' rejects '+name,()=>{
    const f=structuredClone(raw.game.charge);
    change(f);
    assert.throws(()=>checkBoard(f),assert.AssertionError);
  });
  for(const [name,change] of [
    ['wrong pointer release',g=>g.events.find(e=>e[0]==='pointerup')[4]=9],
    ['premature hit',g=>g.down.boss--],
    ['lost lock after rotation',g=>g.landscape.settled.locked.pop()],
    ['duplicate question swap',g=>g.impact.swaps[1]++],
    ['different touch delivery',g=>g.landscape.settled.eventCount=edge?8:4]
  ])test(engine+' rejects '+name,()=>{
    const game=structuredClone(raw.game);
    change(game);
    assert.throws(()=>checkBattle({...raw,game},edge),assert.AssertionError);
  });
  test(engine+' rejects the wrong platform or a missing skill assertion',()=>{
    assert.throws(()=>checkLog(log,!edge),assert.AssertionError);
    assert.throws(()=>checkLog(log.replace('nova, thunder','missing'),edge),assert.AssertionError);
    assert.throws(()=>checkLog(log.replace('[] []','[] [clip]'),edge),assert.AssertionError);
  });
}
