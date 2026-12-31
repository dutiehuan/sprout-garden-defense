// node --test qa/check_webkit_beds.cjs — no capture, no writes
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {verify,checkRow}=require('./webkit_beds.cjs');
const {q,median,gaps,timing,pixels}=require('./bed_metrics.cjs');
const {order,variant,inputs,hash,pageFor}=require('./bed_fixture.cjs');
const {rows}=verify();

test('control is R2 and the readback hooks are absent from timing pages',()=>{
 assert.equal(hash(variant('once')),inputs.release);
 assert.notEqual(hash(variant('staged')),inputs.release);
 for(const plan of ['once','staged']){
  assert.doesNotMatch(pageFor(plan,false),/window\.bed(?:Snapshot|Read|Write)/);
  assert.match(pageFor(plan,true),/await window\.bedSnapshot\(frame\)/);
 }
 assert.deepEqual(order.filter((_,i)=>i%2===0).map(j=>j.plan[0]).join(''),'ososos'+'sososo');
});
test('nearest rank and even pair median are distinct',()=>{
 assert.equal(q(Array.from({length:60},(_,i)=>60-i)),57);
 assert.equal(median([-3,-1,0,6]),-.5);
 assert.throws(()=>q([]));
});
test('do not bridge a missing frame or wave',()=>{
 assert.throws(()=>gaps([{frame:7230,raf:1,end:2},{frame:9131,raf:11,begin:11}]));
});
test('one paired timing window per wave and treatment, no pixel run mixed in',()=>{
 for(const [i,w] of timing(rows).entries()){
  for(const s of [w.all.once,w.all.staged]){
   assert.equal(s.work.n,720);
   assert.equal(s.raf.n,708);
   assert.equal(s.noAdjacent.n,i?684:708);
   assert.equal(s.cross.n,i?72:48);
   assert.equal(s.warmFirst.n,12);
  }
  assert.equal(w.batches[0].once.raf.n,354);
  assert.equal(w.batches[1].staged.work.n,360);
  assert.equal(w.paired.changes.gapP95.delta.length,12);
  assert.equal(new Set(w.paired.omitTwo.map(r=>r.omitted.join(','))).size,66);
  assert.deepEqual([...w.byFirst.once.pairs,...w.byFirst.staged.pairs].sort((x,y)=>x-y),
   Array.from({length:12},(_,k)=>k+1));
 }
});
test('the base and staged atlases and all individual warm and timed frames agree',()=>{
 const result=pixels(rows);
 assert.equal(result.atlasEqual,true);
 assert.equal(result.matched,168);
 assert.equal(result.slot32At9168,8);
 assert.equal(new Set(rows.at(-1).pixels.trace.map(t=>t.screen)).size,168);
});
test('reject state, timing, warm-up ID, visibility and pair changes',()=>{
 for(const mutate of [
  r=>r.states[37][10]++, r=>r.frames[55].ms++,r=>r.warmups[24].frame++,
  r=>r.frames[3].raf=r.frames[2].raf,r=>r.job.pair++,r=>r.opacity='0',
  r=>r.costs.fill(1),r=>r.visible=false
 ]){
  const bad=structuredClone(rows[0]);
  mutate(bad);
  assert.throws(()=>checkRow(bad,0));
 }
});
test('detect a changed RGBA digest and a changed atlas independently',()=>{
 const probes=structuredClone(rows.slice(-2)),p=probes[1].pixels;
 p.trace[145].screen='0'.repeat(64);
 p.atlas='0'.repeat(64);
 const out=pixels(probes);
 assert.equal(out.atlasEqual,false);
 assert.ok(out.differences.includes(p.trace[145].frame));
});
test('reject unwritten slots, repeated writes, missing ink and an incomplete trace',()=>{
 for(const change of [
  p=>p.trace[0].reads.push(p.trace[1].writes[0]),p=>p.trace[3].writes.push(p.trace[0].writes[0]),
  p=>p.ink[31]=0,p=>p.trace.pop()
 ]){
  const probes=structuredClone(rows.slice(-2));
  change(probes[1].pixels);
  assert.throws(()=>pixels(probes));
 }
});
