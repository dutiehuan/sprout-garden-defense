// node qa/audio-focus.cjs .build/sprout-1855
// A visible document, a simulated device interruption, and real offline Web
// Audio nodes. No live AudioContext or physical audio device is opened.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const root = path.resolve(__dirname, '..');
const {chromium} = require(require.resolve('playwright', {paths:[path.join(root,'.build/webkit-check')]}));
const base = path.resolve(process.argv[2]);
const out = path.join(base,'audio-focus');
const sha = data => createHash('sha256').update(data).digest('hex');
const read = file => fs.readFileSync(file,'utf8').replace(/^\uFEFF/,'');
const build = JSON.parse(read(path.join(base,'pair.json'))).current;
const source = read(path.join(base,'check/src/audio.js'));
const entry = fs.readFileSync(path.join(base,'apk.html'));
assert.equal(sha(entry),build);
assert.equal(sha(fs.readFileSync(path.join(root,'萌芽保卫战.html'))),build);
assert.equal(read(path.join(base,'sound.done')).trim().toLowerCase(),build);
assert.equal(source,read(path.join(root,'src/audio.js')));
assert.equal(entry.toString('utf8').split(source.replaceAll('\r\n','\n')).length,2);

async function render({rate, mode}) {
  if (document.hidden) throw Error('page must stay visible');
  const audio = new OfflineAudioContext(3, Math.ceil(1.15*rate), rate);
  const merger = audio.createChannelMerger(3);
  merger.connect(audio.destination);
  let resumes = 0;
  const ctx = Object.assign(new EventTarget(), {
    state:'running',sampleRate:rate,destination:merger,
    async resume() { this.state = 'running'; resumes++; }
  });
  Object.defineProperty(ctx,'currentTime',{get:()=>audio.currentTime});
  for (const method of ['createBuffer','createBufferSource','createOscillator','createGain',
    'createBiquadFilter','createWaveShaper']) ctx[method] = audio[method].bind(audio);
  window.AudioContext = function () { return ctx; };
  const notify = () => ctx.dispatchEvent(new Event('statechange'));
  musicScene('battle');
  window.dispatchEvent(new Event('pointerdown'));
  const {track, out, musicOut} = audioState;
  out.connect(merger,0,1);
  musicOut.connect(merger,0,2);
  const frames = [], counts = [];
  const start = 128*Math.ceil(.125*rate/128), freeze = start+128*Math.ceil(.02*rate/128);
  const stops = [start,freeze,freeze+128].map(frame=>audio.suspend((frame-.5)/rate));
  const rendering = audio.startRendering();
  const mark = () => frames.push(Math.round(audio.currentTime*rate));
  await stops[0];
  mark();
  if (mode === 'clean') {
    // The first hit consumes a noise offset and one pitch. Match the second
    // hit without creating a single old voice in the clean reference.
    audioState.noiseIndex = 5;
    audioState.hitIndex = 1;
  } else {
    sfx('warning');
    sfx('hit');
  }
  counts.push(audioState.effects.size);
  await audio.resume();
  await stops[1];
  mark();
  const delayed = [...audioState.effects.values()].filter(v=>v.start>ctx.currentTime).length;
  if (mode !== 'clean') {
    ctx.state = mode === 'combat' ? 'suspended' : 'interrupted';
    if (mode === 'notice') notify();
    if (mode === 'combat') sfx('shoot');
    if (mode === 'gesture') window.dispatchEvent(new Event('touchend'));
    else ctx.state = 'running';
    notify();
  }
  counts.push(audioState.effects.size);
  const cleared = audioState.last.hit === undefined;
  await audio.resume();
  await stops[2];
  mark();
  sfx('hit');
  counts.push(audioState.effects.size);
  const fresh = audioState.last.hit === ctx.currentTime;
  await audio.resume();
  const result = await rendering;
  const channels = [];
  for (let i=0;i<3;i++) {
    const bytes = new Uint8Array(result.getChannelData(i).buffer);
    let binary = '';
    for (let j=0;j<bytes.length;j+=8192)
      binary += String.fromCharCode(...bytes.subarray(j,j+8192));
    channels.push(btoa(binary));
  }
  return {mode,rate,frames,counts,delayed,cleared,fresh,resumes,channels,
    visible:!document.hidden, sameTrack:audioState.track===track && audioState.musicMode==='battle',
    running:ctx.state==='running'};
}

async function main() {
  assert.ok(!fs.existsSync(out),'existing focus captures must be inspected first');
  const browser = await chromium.launch({channel:'msedge',headless:true,args:['--mute-audio']});
  const files = new Map();
  const report = {build, script:sha(fs.readFileSync(__filename)), module:sha(source),
    engine:'chromium', version:browser.version(), rows:[]};
  try {
    for (const rate of [44100,48000,96000]) for (const mode of ['clean','notice','combat','gesture']) {
      const page = await browser.newPage({offline:true});
      try {
        const errors = [];
        page.on('pageerror', e=>errors.push(e.name));
        await page.addScriptTag({content:"'use strict';\n"+source});
        const {channels,...row} = await page.evaluate(render,{rate,mode});
        assert.deepEqual(errors,[]);
        const file = rate+'-'+mode+'.f32';
        const data = Buffer.concat(channels.map(c=>Buffer.from(c,'base64')));
        files.set(file,data);
        report.rows.push({...row,file,sha256:sha(data)});
      } finally { await page.close(); }
    }
  } finally { await browser.close(); }
  fs.mkdirSync(out);
  for (const [name,data] of files) fs.writeFileSync(path.join(out,name),data,{flag:'wx'});
  fs.writeFileSync(path.join(out,'frames.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'});
  console.log(build,report.version,report.rows.length,'offline renders');
}
main().catch(e=>{console.error(e.name,e.message.slice(0,140));process.exitCode=1});
