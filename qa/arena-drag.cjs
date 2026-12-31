// node qa/arena-drag.cjs .build/sprout-1727 [chromium|webkit]
// Hold an answer, cross another seat, reflow and replace the old button, then
// release over a third seat. Only a fresh down may answer the new question.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const {pathToFileURL} = require('node:url');
const base = path.resolve(process.argv[2]);
const out = path.join(base, 'arena-next');
const local = path.resolve('.build/webkit-check');
process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.join(local, 'browsers');
const playwright = require(require.resolve('playwright', {paths: [local]}));
const hash = file => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const sha = JSON.parse(fs.readFileSync(path.join(base, 'pair.json'), 'utf8')).current;
function verify(file) {
  for (const f of ['萌芽保卫战.html', file]) assert.equal(hash(f), sha, f);
  for (const group of ['mobile', 'arena', 'input']) {
    assert.equal(fs.readFileSync(path.join(base, group + '.done'), 'utf8').trim().toLowerCase(), sha, group);
  }
}

function install() {
  // Freeze only the battle clock. Browser input, layout and rendering stay live.
  Math.random = () => .41;
  const raf = requestAnimationFrame.bind(window), cancel = cancelAnimationFrame.bind(window);
  let stamp = 1000, key = 0, pending;
  window.requestAnimationFrame = fn => {
    if (fn.name !== 'animate') return raf(fn);
    if (pending) throw Error('duplicate arena loop');
    pending = fn;
    return --key;
  };
  window.cancelAnimationFrame = id => {
    if (id >= 0) cancel(id);
    else if (id === key) pending = undefined;
  };
  window.stepBattle = ms => {
    do {
      const step = Math.min(ms, 100), callback = pending;
      pending = undefined;
      callback(stamp += step);
      ms -= step;
    } while (ms > 0);
  };
}

function observe() {
  const one = s => document.querySelector(s);
  const zones = [...document.querySelectorAll('.people-player-zone')];
  const swaps = zones.map(() => 0);
  zones.forEach((z, seat) => {
    new MutationObserver(records => {
      swaps[seat] += records.filter(r => r.addedNodes.length).length;
    }).observe(z.querySelector('.people-choices'), {childList: true});
  });
  const hit = el => {
    const button = el?.closest('.people-choice');
    return button ? [+button.dataset.player, +button.dataset.choice] : null;
  };
  window.trace = [];
  for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'click']) {
    document.addEventListener(type, e => {
      if (type === 'pointermove' && !e.buttons) return;
      trace.push({type, id: e.pointerId, kind: e.pointerType, trusted: e.isTrusted,
        x: e.clientX, y: e.clientY, target: hit(e.target),
        under: hit(document.elementFromPoint(e.clientX, e.clientY))});
    }, true);
  }
  window.readBoard = () => {
    const rect = s => one(s).getBoundingClientRect();
    const upper = rect('.people-boss-zone'), lower = rect('.people-answer-zones');
    const boss = rect('.pa-avatar'), hud = rect('.pd-hud');
    const seats = zones.map((z, i) => {
      const text = s => z.querySelector(s).textContent;
      const buttons = [...z.querySelectorAll('.people-choice')];
      const points = buttons.map(b => {
        const r = b.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2;
        if (r.top < lower.top || r.bottom > innerHeight || !b.contains(document.elementFromPoint(x, y)))
          throw Error('covered answer ' + i);
        return {x, y};
      });
      return {points, swaps: swaps[i], hp: parseInt(text('.pd-health b')), score: +text('.pd-score b'),
        streak: +text('.pd-streak b'), locked: buttons.filter(b => b.ariaDisabled === 'true').length,
        right: buttons.findIndex(b => b.classList.contains('pd-right')),
        wrong: buttons.findIndex(b => b.classList.contains('pd-wrong'))};
    });
    return {size: [innerWidth, innerHeight], fullscreen: !!document.fullscreenElement,
      rows: new Set(zones.map(z => z.getBoundingClientRect().top)).size, seats,
      covered: upper.top === 0 && Math.abs(upper.bottom - lower.top) < 1 && lower.bottom === innerHeight &&
               upper.width === innerWidth && lower.width === innerWidth,
      bossInside: boss.top >= hud.bottom - 1 && boss.bottom <= upper.bottom + 1 &&
                  boss.left >= 0 && boss.right <= innerWidth && boss.height > 0,
      x: boss.x, warning: one('.pd-warning').textContent, targets: document.querySelectorAll('.pd-target').length,
      boss: parseInt(one('.pd-vitals b').textContent)};
  };
}

async function run(engine) {
  assert.ok(['chromium', 'webkit'].includes(engine));
  const edge = engine === 'chromium', name = edge ? 'apk.html' : 'ipa.html';
  const file = path.join(base, name);
  verify(file);
  fs.mkdirSync(out, {recursive: true});
  const result = {sha, engine, name, drag: edge ? 'two simultaneous touches' : 'one mouse',
    frames: [], errors: [], complete: false};
  const browser = await playwright[engine].launch(edge ? {channel: 'msedge'} : {});
  let page;
  try {
    result.version = browser.version();
    page = await browser.newPage({isMobile: true, hasTouch: true, deviceScaleFactor: 2,
      viewport: {width: 552, height: 460}, offline: true});
    page.setDefaultTimeout(6000);
    page.on('pageerror', e => result.errors.push(e.message));
    const session = edge && await page.context().newCDPSession(page);
    const touch = (type, touchPoints = []) => session.send('Input.dispatchTouchEvent', {type, touchPoints});
    const step = ms => page.evaluate(ms => stepBattle(ms), ms);
    const tap = s => page.locator(s).tap();
    await page.addInitScript(install);
    await page.goto(pathToFileURL(file).href);
    await tap('.menu-item.people');
    await tap('[data-action=mode]');
    result.fullscreen = await page.evaluate(() => !!document.fullscreenEnabled);
    if (edge) assert.equal(result.fullscreen, true);
    if (result.fullscreen) {
      await tap('[data-action=fullscreen]');
      await page.waitForFunction(() => !!document.fullscreenElement);
    }
    await tap('[data-action=switch]');
    await page.evaluate(observe);
    const frame = async (label, width, height, rows) => {
      const f = await page.evaluate(() => readBoard());
      result.frames.push({label, ...f});
      assert.deepEqual(f.size, [width, height], label);
      assert.equal(f.rows, rows, label);
      assert.equal(f.fullscreen, result.fullscreen);
      assert.ok(f.covered && f.bossInside, label);
      assert.deepEqual(f.seats.map(s => s.points.length), [3, 3, 3, 3]);
      return f;
    };
    const events = () => page.evaluate(() => trace);
    const state = f => f.seats.map(({points, ...s}) => s);
    const points = (f, targets) => targets.map(([i, j], k) => ({...f.seats[i].points[j], id: k + 1}));
    async function drag(start, from, via, to, size, label) {
      const before = (await events()).length;
      const down = points(start, from);
      if (edge) await touch('touchStart', down);
      else {
        await page.mouse.move(down[0].x, down[0].y);
        await page.mouse.down();
      }
      const held = await frame(label + '-down', ...start.size, start.rows);
      const downs = (await events()).slice(before).filter(e => e.type === 'pointerdown');
      assert.deepEqual(downs.map(e => e.target), from);
      assert.equal(new Set(downs.map(e => e.id)).size, from.length);
      assert.ok(downs.every(e => e.kind === (edge ? 'touch' : 'mouse')));
      for (const [i, s] of held.seats.entries()) {
        const target = from.find(([seat]) => seat === i);
        if (!target) assert.deepEqual(state(held)[i], state(start)[i]);
        else assert.deepEqual([s.locked, s.right, s.wrong], [3, 1, target[1] === 1 ? -1 : target[1]]);
      }
      async function move(f, targets, phase) {
        const p = points(f, targets), offset = (await events()).length;
        if (edge) await touch('touchMove', p);
        else await page.mouse.move(p[0].x, p[0].y);
        await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
        const moves = (await events()).slice(offset).filter(e => e.type === 'pointermove');
        // Pointer capture can preserve the original event target. Independently
        // prove each finger actually crossed the intended *other* live button.
        assert.deepEqual(downs.map(d => moves.findLast(e => e.id === d.id)?.under), targets, phase);
        const after = await frame(phase, ...f.size, f.rows);
        assert.deepEqual(state(after), state(f), phase);
      }
      await move(held, via, label + '-before-reflow');
      await page.setViewportSize({width: size[0], height: size[1]});
      const turned = await frame(label + '-reflow', ...size);
      assert.deepEqual(state(turned), state(held));
      await step(800);
      const replaced = await frame(label + '-replaced', ...size);
      for (const [i, s] of replaced.seats.entries()) {
        assert.equal(s.swaps, start.seats[i].swaps + Number(from.some(([seat]) => seat === i)));
        assert.deepEqual([s.locked, s.right, s.wrong], [0, -1, -1]);
      }
      await move(replaced, to, label + '-after-reflow');
      if (edge) await touch('touchEnd');
      else await page.mouse.up();
      const released = await frame(label + '-released', ...size);
      assert.deepEqual(state(released), state(replaced), 'ghost answer on release');
      const batch = (await events()).slice(before);
      assert.ok(batch.every(e => e.trusted && e.type !== 'pointercancel'));
      const ups = batch.filter(e => e.type === 'pointerup');
      assert.equal(ups.length, from.length);
      assert.deepEqual(downs.map(d => ups.find(e => e.id === d.id)?.under), to);
      return released;
    }
    await step(0);
    const initial = await frame('start', 552, 460, 2);
    await step(1500);
    const patrol = await frame('patrol', 552, 460, 2);
    assert.ok(Math.abs(initial.x - patrol.x) > 40);
    await step(7200);
    const windup = await frame('charge', 552, 460, 2);
    assert.deepEqual([windup.warning, windup.targets], ['冰晶风暴', 4]);
    const group = (a, b) => edge ? [a, b] : [a];
    const split = await drag(windup, group([0, 1], [3, 0]), group([1, 0], [2, 1]),
      group([2, 0], [1, 1]), [553, 460, 1], 'threshold');
    assert.deepEqual(split.seats.map(s => s.score), [602, 0, 0, 0]);
    assert.equal(split.boss, 3508);
    const impact = await drag(split, group([2, 1], [1, 2]), group([0, 0], [3, 1]),
      group([3, 2], [0, 1]), [390, 844, 2], 'portrait');
    assert.deepEqual(impact.seats.map(s => s.score), [602, 0, 602, 0]);
    assert.deepEqual(impact.seats.map(s => s.hp), [177, 138, 177, 156]);
    assert.deepEqual([impact.boss, impact.warning, impact.targets], [3416, '', 0]);
    const fresh = points(impact, [[0, 1], [1, 1], [2, 1], [3, 1]]);
    const offset = (await events()).length;
    if (edge) {
      await touch('touchStart', fresh);
      await touch('touchEnd');
    } else for (const p of fresh) await page.touchscreen.tap(p.x, p.y);
    const inputs = result.events = await events();
    const last = inputs.slice(offset).filter(e => e.type.startsWith('pointer'));
    assert.ok(last.every(e => e.trusted && e.kind === 'touch'));
    assert.deepEqual(last.filter(e => e.type === 'pointerdown').map(e => e.target), [[0, 1], [1, 1], [2, 1], [3, 1]]);
    assert.deepEqual(last.filter(e => e.type === 'pointerup').map(e => e.id).sort(),
      last.filter(e => e.type === 'pointerdown').map(e => e.id).sort());
    await step(460);
    const final = await frame('fresh', 390, 844, 2);
    assert.deepEqual(final.seats.map(s => s.swaps), edge ? [2, 2, 2, 2] : [2, 1, 2, 1]);
    assert.deepEqual(final.seats.map(s => s.streak), [2, 1, 2, 1]);
    assert.deepEqual(final.seats.map(s => s.score), edge ? [726, 352, 726, 352] : [726, 602, 726, 602]);
    assert.equal(final.boss, 3024);
    await page.screenshot({path: path.join(out, engine + '-fresh.png')});
    await tap('[data-action=home]');
    await page.waitForFunction(() => !document.fullscreenElement);
    await page.locator('.menu-item.people').waitFor();
    verify(file);
    assert.deepEqual(result.errors, []);
    result.complete = true;
    console.log(engine, result.drag, 'PASS', inputs.filter(e => e.type === 'pointerdown').length, 'downs', final.boss);
  } catch (error) {
    result.failure = error.message;
    if (page) {
      result.events = await page.evaluate(() => window.trace).catch(() => []);
      await page.screenshot({path: path.join(out, engine + '-failure.png')}).catch(() => {});
    }
    throw error;
  } finally {
    fs.writeFileSync(path.join(out, engine + '.json'), JSON.stringify(result, null, 2) + '\n');
    await browser.close();
  }
}

(async () => {
  for (const engine of process.argv[3] ? [process.argv[3]] : ['chromium', 'webkit']) {
    try { await run(engine); } catch (error) {console.error(engine, error); process.exitCode = 1;}
  }
})();
