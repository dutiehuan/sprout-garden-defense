// node qa/wave-first.cjs .build/sprout-1727 [chromium|webkit]
// The browser dispatches a trusted tap. Change the safe area in capture, with no
// artificial wait between that change and the game's real input handler.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const {createHash} = require('node:crypto'), {pathToFileURL} = require('node:url');
const {probe, compareComposite, unobscured} = require('./turn-wave.cjs');
const root = path.resolve(__dirname, '..'), dir = path.resolve(process.argv[2]);
assert.ok(dir.startsWith(path.join(root, '.build') + path.sep));
const local = path.join(root, '.build/webkit-check');
process.env.PLAYWRIGHT_BROWSERS_PATH ??= path.join(local, 'browsers');
const pw = require(require.resolve('playwright', {paths:[local, root]}));
const sha = content => createHash('sha256').update(content).digest('hex');
const read = file => fs.readFileSync(path.join(dir, file), 'utf8').replace(/^\ufeff/, '');
const build = JSON.parse(read('pair.json')).current;
assert.equal(sha(fs.readFileSync(path.join(root, '萌芽保卫战.html'))), build);
for (const group of ['input','mobile','perf']) assert.equal(read(group+'.done').trim().toLowerCase(), build);
const dest = path.join(dir,'wave-first');
fs.mkdirSync(dest, {recursive:true});

// All dimensions are CSS pixels. Includes a same-size cutout swap and a pair
// of half-pixel changes straddling each breakpoint (1.08 and .69).
const initial = [227,47,227,34];
const changes = [
  [[47,227,0,248], 0, 4, 8],
  [[0,227,47,248], 6, 0, 0],
  [[80,105,116,139], 7, 0, 8],
  [[80.5,105,116,139], 65, 4, 0],
  [[190,100,240,144], 245, 2, 4],
  [[190.5,100,240,144], 246, 4, 8],
  [[0,227,47,248], 247, 0, 0],
  [initial, 307, 3, 7]
];

function project(insets, row, col) {
  const [l,t,r,b] = insets, w = 844-l-r, h = 844-t-b;
  const v = w/h < 1.08, tall = w/h < .69;
  const width = v ? 1216 : 1440, height = tall ? 1940 : v ? 1230 : 864;
  const scale = Math.min(w/width,h/height);
  const x = l+w/2+(340 + (col+.5)*112 - (v?224:0) - width/2)*scale;
  const y = t+h/2+(166 + (row+.5)*118 + (tall?656:v?292:0) - height/2)*scale;
  return {safe:[l,t,w,h], mode:tall?'tall':v?'square':'wide', tap:[Math.round(x), Math.round(y)]};
}

async function run(engine) {
  const html = read(engine==='chromium'?'apk.html':'ipa.html'), marker = 'reset(profile.last,profile.deck);';
  assert.equal(sha(html),build);
  assert.equal(html.split(marker).length,2);
  const file = path.join(dest,engine+'.html');
  fs.writeFileSync(file,html.replace(marker,()=>'('+probe.toString()+')();'+marker));
  const browser = await pw[engine].launch(engine==='chromium'?{channel:'msedge'}:{});
  const record = {engine,version:browser.version(),sha256:build,viewport:[844,844],dpr:1.5,rows:[],errors:[],complete:false};
  try {
    const page = await browser.newPage({viewport:{width:844,height:844},hasTouch:true,isMobile:true,deviceScaleFactor:record.dpr});
    page.on('pageerror', e => record.errors.push(e.message));
    await page.context().setOffline(true);
    await page.goto(pathToFileURL(file).href);
    const mask = await page.evaluate(()=>turnWave.setup());
    assert.ok(mask.at(-1).covered>0);
    let old = initial, prior = 0;
    for (const [insets, ticks, row, col] of changes) {
      const expected = project(insets,row,col);
      await page.evaluate(([a,n])=>turnWave.turn(a,n),[old,ticks-prior]);
      await page.evaluate(a=>turnWave.arm(a),insets);
      await page.touchscreen.tap(...expected.tap);
      const data = await page.evaluate(()=>turnWave.immediate());
      record.rows.push({insets,ticks,row,col,point:expected.tap,data});
      assert.ok(data, 'missing synchronous listener');
      assert.deepEqual([data.previous,data.actual,data.safe,data.repaints],
        [project(old,row,col).mode,expected.mode,expected.safe,1]);
      assert.deepEqual(data.tap,{trusted:true,type:'touch',primary:true});
      assert.deepEqual([data.cells,data.pick,data.panel],[[[row,col]],null,'']);
      const last = ticks>=246, wave = last?4:3;
      assert.deepEqual([data.wave,data.warning,data.index],[wave,ticks>=6,last?63:62]);
      const text = last?'最后一波':(ticks>=6?'末波 ':'下一波 ')+'00:'+String(Math.ceil((246-ticks)/60)).padStart(2,'0');
      assert.deepEqual(data.labels.map(x=>x.value),['第 '+wave+' / 4 波','击退 0 / 97',text]);
      assert.ok(data.labels.every(x=>x.painted>0 && x.covered===0 && x.gapCss>0));
      // Screenshots necessarily happen later. Keep them separate from the
      // synchronous canvas checks above. Challenge the compositor with a mask.
      if (ticks===246) {
        await page.screenshot({path:path.join(dest,engine+'-final-wave.png')});
        await page.evaluate(b=>turnWave.block(b),data.labels[0].bounds);
        record.mask = await compareComposite(page,data.labels);
        await page.evaluate(()=>turnWave.block(false));
        assert.ok(record.mask[0].missing>0 && !unobscured(record.mask));
      }
      data.composite = await compareComposite(page,data.labels);
      assert.ok(unobscured(data.composite), JSON.stringify(data.composite));
      old = insets;
      prior = ticks;
    }
    assert.deepEqual(record.errors,[]);
    record.complete = true;
    console.log(engine,record.rows.length,'trusted synchronous taps, three captions per tap');
  } finally {
    fs.writeFileSync(path.join(dest,engine+'.json'),JSON.stringify(record,null,2)+'\n');
    await browser.close();
  }
}
(async()=>{
  for (const engine of process.argv[3]?[process.argv[3]]:['chromium','webkit']) {
    assert.ok(['chromium','webkit'].includes(engine));
    try {await run(engine)} catch(e) {console.error(engine,e);process.exitCode=1}
  }
})();
