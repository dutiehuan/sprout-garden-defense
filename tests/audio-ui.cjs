// node tests/audio-ui.cjs [entry.html] [output directory under .build]
// Use the Playwright environment in mobile/README.md. Requires Web Audio in Edge.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto'),{chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),build=path.join(root,'.build');
const source=fs.readFileSync(process.argv[2]||path.join(root,'萌芽保卫战.html'),'utf8');
const out=path.resolve(process.argv[3]||path.join(build,'audio-ui'));
assert.ok(out.startsWith(build+path.sep),'audio report must stay under .build');
fs.mkdirSync(out,{recursive:true});

// Attach two silent analyser branches after the actual volume controls. The
// game's mixer, gesture handlers, battle clock and sound generation stay live.
function fixtures(){
 let previous;
 // A correct mode and a non-silent meter would also pass if an old loop kept
 // playing behind the new one. Observe the actual sources until they end.
 const setScene=musicScene,loops=new Set();
 musicScene=function(mode,options){
  setScene(mode,options);
  const source=audioState?.track?.source;
  if(!source||loops.has(source))return;
  loops.add(source);
  source.addEventListener('ended',()=>loops.delete(source),{once:true});
 };
 function meter(bus){
  const {ctx}=audioState,analyser=ctx.createAnalyser(),silent=ctx.createGain();
  analyser.fftSize=4096;
  silent.gain.value=0;
  bus.connect(analyser);analyser.connect(silent);silent.connect(ctx.destination);
  const samples=new Float32Array(analyser.fftSize);
  return ()=>{
   analyser.getFloatTimeDomainData(samples);
   let peak=0;
   for(const value of samples)peak=Math.max(peak,Math.abs(value));
   return peak;
  };
 }
 let music,sfx;
 window.audioProbe={
  attach(){music=meter(audioState.musicOut);sfx=meter(audioState.out)},
  failAllocation(method){
   const {ctx}=audioState,original=ctx[method];
   window.failedDevice=ctx;
   ctx[method]=function(){
    this[method]=original;
    window.allocationFailed=true;
    throw new DOMException('Simulated allocation failure','NotSupportedError');
   };
  },
  async interrupt(){
   // Freeze the native audio clock without dispatching any page events.
   sound('warning');sound('hit');
   const scheduled=audioState.effects.size;
   await audioState.ctx.suspend();
   return scheduled;
  },
  resume(){return audioState.ctx.resume()},
  recovering(){return !!audioState.recovery},
  declineOnce(){
   const {ctx}=audioState;
   ctx.resume=()=>{
    delete ctx.resume;
    return Promise.reject(new DOMException('device still switching','InvalidStateError'));
   };
  },
  armNativeRejection(){
   const {ctx}=audioState;
   let checkpoint=false;
   ctx.resume=()=>{
    queueMicrotask(()=>{checkpoint=true});
    return Promise.reject(new DOMException('Requires touchend','NotAllowedError'));
   };
   document.addEventListener('pointerdown',event=>{
    delete ctx.resume;
    window.nativeAudioEvent={trusted:event.isTrusted,checkpoint};
    sound('correct');
   },{capture:true,once:true});
  },
  async earlyRejection(){
   // Simulate a WebView that refuses pointerdown, then unlock the native
   // graph on touchend after its rejection callback has already run.
   const {ctx}=audioState;
   ctx.resume=()=>Promise.reject(new DOMException('Requires touchend','NotAllowedError'));
   try{
    window.addEventListener('pointerdown',()=>sound('correct'),{once:true});
    window.dispatchEvent(new Event('pointerdown'));
    await Promise.resolve();
    sound('hit');
   }finally{
    delete ctx.resume;
   }
   window.dispatchEvent(new Event('touchend'));
  },
  async touchSequence(earlyRecovery=false,age=149){
   // Only the queued cue uses wall time. Keep the real audio clock,
   // promises and statechange events, but control the age at resume so
   // scheduling contention cannot turn a fresh cue into an expired one.
   const now=Date.now,start=now();
   let elapsed=0;
   Date.now=()=>start+elapsed;
   try{
    const played=await this.dispatchTouch(earlyRecovery,()=>{
     if(!audioState.pending?.cues.has('coin'))throw Error('pointerdown cue lost before resume');
     elapsed=age;
    });
    return {age,played,wallMs:now()-start};
   }finally{Date.now=now}
  },
  async dispatchTouch(earlyRecovery,beforeResume){
   // Hold a real suspended device until all three capture handlers run.
   // Only pointerdown has a game action. The later events must not erase it.
   const {ctx}=audioState;
   let release;
   const waiting=new Promise(resolve=>{release=resolve});
   ctx.resume=()=>waiting;
   try{
    window.addEventListener('pointerdown',()=>sound('coin'),{once:true});
    window.dispatchEvent(new Event('pointerdown'));
    // The device can report its suspension after the pointer handler has
    // requested a resume, while it still waits for touchend to unlock.
    ctx.dispatchEvent(new Event('statechange'));
    for(const type of ['touchend','click'])window.dispatchEvent(new Event(type));
    beforeResume();
   }finally{
    delete ctx.resume;
   }
   if(earlyRecovery){
    // Resume the device but hold the gesture promises through the running
    // notification. The coin must be scheduled before they settle.
    let timer;
    const notified=new Promise((resolve,reject)=>{
     timer=setTimeout(()=>reject(Error('missing audio recovery notification')),5000);
     ctx.addEventListener('statechange',resolve,{once:true});
    });
    try{
     await Promise.all([ctx.resume(),notified]);
     return audioState.last.coin!==undefined;
    }finally{
     clearTimeout(timer);
     release();
    }
   }
   release(ctx.resume());
   await waiting;
   return audioState.last.coin!==undefined;
  },
  warn(){sound('warning')},
  remember(){previous=audioState.track},
  read(){
   return {panel,phase:game.phase,battleTime:game.time,state:audioState?.ctx.state,mode:audioState?.musicMode,
    loops:[...loops].filter(node=>node.context.state!=='closed').length,
    time:audioState?.ctx.currentTime,correct:audioState?.last.correct,hit:audioState?.last.hit,coin:audioState?.last.coin,sameTrack:audioState?.track===previous,
    ...Object.fromEntries(Object.entries(audioState?.last||{}).filter(([name])=>name.includes(':'))),
    nova:audioState?.last.nova,thunder:audioState?.last.thunder,
    voices:audioState?.effects.size,warning:audioState?.last.warning,click:audioState?.last.click,
    music:music?.(),sfx:sfx?.(),musicGain:audioState?.musicOut.gain.value,sfxGain:audioState?.out.gain.value,
    musicMuted:profile.musicMuted,sfxMuted:profile.sfxMuted,
    musicVolume:profile.musicVolume,sfxVolume:profile.sfxVolume};
  },
  target(){
   spawn(0,0,midX(4));
   game.plants.find(p=>p.row===0).timer=.01;
  },
  bossAttack(trait){
   const boss=spawn(0,foeStats.findIndex(s=>s.trait===trait&&s.rank==='final'));
   boss.skillTime=foeSigns[boss.t].lead;
  },
  fireAttack(){
   const boss=spawn(1,9);
   put(3,1,6,false);
   hurt(boss,boss.maxHp/2);
  },
  finish(win){finishGame(win)}
 };
}
const bootstrap='reset(profile.last,profile.deck);',arena='const initial=battle.start();';
for(const marker of [bootstrap,arena])assert.equal(source.split(marker).length,2,'unexpected game bootstrap');
const html=source.replace(bootstrap,()=>'('+fixtures.toString()+')();'+bootstrap)
 .replace(arena,'window.arenaAnswer=()=>battle.getState().players[0].question.answer;'+arena);

async function run(){
 const report={sourceSha256:createHash('sha256').update(source).digest('hex'),errors:[],samples:{}};
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
  const portrait={width:390,height:844},landscape={width:844,height:390};
  const page=await browser.newPage({viewport:landscape,hasTouch:true,isMobile:true,serviceWorkers:'block'});
  page.setDefaultTimeout(7000);
  page.on('pageerror',error=>report.errors.push(error.message));
  const url='https://game.invalid/';
  await page.route('**/*',route=>route.request().url()===url
   ?route.fulfill({contentType:'text/html; charset=utf-8',body:html}):route.abort());
  await page.addInitScript(()=>{
   if(!localStorage.getItem('sprout.garden.v2'))localStorage.setItem('sprout.garden.v2',JSON.stringify({best:[3]}));
  });
  await page.goto(url);
  const tap=selector=>page.locator(selector).tap();
  const menu=title=>page.locator('.menu-item').filter({hasText:title}).tap();
  const enterArena=async()=>{
   await menu('多人防御战');
   await tap('[data-boss="7"]');
   await tap('[data-start-boss]');
   await page.evaluate(require('./people-deploy.cjs'));
  };
  const toggle=(setting,off)=>page.locator('[data-setting="'+setting+'"]').filter({hasText:off?'静音':'开启'}).tap();
  const read=()=>page.evaluate(()=>audioProbe.read());
  const sample=async name=>report.samples[name]=await read();
  async function listen(){
   assert.equal((await read()).state,undefined,'audio should wait for a gesture');
   await tap('.menu-stage');
   await page.waitForFunction(()=>audioProbe.read().state==='running');
   await page.evaluate(()=>audioProbe.attach());
  }
  async function playing(name,mode,after=0){
   await page.waitForFunction(([mode,after])=>{
    const s=audioProbe.read();
    return s.state==='running'&&s.mode===mode&&s.time>after&&s.music>.005&&s.loops===1;
   },[mode,after]);
   return sample(name);
  }
  async function rotate(name,size,mode){
   await page.evaluate(()=>audioProbe.remember());
   const before=await read();
   await page.setViewportSize(size);
   await page.waitForFunction(({width,height})=>innerWidth===width&&innerHeight===height,size);
   assert.ok((await playing(name,mode,before.time+.15)).sameTrack,'rotation restarted the music');
  }
  async function impact(name,trigger,cue='hit',samples=report.samples){
   // Capture the short transient in the renderer, before a later frame can replace it.
   const previous=(await read())[cue]??-1;
   await trigger();
   const hit=await page.waitForFunction(([previous,cue])=>{
    const s=audioProbe.read();
    return s[cue]>previous&&s.time>s[cue]+.015&&s.sfx>.01?s:false;
   },[previous,cue],{polling:10});
   samples[name]=await hit.jsonValue();
   assert.equal(samples[name].mode,'battle');
  }
  async function skill(name,trigger,voice,suffix=''){
   const key=phase=>voice+':'+phase+suffix;
   const previous=(await read())[key('charge')]??-1;
   await impact(name,trigger,key('hit'));
   const state=report.samples[name];
   assert.ok(previous<state[key('charge')]&&state[key('charge')]<state[key('release')]&&
    state[key('release')]<state[key('hit')],name+' must have separate charge, release and impact');
  }

  await listen();
  await playing('firstGesture','menu');
  await page.evaluate(()=>audioProbe.remember());
  await page.evaluate(()=>audioProbe.interrupt());
  await page.waitForFunction(()=>audioProbe.read().state==='suspended'&&audioProbe.read().voices===0);
  report.touchTiming=await page.evaluate(()=>audioProbe.touchSequence());
  assert.ok(report.touchTiming.played,'touchend or click lost the pointerdown sound');
  await page.waitForFunction(()=>{
   const s=audioProbe.read();
   return s.state==='running'&&s.time>s.coin+.015&&s.sfx>.005;
  },null,{polling:10});
  assert.ok((await sample('touchRecovery')).sameTrack);
  await page.evaluate(()=>audioProbe.interrupt());
  await page.waitForFunction(()=>audioProbe.read().state==='suspended'&&audioProbe.read().voices===0);
  report.earlyTiming=await page.evaluate(()=>audioProbe.touchSequence(true));
  assert.ok(report.earlyTiming.played,'running device waited for delayed resume promises');
  const early=await page.waitForFunction(()=>{
   const s=audioProbe.read();
   return s.state==='running'&&s.time>s.coin+.015&&s.sfx>.005&&s.sameTrack&&s.loops===1?s:false;
  },null,{polling:10});
  report.earlyRecovery=await early.jsonValue();
  await page.evaluate(()=>audioProbe.interrupt());
  await page.waitForFunction(()=>audioProbe.read().state==='suspended'&&audioProbe.read().voices===0);
  report.expiredTiming=await page.evaluate(()=>audioProbe.touchSequence(false,150));
  assert.equal(report.expiredTiming.played,false,'expired pointerdown sound replayed');
  assert.equal((await read()).voices,0);
  await page.evaluate(()=>audioProbe.interrupt());
  await page.waitForFunction(()=>audioProbe.read().state==='suspended'&&audioProbe.read().voices===0);
  await page.evaluate(()=>audioProbe.earlyRejection());
  const recovered=await page.waitForFunction(()=>{
   const s=audioProbe.read();
   return s.state==='running'&&s.time>s.correct+.015&&s.sfx>.005&&s.sameTrack&&s.loops===1?s:false;
  },null,{polling:10});
  report.touchAfterRejection=await recovered.jsonValue();
  assert.equal(report.touchAfterRejection.hit,undefined);
  assert.equal(report.touchAfterRejection.warning,undefined);
  // Unlike dispatchEvent above, a browser touch can run the rejection
  // callback before the next listener handles the answer.
  await page.evaluate(()=>audioProbe.interrupt());
  await page.waitForFunction(()=>audioProbe.read().state==='suspended'&&audioProbe.read().voices===0);
  await page.evaluate(()=>audioProbe.armNativeRejection());
  await page.touchscreen.tap(2,2);
  const native=await page.waitForFunction(()=>{
   const s=audioProbe.read();
   return s.state==='running'&&s.time>s.correct+.015&&s.sfx>.005&&s.sameTrack&&s.loops===1?
    {...s,...window.nativeAudioEvent}:false;
  },null,{polling:10});
  report.nativeTouchRecovery=await native.jsonValue();
  assert.equal(report.nativeTouchRecovery.trusted,true);
  assert.equal(report.nativeTouchRecovery.warning,undefined);
  assert.equal(report.nativeTouchRecovery.hit,undefined);
  await rotate('menuPortrait',portrait,'menu');
  await menu('设置');
  const volume=key=>page.locator('input[data-audio-volume="'+key+'Volume"]');
  async function checkVolumes(){
   const state=await read();
   for(const key of ['music','sfx']){
    const saved=state[key+'Volume'];
    assert.equal(Number(await volume(key).inputValue()),saved,key+' slider disagrees with saved volume');
    assert.equal(await volume(key).evaluate(el=>el.nextElementSibling.value),Math.round(saved*100)+'%');
   }
  }
  await checkVolumes();
  await toggle('musicMuted',true);
  await page.waitForFunction(()=>audioProbe.read().music===0&&audioProbe.read().sfx===0);
  await volume('sfx').press('ArrowRight');
  await page.waitForFunction(()=>audioProbe.read().sfx>.005);
  assert.equal((await sample('sfxOnly')).music,0);
  await toggle('musicMuted',false);
  await toggle('sfxMuted',true);
  await volume('music').press('ArrowRight');
  await page.waitForFunction(()=>audioProbe.read().sfx===0&&audioProbe.read().music>.005);
  const settings=await sample('musicOnly');
  assert.ok(settings.musicMuted===false&&settings.sfxMuted);
  await page.reload();
  await listen();
  const restored=await playing('reloaded','menu');
  assert.ok(!restored.musicMuted&&restored.sfxMuted);
  assert.equal(restored.sfxGain,0);
  for(const key of ['musicVolume','sfxVolume']){
   assert.equal(restored[key],settings[key]);
   assert.ok(restored[key]>report.samples.firstGesture[key]);
  }
  assert.ok(Math.abs(restored.musicGain-restored.musicVolume)<.001);
  await menu('设置');
  await checkVolumes();
  await toggle('sfxMuted',false);
  await tap('.close');
  await enterArena();
  // Allow the old theme to finish its crossfade before checking the new bus.
  const arenaMusic=await playing('arena','battle',(await read()).time+.5);
  assert.ok(Math.abs(arenaMusic.sfxGain-restored.sfxVolume)<.001);
  await rotate('arenaLandscape',landscape,'battle');
  await skill('arenaIce',async()=>{
   await tap('[data-skill="0"]');
   await tap('[data-plant="0"]');
  },'plant:2');
  await skill('arenaOrb',async()=>{},'boss:orb',':7');
  const answer=await page.evaluate(()=>window.arenaAnswer());
  await impact('arenaHit',()=>tap('[data-player="0"][data-choice="'+answer+'"]'));
  await page.evaluate(()=>window.dispatchEvent(new Event('pagehide')));
  await page.waitForFunction(()=>audioProbe.read().state==='suspended');
  const paused=await sample('suspended');
  // Simulate an audio device recovering independently of page visibility.
  await page.evaluate(()=>audioProbe.resume());
  await page.waitForFunction(()=>audioProbe.read().state==='suspended');
  assert.ok((await sample('hiddenDeviceRecovery')).sameTrack);
  await page.evaluate(()=>window.dispatchEvent(new Event('pageshow')));
  assert.ok((await playing('resumed','battle',paused.time+.15)).sameTrack);
  assert.equal(await page.locator('.pd-intermission').count(),1);
  await tap('[data-action=resume]');
  // The battle loop continues when switching seats. The two-part warning
  // belongs to the previous boss and must not play over the fresh round.
  await page.evaluate(()=>audioProbe.warn());
  await tap('[data-action=mode]');
  assert.ok(Number.isFinite((await read()).warning));
  await tap('[data-action=switch]');
  await page.evaluate(require('./people-deploy.cjs'));
  assert.equal(await page.locator('.people-player-zone').count(),4);
  const four=await playing('fourPlayers','battle',(await read()).time+.25);
  assert.ok(four.sameTrack);
  assert.equal(four.warning,undefined);
  assert.equal(four.sfx,0,'a previous boss warning is playing over the new round');
  // Use live answers and the arena's own projectile clock. An answer chime
  // or a launch sound alone cannot satisfy the expected impact cue.
  report.combo={};
  for(const [i,cue] of ['hit','hit','nova','hit','thunder'].entries()){
   await page.locator('.people-choice[data-player="0"]:not([aria-disabled])').first().waitFor();
   const choice=await page.evaluate(()=>window.arenaAnswer());
   await impact('strike'+(i+1),()=>tap('.people-choice[data-player="0"][data-choice="'+choice+'"]'),cue,report.combo);
   const strike=report.combo['strike'+(i+1)];
   assert.equal(strike.nova!==undefined,i>=2);
   assert.equal(strike.thunder!==undefined,i===4);
   assert.ok(strike.sameTrack&&strike.loops===1);
  }
  await tap('[data-action=home]');
  await playing('backHome','menu',(await read()).time+.5);

  await page.evaluate(()=>audioProbe.remember());
  await menu('开始游戏');await tap('.waypoint.current');await tap('[data-deploy]');
  assert.ok((await playing('deployment','menu')).sameTrack,'deployment restarted the menu theme');
  // A gesture resumes a frozen device asynchronously. Its own feedback
  // must survive even when the handler runs before the audio clock restarts.
  await page.evaluate(()=>audioProbe.interrupt());
  await page.waitForFunction(()=>audioProbe.read().state==='suspended'&&audioProbe.read().voices===0);
  await page.keyboard.press('f');
  await page.waitForFunction(()=>{
   const s=audioProbe.read();
   return s.state==='running'&&s.time>s.click+.01&&s.sfx>.005;
  },null,{polling:10});
  assert.ok((await sample('gestureRecovery')).sameTrack);
  await page.keyboard.press('f');
  await page.keyboard.press('Space');
  assert.ok(!(await playing('adventureStart','battle',(await read()).time+.5)).sameTrack);
  await impact('adventureHit',()=>page.evaluate(()=>audioProbe.target()));
  await skill('bossWave',()=>page.evaluate(()=>audioProbe.bossAttack('wave')),'foe:15');
  await rotate('adventurePortrait',portrait,'battle');
  await skill('bossNova',()=>page.evaluate(()=>audioProbe.bossAttack('nova')),'foe:49');
  await skill('bossFire',()=>page.evaluate(()=>audioProbe.fireAttack()),'foe:9');
  await page.keyboard.press('m');
  await page.waitForFunction(()=>audioProbe.read().music===0&&audioProbe.read().sfx===0);
  await sample('muted');
  await page.keyboard.press('m');await playing('unmuted','battle');

  // Return to the title via the game's pause menu, then load that same save.
  await page.keyboard.press('p');
  await page.getByRole('button',{name:'主菜单',exact:true}).tap();
  await playing('savedMenu','menu',(await read()).time+.5);
  await menu('继续');
  assert.equal((await playing('restoredPause','battle',(await read()).time+.5)).panel,'pause');
  await page.evaluate(()=>audioProbe.remember());
  assert.ok(await page.evaluate(()=>audioProbe.interrupt())>=5);
  await page.waitForFunction(()=>audioProbe.read().state==='suspended');
  const suspended=await sample('visibleInterruption');
  await page.waitForFunction(()=>audioProbe.read().voices===0&&audioProbe.read().hit===undefined);
  await page.evaluate(()=>audioProbe.resume());
  const resumed=await playing('visibleRecovery','battle',suspended.time+.4);
  assert.ok(resumed.sameTrack);
  assert.equal(resumed.sfx,0,'a queued warning played after an audio-only interruption');
  await page.getByRole('button',{name:'继续游戏',exact:true}).tap();
  const continued=await playing('continuedBattle','battle');
  assert.ok(continued.phase==='play'&&!continued.panel&&continued.sameTrack);

  const button=name=>page.getByRole('button',{name,exact:true}).tap();
  async function replay(){
   await tap('[data-deploy]');
   await page.keyboard.press('Space');
  }
  // Inspecting the map during a live round keeps the battle track. Selecting
  // a fresh deck or leaving a silent result screen starts the menu theme.
  await page.keyboard.press('p');
  await button('冒险地图');
  assert.ok((await playing('pausedMap','battle')).sameTrack);
  await tap('.close');
  await button('重新开始');
  const restart=await playing('restart','menu');
  assert.equal(restart.panel,'lineup');
  await page.evaluate(()=>audioProbe.remember());
  await button('地图');await tap('.waypoint.current');
  assert.equal(await page.locator('h1').innerText(),'重新布置花园');
  for(const key of ['p','Space','r']){
   await page.keyboard.press(key);
   const state=await playing('confirm-'+key,'menu');
   assert.equal(state.panel,'confirm',key+' bypassed the confirmation');
   assert.ok(state.sameTrack);
   assert.equal(state.battleTime,restart.battleTime);
  }
  await page.keyboard.press('Escape');
  await page.waitForFunction(()=>audioProbe.read().panel==='map');
  await tap('.close');
  assert.equal((await read()).panel,'lineup');
  await replay();
  await playing('restarted','battle');
  await page.evaluate(()=>audioProbe.finish(false));
  async function silentResult(name){
   await page.waitForFunction(()=>audioProbe.read().loops===0&&audioProbe.read().music===0);
   const s=await sample(name);
   assert.equal(s.mode,null);assert.equal(s.panel,'result');
  }
  await silentResult('loss');
  await button('冒险地图');
  await playing('resultMap','menu');
  await tap('.close');
  await silentResult('backToResult');
  for(const outcome of ['loss','win']){
   await button('再试一次');
   assert.equal((await playing(outcome+'Retry','menu')).panel,'lineup');
   if(outcome==='loss'){
    await replay();await playing('retryBattle','battle');
    await page.evaluate(()=>audioProbe.finish(true));
    await silentResult('victory');
   }
  }

  // A quick restart must not mix the remaining defeat notes with the menu loop.
  await replay();await playing('quickRetryBattle','battle');
  await page.evaluate(()=>audioProbe.finish(false));
  await page.keyboard.press('r');
  const retry=await playing('quickRetry','menu',(await read()).time+.4);
  assert.equal(retry.panel,'lineup');
  assert.equal(retry.sfx,0,'result notes are still playing over the menu');

  // A missing click oscillator or battle score must not strand the player
  // between the menu and the arena. Keep working audio or reopen on input.
  for(const method of ['createOscillator','createBuffer']){
   await page.reload();await listen();
   await page.waitForFunction(()=>audioProbe.read().time>.15);
   await page.evaluate(method=>audioProbe.failAllocation(method),method);
   await enterArena();
   assert.ok(await page.evaluate(()=>window.allocationFailed),method);
   assert.equal(await page.locator('.people-player-zone').count(),2);
   if(method==='createBuffer'){
    await page.waitForFunction(()=>failedDevice.state==='closed');
    assert.equal((await read()).state,undefined);
    await page.keyboard.press('x');
    await page.evaluate(()=>audioProbe.attach());
   }else assert.equal(await page.evaluate(()=>failedDevice.state),'running');
   await playing('recovered-'+method,'battle',(await read()).time+.5);
   await tap('[data-action=home]');
  }

  // Simulate a normal tab where browser policy refuses window.close().
  await page.addInitScript(()=>{
   const Context=window.AudioContext;
   window.AudioContext=function(){
    window.AudioContext=Context;
    throw new DOMException('Simulated transient device failure','NotSupportedError');
   };
  });
  await page.reload();
  await page.keyboard.press('x');
  await listen();await playing('beforeQuit','menu');
  await page.evaluate(()=>{window.close=()=>{window.closeRequested=true}});
  await menu('退出');await page.getByRole('button',{name:'确认退出'}).tap();
  assert.ok(await page.evaluate(()=>window.closeRequested));
  assert.equal(await page.locator('h1').innerText(),'已结束本次游戏');
  await page.waitForFunction(()=>audioProbe.read().music===0&&audioProbe.read().sfx===0);
  await page.waitForFunction(()=>audioProbe.read().loops===0);
  assert.equal((await sample('quit')).mode,null,'game over should stop the looping menu theme');
  await page.getByRole('button',{name:'返回主菜单'}).tap();
  await playing('quitToHome','menu');
  // Simulate only the shell's notification. Edge runs the real device,
  // clock, music and effects. Keep the HTML document visible throughout.
  await page.addInitScript(()=>{
   window.Capacitor={Plugins:{App:{addListener(type,fn){
    if(type==='appStateChange')window.setActive=isActive=>fn({isActive});
   }}}};
   Object.defineProperty(navigator,'audioSession',{value:new EventTarget()});
  });
  await page.reload();
  // The transient creation failure above also runs on this new load.
  await page.keyboard.press('x');
  await listen();
  await playing('shellMenu','menu');
  await page.evaluate(()=>{audioProbe.remember();audioProbe.warn();window.setActive(false)});
  await page.waitForFunction(()=>audioProbe.read().state==='suspended');
  const away=await sample('shellAway');
  assert.equal(away.voices,0);
  await page.evaluate(()=>{audioProbe.declineOnce();window.setActive(true)});
  const back=await playing('shellRetry','menu',away.time+.2);
  assert.ok(back.sameTrack&&back.sfx===0);
  await page.evaluate(()=>{window.setActive(true);audioProbe.warn()});
  await page.waitForFunction(()=>audioProbe.read().sfx>.01);
  const shellEffect=await sample('shellEffect');
  assert.ok(shellEffect.sameTrack&&shellEffect.loops===1&&shellEffect.music>.005);
  // Simulate an interruption that outlasts every timer. Web Audio really
  // resumes, but the shell and the session send no more notifications.
  await page.evaluate(()=>{
   window.setActive(false);
   navigator.audioSession.state='interrupted';
   window.setActive(true);
  });
  await page.waitForFunction(()=>!audioProbe.recovering()&&audioProbe.read().state==='suspended');
  const delayed=await sample('shellInterrupted');
  assert.equal(delayed.voices,0);
  await page.evaluate(()=>{
   navigator.audioSession.state='active';
   return audioProbe.resume();
  });
  const deviceOnly=await playing('shellDeviceOnly','menu',delayed.time+.2);
  assert.ok(deviceOnly.sameTrack&&deviceOnly.sfx===0);
  // No shell or page event follows a late device suspension. Let the
  // browser deliver statechange, then measure the original loop without
  // calling resume or sending a new input.
  await page.waitForFunction(()=>!audioProbe.recovering());
  await page.evaluate(()=>audioProbe.interrupt());
  const late=await sample('shellLateSuspension');
  assert.equal(late.state,'suspended');
  const automatic=await playing('shellLateRecovery','menu',late.time+.2);
  assert.ok(automatic.sameTrack&&automatic.sfx===0&&automatic.voices===0);
  await enterArena();
  await playing('shellBattle','battle',(await read()).time+.5);
  await page.evaluate(()=>{audioProbe.remember();window.setActive(false)});
  await page.waitForFunction(()=>audioProbe.read().state==='suspended');
  const silent=await sample('shellBattleAway');
  assert.equal(silent.voices,0);
  await page.evaluate(()=>{audioProbe.declineOnce();window.setActive(true)});
  const returned=await playing('shellBattleRetry','battle',silent.time+.2);
  assert.ok(returned.sameTrack&&returned.sfx===0);
  assert.equal(await page.locator('.pd-intermission').count(),1);
  await tap('[data-action=resume]');
  const choice=await page.evaluate(()=>window.arenaAnswer());
  await impact('shellHit',()=>tap('[data-player="0"][data-choice="'+choice+'"]'));
  assert.deepEqual(report.errors,[]);
  report.passed=true;
  console.log('Audio UI passed, '+Object.keys(report.samples).length+' samples');
 }finally{
  await browser.close();
  fs.writeFileSync(path.join(out,'audio-ui.json'),JSON.stringify(report,null,2)+'\n');
 }
}
run().catch(error=>{console.error(error);process.exitCode=1});
