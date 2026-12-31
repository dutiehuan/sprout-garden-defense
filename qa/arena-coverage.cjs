// Offline 4-player ice storm, boundary touches and rendered boss visibility.
// node qa/arena-coverage.cjs [archive-directory] [output-directory]
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const {pathToFileURL} = require('node:url');
const root = path.resolve(__dirname,'..');
const archive = path.resolve(process.argv[2] || path.join(root,'.build/sprout-1703'));
const out = path.resolve(process.argv[3] || path.join(root,'.build/sprout-1727/arena'));
const local = path.join(root,'.build/webkit-check');
if (!process.env.PLAYWRIGHT_BROWSERS_PATH && fs.existsSync(path.join(local,'browsers')))
  process.env.PLAYWRIGHT_BROWSERS_PATH = path.join(local,'browsers');
const playwright = require(require.resolve('playwright',{paths:[root,local]}));
const sha = JSON.parse(fs.readFileSync(path.join(archive,'pair.json'),'utf8')).current;
const hash = file => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const entry = path.join(root,'萌芽保卫战.html');
assert.equal(hash(entry),sha,'archive must match the active build');
fs.mkdirSync(out,{recursive:true});

function setup() {
  // Same controls as arena-rotation. Leave browser layout, touch dispatch and painting live.
  Math.random = () => .41;
  const raf = requestAnimationFrame.bind(window), cancel = cancelAnimationFrame.bind(window);
  let next, id = 0, time = 1000;
  window.requestAnimationFrame = fn => {
    if (fn.name !== 'animate') return raf(fn);
    if (next) throw Error('second game loop');
    next = fn;
    return --id;
  };
  window.cancelAnimationFrame = key => {
    if (key >= 0) cancel(key);
    else if (key === id) next = null;
  };
  window.advance = ms => {
    do {
      const frame = next, dt = Math.min(ms,100);
      next = null;
      frame(time += dt);
      ms -= dt;
    } while (ms > 0);
  };
  window.input = [];
  for (const type of ['pointerdown','pointerup','pointercancel']) {
    document.addEventListener(type,e=>{
      const b = e.target.closest('.people-choice');
      if (e.pointerType === 'touch') input.push({type,id:e.pointerId,trusted:e.isTrusted,
        seat:b?.dataset.player,choice:b?.dataset.choice});
    },true);
  }
}

function read() {
  const $ = selector => document.querySelector(selector);
  const rect = selector => $(selector).getBoundingClientRect();
  const arena = rect('.people-boss-zone'), lower = rect('.people-answer-zones');
  const avatar = rect('.pa-avatar'), hud = rect('.pd-hud'), warn = rect('.pd-warning');
  const issues = [];
  if (arena.top !== 0 || Math.abs(arena.bottom-lower.top)>1 || lower.bottom !== innerHeight ||
      arena.width !== innerWidth || lower.width !== innerWidth) issues.push('viewport coverage');
  if (avatar.top < hud.bottom-1 || avatar.bottom > arena.bottom+1 ||
      avatar.left<0 || avatar.right>innerWidth) issues.push('boss clipped');
  if ($('.pd-warning').textContent) {
    if (warn.top < hud.bottom-1 || warn.bottom>arena.bottom+1) issues.push('warning clipped');
    const cross = (a,b,c,d)=>Math.max(0,Math.min(b,d)-Math.max(a,c));
    if (cross(warn.left,warn.right,avatar.left,avatar.right) *
        cross(warn.top,warn.bottom,avatar.top,avatar.bottom)>1) issues.push('warning covers boss');
  }
  const seats = [...document.querySelectorAll('.people-player-zone')].map(zone=>{
    const label = sel=>zone.querySelector(sel).textContent;
    const buttons = [...zone.querySelectorAll('.people-choice')];
    const area = zone.getBoundingClientRect();
    const points = buttons.map(b=>{
      const r = b.getBoundingClientRect(), x = r.x+r.width/2, y = r.y+r.height/2;
      if (r.top<area.top || r.bottom>area.bottom || r.height<21.99 || r.left<area.left ||
          r.right>area.right || area.top<lower.top) issues.push('choice outside seat');
      return [[r.left+4,y],[r.right-4,y],[x,r.top+4],[x,r.bottom-4]].map(([x,y])=>{
        if (!b.contains(document.elementFromPoint(x,y))) issues.push('choice edge covered');
        return {x,y};
      });
    });
    return {points,top:area.top,prompt:label('h2'),hp:parseInt(label('.pd-health b')),
      score:+label('.pd-score b'),targeted:zone.classList.contains('pd-target'),
      locked:buttons.filter(b=>b.ariaDisabled==='true').length,
      correct:buttons.findIndex(b=>b.classList.contains('pd-right')),
      wrong:buttons.findIndex(b=>b.classList.contains('pd-wrong'))};
  });
  return {viewport:[innerWidth,innerHeight],issues,avatar:avatar.toJSON(),seats,
    warning:$('.pd-warning').textContent,boss:parseInt($('.pd-vitals b').textContent),
    fullscreen:document.fullscreenElement===document.documentElement};
}

// Compare pixels from actual browser screenshots. Hiding only the SVG image
// keeps the glow, crystal and canvas effects in both samples. Compare a
// restored sample as a negative control for incidental background movement.
async function compare(samples) {
  const read = async url=>{
    const img = new Image();
    img.src = 'data:image/png;base64,'+url;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = img.width; canvas.height = img.height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img,0,0);
    return ctx.getImageData(0,0,img.width,img.height);
  };
  const [a,b,c] = await Promise.all(samples.map(read));
  const different = (u,v,i)=>[0,1,2].some(k=>Math.abs(u.data[i+k]-v.data[i+k])>=20);
  let changed = 0, drift = 0, rows = 0;
  for (let y=0;y<a.height;y++) {
    let found = false;
    for (let x=0;x<a.width;x++) {
      const i = 4*(x+y*a.width);
      if (different(a,c,i)) drift++;
      else if (different(a,b,i)) {changed++;found=true}
    }
    if (found) rows++;
  }
  return {width:a.width,height:a.height,changed,drift,rows};
}

async function run(engine) {
  const file = path.join(archive,engine==='chromium'?'apk.html':'ipa.html');
  assert.equal(hash(file),sha);
  const browser = await playwright[engine].launch(engine==='chromium'?{channel:'msedge'}:{});
  const report = {engine,version:browser.version(),sha,file:path.basename(file),frames:[],pixels:[],errors:[]};
  const page = await browser.newPage({viewport:{width:844,height:390},deviceScaleFactor:3,
    hasTouch:true,isMobile:true,reducedMotion:'no-preference',offline:true});
  const write = name=>path.join(out,engine+'-'+name+'.png');
  page.setDefaultTimeout(7000);
  page.on('pageerror',error=>report.errors.push(error.message));
  const tap = selector => page.locator(selector).tap();
  const tick = ms => page.evaluate(ms=>advance(ms),ms);
  const frame = async name=>{
    const s = await page.evaluate(read);
    report.frames.push({name,...s,seats:s.seats.map(({points,prompt,...state})=>state)});
    assert.deepEqual(s.issues,[],name);
    assert.equal(s.fullscreen,report.fullscreen);
    assert.equal(s.seats.length,4);
    assert.equal(new Set(s.seats.map(p=>p.prompt)).size,4);
    assert.ok(s.seats.every(p=>p.points.length===3));
    return s;
  };
  const resize = async (name,width,height,x,top,bottom,rows)=>{
    await page.setViewportSize({width,height});
    await page.evaluate(async ([x,top,bottom])=>{
      document.querySelector('.people-defense-screen').style.cssText =
        '--safe-x:'+x+'px;--safe-top:'+top+'px;--safe-bottom:'+bottom+'px';
      await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
    },[x,top,bottom]);
    const s = await frame(name);
    assert.deepEqual(s.viewport,[width,height]);
    assert.equal(new Set(s.seats.map(p=>p.top)).size,rows);
    return s;
  };
  const measure = async (name,s)=>{
    const {x,y,width,height} = s.avatar;
    const clip = {x:Math.floor(x),y:Math.floor(y),width:Math.ceil(width),height:Math.ceil(height)};
    const shot = async suffix=>(await page.screenshot({clip,scale:'css',path:write(name+suffix)})).toString('base64');
    const original = await shot('');
    const hidden = await page.evaluate(()=>document.querySelector('.pa-avatar').style.visibility);
    let control;
    try {
      await page.evaluate(()=>document.querySelector('.pa-avatar').style.visibility='hidden');
      control = await shot('-hidden');
    } finally {
      await page.evaluate(v=>document.querySelector('.pa-avatar').style.visibility=v,hidden);
    }
    const restored = await shot('-restored');
    const r = await page.evaluate(compare,[original,control,restored]);
    report.pixels.push({name,...r});
    assert.ok(r.changed > r.width*r.height*.05 && r.rows > r.height*.4,name+' boss not painted');
    assert.ok(r.drift < r.changed*.1,name+' background drift');
  };
  try {
    await page.addInitScript(setup);
    await page.goto(pathToFileURL(file).href);
    await tap('.menu-item.people');
    await tap('[data-action=mode]');
    report.fullscreen = await page.evaluate(()=>!!document.fullscreenEnabled);
    if (report.fullscreen) {
      await tap('[data-action=fullscreen]');
      await page.waitForFunction(()=>document.fullscreenElement===document.documentElement);
    }
    await tap('[data-action=switch]');
    await page.evaluate(()=>{
      input.length=0;
      // Stop only the decorative shimmer and distant stars for pixel comparisons.
      for (const e of document.querySelectorAll('.pa-sparks,.pa-pulse'))
        for (const a of e.getAnimations()) a.pause();
    });
    await tick(0);
    const start = await frame('start');
    await tick(1500);
    const patrol = await frame('patrol');
    assert.ok(Math.abs(patrol.avatar.x-start.avatar.x)>40);
    await measure('patrol',patrol);
    await tick(7490);
    const before = await resize('one-row',321,399,0,59,34,1);
    const frozen = await resize('two-rows',321,400,0,59,34,2);
    for (const s of [before,frozen]) {
      assert.equal(s.warning,'冰晶风暴');
      assert.deepEqual(s.seats.map(p=>p.hp),[180,162,180,180]);
      assert.ok(s.seats.every(p=>p.targeted));
    }
    await measure('charge',frozen);
    await page.screenshot({path:write('compact')});
    const session = engine==='chromium'?await page.context().newCDPSession(page):null;
    const send = (type,touchPoints=[])=>session.send('Input.dispatchTouchEvent',{type,touchPoints});
    const press = async (s,choices)=>{
      const points = choices.map(([seat,choice,side],i)=>({id:i+1,...s.seats[seat].points[choice][side]}));
      if (session) await send('touchStart',points);
      else for (const point of points) await page.touchscreen.tap(point.x,point.y);
    };
    // Two fingers hit the same answer from opposite sides of P1.
    // P2 and P4 answer incorrectly. P3 is independent of both.
    const first = [[0,1,0],[0,1,1],[1,0,3],[2,1,2],[3,2,0]];
    await press(frozen,first);
    const hit = await frame('five-press');
    assert.deepEqual(hit.seats.map(p=>p.wrong),[-1,0,-1,2]);
    assert.ok(hit.seats.every(p=>p.correct===1 && p.locked===3));
    const wide = await resize('landscape',844,390,47,0,21,1);
    assert.deepEqual(wide.seats.map(p=>p.prompt),hit.seats.map(p=>p.prompt));
    if (session) await send('touchCancel');
    await tick(480);
    const split = await frame('split');
    assert.deepEqual(split.seats.map(p=>p.locked),[0,3,0,3]);
    assert.equal(split.boss,3600-92*2);
    assert.deepEqual(split.seats.map(p=>p.score),[602,0,602,0]);
    const second = [[2,1,3],[0,1,1]];
    await press(split,second);
    if (session) await send('touchEnd');
    await tick(500);
    const ready = await frame('pre-impact');
    assert.equal(ready.boss,3600-(92+104)*2);
    assert.deepEqual(ready.seats.map(p=>p.score),[726,0,726,0]);
    assert.ok(ready.seats.every(p=>!p.locked && !p.targeted));
    await tick(60);
    const impact = await frame('impact');
    assert.equal(impact.warning,'');
    assert.deepEqual(ready.seats.map((p,i)=>p.hp-impact.seats[i].hp),[24,24,24,24]);
    const events = report.events = await page.evaluate(()=>input);
    const downs = events.filter(e=>e.type==='pointerdown');
    assert.equal(events.length,14);
    assert.ok(events.every(e=>e.trusted));
    assert.deepEqual(downs.map(e=>[+e.seat,+e.choice]),first.concat(second).map(([p,c])=>[p,c]));
    if (session) {
      assert.ok(events.slice(0,5).every(e=>e.type==='pointerdown'));
      const ids = events.slice(0,5).map(e=>e.id);
      assert.equal(new Set(ids).size,5);
      assert.deepEqual(events.filter(e=>e.type==='pointercancel').map(e=>e.id).sort(),ids.sort());
    } else assert.equal(events.filter(e=>e.type==='pointerup').length,7);
    await tap('[data-action=home]');
    await page.waitForFunction(()=>!document.fullscreenElement);
    await page.locator('.menu-item.people').waitFor();
    assert.equal(hash(file),sha);
    assert.equal(hash(entry),sha);
    assert.deepEqual(report.errors,[]);
    report.passed = true;
    console.log(engine,'PASS',downs.length,'trusted downs',report.pixels);
  } catch (e) {
    report.errors.push(e.message);
    await page.screenshot({path:write('failure')}).catch(()=>{});
    throw e;
  } finally {
    fs.writeFileSync(path.join(out,engine+'.json'),JSON.stringify(report,null,2)+'\n');
    await browser.close();
  }
}

(async()=>{
  for (const engine of ['chromium','webkit']) {
    try { await run(engine); }
    catch(e) {console.error(engine,e);process.exitCode=1}
  }
})();
