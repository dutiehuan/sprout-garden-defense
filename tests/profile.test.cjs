const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const ctx={Campaign:require('../src/levels'),muted:false,window:{},Study:require('../src/study'),...require('../src/roster')};
const Profile=vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../src/questions.js'),'utf8')+fs.readFileSync(path.join(__dirname,'../src/profile.js'),'utf8')+'\nProfile',ctx);
test('先通关再答题才能开下一关，植物与进度可跨启动保留',()=>{
 let json;
 const storage=()=>({getItem:()=>json??null,setItem:(_,s)=>{json=s}});
 const a=Profile.load(storage);
 for(let i=1;i<50;i++){
  assert.equal(a.access(i),'open');assert.equal(a.access(i+1),'locked');assert.equal(a.reward('level',i+1),false);
  a.profile.best[i-1]=2;
  assert.equal(a.access(i+1),'quiz');assert.ok(a.reward('level',i+1));
 }
 assert.equal(a.access(51),'locked');a.reward('card',5);a.reward('card',6);
 const b=Profile.load(storage);
 assert.equal(b.profile.open,50);assert.equal(b.profile.cards.length,52);
 assert.equal(b.reward('card',4),false);
});
test('损坏或不可用的本地存档不会阻断开局',()=>{
 const a=Profile.load(()=>{throw Error()});
 assert.equal(a.profile.open,1);assert.equal(a.save(),false);
 assert.equal(Profile.load(()=>({getItem:()=>'{'})).profile.available,false);
 const b=Profile.load(()=>({getItem:()=>'{"open":10,"last":10,"cards":true,"data":{"log":[null]}}'}));
 assert.equal(b.profile.last,1);assert.equal(b.profile.cards.length,0);
});
test('旧存档兼容，过滤越界、重复和未获得的卡，阵容不含输出时回退到默认卡组',()=>{
 let data={open:3,best:[3,2],last:3,cards:[5,6,5,-1,13,'7'],difficulty:2};
 const storage=()=>({getItem:()=>JSON.stringify(data),setItem:(_,s)=>{data=JSON.parse(s)}});
 const a=Profile.load(storage);
 assert.deepEqual([...a.profile.deck],[0,1,2,3,4,5,6]);assert.equal(a.profile.last,3);
 assert.deepEqual([...a.profile.cards],[5,6]);assert.equal(a.profile.difficulty,2);
 assert.deepEqual([...a.cleanDeck([0,0,6,7,5,'1',11])],[0,6,5]);
 assert.deepEqual([...a.cleanDeck([6,0])],[0,1,2,3,4,5,6]);
 assert.equal(a.reward('card',11),false);
 a.profile.deck=[5,1,6];a.save();assert.deepEqual([...Profile.load(storage).profile.deck],[5,1,6]);
});
test('仅首通授予指定植物，首领各一株隐藏，逐关读档直至全图鉴',()=>{
 let json;
 const storage=()=>({getItem:()=>json??null,setItem:(_,s)=>{json=s}});
 let a=Profile.load(storage);
 assert.equal(a.profile.cards.length,0);assert.equal(a.reward('card',5),false);
 a.settleVictory({phase:'lost'});assert.equal(json,undefined);
 const seen=new Set();
 for(let id=1;id<=50;id++){
  const battle={phase:'won',used:3,level:{id}};
  a.settleVictory(battle);assert.ok(battle.prizes.length>=1);
  const saved=json;a.settleVictory(battle);assert.equal(json,saved);
  assert.equal(battle.prizes.filter(t=>ctx.seeds[t].hidden).length,Number(id%5===0));
  for(const t of battle.prizes){assert.ok(!seen.has(t));seen.add(t)}
  const replay={phase:'won',used:0,level:{id}};a.settleVictory(replay);
  assert.equal(replay.prizes.length,0);assert.equal(a.profile.best[id-1],3);
  if(id<50)assert.ok(a.reward('level',id+1));
  a=Profile.load(storage);
  for(const s of ctx.seeds)assert.equal(!!a.owned(s.id),s.starter||seen.has(s.id));
  for(const f of ctx.foeStats)assert.equal(a.discovered(f.id),Profile.foeStage[f.id]<=id);
 }
 assert.equal(seen.size,53);assert.ok(ctx.foeStats.every(f=>a.discovered(f.id)));
});
test('3.0 旧卡、未完对局保留，按已过关卡补发奖励，不提前发放新隐藏卡',()=>{
 const old={edition:3,best:[3,3,2,2,2],open:6,deck:[49,3],cards:[49,12,51],slot:{cd:Array(50).fill(2)}};
 const a=Profile.load(()=>({getItem:()=>JSON.stringify(old)}));
 assert.deepEqual([...a.profile.deck],[49,3]);
 assert.ok([5,6,7,8,9,11,12,49].every(a.owned));assert.ok(!a.owned(51));
 assert.equal(a.profile.slot.cd.length,58);assert.equal(a.profile.slot.cd[50],0);
});

test('多人首领随图鉴首通点亮，逐关保存、读档均只允许已点亮的首领',()=>{
 let json;
 const storage=()=>({getItem:()=>json??null,setItem:(_,s)=>{json=s}});
 let a=Profile.load(storage),last=null;
 const bosses=ctx.foeStats.filter(f=>f.rank);
 assert.equal(bosses.length,20);
 for(let stage=1;stage<=50;stage++){
  const level={id:stage};
  a.settleVictory({phase:'lost',level});
  for(const b of bosses)assert.equal(a.canDefendBoss(b.id),Profile.foeStage[b.id]<stage);
  a.settleVictory({phase:'won',level,used:0});
  for(const f of ctx.foeStats){
   assert.equal(a.canDefendBoss(f.id),!!f.rank&&a.discovered(f.id));
   if(f.rank&&Profile.foeStage[f.id]===stage)last=f.id;
  }
  a.profile.arenaBoss=last;
  if(stage<50)assert.ok(a.reward('level',stage+1));else a.save();
  a=Profile.load(storage);
  assert.equal(a.profile.arenaBoss,last);
  assert.equal(a.canDefendBoss(last),true);
 }
});

test('过期、普通敌人和错误类型的首领偏好不会越过图鉴或更改冒险存档',()=>{
 const slot={id:1,time:8};
 for(const arenaBoss of [null,false,0,'7',[7],-1,7.5,8,9,49,50,{}]){
  const data={open:1,best:[3],slot,arenaBoss};
  const a=Profile.load(()=>({getItem:()=>JSON.stringify(data)}));
  assert.equal(a.profile.arenaBoss,null);
  assert.equal(a.canDefendBoss(arenaBoss),false);
  assert.equal(a.canDefendBoss(7),true);
  assert.equal(JSON.stringify(a.profile.slot),JSON.stringify(slot));
 }
});
