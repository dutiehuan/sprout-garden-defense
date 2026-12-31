'use strict';

// Reconcile the roster, per-cast simulation and package-derived raster samples.
// Never emit a partial inventory if either engine is still running.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { seeds } = require('../src/roster.js');
const root = path.resolve(__dirname, '..');
const dir = path.join(root, '.build/integration390');
const read = file => JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
const sha = data => createHash('sha256').update(data).digest('hex');
const oldSha = '1ebe8e665041e8a32f5dc5cada743ae21897e77a20100249f5398496cff44f22';
const engines = ['chromium', 'webkit'];
const ids = Array.from({ length: 58 }, (_, i) => i);
const min = (samples, key) => Math.min(...samples.map(s => s[key]));
const status = { normal: '正常', repaired: '已修复', area: '设计无弹道，已补特效' };

function basic(s, b) {
  const { id, trait, power } = s;
  if (s.shot) {
    const flights = {
      straight: ({1:'豌豆直射', 2:'冰豆直射', 7:'火球直射', 11:'雷球直射'})[id] || '同排直射',
      scatter: id === 10 ? '三行风刃分射' : '三行叶片分射',
      arc: '抛射、预判落点圈', fuse: '抛射、落地亮星，延迟 0.24 秒爆破',
      seek: '星弹追踪，可转邻行', burst: '双发连射，间隔 0.1 秒',
      pierce: (id === 5 ? '星芒' : '尖镖') + '穿透，最多 ' + (power || 3) + ' 体'
    };
    const extra = ({2:'、减速', 7:'、火焰溅射', 11:'、有邻敌时跳电'})[id] ||
      ({slow:'、减速', burn:'、灼烧', push:'、击退', splash:'、同排溅射圈'})[trait] || '';
    assert.equal(b.kind, s.flight);
    assert.equal(b.hitKind, 'seedHit');
    assert.ok(flights[b.kind]);
    return [flights[b.kind], '星闪' + extra, status.repaired];
  }
  const support = {
    sun: ['产出 ' + b.release.count + ' 颗阳光', '拾取飞入计数区', status.normal],
    boom: ['原地引爆周围九格', '火团扩散、中心星爆', status.normal],
    moonRing: ['三行四格霜环、冰晶推进', '逐敌冰花、减速', status.area],
    guard: ['同排挡敌' + (power ? '，每口减伤 ' + power : ''), '受咬亮盾', status.area],
    counter: ['受咬反击 ' + (power || 28), '近身刺尖、敌侧星闪', status.area],
    remedy: ['九格治疗，施法十字和光圈', '伤员绿环、十字、回血', status.area]
  };
  assert.ok(Object.hasOwn(support, b.kind));
  assert.equal(b.hitKind, ({sun:'collect', moonRing:'iceBloom', remedy:'heal'})[b.kind] || b.kind);
  return support[b.kind];
}

function skill(s, report) {
  const { name, scope, flight, fx } = s.signature;
  const area = {self:'自身', near:'九格', row:'同排', band:'三行', garden:'全场植物',
    field:'全场敌格', strong:'全场最高血量敌人', first:'同排最靠近家园的敌人'};
  const shape = {bloom:'脚下光环和升星', pulse:'扩张范围圈', fuse:'范围圈和引爆弹',
    burst:'三连弹', pierce:'双向穿透', straight:'直射', scatter:'双向散射',
    rain:'落星和落点圈', seek:'追踪弹', arc:'抛射和落点圈'};
  const glyph = {sun:'金星', bloom:'十字', shield:'护盾', ice:'冰晶', arc:'闪电', force:'星芒', fire:'烈焰'};
  const effects = {hit:'伤害', burn:'灼烧', push:'击退', freeze:'冻结', slow:'减速',
    mark:'易伤', heal:'治疗', gold:'产光', shield:'免伤', refresh:'减冷却'};
  assert.ok(area[scope] && shape[flight] && Object.keys(fx).every(k => effects[k]));
  const marks = report.samples;
  const type = marks[0].impact;
  assert.ok(glyph[type] && marks.every(m => m.impact === type));
  const feedback = glyph[type] + '环' + (marks[0].hitRows.length ? '、命中星闪' : '');
  return [name + ' · ' + area[scope] + shape[flight], feedback + '，' +
    Object.keys(fx).map(k => effects[k]).join('、'), '已修复同屏漏绘 · ' + min(marks, 'visibleFrames') + ' 帧'];
}

function checkSignature(s, report) {
  const { name, flight, scope } = s.signature;
  assert.deepEqual([report.id, report.name, report.skill, report.flight, report.scope], [s.id, s.name, name, flight, scope]);
  const keys = new Set();
  assert.equal(report.samples.length, 8);
  for (const m of report.samples) {
    assert.ok(typeof m.manual === 'boolean' && typeof m.reduced === 'boolean' && [1,2].includes(m.rate));
    keys.add([m.manual, m.reduced, m.rate].join('/'));
    assert.ok(m.visibleFrames >= 10 && m.flightMarks >= 1 && m.life >= .42);
    const area = ['pulse','bloom'].includes(flight);
    assert.ok(m.flightAlpha >= (area ? .55 : .8) && m.flightSize >= (area ? 14 : 15));
    const lanes = flight === 'bloom' ? 0 : scope === 'field' ? 5 : ['near','band'].includes(scope) ? 3 : 1;
    assert.equal(m.hitRows.length, lanes);
    assert.ok(m.impactSize >= (lanes ? 30 : 50) && m.impactAlpha >= .55);
  }
  assert.equal(keys.size, 8);
}

function checkPlant(s, { baseline:b, close, signature }) {
  assert.deepEqual([b.id, b.name, signature.name, signature.flight],
    [s.id, s.name, s.signature.name, s.signature.flight]);
  assert.equal(!!close, !!s.shot);
  assert.equal(b.release.count, b.kind === 'scatter' ? 3 : b.kind === 'sun' ? (s.id === 9 ? 2 : (s.power || 25) / 25) : 1);
  assert.equal(b.release.count, b.sustain.count);
  assert.ok(b.sustain.frame - b.release.frame >= 10);
  const probes = [b.release, b.sustain, signature.cast, signature.impact];
  if (b.kind === 'scatter') {
    assert.ok(b.spread.count === 3 && b.spread.frame - b.release.frame === 20);
    assert.ok(b.spread.lanes.slice(1,4).every(n => n >= 80));
    probes.push(b.spread);
  }
  for (const r of close ? [b, close] : [b]) {
    assert.deepEqual([r.id, r.kind, r.hitKind], [s.id, b.kind, b.hitKind]);
    assert.ok(r.duration >= .4 && r.after.frame - r.impact.frame >= 9);
    assert.ok(r.impact.count >= (b.kind === 'moonRing' ? 3 : b.release.count));
    assert.equal(r.after.count, r.impact.count);
    if (['moonRing','scatter'].includes(b.kind)) {
      for (const mark of [r.impact, r.after]) assert.ok(mark.lanes.slice(1,4).every(n => n >= 80));
    }
    probes.push(r.impact, r.after);
  }
  for (const p of probes) {
    assert.ok(p.opaque >= 90 && p.width >= 12 && p.height >= 10 && p.alpha >= 200 && p.contrast >= 9, s.name);
  }
  return probes;
}

function collect(engine, digest) {
  const crowded = read('crowded-' + engine + '/crowded.json');
  assert.deepEqual([crowded.kind,crowded.sha256,crowded.errors], [engine,digest,[]]);
  assert.deepEqual(crowded.runs.map(r => r.reducedMotion), ['no-preference','reduce']);
  for (const run of crowded.runs) {
    assert.deepEqual(run.rows.map(r => r.id),ids);
    for (const row of run.rows) {
      const s=seeds[row.id], {flight,scope}=s.signature;
      const lanes = flight === 'bloom' ? 0 : scope === 'field' ? 5 : ['near','band'].includes(scope) ? 3 : 1;
      assert.ok(row.name===s.name && row.flight>=90);
      assert.deepEqual(row.marks.map(m=>m.step), [0,.2]);
      for (const m of row.marks) {
        assert.ok(m.caster>=90 && m.contacts.length===lanes && m.contacts.every(n=>n>=40));
      }
    }
  }
  const { kind, sha256, errors, remote, runs } = read('visibility-' + engine + '/measurements.json');
  assert.deepEqual([kind, sha256, errors, remote], [engine, digest, [], []]);
  assert.deepEqual(runs.map(r => [r.legacy, r.width, r.height, r.reducedMotion, r.renderer]), [
    [true, 390, 844, 'no-preference', '8.24.0'], [false, 390, 844, 'no-preference', '8.24.0'],
    [false, 844, 390, 'reduce', '8.24.0'], [false, 360, 800, 'reduce', 'native']
  ]);
  for (const run of runs) {
    assert.equal(run.sha256, run.legacy ? oldSha : digest);
    assert.deepEqual(run.plants.map(p => p.baseline.id), run.legacy ? [] : ids);
    assert.equal(run.moon.length, 4);
    for (const m of run.moon) {
      assert.equal(m.shots, 0);
      assert.ok(m.hits.length >= 2 && m.hits.every(([n,t]) => n === 28 && t === 2.6));
      if (!run.legacy) {
        assert.ok(m.zones.every(n => n >= 10) && m.contacts.every(n => n >= 25));
        assert.equal(m.frames.filter(([k,t]) => k === 'moonRing' && t === .86).length, 1);
        assert.equal(m.frames.filter(([k,t]) => k === 'iceBloom' && t === .72).length, m.hits.length);
      }
    }
  }
  assert.deepEqual(runs[0].moon[0].zones, [0,0,0]);
  for (const id of ids) assert.ok(fs.statSync(path.join(dir, 'visibility-' + engine, 'plant-' + id + '.png')).size > 0);
  return runs.slice(1);
}

function main() {
  const page = fs.readFileSync(path.join(root, '萌芽保卫战.html'));
  assert.ok(page.includes('<meta name="application-version" content="3.9.0">'));
  const digest = sha(page);
  assert.deepEqual(seeds.map(s => s.id), ids);
  const casts = read('signatures.json');
  assert.deepEqual(casts.map(s => s.id), ids);
  const runs = engines.flatMap(engine => collect(engine, digest));
  const rows = seeds.map(s => {
    const i = s.id, report = casts[i];
    checkSignature(s, report);
    const plants = runs.map(r => r.plants[i]);
    const probes = plants.flatMap(p => checkPlant(s, p));
    const b = plants[0].baseline;
    const [action, hit, result] = basic(s, b);
    const details = skill(s, report);
    const label = i + ' ' + s.name + ' [E](../.build/integration390/visibility-chromium/plant-' + i +
      '.png) [W](../.build/integration390/visibility-webkit/plant-' + i + '.png)';
    const cells = [label, action, hit + ' · ' + Math.round(b.duration * 1000) + ' ms', result, ...details];
    return {id:i, name:s.name, kind:b.kind, hitKind:b.hitKind, result, cells,
      samples:probes.length, minimum:Object.fromEntries(['opaque','alpha','width','height','contrast'].map(k => [k, min(probes,k)]))};
  });
  assert.deepEqual(Object.values(status).map(k => rows.filter(r => r.result === k).length), [8,36,14]);
  const total = rows.reduce((n, r) => n + r.samples, 0);
  const zones = [runs[0],runs[3]].map(r => r.moon[0].zones.join(' / '));
  const minima = rows.map(r => r.minimum);
  const body = [
    '# 萌芽保卫战 3.9.0（30900）逐株可见性排查',
    '',
    '冒险模式按永久 ID 核完 58 株。普攻有 36 株修复贴身命中反馈，14 株按设计无弹道并补了可见特效，另 8 株原有效果正常。58 个专属技能均通过 8 种组合，共 464 组。多人席位另测，不计入本表。',
    '',
    '## 月霜菇为什么看不到子弹',
    '',
    'ID 12 的普攻即时命中本行及相邻行、前方四格内的目标。3.5.5 只在敌人身上画 0.53 秒的浅色霜圈，植物到目标之间没有轨迹。3.9.0 在施放点画月牙，首帧显示三行范围，霜环持续 0.86 秒，冰晶沿霜环推进，每名被命中的敌人同时显示 0.72 秒冰花。边行只画有效行，减少动态时保留静态提示。无目标不触发。伤害仍即时结算，每 2 秒 28 点，减速至少 2.6 秒，飞行子弹数保持为零。专属「月蚀」另有三行散射弹道。',
    '',
    '同一竖屏第 1 关第 10 帧，施法者和敌人之间三行的显著变化面积（CSS 像素²），两端旧版均为 0 / 0 / 0，新版 Edge 为 ' + zones[0] + '，桌面 WebKit 为 ' + zones[1] + '。参看 [3.5.5](../.build/integration390/visibility-chromium/previous-390-1-2-2-10.png) 和 [3.9.0](../.build/integration390/visibility-chromium/current-390-1-2-2-10.png)。',
    '',
    '## 如何读表',
    '',
    '- [逐株看图](../.build/integration390/plants/index.html)可切换引擎和植物。E、W 分别打开 Edge 和桌面 WebKit 的四格图。依次是普攻动作、命中或生效、专属施放、专属生效。图像来自包内网页的测试副本，不能替代手机实机观感和人工签核。',
    '- 远程普攻原有弹道正常。贴身碰撞可能在首次绘制前就移除子弹，沿用 3.6.0 为所有远程命中增加的 420 ms 星闪。反馈时长按主标记的设定寿命统计。散射另验分行后的三枚弹体。产光按收集、治疗按伤员恢复、防御及反击按受咬核验。附加效果按战斗规则列出，表中像素门槛针对主动作与反馈，未为每种附加状态单独测色。',
    '- 专属技能原先在同屏已绘制三次施法后会跳过后续自动技能。现保留弹芯或范围提示，只省略额外拖尾、装饰星。未分配大光环的施法保留 420 ms 施法圈，攻击技能另在命中行留星标。常规命中按行合并。末列为 8 组中最少可见帧数。',
    '- 另将每株放在第四个自动施法位，前三株只对自身施法。分别对照弹芯或范围、结算当帧和 200 ms 后的施法圈及命中星标。两端各测常规与减少动态，共 232 组。另有五排同时自动施法的共用路径测试。可查 [Edge 同屏记录](../.build/integration390/crowded-chromium/crowded.json)和[桌面 WebKit 同屏记录](../.build/integration390/crowded-webkit/crowded.json)。',
    '',
    '| ID、植物、图 | 普攻弹道或作用范围 | 普攻命中或生效 | 普攻结论 | 专属技能及施放效果 | 专属命中或生效 | 专属结论、最少帧 |',
    '|---|---|---|---|---|---|---|',
    ...rows.map(r => '| ' + r.cells.join(' | ') + ' |'),
    '',
    '## 回归口径与原始数据',
    '',
    '- 两端各测 Pixi 竖屏常规、Pixi 横屏减少动态、原生 Canvas 竖屏减少动态。共 348 次逐株场景，另加 216 次贴身检查。普攻验证发出数量及 10 帧后存活，命中主标记寿命至少 400 ms，9 帧后仍在。贴身只要求命中反馈。专属技能按手动或自动、1× 或 2×、常规或减少动态交叉检查，每组至少 10 帧。',
    '- 共 ' + total + ' 个绘制样本。排除文字后，至少 90 个像素的 alpha 达 160/255，峰值至少 200/255，包围框至少 12 × 10。实测各项最小值为 ' + min(minima,'opaque') + ' 个像素、' + min(minima,'alpha') + '/255、宽 ' + min(minima,'width') + '、高 ' + min(minima,'height') + '。同一草坪开关动作后任一 RGB 通道差值至少 48 的面积须达 9 CSS 像素²，最小实测 ' + min(minima,'contrast') + '。各项最小值可能来自不同样本。',
    '- 网页 SHA-256 为 `' + digest + '`。保留 [Edge](../.build/integration390/visibility-chromium/measurements.json)、[桌面 WebKit](../.build/integration390/visibility-webkit/measurements.json)、[专属组合](../.build/integration390/signatures.json)、[逐株最小值](../.build/integration390/plants/summary.json)。复核现有证据并生成本表可运行 `node qa/rc390_plants.cjs`。',
    ''
  ].join('\n');
  const summary = JSON.stringify({version:'3.9.0', sha256:digest, total, rows}, null, 2) + '\n';
  const template = fs.readFileSync(path.join(__dirname, 'rc390_plants.template.html'), 'utf8');
  const gallery = template.replace('/*PLANT_ROWS*/', () => JSON.stringify(rows).replace(/</g, '\\u003c'));
  const files = [[path.join(dir, 'plants/summary.json'), summary], [path.join(__dirname, 'rc390_plants.md'), body],
    [path.join(dir, 'plants/index.html'), gallery]];
  if (process.argv.includes('--check')) {
    for (const [file, expected] of files) {
      assert.equal(sha(fs.readFileSync(file)), sha(expected), 'Stale inventory: ' + path.basename(file));
    }
  } else {
    fs.mkdirSync(path.join(dir, 'plants'), {recursive:true});
    for (const [file, contents] of files) fs.writeFileSync(file, contents);
  }
  console.log('PASS 58 plants, 464 signature combinations, ' + total + ' raster samples, ' + digest);
}

if (require.main === module) main();
