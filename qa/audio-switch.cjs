// node qa/audio-switch.cjs <HTML entry> <report directory>
// The game runs in a disposable browser origin. The audio clock keeps advancing
// after a denied suspension so the first hidden sample is observable.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const output = path.resolve(process.argv[3] || '.build/audio-switch');
const project = f => path.join(root, f);
const {chromium} = require(require.resolve('playwright', {paths: [project('.build/webkit-check'), root]}));
const entry = path.resolve(process.argv[2] || project('萌芽保卫战.html'));

async function exercise({rate, mode, legacy}) {
  const device = new OfflineAudioContext(3, rate * 2, rate);
  const output = device.createChannelMerger(3);
  output.connect(device.destination);
  let refusals = 0;
  const ctx = {
    sampleRate: rate, state: 'running', destination: output,
    get currentTime() { return device.currentTime },
    async suspend() { refusals++; throw new DOMException('refused by probe', 'NotAllowedError') }
  };
  for (const name of ['createBuffer', 'createBufferSource', 'createOscillator',
    'createWaveShaper', 'createBiquadFilter']) ctx[name] = device[name].bind(device);
  ctx.createGain = () => {
    const gain = device.createGain();
    if (legacy) Object.defineProperty(gain.gain, 'cancelAndHoldAtTime', {value: undefined});
    return gain;
  };
  window.AudioContext = function(){ return ctx };
  const other = mode === 'menu' ? 'battle' : 'menu';
  const set = patch => { Object.assign(profile, patch); applyAudioSettings() };
  const visibility = hidden => {
    Object.defineProperty(document, 'hidden', {configurable: true, value: hidden});
    document.dispatchEvent(new Event('visibilitychange'));
  };
  const life = type => window.dispatchEvent(new Event(type));
  musicScene(other);
  window.dispatchEvent(new Event('pointerdown'));
  audioState.out.connect(output, 0, 1);
  audioState.musicOut.connect(output, 0, 2);
  const frames = {}, checks = {};
  let track;
  const plan = [
    [.25, 'switch', () => {
      musicScene(mode);
      track = audioState.track;
      checks.mode = audioState.musicMode;
      checks.overlap = !!audioState.tails[other];
      sound('thunder');
      sound('warning');
    }],
    [.28, 'hide', () => {
      checks.voices = audioState.effects.size;
      checks.delayed = Array.from(audioState.effects.values()).filter(v => v.start > ctx.currentTime).length;
      life('pagehide');
      visibility(true);
      checks.retired = audioState.effects.size;
    }],
    [.31, 'premature', () => {
      life('pageshow');
      set({musicVolume: .62, sfxVolume: .71});
      sound('blast');
      checks.hidden = audioState.hidden && !audioState.effects.size;
    }],
    [.42, 'return', () => visibility(false)],
    [.47, 'musicOnly', () => {
      set({sfxMuted: true});
      sound('hit');
    }],
    [.80, 'swap', () => set({musicMuted: true, sfxMuted: false})],
    [.97, 'effectsOnly', () => sound('blast')],
    [1.01, 'hideAgain', () => {
      visibility(true);
      life('pagehide');
    }],
    [1.09, 'early', () => {
      visibility(false);
      set({musicMuted: false, sfxMuted: true});
      sound('thunder');
      checks.pageHidden = audioState.hidden;
    }],
    [1.17, 'reopen', () => life('pageshow')],
    [1.24, 'restored', () => {
      sound('hit');
      checks.preserved = track === audioState.track;
    }],
    [1.51, 'enable', () => set({sfxMuted: false})],
    [1.57, 'both', () => sound('hit')]
  ].map(([time, key, run]) => ({ready: device.suspend(time), key, run}));
  const rendered = device.startRendering();
  for (const {ready, key, run} of plan) {
    await ready;
    frames[key] = Math.round(ctx.currentTime * rate);
    run();
    await device.resume();
  }
  const audio = await rendered;
  const windows = {};
  const measure = (channel, start, end) => {
    const signal = audio.getChannelData(channel).subarray(start, end);
    let peak = 0, sum = 0, count = 0;
    for (const x of signal) {
      peak = Math.max(peak, Math.abs(x));
      sum += x * x;
      if (x !== 0) count++;
    }
    return {samples: signal.length, nonzero: count, peak, rms: Math.sqrt(sum / signal.length)};
  };
  for (const [key, start, end] of [
    ['switch', frames.switch, frames.hide],
    ['hidden', frames.hide, frames.return],
    ['returned', frames.return, frames.musicOnly],
    ['musicOnly', frames.musicOnly, frames.swap],
    ['effectsOnly', frames.effectsOnly, frames.hideAgain],
    ['hiddenAgain', frames.hideAgain, frames.reopen],
    ['restored', frames.restored, frames.enable],
    ['both', frames.both, frames.both + Math.round(rate * .08)]
  ]) {
    windows[key] = {
      master: measure(0, start, end),
      effects: measure(1, start, end),
      music: measure(2, start, end)
    };
  }
  return {mode, rate, legacy, checks, refusals, frames, windows, total: measure(0, 0, audio.length)};
}

function verify(row) {
  const {checks, windows} = row;
  assert.equal(checks.mode, row.mode);
  assert.ok(checks.overlap && checks.hidden && checks.pageHidden && checks.preserved);
  assert.ok(checks.voices === 6 && checks.delayed >= 2 && checks.retired === 0);
  assert.ok(row.refusals >= 2);
  assert.ok(row.total.peak < 1 && Number.isFinite(row.total.rms));
  for (const [name, meters] of Object.entries(windows)) {
    for (const [bus, signal] of Object.entries(meters)) {
      const label = [row.mode, row.rate, row.legacy, name, bus].join('/');
      const hidden = name === 'hidden' || name === 'hiddenAgain';
      const silent = hidden || (bus === 'music' && name === 'effectsOnly') ||
        (bus === 'effects' && ['returned', 'musicOnly', 'restored'].includes(name));
      assert.ok(Number.isFinite(signal.rms) && signal.samples > 0, label);

      if (silent) assert.equal(signal.peak, 0, label + ' leaked audio');
      else assert.ok(signal.rms > .0001, label + ' unexpectedly silent');
    }
  }
}

async function main() {
  const source = fs.readFileSync(entry, 'utf8');
  const sha256 = createHash('sha256').update(source).digest('hex');
  const anchor = 'reset(profile.last,profile.deck);';
  assert.equal(source.split(anchor).length, 2);
  const html = source.replace(anchor, () => 'window.exercise=' + exercise.toString() + ';' + anchor);
  fs.mkdirSync(output, {recursive:true});
  const browser = await chromium.launch({channel:'msedge'});
  const report = {sha256, edge:browser.version(), method:'OfflineAudioContext, simulated visibility and rejected suspend', rows:[], errors:[]};
  try {
    for (const mode of ['menu', 'battle']) for (const rate of [44100,48000]) for (const legacy of [false,true]) {
      const page = await browser.newPage({serviceWorkers:'block'});
      page.on('pageerror', e => report.errors.push(e.message));
      try {
        const url = 'https://audio-switch.invalid/';
        await page.route('**/*', route => route.request().url() === url
          ? route.fulfill({contentType:'text/html; charset=utf-8', body:html}) : route.abort());
        await page.goto(url);
        const result = await page.evaluate(options => window.exercise(options), {mode,rate,legacy});
        report.rows.push(result);
        console.log(mode, rate, legacy ? 'fallback' : 'native', 'hidden nonzero samples',
          result.windows.hidden.master.nonzero, result.windows.hiddenAgain.master.nonzero);
        try { verify(result) } catch (error) { report.errors.push(error.message) }
      } finally { await page.close() }
    }
    assert.equal(report.rows.length, 8);
    assert.deepEqual(report.errors, []);
    report.passed = true;
  } catch (error) {
    if (!report.errors.length) report.errors.push(error.message);
    throw error;
  } finally {
    await browser.close();
    fs.writeFileSync(path.join(output, sha256+'.json'), JSON.stringify(report,null,2)+'\n');
  }
}
main().catch(error=>{console.error(error);process.exitCode=1});
