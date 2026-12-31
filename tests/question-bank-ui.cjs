'use strict';
// node tests/question-bank-ui.cjs [--integrated [page.html]]
// Both paths use an isolated browser origin. The integrated path instruments
// the built page without substituting any application source or artwork.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {read, files, studySource, schoolSource, quizSource, seeded} = require('./question-bank-fixture.cjs');
const {chromium, webkit} = require('playwright');
const {createHash} = require('node:crypto');
const integrated = process.argv[2] === '--integrated';
if (process.argv[2] && !integrated) throw Error('预期 --integrated [page.html]');

function observe(seeded) {
  const rows = Study.builtins(), byID = new Map(rows.map(q=>[q.id,q]));
  const draw = Study.drawFor, calls = [];
  Study.drawFor = (...args) => {
    const q = draw(...args);
    const options = args[4];
    calls.push([q.id, options?.source, options?.data === profile.data, options?.difficulty]);
    return q;
  };
  function card() {
    const q = byID.get(recent.at(-1));
    const options = [...sheet.querySelectorAll('.choice')].map(b=>b.childNodes[1].textContent);
    const correct = options.indexOf(q.choices[0]);
    if (correct<0 || options.length!==3 || sheet.querySelector('.prompt').textContent!==q.prompt ||
        !sheet.querySelector('.quiz-meta').textContent.includes(gradeName(q.grade))) throw Error(q.id);
    return {id:q.id,grade:q.grade,subject:q.subject,correct,explanation:q.explanation};
  }
  // In the integrated page, enter a live first-level battle and use its
  // normal ultimate gate. Keep the quiz, grading and checkpoint code intact.
  function battle() {
    inGarden = true;
    closePanel();
    GameSettingsCampaign.prepare(GameSettings.load().settings);
    start();
    if (!game.foes.some(e => e.hp > 0)) spawn(1, 0);
    askUltimate();
    return card();
  }
  window.bankProbe = {rows, calls, card, quiz, school, sheet, profile, Study, key:Profile.key,
    battle, save, recent, draw, seeded};
}

function schoolPage() {
  const styles = ['theme', 'adventure', 'world'].map(name =>
    fs.readFileSync(path.join(__dirname, '../src', name + '.css'), 'utf8')).join('\n');
  const scripts = [read('roster'), read('levels'), ...files.map(read),
    studySource(), read('questions'), read('profile'), read('panels'), schoolSource(), quizSource()];
  const shell = fs.readFileSync(path.join(__dirname, '../src/index.html'), 'utf8')
    .split('<script>')[0].replace('/*CSS*/', () => styles);
  // Keep the game's outer safe-area observer as well as the nested quiz
  // observer. WebKit delivers these by DOM depth as the feedback bar moves.
  return `${shell}<script>
    'use strict';
    let c, panel='', inGarden=false;
    const engine={enter(){}}, menuBackdropReady=true, gardenReady=true, max=Math.max;
    function sound(){} function drawPlant(){} function paintUnits(){}
    new ResizeObserver(([entry]) => {
      const {width, height} = entry.contentRect;
      window.safeSize = [width, height];
    }).observe(document.getElementById('garden-safe'));
    ${scripts.join('\n')}
    (${observe})(${seeded});
    school();
    </script></body></html>`;
}

function productPage() {
  const source = fs.readFileSync(process.argv[3] || path.join(__dirname,'../萌芽保卫战.html'),'utf8');
  const marker = 'reset(profile.last,profile.deck);';
  assert.equal(source.split(marker).length, 2);
  console.log('integrated=true sha256=' + createHash('sha256').update(source).digest('hex'));
  return source.replace(marker, () => marker + '(' + observe + ')(' + seeded + ');');
}

async function openSchool(page) {
  if (integrated) {
    await page.getByRole('button',{name:'设置',exact:true}).tap();
    await page.getByRole('button',{name:'学习园地',exact:true}).tap();
  }
  await page.locator('[data-panel=school]').waitFor();
  assert.equal(await page.evaluate(() => window.bankProbe.rows.length), 1812);
}

async function practice(page) {
  const tap = selector => page.locator(selector).tap();
  await openSchool(page);
  await tap('[data-setting=grade][data-value="6"]');
  assert.equal(await page.locator('[data-ages]').textContent(), '六年级');
  assert.deepEqual(await page.locator('[data-subject-count]').allTextContents(),
    ['内置 50 题', '内置 148 题', '内置 56 题']);
  await page.evaluate(() => { Math.random = window.bankProbe.seeded(1337); });
  await tap('.subjects button:has([data-subject-count=cn])');
  const seen = new Set();
  let missed;
  for (let round = 1; round <= 5; round++) {
    const q = await page.evaluate(() => window.bankProbe.card());
    assert.equal(q.grade, 6);
    const calls = await page.evaluate(() => window.bankProbe.calls);
    assert.equal(calls.length, round);
    assert.deepEqual(calls.at(-1), [q.id,'practice',true,'normal']);
    assert.equal(q.subject, 'cn');
    assert.ok(!seen.has(q.id));
    seen.add(q.id);
    if (round === 1) {
      missed = q.id;
      assert.match(missed, /^qb-cn-/);
    }
    const choice = (q.correct + Number(round === 1)) % 3;
    await tap('.choice[data-index="' + choice + '"]');
    if (round === 1) {
      await page.setViewportSize({width:568, height:320});
      await page.locator('.quiz-feedback [data-next]').waitFor();
      if (!integrated) assert.deepEqual(await page.evaluate(() => window.safeSize), [568,320]);
      assert.equal(await page.evaluate(() => window.bankProbe.card().id), missed);
    }
    assert.ok((await page.locator('.explain').textContent()).includes(q.explanation));
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem(window.bankProbe.key)).data.log.length), round);
    await tap('[data-next]');
  }
  assert.equal(await page.locator('#panel-title').textContent(), '练习完成');
  await page.reload();
  await openSchool(page);
  await page.getByRole('button', {name:'错题本 · 1'}).tap();
  await page.getByRole('button', {name:'重做', exact:true}).tap();
  const redo = await page.evaluate(() => window.bankProbe.card());
  assert.equal(redo.id, missed);
  await tap('.choice[data-index="' + redo.correct + '"]');
  await tap('[data-next]');
  await page.getByRole('button', {name:'返回错题本'}).tap();
  await page.getByRole('button', {name:'已掌握', exact:true}).tap();
  assert.equal(await page.locator('.entry').count(), 1);
  await page.reload();
  await openSchool(page);
  const result = await page.evaluate(id => {
    const {Study, profile} = window.bankProbe;
    const r = Study.report(profile.data), s = Study.stats(profile.data, id);
    return [profile.grade, r.total, r.correct, r.bySource.review.correct, s.wrong, s.correct,
      Study.mistakes(profile.data).length, Study.mistakes(profile.data, true)[0].mastered];
  }, missed);
  assert.deepEqual(result, [6, 6, 5, 1, 1, 1, 0, true]);
}

async function combat(page) {
  const q = await page.evaluate(() => {
    const random = Math.random;
    try {
      Math.random = () => .99;
      return window.bankProbe.battle();
    } finally {
      Math.random = random;
    }
  });
  assert.match(q.id, /^qb-cn-/);
  const calls = await page.evaluate(() => window.bankProbe.calls);
  assert.deepEqual(calls.at(-1), [q.id, 'ultimate', true, 'normal']);
  await page.locator('.choice').nth((q.correct + 1) % 3).tap();
  const saved = await page.evaluate(() => {
    const {slot, data} = JSON.parse(localStorage.getItem(window.bankProbe.key));
    const [, id, index, source] = data.log.at(-1);
    return [slot.phase, slot.answered, slot.right, data.log.length, id, index !== 0, source,
      slot.casts, slot.rules.retry, slot.rules.config.ultimateNeed];
  });
  assert.deepEqual(saved, ['play', 1, 0, 7, q.id, true, 'ultimate', 0, 5, 3]);
  await page.reload();
  assert.equal(await page.evaluate(id => {
    const {Study, profile} = window.bankProbe;
    return Study.stats(profile.data, id).wrong;
  }, q.id), 1);
  console.log('战斗必杀新题、错答即时存档和重载通过', q.id);
}

// Draw through the actual five-argument game API, without naming a target
// question or replacing the selector. Use separate history for each pool.
function coverage() {
  const {Study, rows, draw} = window.bankProbe;
  const reached = new Set();
  let draws = 0;
  for (const subject of Object.keys(Study.subjects)) {
    for (let grade = 1; grade <= 6; grade++) {
      const data = Study.empty(), recent = [], seen = new Set();
      const size = Study.sizeFor(subject, grade);
      const options = {data, source:'random', random:() => 0};
      while (seen.size < size && data.log.length < size * 4) {
        const q = draw(subject, grade, recent, false, options);
        if (q.subject !== subject || q.grade !== grade || recent.includes(q.id)) throw Error(q.id);
        seen.add(q.id);
        reached.add(q.id);
        recent.push(q.id);
        if (recent.length > 24) recent.shift();
        if (Study.record(data, q, (q.answer + 1) % 3, 'random', ++draws)) throw Error(q.id);
      }
      if (seen.size !== size) throw Error(subject + grade + ' 覆盖不足');
    }
  }
  if (!rows.every(q => reached.has(q.id))) throw Error('存在不可抽到的题');
  return [reached.size, [...reached].filter(id => id.startsWith('qb-')).length, draws];
}

async function distribution(page) {
  // Seed a fixed, same-difficulty history of expansion questions through
  // Study.record and the real save(), then reload the page before sampling.
  const ids = await page.evaluate(() => {
    const {rows, Study, profile, save} = window.bankProbe;
    const ids = rows.filter(q => !q.band && q.subject === 'cn' && q.grade === 1 && q.difficulty === 1)
      .slice(0,5).map(q => q.id);
    for (const [i, n] of [[2,1], [3,4], [4,9], [0,-1]]) {
      const q = Study.review(ids[i]);
      for (let j = 0; j < Math.abs(n); j++)
        Study.record(profile.data, q, n < 0 ? (q.answer + 1) % 3 : q.answer, 'practice');
    }
    if (!save()) throw Error('写入失败');
    return ids;
  });
  await page.reload();
  const result = await page.evaluate(ids => {
    const {Study, profile, draw, recent, seeded} = window.bankProbe;
    const history = recent.slice(), data = profile.data, count = data.log.length;
    const stats = ids.map(id => {
      const s = Study.stats(data, id);
      return [s.correct, s.wrong];
    });
    const hits = ids.map(() => 0);
    const opts = {data, source:'practice', difficulty:'normal', random:seeded(99173)};
    for (let i = 0; i < 36000; i++) {
      const q = draw('cn', 1, history, false, opts);
      if (history.includes(q.id)) throw Error('窗口内重复 ' + q.id);
      const slot = ids.indexOf(q.id);
      if (slot >= 0) hits[slot]++;
      history.push(q.id);
      if (history.length > 24) history.shift();
    }
    return {stats, hits, added:data.log.length-count};
  }, ids);
  assert.deepEqual(result.stats, [[0,1],[0,0],[1,0],[4,0],[9,0]]);
  assert.equal(result.added, 0);
  assert.ok(result.hits.every((n,i,a) => n > 0 && (!i || a[i-1] > n)), result.hits.join('/'));
  console.log('新题重启后抽取 36000 次，错 / 新 / 对 1、4、9 次', result.hits.join(' / '));
}

// Exercise each built-in on the compact landscape dialog, including feedback.
function sweep() {
  const {rows, card, quiz, school, sheet} = window.bankProbe;
  let states = 0;
  for (const q of rows) {
    quiz({source:'practice', ids:[q.id], round:1, score:0, back:school});
    const {correct} = card();
    for (const done of [false, true]) {
      if (done) sheet.querySelectorAll('.choice')[(correct + 1) % 3].click();
      const body = sheet.querySelector('.content');
      if (body.scrollHeight > body.clientHeight + 1 || body.scrollWidth > body.clientWidth + 1)
        throw Error(q.id + ' dialog overflow');
      if (done && !sheet.querySelector('.explain').textContent.includes(q.explanation))
        throw Error(q.id + ' missing explanation');
      for (const el of sheet.querySelectorAll('.choice,.prompt,.explain,[data-next]')) {
        if (el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1)
          throw Error(q.id + ' clipped ' + el.className);
      }
      states++;
    }
  }
  return states;
}

async function run(engine) {
  const browser = await engine.launch(engine === chromium ? {channel:'msedge'} : {});
  try {
    const page = await browser.newPage({viewport:{width:390, height:844}, isMobile:true,
      hasTouch:true, reducedMotion:'reduce', serviceWorkers:'block'});
    page.setDefaultTimeout(6000);
    const html = integrated ? productPage() : schoolPage(), errors = [];
    let stage = '启动';
    page.on('pageerror', error => errors.push(stage + ' ' + error.message));
    await page.route('**/*', route => route.request().isNavigationRequest()
      ? route.fulfill({contentType:'text/html', body:html}) : route.abort());
    await page.goto('https://question-bank.test/');
    assert.deepEqual(errors, []);
    stage = '练习、旋屏与重做';
    await practice(page);
    stage = '战斗';
    if (integrated) await combat(page);
    stage = '重载与抽题分布';
    await distribution(page);
    stage = '全题池覆盖';
    const [total, added, draws] = await page.evaluate(coverage);
    assert.deepEqual([total, added], [1812, 1116]);
    console.log(engine.name(), '18 池正常抽题接口', draws, '次，覆盖', total, '题，其中扩充', added);
    stage = '逐题排版';
    const states = await page.evaluate(sweep);
    assert.equal(states, 3624);
    assert.deepEqual(errors, []);
    console.log(engine.name(), browser.version(), '练习、旋屏、刷新、错题复习通过，横屏状态', states);
  } finally {
    await browser.close();
  }
}

(async () => {
  for (const engine of [chromium, webkit]) await run(engine);
})().catch(error => { console.error(error); process.exitCode = 1; });
