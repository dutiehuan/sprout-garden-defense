// $env:NODE_PATH=(Resolve-Path .build/webkit-check/node_modules).Path
// node qa/audio-arena.cjs [entry.html] [report directory]
// Run the real arena and mixer in an isolated Edge page. Only the game clock,
// visibility notifications and denial of AudioContext.suspend are simulated.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const {chromium} = require('playwright');
const root = path.resolve(__dirname, '..');
const entry = path.resolve(process.argv[2] || path.join(root, '萌芽保卫战.html'));
const source = fs.readFileSync(entry, 'utf8');
const output = path.resolve(process.argv[3] || path.join(root, '.build/aster/audio'));
const gaps = process.argv[4] === '--gaps';

async function exercise({rate, legacy, gaps}) {
  // Preserve the production master path on channel 0. Meter both buses
  // separately so audible music cannot conceal leaked impact effects.
  const offline = new OfflineAudioContext(3, Math.ceil(3.25 * rate), rate);
  const merger = offline.createChannelMerger(3);
  merger.connect(offline.destination);
  let refusals = 0;
  const ctx = {
    sampleRate: rate, state: 'running', destination: merger,
    get currentTime() { return offline.currentTime },
    async suspend() { refusals++; throw new DOMException('Test denial', 'NotAllowedError') },
    async resume() { this.state = 'running' }
  };
  for (const method of ['createBuffer', 'createBufferSource', 'createOscillator',
    'createBiquadFilter', 'createWaveShaper']) ctx[method] = offline[method].bind(offline);
  ctx.createGain = () => {
    const gain = offline.createGain();
    if (legacy) Object.defineProperty(gain.gain, 'cancelAndHoldAtTime', {value: undefined});
    return gain;
  };
  window.AudioContext = function() { return ctx };
  const battle = peopleDefensePanel(home, 4);
  window.dispatchEvent(new Event('pointerdown'));
  const first = audioState.track;
  audioState.out.connect(merger, 0, 1);
  audioState.musicOut.connect(merger, 0, 2);
  const control = action => document.querySelector('[data-action="' + action + '"]').click();
  const settings = change => { Object.assign(profile, change); applyAudioSettings() };
  const state = () => battle.getState();
  function visible(value) {
    Object.defineProperty(document, 'hidden', {configurable: true, value: !value});
    document.dispatchEvent(new Event('visibilitychange'));
  }
  function lifecycle(type) { window.dispatchEvent(new Event(type)) }
  function answer(player, wrong = false) {
    const q = state().players[player].question;
    const choice = (q.answer + Number(wrong)) % q.choices.length;
    document.querySelector('.people-choice[data-player="' + player + '"][data-choice="' + choice + '"]').click();
  }
  let stamp = 1000;
  function advance(ms) {
    do {
      const elapsed = Math.min(ms, 100);
      window.arenaFrame(stamp += elapsed);
      ms -= elapsed;
    } while (ms > 0);
  }
  advance(0);
  const frames = {}, voices = {}, checks = {};
  const steps = [];
  const schedule = (time, name, fn) => steps.push({name, fn, ready: offline.suspend(time)});
  for (let i = 0; i < 4; i++) schedule(.15 + i * .15, 'setup' + i, () => {
    answer(0);
    if (i >= 2) answer(1);
    advance(440);
  });
  schedule(.75, 'beforeWindup', () => advance(6830)); // 8.590 s on the battle clock
  schedule(1.78, 'volley', () => {
    for (let i = 0; i < 4; i++) answer(i, i === 3);
    advance(390);
    checks.streaks = state().players.map(p => p.streak);
    checks.charging = state().casting?.skill.id;
    checks.clock = state().time;
    for (const voice of audioState.effects.values()) {
      if (voice.start >= offline.currentTime) voices[voice.name] = (voices[voice.name] || 0) + 1;
    }
  });
  schedule(1.809, 'hide', () => {
    visible(false);
    lifecycle('pagehide');
    checks.paused = !!document.querySelector('.pd-paused');
    checks.dropped = audioState.effects.size;
  });
  schedule(1.828, 'earlyShow', () => {
    lifecycle('pageshow');
    settings({musicVolume: .47, sfxVolume: .72});
    sound('ultimate');
    checks.hiddenEffects = audioState.effects.size;
  });
  schedule(1.862, 'return', () => {
    checks.hiddenGain = audioState.out.gain.value;
    visible(true);
  });
  schedule(1.878, 'hideAgain', () => {
    lifecycle('pagehide');
    visible(false);
    settings({musicMuted: true, sfxMuted: true});
  });
  schedule(1.915, 'earlyVisible', () => {
    visible(true);
    checks.stillHidden = audioState.hidden;
  });
  schedule(1.952, 'mutedReturn', () => {
    lifecycle('pageshow');
    sound('hit');
    checks.clockAfter = state().time;
  });
  schedule(2.10, 'unmute', () => settings({musicMuted: false, musicVolume: .43, sfxMuted: false}));
  schedule(2.35, 'launch', () => {
    control('resume');
    advance(0);
    advance(510);
    checks.launch = audioState.last[checks.charging === 'frost' ? 'frost' : 'shoot'] === ctx.currentTime;
  });
  schedule(2.45, 'strike', () => {
    advance(555);
    checks.hurt = state().players.filter(p => p.hp < p.maxHp).length;
    checks.chomp = audioState.last.chomp === ctx.currentTime;
  });
  schedule(2.50, 'newHit', () => {
    answer(2);
    advance(410);
    checks.hit = audioState.last.hit === ctx.currentTime;
  });
  schedule(2.58, 'switchSeats', () => {
    control('mode');
    control('switch');
    checks.newSeats = document.querySelectorAll('.people-player-zone').length;
    checks.sameTrack = audioState.track === first;
  });
  // A successful suspension can freeze the audio clock exactly where
  // the page went into the background. The next block is then already
  // visible. Silencing and immediately reopening a bus can expose tails.
  schedule(2.91, 'secondImpact', () => sound('thunder'));
  schedule(2.94, 'frozen', () => {
    ctx.suspend = async function() { this.state = 'suspended' };
    visible(false);
    checks.suspended = ctx.state === 'suspended';
    visible(true);
    checks.recovered = ctx.state === 'running';
  });
  schedule(2.948, 'firstCue', () => {
    sound('click');
    checks.fresh = audioState.last.click === ctx.currentTime;
  });
  const rendering = offline.startRendering();
  for (const step of steps) {
    await step.ready;
    frames[step.name] = Math.round(offline.currentTime * rate);
    step.fn();
    await offline.resume();
  }
  const audio = await rendering;
  function sample(channel, from = 0, to = audio.length) {
    const data = audio.getChannelData(channel).subarray(from, to);
    let peak = 0, sum = 0;
    for (const x of data) { peak = Math.max(peak, Math.abs(x)); sum += x * x }
    return {peak, rms: Math.sqrt(sum / data.length), samples: data.length};
  }
  const windows = {};
  for (const [name, start, end] of [
    ['volley', frames.volley, frames.hide],
    ['hidden', frames.hide, frames.return],
    ['briefReturn', frames.return, frames.hideAgain],
    ['hiddenAgain', frames.hideAgain, frames.mutedReturn],
    ['muted', frames.mutedReturn, frames.unmute],
    ['resumed', frames.unmute + Math.ceil(rate * .125), frames.launch],
    ['bossLaunch', frames.launch, frames.strike],
    ['bossStrike', frames.strike, frames.newHit],
    ['newHit', frames.newHit, frames.switchSeats],
    ['newRound', frames.switchSeats + Math.ceil(rate * .015), frames.secondImpact],
    ['secondImpact', frames.secondImpact, frames.frozen],
    ['frozen', frames.frozen, frames.firstCue],
    ['firstCue', frames.firstCue, frames.firstCue + Math.ceil(rate * .015)]
  ]) {
    windows[name] = {master: sample(0, start, end), effects: sample(1, start, end), music: sample(2, start, end)};
  }
  const tail = [];
  const effects = audio.getChannelData(1);
  for (let n = frames.hide; n < frames.return; n++) if (effects[n]) tail.push(n - frames.hide);
  const residual = {count: tail.length, first: tail[0], last: tail.at(-1),
    afterBlock: sample(1, frames.hide + 128, frames.return).peak};
  const row = {rate, legacy, refusals, frames, voices, checks, windows, residual, master: sample(0)};
  if (gaps) {
    // Capture only the four intervals omitted by the standard window meters.
    // A render block is 128 samples. Keep the exact last partial block.
    row.gaps = {};
    for (const [key, start, end] of [
      ['setup', 0, frames.volley],
      ['fadeIn', frames.unmute, frames.unmute + Math.ceil(rate * .125)],
      ['seatChange', frames.switchSeats, frames.switchSeats + Math.ceil(rate * .015)],
      ['ending', frames.firstCue + Math.ceil(rate * .015), audio.length]
    ]) {
      const blocks = [];
      for (let i = start; i < end; i += 128) {
        const stop = Math.min(i + 128, end);
        blocks.push({start: i, master: sample(0, i, stop), effects: sample(1, i, stop), music: sample(2, i, stop)});
      }
      row.gaps[key] = blocks;
    }
  }
  return row;
}

function verify(row) {
  const {checks, windows} = row;
  assert.deepEqual(checks.streaks, [5, 3, 1, 0]);
  assert.ok(['meteor', 'frost', 'shadow'].includes(checks.charging));
  assert.deepEqual(row.voices, {correct: 3, wrong: 2, warning: 2, thunder: 4, nova: 4, hit: 3});
  assert.ok(row.refusals >= 2 && checks.paused && checks.stillHidden && checks.sameTrack);
  assert.equal(checks.clockAfter, checks.clock);
  assert.equal(checks.dropped, 0);
  assert.equal(checks.hiddenEffects, 0);
  assert.equal(checks.hurt, 4);
  assert.ok(checks.launch && checks.chomp && checks.hit && checks.fresh);
  assert.ok(checks.suspended && checks.recovered);
  assert.equal(checks.newSeats, 2);
  assert.ok(row.master.peak > .01 && row.master.peak < 1 && Number.isFinite(row.master.rms));
  for (const [name, meters] of Object.entries(windows)) {
    for (const [bus, signal] of Object.entries(meters)) {
      const label = name + '/' + bus;
      assert.ok(signal.samples > 0 && Number.isFinite(signal.rms), label);
      const silent = ['hidden', 'hiddenAgain', 'muted'].includes(name) || (name === 'frozen' && bus === 'effects') ||
        (bus === 'effects' && ['briefReturn', 'resumed', 'newRound'].includes(name));
      if (silent) assert.equal(signal.peak, 0, label + ' leaked audio');
      else assert.ok(signal.rms > .0001, label + ' unexpectedly silent');
    }
  }
}

async function main() {
  const bootstrap = 'reset(profile.last,profile.deck);';
  const schedule = 'frameId=requestAnimationFrame(animate);';
  assert.equal(source.split(bootstrap).length, 2);
  assert.equal(source.split(schedule).length, 4);
  const html = source.replaceAll(schedule, 'window.arenaFrame=animate;')
    .replace(bootstrap, () => 'window.exercise=' + exercise.toString() + ';' + bootstrap);
  const browser = await chromium.launch({channel: 'msedge'});
  const report = {sha256: createHash('sha256').update(source).digest('hex'), edge: browser.version(),
    method: 'OfflineAudioContext / virtual battle clock / simulated visibility and suspend denials',
    errors: [], rows: []};
  fs.mkdirSync(output, {recursive: true});
  try {
    for (const rate of (gaps ? [44100] : [44100, 48000])) for (const legacy of [false, true]) {
      const page = await browser.newPage({viewport: {width: 844, height: 390}, serviceWorkers: 'block'});
      page.on('pageerror', e => report.errors.push(e.message));
      try {
        const url = 'https://arena.invalid/';
        await page.route('**/*', route => route.request().url() === url
          ? route.fulfill({contentType: 'text/html; charset=utf-8', body: html}) : route.abort());
        await page.addInitScript(() => {
          let seed = 2751;
          Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
        });
        await page.goto(url);
        const row = await page.evaluate(options => window.exercise(options), {rate, legacy, gaps});
        report.rows.push(row);
        try { verify(row) }
        catch (e) { report.errors.push(rate + '/' + legacy + ': ' + e.message) }
        console.log(rate, legacy ? 'fallback' : 'native', 'peak', row.master.peak.toFixed(5),
          'hidden', row.windows.hidden.master.peak, row.windows.hiddenAgain.master.peak,
          'frozen', row.windows.frozen.effects.peak, 'first', row.windows.firstCue.effects.peak.toFixed(5));
      } finally { await page.close() }
    }
    if (report.errors.length) throw new Error(report.errors.join('\n'));
    report.passed = true;
  } catch (error) {
    if (!report.errors.length) report.errors.push(error.message);
    throw error;
  } finally {
    await browser.close();
    fs.writeFileSync(path.join(output, report.sha256 + (gaps ? '.gaps.json' : '.json')), JSON.stringify(report, null, 2) + '\n');
  }
}
main().catch(error => { console.error(error); process.exitCode = 1 });
