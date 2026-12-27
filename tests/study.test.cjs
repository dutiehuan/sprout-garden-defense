const test=require('node:test'),assert=require('node:assert/strict'),S=require('../src/study');
test('九组共696道题，遍历验证题干、解析、选项及重复回避',()=>{
 const ids=new Set();
 for(const k of Object.keys(S.subjects))for(const n of [1,2,3]){
  const recent=[],prompts=new Set(),data=S.empty();
  for(let j=0;j<S.size(k,n);j++){
   const q=S.draw(k,n,recent);recent.push(q.id);ids.add(q.id);prompts.add(q.prompt);
   assert.equal(q.subject,k);assert.equal(q.difficulty,n);assert.ok(q.topic&&q.prompt&&q.explanation);
   assert.equal(new Set(q.choices).size,3);
   assert.ok(S.record(data,q,q.answer,'practice'));
   if(k==='math'){
    const nums=q.prompt.match(/\d+/g).map(Number);
    const [a,b,c,d]=nums;
    const expected={'加法':a+b,'减法':a-b,'乘法':a*b,'除法':a/b,'数位':Math.floor(a/10),'应用题':a-b,
      '面积':a*b,'周长':(a+b)*2,'百分数':a*b/100,'体积':a*b*c,'简易方程':(c-b)/a,'分数':(a+c)+'/'+d};
    assert.equal(q.choices[q.answer],String(expected[q.topic]));
   }
  }
  assert.equal(prompts.size,recent.length);
 }
 assert.equal(ids.size,696);
});
test('错题持久化后可复习，答对归档，再错回到待复习',()=>{
 let data=S.empty(),q=S.draw('en',3),wrong=(q.answer+1)%3;
 assert.ok(!S.record(data,q,wrong,'revive'));
 data=S.restore(JSON.parse(JSON.stringify(data)));
 const m=S.mistakes(data)[0];
 assert.equal(m.q.choices[m.wrongIndex],q.choices[wrong]);assert.equal(m.count,1);
 const review=S.review(m.id);assert.ok(S.record(data,review,review.answer,'review'));
 assert.equal(S.mistakes(data).length,0);assert.ok(S.mistakes(data,true)[0].mastered);
 S.record(data,q,wrong,'unlock');assert.equal(S.mistakes(data)[0].count,2);
 assert.equal(S.report(data).correct,1);assert.equal(S.report(data).total,3);
});
test('家长报告按本地自然日、来源、科目和知识点统计，过滤无效数据',()=>{
 const data=S.restore({log:[null,[],[23,'bad',0,'practice']]});
 const now=new Date(2026,11,27,8).getTime(),day=86400000;
 const first=S.draw('math',1),second=S.draw('cn',2);
 S.record(data,first,first.answer,'practice',now-7*day);
 S.record(data,second,(second.answer+1)%3,'ultimate',now-6*day);
 S.record(data,first,first.answer,'unlock',now);
 let r=S.report(data,7,now);
 assert.equal(r.total,2);assert.equal(r.daily.length,2);assert.equal(r.bySubject.cn.total,1);
 assert.equal(r.bySource.unlock.correct,1);assert.equal(r.topics[0].topic,second.topic);
 assert.equal(S.report(data,1,now).total,1);assert.equal(S.report(data,0,now).total,3);
});
