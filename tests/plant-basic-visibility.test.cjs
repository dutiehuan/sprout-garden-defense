'use strict';

const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const basicCase=require('./plant-visibility-fixture.cjs');
const source=['engine','canvas','roster','levels','abilities','units','battle','skill-panel']
 .map(name=>fs.readFileSync(path.join(__dirname,'../src/'+name+'.js'),'utf8')).join('\n');
const el={getContext:()=>({})};
const a=vm.runInNewContext(source+'\nfunction sound(){}\nMath.random=seeded(356);\n'+basicCase.toString()+
 '\n({basicCase,seeds,get game(){return game},plantStep,put,spawn,reset,CW,midY,age:dt=>engine.stepParticles(game.fx,dt,false)})',
 {document:{getElementById:()=>el,createElement:()=>el}});
assert.equal(a.seeds.length,58);

for(const seed of a.seeds){
 test('普攻可见实体及生效反馈 '+seed.id+' '+seed.name,()=>{
  const report=a.basicCase(seed.id);
  assert.ok(report.sustain.frame-report.release.frame>=10);
  assert.ok(report.duration>=.4&&report.after.frame-report.impact.frame>=9);
  if(seed.shot){
   const close=a.basicCase(seed.id,undefined,true);
   assert.equal(close.hitKind,'seedHit');
   assert.equal(close.after.count,close.impact.count);
  }
 });
}
test('月霜菇在边排、末列、贴身以及四格边界即时判定，空放和冷却均不发光',()=>{
 for(const row of [0,2,4])for(const col of [1,8]){
  a.reset(1);const g=a.game;
  g.plants=[];g.foes=[];g.phase='play';g.sky=99;
  const p=a.put(12,row,col),dt=1/60;
  p.timer=0;p.roll=99;
  const extra=[a.spawn(row,0,p.x-10.01),a.spawn(row,0,p.x+4*a.CW+.01),
   a.spawn(row===0?2:row-2,0,p.x+10)];
  a.spawn(row,0,p.x+3).hp=0;
  a.plantStep(dt,true);
  assert.equal(g.fx.length,0);assert.equal(p.timer,0);
  const inside=[a.spawn(row,0,p.x-10),a.spawn(row,0,p.x+4*a.CW)];
  for(const side of [row-1,row+1])if(side>=0&&side<5)inside.push(a.spawn(side,0,p.x+10));
  inside[0].slow=5;
  a.plantStep(dt,true);
  assert.equal(g.shots.length,0);
  assert.equal(g.fx.filter(f=>f.kind==='moonRing'&&f.life>=.8&&f.row===row).length,1);
  assert.equal(g.fx.filter(f=>f.kind==='iceBloom'&&f.life>=.7).length,inside.length);
  assert.deepEqual(inside.map(e=>e.maxHp-e.hp),inside.map(()=>28));
  assert.deepEqual(inside.map(e=>e.slow),inside.map((_,i)=>i?2.6:5));
  for(let i=0;i<119;i++)a.plantStep(dt,true);
  assert.equal(g.fx.length,0);
  assert.ok(inside.every(e=>e.maxHp-e.hp===28));
  a.plantStep(dt,true);
  assert.ok(inside.every(e=>e.maxHp-e.hp===56));
  assert.ok(extra.every(e=>e.hp===e.maxHp&&e.slow===0));
  assert.equal(g.fx.filter(f=>f.kind==='moonRing').length,1);
 }
});
test('无伤员时不虚报治疗，防御和反击在未受啃咬时不主动射击',()=>{
 for(const s of a.seeds.filter(s=>[3,6,8].includes(s.id)||['mend','thorns','guard'].includes(s.trait))){
  a.reset(1);const g=a.game;
  g.plants=[];g.foes=[];g.phase='play';
  const p=a.put(s.id,2,1);
  p.timer=0;p.roll=99;
  a.spawn(2,0,p.x+300);
  a.plantStep(1/60,true);
  assert.equal(g.fx.length+g.shots.length,0,s.name);
 }
});
