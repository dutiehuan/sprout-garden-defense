'use strict';
const assert=require('node:assert/strict');
const {control,plans,starts}=require('./bed_fixture.cjs');

function q(values,p=.95){
 assert.ok(values.length && p>0 && p<=1);
 return [...values].sort((a,b)=>a-b)[Math.ceil(values.length*p)-1];
}
const sum=values=>values.reduce((a,b)=>a+b,0);
const median=values=>(q(values,.5)+[...values].sort((a,b)=>a-b)[Math.floor(values.length/2)])/2;
function stats(values){
 assert.ok(values.every(v=>Number.isFinite(v)&&v>=0));
 return {n:values.length,min:Math.min(...values),median:median(values),p95:q(values),p99:q(values,.99),max:Math.max(...values)};
}
function gaps(frames){
 return frames.slice(1).map((next,i)=>{
  const f=frames[i];
  assert.equal(next.frame,f.frame+1);
  assert.ok(next.raf>f.raf && next.begin>=f.end);
  return {frame:f.frame,raf:next.raf-f.raf,entry:next.begin-f.begin,after:next.begin-f.end,ms:f.ms};
 });
}
function windows(rows,i){
 const crossings=control.crossings.filter(c=>Math.floor(c.i/60)===i).map(c=>c.i%60);
 return rows.map(row=>{
  const warm=row.warmups.slice(i*24,i*24+24),timed=row.frames.slice(i*60,i*60+60);
  const work=timed.map(f=>f.ms);
  return {pair:row.job.pair,initial:row.initial,warm:warm.map(f=>f.ms),
   firstGap:warm[1].raf-warm[0].raf,warmTotal:sum(warm.map(f=>f.ms)),warmPeak:Math.max(...warm.map(f=>f.ms)),
   warmElapsed:timed[0].begin-warm[0].begin,work,cross:crossings.map(j=>work[j]),gaps:gaps(timed)};
 });
}
function pool(wins){
 const all=wins.flatMap(w=>w.gaps),long=all.filter(g=>g.raf>25);
 const other=all.filter(g=>![9167,9168].includes(g.frame));
 const byKey=key=>stats(wins.flatMap(w=>w[key]));
 return {initial:byKey('initial'),warmFirst:stats(wins.map(w=>w.warm[0])),firstGap:byKey('firstGap'),
  firstFive:stats(wins.map(w=>sum(w.warm.slice(0,5)))),nextFour:stats(wins.map(w=>sum(w.warm.slice(1,5)))),
  warmTotal:byKey('warmTotal'),
  warmPeak:byKey('warmPeak'),warmElapsed:byKey('warmElapsed'),
  first:stats(wins.map(w=>w.work[0])),work:byKey('work'),cross:byKey('cross'),
  frame9168:other.length===all.length?null:stats(wins.map(w=>w.work[37])),
  raf:stats(all.map(g=>g.raf)),entry:stats(all.map(g=>g.entry)),after:stats(all.map(g=>g.after)),
  noAdjacent:stats(other.map(g=>g.raf)),over19:all.filter(g=>g.raf>19).length,
  excess19:sum(all.map(g=>Math.max(g.raf-19,0))),over25:long.length,shortWork:long.filter(g=>g.ms<=2).length,
  over33:all.filter(g=>g.raf>33).length};
}
function paired(a,b){
 assert.deepEqual(a.map(w=>w.pair),b.map(w=>w.pair));
 const metrics={firstWarm:w=>w.warm[0],firstFive:w=>sum(w.warm.slice(0,5)),nextFour:w=>sum(w.warm.slice(1,5)),warmTotal:w=>w.warmTotal,
  workP95:w=>q(w.work),gapP95:w=>q(w.gaps.map(g=>g.raf))};
 const changes={};
 for(const [key,metric] of Object.entries(metrics)){
  const delta=a.map((w,i)=>metric(b[i])-metric(w));
  changes[key]={delta,median:median(delta),lower:delta.filter(v=>v<0).length,equal:delta.filter(v=>v===0).length,
   higher:delta.filter(v=>v>0).length};
 }
 function omitOne(pick){
  const diff=a.map((_,i)=>{
   const p95=wins=>q(wins.filter((_,j)=>i!==j).flatMap(pick));
   return p95(b)-p95(a);
  });
  return [Math.min(...diff),Math.max(...diff)];
 }
 // Exclude entire pairs symmetrically. Never join the two sides of a gap.
 const omitTwo=[];
 for(let i=0;i<a.length;i++)for(let j=i+1;j<a.length;j++){
  const p95=ws=>q(ws.filter((_,k)=>k!==i&&k!==j).flatMap(w=>w.gaps.map(g=>g.raf)));
  omitTwo.push({omitted:[i+1,j+1],delta:p95(b)-p95(a)});
 }
 const diffs=omitTwo.map(x=>x.delta);
 return {changes,omitOneRaf:omitOne(w=>w.gaps.map(g=>g.raf)),omitOneWork:omitOne(w=>w.work),
  omitTwoRaf:[Math.min(...diffs),Math.max(...diffs)],omitTwo};
}
function timing(rows){
 const timed=rows.filter(row=>!row.job.pixels);
 assert.equal(timed.length,24);
 return starts.map((start,i)=>{
  const [once,staged]=plans.map(plan=>windows(timed.filter(r=>r.job.plan===plan),i));
  const pairs=Array.from({length:12},(_,k)=>k);
  for(const wins of [once,staged])assert.deepEqual(wins.map(w=>w.pair),pairs);
  const group=(from,to)=>({once:pool(once.slice(from,to)),staged:pool(staged.slice(from,to))});
  const byFirst=Object.fromEntries(plans.map(plan=>{
   const ids=timed.filter((row,j)=>j%2===0&&row.job.plan===plan).map(row=>row.job.pair);
   assert.equal(ids.length,6);
   const select=ws=>pool(ws.filter(w=>ids.includes(w.pair)));
   return [plan,{pairs:ids.map(id=>id+1),once:select(once),staged:select(staged)}];
  }));
  const detail=wins=>wins.map(w=>({pair:w.pair+1,initial:w.initial,warmFirstFive:w.warm.slice(0,5),firstGap:w.firstGap,
   warmTotal:w.warmTotal,warmPeak:w.warmPeak,first:w.work[0],work95:q(w.work),raf95:q(w.gaps.map(g=>g.raf)),
   over25:w.gaps.filter(g=>g.raf>25).length,over33:w.gaps.filter(g=>g.raf>33).length,
   ...(i?{frame9168:w.work[37]}:{})}));
  return {wave:i+3,start,all:group(0,12),batches:[group(0,6),group(6,12)],byFirst,paired:paired(once,staged),
   runs:{once:detail(once),staged:detail(staged)}};
 });
}
function pixels(rows){
 const probes=rows.filter(r=>r.job.pixels);
 assert.deepEqual(probes.map(r=>r.job.plan),plans);
 const [a,b]=probes.map(r=>r.pixels);
 const sha=/^[0-9a-f]{64}$/;
 const schedule={};
 for(const [i,sample] of [a,b].entries()){
  assert.match(sample.atlas,sha);
  assert.equal(sample.slots.length,45);
  assert.equal(sample.ink.length,45);
  assert.ok(sample.ink.every(n=>Number.isInteger(n)&&n>0));
  const seen=new Set(),changes=[];
  assert.equal(sample.trace.length,168);
  for(const [k,t] of sample.trace.entries()){
   assert.equal(t.frame,starts[Math.floor(k/84)]-24+k%84);
   assert.match(t.screen,sha);
   if(t.writes.length)changes.push({frame:t.frame,added:t.writes.length});
   for(const cell of t.writes){
    assert.ok(Number.isInteger(cell)&&cell>=0&&cell<45&&!seen.has(cell),'invalid or repeated write');
    seen.add(cell);
   }
   assert.equal(t.count,seen.size);
   assert.ok(t.reads.length&&t.reads.every(cell=>seen.has(cell)),'read before build');
   if(t.frame===9168)assert.ok(t.reads.includes(32)&&!t.writes.length);
  }
  assert.equal(seen.size,45);
  assert.deepEqual(changes,Array.from({length:i?5:1},(_,j)=>({frame:7147+j,added:i?9:45})));
  schedule[plans[i]]=changes;
 }
 assert.deepEqual(a.dimensions,b.dimensions);
 assert.deepEqual(a.slots,b.slots);
 assert.deepEqual(a.ink,b.ink);
 assert.deepEqual(a.trace.map(t=>t.reads),b.trace.map(t=>t.reads));
 const differences=a.trace.filter((t,k)=>t.screen!==b.trace[k].screen).map(t=>t.frame);
 return {schedule,atlasEqual:a.atlas===b.atlas,dimensions:a.dimensions,inkMin:Math.min(...a.ink),
  frames:a.trace.length,matched:a.trace.length-differences.length,differences,
  blits:sum(a.trace.map(t=>t.reads.length)),slot32At9168:a.trace.find(t=>t.frame===9168).reads.indexOf(32)+1};
}
module.exports={q,median,stats,gaps,windows,pool,paired,timing,pixels};
