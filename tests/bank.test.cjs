const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const Study=require('../src/study');
const Bank=vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../src/questions.js'),'utf8')+'\nFamilyBank',{Study});
test('家长题库支持带引号、换行、制表符和 JSON，拒绝重复、缺项、错年级和整批中的坏题',()=>{
 const csv='\uFEFF'+Bank.template+'\r\n英语,六年级,"Hello, ""A""",Hi,Yes,No,"a\nb"';
 const {bank,seq}=Bank.add([],Bank.parse(csv),0);
 assert.equal(bank[1].prompt,'Hello, "A"');assert.equal(bank[1].explanation,'a\nb');assert.equal(bank[1].grade,6);
 assert.equal(Bank.add([],Bank.parse('语文\t1\t鸟\t天\t水\t火'),seq).bank[0].id,'family-cn-3');
 assert.equal(Bank.add([],Bank.parse(JSON.stringify(bank)),0).bank.length,2);
 for(const line of ['数学,3,错题,1,1,3','英语,7,错题,1,2,3','体育,1,错题,1,2,3','英语,1,题,1,2']){
  assert.throws(()=>Bank.add(bank,Bank.parse('英语,1,valid,1,2,3\n'+line),seq),/第 2 题/);assert.equal(bank.length,2);
 }
 assert.throws(()=>Bank.add(bank,Bank.parse(Bank.template),seq),/已有/);
 assert.throws(()=>Bank.parse('cn,3,"'),/闭合/);
});
test('年级科目精确匹配，单题重复、内置回退、删除后保留统计且错题不再出现',()=>{
 const saved=Bank.add([],Bank.parse(Bank.template),0);
 const {bank}=Bank.restore(JSON.parse(JSON.stringify(saved)));Study.setBank(bank);
 const id=bank[0].id;
 for(const [s,n,prefer] of [['math',4,true],['cn',3,true],['math',3,false]])assert.notEqual(Study.drawFor(s,n,[],prefer).id,id);
 const q=Study.drawFor('math',3,[id],true),data=Study.empty();assert.equal(q.id,id);
 assert.ok(!Study.record(data,q,(q.answer+1)%3,'skill'));
 assert.equal(Study.mistakes(Study.restore(data))[0].q.id,id);
 const again=Study.review(id);assert.ok(Study.record(data,again,again.answer,'review'));
 Study.setBank([]);
 const result=Study.restore(data);assert.equal(Study.mistakes(result,true).length,0);
 assert.equal(Study.report(result).total,2);assert.equal(Study.report(result).bySource.skill.total,1);
});
