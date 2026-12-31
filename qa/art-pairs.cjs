// Offline browser replay. All substitutions are restricted to a fresh, unsaved page.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {createHash} = require('node:crypto');
const root = path.resolve(__dirname, '..');
const z = path.resolve(root, process.env.ART_SNAPSHOT_DIR || '.build/zinnia');
const output = path.resolve(root, process.env.ART_OUT_DIR || '.build/aster/art');
const pageFile = process.env.ART_PAGE && path.resolve(root, process.env.ART_PAGE);
const playwright = require(require.resolve('playwright', {paths:[path.join(root, '.build/webkit-check'), root]}));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const archive = hash(fs.readFileSync(path.join(z, 'check/萌芽保卫战.html')));
const build = process.env.ART_BUILD_SHA256 || archive;
assert.match(build, /^[a-f0-9]{64}$/);
if (pageFile) {
  assert.equal(hash(fs.readFileSync(pageFile)), build);
  assert.notEqual(output.toLowerCase(), path.resolve(root,'.build/aster/art').toLowerCase(),
    'Use a separate ART_OUT_DIR for page replays');
}
if (build !== archive) assert.ok(pageFile, 'Set ART_PAGE for a different build');
const names = ['plant-peashooter', 'plant-snowpea', 'zombie-giant'];

async function checkReview(browser) {
  // No shared profile, no edits. Check the actual exported defaults as well as the DOM.
  const context = await browser.newContext({offline:true});
  try {
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const pathReview = path.join(z,'art-review.html');
    await page.goto(pathToFileURL(pathReview).href);
    const keys = JSON.parse(fs.readFileSync(path.join(z,'art-review.json'))).details.map(r=>r.key);
    assert.equal(new Set(keys).size,24);
    for (const target of ['chromium','webkit']) {
      await page.selectOption('#engine',target);
      const states = await page.locator('#grid article').evaluateAll(cards => cards.map(card => ({
        key:card.querySelector('h2 small').textContent,
        state:card.dataset.state,
        notes:Array.from(card.querySelectorAll('textarea'), item=>item.value),
        pressed:Array.from(card.querySelectorAll('.choices [aria-pressed=true]'), btn=>btn.value),
      })));
      assert.deepEqual(states,keys.map(key=>({key,state:'todo',notes:[''],pressed:['todo']})));
      assert.match(await page.textContent('#progress'),/^已判定 0 \/ 24/);
    }
    const [download] = await Promise.all([page.waitForEvent('download'), page.click('#export')]);
    const result = JSON.parse(fs.readFileSync(await download.path()));
    assert.equal(result.build,archive);
    assert.deepEqual(result.rows,keys.map(name=>({name,verdict:'待判定',note:''})));
    assert.deepEqual(errors,[]);
    return {browser:browser.version(), emptyNotes:keys.length, pending:keys.length, exported:result.rows.length};
  } finally { await context.close(); }
}

function probe() {
  scheduleGardenFrame = () => {};
  muted = true;
  window.preparePair = async () => {
    await Promise.all(Object.values(clayArt).map(image => image.decode()));
    const snow = clayImage('plant-snowpea');
    const tile = document.createElement('canvas');
    tile.width = snow.naturalWidth;
    tile.height = snow.naturalHeight;
    const ctx = tile.getContext('2d', {willReadFrequently:true});
    ctx.drawImage(snow, 0, 0);
    const copy = async () => {
      const image = new Image();
      image.src = tile.toDataURL();
      await image.decode();
      return image;
    };
    // Re-encode a control as well. No comparison between different codecs is
    // attributed to the small colour change.
    const control = await copy();
    const pixels = ctx.getImageData(0, 0, tile.width, tile.height);
    for (let y = 196; y <= 231; y++) {
      const x = y === 196 ? 162 : 161;
      const i = (tile.width * y + x) * 4;
      if (pixels.data[i - 9] < 225) throw Error('missing inner stem sample');
      pixels.data.copyWithin(i, i - 12, i - 9);
    }
    ctx.putImageData(pixels, 0, 0);
    const variant = await copy();
    const original = CanvasRenderingContext2D.prototype.drawImage;
    let mode = '', selected, bounds;
    CanvasRenderingContext2D.prototype.drawImage = function(image, ...args) {
      if (this.canvas === view && image.dataset?.clay === selected) {
        if (mode === 'off') return;
        if (mode === 'control') image = control;
        if (mode === 'variant') image = variant;
        const [x, y, w, h] = args.slice(-4);
        const transform = this.getTransform();
        const points = [[x,y], [x+w,y], [x,y+h], [x+w,y+h]].map(([x,y]) => transform.transformPoint({x,y}));
        const xs = points.map(p=>p.x), ys = points.map(p=>p.y);
        bounds = [min(...xs), min(...ys), max(...xs), max(...ys)].map(Math.round);
        if (selected === 'plant-snowpea' && transform.a >= 0) throw Error('sprite no longer mirrored');
      }
      return original.call(this, image, ...args);
    };
    window.capturePair = ({key, level, col}) => {
      if (panel) closePanel();
      inGarden = true;
      reset(level, [0,1,2,3,4,8,12]);
      game.phase = 'play';
      game.plants = [];
      game.foes = [];
      game.wave = 2;
      ambient = 2.7;
      Math.random = seeded(2751);
      const row = 2;
      if (key === 'zombie-giant') spawn(row, 7, midX(col));
      else {
        put(key === 'plant-peashooter' ? 1 : 2, row, col, false);
        game.plants[0].anim = 0; // Same phase on both grass tiles.
      }
      resize();
      selected = key;
      bounds = null;
      const read = state => {
        mode = state;
        render();
        const [x,y,r,b] = bounds;
        if (x < 0 || y < 0 || r > view.width || b > view.height) throw Error('clipped sprite');
        tile.width = r-x;
        tile.height = b-y;
        ctx.putImageData(screenCtx.getImageData(x, y, r-x, b-y), 0, 0);
        return tile.toDataURL().split(',')[1];
      };
      const shots = {on:read('on'), off:read('off')};
      if (key === 'plant-snowpea') {
        shots.control = read('control');
        shots.variant = read('variant');
      }
      if (shots.on !== read('restore')) throw Error('unsteady pose');
      selected = null;
      return {bounds, ratio, map:game.level.map.index, shots};
    };
  };
}

async function capture(engine) {
  const source = fs.readFileSync(pageFile || path.join(z, engine === 'chromium' ? 'apk.html' : 'ipa.html'), 'utf8');
  assert.equal(hash(source), build, 'capture page hash mismatch');
  const marker = 'reset(profile.last,profile.deck);';
  assert.equal(source.split(marker).length, 2);
  const browser = await playwright[engine].launch(engine === 'chromium' ? {channel:'msedge'} : {});
  const rows = [], errors = [];
  try {
    const review = await checkReview(browser);
    console.log(engine, 'blank review and export', review.exported);
    if (process.argv.includes('--review-only')) return {rows,review};
    const page = await browser.newPage({isMobile:true, hasTouch:true, deviceScaleFactor:2});
    page.on('pageerror', e => errors.push(e.message));
    await page.context().setOffline(true);
    const url = 'https://art.invalid/';
    await page.route('**/*', route => route.request().url() === url
      ? route.fulfill({contentType:'text/html; charset=utf-8', body:source.replace(marker, ()=>'('+probe+')();'+marker)})
      : route.abort());
    await page.goto(url);
    await page.evaluate(() => preparePair());
    for (const [width,height] of [[844,390],[390,844]]) {
      await page.setViewportSize({width,height});
      await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
      for (const key of names) for (const col of [3,4]) {
        let first;
        for (const level of [1,6]) {
          const params = {key, col, level};
          const {shots,...info} = await page.evaluate(input => capturePair(input), params);
          assert.equal(info.map, level === 1 ? 0 : 1);
          assert.equal(info.ratio, 2);
          if (first) assert.deepEqual(info.bounds, first, 'day/night projection drift');
          first = info.bounds;
          const files = {};
          for (const [label,data] of Object.entries(shots)) {
            const file = [engine, width, key, col, level, label].join('-') + '.png';
            const bytes = Buffer.from(data,'base64');
            fs.writeFileSync(path.join(output,file),bytes);
            files[label] = {file, hash:hash(bytes)};
          }
          rows.push({engine,width,height,...params,...info,files});
        }
      }
    }
    assert.deepEqual(errors, []);
    console.log(engine, rows.length, 'restored poses, 12 day/night pairs');
    return {rows,review};
  } finally { await browser.close(); }
}
(async () => {
  fs.mkdirSync(output, {recursive:true});
  const rows = [], engines = {};
  for (const engine of ['chromium','webkit']) {
    const result = await capture(engine);
    rows.push(...result.rows);
    engines[engine] = result.review;
  }
  const reviewHash = hash(fs.readFileSync(path.join(z,'art-review.html')));
  fs.writeFileSync(path.join(output,'blank-review.json'),JSON.stringify({build:archive, reviewHash, engines},null,2));
  if (rows.length) fs.writeFileSync(path.join(output, 'pairs.json'), JSON.stringify({build, rows},null,2));
})().catch(error => {console.error(error); process.exitCode=1;});
