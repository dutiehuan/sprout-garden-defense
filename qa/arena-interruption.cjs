// node qa/arena-interruption.cjs .build/sprout-1727 [chromium|webkit]
// Standalone offline test. Does not edit the entry, advance the clock, or write completion flags.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const {pathToFileURL} = require('node:url');
const engines = path.resolve('.build/webkit-check');
process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.join(engines, 'browsers');
const playwright = require(require.resolve('playwright', {paths: [engines]}));
const base = path.resolve(process.argv[2]);
const out = path.join(base, 'interruption');
const sha = JSON.parse(fs.readFileSync(path.join(base, 'pair.json'), 'utf8')).current;
const hash = file => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
assert.equal(hash('萌芽保卫战.html'), sha);
for (const group of ['mobile', 'arena', 'sound']) {
  assert.equal(fs.readFileSync(path.join(base, group + '.done'), 'utf8').trim().toLowerCase(), sha);
}
fs.mkdirSync(out, {recursive: true});

function observe() {
  const all = selector => Array.from(document.querySelectorAll(selector));
  const one = selector => document.querySelector(selector);
  const swaps = [0, 0, 0, 0], inputs = [];
  all('.people-choices').forEach((node, i) => {
    new MutationObserver(records => {
      swaps[i] += records.filter(record => record.addedNodes.length).length;
    }).observe(node, {childList: true});
  });
  for (const type of ['pointerdown', 'pointerup', 'pointercancel']) {
    document.addEventListener(type, e => {
      const button = e.target.closest('.people-choice');
      inputs.push({type, id: e.pointerId, seat: button?.dataset.player, trusted: e.isTrusted});
    }, true);
  }
  window.board = () => {
    const arena = one('.people-boss-zone').getBoundingClientRect();
    const boss = one('.pa-avatar').getBoundingClientRect();
    const warning = one('.pd-warning').getBoundingClientRect();
    const hud = one('.pd-hud').getBoundingClientRect();
    const paused = !!one('.pd-paused');
    const buttons = all('.people-choice');
    const points = all('.people-choices').map((node, i) => {
      const b = node.children[i % node.childElementCount], rect = b.getBoundingClientRect();
      const x = rect.x + rect.width / 2, y = rect.y + rect.height / 2;
      return {x, y, id: i + 1, hit: b.contains(document.elementFromPoint(x, y))};
    });
    return {
      viewport: [innerWidth, innerHeight], hidden: document.hidden,
      fullscreen: !!document.fullscreenElement, paused, points, inputs, swaps,
      contexts: window.observedAudio.map(c => ({state: c.state, time: c.currentTime})),
      visible: buttons.filter(b => getComputedStyle(b).visibility === 'visible').length,
      arenaHeight: arena.height, bossHeight: boss.height,
      bossInside: boss.top >= hud.bottom - 1 && boss.bottom <= arena.bottom + 1 &&
                  boss.left >= 0 && boss.right <= innerWidth && arena.top === 0,
      warningInside: warning.top >= hud.bottom - 1 && warning.bottom <= arena.bottom + 1 &&
                     one('.pd-warning').contains(document.elementFromPoint(
                       warning.x + warning.width / 2, warning.y + warning.height / 2)),
      status: {
        warning: one('.pd-warning').textContent, targeted: all('.pd-target').length,
        boss: parseInt(one('.pd-vitals b').textContent),
        hp: all('.pd-health b').map(n => parseInt(n.textContent)),
        score: all('.pd-score b').map(n => n.textContent),
        locked: all('.people-choice[aria-disabled=true]').length,
        feedback: all('.pd-right').length
      }
    };
  };
  // Only the page visibility notifications are simulated. In particular there is no
  // second audio device, mock clock, direct call into the battle, or synthetic answer.
  window.visibilityProbe = hidden => {
    if (hidden) Object.defineProperty(document, 'hidden', {value: true, configurable: true});
    else delete document.hidden;
    document.dispatchEvent(new Event('visibilitychange'));
  };
}

async function run(engine) {
  assert.ok(['chromium', 'webkit'].includes(engine));
  const name = engine === 'chromium' ? 'apk.html' : 'ipa.html';
  const file = path.join(base, name);
  assert.equal(hash(file), sha);
  const result = {sha, engine, name, observations: [], errors: [], complete: false};
  const browser = await playwright[engine].launch(engine === 'chromium' ? {channel: 'msedge'} : {});
  try {
    result.version = browser.version();
    const page = await browser.newPage({hasTouch: true, isMobile: true, deviceScaleFactor: 2,
                                        viewport: {width: 844, height: 390}});
    page.setDefaultTimeout(15000);
    page.on('pageerror', e => result.errors.push(e.message));
    await page.context().setOffline(true);
    await page.addInitScript(() => {
      window.observedAudio = [];
      const key = window.AudioContext ? 'AudioContext' : 'webkitAudioContext';
      if (window[key]) window[key] = new Proxy(window[key], {
        construct(target, args) {
          const device = Reflect.construct(target, args);
          window.observedAudio.push(device);
          return device;
        }
      });
    });
    await page.goto(pathToFileURL(file).href);
    const tap = selector => page.locator(selector).first().tap();
    await tap('.menu-item.people');
    await tap('[data-action=mode]');
    result.fullscreen = await page.evaluate(() => !!document.fullscreenEnabled);
    if (result.fullscreen) {
      await tap('[data-action=fullscreen]');
      await page.waitForFunction(() => !!document.fullscreenElement);
    }
    await tap('[data-action=switch]');
    await page.locator('[data-player-zone="3"]').waitFor();
    await page.evaluate(observe);
    const session = engine === 'chromium' ? await page.context().newCDPSession(page) : null;
    const touch = (type, touchPoints = []) => session.send('Input.dispatchTouchEvent', {type, touchPoints});
    async function sample(stage) {
      const row = await page.evaluate(() => window.board());
      result.observations.push({stage, ...row});
      assert.equal(row.fullscreen, result.fullscreen, stage);
      assert.equal(row.bossInside, true, stage + ' boss bounds');
      if (row.status.warning) assert.equal(row.warningInside, true, stage + ' warning');
      assert.equal(row.visible, row.paused ? 0 : 12, stage + ' buttons');
      assert.equal(row.points.length, 4);
      for (const point of row.points) {
        assert.equal(point.hit, !row.paused, stage + ' answer hit test');
        if (!row.paused) assert.ok(point.y > row.arenaHeight && point.y < row.viewport[1]);
      }
      return row;
    }
    async function press(row) {
      if (session) await touch('touchStart', row.points.map(({x, y, id}) => ({x, y, id})));
      else for (const {x, y} of row.points) await page.touchscreen.tap(x, y);
    }
    const audio = async state => {
      if (session) await page.waitForFunction(s => observedAudio.length === 1 &&
          observedAudio[0].state === s, state);
    };
    await audio('running');
    await page.waitForFunction(() => window.board().status.targeted === 4);
    const charged = await sample('charge');
    await press(charged);
    await page.evaluate(() => window.visibilityProbe(true));
    await audio('suspended');
    const held = await sample('hidden');
    assert.ok(held.hidden && held.paused && held.status.feedback === 4 && held.status.locked === 12);
    assert.equal(held.status.warning, charged.status.warning);
    if (session) await touch('touchCancel');
    await page.setViewportSize({width: 390, height: 844});
    await page.waitForFunction(() => innerWidth === 390 && innerHeight === 844);
    // Longer than windup + descent and both answer lock intervals.
    await page.waitForTimeout(1600);
    const rotated = await sample('rotated while hidden');
    assert.deepEqual(rotated.contexts, held.contexts, 'audio clock advanced while suspended');
    await page.evaluate(() => window.visibilityProbe(false));
    await audio('running');
    const returned = await sample('visible but paused');
    assert.ok(!returned.hidden && returned.paused);
    for (const row of [rotated, returned]) {
      assert.deepEqual(row.status, held.status, 'hidden or paused battle advanced');
      assert.deepEqual(row.swaps, [0, 0, 0, 0]);
    }
    await page.screenshot({path: path.join(out, engine + '-paused.png')});
    await tap('[data-action=resume]');
    const resumed = await sample('resume');
    assert.deepEqual(resumed.status, held.status);
    await page.waitForFunction(hp => window.board().status.hp.every((v, i) => v < hp[i]), held.status.hp);
    const hit = await sample('impact');
    const damage = {'冰晶风暴': 24, '陨星坠落': 30, '暗影冲击': 27}[held.status.warning];
    assert.ok(damage);
    assert.deepEqual(hit.status.hp.map((hp, i) => held.status.hp[i] - hp), Array(4).fill(damage));
    assert.deepEqual(hit.swaps, [1, 1, 1, 1]);
    assert.equal(hit.status.feedback, 0);
    await press(hit);
    if (session) await touch('touchEnd');
    assert.equal((await sample('first answers after impact')).status.feedback, 4);
    await page.waitForFunction(() => window.board().swaps.every(v => v >= 2));
    const settled = await sample('settled');
    assert.deepEqual(settled.swaps, [2, 2, 2, 2]);
    assert.equal(settled.status.locked, 0);
    const downs = settled.inputs.filter(e => e.type === 'pointerdown' && e.seat !== undefined);
    assert.deepEqual(downs.map(e => e.seat), [...'01230123']);
    assert.ok(downs.every(e => e.trusted));
    assert.equal(settled.inputs.filter(e => e.type === 'pointercancel').length, session ? 4 : 0);
    if (session) assert.ok(settled.contexts[0].time > held.contexts[0].time);
    assert.deepEqual(result.errors, []);
    result.complete = true;
    console.log(engine, held.status.warning, damage, '8 trusted answers, audio contexts', settled.contexts.length);
  } catch (error) {
    result.failure = error.message;
    throw error;
  } finally {
    fs.writeFileSync(path.join(out, engine + '.json'), JSON.stringify(result, null, 2) + '\n');
    await browser.close();
  }
}

(async () => {
  for (const engine of process.argv[3] ? [process.argv[3]] : ['chromium', 'webkit']) {
    try { await run(engine); } catch (error) { console.error(engine, error); process.exitCode = 1; }
  }
})();
