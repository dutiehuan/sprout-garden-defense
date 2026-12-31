// Isolate a safe-area change without changing viewport, touch state, or battle time.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const {createHash} = require('node:crypto');
const {pathToFileURL} = require('node:url');
const root = path.resolve(__dirname,'..'), base = path.resolve(process.argv[2]);
const local = path.join(root,'.build/webkit-check');
process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.join(local,'browsers');
const playwright = require(require.resolve('playwright',{paths:[local]}));
const hash = file=>createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const helper = path.join(__dirname,'arena-drag.cjs');
const clock = fs.readFileSync(helper,'utf8').replaceAll('\r\n','\n').match(/function install\(\) \{[\s\S]+?\n\}/)[0];
const out = path.join(base,'arena-responsive');
const report = JSON.parse(fs.readFileSync(path.join(out,'summary.json'),'utf8'));
const pageFile = path.join(out,report.folder,'萌芽保卫战-四人战场.html');
assert.equal(hash(pageFile),report.candidate);
assert.equal(hash(path.join(root,'萌芽保卫战.html')),report.release);

async function measure(){
  const one=s=>document.querySelector(s);
  const main=one('main'), stage=one('.people-boss-stage'), actor=one('.people-boss-monster');
  const wait=()=>new Promise(resolve=>requestAnimationFrame(resolve));
  const rows=[];
  main.style.cssText='--safe-top:0px;--safe-bottom:34px;--safe-x:0px';
  stepBattle(0);
  for(const [ms,delta] of [[1500,1500],[9282,7782]]){
    stepBattle(delta);
    await wait();await wait();
    for(const top of [59,0]){
      const readings=[];
      function sample(phase){
        const box=s=>one(s).getBoundingClientRect();
        const room=stage.getBoundingClientRect(), a=box('.pa-avatar'), c=box('.pa-pulse');
        const matrix=new DOMMatrixReadOnly(getComputedStyle(actor).transform);
        const anim=actor.getAnimations().find(a=>a.animationName==='pd-charge'||a.animationName==='pd-breathe');
        readings.push({phase,ms:anim.currentTime,animation:anim.animationName,top:parseFloat(main.style.getPropertyValue('--safe-top')),
          hud:box('.pd-hud').bottom,limit:box('.people-boss-zone').bottom,stage:[room.top,room.height],
          translate:matrix.m42,scale:matrix.m22,avatar:[a.top,a.bottom],crystal:c.top+c.height/2,
          answer:box('.people-choice').top,warning:one('.pd-warning').textContent});
      }
      sample('before');
      const observer=new ResizeObserver(()=>sample('observer'));
      observer.observe(stage);
      main.style.setProperty('--safe-top',top+'px');
      sample('sync');
      for(let i=1;i<=3;i++){await wait();sample('raf'+i)}
      observer.disconnect();
      rows.push({ms,top,readings});
    }
  }
  return {rows,full:document.fullscreenElement===document.documentElement,size:[innerWidth,innerHeight]};
}
async function run(engine){
  const dest=path.join(out,'inset-'+engine+'.json');
  if(fs.existsSync(dest)){
    const saved=JSON.parse(fs.readFileSync(dest,'utf8'));
    assert.equal(saved.script,hash(__filename));
    assert.equal(saved.candidate,hash(pageFile));
    return;
  }
  const edge=engine==='chromium',browser=await playwright[engine].launch(edge?{channel:'msedge'}:{});
  try{
    const errors=[];
    const page=await browser.newPage({offline:true,isMobile:true,hasTouch:true,deviceScaleFactor:2,viewport:{width:390,height:700}});
    page.setDefaultTimeout(6000);
    page.on('pageerror',e=>errors.push(e.name));
    page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push('network')});
    await page.addInitScript('('+clock+')()');
    await page.goto(pathToFileURL(pageFile).href);
    for(const s of ['.menu-item.people','[data-action=mode]'])await page.locator(s).tap();
    if(edge){
      await page.locator('[data-action=fullscreen]').tap();
      await page.waitForFunction(()=>document.fullscreenElement===document.documentElement);
    }
    await page.locator('[data-action=switch]').tap();
    const data=await page.evaluate(measure);
    fs.writeFileSync(dest,JSON.stringify({engine,version:browser.version(),candidate:hash(pageFile),script:hash(__filename),
      helper:hash(helper),errors,...data},null,2)+'\n',{flag:'wx'});
    for(const {ms,top,readings} of data.rows)
      console.log(engine,ms,top,readings.map(r=>[r.phase,r.avatar[0].toFixed(2),r.translate.toFixed(2)].join('/')).join(' '));
    assert.deepEqual(errors,[]);
  }finally{await browser.close()}
}
(async()=>{for(const engine of ['chromium','webkit'])await run(engine)})().catch(e=>{console.error(e.message.slice(0,200));process.exitCode=1});
