// node qa/arena-stagger.cjs .build/sprout-1727
// One old contact stays down across a new question. The others arrive and
// leave individually, including a second finger on that seat after rotation.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const {pathToFileURL} = require('node:url');
const root = path.resolve(__dirname, '..');
const base = path.resolve(process.argv[2]);
assert.ok(base.startsWith(path.join(root, '.build') + path.sep));
const local = path.join(root, '.build/webkit-check');
const {chromium} = require(require.resolve('playwright', {paths: [local]}));
const out = path.join(base, 'arena-stagger');
const file = path.join(base, 'apk.html');
const hash = p => createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const read = name => fs.readFileSync(path.join(base, name), 'utf8').replace(/^\ufeff/, '');
const {current: sha} = JSON.parse(read('pair.json'));
function verify() {
  for (const f of [path.join(root, '萌芽保卫战.html'), file]) assert.equal(hash(f), sha, f);
  const jobs = read('tasks.log').split(/\r?\n/);
  for (const group of ['arena', 'input', 'mobile']) {
    assert.equal(read(group + '.done').trim().toLowerCase(), sha, group);
    assert.equal(jobs.filter(job => job === group + ' 0').length, 1, group);
  }
}

// Use exactly the same clock and question seed as arena-drag. Only inject
// its browser setup helpers, never its Node entry point or scenario.
const helpers = fs.readFileSync(path.join(__dirname, 'arena-drag.cjs'), 'utf8');
function helper(name, next) {
  const from = helpers.indexOf('function ' + name + '() {');
  const end = helpers.indexOf(next, from);
  assert.ok(from > 0 && end > from);
  return '(' + helpers.slice(from, end).trim() + ')()';
}
const install = helper('install', 'function observe()');
const observe = helper('observe', 'async function run(');

function watch() {
  const rect = s => document.querySelector(s).getBoundingClientRect().toJSON();
  window.fingers = [];
  function record(e) {
    const ids = list => [...list].map(t => t.identifier).sort((a,b) => a-b);
    fingers.push({type:e.type, connected:e.target.isConnected, trusted:e.isTrusted,
      changed:ids(e.changedTouches), live:ids(e.touches)});
  }
  // Touch events keep their start target even after a new question detaches
  // that button. A document listener alone misses those individual endings.
  document.addEventListener('touchstart', e => {
    record(e);
    for (const type of ['touchend','touchcancel'])
      e.target.addEventListener(type, record, {capture:true, passive:true});
  }, {capture:true, passive:true});
  window.sample = () => ({
    ...readBoard(), upper: rect('.people-boss-zone'), lower: rect('.people-answer-zones'),
    avatar: rect('.pa-avatar'), warningBox: rect('.pd-warning'),
    questions: [...document.querySelectorAll('.people-player-zone h2')].map(h => h.textContent),
    pointers: trace.splice(0), contacts: fingers.splice(0)
  });
}

const state = f => [f.boss, f.warning, f.targets, f.questions, f.seats.map(({points, ...s}) => s)];
const list = (f, key) => f.seats.map(s => s[key]);
const overlap = (a,b) => Math.max(0, Math.min(a.right,b.right) - Math.max(a.left,b.left))
  * Math.max(0, Math.min(a.bottom,b.bottom) - Math.max(a.top,b.top));
async function run() {
  verify();
  fs.mkdirSync(out, {recursive:true});
  const dest = path.join(out, 'chromium.json');
  if (fs.existsSync(dest)) throw Error('Refusing to replace existing evidence');
  const result = {sha, script: hash(__filename), helpers: hash(path.join(__dirname, 'arena-drag.cjs')),
    engine:'chromium', frames:[], errors:[], complete:false};
  const browser = await chromium.launch({channel:'msedge'});
  try {
    result.version = browser.version();
    const page = await browser.newPage({viewport:{width:844,height:390}, deviceScaleFactor:2,
      hasTouch:true, isMobile:true, offline:true});
    page.setDefaultTimeout(6000);
    page.on('pageerror', e => result.errors.push(e.message));
    const client = await page.context().newCDPSession(page);
    await page.addInitScript(install);
    await page.goto(pathToFileURL(file).href);
    for (const s of ['.menu-item.people','[data-action=mode]','[data-action=fullscreen]'])
      await page.locator(s).tap();
    await page.waitForFunction(() => document.fullscreenElement === document.documentElement);
    await page.locator('[data-action=switch]').tap();
    await page.evaluate(observe);
    await page.evaluate(watch);

    let now = 0, current, portrait = false;
    const live = new Map();
    async function frame(label, contact = false) {
      const f = current = {label, now, ...await page.evaluate(() => sample())};
      result.frames.push(f);
      assert.deepEqual(f.size, portrait ? [390,844] : [844,390], label);
      assert.equal(f.rows, portrait ? 2 : 1);
      assert.ok(f.fullscreen && f.covered && f.bossInside, label);
      assert.ok(f.avatar.bottom < f.size[1]/2 && f.avatar.height > 40, label);
      if (f.warning) {
        assert.ok(f.warningBox.bottom <= f.upper.bottom, label);
        assert.ok(overlap(f.avatar, f.warningBox) < 1, label);
      }
      assert.deepEqual(f.seats.map(s => s.points.length), [3,3,3,3]);
      assert.equal(f.questions.length, 4);
      assert.equal(f.pointers.length, Number(contact), label);
      assert.equal(f.contacts.length, Number(contact), label);
      return f;
    }
    async function tick(ms, label) {
      now += ms;
      await page.evaluate(ms => stepBattle(ms), ms);
      return frame(label);
    }
    async function touch(id, seat, choice) {
      const start = seat !== undefined, old = current;
      const point = start ? {id, ...old.seats[seat].points[choice]} : live.get(id).point;
      if (start) assert.ok(!live.has(id));
      await client.send('Input.dispatchTouchEvent', {
        type:start ? 'touchStart' : 'touchEnd', touchPoints:[point]
      });
      const label = start ? 'down ' + id + ' P' + (seat+1) + ' option ' + (choice+1) : 'up ' + id;
      const f = await frame(label, true), [e] = f.pointers, [t] = f.contacts;
      assert.ok(e.trusted && t.trusted && e.kind === 'touch', label);
      assert.equal(e.type, start ? 'pointerdown' : 'pointerup');
      assert.equal(t.type, start ? 'touchstart' : 'touchend');
      assert.deepEqual(t.changed, [id]);
      if (start) {
        assert.ok([...live.values()].every(p => p.pointer !== e.id));
        live.set(id, {point, pointer:e.id});
        assert.deepEqual(e.target, [seat, choice]);
        assert.deepEqual(e.under, [seat, choice]);
        assert.ok(Math.abs(e.x-point.x)<1 && Math.abs(e.y-point.y)<1);
        if (old.seats[seat].locked) assert.deepEqual(state(f), state(old), 'locked seat answered again');
        else {
          for (let i = 0; i < 4; i++) if (i !== seat) assert.deepEqual(f.seats[i], old.seats[i]);
          assert.deepEqual([f.seats[seat].locked, f.seats[seat].right, f.seats[seat].wrong],
            [3, 1, choice === 1 ? -1 : choice]);
        }
      } else {
        assert.equal(e.id, live.get(id).pointer);
        live.delete(id);
        assert.deepEqual(state(f), state(old), 'release changed game');
      }
      assert.deepEqual(t.live, [...live.keys()].sort((a,b) => a-b));
      return f;
    }
    const first = await tick(0, 'first');
    const moving = await tick(1500, 'patrol');
    const dx = Math.abs(first.avatar.x-moving.avatar.x);
    assert.ok(dx > 50);
    const cast = await tick(7200, 'windup');
    assert.deepEqual([cast.warning,cast.targets,cast.boss], ['冰晶风暴',4,3600]);
    await touch(1,0,1);
    await tick(100,'P1 held');
    await touch(2,1,0);
    await tick(100,'P2 wrong');
    await touch(3,2,1);
    await tick(30,'P3 held');
    await touch(4,3,1);
    await page.screenshot({path:path.join(out,'four.png')});
    await tick(20,'all held');
    await touch(3);
    await touch(3,1,1); // Retry on P2 while a different finger holds its wrong answer.
    await touch(3);
    const before = await tick(200,'P1 unlocked');
    assert.deepEqual(list(before,'swaps'), [1,0,0,0]);
    assert.deepEqual(list(before,'locked'), [0,3,3,3]);
    assert.equal(before.boss, 3508);
    portrait = true;
    await page.setViewportSize({width:390,height:844});
    const rotated = await frame('portrait');
    assert.deepEqual(state(rotated), state(before));
    await touch(3,0,1); // Fresh answer in portrait, original P1 finger still down.
    await page.screenshot({path:path.join(out,'portrait.png')});
    await tick(50,'second P1');
    await touch(2);
    const early = await tick(220,'before launch');
    assert.deepEqual(list(early,'swaps'), [1,0,1,1]);
    assert.equal(early.warning,'冰晶风暴');
    const launched = await tick(150,'launch');
    assert.deepEqual([launched.warning, launched.targets, launched.boss], ['',0,3220]);
    assert.deepEqual(list(launched,'swaps'), [2,1,1,1]);
    const oldUp = await touch(1); // Original P1 finger goes up after *two* question replacements.
    assert.equal(oldUp.contacts[0].connected, false);
    await tick(60,'P2 ready');
    const prior = await touch(2,1,1);
    assert.deepEqual(list(prior,'hp'), [225,180,201,201]);
    const hit = await tick(400,'impact');
    assert.deepEqual(list(hit,'hp'), list(prior,'hp').map(h => h-24));
    assert.equal(hit.boss,3128);
    await tick(50,'unlock P2');
    await touch(4);
    await touch(3);
    const final = await touch(2);
    assert.deepEqual(list(final,'swaps'), [2,2,1,1]);
    assert.deepEqual(list(final,'score'), [726,352,602,602]);
    assert.deepEqual(list(final,'streak'), [2,1,1,1]);
    assert.deepEqual(list(final,'locked'), [0,0,0,0]);
    assert.equal(live.size,0);
    await page.screenshot({path:path.join(out,'impact.png')});
    await page.locator('[data-action=home]').tap();
    await page.waitForFunction(() => !document.fullscreenElement);
    await page.locator('.menu-item.people').waitFor();
    assert.deepEqual(result.errors, []);
    verify();
    result.complete = true;
    const report = [
      '# 四人错峰触摸与单指抬起', '',
      'Edge ' + result.version + ' 离线加载 APK 提取页，网页及 arena、input、mobile 三组标志均匹配 `' + sha + '`。',
      '使用全屏 API、桌面触摸模拟和固定战斗时钟。没有真机或 WebKit 同时多指结论。', '',
      '[原始数据](chromium.json) · [横屏四指](four.png) · [转竖后再答](portrait.png) · [群攻命中](impact.png)', '',
      '首领巡逻左缘移动 ' + dx.toFixed(2) + ' CSS 像素。冰晶风暴蓄力期间，四席相隔 100、100、30 毫秒依次按下。'
      + 'P3 先抬起再按 P2 已锁定选项，未重复作答。原 P1、P2、P4 仍按住时从 844×390 切至 390×844，'
      + '新触点在 P1 第二题作答。原 P1 指跨过两次换题才松开，随后 P2 完成第二题。', '',
      '7 次受信按下与逐指抬起按编号配对。各步核对活动触点、题目替换及每次抬起前后状态。'
      + '共 ' + result.frames.length + ' 个快照，逐帧核对上下区相接、首领位于上半屏、每席三个选项中心可命中。'
      + '回答区高度随布局变化。群攻击中各席扣 24，首领余 3128。', '',
      '| 席位 | 换题 | 得分 | 连对 | 生命 |', '|---|---:|---:|---:|---:|',
      ...final.seats.map((s,i) => '| P' + (i+1) + ' | ' + [s.swaps,s.score,s.streak,s.hp].join(' | ') + ' |'), ''
    ].join('\n');
    fs.writeFileSync(path.join(out, 'summary.md'), report);
    console.log(report);
  } catch (error) {
    result.failure = error.message;
    throw error;
  } finally {
    const report = result.complete ? dest : path.join(out,'incomplete-' + Date.now() + '.json');
    fs.writeFileSync(report, JSON.stringify(result, null, 2) + '\n');
    await browser.close();
  }
}
run().catch(error => {console.error(error); process.exitCode = 1});
