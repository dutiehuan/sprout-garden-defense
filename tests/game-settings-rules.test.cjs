'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const S=require('../src/game-settings-core.js');
const R=require('../src/game-settings-rules.js');
const defaults={difficulty:'normal',frequency:30,skillNeed:1,gateNeed:1,ultimateNeed:3};
const custom={difficulty:'hard',frequency:60,skillNeed:3,gateNeed:4,ultimateNeed:5};
const copy=value=>JSON.parse(JSON.stringify(value));
function battle(config=custom){
 const b={phase:'play',level:{id:1,gold:250},foes:[{hp:30}],plants:[]};
 R.start(b,config);
 return b;
}
function victory(b){
 const p={open:1,best:[3,0,0]};
 b.phase='won';
 R.onVictory(p,b);
 return p;
}
function answer(b,source,correct=true){
 const submit=R.ask(b,source);
 assert.equal(typeof submit,'function');
 const result=submit(correct);
 assert.equal(submit(true),null);
 return result;
}

test('五项首选项独立持久化，年级与旧冒险存档保持原样',()=>{
 const oldKey='sprout.garden.v2',old=JSON.stringify({difficulty:3,grade:5,slot:{ticket:1}});
 const rows=new Map([[oldKey,old]]);
 const storage=()=>({getItem:key=>rows.get(key)??null,setItem:(key,value)=>rows.set(key,value)});
 const first=S.createStore(storage);
 assert.deepEqual(first.load(),{settings:defaults,available:true});
 assert.equal(rows.size,1);
 const values={...custom,grade:1,open:30};
 assert.deepEqual(first.save(values),{settings:custom,available:true});
 values.skillNeed=1;
 assert.deepEqual(JSON.parse(rows.get(S.key)),custom);
 assert.equal(rows.get(oldKey),old);
 assert.deepEqual(S.createStore(storage).load(),{settings:custom,available:true});
 rows.set(S.key,'{');
 assert.deepEqual(first.load().settings,defaults);
 first.save({...defaults,frequency:0});
 assert.equal(S.createStore(storage).load().settings.frequency,0);
});

test('按字段过滤坏值，拒绝隐式类型转换、继承值与越界题数',()=>{
 for(const raw of [null,undefined,0,[],true,'hard',Object.create(custom)])assert.deepEqual(S.normalize(raw),defaults);
 for(const key of Object.keys(defaults)){
  for(const value of [-1,1.5,6,99,NaN,Infinity,'3','__proto__',[3],{},false,null]){
   assert.deepEqual(S.normalize({...custom,[key]:value}),{...custom,[key]:defaults[key]});
  }
 }
 assert.throws(()=>{S.normalize(custom).skillNeed=5},TypeError);
 assert.throws(()=>{S.options.frequency.push(20)},TypeError);
});

test('存储被拒绝或写满时保留会话选择，重新保存后可跨实例读取',()=>{
 let blocked=true,full=true,raw=JSON.stringify(defaults);
 const storage=()=>{
  if(blocked)throw Error('unavailable');
  return {getItem:()=>raw,setItem(_,value){if(full)throw Error('full');raw=value}};
 };
 const store=S.createStore(storage);
 assert.deepEqual(store.load(),{settings:defaults,available:false});
 assert.deepEqual(store.save(custom),{settings:custom,available:false});
 blocked=false;
 assert.deepEqual(store.save(custom),{settings:custom,available:false});
 assert.deepEqual(store.load(),{settings:custom,available:false});
 full=false;
 assert.ok(store.save(store.load().settings).available);
 assert.deepEqual(S.createStore(storage).load(),{settings:custom,available:true});
});

test('穷举 1,500 种组合，重开后频率、两种领取进度和下一关门槛互不串用',()=>{
 const rows=new Map();
 const storage=()=>({getItem:key=>rows.get(key)??null,setItem:(key,value)=>rows.set(key,value)});
 const preferences=S.createStore(storage);
 let runs=0;
 for(const difficulty of ['easy','normal','hard'])for(const frequency of [0,15,30,60])
 for(let skillNeed=1;skillNeed<=5;skillNeed++)for(let ultimateNeed=1;ultimateNeed<=5;ultimateNeed++)
 for(let gateNeed=1;gateNeed<=5;gateNeed++){
  const config={difficulty,frequency,skillNeed,ultimateNeed,gateNeed};
  assert.ok(preferences.save(config).available);
  const b=battle(S.createStore(storage).load().settings);
  assert.deepEqual(b.rules.config,config);
  assert.equal(R.step(b,frequency||600),frequency!==0);
  for(let i=1;i<=skillNeed;i++){
   const result=answer(b,frequency&&i===1?'random':'skill');
   assert.equal(result.earned,i===skillNeed);
   assert.deepEqual([b.ticket,b.casts],[Number(i===skillNeed),0]);
  }
  R.step(b,R.earnDelay);
  for(let i=1;i<=ultimateNeed;i++){
   const result=answer(b,'ultimate');
   assert.equal(result.earned,i===ultimateNeed);
   assert.deepEqual([b.ticket,b.casts],[1,Number(i===ultimateNeed)]);
  }
  const p=victory(b);
  for(let i=1;i<=gateNeed;i++){
   assert.equal(R.gateLeft(p,2),gateNeed-i+1);
   assert.equal(R.askGate(p,2)(true).left,gateNeed-i);
  }
  assert.equal(R.askGate(p,2),null);
  runs++;
 }
 assert.equal(runs,1500);
});

test('按有敌人的战斗秒计时，暂停和未作答时冻结，选取和蓄力期间到期只延迟一题',()=>{
 const b=battle({frequency:15});
 for(const dt of [0,-1,Infinity,NaN])assert.equal(R.step(b,dt),false);
 for(const phase of ['ready','won','lost']){
  b.phase=phase;
  assert.equal(R.step(b,20),false);
  assert.equal(R.ask(b,'skill'),null);
 }
 b.phase='play';
 b.versus={};
 assert.equal(R.ask(b,'ultimate'),null);
 assert.equal(R.step(b,20),false);
 delete b.versus;
 b.foes[0].hp=0;
 assert.equal(R.step(b,20),false);
 b.foes[0].hp=30;
 assert.equal(R.step(b,20,1,true),false);
 const submit=R.ask(b,'skill');
 assert.equal(R.step(b,20),false);
 assert.equal(R.ask(b,'ultimate'),null);
 assert.equal(b.questionWait,15);
 assert.ok(submit(true).earned);
 for(let i=1;i<900;i++)assert.equal(R.step(b,1/60),false);
 b.aiming=true;
 assert.equal(R.step(b,1/60),false);
 b.aiming=false;
 b.plants.push({windup:{manual:true}});
 assert.equal(R.step(b,55),false);
 b.plants[0].windup=null;
 assert.ok(R.step(b,1/60));
 assert.equal(b.questionWait,15);
 assert.equal(R.step(b,1/60),false);
 assert.throws(()=>R.ask(b,'practice'),RangeError);
});

test('答错或跳过不发奖、不丢已有进度，5 秒内切换来源也不能重刷',()=>{
 const b=battle({skillNeed:2,ultimateNeed:2,frequency:15});
 assert.equal(answer(b,'random').left,1);
 assert.equal(answer(b,'ultimate').left,1);
 for(const [source,correct] of [['skill',false],['ultimate',undefined],['random',1]]){
  R.step(b,14); // Make the next automatic prompt due during the retry delay.
  const miss=R.ask(b,source)(correct);
  assert.deepEqual([miss.earned,miss.left,miss.retry],[false,1,5]);
  assert.equal(R.step(b,20,1,true),false);
  for(const kind of ['skill','ultimate','random'])assert.equal(R.ask(b,kind),null);
  assert.equal(R.step(b,9.9,2),false);
  assert.equal(R.status(b,source).retry,1);
  assert.equal(R.ask(b,source),null);
  assert.equal(R.step(b,.1,2),true);
 }
 assert.deepEqual([b.ticket,b.casts],[0,0]);
 assert.ok(answer(b,'skill').earned);
 assert.equal(R.status(b,'ultimate').left,1);
 assert.equal(R.ask(b,'ultimate'),null);
 R.step(b,2);
 assert.ok(answer(b,'ultimate').earned);
 assert.deepEqual([b.ticket,b.casts],[1,1]);
});

test('未作答即重开按跳过处理，限时不随倍速缩短，答对后按实际进度覆盖冷却',()=>{
 for(const source of ['skill','ultimate','random'])for(const speed of [1,2]){
  const b=battle({skillNeed:2,ultimateNeed:2,frequency:15});
  if(source==='random')assert.ok(R.step(b,15));
  const submit=R.ask(b,source);
  const resumed=battle();
  R.restore(resumed,copy(b));
  assert.deepEqual([resumed.ticket,resumed.casts,resumed.questionWait],[0,0,15]);
  assert.equal(R.step(resumed,8,speed,true),false);
  for(let remaining=5;remaining>0;remaining--){
   assert.equal(R.status(resumed,source).retry,remaining);
   for(const kind of ['skill','ultimate','random'])assert.equal(R.ask(resumed,kind),null);
   for(let i=0;i<60*speed;i++)assert.equal(R.step(resumed,1/60,speed),false);
  }
  assert.equal(R.status(resumed,source).retry,0);
  assert.equal(answer(resumed,source).left,1);

  // If the original quiz was actually answered, the next save supersedes
  // the fallback. A partial reward must not lock the "继续答题" action.
  assert.equal(submit(true).retry,0);
  R.restore(resumed,copy(b));
  assert.equal(R.status(resumed,source).left,1);
  assert.equal(answer(resumed,source).retry,R.earnDelay);
  R.restore(b,copy(resumed));
  assert.equal(R.status(b,source).stock,1);
  assert.equal(R.status(b,source).retry,R.earnDelay);
 }
});

test('各弹题档位按战斗秒重复触发，手动档不阻断主动答题，读档保留剩余间隔',()=>{
 for(const frequency of [0,15,30,60]){
  const b=battle({frequency,skillNeed:2});
  assert.equal(answer(b,'skill').left,1);
  if(!frequency){
   assert.equal(R.step(b,600,2),false);
   assert.equal(answer(b,'skill').stock,1);
   continue;
  }
  for(let n=1;n<=3;n++){
   assert.equal(R.step(b,frequency-.25,2),false);
   R.restore(b,copy(b));
   assert.equal(R.step(b,.25,2),true);
   assert.equal(b.questionWait,frequency);
   assert.equal(answer(b,'random').stock,Math.ceil(n/2));
  }
 }
});

test('主动技能与必杀可独立累积，满额暂停对应题目和自动弹题，消费后可补回',()=>{
 const b=battle({skillNeed:1,ultimateNeed:1,frequency:15});
 for(let i=1;i<=R.maxStock;i++){
  assert.equal(answer(b,'skill').stock,i);
  R.step(b,R.earnDelay);
 }
 assert.equal(R.ask(b,'skill'),null);
 assert.equal(R.ask(b,'random'),null);
 const wait=b.questionWait;
 assert.equal(R.step(b,100),false);
 assert.equal(b.questionWait,wait);
 for(let i=1;i<=R.maxStock;i++){
  assert.equal(answer(b,'ultimate').stock,i);
  R.step(b,R.earnDelay);
 }
 assert.equal(R.ask(b,'ultimate'),null);
 b.ticket--;
 assert.equal(R.step(b,wait),true);
 assert.equal(answer(b,'random').stock,R.maxStock);
 assert.equal(b.casts,R.maxStock);
});

test('跨实例续局保留规则快照、余题、次数、冷却和弹题倒计时，不二次调整阳光和生命',()=>{
 const config={...custom},b=battle(config);
 config.frequency=0;
 config.skillNeed=1;
 assert.deepEqual(b.rules.config,custom);
 for(const [source,need] of [['skill',3],['ultimate',5],['skill',3]]){
  for(let i=1;i<=need;i++)assert.equal(answer(b,source).earned,i===need);
  R.step(b,R.earnDelay);
 }
 answer(b,'random');
 answer(b,'ultimate');
 answer(b,'skill',false);
 R.step(b,1.25);
 const restored=battle(defaults);
 restored.gold=73;
 restored.foes[0].hp=12;
 R.restore(restored,copy(b));
 assert.deepEqual(restored.rules,b.rules);
 assert.deepEqual([restored.ticket,restored.casts,restored.questionWait],[2,1,52.75]);
 assert.deepEqual([restored.gold,restored.foes[0].hp],[73,12]);
 assert.equal(R.ask(restored,'skill'),null);
 R.step(restored,3.75);
 assert.equal(answer(restored,'skill').left,1);
 assert.equal(answer(restored,'skill').stock,3);
 assert.equal(R.status(restored,'ultimate').left,4);
});

test('旧档保留一次已领技能，旧必杀上限不能换成免费次数，越界计数和备战档清零',()=>{
 const b=battle();
 R.restore(b,{ticket:1,casts:2,questionWait:34});
 assert.deepEqual(b.rules.config,defaults);
 assert.deepEqual([b.ticket,b.casts],[1,0]);
 for(const v of [-1,100,1.5,null,'1',Infinity]){
  R.restore(b,{ticket:v,casts:v,questionWait:v,rules:{config:custom,retry:v,skillRight:v,ultimateRight:v}});
  assert.deepEqual([b.ticket,b.casts],[0,0]);
  assert.deepEqual([b.questionWait,b.rules.retry],v===1.5?[1.5,1.5]:[60,0]);
  assert.deepEqual([b.rules.skillRight,b.rules.ultimateRight],[0,0]);
 }
 const slot={ticket:2,casts:3,questionWait:0,rules:{config:custom,retry:5,skillRight:3,ultimateRight:5}};
 R.restore(b,slot);
 assert.deepEqual([b.rules.skillRight,b.rules.ultimateRight,b.questionWait],[0,0,0]);
 b.phase='ready';
 R.restore(b,slot);
 assert.deepEqual([b.ticket,b.casts,b.rules.retry,b.questionWait],[0,0,0,60]);
});

test('缺失或损坏的规则不能把旧必杀限额变成可用次数，原地恢复不清空有效快照',()=>{
 const b=battle();
 for(const rules of [undefined,null,1,'broken',[],{},{config:null},{config:[]},{config:3},
  {config:{}},{config:{grade:3}},{config:{ultimateNeed:0}},{config:Object.create(custom)}]){
  R.restore(b,{rules,ticket:1,casts:2});
  assert.deepEqual([b.ticket,b.casts],[1,0]);
  assert.deepEqual(b.rules.config,defaults);
 }
 R.start(b,{frequency:60,skillNeed:1,ultimateNeed:1});
 answer(b,'skill');
 R.step(b,3);
 answer(b,'ultimate');
 R.step(b,.5);
 const snapshot=copy(b);
 R.restore(b,b);
 assert.deepEqual(b,snapshot);
});

test('损坏的门槛和余题不能解锁，清洗后继续；有效的局内规则字段独立恢复',()=>{
 const b=battle();
 R.restore(b,{ticket:3,casts:4,rules:{config:{...custom,frequency:'60',gateNeed:-1},ultimateRight:4}});
 assert.deepEqual(b.rules.config,{...custom,frequency:30,gateNeed:1});
 assert.deepEqual([b.ticket,b.casts,b.rules.ultimateRight],[3,4,4]);
 const p=victory(b);
 for(const [need,right] of [[0,0],[6,6],[3,4],[3,-1],[3,1.25],[2,'2'],[2,null]]){
  p.nextGate={id:2,need,right};
  assert.equal(R.gateLeft(p,2),null);
  assert.equal(R.askGate(p,2),null);
  p.nextGate=R.gateFor(p.open,p.best,p.nextGate,3);
  assert.ok(R.gateLeft(p,2)>0);
 }
});

test('关卡只在最前沿获胜后建立，答错、跳过和重复提交不能降低门槛，重开与重玩保留余题',()=>{
 const b=battle(),p=victory(b);
 assert.deepEqual(p.nextGate,{id:2,need:4,right:0});
 for(const id of [0,1,'2',3,51])assert.equal(R.askGate(p,id),null);
 const submit=R.askGate(p,2);
 assert.equal(R.askGate(p,2),null);
 assert.equal(submit(true).left,3);
 assert.equal(submit(true),null);
 assert.equal(R.askGate(p,2)(false).left,3);
 assert.equal(R.askGate(p,2)().left,3);
 const restored=copy(p);
 restored.nextGate=R.gateFor(restored.open,restored.best,restored.nextGate);
 R.onVictory(restored,{...b,rules:{config:defaults}});
 assert.deepEqual(restored.nextGate,{id:2,need:4,right:1});
 for(const left of [2,1,0])assert.equal(R.askGate(restored,2)(true).left,left);
 assert.equal(R.askGate(restored,2),null);
 restored.open=2;
 assert.equal(R.gateLeft(restored,2),null);
 assert.equal(R.askGate(restored,3),null);
});

test('最后关与未通关不额外设门槛，异常门槛和旧档安全回退，其他模式不能改写冒险进度',()=>{
 const best=Array(50).fill(3);
 for(const open of [0,1.1,50,51])assert.equal(R.gateFor(open,best),null);
 assert.equal(R.gateFor(1,[0,0]),null);
 assert.deepEqual(R.gateFor(49,best),{id:50,need:1,right:0});
 for(const saved of [{id:2,need:1,right:0},{id:50,need:0,right:0},{id:50,need:4,right:4}]){
  assert.deepEqual(R.gateFor(49,best,saved,4),{id:50,need:4,right:0});
 }
 const p={open:2,best},b=battle();
 R.onVictory(p,{...b,phase:'won'});
 b.level.id=2;
 R.onVictory(p,{...b,phase:'lost'});
 R.onVictory(p,{...b,phase:'won',versus:{}});
 assert.equal(p.nextGate,undefined);
});

test('复用对象时清理未答回调，新一局和重读存档都能继续答题，过期回调不能串局',()=>{
 for(const [reset,retry] of [[b=>R.start(b,custom),0],[b=>R.restore(b,copy(b)),R.missDelay]]){
  const b=battle(),old=R.ask(b,'skill');
  reset(b);
  assert.equal(R.status(b,'skill').retry,retry);
  if(retry)R.step(b,retry);
  const current=R.ask(b,'ultimate');
  assert.equal(typeof current,'function');
  assert.equal(old(true),null);
  assert.equal(current(true).left,4);
  assert.equal(b.rules.skillRight,0);
 }
 const b=battle(),p=victory(b),old=R.askGate(p,2);
 R.onVictory(p,b);
 const current=R.askGate(p,2);
 assert.equal(typeof current,'function');
 assert.equal(old(true),null);
 assert.equal(current(true).left,3);
});
