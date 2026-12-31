// Bound to one completed study. Without --write, verify every derived value
// and the Markdown report from the archived input, with no browser or writes.
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {dir,read,hash,control,inputs}=require('./bed_fixture.cjs');
const {verify}=require('./webkit_beds.cjs');
const {timing,pixels}=require('./bed_metrics.cjs');
const out=name=>path.join(dir,'..',name);
const runHash='55135ea22bd489c5f863a36d5fafd0d364e837f0d656fca093110ca904832b50';
const both=(g,fn)=>[fn(g.once),fn(g.staged)].join(' → ');
const pair=(g,key,metric='median')=>both(g,v=>v[key][metric]);
const table=(fields,rows)=>['| '+fields.join(' | ')+' |','|'+fields.map(()=>'---').join('|')+'|',
 ...rows.map(row=>'| '+row.join(' | ')+' |')].join('\n');

function report(data){
 const {waves,pixels:p}=data;
 const [third,fourth]=waves,a=third.all,b=fourth.all;
 const changes=third.paired.changes;
 const byWave=fn=>waves.map(w=>[w.wave,...fn(w.all,w)]);
 const first=table(['波','预热首帧','首帧提交（范围）','下一回调间隔','后四帧合计','前五帧合计','24 帧合计','正式首帧','正式首帧提交'],
  byWave((g,w)=>[w.start-24,both(g,x=>x.warmFirst.median+'（'+x.warmFirst.min+'–'+x.warmFirst.max+'）'),
   pair(g,'firstGap'),pair(g,'nextFour'),pair(g,'firstFive'),pair(g,'warmTotal'),w.start,pair(g,'first')]));
 const cost=table(['波','每种提交数','提交 P95','提交 P99','跨价帧数','跨价 P95','回调 P95','回调 P99','实际开始间隔 P95','提交结束至下次开始 P95'],
  byWave(g=>[g.once.work.n,pair(g,'work','p95'),pair(g,'work','p99'),g.once.cross.n,pair(g,'cross','p95'),
   pair(g,'raf','p95'),pair(g,'raf','p99'),pair(g,'entry','p95'),pair(g,'after','p95')]));
 const tails=table(['波','每种间隔数','>19','超出 19 的累计值','>25','其中起点提交 ≤2','>33'],
  byWave(g=>[g.once.raf.n,...['over19','excess19','over25','shortWork','over33'].map(key=>both(g,s=>s[key]))]));
 const batches=table(['波','第一批','第二批','一次预建先跑的六对','分次先跑的六对','去任一对的差值','去任两对的差值'],
  byWave((g,w)=>[...w.batches,w.byFirst.once,w.byFirst.staged].map(x=>pair(x,'raf','p95'))
   .concat(w.paired.omitOneRaf.join(' 至 '),w.paired.omitTwoRaf.join(' 至 '))));
 const details=table(['对','先跑','7147','7147–7151 合计','第三波回调 P95','第四波回调 P95','第四波 >25','9168 提交'],
  third.runs.once.map((r,i)=>{
   const values=(w,fn)=>both(w.runs,x=>fn(x[i]));
   return [r.pair,third.byFirst.once.pairs.includes(r.pair)?'一次':'分次',values(third,x=>x.warmFirstFive[0]),
    values(third,x=>x.warmFirstFive.reduce((s,n)=>s+n,0)),values(third,x=>x.raf95),values(fourth,x=>x.raf95),
    values(fourth,x=>x.over25),values(fourth,x=>x.frame9168)];
  }));
 const peak=fourth.runs.staged.reduce((a,b)=>b.over25>a.over25?b:a);
 return [
  '# WebKit 横屏底座预建对照 · 2026-12-30',
  '**保留 R2 一次预建。** 分次方案在 12 对中都缩短了第一次取底座的提交，但后续四帧的代价抵消了收益。第四波回调间隔 P95 为 '+pair(b,'raf','p95')+' ms。完整图集和 '+p.matched+' 帧画面均一致。',
  '下表按 **一次预建 → 分次预建** 排列，时间单位为 ms。本次在同一份 R2 上改变底座预建策略。[原正式验收](../rc320-r2/perf/summary.md)对比 3.1.0 与 R2，横屏第四波回调 P95 仍记为 24 → 26 ms。两次试验的对照对象和采集时间不同。',
  '## 第一次绘制与预热',
  '开局 start() 和 render() 的合计中位数为 '+pair(a,'initial')+'，不含导航、尺寸调整和跳到战斗窗口的模拟。此时还没用到底座。7147 是重放中首次取图的预热帧，9107 沿用已完成的图集。下表除了范围均为中位数。合计先逐次求和再取中位数，不含等待回调的时间。',
  first,
  '逐对用分次减一次，7147 提交差中位数为 '+changes.firstWarm.median+'，7148–7151 为 +'+changes.nextFour.median+'，前五帧为 +'+changes.firstFive.median+'，24 帧为 +'+changes.warmTotal.median+'。7148–7151 的总提交范围为 '+both(a,s=>s.nextFour.min+'–'+s.nextFour.max)+'。这四帧中分次方案继续写入前帧已取用的图集，计时还包含场景更新和其他绘制。',
  '## 每波正式提交与回调',
  cost,tails,
  '每波 60 次提交和 59 个相邻回调间隔，按方案跨 12 次合并原值，按向上取整秩求分位数。各列独立统计。回调使用 requestAnimationFrame 时间戳，实际开始以 performance.now() 计。第三、四波分别取 7171–7230 和 9131–9190，不跨波或跨次做差。',
  '## 第四波的长间隔是否集中在个别对',
  '第 '+peak.pair+' 对占分次方案 '+peak.over25+' / '+b.staged.over25+' 个超过 25 ms 的间隔。下面分批及按先后顺序重算回调 P95。另同步去掉一对或两对，列出全部 12 或 66 种删法的 P95 差值范围。子样本重叠，只用于检查结果对个别对的敏感度。',
  batches,
  '第四波逐对 P95 差值中位数为 +'+fourth.paired.changes.gapP95.median+'。第 9168 帧的提交范围为 '+both(b,s=>s.frame9168.min+'–'+s.frame9168.max)+'。同时排除 9167→9168 和 9168→9169 后，各剩 '+b.once.noAdjacent.n+' 个间隔，P95 为 '+pair(b,'noAdjacent','p95')+'。没有跨缺口补连。',
  details,
  '## 像素、策略与边界',
  '每种方案各另跑一次，计时页不读像素。比较 48 个预热帧和 120 个正式帧的 1688×780 画布 RGBA，SHA-256 一致 '+p.matched+' / '+p.frames+'，未读开局画面。完成后的 '+p.dimensions.join('×')+' 底座图集哈希、45 个槽位坐标、各格覆盖量均一致，每格至少 '+p.inkMin+' 个像素的 alpha 大于 128。每次回放有 '+p.blits+' 次取图，顺序相同。第 9168 帧第 '+p.slot32At9168+' 次取槽 32，无写回。',
  '一次方案保持 R2 原逻辑，7147 首次取图前画完 45 格。分次方案先处理当前植物需要的格子，再按行补到至少 9 格或填满。该对局于 7147–7151 各画 9 格。分次还增加了扫描、集合和每帧分支。无法单独归因于图集写回，也无法从提交计时推断 GPU 完成时间或真机帧率。',
  'WebKit '+data.version+'，844×390，DPR 2，种子 2751，第 50 关，静音。两批各 6 对，逐对轮换，第二批首对反序。核对每次的 120 帧 × 12 项状态、价格翻转、投影和返回时页面可见性。像素来自独立回放的画布，未测最终屏幕合成。',
  '## 复算',
  '从项目根目录执行 node qa/bed_report.cjs 只读验证原始数据、统计和本文，再执行 node --test qa/check_webkit_beds.cjs。未更换交付版，无需重新采集。',
  '[原始记录](paired/runs.jsonl) · [输入和试验页哈希](paired/manifest.json) · [逐对统计](summary.json) · [试验页生成](../../qa/bed_fixture.cjs) · [采集](../../qa/webkit_beds.cjs) · [计算](../../qa/bed_metrics.cjs)',
  'R2 网页 SHA-256 为 '+inputs.release+'。本次记录 SHA-256 为 '+runHash+'。'
 ].join('\n\n')+'\n';
}
function main(){
 const {rows,record}=verify();
 assert.equal(record.runs,runHash);
 const data={version:control.version,record,metrics:hash(read(require.resolve('./bed_metrics.cjs'))),
  report:hash(read(__filename)),waves:timing(rows),pixels:pixels(rows)};
 assert.equal(data.pixels.matched,168);
 assert.equal(data.pixels.atlasEqual,true);
 const files={'summary.json':JSON.stringify(data,null,2)+'\n','summary.md':report(data)};
 const args=process.argv.slice(2);
 if(args.length){
  assert.deepEqual(args,['--write']);
  for(const name of Object.keys(files))assert.ok(!fs.existsSync(out(name)),name+' exists');
  for(const [name,body] of Object.entries(files))fs.writeFileSync(out(name),body,{flag:'wx'});
 }
 for(const [name,body] of Object.entries(files))assert.equal(hash(read(out(name))),hash(body),name);
 console.log('Verified',data.waves.length*24,'windows and',data.pixels.matched,'frame pairs, atlas equal.');
}
main();
