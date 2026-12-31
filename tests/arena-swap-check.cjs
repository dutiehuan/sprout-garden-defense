'use strict';
// Run the same local checks before and after the shared entry is integrated.
// The strict preflight runs before any report is written, or browser opened.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const {createHash}=require('node:crypto');
const {mount,output,root}=require('./arena-swap-fixture.cjs');
const args=process.argv.slice(2);
assert.ok(args.length===0||args.length===1&&args[0]==='--integrated',
 '用法 node tests/arena-swap-check.cjs [--integrated]');
if(args.length)process.env.ARENA_SWAP_REQUIRE_INTEGRATED='1';
const {meta}=mount(()=>{});
const strict=process.env.ARENA_SWAP_REQUIRE_INTEGRATED==='1';
if(strict)assert.ok(meta.integrated&&meta.source===meta.fixture);
const out=output();
fs.mkdirSync(out,{recursive:true});
const report={passed:false,strict,integrated:meta.integrated,source:meta.source,fixture:meta.fixture,
 node:process.version,files:{},balance:[],engines:{}};
const save=()=>fs.writeFileSync(path.join(out,'check.json'),JSON.stringify(report,null,2)+'\n');
for(const folder of ['src','tests']){
 for(const f of fs.readdirSync(path.join(root,folder)).filter(name=>name.startsWith('arena-swap-'))){
  const name=folder+'/'+f;
  report.files[name]=createHash('sha256').update(fs.readFileSync(path.join(root,name))).digest('hex');
 }
}
save();
function run(name,engine='',env={}){
 const file='tests/arena-swap-'+name+'.cjs';
 const args=name==='model'?['--test','--test-reporter=spec',file]:[file,...(engine?[engine]:[])];
 const r=spawnSync(process.execPath,args,{cwd:root,env:{...process.env,...env},encoding:'utf8',
  maxBuffer:8*1024*1024,windowsHide:true});
 if(r.error)throw r.error;
 if(r.stderr)process.stderr.write(r.stderr);
 if(name!=='balance')process.stdout.write(r.stdout);
 assert.equal(r.status,0,args.join(' '));
 return r.stdout;
}
fs.writeFileSync(path.join(out,'model.log'),run('model'));
for(const first of [37001,47101,58301]){
 const text=run('balance','',{ARENA_SWAP_SEED:String(first),ARENA_SWAP_RUNS:'20',ARENA_SWAP_GROUP:'',
  ARENA_SWAP_JSON:'1',ARENA_SWAP_REQUIRE_MIX:'1'});
 const data=JSON.parse(text);
 assert.equal(data.output.length,8);
 const groups=data.output.map(g=>{
  assert.ok(g.breached&&g.held,g.scenario+' 单边全胜，起始种子 '+first);
  assert.equal(g.rounds.length,20);
  return [g.scenario,g.breached,g.held];
 });
 const breached=groups.reduce((n,g)=>n+g[1],0);
 report.balance.push({first,breached,held:160-breached,groups});
 fs.writeFileSync(path.join(out,'replay-'+first+'.json'),text);
 console.log(first,'攻破',breached,'守满',160-breached);
 save();
}
for(const engine of ['chromium','webkit']){
 const record=report.engines[engine]={};
 for(const test of ['ui','layout']){
  run(test,engine);
  const r=JSON.parse(fs.readFileSync(path.join(out,engine,test+'.json'),'utf8'));
  assert.ok(r.passed&&r.integrated===meta.integrated&&r.source===meta.source&&r.fixture===meta.fixture);
  assert.deepEqual(r.errors,[]);
  record.version=r.version;
  if(test==='ui')Object.assign(record,{steps:r.steps,plants:r.frames.plants.length,foes:r.frames.foes.length,results:r.results});
  else Object.assign(record,{layouts:r.layouts.length,pages:r.catalogs.reduce((n,c)=>n+c.total,0)});
  save();
 }
}
report.passed=true;save();
console.log('PASS',meta.integrated?'成品':'内存模拟接入',meta.fixture);
