// NODE_PATH=.build/webkit-check/node_modules node tests/plant-interruption.cjs <entry.html> <directory under .build>
// Keep the game's sound -> engine -> mixer path intact. Simulate the device
// clock and shell notifications, record native OfflineAudioContext samples.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto'),{chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),[entry,dir]=process.argv.slice(2);
const out=path.resolve(dir);
assert.ok(out.startsWith(path.join(root,'.build')+path.sep));
const bytes=fs.readFileSync(entry),source=bytes.toString('utf8');
const sha256=b=>createHash('sha256').update(b).digest('hex');
const marker='reset(profile.last,profile.deck);';
assert.equal(source.split(marker).length,2,'unexpected bootstrap');
fs.mkdirSync(out,{recursive:true});

function fixture(){
 const check=(ok,msg)=>{if(!ok)throw Error(msg)};
 const phases=['charge','release','hit'];
 window.checkCasts=()=>{
  const saved={game,speed,sound},casts=[];
  let frame,events;
  // Before audio unlock, observe combat events without triggering a device.
  sound=name=>{
   if(name.startsWith('plant:'))events.push([frame,name]);
   saved.sound(name);
  };
  try{
   for(const seed of seeds)for(const multiplier of [1,2]){
    speed=multiplier;
    const release=Math.ceil((.8-seed.signature.duration)*60*speed-1e-8);
    for(const mode of ['manual','automatic','cancelEarly','cancelLate']){
     game={...saved.game,phase:'play',plants:[],foes:[],fx:[],ticket:1,cd:seeds.map(()=>1)};
     const p=put(seed.id,2,3,false);
     p.hp=Math.max(1,p.hp-60);
     spawn(2,49,midX(4)).speed=0;
     events=[];frame=0;
     if(mode==='automatic'){
      p.roll=0;
      skillStep(p,1/60,()=>0);
     }else targetSkill(p);
     for(frame=1;frame<=48*speed;frame++){
      if(frame===release+(mode==='cancelEarly'?0:1)&&mode.startsWith('cancel')){
       check(cancelSkill(),'manual cancellation failed');
      }
      skillStep(p,1/60,()=>1);
     }
     const count=mode==='cancelEarly'?1:mode==='cancelLate'?2:3;
     const expected=[0,release,48*speed].slice(0,count).map((t,i)=>[t,'plant:'+seed.id+':'+phases[i]]);
     const label=[seed.id,speed,mode].join(' ');
     check(JSON.stringify(expected)===JSON.stringify(events),label+' '+JSON.stringify(events));
     check(game.ticket===(mode==='manual'?0:1),label+' ticket');
     casts.push({id:seed.id,speed,mode,frames:events.map(e=>e[0])});
    }
   }
  }finally{game=saved.game;speed=saved.speed;sound=saved.sound}
  return casts;
 };
 window.checkCuts=async({rate,mode,quick})=>{
  // Start each case and fresh trigger on a render block. Leave at least
  // 800 ms per gesture so no ordinary note can bleed into a later sample.
  const span=Math.ceil(.8*rate/128)*128,clock=new OfflineAudioContext(1,span*2*174,rate);
  const ctx={sampleRate:rate,get currentTime(){return clock.currentTime},state:'running',
   destination:clock.destination,
   async suspend(){this.state='suspended'},async resume(){this.state='running'}};
  for(const key of ['createWaveShaper','createBuffer','createBufferSource','createGain','createBiquadFilter','createOscillator'])
   ctx[key]=clock[key].bind(clock);
  window.AudioContext=function(){return ctx};
  engine.audio.configure({musicMuted:true,sfxVolume:1,sfxMuted:false});
  window.dispatchEvent(new Event('pointerdown'));
  check(audioState?.ctx===ctx,'device failed to open');
  const {effects,releases}=audioState;
  let hidden=false,departures=0;
  Object.defineProperty(document,'hidden',{get:()=>hidden,configurable:true});
  window.addEventListener('sproutbackground',()=>departures++);
  const rows=[];
  const position=()=>Math.round(clock.currentTime*rate);
  const wait=async sample=>{
   // Stay inside the intended block despite binary float conversions.
   const stop=clock.suspend((sample-.5)/rate);
   await clock.resume();
   await stop;
   check(position()===sample,'unexpected render boundary '+position()+' vs '+sample);
  };
  const quiet=name=>check(!effects.size&&!releases.size&&!audioState.pending?.cues.size&&
   !audioState.focusCues?.size&&audioState.last[name]===undefined,name+' survived interruption');
  let result;
  for(const seed of seeds)for(const phase of phases){
   const name='plant:'+seed.id+':'+phase,start=rows.length*2*span;
   if(start)await wait(start);
   const old=new Set(effects.keys());
   sound(name);
   const voices=Array.from(effects,([src,v])=>old.has(src)?null:v).filter(Boolean);
   check(voices.length===3&&voices.every(v=>v.name===name),name+' scheduled voices');
   const onsets=voices.map(v=>Math.round((v.start-ctx.currentTime)*1000));
   check(onsets[0]===0&&onsets[1]>0&&onsets[2]>onsets[1],name+' onset order');
   const cut=start+640;
   if(start)await wait(cut);
   else{
    const stopped=clock.suspend((cut-.5)/rate);
    result=clock.startRendering();
    await stopped;
    check(position()===cut,'initial render boundary '+position()+' vs '+cut);
   }
   check(voices.some(v=>v.start>ctx.currentTime),name+' needs a pending pulse');
   if(mode==='background'){
    hidden=true;document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('pagehide'));
    window.appChange({isActive:false});
    check(ctx.state==='suspended'&&departures===rows.length+1,name+' duplicate departure');
   }else engine.audio.configure(mode==='mute'?{sfxMuted:true}:{sfxVolume:0});
   quiet(name);
   sound(name);quiet(name);
   if(!quick)await wait(cut+Math.round(rate*.107/128)*128);
   if(mode==='background'){
    window.dispatchEvent(new Event('pageshow'));
    hidden=false;document.dispatchEvent(new Event('visibilitychange'));
    sound(name);quiet(name);
    check(ctx.state==='suspended',name+' early resume');
    window.appChange({isActive:true});
   }else engine.audio.configure({sfxMuted:false,sfxVolume:1});
   check(ctx.state==='running',name+' did not resume');
   quiet(name);
   await wait(start+span);
   quiet(name);
   sound(name);
   check(effects.size===3&&audioState.last[name]===ctx.currentTime,name+' new gesture lost');
   rows.push({name,onsets});
  }
  await clock.resume();
  const pcm=(await result).getChannelData(0);
  function peak(a,b){
   let max=0;
   for(let i=a;i<b;i++)max=Math.max(max,Math.abs(pcm[i]));
   return max;
  }
  for(const [i,r] of rows.entries()){
   const start=i*2*span;
   r.before=peak(start,start+640);
   r.residual=peak(start+640,start+span);
   r.fresh=peak(start+span,start+2*span);
   check(r.before>.01&&r.fresh>.01&&r.residual===0,JSON.stringify(r));
  }
  check(audioState.plantWaves?.size===58,'unexpected waveform count');
  return {rate,mode,quick,departures,waves:audioState.plantWaves.size,rows};
 };
}

async function run(){
 const html=source.replace(marker,()=>'('+fixture.toString()+')();'+marker);
 const browser=await chromium.launch({channel:'msedge'});
 const report={browser:browser.version(),entry:sha256(bytes),errors:[],groups:[]};
 try{
  const url='https://game.invalid/';
  for(const rate of [44100,48000])for(const mode of ['background','mute','volume'])for(const quick of [true,false]){
   const page=await browser.newPage({viewport:{width:844,height:390},serviceWorkers:'block'});
   page.on('pageerror',e=>report.errors.push(e.message));
   await page.route('**/*',r=>r.request().url()===url?r.fulfill({contentType:'text/html; charset=utf-8',body:html}):r.abort());
   await page.addInitScript(()=>{
    window.Capacitor={Plugins:{App:{addListener(event,fn){if(event==='appStateChange')window.appChange=fn}}}};
   });
   await page.goto(url);
   await page.waitForFunction(()=>typeof window.checkCuts==='function');
   if(!report.casts){
    report.casts=await page.evaluate(()=>window.checkCasts());
    assert.equal(report.casts.length,464);
    console.log('casts',report.casts.length);
   }
   const group=await page.evaluate(opts=>window.checkCuts(opts),{rate,mode,quick});
   assert.equal(group.rows.length,174);
   assert.equal(group.departures,mode==='background'?174:0);
   report.groups.push(group);
   await page.close();
   console.log(rate,mode,quick?'immediate':'delayed',group.rows.length);
  }
  assert.deepEqual(report.errors,[]);
  const all=report.groups.flatMap(r=>r.rows);
  report.summary={cases:all.length,initialVoices:all.length*3,
   departures:report.groups.reduce((n,g)=>n+g.departures,0),
   minBefore:Math.min(...all.map(r=>r.before)),maxResidual:Math.max(...all.map(r=>r.residual)),
   minFresh:Math.min(...all.map(r=>r.fresh))};
  assert.equal(report.summary.cases,2088);
  assert.equal(sha256(fs.readFileSync(entry)),report.entry,'entry changed during test');
  report.passed=true;
  console.log(report.summary);
 }finally{
  fs.writeFileSync(path.join(out,'interruptions.json'),JSON.stringify(report,null,2)+'\n');
  await browser.close();
 }
}
run().catch(err=>{console.error(err);process.exitCode=1});
