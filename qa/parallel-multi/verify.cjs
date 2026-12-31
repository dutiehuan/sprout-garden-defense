// node qa/parallel-multi/verify.cjs — validate the evidence, without touching the app.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url'),{createHash}=require('node:crypto');
const repo=path.resolve(__dirname,'../..');
const file=f=>path.resolve(__dirname,f);
const bytes=f=>fs.readFileSync(file(f));
const json=f=>JSON.parse(bytes(f));
const sha=f=>createHash('sha256').update(bytes(f)).digest('hex');
process.env.PLAYWRIGHT_BROWSERS_PATH=path.join(repo,'.build/webkit-check/browsers');
const runners=require(require.resolve('playwright',{paths:[path.join(repo,'.build/webkit-check')]}));
const comparison=json('comparison.json');
const hashes={},summary={preview:comparison.preview,pages:{},engines:{},hashes};
function check(f){hashes[f]=sha(f);return hashes[f]}
async function validate(kind){
 const browser=await runners[kind].launch(kind==='chromium'?{channel:'msedge'}:{});
 const page=await browser.newPage({offline:true});
 const issues=[],layouts=[];
 page.on('pageerror',e=>issues.push(e.message));
 page.on('request',r=>{if(/^https?:/.test(r.url()))issues.push('external')});
 try{
  await page.goto(pathToFileURL(file('index.html')).href);
  await page.evaluate(()=>Promise.all([...document.images].map(i=>{i.loading='eager';return i.decode()})));
  for(const [width,height] of [[320,568],[390,844],[1280,800]]){
   await page.setViewportSize({width,height});
   const layout=await page.evaluate(()=>({
    width:innerWidth,scrollWidth:document.documentElement.scrollWidth,
    sections:document.querySelectorAll('section').length,
    boards:[...document.images].filter(i=>i.naturalWidth>1600&&i.clientWidth<=innerWidth).length,
    shots:document.querySelectorAll('a[href$=".png"]').length
   }));
   assert.deepEqual(layout,{width,scrollWidth:width,sections:6,boards:6,shots:36});
   layouts.push(layout);
  }
  assert.deepEqual(issues,[]);
  summary.pages[kind]={browser:browser.version(),layouts,issues};
 }finally{await browser.close()}
 const info=summary.engines[kind]={};
 for(const suite of ['reference','skill-rotation','questions','ui']){
  const folder='final/'+kind+'/'+suite+'/';
  const input=json(folder+'input.json');
  assert.equal(input.exit,0);assert.equal(input.engine,kind);
  assert.equal(input.preview,comparison.preview);
  assert.equal(input.baseline,comparison.base);
  assert.equal(input.css,check('../../src/people-layout.css'));
  assert.equal(input.garden,check('../../src/people-garden.js'));
  check(folder+'input.json');check(folder+'test.log');
  if(suite==='ui'){
   const log=bytes(folder+'test.log').toString();
   assert.match(log,/errors \[\]\s*$/);
   info.uiPasses=(log.match(/^PASS /gm)||[]).length;
   assert.ok(info.uiPasses>=45);
  }else{
   const result=folder+({reference:'reference.json',questions:'report.json','skill-rotation':'result.json'})[suite];
   check(result);const r=json(result);
   assert.equal(r.sha256,comparison.preview);assert.ok(r.passed);assert.deepEqual(r.errors,[]);
   info[suite]=r.states??r.cases.length;
  }
 }
}
(async()=>{
 for(const [f,expected] of Object.entries(comparison.hashes))assert.equal(check(f),expected);
 assert.equal(Object.keys(comparison.hashes).length,36);
 for(const tag of Object.keys(comparison.cases))check('review/'+tag+'.jpg');
 for(const f of ['index.html','comparison.json','engine/evidence.md','engine/archive.json','gallery.py','probe.cjs','engine/trace.cjs'])check(f);
 for(const source of ['rc351','pilot352','filtered352']){
  const f='engine/'+source+'-trace.json';check(f);
  const t=json(f);assert.equal(sha(path.resolve(repo,t.entry)),t.sha256);
  assert.ok(t.shared.routingMatches&&t.shared.bindingMatches);
  for(const e of Object.values(t.desktop)){
   assert.equal(e.runs.length,4);
   for(const row of e.runs){
    assert.equal(row.version,'8.24.0');assert.deepEqual(row.remote,[]);
    if(row.mode==='normal')assert.ok(row.frames.arena&&row.frames.garden&&row.frames.home&&row.surface.nonzero);
    if(row.mode==='setup-error')assert.deepEqual(row.frames,{});
    if(row.mode==='frame-error')assert.equal(row.frames.arena,3);
   }
  }
 }
 for(const kind of ['chromium','webkit'])await validate(kind);
 fs.writeFileSync(file('verified.json'),JSON.stringify(summary,null,2)+'\n');
 console.log('Verified',summary.engines,'hashes',Object.keys(hashes).length);
})().catch(err=>{console.error(err);process.exitCode=1});
