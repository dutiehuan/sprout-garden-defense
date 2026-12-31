// Capture only the two Chromium discrepancies from art-next/delta.json.
// node qa/art-phase.cjs .build/sprout-1855
'use strict';
const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const {createHash} = require('node:crypto');
const fs = require('node:fs'), path = require('node:path');
const {pathToFileURL} = require('node:url');
const root = path.resolve(__dirname, '..');
const {chromium} = require(require.resolve('playwright', {paths:[path.join(root,'.build/webkit-check')]}));
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const digest = file => sha(fs.readFileSync(file));
const read = file => fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
const load = file => JSON.parse(read(file));
const base = path.resolve(process.argv[2]);
const pair = load(path.join(base,'pair.json'));
const previous = fs.readdirSync(path.join(root,'.build')).filter(s => /^sprout-\d+$/.test(s))
  .map(s => path.join(root,'.build',s)).filter(p => fs.existsSync(path.join(p,'pair.json')) &&
    load(path.join(p,'pair.json')).current === pair.previous);
assert.equal(previous.length, 1);
const builds = {previous:previous[0], current:base};
const out = path.join(base, 'art-next', 'phase');

function verify() {
  const status = JSON.parse(execFileSync('python', ['-B','-X','utf8','qa/release_evidence.py',base],
    {cwd:root,encoding:'utf8'}));
  assert.equal(status.sha256,pair.current);
  const test = read(path.join(root,'tests/art-integration.cjs'));
  const fixture = test.slice(test.indexOf('function fixture()'), test.indexOf('async function main()')).trim();
  const marker = 'reset(profile.last,profile.deck);';
  for (const [label,folder] of Object.entries(builds)) {
    const source = read(path.join(folder,'apk.html'));
    assert.equal(sha(source),pair[label]);
    assert.equal(source.split(marker).length,2);
    for (const group of ['input','mobile']) {
      assert.equal(read(path.join(folder,group+'.done')).trim().toLowerCase(),pair[label]);
    }
    assert.ok(read(path.join(folder,'art-chromium/art.html')) ===
      source.replace(marker, () => '('+fixture+')();'+marker), 'archived fixture mismatch');
  }
}

async function capture(browser,label,folder) {
  const file = path.join(folder,'art-chromium/art.html');
  const errors = [], frames = [];
  const page = await browser.newPage({offline:true,hasTouch:true,isMobile:true,
    viewport:{width:1280,height:720},deviceScaleFactor:1.5});
  page.setDefaultTimeout(7000);
  page.on('pageerror', e => errors.push(e.name));
  page.on('request', r => { if (/^https?:/.test(r.url())) errors.push('network'); });
  const settle = () => page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  async function shot(name, state) {
    const filename = label+'-'+name+'.png';
    const data = await page.screenshot({path:path.join(out,filename)});
    frames.push({file:filename,sha256:sha(data),...state});
  }
  try {
    await page.goto(pathToFileURL(file).href);
    assert.equal(await page.evaluate(async () => (await inventory()).length),24);
    // Match the archived navigation, so random consumption is identical.
    for (const [width,height,id] of [[390,844,1],[600,590,1],[844,390,6],[1280,720,1]]) {
      await page.setViewportSize({width,height});
      await page.evaluate(n => scene(n),id);
      await settle();
      if (width === 1280) await shot('day', {scene:'day'});
      if (id === 6 || width === 1280) assert.equal(await page.evaluate(() => artExposure().length),16);
    }
    await page.evaluate(async () => {
      medal();
      const img = document.querySelector('.prize-medal');
      const anim = img.closest('dialog').getAnimations().find(a => a.animationName === 'open');
      anim.pause();
      anim.currentTime = 0;
      await Promise.all([anim.ready, img.decode(), document.fonts.ready]);
      if (img.src !== document.querySelector('[data-clay=icon-coin]').src) throw Error('medal image');
      window.pose = (time, hidden) => {
        anim.currentTime = time;
        img.style.visibility = hidden ? 'hidden' : '';
      };
      window.readPose = () => {
        const b = img.getBoundingClientRect();
        return {time:anim.currentTime, duration:anim.effect.getTiming().duration, paused:anim.playState,
          box:[b.left,b.top,b.right,b.bottom], visible:getComputedStyle(img).visibility,
          opacity:Number(getComputedStyle(img.closest('dialog')).opacity)};
      };
    });
    for (const time of [90,180]) {
      for (const state of ['on','off','restored']) {
        await page.evaluate(([t,h]) => pose(t,h),[time,state === 'off']);
        await settle();
        const before = await page.evaluate(() => readPose());
        assert.equal(before.time,time);
        assert.equal(before.duration,180);
        assert.equal(before.paused,'paused');
        assert.equal(before.visible,state === 'off' ? 'hidden' : 'visible');
        await shot(time+'-'+state,{scene:'reward', state, ...before});
        assert.deepEqual(await page.evaluate(() => readPose()),before,'pose moved during capture');
      }
    }
    assert.deepEqual(errors,[]);
    return {build:pair[label], probe:digest(file), frames, errors};
  } finally { await page.close(); }
}

async function main() {
  verify();
  fs.mkdirSync(out); // Existing or partial captures must be inspected before any retry.
  const browser = await chromium.launch({channel:'msedge',headless:true});
  const record = {engine:'chromium',version:browser.version(),script:digest(__filename),dpr:1.5};
  try {
    for (const [label,folder] of Object.entries(builds)) {
      record[label] = await capture(browser,label,folder);
      console.log(label,record[label].frames.length,'frames',record[label].build);
    }
    verify();
    fs.writeFileSync(path.join(out,'frames.json'),JSON.stringify(record,null,2)+'\n',{flag:'wx'});
  } finally { await browser.close(); }
}
main().catch(e => {console.error(e.message.slice(0,220)); process.exitCode = 1;});
