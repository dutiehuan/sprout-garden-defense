// Replay only the wave-first taps, keeping all four PNGs for each composite test.
// node qa/wave-retained.cjs .build/sprout-1855 [chromium|webkit]
'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const {createHash} = require('node:crypto'), {pathToFileURL} = require('node:url');
const {execFileSync} = require('node:child_process');
const {compareComposite} = require('./turn-wave.cjs');
const root = path.resolve(__dirname, '..'), base = path.resolve(process.argv[2]);
assert.ok(base.startsWith(path.join(root, '.build')+path.sep));
const local = path.join(root, '.build/webkit-check');
const pw = require(require.resolve('playwright', {paths:[local, root]}));
const digest = data => createHash('sha256').update(data).digest('hex');
const hash = file => digest(fs.readFileSync(file));
const folder = path.join(base, 'wave-retained');
const original = path.join(base, 'wave-first');

function verify() {
  // Validate the injected pages, marker files, original reports and independent projections.
  execFileSync('python', ['-B','-X','utf8','-c',
    'import sys; from pathlib import Path; from qa.wave_first_audit import audit; audit(Path(sys.argv[1]))',
    base], {cwd:root});
}

async function composite(page, labels, prefix) {
  const files = [];
  const recorder = {
    evaluate:page.evaluate.bind(page), addStyleTag:page.addStyleTag.bind(page),
    async screenshot(options) {
      const bytes = await page.screenshot(options);
      const name = prefix+'-'+['on','off','reference-on','reference-off'][files.length]+'.png';
      fs.writeFileSync(path.join(folder,name),bytes,{flag:'wx'});
      files.push({name,sha256:digest(bytes)});
      return bytes;
    }
  };
  const result = await compareComposite(recorder,labels);
  return {files,result};
}

async function run(engine) {
  assert.ok(['chromium','webkit'].includes(engine));
  assert.ok(!fs.readdirSync(folder).some(f=>f.startsWith(engine)), 'preserve earlier captures');
  const entry = path.join(original,engine+'.html'), source = path.join(original,engine+'.json');
  const old = JSON.parse(fs.readFileSync(source,'utf8'));
  const browser = await pw[engine].launch(engine==='chromium'?{channel:'msedge'}:{});
  const record = {engine,version:browser.version(),build:old.sha256,page:hash(entry),source:hash(source),
    script:hash(__filename),helper:hash(path.join(__dirname,'turn-wave.cjs')),errors:[],rows:[]};
  try {
    assert.equal(record.version,old.version);
    const page = await browser.newPage({viewport:{width:844,height:844},deviceScaleFactor:1.5,
      offline:true,hasTouch:true,isMobile:true});
    page.on('pageerror', e=>record.errors.push(e.name));
    page.on('request', r=>{if(/^https?:/.test(r.url()))record.errors.push('network')});
    await page.goto(pathToFileURL(entry).href);
    const control = await page.evaluate(()=>turnWave.setup());
    assert.ok(control.at(-1).covered>0);
    let prior = 0, previous = [227,47,227,34];
    for (const {ticks,point,insets} of old.rows) {
      await page.evaluate(([a,n])=>turnWave.turn(a,n),[previous,ticks-prior]);
      await page.evaluate(a=>turnWave.arm(a),insets);
      await page.touchscreen.tap(...point);
      const data = await page.evaluate(()=>turnWave.immediate());
      assert.ok(data?.tap?.trusted);
      const prefix = engine+'-'+ticks;
      if (ticks===246) {
        await page.evaluate(a=>turnWave.block(a),data.labels[0].bounds);
        record.mask = await composite(page,data.labels,prefix+'-mask');
        await page.evaluate(()=>turnWave.block(false));
      }
      const {files,result} = await composite(page,data.labels,prefix);
      data.composite = result;
      record.rows.push({ticks,point,insets,data,files});
      prior = ticks;
      previous = insets;
    }
    console.log(engine,record.rows.length,'taps with retained composite pairs');
  } finally {
    fs.writeFileSync(path.join(folder,engine+'.json'),JSON.stringify(record,null,2)+'\n',{flag:'wx'});
    await browser.close();
  }
}
(async()=>{
  verify();
  fs.mkdirSync(folder,{recursive:true});
  for (const engine of process.argv[3]?[process.argv[3]]:['chromium','webkit']) await run(engine);
  verify();
})().catch(e=>{console.error(e.message.slice(0,180)); process.exitCode=1});
