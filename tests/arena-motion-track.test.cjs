'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const src=['people-battle','people-plant-motion'].map(name=>
  fs.readFileSync(path.join(__dirname,'../src/'+name+'.js'),'utf8')).join('\n');
const {PeopleDefenseBattle:rules,peoplePlantTrack}=vm.runInNewContext(src+'\n({PeopleDefenseBattle,peoplePlantTrack})');
const close=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-8,actual+' != '+expected);

// Use actual scheduled hits and interruptions. Dispatch in people-screen.animate
// order, preserving the overshoot when an event falls between two frames.
function game(playerCount,options={}){
  const sim=rules.create({playerCount,random:()=>0,bossHp:8000,...options});
  const track=peoplePlantTrack(playerCount);
  sim.start();
  const preempted=[];
  function step(ms){
    const events=sim.tick(ms/1000);
    track.step(ms/1000,events,i=>preempted.push(i));
    for(const event of events){
      for(const i of event.interrupted||[])track.interrupt(i);
      track.react(event,Math.max(0,track.time-event.at));
    }
    if(sim.getState().phase!=='play')track.cancelAttacks();
    return events;
  }
  function channel(caster,target){
    assert.equal(sim.skill(caster),'aim');
    assert.ok(sim.target(caster,target));
    track.channel(caster,target,rules.channelTime);
  }
  function answer(i){
    const {shot}=sim.answer(sim.getState().players[i].question.answer,i);
    assert.ok(shot);
    const bolt=track.fire(i,Object.freeze(shot));
    assert.equal(bolt.duration,.38);
    assert.equal(bolt.windup,.11);
    return bolt;
  }
  // Reuse the same plant ID to detect accidental shared state across seats.
  return {step,channel,answer,preempted,state:sim.getState,pose:(i,reduced=false)=>track.pose(i,2,reduced)};
}
function settled(p){
  for(const key of ['wind','fire','draw','release','cast','focus','assist','kick'])close(p[key],0);
}

for(const count of [2,3,4])test(count+' seats: normal, nova and thunder can launch together with an ally skill',()=>{
  for(const [streak,combo] of [[1,undefined],[3,'nova'],[5,'thunder']]){
    const a=game(count),plant=count-1;
    for(let i=1;i<streak;i++){
      a.answer(plant);
      a.step(420); // correct answer lock in the arena
    }
    a.channel(0,plant);
    a.step(402);
    const before=a.state().boss.hp,bolt=a.answer(plant);
    assert.equal(bolt.skill?.id,combo);
    a.step(109);
    const ready=a.pose(plant);
    assert.ok(ready.wind>.98&&ready.focus>.98&&ready.kick<0);
    assert.equal(ready.fire+ready.cast,0);
    assert.ok(a.pose(0).assist>.98);
    a.step(1);
    for(const reduced of [true,false]){
      const p=a.pose(plant,reduced),caster=a.pose(0,reduced);
      assert.equal(p.combo,combo);
      assert.equal(p.wind+p.focus,0);
      close(p.fire,1);close(p.cast,1);
      assert.ok(p.kick>0);
      close(caster.assist,1);
      assert.equal(caster.fire+caster.cast,0);
      for(let j=1;j<plant;j++)settled(a.pose(j,reduced));
    }
    a.step(269);
    assert.equal(a.state().boss.hp,before);
    const [first]=a.step(1);
    assert.equal(first.player,plant);
    assert.equal(before-a.state().boss.hp,bolt.damage);
    a.step(17);
    assert.ok(a.state().players[0].channel);
    const [second]=a.step(1);
    assert.equal(second.player,0);assert.equal(second.plant,plant);
    assert.equal(before-a.state().boss.hp,bolt.damage+150);
    settled(a.pose(plant));settled(a.pose(0));
  }
});

test('staggered ally and self casts on one plant each start a new release',()=>{
  const a=game(3);
  a.channel(0,2);
  a.step(90);a.channel(1,2);
  a.step(130);a.channel(2,2);
  for(const gap of [292,90,130]){
    a.step(gap-1);
    const before=a.pose(2);
    assert.ok(before.focus>.99&&before.cast<.5);
    a.step(1);close(a.pose(2).cast,1);
    assert.equal(a.pose(0).cast+a.pose(1).cast,0);
  }
  assert.equal(a.pose(2).focus,0);
  const events=a.step(288);
  assert.deepEqual(Array.from(events,e=>[e.player,e.plant,e.damage]),[[0,2,150],[1,2,150],[2,2,150]]);
  for(let i=0;i<3;i++)settled(a.pose(i));
});

test('losing a caster during flight leaves the later cast on the same ally intact',()=>{
  const a=game(3,{players:[{hp:1},{},{}]});
  a.step(4400);
  a.channel(0,2);
  a.step(240);a.channel(1,2);
  a.step(359);
  assert.ok(a.pose(2).cast>0&&a.pose(2).focus>0);
  const [hurt]=a.step(1);
  assert.deepEqual([...hurt.interrupted],[0]);
  assert.equal(a.state().players[0].hp,0);
  settled(a.pose(0));close(a.pose(0).hit,1);
  assert.equal(a.pose(2).cast,0);
  assert.ok(a.pose(2).focus>0&&a.pose(1).assist>0);
  a.step(152);close(a.pose(2).cast,1);
  const events=a.step(288);
  assert.deepEqual(Array.from(events,e=>e.player),[1]);
  assert.equal(a.state().players[2].hp,150);
});

test('losing a shared target cancels linked channels but preserves unrelated attacks',()=>{
  const a=game(4,{players:[{hp:1},{},{},{}]});
  a.step(4900);
  a.channel(1,0);a.channel(2,0);a.channel(3,3);a.answer(1);
  const [hurt]=a.step(100);
  assert.deepEqual([...hurt.interrupted],[1,2]);
  settled(a.pose(0));settled(a.pose(2));
  assert.equal(a.pose(1).assist,0);assert.ok(a.pose(1).wind>0);
  a.step(10);close(a.pose(1).fire,1);
  assert.ok(a.pose(3).focus>0);a.step(402);close(a.pose(3).cast,1);
  const [hit]=a.step(288);
  assert.equal(hit.plant,3);
  assert.equal(8000-a.state().boss.hp,92+150);
});

test('one late frame crosses target death and projected release; immediate retarget survives the old hit',()=>{
  const a=game(2,{players:[{hp:1},{}]});
  a.step(4500);a.channel(1,0);
  a.step(480);
  assert.ok(a.pose(0).focus>0&&a.pose(1).assist>0);
  // P1 falls at 5000 ms. The interrupted cast was due to launch at 5012.
  const [hurt]=a.step(90);
  close(hurt.at,5);
  assert.deepEqual(a.preempted,[1]);
  settled(a.pose(0));settled(a.pose(1));
  close(a.pose(0).hit,(1-70/350)**2);
  a.channel(1,1);
  assert.equal(a.step(230).length,0);
  assert.equal(a.state().boss.hp,8000);
  assert.ok(a.pose(1).focus>0);
  a.step(282);
  close(a.pose(1).cast,1);settled(a.pose(0));
  const [hit]=a.step(288);
  assert.equal(hit.plant,1);
  assert.equal(a.state().boss.hp,7850);
  settled(a.pose(1));
});

test('only preempt sounds scheduled at or after the fatal hit, even in a single long frame',()=>{
  for(const [start,cancel] of [[4480,false],[4488,true],[4500,true]]){
    const a=game(2,{players:[{hp:1},{}]});
    a.step(start);a.channel(1,0);a.step(4980-start);
    const [hurt]=a.step(90);
    assert.deepEqual([...hurt.interrupted],[1]);
    assert.deepEqual(a.preempted,cancel?[1]:[]);
    settled(a.pose(0));settled(a.pose(1));
  }
});

test('paused repaints and a 100 ms late frame preserve fire, channel and hurt phases',()=>{
  const split=game(2),late=game(2);
  for(const a of [split,late]){
    a.step(4488);a.channel(1,0);
    a.step(402);a.answer(0);
    a.step(85);
    const paused=a.pose(0);
    for(let j=0;j<5;j++){
      a.step(0);
      assert.deepEqual(a.pose(0),paused);
    }
  }
  split.step(25);split.step(75);late.step(100);
  const normal=late.pose(0),reduced=late.pose(0,true);
  for(const p of [normal,reduced]){
    assert.ok(p.fire>0&&p.cast>0&&p.hit>0);
    close(p.hit,(1-75/350)**2);
  }
  assert.ok(reduced.kick>0&&reduced.kick<normal.kick);
  assert.ok(reduced.tm>0&&reduced.tm<normal.tm);
  for(const dt of [0,60,100,100,15]){
    split.step(dt);late.step(dt);
    for(const i of [0,1])for(const reduce of [true,false]){
      const p=late.pose(i,reduce),q=split.pose(i,reduce);
      for(const key of Object.keys(p))if(typeof p[key]==='number')close(p[key],q[key]);
    }
  }
  close(late.pose(0).hit,0);settled(late.pose(0));
});

test('settlement clears unlaunched attacks and preserves the final damage reaction',()=>{
  const win=game(2,{bossHp:1});
  win.answer(0);win.step(330);win.answer(1);win.channel(1,0);
  assert.ok(win.pose(1).wind>0&&win.pose(0).focus>0);
  win.step(50);
  assert.equal(win.state().phase,'won');
  const loss=game(2,{playerHp:1});
  loss.step(9400);loss.channel(1,1);
  loss.step(550);loss.answer(1);
  assert.ok(loss.pose(1).cast>0&&loss.pose(1).wind>0);
  loss.step(50);
  assert.equal(loss.state().phase,'lost');
  close(loss.pose(1).hit,1);
  for(const a of [win,loss])for(const dt of [0,60,100,100,100]){
    a.step(dt);settled(a.pose(0));settled(a.pose(1));
  }
  close(loss.pose(1).hit,0);
});
