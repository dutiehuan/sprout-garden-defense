// Run from the project root with node qa/arena-rotation.cjs [chromium|webkit].
// ARENA_ENTRY selects a different HTML file. Use ARENA_OUTPUT for separate evidence.
// No HTML rewrite. Only the co-op animation callback is stepped. Other layout,
// pointer dispatch, Fullscreen API, DOM and rendering run on the real browser.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {pathToFileURL} = require('node:url');
const {createHash} = require('node:crypto');

const root = path.resolve(__dirname, '..');
const entry = path.resolve(process.env.ARENA_ENTRY || path.join(root, '萌芽保卫战.html'));
const out = path.resolve(process.env.ARENA_OUTPUT || path.join(root, '.build/aster/arena'));
const local = path.join(root, '.build/webkit-check');
if (!process.env.PLAYWRIGHT_BROWSERS_PATH && fs.existsSync(path.join(local, 'browsers'))) {
  process.env.PLAYWRIGHT_BROWSERS_PATH = path.join(local, 'browsers');
}
const playwright = require(require.resolve('playwright', {paths:[root, local]}));
const digest = () => createHash('sha256').update(fs.readFileSync(entry)).digest('hex');
const sha = digest();
fs.mkdirSync(out, {recursive:true});

function controlClock(value) {
  // Pick a fixed permutation of the three answers and one specific boss skill.
  Math.random = () => value;
  const request = window.requestAnimationFrame.bind(window);
  const cancel = window.cancelAnimationFrame.bind(window);
  let now = 1000, next, id = 0;
  window.requestAnimationFrame = callback => {
    if (callback.name !== 'animate') return request(callback);
    if (next) throw Error('More than one co-op animation callback');
    next = callback;
    return --id;
  };
  window.cancelAnimationFrame = key => {
    if (key >= 0) cancel(key);
    else if (key === id) next = undefined;
  };
  window.advanceArena = ms => {
    do {
      if (!next) throw Error('No co-op animation callback');
      const step = Math.min(ms, 100), callback = next;
      next = undefined;
      callback(now += step);
      ms -= step;
    } while (ms > 0);
  };
  window.contacts = [];
  for (const type of ['pointerdown','pointerup','pointercancel']) {
    document.addEventListener(type, e => {
      if (e.pointerType !== 'touch') return;
      const button = e.target.closest?.('.people-choice');
      window.contacts.push({type, id:e.pointerId, trusted:e.isTrusted, seat:button?.dataset.player});
    }, true);
  }
}

function readArena() {
  const root = document.querySelector('.people-defense-screen');
  const box = el => el.getBoundingClientRect();
  const rect = sel => box(root.querySelector(sel));
  const issues = [];
  const inBox = (a,b) => a.left >= b.left - 1 && a.top >= b.top - 1 &&
    a.right <= b.right + 1 && a.bottom <= b.bottom + 1;
  const inset = k => parseFloat(root.style.getPropertyValue('--safe-' + k)) || 0;
  const safe = {left:inset('x'), right:innerWidth-inset('x'), top:inset('top'), bottom:innerHeight-inset('bottom')};
  const upper = rect('.people-boss-zone'), lower = rect('.people-answer-zones');
  const avatar = rect('.pa-avatar'), crystal = rect('.pa-pulse'), hud = rect('.pd-hud');
  const warning = root.querySelector('.pd-warning');
  if (root.clientWidth !== innerWidth || root.clientHeight !== innerHeight || root.scrollWidth>innerWidth+1 ||
      root.scrollHeight > innerHeight + 1 || document.querySelector('dialog').open) issues.push('fullscreen');
  if (upper.top !== 0 || lower.bottom !== innerHeight || Math.abs(upper.bottom-lower.top) > 1 ||
      !inBox(avatar,upper) || !inBox(crystal,avatar) || avatar.height < 1 ||
      avatar.top < hud.bottom-1) issues.push('boss position');
  if (warning.textContent) {
    const r = box(warning);
    if (!inBox(r,upper) || !inBox(r,safe) || r.top < hud.bottom ||
        document.elementFromPoint(r.x+r.width/2,r.y+r.height/2) !== warning) issues.push('warning');
  }
  const zones = [...root.querySelectorAll('.people-player-zone')];
  const players = zones.map((zone,i) => {
    const area = box(zone);
    if (!inBox(area,lower) || !inBox(area,safe)) issues.push('unsafe seat '+i);
    for (const other of zones.slice(0,i)) {
      const r = box(other);
      if (Math.min(area.right,r.right)>Math.max(area.left,r.left) &&
          Math.min(area.bottom,r.bottom)>Math.max(area.top,r.top)) issues.push('overlapping seats '+i);
    }
    const text = sel => zone.querySelector(sel).textContent;
    const buttons = [...zone.querySelectorAll('.people-choice')];
    if (buttons.length!==3) issues.push('missing answers '+i);
    const points = buttons.map(b => {
      const r=box(b), x=r.x+r.width/2, y=r.y+r.height/2;
      if (!inBox(r,area) || r.height < 21.99 || !b.contains(document.elementFromPoint(x,y)))
        issues.push('missed button '+i+'/'+b.dataset.choice);
      return {x,y,id:i+1};
    });
    for (const el of zone.querySelectorAll('h2,.people-choice span,.pd-health b,.pd-score b,.pd-streak b')) {
      const range=document.createRange();
      range.selectNodeContents(el);
      for (const line of range.getClientRects()) if (!inBox(line,area) || !inBox(line,box(el)))
        issues.push('text clipped '+i+'/'+el.parentElement.className);
    }
    return {hp:text('.pd-health b').split(' / ').map(Number), score:+text('.pd-score b'),
      streak:+text('.pd-streak b'), prompt:text('h2'), points,
      right:buttons.findIndex(b=>b.classList.contains('pd-right')),
      wrong:buttons.findIndex(b=>b.classList.contains('pd-wrong')),
      locked:buttons.filter(b=>b.ariaDisabled==='true').length, target:zone.classList.contains('pd-target')};
  });
  const canvas = root.querySelector('.pd-effects');
  const x = crystal.x + crystal.width/2, y = crystal.y + crystal.height/2;
  const alpha = canvas.getContext('2d').getImageData(x*canvas.width/canvas.clientWidth,y*canvas.height/canvas.clientHeight,1,1).data[3];
  return {issues, players, viewport:[innerWidth,innerHeight], boss:+root.querySelector('.pd-vitals b').textContent.split(' / ')[0],
    warning:warning.textContent, alpha, crystalX:x, height:upper.height, avatarHeight:avatar.height,
    fullscreen:!!document.fullscreenElement};
}

async function run(browser, engine, scenario, log) {
  const {rng, answer, skill, damage, count} = scenario;
  const page = await browser.newPage({hasTouch:true,isMobile:true,deviceScaleFactor:2,
    viewport:{width:844,height:390},reducedMotion:'no-preference'});
  log.frames=[];
  log.errors=[];
  page.on('pageerror', e=>log.errors.push(e.message));
  page.setDefaultTimeout(6000);
  await page.context().setOffline(true);
  await page.addInitScript(controlClock,rng);
  const session = engine==='chromium' ? await page.context().newCDPSession(page) : null;
  const tap = name => page.locator('[data-action='+name+']').tap();
  const tick = ms => page.evaluate(ms=>advanceArena(ms),ms);
  const inspect = async (name) => {
    const s = await page.evaluate(readArena);
    const {players,...frame}=s;
    log.frames.push({name, ...frame, players:players.map(({prompt,points,...p})=>p)});
    assert.deepEqual(s.issues,[],name+': '+s.issues.join(', '));
    assert.equal(s.fullscreen,log.fullscreen,name);
    assert.equal(players.length,count);
    assert.equal(new Set(players.map(p=>p.prompt)).size,count,'duplicate visible questions');
    return s;
  };
  const state = s=>s.players.map(({points,...p})=>p);
  const rotate = async (before,name,[width,height,x,t,b])=>{
    await page.setViewportSize({width,height});
    await page.evaluate(async([x,t,b])=>{
      document.querySelector('.people-defense-screen').style.cssText =
        '--safe-x:'+x+'px;--safe-top:'+t+'px;--safe-bottom:'+b+'px';
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    },[x,t,b]);
    const after=await inspect(name);
    assert.deepEqual(after.viewport,[width,height]);
    assert.deepEqual(state(after),state(before),'rotation changed a seat');
    assert.equal(after.boss,before.boss);
    assert.equal(after.warning,before.warning);
    if (after.warning) assert.ok(after.alpha>0,'charge missing after rotation');
    return after;
  };
  const start = async (s,choices)=>{
    const points=choices.flatMap((choice,i)=>choice===null ? [] : [s.players[i].points[choice]]);
    if (session) await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:points});
    else for (const p of points) await page.touchscreen.tap(p.x,p.y);
  };
  const release = async (before,name,fingers=count)=>{
    if (session) {
      const held = await page.evaluate(n=>contacts.slice(-n),fingers);
      assert.equal(new Set(held.map(e=>e.id)).size,fingers);
      assert.ok(held.every(e=>e.type==='pointerdown'),name+' lost a held contact');
      await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      const ended = await page.evaluate(n=>contacts.slice(-n),fingers);
      assert.ok(ended.every(e=>e.type==='pointerup'));
      assert.deepEqual(new Set(ended.map(e=>e.id)),new Set(held.map(e=>e.id)));
    }
    const after=await inspect(name);
    assert.deepEqual(state(after),state(before),'release changed a replacement question');
    return after;
  };
  const checkFeedback = (s,choices)=>{
    s.players.forEach((p,i)=>{
      assert.equal(p.locked,3);
      assert.equal(p.right,answer);
      assert.equal(p.wrong,choices[i]===answer ? -1 : choices[i]);
    });
  };
  try {
    await page.goto(pathToFileURL(entry).href);
    assert.equal(digest(),sha,'HTML changed during the run');
    await page.locator('.menu-item.people').tap();
    await tap('mode');
    log.fullscreen=await page.evaluate(()=>!!document.fullscreenEnabled);
    if(log.fullscreen){
      await tap('fullscreen');
      await page.waitForFunction(()=>!!document.fullscreenElement);
    }
    await tap(count===4?'switch':'resume');
    await page.evaluate(()=>{contacts.length=0});
    await tick(0);
    const first=await inspect('start');
    await tick(1400);
    const moving=await inspect('patrol');
    assert.ok(Math.abs(first.crystalX-moving.crystalX)>40,'no horizontal patrol');
    await tick(7320);
    const windup=await inspect('windup');
    assert.equal(windup.warning,skill);
    assert.deepEqual(windup.players.map(p=>p.hp[0]).sort(),[162,...Array(count-1).fill(180)]);
    assert.ok(windup.players.every(p=>p.target));
    assert.ok(windup.alpha>0);
    const mixed=windup.players.map((p,i)=>(answer+(i%2))%3);
    await start(windup,mixed);
    const firstHit=await inspect('first-press');
    checkFeedback(firstHit,mixed);
    await tick(190);
    const held=await rotate(await inspect('flight'),'portrait',[390,844,0,59,34]);
    if(count===4)await page.screenshot({path:path.join(out,engine+'-'+skill+'-hold.png')});
    await tick(260);
    const unlocked=await inspect('split-lock');
    assert.equal(unlocked.boss,900*count-92*count/2);
    unlocked.players.forEach((p,i)=>{
      assert.equal(p.locked,i%2?3:0);
      assert.equal(p.score,i%2?0:602);
      assert.equal(p.prompt===held.players[i].prompt,!!(i%2));
    });
    await tick(300);
    const descent=await inspect('descent');
    assert.equal(descent.warning,'');
    assert.ok(descent.players.every(p=>!p.locked&&!p.target));
    await release(descent,'release-first');
    const reversed=descent.players.map((p,i)=>(answer+1-i%2)%3);
    await start(descent,reversed);
    const second=await inspect('second-press');
    checkFeedback(second,reversed);
    await rotate(second,'landscape',[844,390,47,0,21]);
    await tick(529);
    const before=await inspect('before-impact');
    assert.equal(before.boss,900*count-92*count);
    assert.ok(before.players.every(p=>p.score===352));
    await tick(41);
    const impact=await inspect('impact');
    impact.players.forEach((p,i)=>assert.deepEqual(p.hp,[before.players[i].hp[0]-damage,before.players[i].hp[1]]));
    await rotate(impact,'rotated-impact',[390,401,0,59,34]);
    if(count===4)await page.screenshot({path:path.join(out,engine+'-'+skill+'-impact.png')});
    await tick(190);
    const ready=await inspect('ready');
    assert.ok(ready.players.every(p=>!p.locked));
    await release(ready,'release-second');
    await start(ready,Array(count).fill(answer));
    const third=await inspect('third-press');
    checkFeedback(third,Array(count).fill(answer));
    await release(third,'release-third');
    await tick(460);
    const final=await rotate(await inspect('last-hit'),'wide',[851,390,47,0,21]);
    assert.equal(final.boss,900*count-(92+98)*count);
    final.players.forEach((p,i)=>{
      assert.equal(p.score,i%2?561:539);
      assert.equal(p.streak,i%2?2:1);
      assert.equal(p.locked,0);
    });
    // First input in the wide viewport. Leave an interior seat untouched
    // across a second rotation, a new question and a three-streak hit.
    const idle=count===4 ? (answer===2 ? 1 : 2) : -1;
    if (count===4) {
      const choices=final.players.map((_,i)=>i===idle ? null : answer);
      await start(final,choices);
      const pressed=await inspect('three-press');
      const checkIdle=s=>assert.deepEqual(state(s)[idle],state(final)[idle],'idle seat changed');
      checkIdle(pressed);
      for(const [i,p] of pressed.players.entries()) if(i!==idle) {
        assert.equal(p.locked,3);
        assert.equal(p.right,answer);
        assert.equal(p.wrong,-1);
      }
      await rotate(pressed,'three-portrait',[393,852,0,59,34]);
      await tick(460);
      const hit=await inspect('three-hit');
      checkIdle(hit);
      let damage=0;
      for(const [i,p] of hit.players.entries()) if(i!==idle) {
        assert.notEqual(p.prompt,final.players[i].prompt);
        assert.equal(p.streak,i%2?3:2);
        assert.equal(p.score,final.players[i].score+(i%2?345:164));
        assert.equal(p.locked,0);
        damage+=i%2?244:104;
      }
      assert.equal(hit.boss,final.boss-damage);
      await release(hit,'three-release',3);
      log.idleSeat=idle+1;
    }
    log.contacts=await page.evaluate(()=>contacts);
    const downs=log.contacts.filter(e=>e.type==='pointerdown');
    const expected=final.players.flatMap((_,i)=>Array(count===4 && i!==idle?4:3).fill(i));
    assert.equal(log.contacts.length,2*expected.length);
    assert.ok(log.contacts.every(e=>e.trusted));
    if (!session) assert.ok(log.contacts.every((e,i)=>e.type===(i%2?'pointerup':'pointerdown')));
    assert.equal(downs.length,expected.length);
    assert.deepEqual(downs.map(e=>+e.seat).sort(),expected);
    await tap('home');
    await page.waitForFunction(()=>!document.fullscreenElement);
    await page.locator('.menu-item.people').waitFor();
    assert.deepEqual(log.errors,[]);
    assert.equal(digest(),sha,'HTML changed during the run');
    log.passed=true;
    console.log(engine,skill,count+'p',log.fullscreen?'fullscreen':'viewport',downs.length,'trusted presses, scores',log.frames.at(-1).players.map(p=>p.score));
  } catch(error) {
    log.errors.push(error.message);
    await page.screenshot({path:path.join(out,engine+'-'+skill+'-failure.png')}).catch(()=>{});
    throw error;
  } finally {await page.close()}
}

function summarize(results) {
  const lines=['# 多人全屏战场旋屏与技能复核','', '网页 SHA-256 `'+sha+'`','',
    '浏览器离线加载未改写的网页，固定随机值与战斗时钟，用视口和安全边距模拟横竖切换。Edge 同时按住各席触点跨越旋屏及换题，WebKit 在同一战斗时刻逐席点按。按下数只计浏览器可信触摸，不代表真机验证。','',
    '每个场景验证巡逻、预警、蓄力、命中、独立锁定与解锁、换题、分数、离场和全屏退出。四人局最后一次仅按三席，检查空席题目、生命、连击与得分不变。位移、头像高度为 CSS 像素，附图可查蓄力与受击时的实际尺寸。','',
    '| 引擎 | 显示 | 人数 | 技能 | 巡逻位移 | 头像高度范围 | 旋屏 | 按下 | 最后空席 | 结果 |',
    '|---|---|---|---|---|---|---|---|---|---|'];
  for (const {engine,version,cases} of results) for (const c of cases) {
    const frames=c.frames;
    const turns=frames.filter((f,i)=>i&&String(f.viewport)!==String(frames[i-1].viewport)).length;
    const heights=frames.map(f=>f.avatarHeight);
    const delta=Math.abs(frames[1]?.crystalX-frames[0]?.crystalX);
    const skill=c.count===4 && c.passed ? '['+c.skill+']('+engine+'-'+c.skill+'-hold.png) [命中]('+engine+'-'+c.skill+'-impact.png)' : c.skill;
    lines.push('| '+['['+engine+' '+version+']('+engine+'.json)',c.fullscreen?'全屏 API':'视口',c.count,skill,
      Number.isFinite(delta)?delta.toFixed(1):'—',heights.length?Math.min(...heights).toFixed(1)+'–'+Math.max(...heights).toFixed(1):'—',
      turns,c.contacts?.filter(e=>e.type==='pointerdown' && e.trusted).length??'—',c.idleSeat?'P'+c.idleSeat:'—',c.passed?'通过':'失败'].join(' | ')+' |');
  }
  const small=new Map();
  for (const {cases} of results) for (const c of cases) for (const f of c.frames) {
    if (f.avatarHeight>=22) continue;
    const key=c.count+' 人 '+f.viewport.join('×');
    small.set(key,Math.min(small.get(key)??Infinity,f.avatarHeight));
  }
  if (small.size) {
    lines.push('','## 紧凑尺寸待复核','',
      '下列场景中首领头像低于本测试的 22 CSS 像素答题按键高度参考线。表内通过仅表示布局和交互断言成立，首领辨识度仍需复核。','');
    for (const [key,height] of small) lines.push('- '+key+' 时首领最小高度为 '+height.toFixed(1)+' CSS 像素。');
  }
  fs.writeFileSync(path.join(out,'summary.md'),lines.join('\n')+'\n');
}

(async()=>{
  const engines=process.argv.length>2?process.argv.slice(2):['chromium','webkit'];
  const results=[];
  for(const engine of engines){
    assert.ok(['chromium','webkit'].includes(engine));
    const browser=await playwright[engine].launch(engine==='chromium'?{channel:'msedge'}:{});
    const result={sha,engine,version:browser.version(),input:engine==='chromium'?'held simultaneous contacts':'separate taps at fixed game time',cases:[]};
    try {
      for(const scenario of [
        {count:4,rng:.1,answer:2,skill:'陨星坠落',damage:30},
        {count:2,rng:.41,answer:1,skill:'冰晶风暴',damage:24},
        {count:4,rng:.83,answer:0,skill:'暗影冲击',damage:27}
      ]){
        const log={...scenario,passed:false};
        result.cases.push(log);
        try {await run(browser,engine,scenario,log)}
        catch(error){console.error(engine,scenario.skill,error.message);process.exitCode=1}
      }
    } finally {
      await browser.close();
      fs.writeFileSync(path.join(out,engine+'.json'),JSON.stringify(result,null,2));
      results.push(result);
      summarize(results);
    }
  }
})().catch(e=>{console.error(e);process.exitCode=1});
