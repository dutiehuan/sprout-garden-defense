const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const Study=require('../src/study');
const reload=data=>Study.restore(JSON.parse(JSON.stringify({log:data.log})));
const value=text=>text.split('/').map(Number).reduce((n,d)=>n/d);

test('456 道内置数学题按知识点均衡最小、中间和最大答案，备选值符合题意',()=>{
 const topics=new Map();
 for(const band of [1,2,3]){
  const history=[];
  for(let i=0;i<Study.size('math',band);i++){
   const q=Study.draw('math',band,history);
   history.push(q.id);
   const nums=q.choices.map(value);
   assert.equal(new Set(nums).size,3,q.id);
   const [a,b]=q.prompt.match(/\d+/g).map(Number);
   for(const n of nums){
    assert.ok(Number.isFinite(n)&&n>=0,q.id);
    if(q.topic==='分数')assert.ok(n>0&&n<1,q.id);
    else assert.ok(Number.isInteger(n),q.id);
    if(q.topic==='应用题')assert.ok(n<=a,q.id);
    if(['数位','除法'].includes(q.topic))assert.ok(n<=9,q.id);
    if(q.topic==='乘法')assert.ok(n%a===0&&n<=9*a,q.id);
    if(q.topic==='百分数')assert.ok(n>0&&n<a,q.id);
    if(q.topic==='周长')assert.ok(n%2===0&&n>2*b,q.id);
   }
   const counts=topics.get(q.topic)||[0,0,0];
   counts[nums.filter(n=>n<nums[q.answer]).length]++;
   topics.set(q.topic,counts);
  }
  assert.equal(new Set(history).size,[0,128,184,144][band]);
 }
 assert.equal(topics.size,12);
 for(const [topic,counts] of topics)assert.ok(Math.max(...counts)-Math.min(...counts)<=1,topic+' '+counts);
});

test('旧数学错题重做原选项并归档，随后新版战斗错答覆盖上次错选且累计次数',()=>{
 const id='math1-sum-0',old=[1,id,2,'ultimate'];
 let data=Study.restore({log:[old]});
 const mistake=()=>Study.mistakes(data,true)[0];
 const picked=()=>mistake().q.choices[mistake().wrongIndex];
 const redo=()=>Study.review(id,data);
 assert.equal(picked(),'2');
 assert.deepEqual(redo().choices.sort(),['2','3','4']);
 const retry=redo();
 assert.equal(Study.record(data,retry,retry.choices.indexOf('4'),'review',2),false);
 data=reload(data);
 assert.equal(picked(),'4');
 assert.deepEqual(data.log[0],old);
 assert.deepEqual(data.log[1],[2,id,1,'review']);
 const oldReview=redo();
 assert.ok(Study.record(data,oldReview,oldReview.answer,'review',3));
 data=reload(data);
 assert.ok(mistake().mastered);
 assert.equal(picked(),'4');
 const current=Study.review(id);
 const next=current.choices.find(c=>!oldReview.choices.includes(c));
 assert.ok(next,'新练习应使用调整后的干扰项');
 assert.equal(Study.record(data,current,current.choices.indexOf(next),'random',4),false);
 data=reload(data);
 assert.equal(mistake().count,3);
 assert.equal(mistake().mastered,false);
 assert.equal(picked(),next);
 assert.deepEqual(redo().choices.sort(),current.choices.sort());
 const currentReview=redo();
 assert.ok(Study.record(data,currentReview,currentReview.answer,'review',5));
 data=reload(data);
 assert.equal(picked(),next);
 assert.ok(mistake().mastered);
 assert.equal(Study.report(data).total,5);
 assert.equal(Study.report(data).correct,2);
});

test('答题界面从错题本重做用原题选项，从普通练习进入同题用新版',()=>{
 const id='math1-sum-0',data=Study.restore({log:[[1,id,1,'practice']]});
 const shown=[];
 const quiz=vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../src/quiz.js'),'utf8')+'\nquiz',{
  Study,profile:{data},recent:[],inGarden:false,sourceNames:{},grades:{},escapeHTML:x=>x,
  screen:(kind,title,render)=>render(),btn:label=>shown.push(label.split('</span>')[1])
 });
 for(const source of ['review','practice']){
  shown.length=0;
  quiz({source,ids:[id],subject:'math',round:1});
  assert.deepEqual(shown.sort(),source==='review'?['2','3','4']:['1','2','3']);
 }
});
