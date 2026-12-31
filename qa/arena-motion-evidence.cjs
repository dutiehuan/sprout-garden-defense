// node qa/arena-motion-evidence.cjs [--frames]
// Summarize only reports that match the current integration fixture.
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {createHash}=require('node:crypto'),{seeds}=require('../src/roster.js');
const {baselineHtml,candidateHtml}=require('../tests/arena-motion-fixture.cjs');
const digest=x=>createHash('sha256').update(x).digest('hex');
const hash=digest(candidateHtml()),key=hash.slice(0,12),root=path.resolve(__dirname,'..');
const dir=require('../tests/arena-motion-fixture.cjs').outputDir,rel='./';
const baseline=digest(baselineHtml());
const read=file=>JSON.parse(fs.readFileSync(path.join(dir,file),'utf8'));
const engines=['chromium','webkit'],labels=['Edge','WebKit'];
const names={2:[2,4],3:[4,2,0],4:[4,2,0,1]};
const layout=(n,l)=>n+' 人'+(l==='wide'?'横':'竖');
const output=[],put=line=>output.push(line);
const table=(...cols)=>{put('| '+cols.join(' | ')+' |');put('|'+cols.map(()=>'---|').join(''))};
const min=(list,k)=>Math.min(...list.map(s=>s[k]));
function validate(s,native){
  assert.equal(s.name,seeds[s.id].name);
  assert.ok(s.jointDiff>0&&s.minDiff>0&&s.minDiff===Math.min(...s.idleDiff));
  assert.equal(s.idleDiff.length,6);
  assert.ok(s.frames.length===7&&s.frames.every(n=>n>0));
  const p=s.poses;
  assert.equal(p.length,43);
  for(const [i,v] of p.entries()){
    assert.equal(v.id,s.id);
    assert.match(v.node,native?/^native$/:/^arena-[3-6]$/);
    if(i){
      const prev=p[i-1];
      assert.ok(v.tm>prev.tm&&v.left!==prev.left&&v.right!==prev.right);
      assert.notDeepEqual(v.matrix,prev.matrix);
    }
  }
  const moment=label=>p.find(v=>v.label===label);
  const released=moment('fire'),cast=moment('cast'),idle=p[6].at;
  const close=(actual,want)=>assert.ok(Math.abs(actual-want)<1e-6);
  close(released.at-idle,110);close(moment('hit').at-idle,380);
  close(cast.at-moment('charge').at+25,512);close(moment('skillHit').at-cast.at,288);
  assert.ok(moment('windup').kick<0&&released.fire>.99&&released.kick>0);
  assert.ok(moment('hurt').hit>.99&&moment('charge').focus>0&&cast.cast>.99);
  assert.equal(p.at(-1).draw+p.at(-1).hit+p.at(-1).release,0);
}
const frames=engines.map(engine=>{
  const run=read(engine+'/frames.json');
  assert.equal(run.sourceHash,hash);
  assert.equal(run.cases.length,6);assert.equal(run.extra.length,42);
  assert.deepEqual(run.roster.map(s=>s.id),seeds.map(s=>s.id));
  for(const group of run.cases)assert.deepEqual(group.seats.map(s=>s.id),names[group.count]);
  for(const mode of ['reduced','native']){
    const extra=run.extra.filter(row=>row.mode===mode);
    assert.deepEqual(extra.slice(6).flatMap(row=>row.seats.map(s=>s.id)),seeds.map(s=>s.id));
    for(const row of extra.slice(0,6))assert.deepEqual(row.seats.map(s=>s.id),names[row.count]);
    for(const row of extra)for(const seat of row.seats)validate(seat,mode==='native');
  }
  for(const s of [...run.roster,...run.cases.flatMap(row=>row.seats)])validate(s,false);
  const enemy=read('enemies/'+key+'/'+engine+'.json');
  assert.ok(enemy.identical&&enemy.candidate===hash&&enemy.baseline===baseline);
  assert.equal(enemy.rgbaHashes.length,380);
  const rotation=read('compat/'+key+'/rotation/'+engine+'/result.json');
  assert.ok(rotation.passed&&rotation.sha256===hash&&rotation.cases.length===6&&rotation.cases.every(c=>c.allTapped));
  console.log(engine,run.browser,'58 + 18 seats x 3 modes x 43 samples. Enemy frame hashes: 380. Rotation: 6.');
  return run;
});
put('### 默认阵容六组合\n');
put('数值为常规 Pixi 下各席位的最小变化像素数，按 Edge / WebKit 排列。点击链接看全景。\n');
table('人数与方向','P1 起的永久 ID','相邻待机帧','仅改变叶柄角度','显示同步头像','全景');
for(const count of [2,3,4])for(const side of ['wide','tall']){
  const pair=frames.map(run=>run.cases.find(c=>c.count===count&&c.layout===side));
  const value=k=>pair.map(s=>min(s.seats,k)).join(' / ');
  const pics=pair.map((s,i)=>'['+labels[i]+']('+rel+engines[i]+'/'+s.screen+')').join(' · ');
  const badges=pair.map(g=>g.seats.filter(s=>s.poses.every(p=>p.badge)).length);
  put('| '+[layout(count,side),names[count].join('、'),value('minDiff'),value('jointDiff'),badges.join(' / '),pics].join(' | ')+' |');
}
put('\n### 58 株逐株核验\n');
put('每行均为在多人防御战测试副本指定该 ID 后的实绘结果。两列像素数取常规 Pixi，按 Edge / WebKit 排列。动作列依次为待机、前摇、发射、受击、技能。每株均通过双端常规 Pixi、减动态 Pixi、强制初始化失败的原生路径共六组断言。点击图链查看八格序列。\n');
table('ID','植物','推荐首株席位','相邻待机最小差','独立叶片差','待 / 蓄 / 发 / 伤 / 技','八格');
for(const {id,name} of seeds){
  const pair=frames.map(run=>run.roster[id]),value=k=>pair.map(s=>s[k]).join(' / ');
  const seats=Object.keys(names).filter(n=>names[n].includes(id)).map(n=>n+'人 P'+(names[n].indexOf(id)+1));
  const strips=pair.map((s,i)=>'['+labels[i]+']('+rel+engines[i]+'/'+s.strip+')').join(' · ');
  put('| '+[id,name,seats.join('、')||'模拟选入',value('minDiff'),value('jointDiff'),'✓ / ✓ / ✓ / ✓ / ✓',strips].join(' | ')+' |');
}
if(!process.argv.includes('--frames')){
  const review=read('gallery/review.json');
  put('\n### 串行密集场景\n');
  put('每行前两列回调频率和更新加绘制 p95 按原版 → 候选排列。其余列为候选，所有耗时单位均为 ms。回调间隔表示两次浏览器回调入口之间的实耗。\n');
  table('浏览器与场景','回调 Hz','更新加绘制 p95','采样帧','更新加绘制峰值','植物 p95 / 峰值','间隔 p95 / 峰值','间隔 >50 / >100 ms 次数');
  for(const [i,kind] of engines.entries()){
    assert.equal(review[kind].checks.length,3);
    assert.ok(review[kind].checks.every(c=>c.states===128&&c.tiles===1216));
    const perf=read('perf/serial/'+kind+'-paired.json');
    assert.ok(perf.passed&&!perf.smoke&&perf.runs.length===12);
    assert.deepEqual(perf.inputSha256,{baseline,candidate:hash});
    for(const count of [2,3,4])for(const width of [844,390]){
      const find=variant=>perf.runs.find(s=>s.variant===variant&&s.count===count&&s.width===width);
      const old=find('baseline').stats,run=find('candidate'),s=run.stats;
      assert.ok(run.frames.every(f=>f.nodes===count&&f.passes===1));
      const interval=s.intervalMs,peak=x=>x.p95+' / '+x.max;
      put('| '+[labels[i]+' '+layout(count,width===844?'wide':'tall'),old.callbackHz+' → '+s.callbackHz,
        old.tickAndDrawMs.p95+' → '+s.tickAndDrawMs.p95,s.samples,s.tickAndDrawMs.max,peak(s.plantsOnlyMs),peak(interval),
        interval.over50+' / '+interval.over100].join(' | ')+' |');
    }
  }
}
const file=process.argv.includes('--frames')?'frame-tables.md':'tables.md';
fs.writeFileSync(path.join(dir,file),output.join('\n')+'\n');
console.log('PASS',key,file);
