'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const {create}=require('../src/people-defense-draft');
const key='sprout.people-defense.v1';
const original={decks:[[0,1,2],[1,2,0],[2,0,1],[0,2,1]],difficulty:'hard'};
const invalid=[null,'','normal','SHORT','constructor','__proto__',-1,0,1.2,120,Infinity,NaN,{},['short'],true];

function fixture(initial=original){
 let raw=JSON.stringify(initial),writes=0;
 const storage={
  getItem(k){assert.equal(k,key);return raw},
  setItem(k,v){assert.equal(k,key);raw=v;writes++}
 };
 function open(count=4,options={}){
  return create({count,catalog:[{id:0},{id:1},{id:2}],owned:()=>true,storage:()=>storage,...options});
 }
 return {open,storage,get writes(){return writes},get saved(){return JSON.parse(raw)}};
}

test('旧档和损坏的血量字段回到标准档，原阵容和难度不变，打开和取消都不写档',()=>{
 for(const bossHealth of [undefined,...invalid]){
  const f=fixture({...original,bossHealth}),d=f.open();
  assert.equal(d.bossHealth,'standard');
  assert.equal(d.difficulty,'hard');
  assert.deepEqual(d.ids,original.decks);
  assert.ok(d.ready&&d.valid(original));
  assert.ok(d.setBossHealth('short'));
  assert.ok(d.cancel());
  assert.equal(d.setBossHealth('long'),false);
  assert.equal(f.open().bossHealth,'standard');
  assert.equal(f.writes,0);
 }
});

test('2/3/4 人三难度均能确认三档血量，切回标准清除旧选择并保留未出席的阵容',()=>{
 for(const count of [2,3,4])for(const difficulty of ['easy','normal','hard']){
  const f=fixture();
  for(const bossHealth of ['short','long','standard']){
   const d=f.open(count);
   assert.ok(d.setBossHealth(bossHealth));
   assert.ok(d.setDifficulty(difficulty));
   assert.equal(d.bossHealth,bossHealth);
   const expected={...original,difficulty};
   if(bossHealth!=='standard')expected.bossHealth=bossHealth;
   assert.ok(d.confirm(round=>{
    assert.ok(d.valid(round));
    assert.deepEqual(round,{...expected,decks:original.decks.slice(0,count)});
    assert.equal(d.setBossHealth('short'),false);
    round.bossHealth='short';
   }));
   assert.equal(d.setBossHealth('long'),false);
   assert.deepEqual(f.saved,expected);
   const reloaded=f.open();
   assert.equal(reloaded.bossHealth,bossHealth);
   assert.equal(reloaded.difficulty,difficulty);
   assert.deepEqual(reloaded.ids,original.decks);
  }
  assert.equal(f.writes,3);
 }
});

test('非法参数或伪造阵容不能改血量，选卡页重建可临时覆盖，宿主拒绝或抛错不落盘',()=>{
 const f=fixture({...original,bossHealth:'long'});
 for(const bossHealth of [undefined,...invalid]){
  const d=f.open(4,{bossHealth});
  assert.equal(d.bossHealth,'long');
  assert.equal(d.setBossHealth(bossHealth),false);
  assert.equal(d.bossHealth,'long');
  assert.equal(d.valid({...original,bossHealth}),false);
  assert.ok(d.valid({...original,bossHealth:'standard'}));
 }
 const edit=f.open(4,{bossHealth:'standard'});
 assert.equal(edit.bossHealth,'standard');
 assert.ok(edit.setBossHealth('short'));
 assert.equal(edit.confirm(()=>false),false);
 assert.throws(()=>edit.confirm(()=>{throw Error('拒绝开战')}),/拒绝开战/);
 assert.equal(edit.bossHealth,'short');
 assert.ok(edit.ready);
 assert.equal(f.writes,0);
 assert.equal(f.open().bossHealth,'long');
});

test('写入失败时在同场重赛和换人数保留血量，补存成功后可重新加载',()=>{
 const f=fixture({...original,bossHealth:'long'}),session={};
 const storage=()=>({...f.storage,setItem(){throw Error('存储已满')}});
 const d=f.open(2,{session,storage});
 d.setBossHealth('short');
 assert.ok(d.confirm(round=>round.bossHealth==='short'));
 assert.equal(d.stored,false);
 assert.equal(f.open().bossHealth,'long');
 const retry=f.open(3,{session,storage});
 assert.equal(retry.bossHealth,'short');
 assert.equal(retry.stored,false);
 assert.ok(retry.confirm(()=>true));
 const restored=f.open(4,{session});
 assert.equal(restored.bossHealth,'short');
 assert.ok(restored.confirm(()=>true));
 assert.deepEqual(session,{});
 assert.deepEqual(f.saved,{...original,bossHealth:'short'});
 assert.equal(f.writes,1);
 assert.equal(f.open(2).bossHealth,'short');
});
