const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {seeds,SLOT_COUNT}=require('../src/roster');
const code=fs.readFileSync(path.resolve(__dirname,'../src/plant-pick.js'),'utf8');

function fixture(owned=seeds.map(s=>s.id)){
 const pool=new Set(owned),saved=new Map();
 const storage=()=>({getItem:k=>saved.get(k)??null,setItem:(k,v)=>saved.set(k,v)});
 const pick=vm.runInNewContext(code+'\nPlantPick',{seeds,SLOT_COUNT,hasPlant:id=>pool.has(id)});
 return {open:options=>pick.create({storage,...options}),pool,saved};
}

test('解锁不足按实际数量布阵，不能用锁卡、字符串或重复项补位',()=>{
 for(let n=0;n<=SLOT_COUNT+1;n++){
  const ids=Array.from({length:n},(_,i)=>i);
  const {open,saved}=fixture(ids),d=open();
  assert.equal(d.size,Math.min(n,SLOT_COUNT));
  for(const id of [-1,58,57,null,'0',NaN,0.1,{}])assert.equal(d.toggle(id),false);
  assert.equal(d.confirm(()=>assert.fail('空阵容不能开局')),false);
  d.recommend();
  assert.equal(new Set(d.ids).size,d.size);
  assert.ok(d.ids.every(id=>ids.includes(id)));
  assert.equal(d.ready,n>0);
  if(n){
   const t=d.ids[0];
   d.toggle(t);
   assert.equal(d.ids.includes(t),false);
   assert.equal(d.confirm(()=>assert.fail('缺位不能开局')),false);
   d.toggle(t);
   assert.equal(d.ready,true);
   assert.equal(d.toggle(7),false);
  }
  assert.equal(saved.size,0);
 }
});

test('取消、换位、填空、清空不移动其他出战位，推荐过滤非法和重复 ID',()=>{
 const d=fixture().open({slots:4,preferred:[57,57,50,999,'7',0]});
 d.recommend();
 assert.deepEqual([...d.ids],[57,50,0,1]);
 d.remove(1);d.remove(2);d.toggle(3);d.toggle(11);
 assert.deepEqual([...d.ids],[57,11,3,1]);
 assert.equal(d.toggle(6),false);
 assert.equal(d.remove(-1),false);
 d.clear();d.remove(3);d.toggle(12);
 assert.deepEqual([...d.ids],[null,null,null,12]);
 d.cancel();d.recommend();
 assert.equal(d.toggle(1),false);
 assert.equal(d.confirm(()=>assert.fail()),false);
});

test('开局前再次核对所有权，拒绝开局和返回均不写，确认只交出一份快照',()=>{
 const {open,pool,saved}=fixture();
 const d=open();
 d.recommend();const original=[...d.ids];
 d.ids[0]=100;
 pool.delete(0);
 assert.equal(d.ready,false);
 assert.equal(d.confirm(()=>assert.fail()),false);
 pool.add(0);
 assert.equal(d.confirm(()=>false),false);
 assert.equal(saved.size,0);
 assert.ok(d.confirm(deck=>{
  assert.deepEqual([...deck],original);
  assert.equal(d.confirm(()=>assert.fail()),false);
  deck.reverse();
 }));
 assert.equal(d.confirm(()=>assert.fail()),false);
 assert.deepEqual([...open().ids],original);
 const edit=open();edit.clear();edit.cancel();
 assert.deepEqual([...open().ids],original);
 assert.ok(open({scope:'other'}).ids.every(id=>id===null));
 assert.ok(open({slots:4}).ids.every(id=>id===null));
});

test('损坏、越权、重复、缺位及超长记忆全都不能直接出战，存储被禁用仍可选卡',()=>{
 const {open}=fixture([0,1,2,3,4]);
 for(const raw of ['{','null','{}','[1,1,2,3,4]','[0,1,3,2,57]','[0,1,2,3,"4"]','[2]','[0,1,2,3,4,5]']){
  const d=open({storage:()=>({getItem:()=>raw})});
  assert.equal(d.ready,false);
  d.recommend();assert.ok(d.ready);
 }
 const d=open({storage:()=>{throw Error('存储不可用')}});
 d.recommend();
 assert.ok(d.confirm(ids=>assert.deepEqual([...ids],[0,1,2,3,4])));
 assert.equal(d.stored,false);
});

test('新增解锁只补空位，临时开局失败不写入，可重新确认',()=>{
 const {open,pool,saved}=fixture([0,1,2,3,4]);
 const first=open(),ids=[2,1,3,4,0];
 for(const id of ids)first.toggle(id);
 assert.throws(()=>first.confirm(()=>{throw Error('拒绝开局')}),/拒绝开局/);
 assert.ok(first.ready);
 assert.equal(saved.size,0);
 assert.ok(first.confirm(()=>true));
 pool.add(57);
 const next=open();
 assert.deepEqual([...next.ids],[...ids,null]);
 assert.equal(next.ready,false);
 assert.equal(next.next,5);
 assert.ok(next.toggle(57));
 assert.ok(next.ready);
 assert.ok(next.confirm(deck=>assert.deepEqual([...deck],[...ids,57])));
});

test('同机双人从 P2 确认时复核 P1，越权或对局拒绝不保存任一方',()=>{
 const pool=new Set(seeds.map(s=>s.id)),memory=new Map(),windows=[];
 const src=name=>fs.readFileSync(path.resolve(__dirname,'../src/'+name+'.js'),'utf8');
 const localStorage={getItem:k=>memory.get(k)??null,setItem:(k,v)=>memory.set(k,v)};
 const open=vm.runInNewContext(code+'\n'+src('plant-pick-panel')+`
  plantPickPanel=options=>windows.push(options);
  pickVersusPlants`,{seeds,SLOT_COUNT,hasPlant:id=>pool.has(id),windows,window:{localStorage}});
 let calls=0;
 open({localPlayers:2,slots:2,back:()=>{},start:(a,b)=>{
  assert.deepEqual([...a],[57,0]);assert.deepEqual([...b],[1,0]);
  return ++calls===2;
 }});
 const p1=windows.at(-1);
 p1.draft.toggle(57);p1.draft.toggle(0);p1.next();
 const p2=windows.at(-1);
 p2.draft.toggle(1);p2.draft.toggle(0);
 pool.delete(57);
 assert.equal(p2.draft.confirm(p2.start),false);assert.equal(calls,0);
 pool.add(57);
 assert.equal(p2.draft.confirm(p2.start),false);assert.equal(calls,1);
 assert.equal(memory.size,0);
 assert.equal(p2.draft.confirm(p2.start),true);assert.equal(calls,2);
 assert.deepEqual([...memory.values()],['[57,0]','[1,0]']);
});

test('双人擂台战依次比较守住、击退、剩余推车和时间，成绩相同平手',()=>{
 const source=fs.readFileSync(path.resolve(__dirname,'../src/plant-pick-duel.js'),'utf8');
 const {compare}=vm.runInNewContext(source+'\nPlantPickDuel');
 const a={won:true,kills:20,carts:3,seconds:90},loss={...a,won:false};
 for(const [best,other] of [[a,loss],[loss,{...loss,kills:19,carts:5}],
   [a,{...a,carts:2,seconds:75}],[a,{...a,seconds:90.1}],[loss,{...loss,seconds:89.9}]]){
  assert.ok(compare(best,other)>0);assert.ok(compare(other,best)<0);
 }
 assert.equal(compare(a,{...a}),0);
 assert.equal(compare(loss,{...loss}),0);
});
