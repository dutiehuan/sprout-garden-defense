// node qa/rc-arena-review.cjs <release.html> <arena-final> <arena-final-ui> [--write]
// Read-only by default. Re-evaluate the captured state and bind the UI log to its clock derivative.
'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const assert=require('node:assert/strict'),{createHash}=require('node:crypto');
const {execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'..');
const text=file=>fs.readFileSync(file,'utf8'),json=file=>JSON.parse(text(file));
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const hash=file=>digest(fs.readFileSync(file));
const links=(from,to)=>path.relative(from,to).replaceAll('\\','/');
const repeated=n=>Array(4).fill(n);
function checkBoard(s){
  const {size:[w,h],upper,lower,avatar:a,hud,seats}=s;
  assert.deepEqual(upper,[0,0,w,lower[1]]);
  assert.deepEqual(lower,[0,upper[3],w,h]);
  assert.ok(a[0]>=0&&a[1]>=hud[3]-1&&a[2]<=w&&a[3]<=upper[3]+1&&a[2]>a[0]&&a[3]>a[1]);
  assert.deepEqual(seats.map(s=>s.id),[0,1,2,3]);
  const inside=([x,y,r,b],[l,u,v,d])=>x>=l-1&&y>=u-1&&r<=v+1&&b<=d+1&&r>x&&b>y;
  const separate=(rects,outer)=>{
    for(const [i,rect] of rects.entries()){
      assert.ok(inside(rect,outer),'geometry exceeds parent');
      const [x,y,r,b]=rect;
      for(const [l,u,v,d] of rects.slice(0,i))
        assert.ok(Math.min(r,v)-Math.max(x,l)<=1||Math.min(b,d)-Math.max(y,u)<=1,'overlap');
    }
  };
  separate(seats.map(s=>s.zone),lower);
  for(const seat of seats){
    assert.equal(seat.buttons.length,3);
    separate([seat.question,...seat.buttons.map(b=>b.rect)],seat.zone);
  }
}
function checkBattle(raw,edge){
  const {game:g,rows}=raw;
  const pairs=[...g.rows,g.landscape,g.portrait,g.small,g.returned];
  const frames=[...rows.flatMap(r=>r.snapshots.map(s=>s.layout)),...pairs.flatMap(r=>[r.sync,r.settled])];
  for(const f of frames)checkBoard(f);
  for(const p of pairs){
    assert.deepEqual(p.sync.size,p.size.slice(0,2));
    assert.deepEqual(p.settled.size,p.sync.size);
    assert.deepEqual(p.sync.prompts,p.settled.prompts);
    assert.deepEqual(p.sync.locked,p.settled.locked);
    assert.deepEqual(p.sync.swaps,p.settled.swaps);
  }
  assert.equal(g.down.boss,g.charge.boss);
  assert.equal(g.fresh.boss,g.hit.boss);
  assert.equal(g.charge.boss-g.hit.boss,4*92);
  assert.equal(g.fresh.boss-g.final.boss,4*104);
  for(const f of [g.down,g.landscape.sync,g.landscape.settled,g.portrait.sync,g.portrait.settled,g.hit,g.fresh])
    assert.deepEqual(f.locked,[0,0,0,1,1,1,2,2,2,3,3,3]);
  assert.deepEqual(g.hit.swaps,repeated(0));
  assert.deepEqual(g.impact.swaps,repeated(1));
  assert.deepEqual(g.impact.locked,[]);
  assert.deepEqual(g.final.locked,[]);
  assert.deepEqual(g.impact.streaks,repeated(1));
  assert.deepEqual(g.final.streaks,repeated(2));
  assert.equal(g.landscape.settled.eventCount,edge?4:8);
  assert.equal(g.portrait.sync.eventCount,8);
  assert.equal(g.final.eventCount,16);
  for(const i of [0,8]){
    const block=g.events.slice(i,i+8);
    const pointers=type=>block.filter(e=>e[0]===type).map(e=>[e[1],e[4],e[5]]);
    assert.deepEqual(pointers('pointerdown'),pointers('pointerup'));
    assert.ok(block.every(e=>e[5]===1));
  }
  return frames.length;
}
function checkLog(log,edge){
  const lines=log.trim().split(/\r?\n/);
  assert.equal(lines.at(-1),'errors []');
  const passed=lines.filter(s=>s.startsWith('PASS '));
  assert.equal(passed.length,33);
  const has=label=>assert.ok(passed.some(s=>s.includes(label)),label);
  for(const count of [2,4]){
    has('original entry, '+count+(edge?' simultaneous touches':' independent taps'));
    has(count+'p five team volleys through rotation, nova, thunder and final damage');
    has(count+'p area damage follows battle time through late frames, rotation and pause');
    has(count+'p moving crystal, charge and impact timing');
  }
  for(const dir of ['incoming','outgoing']){
    has('4p '+dir+' bolts keep seat order');
    has('4p lower row '+dir+' bolts follow the outside edges');
  }
  has('fullscreen denial fallback');
  has('short custom question retained, oversized text skipped, original bank preserved');
  const sizes=[2,4].map(n=>{
    const records=lines.filter(line=>line.startsWith(n+'p-'));
    assert.equal(records.length,41);
    const values=records.map(line=>{
      const match=line.match(/^\dp-\d+x\d+(?:-inset)? min font ([.\d]+) max-length bank [.\d]+ \[\] \[\]$/);
      assert.ok(match,line);
      return +match[1];
    });
    const min=Math.min(...values);
    assert.ok(lines.includes(n+'p built-in stress minimum px '+min));
    return {count:n,sizes:records.length,min};
  });
  return {passed:passed.length,sizes};
}
function audit(file,arena,ui){
  const pageHash=hash(file),testFile=path.join(root,'tests/people-ui.cjs'),test=text(testFile);
  execFileSync(process.execPath,[path.join(__dirname,'rc-arena.cjs'),file,arena,'--verify'],{cwd:root,stdio:'inherit'});
  const instrument=test.slice(test.indexOf('const injected=html'),test.indexOf('assert.ok(injected.includes'));
  assert.ok(instrument.startsWith('const injected=html'));
  const derivative=vm.runInNewContext(instrument+'\ninjected',{html:text(file)},{timeout:1000});
  assert.notEqual(digest(derivative),pageHash);
  const engines=[];
  const files=[__filename,file,path.join(arena,'summary.json')];
  for(const e of ['chromium','webkit']){
    const edge=e==='chromium',rawFile=path.join(arena,e+'.json'),uiFile=path.join(ui,e+'.json');
    const raw=json(rawFile),meta=json(uiFile);
    assert.equal(meta.engine,e);
    assert.equal(meta.pageHash,pageHash);
    assert.equal(meta.script,hash(path.join(__dirname,'rc-arena-ui.cjs')));
    assert.equal(meta.testHash,hash(testFile));
    assert.equal(meta.status,0);
    const sub='screens/'+e+'/',png=fs.readdirSync(path.join(ui,sub)).map(f=>sub+f);
    assert.equal(png.length,81);
    assert.ok(png.every(f=>f.endsWith('.png')));
    assert.deepEqual(Object.keys(meta.files).sort(),[...png,e+'.log',e+'-play.html'].sort());
    for(const [f,h] of Object.entries(meta.files))assert.equal(hash(path.join(ui,f)),h,f);
    assert.equal(meta.files[e+'-play.html'],digest(derivative));
    const log=checkLog(text(path.join(ui,e+'.log')),edge);
    const frames=checkBattle(raw,edge);
    files.push(rawFile,uiFile);
    engines.push({...raw.summary,log,frames,shots:png.length});
  }
  const inputs=Object.fromEntries(files.map(f=>[links(arena,f),hash(f)]));
  return {pageHash,engines,inputs};
}
function describe(report,arena,ui){
  const {pageHash,engines}=report,dir=links(arena,ui);
  const lines=['# 萌芽保卫战 3.2.0 四席战场验收','',
    '正式网页 SHA-256 为 `'+pageHash+'`。本表取自本页的新采集。[原始摘要](summary.json) · [复算及文件摘要](review.json)','',
    '## 正式页实战与排版','',
    '在离线移动视口中控制引擎帧时间，保留原网页、引擎回调、布局、事件和实际触摸命中路径。Edge 用全屏四指，首轮按住转到横屏再松开。WebKit 逐席触摸，未在该轮启用全屏。','',
    '| 浏览器 | 首领横向跨度 px | 旋转和安全区调整 | 同步画布滞后次数 | 头像顶部最大变化 px | 旧坐标仍命中 | 布局快照 |',
    '|---|---:|---:|---:|---:|---:|---:|'];
  for(const x of engines){
    const b=x.battle;
    lines.push('| ['+x.engine+' '+x.version+']('+x.engine+'.json) | '+b.travel.toFixed(3)+' | '+b.turns+' | '+b.syncCanvasLag+' | '+b.shift.toFixed(3)+' | '+x.replay+' | '+x.frames+' |');
  }
  const value=(fn)=>engines.map(fn).join(' / ');
  lines.push('','两轮各四次答对，按下时首领不掉血，命中后生命从 3600 降至 3232，再降至 2816。冰晶风暴标记四席并各扣 24 点。每席每轮换题一次，旋转时不提前解锁。','',
    '在 320×601、顶边 59、底边 52 下，用游戏的排字函数将内置 696 题逐席排版，每端 '+value(x=>x.bank.seats)+' 次。检查每行字框与题目、三个选项的边界和相互重叠，使用 1 CSS 像素几何容差。最低题干字号 '+value(x=>x.bank.title)+' px，最低选项字号 '+value(x=>x.bank.answer)+' px。','',
    '另外在 320×601 变更底边 17 次，跨 610 和 611 高度等 4 次。每次检查切换前、同步、观察器、三个帧回调。长题压力样本的最矮按钮 '+value(x=>x.minButton)+' px，题框距屏幕中线最小余量 '+value(x=>x.minGap)+' px。','',
    '## 两人和四人玩法','',
    '每端在正式页测试原始入口、全屏退出和触摸。飞弹与技能的精确时间使用由该页派生的可步进副本，复算会从正式页重建副本并比对摘要。四人单排飞弹保持席位顺序，双排时下方两席的飞弹沿上排外侧飞行。五轮齐射逐次检查伤害与命中时间，第三轮星爆连击，第五轮雷光裁决。','',
    '| 浏览器 | 通过日志条数 | 两人 / 四人尺寸数 | 压力样本最小字号 px | 截图 |',
    '|---|---:|---:|---:|---:|');
  for(const x of engines){
    const p=dir+'/screens/'+x.engine+'/';
    lines.push('| ['+x.engine+']('+dir+'/'+x.engine+'.log) | '+x.log.passed+' | '+x.log.sizes.map(s=>s.sizes).join(' / ')+' | '+x.log.sizes.map(s=>s.min).join(' / ')+' | ['+x.shots+' 张]('+p+') |');
  }
  lines.push('','四人 480×320 带侧边安全区的长题压力样本最低 10 px。超长自定义文本仅做排版压力测试，另测实际题池保留短题、跳过难以显示的长题且不修改用户题库。','',
    '## 截图复查','');
  for(const x of engines){
    const p=dir+'/screens/'+x.engine+'/';
    lines.push('- '+x.engine+'  [蓄力]('+x.engine+'-spell.png) · [四席题目]('+x.engine+'-answers.png) · [横屏]('+p+'live-4p-844x390.png) · [竖屏]('+p+'live-4p-390x844.png) · [出击]('+p+'fx-4p-outgoing.png) · [星爆]('+p+'fx-4p-nova.png) · [雷光]('+p+'fx-4p-thunder.png)');
  }
  lines.push('','测试环境为桌面浏览器。真机需确认系统栏和刘海区切换、持按旋转时的可见画面、四人触控和小按钮易用性。浏览器回调无法证明原生显示无闪帧。','');
  return lines.join('\n');
}
if(require.main===module){
  const [file,arena,ui]=process.argv.slice(2,5).map(f=>path.resolve(f));
  const report=audit(file,arena,ui);
  const output={'review.json':JSON.stringify(report,null,2)+'\n','review.md':describe(report,arena,ui)};
  for(const [name,content] of Object.entries(output)){
    const dest=path.join(arena,name);
    if(process.argv[5]==='--write')fs.writeFileSync(dest,content,{flag:'wx'});
    assert.equal(hash(dest),digest(content),name);
  }
  console.log('Verified arena and UI',report.pageHash);
}
module.exports={checkBoard,checkBattle,checkLog};
