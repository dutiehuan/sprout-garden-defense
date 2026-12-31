'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=['engine','canvas','roster','levels','abilities','units','battle','skill-panel','menu']
 .map(n=>fs.readFileSync(path.join(__dirname,'../src/'+n+'.js'),'utf8')).join('\n');
const scenario=new vm.Script(source+`
 const profile={last:1};
 const sounds=[];
 function sound(s){sounds.push(s)}
 function save(){}
 function cleanDeck(ids){return ids}
 Math.random=seeded(350);
 inGarden=true;
 function begin(id){
  reset(1,[id,1].filter((v,i,a)=>a.indexOf(v)===i));
  game.phase='play';game.ticket=1;
  game.plants=[];game.foes=[];game.drops=[];
  sounds.length=0;
  return put(id,2,0);
 }
 function reload(){
  checkpoint();
  if(!restoreBattle())throw Error('Mid-flight checkpoint rejected');
 }
 ({get game(){return game},seeds,sounds,begin,reload,fireSeed,flySeed,spawn,battleStep,targetSkill,midY,
   setSpeed:n=>{speed=n},skillStep,plantStep,foeSigns,foeStats,hurt})
`);
function garden(){
 const el={getContext:()=>({})};
 return scenario.runInNewContext({document:{getElementById:()=>el,createElement:()=>el},window:{addEventListener(){}}});
}
const dt=1/60;

test('直射和连发越过整个目标时只命中最近的活物，逆序和大步长不穿墙',()=>{
 const a=garden();
 for(const seed of a.seeds.filter(s=>s.flight==='straight'||s.flight==='burst')){
  const p=a.begin(seed.id),back=a.spawn(2,10,915),front=a.spawn(2,10,630);
  a.spawn(2,10,535).hp=0;
  a.fireSeed(p);
  const b=a.game.shots[0];
  a.flySeed(b,1.5);
  assert.equal(b.dead,true,seed.name);
  assert.ok(Math.abs(b.x-(630-34))<1e-7,seed.name);
  assert.equal(front.maxHp-front.hp,b.damage??seed.damage,seed.name);
  assert.equal(back.hp,back.maxHp,seed.name);
 }
});

test('五种追踪弹换行时限速转向，重新出现的同排挡弹者须与弹道实际相交',()=>{
 const a=garden();
 for(const id of [24,26,36,48,53])for(const row of [1,3]){
  const p=a.begin(id),original=a.spawn(2,10,720),side=a.spawn(row,10,690);
  a.fireSeed(p);
  const b=a.game.shots[0];
  for(let i=0;i<8;i++)a.flySeed(b,dt);
  original.hp=0;
  const frontX=b.x+120;
  for(let i=0;i<4;i++){
   const {x,y,angle}=b;
   a.flySeed(b,dt);
   assert.equal(b.row,row);
   assert.ok(Math.abs(b.angle-angle)<=9*dt+1e-8);
   assert.ok(Math.abs(Math.hypot(b.x-x,b.y-y)-485*dt)<1e-8);
  }
  const insert=a.spawn(2,10,frontX);
  for(let i=0;i<22&&!b.dead;i++)a.flySeed(b,dt);
  assert.ok(b.dead);
  assert.ok(Math.abs(Math.hypot(b.x-insert.x,b.y-a.midY(2)+2)-34)<1e-7);
  assert.equal(insert.maxHp-insert.hp,a.seeds[id].damage);
  assert.equal(side.hp,side.maxHp);
 }
});

test('延时引信到点才判定直击，目标离开后仍按原落点结算溅射',()=>{
 const a=garden();
 for(const id of [22,55])for(const replaced of [false,true]){
  const p=a.begin(id),seed=a.seeds[id],first=a.spawn(2,10,800);
  first.freeze=5;
  a.fireSeed(p);
  const b=a.game.shots[0];
  a.flySeed(b,b.landing);
  assert.equal(b.x,b.aim);
  first.x=b.aim-113;
  const edge=a.spawn(2,10,b.aim-112),near=a.spawn(2,10,b.aim+35);
  const across=a.spawn(1,10,b.aim),late=replaced&&a.spawn(2,10,b.aim+34);
  a.flySeed(b,.239);
  for(const e of a.game.foes)assert.equal(e.hp,e.maxHp);
  a.flySeed(b,.001);
  a.flySeed(b,dt);
  assert.equal(first.hp,first.maxHp);
  assert.equal(edge.maxHp-edge.hp,seed.power);
  assert.equal(near.maxHp-near.hp,seed.power);
  assert.equal(across.hp,across.maxHp);
  if(late)assert.equal(late.maxHp-late.hp,seed.damage);
  assert.equal(a.game.fx.filter(f=>f.kind==='splash').length,1);
  assert.equal(a.sounds.filter(s=>s==='blast').length,1);
 }
});

test('边排六种散射只发两支，只有邻排有目标时仍能开火，另一排无伤',()=>{
 const a=garden();
 for(const id of [10,25,30,38,45,57])for(const edge of [0,4]){
  const p=a.begin(id),side=edge===0?1:3;
  p.row=edge;p.y=a.midY(edge);p.timer=0;p.roll=99;
  const target=a.spawn(side,10,780),outside=a.spawn(2,10,780);
  a.plantStep(dt,true);
  assert.deepEqual(Array.from(a.game.shots,b=>b.row).sort(),[edge,side].sort());
  for(const b of a.game.shots){
   for(let i=0;i<60&&!b.dead;i++)a.flySeed(b,dt);
  }
  assert.equal(target.maxHp-target.hp,a.seeds[id].damage);
  assert.equal(outside.maxHp-outside.hp,0);
 }
});

test('穿透弹在同一步遇到逆序排列的密集目标时，只打实际经过的前几只',()=>{
 const a=garden();
 for(const id of [5,14,18,27,37,42,54]){
  const p=a.begin(id),seed=a.seeds[id],limit=seed.power||3;
  const targets=Array.from({length:limit+1},(_,i)=>a.spawn(2,10,p.x+24+35+limit-i));
  a.fireSeed(p);
  const b=a.game.shots[0];
  a.flySeed(b,dt);
  assert.ok(b.dead);
  assert.deepEqual(Array.from(b.hits),targets.slice(1).reverse());
  assert.equal(targets[0].hp,targets[0].maxHp);
  for(const e of targets.slice(1))assert.equal(e.maxHp-e.hp,seed.damage);
 }
});

test('连发首弹出膛后植物倒下，首弹继续飞行且没有第二发',()=>{
 const a=garden();
 for(const id of [32,49]){
  const p=a.begin(id),target=a.spawn(2,10,740);
  a.fireSeed(p);
  p.hp=0;
  for(let i=0;i<50;i++){
   a.plantStep(dt,true);
   a.battleStep(dt);
  }
  assert.equal(target.maxHp-target.hp,Math.ceil(a.seeds[id].damage/2));
  assert.equal(a.sounds.filter(s=>s==='shoot').length,1);
 }
});

test('抛射和延迟爆破在重叠落点按生成顺序直击，34 像素边缘包含在内',()=>{
 const a=garden();
 for(const id of [13,22,35,43,55])for(const offset of [0,34]){
  const p=a.begin(id),s=a.seeds[id],first=a.spawn(2,10,810),last=a.spawn(2,10,810);
  first.freeze=last.freeze=5;
  a.fireSeed(p);
  const b=a.game.shots[0];
  first.x=last.x=b.aim+offset;
  a.flySeed(b,b.landing+b.wait);
  assert.equal(first.maxHp-first.hp,s.damage,s.name);
  assert.equal(last.maxHp-last.hp,s.trait==='splash'?s.power:0,s.name);
 }
});

test('追踪弹寿命终点前的最后半帧仍做碰撞，过期后不能补伤',()=>{
 const a=garden();
 for(const id of [24,26,36,48,53])for(const gap of [2,6]){
  const p=a.begin(id),e=a.spawn(2,10,770);
  a.fireSeed(p);
  const b=a.game.shots[0];
  b.x=e.x-34-gap;b.angle=0;b.age=3-dt/2;
  a.flySeed(b,dt);
  assert.ok(b.dead);
  assert.equal(e.maxHp-e.hp,gap===2?a.seeds[id].damage:0,a.seeds[id].name);
 }
});

test('追踪弹转回左边界时以真实接触点结算，出界之后不补伤',()=>{
 const a=garden();
 for(const gap of [2,6]){
  const p=a.begin(24),e=a.spawn(2,10,770);
  a.fireSeed(p);
  const b=a.game.shots[0];
  b.x=344;b.angle=Math.PI;e.x=b.x-34-gap;
  a.flySeed(b,dt);
  assert.ok(b.dead);
  assert.equal(b.x,gap===2?342:340);
  assert.equal(e.maxHp-e.hp,gap===2?a.seeds[24].damage:0);
 }
});

test('散射折点在同帧中途时，碰撞点与分两段推进相同，已消散的弹不会重复伤害',()=>{
 const a=garden();
 for(const row of [1,3])for(const split of [false,true]){
  const p=a.begin(10),first=a.spawn(row,0,p.x+24+51);
  a.fireSeed(p);
  const b=a.game.shots.find(o=>o.row===row);
  assert.equal(b.cross,33);
  // The original target vanished. The replacement touches exactly at
  // the elbow, between frames 12 and 13, never on the diagonal chord.
  first.hp=0;
  const corner=b.origin+b.cross;
  const next=a.spawn(row,0,corner+34);
  for(let n=0;n<12;n++)a.flySeed(b,dt);
  assert.ok(!b.dead&&b.age<b.travel&&b.age+dt>b.travel);
  if(split){
   const left=b.travel-b.age;
   a.flySeed(b,left);
   a.flySeed(b,dt-left);
  }else a.flySeed(b,dt);
  assert.ok(b.dead);
  assert.ok(Math.abs(b.x-corner)<1e-8);
  assert.ok(Math.abs(b.y-(a.midY(row)-2))<1e-8);
  a.flySeed(b,dt);
  assert.equal(next.maxHp-next.hp,a.seeds[p.t].damage);
 }
});

test('追踪每帧重新选择当前目标，同生命或同位置时按生成顺序，不瞬移补伤',()=>{
 const a=garden();
 for(const id of [18,24,26,36,42])for(const change of [0,35,47]){
  const p=a.begin(id),strong=a.seeds[id].signature.scope==='strong';
  const front=a.spawn(2,10,p.x+110),other=a.spawn(strong?0:2,10,strong?p.x+650:front.x);
  a.game.aiming=true;a.targetSkill(p);
  for(let n=1;n<=48;n++){
   if(change===n){
    front.hp=0;
    other.x=p.x+650;
   }
   a.skillStep(p,dt);
  }
  const damage=a.seeds[id].signature.fx.hit;
  assert.equal(front.hp,change?0:front.maxHp-damage);
  assert.equal(other.hp,other.maxHp-(change===35?damage:0));
  assert.equal(a.game.ticket,change===47?1:0);
  assert.equal(a.sounds.filter(s=>s==='plant:'+id+':hit').length,change===47?0:1);
 }
});

test('前排挡下追踪弹和相邻行散射时后排不误报，前排倒下后重新判断',()=>{
 const a=garden();
 for(const [id,row,x] of [[24,2,780],[10,1,525]])for(const removed of [false,true]){
  const p=a.begin(id),front=a.spawn(row,0,x),back=a.spawn(row,2,x+25);
  a.fireSeed(p);
  for(let n=0;n<70;n++){
   if(removed&&n===8)a.hurt(front,front.hp);
   a.battleStep(dt);
  }
  const {damage,name}=a.seeds[id];
  assert.equal(front.hp,removed?0:front.maxHp-damage,name);
  assert.equal(back.hp,removed?back.maxHp-damage:back.maxHp,name);
  assert.deepEqual(Array.from(a.sounds).filter(s=>s.startsWith('foe:2:')),
   removed?['foe:2:charge','foe:2:release','foe:2:hit']:[],name);
 }
});

test('散射角度锁定后，斜线外的新前排不拦截，也不压掉后排的防御预警',()=>{
 const a=garden();
 function run(frontX){
  const p=a.begin(10),back=a.spawn(1,2,620),frames=[];
  a.fireSeed(p);
  const dart=a.game.shots.find(b=>b.row===1);
  const front=frontX&&a.spawn(1,1,frontX);
  if(front){
   // The front walks farther from the locked diagonal during flight.
   const dy=p.y-a.midY(front.row);
   const gap=(dart.origin+dart.cross-front.x)*dy/Math.hypot(dart.cross,dy);
   assert.ok(gap>34);
  }
  for(let n=0;n<70;n++){
   const i=a.sounds.length;
   a.battleStep(dt);
   for(const s of a.sounds.slice(i))if(s.startsWith('foe:'))frames.push([n,s]);
  }
  if(front)assert.equal(front.hp,front.maxHp);
  assert.equal(back.hp,back.maxHp-a.seeds[p.t].damage);
  assert.deepEqual(frames.map(([n,s])=>s),['foe:2:charge','foe:2:release','foe:2:hit']);
  return frames;
 }
 const baseline=run();
 for(const x of [485,510,530])assert.deepEqual(run(x),baseline);
});

test('同坐标重甲按实际命中顺序举盾，直射、追踪、散射和穿透都不多报',()=>{
 const a=garden();
 for(const id of [1,24,10,5,54]){
  const p=a.begin(id),seed=a.seeds[id];
  const count=seed.flight==='pierce'?seed.power||3:1;
  const targets=Array.from({length:6},()=>a.spawn(2,2,795));
  a.fireSeed(p);
  for(let frame=0;frame<70;frame++){
   a.battleStep(dt);
   for(const e of targets.slice(count))assert.ok(!e.tell,seed.name);
  }
  for(const [i,e] of targets.entries())assert.equal(e.maxHp-e.hp,i<count?seed.damage:0,seed.name);
  for(const phase of ['charge','release','hit']){
   assert.equal(a.sounds.filter(s=>s==='foe:2:'+phase).length,count,seed.name+' '+phase);
  }
 }
});

test('所有投射类普攻飞行途中两次读档，保留连发、穿透计数、延迟引信和相邻行落点',()=>{
 const a=garden(),kinds=new Set();
 for(const seed of a.seeds){
  if(!seed.shot)continue;
  kinds.add(seed.flight);
  const p=a.begin(seed.id);
  p.timer=99;
  const targets=[[2,770,seed.damage]];
  if(seed.flight==='pierce'){
   const limit=seed.power||3;
   for(let i=1;i<=limit;i++)targets.push([2,770+i*35,i<limit?seed.damage:0]);
  }else if(seed.flight==='scatter')targets.push([1,770,seed.damage],[3,770,seed.damage]);
  else if(seed.trait==='splash'||seed.id===7)targets.push([2,882,seed.power||18],[2,883,0]);
  for(const [row,x] of targets)a.spawn(row,10,x).freeze=5;
  a.fireSeed(p);
  for(let n=1;n<=82;n++){
   a.plantStep(dt,true);
   a.battleStep(dt);
   // First save precedes the second burst round. At the second save a
   // piercing shot has hit one enemy and a timed bomb is on the ground.
   if(n===3||n===43)a.reload();
  }
  assert.deepEqual(Array.from(a.game.foes,e=>e.maxHp-e.hp),targets.map(o=>o[2]),seed.name);
 }
 assert.deepEqual([...kinds].sort(),['arc','burst','fuse','pierce','scatter','seek','straight']);
});

test('58 株主动技能由一倍切到二倍，发射后读档再切回一倍，800 毫秒只结算一次',()=>{
 const a=garden();
 for(const seed of a.seeds){
  const p=a.begin(seed.id);
  p.hp-=75;
  a.spawn(2,10,p.x+120);
  a.game.aiming=true;
  a.targetSkill(p);
  // 16/60 s + 56/120 s + 4/60 s of wall time. A reload replaces the
  // plant object, so advance only the live caster from the current save.
  for(let n=1;n<=76;n++){
   if(n===17)a.setSpeed(2);
   if(n===73){
    assert.ok(a.game.plants[0].windup.launched,seed.name);
    a.reload();a.setSpeed(1);
   }
   a.skillStep(a.game.plants[0],dt);
   assert.equal(a.game.ticket,n<76?1:0,seed.name+' @ '+n);
  }
  assert.equal(a.game.skillCd,2,seed.name);
  assert.equal(a.game.plants[0].windup,null,seed.name);
  a.skillStep(a.game.plants[0],dt);
  assert.deepEqual(Array.from(a.sounds).filter(s=>s.startsWith('plant:')),
   ['charge','release','hit'].map(phase=>'plant:'+seed.id+':'+phase),seed.name);
 }
});

test('50 种僵灵释放后立即存档，读档不会重复预警、吞掉命中或丢失半血技能',()=>{
 const a=garden();
 for(const {id,name} of a.foeStats){
  const p=a.begin(2),sign=a.foeSigns[id];
  const e=a.spawn(2,id,p.x+(sign.melee?50:430));
  if(sign.passive)a.fireSeed(p);
  if(sign.kind==='fire'||sign.kind==='rage')a.hurt(e,Math.ceil(e.maxHp/2));
  if(sign.kind==='mend')a.hurt(e,100);
  const cue='foe:'+id+':';
  let restored=false;
  for(let f=1;f<=300;f++){
   a.battleStep(dt);
   if(!restored&&a.game.foes[0].tell?.released){
    a.reload();
    restored=true;
   }
   if(a.sounds.includes(cue+'hit'))break;
  }
  assert.ok(restored,name);
  assert.deepEqual(Array.from(a.sounds).filter(s=>s.startsWith('foe:')),
   ['charge','release','hit'].map(phase=>cue+phase),name);
  assert.ok(a.game.fx.some(f=>f.kind==='foeStrike'&&f.t===id&&!f.bite&&!f.ground&&!f.distance),name);
 }
});
