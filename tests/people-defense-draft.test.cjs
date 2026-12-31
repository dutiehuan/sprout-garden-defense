'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {seeds}=require('../src/roster');
const {create}=require('../src/people-defense-draft');
const key='sprout.people-defense.v1';

function fixture(owned=seeds.map(s=>s.id)){
 const pool=new Set(owned),memory=new Map();
 const storage=()=>({getItem:k=>memory.get(k)??null,setItem:(k,v)=>memory.set(k,v)});
 const open=(count=2,options={})=>create({count,catalog:seeds,owned:id=>pool.has(id),storage,...options});
 return {open,pool,memory};
}
function fill(draft){
 for(let i=0;i<draft.count;i++)assert.ok(draft.recommend(i));
 assert.ok(draft.ready);
 return draft;
}

test('仅 2–4 人合作，解锁不足按实际数量，零卡或任意缺位拒绝出战',()=>{
 for(const count of [1,5,2.5,'3',NaN,null])assert.throws(()=>fixture().open(count),RangeError);
 for(const count of [2,3,4])for(let n=0;n<=4;n++){
  const owned=Array.from({length:n},(_,i)=>i),{open,memory}=fixture(owned);
  const d=open(count);
  assert.equal(d.count,count);
  assert.equal(d.size,Math.min(3,n));
  assert.equal(d.ready,false);
  for(let i=0;i<count;i++){
   assert.equal(d.confirm(()=>assert.fail()),false);
   assert.equal(d.recommend(i),n>0);
   assert.ok(d.ids[i].every(id=>owned.includes(id)));
   assert.equal(new Set(d.ids[i]).size,d.size);
  }
  assert.equal(d.ready,n>0);
  if(!n)assert.equal(d.confirm(()=>assert.fail()),false);
  assert.equal(memory.size,0);
 }
});

test('四席交错操作仅影响本席，跨席可重选，同席点选切换且可定点补空',()=>{
 const d=fixture([0,1,2,3,4]).open(4);
 for(const i of [2,0,3,1])assert.ok(d.toggle(i,0));
 for(const i of [0,3,1,2])assert.ok(d.toggle(i,i+1));
 assert.deepEqual(d.ids,[[0,1,null],[0,2,null],[0,3,null],[0,4,null]]);
 assert.ok(d.remove(3,0));
 assert.ok(d.remove(3,2));
 assert.ok(d.toggle(1,2));
 d.next[1]=2;
 assert.deepEqual(d.next,[2,1,2,2]);
 assert.ok(d.toggle(3,1));
 assert.ok(d.toggle(1,3));
 assert.ok(d.toggle(1,2));
 assert.equal(d.toggle(1,1),false);
 assert.deepEqual(d.next,[2,-1,2,0]);
 assert.deepEqual(d.ids,[[0,1,null],[0,3,2],[0,3,null],[null,4,1]]);
 d.clear(2);
 assert.deepEqual(d.ids,[[0,1,null],[0,3,2],[null,null,null],[null,4,1]]);
 assert.deepEqual(fill(d).ids.map(row=>row[0]),[4,2,0,1]);
 assert.deepEqual(fill(fixture().open()).ids.map(row=>row[0]),[2,4]);
});

test('非法席号、卡号、槽号和难度没有副作用，禁止用锁卡或伪造阵容开局',()=>{
 const d=fill(fixture([0,1,2,3,4,999]).open());
 const original=d.ids;
 for(const i of [-1,3,'0',null,NaN,.1,{},undefined]){
  for(const fn of [d.toggle,d.remove,d.clear,d.recommend])assert.equal(fn(i,0),false);
  assert.equal(d.remove(0,i),false);
 }
 for(const id of [-1,'0',null,NaN,.1,{},undefined,5,57,999])assert.equal(d.toggle(0,id),false);
 for(const v of [1,'expert','toString',null,{},undefined])assert.equal(d.setDifficulty(v),false);
 assert.equal(d.difficulty,'normal');
 assert.deepEqual(d.ids,original);
 for(const round of [null,{}, {decks:original}, {decks:original,difficulty:'all'},
  ...[[],[original[0]],new Array(2),[original[0],new Array(3)],[original[0],[1,1,2]],
   [original[0],[1,2,57]],[original[0],[1,2,'3']],[original[0],[1,2,3,4]]]
   .map(decks=>({decks,difficulty:'hard'}))])assert.equal(d.valid(round),false);
 assert.ok(d.valid({decks:original,difficulty:'easy'}));
});

test('开战复验实时所有权和容量变更，换档不让旧记忆授予植物',()=>{
 const {open,pool}=fixture([0,1]);
 const d=fill(open());
 pool.add(2);
 assert.equal(d.ready,false);
 assert.equal(d.confirm(()=>assert.fail()),false);
 pool.delete(2);
 assert.ok(d.confirm(()=>true));
 pool.add(2);
 const expanded=open();
 assert.deepEqual(expanded.ids,d.ids.map(row=>[...row,null]));
 assert.equal(expanded.ready,false);
 for(let i=0;i<2;i++)expanded.toggle(i,2);
 assert.ok(expanded.confirm(()=>true));
 pool.add(3);
 const changed=open();
 pool.delete(2);
 assert.equal(changed.confirm(()=>assert.fail()),false);
 assert.equal(changed.ready,false);
 const next=open();
 assert.deepEqual(next.ids,d.ids.map(row=>[...row,null]));
 assert.equal(next.toggle(0,2),false);
 for(let i=0;i<2;i++)next.toggle(i,3);
 assert.ok(next.ready);
});

test('拒绝、异常、取消均不保存，快照可独立变更，开战回调不可重入',()=>{
 const {open,memory}=fixture();
 const d=fill(open(4)),original=d.ids;
 d.ids[0][1]=99;
 assert.equal(d.confirm(()=>false),false);
 assert.throws(()=>d.confirm(()=>{throw Error('测试拒绝开战')}),/测试拒绝开战/);
 assert.equal(memory.size,0);
 assert.ok(d.ready);
 assert.ok(d.setDifficulty('hard'));
 assert.ok(d.confirm(round=>{
  assert.deepEqual(round,{decks:original,difficulty:'hard'});
  assert.ok(d.valid(round));
  assert.equal(d.confirm(()=>assert.fail()),false);
  assert.equal(d.toggle(0,0),false);
  round.decks[0].reverse();
  round.difficulty='easy';
 }));
 assert.equal(d.ready,false);
 assert.equal(d.confirm(()=>assert.fail()),false);
 assert.equal(d.remove(0,1),false);
 assert.equal(d.clear(0),false);
 assert.equal(d.recommend(1),false);
 assert.equal(d.setDifficulty('easy'),false);
 assert.equal(memory.size,1);
 assert.deepEqual(JSON.parse(memory.get(key)),{decks:original,difficulty:'hard'});
 const edit=open(4);
 edit.clear(0);edit.setDifficulty('normal');
 assert.ok(edit.cancel());
 assert.equal(edit.confirm(()=>assert.fail()),false);
 assert.deepEqual(open(4).ids,original);
 assert.equal(open().difficulty,'hard');
});

test('四人缩为双人再恢复，记忆保留 P3 与 P4，上次难度可由设置显式覆盖',()=>{
 const {open}=fixture();
 assert.equal(open(4,{fallbackDifficulty:'easy'}).difficulty,'easy');
 assert.equal(open(4,{fallbackDifficulty:'oops'}).difficulty,'normal');
 const full=fill(open(4));
 full.setDifficulty('hard');
 full.confirm(()=>true);
 assert.equal(open(2,{fallbackDifficulty:'easy'}).difficulty,'hard');
 const small=open(2,{difficulty:'easy',fallbackDifficulty:'normal'});
 assert.equal(small.difficulty,'easy');
 assert.deepEqual(small.ids,full.ids.slice(0,2));
 small.remove(1,1);small.toggle(1,57);
 small.confirm(()=>true);
 const mid=open(3);
 assert.equal(mid.difficulty,'easy');
 assert.deepEqual(mid.ids,[...small.ids,full.ids[2]]);
 assert.deepEqual(open(4).ids,[...small.ids,...full.ids.slice(2)]);
});

test('坏档、越权、重复、超长或短缺不能直接出战，仍可改选覆盖',()=>{
 const {open,memory}=fixture([0,1,2,3,4]);
 for(const raw of ['{','null','{}','[]','{"decks":"bad"}',
  ...[[0,1,1],[2,3,57],[1,2,'0'],[],[1,2],[0,1,2,3]].map(row=>
   JSON.stringify({decks:[[0,1,2],row],difficulty:'other'}))]){
  memory.set(key,raw);
  const d=open();
  assert.equal(d.ready,false);
  assert.equal(d.difficulty,'normal');
  assert.ok(fill(d).confirm(()=>true));
  assert.ok(open().ready);
 }
});

test('存储不可读或配额不足不阻塞本局，写入只发生在宿主确认后',()=>{
 const {open}=fixture();
 const fail=()=>{throw Error('存储不可用')};
 for(const storage of [fail,()=>({getItem:()=>null,setItem:fail})]){
  const d=fill(open(3,{storage}));
  assert.equal(d.stored,storage!==fail);
  assert.ok(d.confirm(round=>d.valid(round)));
  assert.equal(d.stored,false);
 }
});

test('写入失败时仅同场重赛沿用新阵容，换人数、取消和恢复存储都不丢席位',()=>{
 const {open,memory,pool}=fixture();
 const old=fill(open(4));
 old.confirm(()=>true);
 const session={},noWrite={session,storage:()=>({
  getItem:k=>memory.get(k),setItem:()=>{throw Error('quota')}
 })};
 const changed=open(4,noWrite);
 changed.setDifficulty('hard');
 changed.remove(0,1);changed.toggle(0,57);
 changed.remove(3,0);changed.toggle(3,56);
 assert.ok(changed.confirm(()=>true));
 assert.ok(!changed.stored);
 assert.deepEqual(open(4).ids,old.ids);
 const retry=open(2,noWrite);
 assert.equal(retry.difficulty,'hard');
 assert.deepEqual(retry.ids,changed.ids.slice(0,2));
 assert.ok(!retry.stored);
 retry.clear(0);
 retry.cancel();
 const fewer=open(2,noWrite);
 assert.ok(fewer.confirm(()=>true));
 pool.delete(56);
 const restricted=open(4,{session});
 assert.ok(!restricted.ready);
 assert.equal(restricted.ids[3][0],null);
 pool.add(56);
 const restored=open(4,{session});
 assert.deepEqual(restored.ids,changed.ids);
 assert.ok(restored.confirm(()=>true));
 assert.ok(restored.stored);
 assert.deepEqual(session,{});
 assert.deepEqual(open(4).ids,changed.ids);
});

test('实际冒险档仅授予已解锁植物，恢复选卡不改变冒险进度、年级或双人擂台战阵容',()=>{
 const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
 const source=['questions','profile','people-defense-draft']
  .map(name=>fs.readFileSync(path.join(__dirname,'../src/'+name+'.js'),'utf8')).join('\n');
 const campaign='sprout.garden.v2',duel='sprout.plant-pick.v1.versus.7';
 const memory=new Map([[campaign,JSON.stringify({edition:4,open:2,best:[3],grade:5})],[duel,'[4,3,2,1,0]']]);
 const localStorage={getItem:k=>memory.get(k)??null,setItem:(k,v)=>memory.set(k,v)};
 const open=()=>vm.runInNewContext(source+'\nPeopleDefenseDraft.create({count:2})',{
  Campaign:require('../src/levels'),Study:require('../src/study'),...require('../src/roster'),window:{localStorage}
 });
 const before=[...memory],draft=open();
 assert.equal(draft.difficulty,'normal');
 assert.equal(draft.toggle(0,6),false);
 for(const i of [0,1])for(const id of [5,1,2])assert.ok(draft.toggle(i,id));
 assert.ok(draft.setDifficulty('easy'));
 assert.ok(draft.confirm(()=>true));
 for(const [k,v] of before)assert.equal(memory.get(k),v);
 assert.ok(open().ready);
 memory.set(campaign,'{}');
 const imported=open();
 assert.equal(imported.ready,false);
 assert.equal(imported.difficulty,'easy');
 for(const row of imported.ids)assert.deepEqual([...row],[null,1,2]);
});
