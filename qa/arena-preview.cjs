// Build a separate offline HTML preview. Never replace the page used by release_evidence.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const {createHash} = require('node:crypto');
const {pathToFileURL} = require('node:url');
const {execFileSync} = require('node:child_process');
const root = path.resolve(__dirname, '..'), base = path.resolve(process.argv[2]);
const local = path.join(root, '.build/webkit-check');
process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.join(local, 'browsers');
const playwright = require(require.resolve('playwright', {paths:[local]}));
const read = file => fs.readFileSync(file, 'utf8').replaceAll('\r\n','\n');
const hash = file => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const verify = () => JSON.parse(execFileSync('python',['-B','-X','utf8','qa/release_evidence.py',base],
  {cwd:root, encoding:'utf8'})).sha256;
const css = path.join(__dirname,'arena-compact.css');
const out = path.join(base, 'arena-preview', hash(css).slice(0,12));
const pageFile = path.join(out,'preview.html');
const helper = path.join(__dirname,'arena-drag.cjs');
const ui = path.join(base,'check/tests/people-ui.cjs');
function source(file, name) {
  const pattern = new RegExp('^function '+name+'\\([^\\n]*\\{[\\s\\S]+?^\\}', 'm');
  return read(file).match(pattern)[0];
}
const clock = source(helper,'install');
const check = source(ui,'check'), stress = source(ui,'stress');
const fit = source(path.join(base,'check/src/people-screen.js'),'fitPeopleText');
const sizes = [
  [553,460],[552,460],[551,460],[552,459],[441,400],[440,400],[321,399,59,34],
  [321,400],[321,400,59],[321,400,0,34],[321,400,59,34],[321,401,59,34],
  [320,400,59,34],[320,400,42,34],[390,401,59,34],[440,400,59,34],
  [441,441,59,34],[501,460,59,34],[320,480,24,16],[319,498,24,21],[480,480],
  [390,550,47,34],[390,551,47,34],[320,568],[360,640,24,24],[390,844,47,34],
  [844,390,0,21,47],[321,400,59,34]
];

function measure() {
  const box = s => document.querySelector(s).getBoundingClientRect();
  const avatar = box('.pa-avatar'), hud = box('.pd-hud'), boss = box('.people-boss-zone');
  const buttons = [...document.querySelectorAll('.people-choice')].map(el=>{
    const {left,top,width,height} = el.getBoundingClientRect();
    const hit = document.elementFromPoint(left+width/2,top+height/2)?.closest('.people-choice');
    return [left,top,width,height,hit ? +hit.dataset.player : null,hit ? +hit.dataset.choice : null];
  });
  return {buttons, hudBottom:hud.bottom, bossBottom:boss.bottom, avatar:[avatar.top,avatar.bottom],
    warning:document.querySelector('.pd-warning').textContent,
    hp:[...document.querySelectorAll('.pd-health b')].map(el=>parseInt(el.textContent))};
}

async function run(engine, sha) {
  const edge = engine === 'chromium';
  const browser = await playwright[engine].launch(edge ? {channel:'msedge'} : {});
  try {
    const page = await browser.newPage({offline:true,isMobile:true,hasTouch:true,deviceScaleFactor:2,
      viewport:{width:844,height:390}});
    page.setDefaultTimeout(7000);
    const errors = [], rows = [], shots = {};
    page.on('pageerror', e => errors.push(e.name));
    page.on('request', r => { if (/^https?:/.test(r.url())) errors.push('network'); });
    await page.addInitScript('('+clock+')()');
    await page.goto(pathToFileURL(pageFile).href);
    for (const s of ['.menu-item.people','[data-action=mode]']) await page.locator(s).tap();
    if (edge) {
      await page.locator('[data-action=fullscreen]').tap();
      await page.waitForFunction(() => document.fullscreenElement === document.documentElement);
    }
    await page.locator('[data-action=switch]').tap();
    await page.evaluate(() => {stepBattle(0);stepBattle(1500);stepBattle(7200);});
    await page.evaluate('window.getMetrics='+measure.toString()+';window.checkLayout='+check+
      ';window.fitText='+fit+';window.stressLayout='+stress);
    const wait = () => page.evaluate(() => new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
    async function view([width,height,top=0,bottom=0,x=0]) {
      await page.setViewportSize({width,height});
      await page.waitForFunction(([w,h])=>innerWidth===w && innerHeight===h,[width,height]);
      const sync = await page.evaluate(([t,b,x])=>{
        document.querySelector('main').style.cssText='--safe-top:'+t+'px;--safe-bottom:'+b+'px;--safe-x:'+x+'px';
        return getMetrics();
      },[top,bottom,x]);
      await wait();
      return sync;
    }
    async function shot(tag) {
      const name = engine+'-'+tag+'.png', dest = path.join(out,name);
      await page.screenshot({path:dest});
      shots[name] = hash(dest);
    }
    for (const [i,size] of sizes.entries()) {
      const sync = await view(size);
      const row = await page.evaluate(()=>({layout:getMetrics(), issues:checkLayout()}));
      rows.push({size,sync,...row});
      if (i===1 || i===10) await shot(i);
    }
    await page.evaluate(()=>stepBattle(382));
    const charge = await page.evaluate(measure);
    await shot('charge');
    await page.evaluate(()=>stepBattle(948));
    const impact = await page.evaluate(measure);
    await page.evaluate(()=>{
      window.touches = [];
      window.swaps = [0,0,0,0];
      document.addEventListener('pointerdown', e=>{
        const b = e.target.closest('.people-choice');
        touches.push([e.isTrusted,e.pointerType,+b?.dataset.player,+b?.dataset.choice,e.clientY]);
      },true);
      document.querySelectorAll('.people-choices').forEach((el,i)=>
        new MutationObserver(rs=>swaps[i]+=rs.filter(r=>r.addedNodes.length).length).observe(el,{childList:true}));
    });
    if (edge) {
      const session = await page.context().newCDPSession(page);
      const points = impact.buttons.filter((_,i)=>!(i%3)).map(([l,t,w,h],i)=>({x:l+w/2,y:t+h/2,id:i+1}));
      await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:points});
      await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    } else {
      for (const i of [0,1,2,3]) await page.locator('[data-player="'+i+'"][data-choice="0"]').tap();
    }
    await page.evaluate(()=>stepBattle(850));
    const input = await page.evaluate(()=>({touches,swaps,full:document.fullscreenElement===document.documentElement}));
    for (const row of rows) {
      await view(row.size);
      row.stress = await page.evaluate(()=>({font:stressLayout(false),issues:checkLayout()}));
    }
    assert.deepEqual(errors,[]);
    const data = {sha, preview:hash(pageFile),style:hash(css),script:hash(__filename),helper:hash(helper),ui:hash(ui),
      engine,version:browser.version(),rows,charge,impact,input,shots,errors};
    fs.writeFileSync(path.join(out,engine+'.json'),JSON.stringify(data)+'\n',{flag:'wx'});
    const bad = rows.filter(r=>r.issues.length || r.stress.issues.length || r.stress.font < 9 ||
      r.layout.buttons[0][1]<r.size[1]/2);
    console.log(engine,rows.length,'cases',input.swaps,'issues',bad.length,
      bad.slice(0,7).map(r=>[r.size,r.stress.font,r.issues[0],r.stress.issues[0],r.layout.buttons[0][1]]));
  } finally {await browser.close();}
}

async function main() {
  const sha = verify(), page = read(path.join(base,'apk.html'));
  const original = read(path.join(base,'check/src/people-battle.css'));
  assert.equal(page.split(original).length,2);
  fs.mkdirSync(path.dirname(out),{recursive:true});
  fs.mkdirSync(out);
  fs.copyFileSync(css,path.join(out,'arena-compact.css'),fs.constants.COPYFILE_EXCL);
  fs.writeFileSync(pageFile,page.replace(original,()=>original+'\n'+read(css)),{flag:'wx'});
  console.log('preview',path.basename(out),hash(pageFile));
  for (const engine of ['chromium','webkit']) await run(engine,sha);
  assert.equal(verify(),sha);
}
main().catch(e=>{console.error(e.message.slice(0,200)); process.exitCode=1;});
