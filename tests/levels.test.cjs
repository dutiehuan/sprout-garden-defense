const test = require('node:test');
const assert = require('node:assert/strict');
const {levels,plan,maps,preview} = require('../src/levels.js');
const {foeStats} = require('../src/roster.js');
test('五十关难度递增，时间线、行号和四波进度准确',()=>{
  assert.equal(new Set(levels.map(l=>l.name)).size,50);
  let last=0;
  for(let id=1;id<=50;id++){
    const {initial,queue,total,markers,times}=plan(id);
    assert.equal(total,initial.length+queue.length);
    assert.ok(total>last);
    last=total;
    assert.equal(times.length,4);
    assert.equal(markers.length,3);
    const all=initial.concat(queue);
    assert.ok(all.every(e=>Number.isInteger(e.row)&&e.row>=0&&e.row<5&&!!foeStats[e.type]));
    assert.deepEqual([...new Set(all.map(e=>e.row))].sort(),[0,1,2,3,4]);
    assert.ok(queue.every((e,i)=>e.time>=times[e.wave-1]&&(!i||e.time>queue[i-1].time)));
    markers.forEach((v,i)=>assert.equal(all[v].wave,i+2));
    assert.deepEqual(plan(id).queue,queue);
  }
  assert.throws(()=>plan(51));
});
test('十张地图各五关，每关第 3 波有一位小首领，地图末关第 4 波有专属最终首领',()=>{
 assert.equal(maps.length,10);
 assert.deepEqual(maps.map(m=>m.last),[5,10,15,20,25,30,35,40,45,50]);
 for(const {id,map} of levels){
  const {initial,queue}=plan(id);
  const rank=r=>[...initial,...queue].filter(e=>foeStats[e.type].rank===r);
  assert.deepEqual(rank('mini').map(e=>e.wave),[3]);
  assert.deepEqual(rank('final').map(e=>[e.wave,e.type]),id===map.last?[[4,map.boss]]:[]);
  assert.deepEqual(preview(id),[...new Set([...initial,...queue].map(e=>e.type))]);
 }
 assert.equal(new Set(levels.flatMap(l=>preview(l.id))).size,foeStats.length);
});
test('新敌人按进度出现，最终关有三次领主攻势',()=>{
 const types=id=>[...plan(id).initial,...plan(id).queue].map(e=>e.type);
 assert.ok(!types(2).includes(3)&&types(3).includes(3));
 assert.ok(!types(4).includes(4)&&types(5).includes(4));
 assert.equal(types(10).filter(t=>t===4).length,3);
});
