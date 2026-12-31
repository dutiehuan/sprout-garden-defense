// node qa/art-review-ui.cjs .build/sprout-1727 [chromium|webkit]
// Offline, temporary browser contexts. Never use the user's profile or enter verdicts.
'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const {pathToFileURL,fileURLToPath} = require('node:url');
const root = path.resolve(__dirname, '..'), base = path.resolve(process.argv[2]);
assert.ok(base.startsWith(path.join(root,'.build')+path.sep));
const folder = path.join(base,'art-next'), pageFile = path.join(folder,'review.html');
const local = path.join(root,'.build/webkit-check');
process.env.PLAYWRIGHT_BROWSERS_PATH ??= path.join(local,'browsers');
const pw = require(require.resolve('playwright',{paths:[local,root]}));
const json = file => JSON.parse(fs.readFileSync(file,'utf8').replace(/^\ufeff/,''));
const hash = file => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const evidence = json(path.join(folder,'underlay-audit.json'));
const manifest = path.join(folder,'underlay/manifest.json');
const {build,archiveBuild:decisionBuild,manifestHash} = evidence;
assert.equal(hash(manifest),manifestHash);
assert.equal(hash(path.join(root,'萌芽保卫战.html')),build);
const reviewHash=hash(pageFile), probeHash=hash(__filename);
const expected = evidence.cards.map(c=>({name:c.key, verdict:'待判定', note:''}));
const readExport = async page=>{
 const [download] = await Promise.all([page.waitForEvent('download'),page.click('#export')]);
 return json(await download.path());
};
async function run(engine){
 assert.ok(['chromium','webkit'].includes(engine));
 const browser = await pw[engine].launch(engine==='chromium'?{channel:'msedge'}:{});
 const errors=[], report={build,decisionBuild,manifestHash,reviewHash,probeHash,engine,browser:browser.version(),views:[]};
 try{
  const page=await browser.newPage({offline:true,viewport:{width:320,height:640}});
  page.on('pageerror',err=>errors.push(err.message));
  page.on('requestfailed',req=>errors.push(req.failure()?.errorText));
  await page.goto(pathToFileURL(pageFile).href);
  assert.equal(await page.evaluate(()=>localStorage.length),0);
  for(const [mode,indices] of [['priority',[4,5,6,7,12,14,20,22]],['focus',[12,14,22]],['check',[]]]){
   await page.selectOption('#group',mode);
   assert.deepEqual(await page.locator('#item option').evaluateAll(list=>list.map(o=>o.value)),
    indices.map(i=>evidence.cards[i-1].key));
   assert.equal(await page.locator('#empty').isVisible(),!indices.length);
  }
  await page.selectOption('#group','todo');
  assert.equal(await page.locator('#item option').count(),24);
  const decode=async()=>page.evaluate(async()=>{
   await Promise.all([...document.images].map(im=>im.decode()));
   const stage=document.querySelector('#stage');
   return {width:document.documentElement.scrollWidth-innerWidth,
    overflow:[...stage.querySelectorAll('section,figure,button,textarea')].filter(e=>e.scrollWidth>e.clientWidth+1).length,
    links:[...document.links].map(a=>a.href),
    images:[...document.images].map(i=>i.getAttribute('src')),
    flags:[...document.querySelectorAll('#choices [aria-pressed="true"]')].map(b=>b.value),
    note:document.getElementById('note').value,
    readings:document.getElementById('plates').textContent};
  });
  for (const [target,width,height] of [['chromium',320,640],['webkit',844,390]]){
   await page.setViewportSize({width,height});
   await page.selectOption('#engine',target);
   let toggles=0, count=0;
   for(const card of evidence.cards){
    await page.selectOption('#item',card.key);
    const poses=evidence.rows.filter(x=>x.key===card.key&&x.engine===target);
    const state=await decode();
    assert.deepEqual([state.width,state.overflow,state.flags,state.note],[0,0,['todo'],''],card.key);
    for(const url of state.links){
     const file=fileURLToPath(url);
     assert.ok(file.startsWith(root+path.sep) && fs.statSync(file).isFile());
    }
    for(const p of poses){
     assert.ok(state.images.includes('underlay/'+p.on) && state.readings.includes(p.reading));
     assert.ok(state.readings.includes(p.strong+' / '+p.n));
    }
    if(poses.length){
     const toggle=()=>page.locator('#hide').evaluate(b=>b.click());
     await toggle();
     const hidden=await decode();
     for(const p of poses)assert.ok(hidden.images.includes('underlay/'+p.off));
     await toggle();
     assert.deepEqual((await decode()).images,state.images);
     toggles+=poses.length;
    }else{
     assert.ok(!await page.locator('#hide').isVisible());
     assert.ok(state.readings.includes(card.samples[target][0].reading));
    }
    count++;
   }
   assert.deepEqual([count,toggles],[24,32]);
   report.views.push({target,width,height,cards:count,toggles});
  }
  assert.deepEqual(await readExport(page),{build,decisionBuild,manifestHash,rows:expected});
  assert.equal(await page.evaluate(()=>localStorage.length),0);
  report.blankExport=expected.length;
  // A synthetic note in this disposable context tests persistence without assigning a verdict.
  await page.selectOption('#item','plant-snowpea');
  await page.fill('#note','QA 临时备注');
  await page.click('#next');assert.equal(await page.inputValue('#note'),'');
  await page.click('#prev');await page.reload();
  await page.selectOption('#item','plant-snowpea');
  assert.equal(await page.inputValue('#note'),'QA 临时备注');
  await page.fill('#note','');
  assert.deepEqual(await readExport(page),{build,decisionBuild,manifestHash,rows:expected});
  assert.deepEqual(errors,[]);
  report.noteRoundTrip=true;
  fs.writeFileSync(path.join(folder,'review-'+engine+'.json'),JSON.stringify(report,null,2)+'\n');
  console.log(engine,report.browser,'48 card views, 64 pose toggles, 24 pending, local note restored and cleared');
 }finally{await browser.close()}
}
(async()=>{
 for(const engine of process.argv[3]?[process.argv[3]]:['chromium','webkit'])await run(engine);
})().catch(err=>{console.error(err);process.exitCode=1});
