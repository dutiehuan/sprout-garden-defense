// Capture a four-player windup at the exact layout breakpoints. This is a
// diagnostic, not a benchmark. Refuse to overwrite an earlier capture.
'use strict';
const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const {execFileSync} = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const root = path.resolve(__dirname, '..'), base = path.resolve(process.argv[2]);
const local = path.join(root, '.build/webkit-check'), out = path.join(base, 'arena-layout');
process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.join(local, 'browsers');
const playwright = require(require.resolve('playwright', {paths:[local]}));
const digest = file => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const verify = () => JSON.parse(execFileSync('python', ['-B','-X','utf8','qa/release_evidence.py',base],
  {cwd:root, encoding:'utf8'})).sha256;
const helper = path.join(__dirname, 'arena-drag.cjs');
const clock = fs.readFileSync(helper, 'utf8').match(/function install\(\) \{[\s\S]+?\n\}/)[0];
const sizes = [
  [553,460], [552,460], [551,460], [552,459], [441,400], [440,400],
  [321,399,59,34], [321,400], [321,400,59], [321,400,0,34], [321,400,59,34],
  [321,401,59,34], [321,400,59,34]
];

function snapshot() {
  const one = s => document.querySelector(s);
  const box = el => {
    const b = (typeof el === 'string' ? one(el) : el).getBoundingClientRect();
    return [b.left,b.top,b.right,b.bottom];
  };
  const css = getComputedStyle(one('.people-defense-screen'));
  const zones = [...document.querySelectorAll('.people-player-zone')];
  return {
    size:[innerWidth,innerHeight], full:document.fullscreenElement === document.documentElement,
    safe:['top','bottom'].map(k => parseFloat(css.getPropertyValue('--safe-'+k))),
    hudHeight:parseFloat(getComputedStyle(one('.people-boss-zone')).getPropertyValue('--hud-height')),
    upper:box('.people-boss-zone'), lower:box('.people-answer-zones'), hud:box('.pd-hud'),
    avatar:box('.pa-avatar'), warning:one('.pd-warning').textContent, banner:box('.pd-warning'),
    boss:parseInt(one('.pd-vitals b').textContent),
    seats:zones.map(z => ({
      id:+z.dataset.playerZone, zone:box(z), question:box(z.querySelector('h2')),
      hp:parseInt(z.querySelector('.pd-health b').textContent), targeted:z.classList.contains('pd-target'),
      buttons:[...z.querySelectorAll('.people-choice')].map(b => {
        const rect = box(b), [l,t,r,d] = rect;
        const hits = [[.5,.5],[.16,.5],[.84,.5],[.5,.2],[.5,.8]].map(([u,v]) => {
          const x = l+(r-l)*u, y = t+(d-t)*v;
          const el = document.elementFromPoint(x,y)?.closest('.people-choice');
          return [x,y,el ? +el.dataset.player : null,el ? +el.dataset.choice : null];
        });
        return {rect,hits};
      })
    }))
  };
}

async function run(engine, sha) {
  const edge = engine === 'chromium', file = edge ? 'apk.html' : 'ipa.html';
  assert.equal(digest(path.join(base,file)),sha);
  const browser = await playwright[engine].launch(edge ? {channel:'msedge'} : {});
  try {
    const data = {sha, engine, file, version:browser.version(), script:digest(__filename),
      helper:digest(helper), frames:[], errors:[], shots:{}};
    const page = await browser.newPage({isMobile:true, hasTouch:true, offline:true,
      viewport:{width:844,height:390}, deviceScaleFactor:2});
    page.setDefaultTimeout(8000);
    page.on('pageerror', e => data.errors.push(e.name));
    page.on('request', r => { if (/^https?:/.test(r.url())) data.errors.push('network'); });
    await page.addInitScript('('+clock+')()');
    await page.goto(pathToFileURL(path.join(base,file)).href);
    for (const s of ['.menu-item.people','[data-action=mode]']) await page.locator(s).tap();
    if (edge) {
      await page.locator('[data-action=fullscreen]').tap();
      await page.waitForFunction(() => document.fullscreenElement === document.documentElement);
    }
    await page.locator('[data-action=switch]').tap();
    await page.evaluate(() => {stepBattle(0); stepBattle(1500); stepBattle(7200);});
    await page.evaluate('window.takeLayout = '+snapshot.toString());
    for (const [i,[width,height,top=0,bottom=0]] of sizes.entries()) {
      if (page.viewportSize().width !== width || page.viewportSize().height !== height)
        await page.setViewportSize({width,height});
      await page.waitForFunction(([w,h]) => innerWidth === w && innerHeight === h, [width,height]);
      const pair = await page.evaluate(async ([t,b]) => {
        const main = document.querySelector('.people-defense-screen');
        main.style.setProperty('--safe-top', t+'px');
        main.style.setProperty('--safe-bottom', b+'px');
        const sync = takeLayout();
        await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
        return {sync,settled:takeLayout()};
      },[top,bottom]);
      data.frames.push(pair);
      if ([1,7,10].includes(i)) {
        const name = engine+'-'+i+'.png', dest = path.join(out,name);
        await page.screenshot({path:dest});
        data.shots[name] = digest(dest);
      }
    }
    data.charge = await page.evaluate(() => {stepBattle(382); return takeLayout();});
    data.impact = await page.evaluate(() => {stepBattle(948); return takeLayout();});
    assert.deepEqual(data.errors,[]);
    assert.equal(verify(),sha);
    fs.writeFileSync(path.join(out,engine+'.json'),JSON.stringify(data)+'\n',{flag:'wx'});
    console.log(engine, data.frames.length, data.charge.warning, data.impact.seats.map(s => s.hp));
  } finally {await browser.close();}
}

async function main() {
  assert.ok(base.startsWith(path.join(root,'.build')+path.sep));
  const sha = verify();
  fs.mkdirSync(out);
  for (const engine of ['chromium','webkit']) await run(engine,sha);
}
main().catch(e => {console.error(e.message.slice(0,200));process.exitCode=1;});
