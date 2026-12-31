'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=['roster','levels','people-plant-motion','arena-dual-model']
 .map(name=>fs.readFileSync(path.join(__dirname,'../src/'+name+'.js'),'utf8')).join('\n');
const {ArenaDualModel:rules,seeds,Campaign,foeStats}=vm.runInNewContext(source+'\n({ArenaDualModel,seeds,Campaign,foeStats})');
const ticks=(game,n)=>{for(let i=0;i<n;i++)game.tick()};
const pose=plant=>plant.track.pose(0,plant.t,false);
const close=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-7,actual+' != '+expected);
const scores=game=>Array.from(game.lanes,({hp,kills,leaks})=>({hp,kills,leaks}));
const snapshot=game=>JSON.stringify([game.phase,game.time,game.lanes,game.result]);
function plant(game,side,slot,col){
 assert.equal(game.select(side,slot),true);
 assert.equal(game.cell(side,col),true);
 return game.lanes[side].plants[col];
}
function match(decks=[[1,0,3],[1,0,3]],events=[]){
 return rules.create(decks,(side,kind,id)=>events.push({side,kind,id}));
}
function breached(lane){
 lane.hp=1;
 lane.leaks=2;
 lane.foes[0].x=-1;
}

test('双线 · 拒绝缺人、空阵容、重复、非永久 ID 和第八槽，允许两边选同株',()=>{
 for(const decks of [[[1]],[[1],[2],[3]],[[],[0]],[[1],[1,1]],[[1.2],[3]],
  [[1],[-1]],[[seeds.length],[0]],[[0,1,2,3,4,5,6,7],[1]]]){
  assert.throws(()=>match(decks),JSON.stringify(decks));
 }
 const cards=[3,1,0,2,4,57,12],game=match([cards,cards]);
 cards.reverse();
 for(const lane of game.lanes)assert.deepEqual([...lane.deck],[3,1,0,2,4,57,12]);
 for(const key of ['deck','plants','foes','shots','cd'])assert.notEqual(game.lanes[0][key],game.lanes[1][key]);
 assert.notEqual(game.lanes[0].foes[0],game.lanes[1].foes[0]);
});

test('双线 · 58 株按所选槽位实种，费用、生命、冷却和另一侧状态逐株核对',()=>{
 assert.equal(seeds.length,58);
 for(const seed of seeds){
  const deck=Array.from({length:7},(_,i)=>(seed.id+i+seeds.length-seed.id%7)%seeds.length);
  const game=match([deck,deck]),side=seed.id%2,slot=seed.id%7;
  const lane=game.lanes[side],other=game.lanes[1-side],before=JSON.stringify(other);
  const p=plant(game,side,slot,seed.id%4);
  assert.equal(p.t,seed.id,seed.name);
  assert.equal(p.hp,seed.hp);
  assert.equal(lane.gold,250-seed.cost);
  close(lane.cd[slot],seed.cd);
  assert.equal(JSON.stringify(other),before);
  const idle=pose(p);
  ticks(game,3);
  assert.notEqual(pose(p).left,idle.left);
  assert.notEqual(pose(p).right,idle.right);
 }
});

test('双线 · 两边先选卡再交错落地，冷却、阳光不足、铲除及补种互不干扰',()=>{
 const game=match([[1,57],[3,2]]),[a,b]=game.lanes;
 assert.equal(game.select(0,0),true);
 assert.equal(game.select(1,1),true);
 assert.equal(game.cell(1,2),true);
 assert.equal(game.cell(0,2),true);
 assert.deepEqual([a.plants[2].t,b.plants[2].t],[1,2]);
 assert.deepEqual([a.gold,b.gold],[150,100]);
 assert.deepEqual([[...a.cd],[...b.cd]],[[4,0],[0,7]]);
 assert.equal(game.select(0,0),false);
 assert.equal(game.select(0,1),false);
 assert.equal(game.cell(0,1),false);
 assert.equal(game.select(1,-1),true);
 assert.equal(game.cell(1,2),true);
 assert.equal(b.plants[2],null);
 assert.equal(a.plants[2].t,1);
 ticks(game,240);
 close(a.cd[0],0);close(b.cd[1],3);
 assert.equal(plant(game,0,0,1).t,1);
 assert.equal(b.plants[1],null);
});

test('双线 · 暂停冻结双方动作、出怪和资源，继续后只推进实际战斗时间',()=>{
 const game=match();
 const p=plant(game,0,0,1);
 ticks(game,10);
 game.pause();
 assert.equal(game.phase,'paused');
 const before=snapshot(game),frame=pose(p);
 game.select(1,1);game.cell(1,1);game.cell(0,1);
 ticks(game,300);
 assert.equal(snapshot(game),before);
 assert.deepEqual(pose(p),frame);
 game.resume();
 ticks(game,50);
 close(game.time,1);
 assert.equal(game.phase,'play');
 assert.notEqual(pose(p).tm,frame.tm);
 assert.equal(game.result,null);
});

test('双线 · 普攻先蓄力再出弹、命中，另一侧敌人不掉血',()=>{
 const game=match(),[a,b]=game.lanes,p=plant(game,0,0,0);
 const victim=a.foes[0],initial=victim.hp;
 let wind=false,launch=false;
 for(let i=0;i<480&&victim.hp===initial;i++){
  game.tick();
  if(!launch&&pose(p).wind>0){
   wind=true;
   assert.equal(a.shots.length,0);
  }
  if(!launch&&a.shots.length){
   assert.ok(wind);
   assert.ok(pose(p).fire>0);
   assert.equal(victim.hp,initial);
   launch=true;
  }
  assert.equal(b.shots.length,0);
  assert.equal(b.foes[0].hp,initial);
 }
 assert.ok(launch);
 assert.equal(initial-victim.hp,seeds[1].damage);
});

test('双线 · 双方施法时一边被铲断，另一边第 31 帧出手、第 48 帧生效',()=>{
 const events=[],game=match([[0],[0]],events);
 const [a,b]=game.lanes,p=plant(game,0,0,2),q=plant(game,1,0,2);
 assert.equal(game.cell(0,2),true);
 assert.equal(b.skillCd,0);
 assert.equal(game.cell(1,2),true);
 ticks(game,20);
 assert.ok(pose(p).focus>0&&pose(q).focus>0);
 assert.equal(game.select(0,-1),true);
 assert.equal(game.cell(0,2),true);
 assert.equal(a.plants[2],null);
 ticks(game,10);
 assert.ok(pose(q).focus>0);
 assert.equal(pose(q).cast,0);
 assert.equal(events.some(e=>e.kind==='skill'),false);
 game.tick();
 assert.ok(pose(q).cast>0);
 ticks(game,16);
 assert.equal(b.gold,a.gold);
 game.tick();
 assert.equal(b.gold-a.gold,seeds[0].signature.fx.gold);
 assert.ok(b.skillCd>0);
 assert.deepEqual(events.filter(e=>e.kind==='skill').map(e=>e.side),[1]);
});

test('双线 · 单次漏怪只扣本侧一条命，三次漏怪才失守',()=>{
 const game=match(),[a,b]=game.lanes;
 a.foes[0].x=-1;
 game.tick();
 assert.deepEqual(scores(game),[{hp:2,kills:0,leaks:1},{hp:3,kills:0,leaks:0}]);
 assert.equal(game.phase,'play');
 assert.equal(game.result,null);
 assert.ok(b.foes[0].x>0);
});

test('双线 · 前排坚果真实拦截并出现受击动作，后排的同株保持满血',()=>{
 const game=match([[3],[3]]);
 const front=plant(game,0,0,3),back=plant(game,1,0,0);
 for(let i=0;i<60*60&&game.phase==='play'&&front.hp===seeds[3].hp;i++)game.tick();
 assert.ok(front.hp<seeds[3].hp);
 assert.ok(pose(front).hit>0);
 assert.equal(back.hp,seeds[3].hp);
 assert.equal(pose(back).hit,0);
});

for(const loser of [0,1,null])test('双线 · '+(loser===null?'同一帧归零判平':'P'+(loser+1)+' 先失守')+'，结算后双方停表停刷',()=>{
 const events=[],game=match(undefined,events);
 ticks(game,82);
 game.lanes[0].kills=5;
 for(const side of [0,1])if(loser===null||loser===side)breached(game.lanes[side]);
 game.tick();
 assert.equal(game.phase,'over');
 const r=game.result;
 assert.equal(r.winner,loser===null?null:1-loser);
 assert.ok(r.reason);
 assert.equal(r.time,1.4);
 assert.deepEqual(Array.from(r.scores,({hp,kills,leaks})=>({hp,kills,leaks})),scores(game));
 for(const side of [0,1]){
  const lost=loser===null||loser===side;
  assert.equal(r.scores[side].hp,lost?0:3);
  assert.equal(r.scores[side].leaks,lost?3:0);
 }
 const before=snapshot(game),count=events.length;
 game.pause();game.resume();game.select(1,0);game.cell(1,1);
 ticks(game,60*40);
 assert.equal(snapshot(game),before);
 assert.equal(events.length,count);
});

test('双线 · 无人操作自然结算，全程同波、同强度、同进度且同帧判平',()=>{
 const game=match([[1],[57]]),[a,b]=game.lanes;
 let peak=0;
 const enemies=l=>Array.from(l.foes,({t,x,hp,speed})=>[t,x,hp,speed]);
 for(let i=0;i<60*300&&game.phase==='play';i++){
  assert.deepEqual(enemies(a),enemies(b));
  assert.deepEqual([a.hp,a.gold,a.leaks],[b.hp,b.gold,b.leaks]);
  peak=Math.max(peak,a.foes.length);
  game.tick();
 }
 assert.ok(peak>1);
 assert.equal(game.phase,'over');
 assert.equal(game.result.winner,null);
 assert.deepEqual(scores(game),Array.from({length:2},()=>({hp:0,kills:0,leaks:3})));
 close(game.result.time,Math.round(game.time*10)/10);
});

test('双线 · 同样阵容只由 P2 种植，实战击杀并胜出，重开双方都从零开始',()=>{
 const game=match();
 plant(game,1,0,0);
 plant(game,1,2,3);
 for(let i=0;i<60*300&&game.phase==='play';i++)game.tick();
 assert.equal(game.phase,'over');
 assert.equal(game.result.winner,1);
 const [a,b]=game.result.scores;
 assert.equal(a.kills,0);
 assert.equal(a.hp,0);
 assert.equal(a.leaks,3);
 assert.ok(b.kills>0);
 assert.ok(b.hp>0);
 const replay=match();
 assert.equal(replay.result,null);
 assert.equal(replay.time,0);
 for(const lane of replay.lanes){
  assert.deepEqual([lane.gold,lane.hp,lane.kills,lane.leaks],[250,3,0,0]);
  assert.ok(lane.cd.every(n=>n===0));
  assert.ok(lane.plants.every(p=>p===null));
 }
});

test('双线 · 全部专属技能实算，两边只执行本线的效果，前摇被咬断不生效',()=>{
 for(const s of seeds){
  const events=[],game=match([[s.id],[0]],events);
  const [a,b]=game.lanes;
  const p=plant(game,0,0,3);
  p.hp-=70;
  if(s.signature.scope==='near')a.foes[0].x=4.45;
  const initial=a.gold;
  assert.equal(game.cell(0,3),true,s.name);
  ticks(game,47);
  assert.equal(a.gold,initial);
  assert.equal(a.foes[0].hp,120);
  assert.equal(events.filter(e=>e.kind==='skill').length,1);
  game.tick();
  const {fx}=s.signature;
  assert.equal(a.gold,initial+(fx.gold||0));
  assert.equal(p.hp,s.hp-Math.max(0,70-(fx.heal||0)));
  assert.equal(p.shield,fx.shield||0);
  close(a.cd[0],Math.max(0,s.cd-.8-(fx.refresh||0)));
  assert.equal(a.foes[0]?.hp??0,Math.max(0,120-(fx.hit||0)),s.name);
  for(const key of ['freeze','mark','slow'])if(fx[key]&&a.foes.length)assert.ok(a.foes[0][key]>0,s.name);
  assert.equal(b.gold,250);
  assert.equal(b.foes[0].hp,120);
  assert.equal(b.skillCd,0);
 }
 const events=[],game=match([[0],[0]],events),l=game.lanes[0];
 const p=plant(game,0,0,3);
 p.hp=1;l.foes[0].x=3.9;
 game.cell(0,3);ticks(game,60);
 assert.equal(l.plants[3],null);
 assert.equal(l.gold,200);
 assert.equal(events.some(e=>e.kind==='skill'),false);
});

test('双线 · 首关 20 只及加时 17 只逐帧核对，阳光在每 210 帧同时到账',()=>{
 const game=match(),plan=Campaign.plan(1),seen=[[],[]];
 // Remove each new arrival after recording it to isolate the clock from combat.
 for(let frame=0;frame<=6000;frame++){
  if(frame)game.tick();
  for(const l of game.lanes){
   assert.equal(l.gold,250+25*Math.floor(frame/210));
   for(const e of l.foes)seen[l.side].push([frame,game.wave,e.t,e.hp,e.speed]);
   l.foes.length=0;
  }
 }
 assert.deepEqual(seen[0],seen[1]);
 assert.equal(seen[0].length,37);
 const row=(frame,wave,type)=>[frame,wave,type,foeStats[type].hp,foeStats[type].speed];
 assert.deepEqual(seen[0].slice(0,20),[
  row(0,1,0),row(150,1,0),row(300,1,0),
  ...plan.queue.map(e=>row(Math.round(e.time*60),e.wave,e.type))
 ]);
 const pattern=[3,1,0,2,3,1,0,7];
 for(const [i,[frame,wave,type,hp,speed]] of seen[0].slice(20).entries()){
  const tier=Math.floor(i/8);
  assert.deepEqual([frame,wave,type],[4080+i*120,5+tier,pattern[i%8]]);
  assert.equal(hp,foeStats[type].hp*(1+tier/2));
  assert.equal(speed,foeStats[type].speed);
 }
});

test('双线 · 两人相隔一帧施法，冷却分别在各自第 720 帧结束',()=>{
 const game=match([[0],[0]]);
 for(const side of [0,1]){
  plant(game,side,0,0);
  assert.equal(game.cell(side,0),true);
  game.tick();
 }
 ticks(game,717);
 assert.equal(game.cell(0,0),false);
 game.tick();
 assert.equal(game.cell(0,0),true);
 assert.equal(game.cell(1,0),false);
 game.tick();
 assert.equal(game.cell(1,0),true);
});

test('双线 · 相差一帧越界即分胜负，即使双方显示用时相同',()=>{
 for(const first of [0,1]){
  const game=match();
  ticks(game,60);
  for(const l of game.lanes){
   l.hp=1;l.leaks=2;
   const foe=l.foes[0];
   foe.x=(l.side===first?.5:1.5)*foe.speed/112/60;
  }
  ticks(game,2);
  assert.equal(game.result.time,1);
  assert.equal(game.result.winner,1-first);
  assert.equal(game.result.scores[1-first].hp,1);
  close(game.time,61/60);
 }
});

test('双线 · 满阵实战四波后同步加压，加时可自然结束',()=>{
 const ids=[32,42,54,57],game=match([ids,ids]);
 for(const [i,l] of game.lanes.entries()){
  l.gold=1000;
  for(let j=0;j<4;j++)plant(game,i,j,j);
 }
 const seen=new Set();
 for(let i=0;i<60*360&&game.phase==='play';i++){
  game.tick();
  if(!seen.has(game.wave)){
   seen.add(game.wave);
   const [a,b]=game.lanes;
   assert.deepEqual(a.foes,b.foes);
   assert.equal(a.kills,b.kills);
  }
 }
 assert.ok(seen.size>=6);
 assert.equal(game.phase,'over');
 assert.equal(game.result.winner,null);
 assert.ok(game.result.time>68);
 assert.deepEqual(game.result.scores[0],game.result.scores[1]);
});
