// node qa/audio-release.cjs .build/sprout-1727 [isolated checkout]
// Replace only the first correct-answer oscillator with a unit signal. Its
// rendered output is then the envelope itself, including the last 12 ms.
'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const {createHash} = require('node:crypto');
const root = path.resolve(__dirname, '..');
const local = path.join(root, '.build/webkit-check');
const {chromium} = require(require.resolve('playwright', {paths:[local, root]}));
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const read = file => fs.readFileSync(file, 'utf8').replace(/^\ufeff/, '');
const base = path.resolve(process.argv[2]);
const project = process.argv[3] ? path.resolve(process.argv[3]) : root;
const current = JSON.parse(read(path.join(base, 'pair.json'))).current;
assert.equal(sha(fs.readFileSync(path.join(root, '萌芽保卫战.html'))), current);
for (const group of ['arena', 'sound', 'mobile'])
  assert.equal(read(path.join(base, group + '.done')).trim().toLowerCase(), current);
const source = read(path.join(project, 'src/audio.js')).replaceAll('\r\n', '\n');
const entry = read(path.join(project, '萌芽保卫战.html'));
const build = sha(entry);
assert.equal(entry.split(source).length, 2, 'audio module must match the page');
if (project === root) assert.equal(build, current);
else {
  const previous = read(path.join(root, 'src/audio.js')).replaceAll('\r\n', '\n');
  assert.equal(sha(entry.replace(source, () => previous)), current, 'unrelated page edit');
}

async function measure({rate, start, end, legacy}) {
  const length = end + Math.ceil(.020 * rate);
  const audio = new OfflineAudioContext(1, length, rate);
  let count = 0;
  const ctx = {
    get currentTime() { return audio.currentTime },
    state:'running', sampleRate:rate,
    createGain() {
      const node = audio.createGain();
      if (legacy) Object.defineProperty(node.gain, 'cancelAndHoldAtTime', {value:undefined});
      else if (!node.gain.cancelAndHoldAtTime) throw Error('native hold unavailable');
      return node;
    },
    createOscillator() {
      const dc = audio.createConstantSource();
      // The other two notes keep their original scheduling but contribute no sound.
      dc.offset.value = ++count === 1 ? 1 : 0;
      return {frequency:audio.createOscillator().frequency,
        connect: g => dc.connect(g), start: t => dc.start(t), stop: t => dc.stop(t),
        disconnect: () => dc.disconnect(), set onended(fn) { dc.onended = fn }};
    }
  };
  const out = audio.createGain();
  out.connect(audio.destination);
  audioState = {ctx, out, last:{}, effects:new Map()};
  const ready = audio.suspend((start-.5)/rate);
  const interrupt = audio.suspend((end-.5)/rate);
  const rendering = audio.startRendering();
  await ready;
  if (Math.round(ctx.currentTime*rate) !== start) throw Error('unexpected cue frame');
  playCue('correct');
  const [first] = audioState.effects.values();
  if (count !== 3 || !first) throw Error('no chord');
  await audio.resume();
  await interrupt;
  if (Math.round(ctx.currentTime*rate) !== end) throw Error('unexpected interruption frame');
  const param = first.gain.value;
  retireEffects('scene');
  await audio.resume();
  const samples = (await rendering).getChannelData(0);
  return {rate, start, end, legacy, param, before:samples[end-1],
    tail:Array.from(samples.subarray(end))};
}

function stats(row) {
  // The first bell is a 6 ms linear attack followed by a 354 ms exponential
  // decay. Project the level at the interruption, independent of AudioParam.
  const {rate, start, end, tail} = row;
  const age = (end - start) / rate;
  const expected = age < .006 ? .16*age/.006 : .16*(.0001/.16)**((age-.006)/.354);
  const delta = tail.map((x, i) => Math.abs(x - expected*Math.max(0, 1-i/(.012*rate))));
  return {expected, first:tail[0], jump:Math.abs(tail[0]-row.before),
    worst:Math.max(...delta), last:tail.findLastIndex(x => x !== 0)};
}

async function main() {
  const dir = path.join(base, 'audio-next/release');
  fs.mkdirSync(dir, {recursive:true});
  const file = path.join(dir, build + '.json');
  const script = sha(fs.readFileSync(__filename));
  const rows = [];
  if (fs.existsSync(file)) {
    const saved = JSON.parse(read(file));
    assert.equal(saved.build, build);
    assert.equal(saved.script, script);
    rows.push(...saved.rows);
  }
  const cases = [];
  for (const rate of [44100, 48000, 96000]) {
    const start = Math.ceil(2.50*rate/128)*128;
    const end = Math.ceil(2.58*rate/128)*128;
    for (const offset of [128, 384, end-start-128, end-start, end-start+128, 128*Math.floor(.23*rate/128)])
      for (const legacy of [false, true]) cases.push({rate, start, end:start+offset, legacy});
  }
  if (!rows.length) {
    const browser = await chromium.launch({channel:'msedge'});
    try {
      const page = await browser.newPage({offline:true});
      await page.addScriptTag({content:"'use strict';\n" + source});
      for (const args of cases) rows.push(await page.evaluate(measure, args));
      fs.writeFileSync(file, JSON.stringify({build, script, version:browser.version(), rows})+'\n', {flag:'wx'});
    } finally { await browser.close() }
  }
  assert.equal(rows.length, cases.length);
  const results = rows.map((row, i) => {
    const {rate,start,end,legacy,tail,before,param} = row;
    assert.deepEqual({rate,start,end,legacy}, cases[i]);
    assert.equal(tail.length, Math.ceil(.020*rate));
    assert.ok([before,param,...tail].every(Number.isFinite));
    const result = {...cases[i], before, param, ...stats(row)};
    console.log(rate, end, legacy ? 'fallback' : 'native  ',
      ...['before','param','first','expected','worst'].map(k => result[k].toFixed(7)), 'last', result.last);
    return result;
  });
  fs.writeFileSync(path.join(dir, build+'.stats.json'), JSON.stringify({build, results},null,2)+'\n');
}
module.exports = {stats};
if (require.main === module) main().catch(e=>{console.error(e);process.exitCode=1});
