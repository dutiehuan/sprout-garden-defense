'use strict';
// Retain the three reads already made by artExposure(). No changes to game scripts or the archived page.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const {pathToFileURL} = require('node:url');
const {execFileSync} = require('node:child_process');

const root = path.resolve(__dirname, '..');
const local = path.join(root, '.build/webkit-check');
process.env.PLAYWRIGHT_BROWSERS_PATH ??= path.join(local,'browsers');
const playwright = require(require.resolve('playwright',{paths:[local,root]}));
const release = path.resolve(process.argv[2]);
assert.equal(path.dirname(release), path.join(root, '.build'));
const out = path.join(release, 'art-next', 'underlay');
const archive = path.join(root, '.build', 'zinnia');
const read = file => fs.readFileSync(file, 'utf8');
const json = file => JSON.parse(read(file).replace(/^\uFEFF/, ''));
const hash = data => createHash('sha256').update(data).digest('hex');
const digest = file => hash(fs.readFileSync(file));
const build = json(path.join(release, 'pair.json')).current;
const archiveBuild = json(path.join(archive, 'pair.json')).current;
const test = read(path.join(root, 'tests', 'art-integration.cjs'));
const testHash = hash(test);
assert.equal(digest(path.join(release, 'check', 'tests', 'art-integration.cjs')), testHash);
assert.equal(digest(path.join(root, '萌芽保卫战.html')), build);
for (const name of ['input','mobile']) {
  assert.equal(read(path.join(release,name+'.done')).trim().toLowerCase(), build, name);
}
assert.equal(digest(path.join(archive, 'check', '萌芽保卫战.html')), archiveBuild);
const fixture = test.slice(test.indexOf('function fixture()'), test.indexOf('async function main()')).trim();
const marker = 'reset(profile.last,profile.deck);';
const dpr = 1.5;

function verify(engine) {
  const folder = path.join(release, 'art-'+engine);
  const page = path.join(folder, 'art.html');
  const source = read(path.join(release, engine === 'chromium' ? 'apk.html' : 'ipa.html'));
  assert.equal(hash(source), build);
  assert.equal(source.split(marker).length, 2);
  const pageHash = digest(page);
  assert.equal(hash(source.replace(marker, () => '('+fixture+')();'+marker)), pageHash);
  const data = json(path.join(folder, 'art.json'));
  const old = json(path.join(archive, 'underlay', engine, 'stats.json'));
  assert.equal(data.sha256, build);
  assert.equal(old.build, archiveBuild);
  for (const record of [data, old]) {
    assert.equal(record.engine, engine);
    assert.deepEqual(record.errors, []);
  }
  assert.equal(old.rows.length, 32);
  return {engine, page, pageHash, data, old};
}

function capture() {
  const reads = [];
  const ctx = CanvasRenderingContext2D.prototype;
  const original = ctx.getImageData;
  ctx.getImageData = function (...args) {
    const image = original.apply(this, args);
    reads.push({image, args});
    return image;
  };
  let samples;
  try {
    samples = artExposure();
  } finally {
    ctx.getImageData = original;
  }
  if (reads.length !== samples.length * 3) throw Error('Unexpected number of image reads');
  function png(image) {
    const tile = document.createElement('canvas');
    tile.width = image.width;
    tile.height = image.height;
    tile.getContext('2d').putImageData(image, 0, 0);
    return tile.toDataURL('image/png').split(',')[1];
  }
  return samples.map((row, i) => {
    const [a, b, restored] = reads.slice(3*i, 3*i+3);
    const [x, y, r, bot] = row.box.map(v => Math.round(v*devicePixelRatio));
    const expected = [x, y, r-x, bot-y];
    for (const {args, image} of [a, b, restored]) {
      if (args.length !== 4 || !args.every((n,j) => n === expected[j]) ||
          image.width !== r-x || image.height !== bot-y) throw Error('Read geometry '+row.key);
    }
    let restoredDiff = 0;
    for (let j=0; j<a.image.data.length; j+=4) {
      for (let k=j; k<j+4; k++) {
        if (a.image.data[k] !== restored.image.data[k]) {restoredDiff++; break;}
      }
    }
    return {...row, restoredDiff, bounds:[x,y,r,bot], on:png(a.image), off:png(b.image), restored:png(restored.image)};
  });
}

async function collect({engine, page:filename, pageHash, data, old}) {
  const browser = await playwright[engine].launch(engine === 'chromium' ? {channel:'msedge'} : {});
  const rows = [], errors = [];
  try {
    const page = await browser.newPage({isMobile:true, hasTouch:true, offline:true,
      viewport:{width:1280,height:720}, deviceScaleFactor:dpr});
    page.on('pageerror', e => errors.push(e.message));
    page.on('request', r => {if (/^https?:/.test(r.url())) errors.push('external asset');});
    await page.goto(pathToFileURL(filename).href);
    assert.deepEqual(await page.evaluate(() => inventory()), data.assets);
    const settle = () => page.evaluate(() => new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
    await settle();
    for (const [width,height,id,sceneName] of [[390,844,1],[600,590,1],[844,390,6,'night-landscape'],[1280,720,1,'day']]) {
      await page.setViewportSize({width,height});
      await page.evaluate(id => scene(id), id);
      await settle();
      if (!sceneName) continue;
      const samples = await page.evaluate(capture);
      assert.equal(samples.length, 16);
      assert.equal(new Set(samples.map(s => s.key)).size, 16);
      const refRows = data.exposure[sceneName];
      assert.deepEqual(samples.map(s => s.key), refRows.map(s => s.key));
      for (const row of samples) {
        assert.match(row.key, /^(plant|zombie)-[a-z]+$/);
        const ref = refRows.find(x => x.key === row.key);
        const archived = old.rows.find(x => x.key === row.key && x.name === sceneName);
        for (const expected of [ref, archived]) {
          assert.deepEqual(row.box, expected.box);
          assert.equal(row.area, expected.area);
          assert.equal(expected.noise, 0);
        }
        assert.equal(row.noise, 0);
        assert.equal(row.restoredDiff, 0, 'restoration '+row.key);
        assert.ok(row.visible > row.area*.08 && row.visible <= row.area);
        rows.push({engine, scene:sceneName, ...row, referenceVisible:ref.visible, archiveVisible:archived.visible});
      }
    }
    assert.deepEqual(errors, []);
    return {rows, info:{browser:browser.version(), pageHash, errors}};
  } finally {
    await browser.close();
  }
}

// Decode the exported PNGs independently. Match zinnia/contrast.py's CSS scaling and channel thresholds.
const measure = String.raw`
from base64 import b64decode
from io import BytesIO
from pathlib import Path
import json, sys
from PIL import Image, ImageChops

def pixels(a, b, threshold):
    assert a.size == b.size
    r,g,b = ImageChops.difference(a,b).split()
    return sum(ImageChops.lighter(r, ImageChops.lighter(g,b)).histogram()[threshold+1:])

assert __debug__, 'disable Python optimization for audit'
release = Path(sys.argv[1])
frames, result = {}, []
for row in json.load(sys.stdin):
    on, off = [Image.open(BytesIO(b64decode(row[key], validate=True))).convert('RGB') for key in ('on','off')]
    assert on.width*on.height == row['area'] and pixels(on,off,24) == row['visible']
    frame = release / ('art-'+row['engine']) / (row['scene']+'.png')
    if frame not in frames:
        frames[frame] = Image.open(frame).convert('RGB')
    shot = frames[frame].crop(row['bounds'])
    changed = pixels(on,shot,0)
    over24 = pixels(on,shot,24)
    size = tuple(round(n/1.5) for n in on.size)
    a,b = (im.resize(size,Image.Resampling.LANCZOS) for im in (on,off))
    n,strong = pixels(a,b,24),pixels(a,b,60)
    assert 0 < strong <= n
    top = (0,0,size[0],size[1]//3)
    result.append(dict(w=size[0], h=size[1], n=n, strong=strong, topN=pixels(a.crop(top),b.crop(top),24),
        topStrong=pixels(a.crop(top),b.crop(top),60), similarity=round(1-over24/row['area'],5),
        changed=changed, over24=over24))
print(json.dumps(result))
`;

async function main() {
  const rows = [], engines = {};
  for (const input of ['chromium','webkit'].map(verify)) {
    const result = await collect(input);
    rows.push(...result.rows);
    engines[input.engine] = result.info;
  }
  const metrics = JSON.parse(execFileSync('python', ['-B','-X','utf8','-c',measure,release],
    {input:JSON.stringify(rows), encoding:'utf8'}));
  assert.equal(metrics.length, 64);
  const files = new Map();
  for (const [i,row] of rows.entries()) {
    const {scene, key, engine} = row;
    row.compare = {scene, ...metrics[i]};
    for (const pose of ['on','off','restored']) {
      const name = engine+'/'+key+'-'+scene+'-'+pose+'.png';
      const bytes = Buffer.from(row[pose], 'base64');
      files.set(name, bytes);
      row.compare[pose] = name;
      row.compare[pose+'Hash'] = hash(bytes);
      delete row[pose];
    }
  }
  assert.equal(files.size, 192);
  for (const [engine,info] of Object.entries(engines)) {
    const group = rows.filter(r => r.engine === engine);
    info.referenceDifferences = group.filter(r => r.visible !== r.referenceVisible).length;
    info.archiveDifferences = group.filter(r => r.visible !== r.archiveVisible).length;
    info.exactFrames = group.filter(r => !r.compare.changed).length;
    console.log(engine, info);
  }
  const manifest = {build, archiveBuild, dpr, testHash, probeHash:digest(__filename), engines, rows};
  files.set('manifest.json', Buffer.from(JSON.stringify(manifest, null, 2)+'\n'));
  for (const [name, bytes] of files) {
    const file = path.join(out,name);
    if (fs.existsSync(file)) assert.equal(digest(file), hash(bytes), 'existing capture differs '+name);
  }
  for (const [name, bytes] of files) {
    const file = path.join(out,name);
    fs.mkdirSync(path.dirname(file), {recursive:true});
    if (!fs.existsSync(file)) fs.writeFileSync(file, bytes, {flag:'wx'});
    assert.equal(digest(file), hash(bytes));
  }
  console.log(build, rows.length, 'paired captures with exact restoration');
}

main().catch(e => {console.error(e); process.exitCode=1;});
