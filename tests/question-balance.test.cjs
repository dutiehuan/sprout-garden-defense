const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {levels,preview}=require('../src/levels'),{foeStats}=require('../src/roster');

// Always pick the first eligible question, including after a save and reload.
function study(){
 const source=fs.readFileSync(path.join(__dirname,'../src/study.js'),'utf8');
 return vm.runInNewContext(source+'\nMath.random=()=>0;Study');
}
const family=(id,grade=2)=>({id:'family-math-'+id,subject:'math',grade,
 prompt:'练习 '+id,correct:'2',wrong1:'1',wrong2:'3',explanation:''});

test('三科轮换时两道数学家长题交替出现，跨科记录和重载不重置去重',()=>{
 const s=study(),rows=[family(1),family(2)];
 s.setBank(rows);
 let data=s.empty();
 const math=[];
 for(let i=0;i<12;i++){
  const history=data.log.slice(-24).map(r=>r[1]);
  const q=s.drawFor(['cn','math','en'][i%3],2,history,true);
  if(q.subject==='math')math.push(q.id);
  s.record(data,q,q.answer,'random');
  data=s.restore(JSON.parse(JSON.stringify(data)));
 }
 assert.deepEqual(math,[rows[0].id,rows[1].id,rows[0].id,rows[1].id]);
 assert.equal(s.report(data).correct,12);
});

test('按当前题池去重，排除跨年级、重复复习和已删除记录，单题仍可重复',()=>{
 const s=study(),rows=[family(1),family(2),family(3),family(4,4)];
 const [a,b,c,other]=rows.map(q=>q.id);
 s.setBank(rows);
 const recent=[c,a,b,b,other,'family-math-98'];
 assert.equal(s.drawFor('math',2,recent,true).id,c);
 assert.equal(s.drawFor('math',4,recent,true).id,other);
 assert.ok(s.drawFor('math',2,recent,false).id.startsWith('math1-'));
 assert.ok(s.drawFor('math',5,recent,true).id.startsWith('math3-'));
});

test('五十关布阵提示中点名的敌人均实际参加本关战斗',()=>{
 const absent=[];
 for(const {id,hint} of levels){
  const enemies=preview(id);
  for(const foe of foeStats)if(hint.includes(foe.name)&&!enemies.includes(foe.id))absent.push([id,foe.name]);
 }
 assert.deepEqual(absent,[]);
});
