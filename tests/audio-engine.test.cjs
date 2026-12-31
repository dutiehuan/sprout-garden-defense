'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=['foe-skill-sound','audio'].map(n=>fs.readFileSync(path.join(__dirname,'../src/'+n+'.js'),'utf8')).join('\n');

// Record scheduling on a controllable audio clock. Music still generates real PCM.
function engine(available=true,environment={},timer=setTimeout){
 const window=new EventTarget(),document=new EventTarget(),contexts=[];
 Object.assign(window,environment);
 const param=()=>({
  value:1,events:[],
  setValueAtTime(value,time){this.events.push(['set',value,time]);this.value=value},
  cancelScheduledValues(now){this.events=this.events.filter(e=>e[2]<now)},
  linearRampToValueAtTime(value,time){this.events.push(['linear',value,time]);this.value=value},
  exponentialRampToValueAtTime(value,time){this.events.push(['exp',value,time]);this.value=value}
 });
 class Context extends EventTarget{
  constructor(){
   super();
   contexts.push(this);
   this.state='suspended';this.sampleRate=44100;this.currentTime=0;
   this.destination={};this.sources=[];this.resumes=0;
  }
  async resume(){this.resumes++;this.state='running'}
  async suspend(){this.state='suspended'}
  async close(){this.state='closed'}
  node(){return {connect(target){this.target=target}}}
  createGain(){return {...this.node(),gain:param()}}
  createWaveShaper(){return this.node()}
  createBiquadFilter(){return {...this.node(),frequency:param(),Q:param()}}
  createBuffer(channels,size,rate){
   const samples=new Float32Array(size);
   return {duration:size/rate,getChannelData:()=>samples};
  }
  createBufferSource(){
   const src={...this.node(),start(t,offset=0){this.at=t;this.offset=offset},stop(t){this.until=t}};
   this.sources.push(src);
   return src;
  }
  createOscillator(){const node=this.createBufferSource();node.frequency=param();return node}
 }
 if(available)window.AudioContext=Context;
 let now=0,draws=0;
 const math=Object.create(Math);
 math.random=()=>{draws++;return Math.random()};
 const api=vm.runInNewContext(source+'\n({unlockAudio,configureAudio,musicScene,sfx,get state(){return audioState}})',{window,document,Event,setTimeout:timer,Math:math,Date:{now:()=>now}});
 return {api,contexts,window,document,draws:()=>draws,advance(ms){now+=ms},gesture:(type='pointerdown')=>window.dispatchEvent(new Event(type)),
  hide(hidden){document.hidden=hidden;document.dispatchEvent(new Event('visibilitychange'))}};
}

test('opening and replacing an audio device leave game and question randomness untouched',()=>{
 const {api,gesture,draws,contexts}=engine();
 for(const mode of ['menu','battle']){
  api.musicScene(mode);gesture();
  const {ctx,noise}=api.state;
  api.sfx('hit');
  assert.equal(draws(),0,mode);
  const pcm=noise.getChannelData(0);
  assert.ok(pcm.some(n=>n<-.9)&&pcm.some(n=>n>.9));
  ctx.state='closed';
 }
 assert.equal(contexts.length,2);
});

test('simultaneous strikes use separate noise onsets without cutting off the longest release',()=>{
 const {api,gesture}=engine();gesture();
 const {ctx,noise}=api.state;
 for(let i=0;i<5;i++){
  ctx.currentTime++;
  const first=ctx.sources.length;
  for(const cue of ['hit','shoot','frost','blast','chomp','ultimate'])api.sfx(cue);
  const voices=ctx.sources.slice(first).filter(src=>src.buffer===noise);
  assert.equal(voices.length,9);
  const offsets=voices.map(src=>src.offset);
  assert.equal(new Set(offsets).size,voices.length);
  for(const src of voices){
   assert.ok(src.offset>=0&&src.offset+src.until-src.at<=noise.duration);
  }
 }
});

test('both opening chords match direct sine synthesis for the lead, pluck and bass',()=>{
 const {api,gesture}=engine();gesture();
 for(const [mode,step,lead,pluck,bass] of [['menu',.31,76,60,36],['battle',.235,69,57,45]]){
  api.musicScene(mode);
  const pcm=api.state.track.source.buffer.getChannelData(0);
  const rate=22050,beat=Math.round(step*rate),battle=mode==='battle';
  // At this point the previous bar's tails and the opening kick have ended.
  for(let i=Math.ceil(.7*beat);i<beat;i++){
   function note(key,beats,harmonic=1,strength=0){
    const phase=2*Math.PI*i*440*2**((key-69)/12)/rate;
    const gain=Math.exp(-5*i/Math.round(beats*beat));
    return gain*(Math.sin(phase)+gain*strength*Math.sin(harmonic*phase));
   }
   const expected=.32*note(lead,2.3,battle?3:2,battle ? .36 : .24)
    +.084*note(pluck,1.6,3,.28)+.21*note(bass,2.4);
   assert.ok(Math.abs(expected-pcm[i])<1e-7,mode+' sample '+i);
  }
 }
});

test('only gestures unlock audio, including when launch is muted or the device has no audio',()=>{
 const {api,contexts,gesture,hide}=engine();
 api.configureAudio({sfxMuted:true,musicMuted:true});
 api.musicScene('battle');hide(true);hide(false);gesture('pageshow');
 assert.equal(contexts.length,0);
 gesture('touchend');gesture('click');
 const {ctx,out,musicOut}=api.state;
 assert.equal(contexts.length,1);assert.equal(ctx.resumes,1);
 assert.equal(out.gain.value,0);assert.equal(musicOut.gain.value,0);
 api.sfx('hit');assert.equal(ctx.sources.length,0);
 api.configureAudio({musicMuted:false,musicVolume:.35});
 assert.equal(api.state.musicMode,'battle');
 assert.equal(ctx.sources.length,1);assert.equal(musicOut.gain.value,.35);
 assert.equal(out.gain.value,0);
 const silent=engine(false);
 silent.gesture();silent.api.sfx('click');silent.api.musicScene('battle');
 assert.equal(silent.contexts.length,0);
});

test('a transient context creation failure retries on a gesture with the requested track and volumes',()=>{
 const {api,window,contexts,gesture,hide}=engine(),Context=window.AudioContext;
 window.AudioContext=function(){throw new Error('device temporarily unavailable')};
 api.configureAudio({musicVolume:.38,sfxVolume:.29});
 gesture('pointerdown');
 window.AudioContext=Context;
 hide(true);hide(false);
 assert.equal(contexts.length,0);
 gesture('touchend');gesture('click');
 assert.equal(contexts.length,1);
 assert.equal(api.state.musicMode,'menu');
 assert.equal(api.state.musicOut.gain.value,.38);
 assert.equal(api.state.out.gain.value,.29);
 api.sfx('hit');
 assert.equal(api.state.effects.size,3);
});

test('failed mixer and song allocation close the partial device until a fresh gesture',()=>{
 for(const fail of ['mixer','noise','menu','battle']){
  const {api,window,contexts,gesture,hide}=engine(),Context=window.AudioContext;
  window.AudioContext=class extends Context{
   calls=0;
   createWaveShaper(){
    if(contexts.length===1&&fail==='mixer')throw Error('mixer unavailable');
    return super.createWaveShaper();
   }
   createBuffer(...args){
    if(contexts.length===1&&++this.calls==={noise:1,menu:2,battle:3}[fail])
     throw Error('buffer unavailable');
    return super.createBuffer(...args);
   }
  };
  api.configureAudio({musicVolume:.31,sfxVolume:.26});
  gesture();
  if(fail==='battle')api.musicScene('battle');
  assert.equal(contexts[0].state,'closed',fail);
  hide(true);hide(false);
  assert.equal(contexts.length,1);
  gesture('keydown');gesture('click');
  assert.equal(contexts.length,2);
  assert.equal(api.state.musicMode,fail==='battle'?'battle':'menu');
  assert.equal(api.state.musicOut.gain.value,.31);
  assert.equal(api.state.out.gain.value,.26);
  assert.equal(api.state.ctx.sources.length,1);
  api.sfx('hit');
  assert.equal(api.state.effects.size,3);
 }
});

test('a failed cue cannot interrupt the button action or stop the active theme',()=>{
 const {api,gesture}=engine();gesture();
 const {ctx,track}=api.state;
 const create=ctx.createOscillator.bind(ctx);
 ctx.createOscillator=()=>{throw Error('oscillator unavailable')};
 api.sfx('click');
 assert.equal(api.state.track,track);
 assert.equal(ctx.state,'running');
 ctx.createOscillator=create;
 ctx.currentTime+=.1;
 api.sfx('click');
 assert.equal(api.state.effects.size,1);
});

test('adjusting one slider does not postpone muting or restoring the other channel',()=>{
 for(const key of ['music','sfx']){
  const {api,gesture}=engine();gesture();
  const {ctx,musicOut,out,track}=api.state;
  const [target,other]=key==='music'?[musicOut,out]:[out,musicOut];
  const slider=key==='music'?'sfxVolume':'musicVolume';
  const duration=key==='music' ? .12 : .035;
  const options={musicMuted:false,sfxMuted:false,musicVolume:.2,sfxVolume:.48};
  for(const mute of [true,false]){
   ctx.currentTime++;
   options[key+'Muted']=mute;
   api.configureAudio(options);
   const deadline=ctx.currentTime+duration;
   // Settings send both channel values on each input event, even when
   // the user drags just one slider during an unfinished fade.
   for(let i=0;i<12;i++){
    ctx.currentTime+=.016;
    options[slider]=.3+i*.01;
    if(mute)options[key+'Volume']=.6;
    api.configureAudio(options);
    assert.equal(other.gain.events.at(-1)[1],options[slider]);
    assert.deepEqual(target.gain.events.at(-1),['linear',mute?0:.6,deadline],key);
    assert.equal(api.state.track,track);
   }
  }
 }
});

test('without cancelAndHold, interrupted volume and hit fades retain the incoming ramp',()=>{
 const {api,gesture}=engine();gesture();
 const {ctx,musicOut,out,effects,track}=api.state;
 ctx.currentTime=1;
 api.sfx('hit');
 api.configureAudio({musicVolume:.9,sfxVolume:.8});
 const now=ctx.currentTime=1.011;
 // The mock immediately reports the target. Supply the music bus level
 // and deliberately stale values for the disconnected or delayed voices.
 musicOut.gain.value=.26;
 const effectsLevel=.48+(.8-.48)*((now-1)/.035);
 out.gain.value=effectsLevel;
 for(const {gain} of effects.values())gain.value=.06;
 api.configureAudio({musicMuted:true,sfxMuted:true});
 function verify(param,level,duration){
  assert.deepEqual(param.events.slice(-3),[
   ['linear',level,now],['set',level,now],['linear',0,now+duration]
  ]);
 }
 verify(musicOut.gain,.26,.12);
 verify(out.gain,effectsLevel,.035);
 assert.equal(effects.size,3);
 for(const {gain,start,end} of effects.values()){
  const peak=gain.events[1][1],attack=start+.006;
  verify(gain,now<attack?peak*((now-start)/.006):peak*(.0001/peak)**((now-attack)/(end-attack)),.012);
 }
 assert.equal(api.state.track,track);
});

test('switching seats releases the chord from its scheduled envelope at the current sample',()=>{
 for(const hold of [true,false])for(const elapsed of [128/44100,3456/44100,.086,.175,.22]){
  const {api,gesture}=engine();gesture();
  const {ctx,effects}=api.state;
  ctx.currentTime=110336/44100;
  api.sfx('correct');
  const start=ctx.currentTime;
  ctx.currentTime=start+elapsed;
  for(const {gain} of effects.values()){
   if(hold)gain.cancelAndHoldAtTime=t=>gain.cancelScheduledValues(t);
   gain.value=1;
  }
  api.musicScene('battle',{newRound:true});
  const notes=[...effects];
  assert.equal(notes.length,3);
  for(const [i,[source,{gain}]] of notes.entries()){
   const age=elapsed-i*.085;
   if(age<0){
    assert.equal(source.until,ctx.currentTime,'a delayed note started after the switch');
    continue;
   }
   const level=age<.006?.16*age/.006:Math.exp(Math.log(.16)+Math.log(.0001/.16)*(age-.006)/.354);
   const [set,fade]=gain.events.slice(-2);
   assert.equal(set[0],'set');
   assert.equal(set[2],ctx.currentTime);
   assert.ok(Math.abs(set[1]-level)<1e-10,'release did not start at the scheduled amplitude');
   assert.deepEqual(fade,['linear',0,ctx.currentTime+.012]);
   assert.equal(source.until,ctx.currentTime+.012);
  }
 }
});

test('restoring disconnected effects follows the audio clock through a mute and rapid reversals',()=>{
 for(const native of [false,true])for(const gap of [0,.017,.035,.104]){
  const {api,gesture,hide}=engine();gesture();
  const {ctx,out,effects}=api.state;
  if(native)out.gain.cancelAndHoldAtTime=now=>out.gain.cancelScheduledValues(now);
  ctx.currentTime=.1;
  api.sfx('hit');hide(true);hide(false);
  assert.equal(effects.size,0);
  ctx.currentTime=.3;
  api.configureAudio({sfxMuted:true});
  // A disconnected bus can still report the pre-mute gain, even after 35 ms.
  out.gain.value=.48;
  ctx.currentTime=.3+gap;
  api.configureAudio({sfxMuted:false});
  const level=.48*Math.max(0,1-gap/.035);
  const verify=expected=>{
   const [kind,from,at]=out.gain.events.at(-2);
   assert.equal(kind,'set');assert.equal(at,ctx.currentTime);
   assert.ok(Math.abs(from-expected)<1e-12,`gain ${from} instead of ${expected} after ${gap}s`);
  };
  verify(level);
  assert.deepEqual(out.gain.events.at(-1),['linear',.48,ctx.currentTime+.035]);
  ctx.currentTime+=.007;
  out.gain.value=.48;
  api.configureAudio({sfxVolume:.25});
  verify(level+(.48-level)*.2);
  api.sfx('click');assert.equal(effects.size,1);
 }
});

test('a replacement mixer starts from its own effects level and audio clock',()=>{
 const {api,gesture}=engine();gesture();
 api.state.ctx.currentTime=12;
 api.configureAudio({sfxVolume:.2});
 api.state.ctx.state='closed';gesture();
 const {out,ctx}=api.state;
 assert.equal(ctx.currentTime,0);
 api.configureAudio({sfxMuted:true});
 assert.deepEqual(out.gain.events.at(-2),['set',.2,0]);
});

test('both loops contain audible, unclipped samples and crossfade exactly once per scene change',()=>{
 const {api,gesture}=engine();gesture('keydown');
 const {ctx,musicOut,track:menu}=api.state;
 assert.equal(api.state.musicMode,'menu');
 assert.deepEqual(menu.fade.gain.events,[['set',0,0],['linear',1,.065]]);
 api.musicScene('menu');gesture('click');
 assert.equal(ctx.sources.length,1);
 ctx.currentTime=30;
 api.musicScene('battle');
 const battle=api.state.track;
 assert.notEqual(menu.source.buffer,battle.source.buffer);
 assert.deepEqual(menu.fade.gain.events.at(-1),['linear',0,30.35]);
 assert.equal(menu.source.until,30.36);
 assert.deepEqual(battle.fade.gain.events,[['set',0,30],['linear',1,30.48]]);
 for(const track of [menu,battle]){
  assert.equal(track.source.loop,true);
  assert.equal(track.source.target,track.fade);assert.equal(track.fade.target,musicOut);
  const buf=track.source.buffer,data=buf.getChannelData(0);
  assert.ok(buf.duration>28);
  assert.ok(Math.abs(data.at(-1)-data[0])<.005);
  const peak=data.reduce((m,n)=>Math.max(m,Math.abs(n)),0);
  assert.ok(peak<1&&peak>.25);
  // Measure complete bars. A fractional second at the end may contain only a release tail.
  const bar=data.length/16;
  assert.notDeepEqual(data.subarray(0,bar),data.subarray(bar*8,bar*9),'repeated opening');
  for(let i=0;i<data.length;i+=bar){
   const chunk=data.subarray(i,i+bar);
   assert.ok(chunk.reduce((s,n)=>s+n*n,0)/chunk.length>.0001);
  }
 }
 for(let i=0;i<12;i++){
  ctx.currentTime+=.05;
  api.musicScene(i%2?'battle':'menu');
  assert.equal(api.state.track.source.buffer,(i%2?battle:menu).source.buffer);
 }
 api.musicScene(null);
 assert.equal(api.state.track,null);
 assert.ok(ctx.sources.every(s=>s.until<=ctx.currentTime+.36));
});

test('first crossfade waits for synthesis and rapid scene reversals preserve playhead and gain',()=>{
 const {api,gesture}=engine();gesture();
 const {ctx,track:menu}=api.state;
 // Model a slow device: the audio clock advances while JS builds the second score.
 ctx.currentTime=menu.source.buffer.duration+.25;
 const allocate=ctx.createBuffer.bind(ctx);
 ctx.createBuffer=(...args)=>{ctx.currentTime+=.125;return allocate(...args)};
 api.musicScene('battle');
 const battle=api.state.track;
 assert.equal(menu.fade.gain.events.at(-2)[2],battle.source.at);
 assert.equal(menu.source.until,battle.source.at+.36);
 ctx.currentTime+=.07;
 api.musicScene('menu');
 const resumed=api.state.track;
 const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,a+' != '+b);
 assert.equal(menu.source.until,resumed.source.at);
 near(resumed.source.offset,.445);
 near(resumed.fade.gain.events[0][1],.8);
 near(battle.fade.gain.events.at(-2)[1],.07/.48);
 for(let i=0;i<12;i++){
  api.musicScene(i%2?'menu':'battle');
  const live=ctx.sources.filter(s=>s.until===undefined||s.until>ctx.currentTime);
  assert.equal(live.length,2);
  assert.notEqual(live[0].buffer,live[1].buffer);
 }
 near(api.state.track.source.offset,.445);
 near(api.state.track.fade.gain.events[0][1],.8);
 api.musicScene(null);
 assert.ok(ctx.sources.every(s=>s.until<=ctx.currentTime+.36));
 ctx.currentTime+=1;
 api.musicScene('menu');
 assert.equal(api.state.track.source.offset,0);
 assert.equal(api.state.track.fade.gain.events[0][1],0);
});

test('quick result transitions keep the two music fades within one full gain',()=>{
 for(const first of ['battle','menu']){
  const second=first==='battle'?'menu':'battle';
  const {api,gesture}=engine();
  api.musicScene(first);gesture();
  const {ctx}=api.state;
  for(const gap of [0,.05,.22,.34,.35,.8]){
   ctx.currentTime+=1;
   const original=api.state.track;
   api.musicScene(null);
   ctx.currentTime+=gap;
   api.musicScene(second);
   const entered=api.state.track;
   const [[,from,start],[,to,stop]]=original.fade.gain.events.slice(-2);
   const [[,a,t0],[,b,t1]]=entered.fade.gain.events;
   const at=(x,y,s,e,t)=>x+(y-x)*Math.max(0,Math.min(1,(t-s)/(e-s)));
   assert.equal(from,1);assert.equal(to,0);
   assert.equal(a,0);assert.equal(b,1);
   for(const t of [t0,t1,Math.max(t0,stop)]){
    const sum=at(from,to,start,stop,t)+at(a,b,t0,t1,t);
    assert.ok(sum<=1+1e-8,first+' gap '+gap+'s, combined gain '+sum);
   }
   assert.ok(Math.abs(t1-Math.max(stop,t0+.065))<1e-8);
   ctx.currentTime+=1;
   api.musicScene(first);
  }
 }
});

test('returning through silence preserves the playhead even with two unfinished tails',()=>{
 const {api,gesture}=engine();gesture();
 const {ctx}=api.state;
 ctx.currentTime=1;api.musicScene('battle');
 ctx.currentTime=1.14;api.musicScene(null);
 ctx.currentTime=1.18;api.musicScene('battle');
 const restarted=api.state.track;
 assert.ok(Math.abs(restarted.source.offset-.18)<1e-8);
 assert.ok(Math.abs(restarted.level-.14/.48*(1-.04/.35))<1e-8);
 assert.ok(Math.abs(restarted.duration-.17)<1e-8);
 ctx.currentTime=2;api.musicScene(null);
 ctx.currentTime=2.05;api.musicScene('battle');
 assert.equal(api.state.track.duration,.065);
 assert.ok(Math.abs(api.state.track.source.offset-1.05)<1e-8);
});

test('music and effects share a soft ceiling without attenuating normal levels',()=>{
 const {api,gesture}=engine();gesture();
 const {ctx,out,musicOut}=api.state,master=out.target;
 assert.equal(master,musicOut.target);assert.equal(master.target,ctx.destination);
 const {curve}=master;
 for(let i=0;i<curve.length;i++){
  const x=i*2/(curve.length-1)-1;
  if(Math.abs(x)<.79)assert.ok(Math.abs(x-curve[i])<1e-6);
  if(i)assert.ok(curve[i]>=curve[i-1]);
  assert.ok(Math.abs(curve[i])<=.91);
  assert.equal(curve[i]+curve[curve.length-i-1],0);
 }
});

test('background and page cache suspend audio, interruption resumes the same song and context',()=>{
 const {api,gesture,hide,contexts}=engine();gesture();
 const {ctx,track}=api.state;
 hide(true);api.sfx('click');gesture('click');
 assert.equal(ctx.state,'suspended');assert.equal(ctx.sources.length,1);
 gesture('pagehide');hide(false);assert.equal(ctx.state,'suspended');
 gesture('pageshow');assert.equal(ctx.state,'running');
 ctx.state='interrupted';gesture('touchend');
 assert.equal(ctx.state,'running');assert.equal(contexts.length,1);
 assert.equal(api.state.track,track);assert.equal(ctx.sources.length,1);
 hide(true);ctx.state='closed';hide(false);
 assert.equal(contexts.length,2);assert.equal(api.state.ctx.state,'running');
 assert.equal(api.state.musicMode,'menu');
});

test('hiding the game drops active and queued effects without silencing the next cue',()=>{
 for(const pageCache of [false,true]){
  const {api,gesture,hide}=engine();api.musicScene('battle');gesture();
  const {ctx,track}=api.state;
  // An already finished sound must no longer be tracked by the mixer.
  api.sfx('click');
  const click=ctx.sources.at(-1),end=click.until;
  ctx.currentTime=1;click.onended?.();
  api.sfx('warning');api.sfx('hit');
  const effects=ctx.sources.slice(2);
  assert.equal(effects.length,5);
  ctx.currentTime+=.02;
  assert.ok(effects.some(s=>s.at>ctx.currentTime),'expected a delayed warning note');
  if(pageCache)gesture('pagehide');else hide(true);
  assert.equal(ctx.state,'suspended');
  for(const effect of effects)assert.equal(effect.until,ctx.currentTime,'stale effect will replay on resume');
  assert.equal(click.until,end);
  if(pageCache)gesture('pageshow');else hide(false);
  assert.equal(ctx.state,'running');
  assert.equal(api.state.track,track);assert.equal(track.source.until,undefined);
  // The audio clock was suspended, so the old hit would still throttle this one.
  const count=ctx.sources.length;
  api.sfx('hit');api.sfx('hit');
  assert.equal(ctx.sources.length-count,3);
 }
});

test('suspending cuts the filter output at the frozen sample and cancels delayed envelopes',()=>{
 for(const denied of [false,true]){
  const {api,gesture,hide}=engine();api.musicScene('battle');gesture();
  const {ctx,effects,track}=api.state;
  if(denied)ctx.suspend=async()=>{throw Error('suspend denied')};
  ctx.currentTime=1;
  api.sfx('thunder');api.sfx('warning');
  const voices=[...effects.values()];
  const now=ctx.currentTime=1.02;
  assert.ok(voices.some(v=>v.start>now));
  assert.ok([...effects.keys()].some(s=>s.target.Q),'missing filtered noise');
  hide(true);
  assert.equal(ctx.state,denied?'running':'suspended');
  assert.equal(effects.size,0);
  hide(false);
  api.sfx('thunder');
  assert.equal(api.state.track,track);
  assert.equal(effects.size,4);
  for(const {gain} of voices){
   assert.deepEqual(gain.events.filter(e=>e[2]>=now),[['linear',0,now]]);
  }
  assert.ok([...effects.values()].every(v=>v.gain.events.some(e=>e[0]==='linear'&&e[1]>0)));
 }
});

function assertShortRelease(state,voices){
 const now=state.ctx.currentTime;
 for(const src of voices){
  if(src.at>=now){
   assert.equal(src.until,now,'a delayed note survived');
   assert.ok(!state.releases.has(src));
   continue;
  }
  assert.equal(src.until,now+.001);
  assert.deepEqual(state.releases.get(src).gain.events.at(-1),['linear',0,src.until]);
 }
 assert.equal(state.releases.size,4);
}

test('visible audio interruptions drop stale voices and cooldowns without restarting the theme',()=>{
 for(const release of ['automatic','gesture','early-gesture']){
  const {api,gesture}=engine();api.musicScene('battle');gesture();
  const {ctx,track}=api.state;
  ctx.currentTime=1;
  api.sfx('warning');api.sfx('hit');
  const voices=ctx.sources.slice(1);
  assert.equal(voices.length,5);
  ctx.currentTime+=.02;
  ctx.state=release==='automatic'?'suspended':'interrupted';
  if(release!=='early-gesture')ctx.dispatchEvent(new Event('statechange'));
  if(release==='automatic')ctx.state='running';
  else gesture('touchend');
  ctx.dispatchEvent(new Event('statechange'));
  assert.equal(ctx.state,'running');
  assertShortRelease(api.state,voices);
  for(const s of voices)s.onended();
  assert.equal(api.state.releases.size,0);
  assert.equal(api.state.track,track);
  assert.equal(track.source.until,undefined);
  assert.equal(api.state.effects.size,0);
  api.sfx('hit');
  assert.equal(api.state.effects.size,3);
 }
});

test('combat sees a short interruption before either statechange notification',()=>{
 for(const paused of ['interrupted','suspended']){
  const {api,gesture,contexts}=engine();api.musicScene('battle');gesture();
  const {ctx,track}=api.state,resumes=ctx.resumes;
  ctx.currentTime=1;
  api.sfx('warning');api.sfx('hit');
  const old=ctx.sources.filter(source=>!source.loop);
  assert.equal(old.length,5);
  ctx.currentTime+=.02;
  assert.ok(old.some(source=>source.at>ctx.currentTime));
  ctx.state=paused;
  api.sfx('shoot');
  assertShortRelease(api.state,old);
  assert.equal(api.state.effects.size,0);
  assert.equal(api.state.last.hit,undefined);
  const cleared=api.state.last;
  for(let i=0;i<60;i++)api.sfx('hit');
  assert.equal(api.state.last,cleared);
  assert.equal(ctx.sources.length,6);
  assert.equal(ctx.resumes,resumes);
  // Queued notifications report the current state, missing the interruption.
  ctx.state='running';
  ctx.dispatchEvent(new Event('statechange'));
  api.sfx('hit');
  ctx.dispatchEvent(new Event('statechange'));
  api.sfx('hit');
  assert.deepEqual(Array.from(api.state.effects.values(),v=>v.name),['hit','hit','hit']);
  assert.equal(api.state.track,track);
  assert.equal(track.source.until,undefined);
  assert.equal(contexts.length,1);
 }
});

test('a combat interruption clears cooldowns when all voices have ended',()=>{
 const {api,gesture}=engine();gesture();
 const {ctx,effects}=api.state;
 api.sfx('chomp');
 ctx.currentTime=.2; // Both notes ended, but the 250 ms cooldown is still active.
 for(const source of effects.keys()){
  assert.ok(source.until<ctx.currentTime);
  source.onended();
 }
 assert.equal(effects.size,0);
 ctx.state='interrupted';api.sfx('shoot');
 ctx.state='running';api.sfx('chomp');
 assert.equal(effects.size,2);
});

test('an asynchronous resume plays only fresh gesture cues and discards stale feedback',async()=>{
 for(const action of ['resume','mute','hide','scene','late','reject']){
  const {api,gesture,hide,advance}=engine();gesture();
  const {ctx,track}=api.state;
  ctx.currentTime=1;
  api.sfx('warning');
  ctx.state='suspended';
  let resume;
  ctx.resume=()=>new Promise((resolve,reject)=>{resume=()=>{
   if(action==='reject')return reject(new Error('resume declined'));
   ctx.state='running';resolve();
  }});
  // Model dispatch through the window capture listener and the target.
  const event={eventPhase:1};
  api.unlockAudio(event);
  event.eventPhase=2;
  api.sfx('click');api.sfx('click');api.sfx('coin');
  event.eventPhase=0;
  assert.equal(api.state.effects.size,0);
  api.sfx('hit');
  if(action==='mute'){api.configureAudio({sfxMuted:true});api.configureAudio({sfxMuted:false})}
  if(action==='hide')hide(true);
  if(action==='scene')api.musicScene('menu',{newRound:true});
  if(action==='late')advance(1000);
  resume();await new Promise(resolve=>setImmediate(resolve));
  assert.equal(api.state.track,track);
  const expected=action==='resume'?['click','coin','coin']:action==='scene'?['click']:[];
  assert.deepEqual(Array.from(api.state.effects.values(),v=>v.name),expected,action);
  assert.equal(api.state.last.warning,undefined);
  assert.equal(api.state.last.hit,undefined);
  assert.equal(api.state.pending,null);
 }
});

test('no skill phase is queued for the next gesture when the mixer is resuming',async()=>{
 const {api,gesture}=engine();
 api.configureAudio({musicMuted:true});gesture();
 const {ctx,effects}=api.state;
 ctx.currentTime=.03;
 api.sfx('plant:57:charge');
 const old=[...effects.keys()];
 ctx.currentTime=.04;
 ctx.state='interrupted';
 let restore;
 ctx.resume=()=>new Promise(resolve=>{restore=()=>{ctx.state='running';resolve()}});
 const down={type:'pointerdown',eventPhase:1};
 api.unlockAudio(down);
 down.eventPhase=2;
 for(const {id} of require('../src/roster.js').seeds)
  for(const phase of ['charge','release','hit'])api.sfx('plant:'+id+':'+phase);
 for(const cue of ['foe:32:charge','bite:8:hit','boss:orb:release:7','click'])api.sfx(cue);
 down.eventPhase=0;
 assert.deepEqual([...api.state.pending.cues.keys()],['click']);
 assert.equal(effects.size,0);
 // Muting even briefly while the device clock is frozen must disconnect
 // the old de-click ramp and invalidate the awaiting resume callback.
 api.configureAudio({sfxMuted:true});
 api.configureAudio({sfxMuted:false});
 restore();await Promise.resolve();
 assert.ok(old.length===3&&old.every(node=>node.until===ctx.currentTime));
 assert.equal(api.state.releases.size,0);
 assert.equal(api.state.pending,null);
 assert.equal(effects.size,0);
 assert.equal(ctx.sources.length,old.length);
 api.sfx('plant:57:charge');
 assert.equal(effects.size,3);
});

test('touchend and compatibility clicks preserve fresh pointer feedback through one asynchronous unlock',async()=>{
 for(const action of ['normal','first-rejected','all-rejected','late','partial','hide','mute','new-round','sync-end','last-rejected','delayed-suspend','delayed-interrupt']){
  const {api,window,hide,advance}=engine(),resumes=[];
  api.configureAudio({musicMuted:true});
  window.AudioContext=class extends window.AudioContext{
   resume(){
    if(action==='sync-end'&&resumes.length){this.state='running';return Promise.resolve()}
    return new Promise((resolve,reject)=>resumes.push(ok=>{
     if(ok){this.state='running';resolve()}else reject(Error('gesture required'));
    }));
   }
  };
  // The canvas and multiplayer choices act on pointerdown. The following
  // touchend and compatibility click often have no game action of their own.
  // Some Node EventTarget versions reset eventPhase between listeners.
  // Model browser capture, target and dispatch completion explicitly.
  function gesture(type,cue){
   const event={type,eventPhase:1};
   api.unlockAudio(event);
   event.eventPhase=2;
   if(cue)api.sfx(cue);
   event.eventPhase=0;
  }
  gesture('pointerdown','coin');
  assert.equal(api.state.pending.cues.has('coin'),true);
  if(action.startsWith('delayed-')){
   const {ctx}=api.state;
   if(action==='delayed-interrupt')ctx.state='interrupted';
   ctx.dispatchEvent(new Event('statechange'));
  }
  if(action==='late')advance(1000);
  if(action==='partial')advance(140);
  if(action==='mute'){api.configureAudio({sfxMuted:true});api.configureAudio({sfxMuted:false})}
  if(action==='new-round')api.musicScene('menu',{newRound:true});
  if(action==='hide'){hide(true);hide(false)}
  gesture('touchend');
  gesture('click',action==='late'||action==='partial'?'click':null);
  if(action==='partial')advance(10);
  if(action!=='sync-end')api.sfx('hit'); // Outside of dispatch, not a gesture.
  if(action==='last-rejected'){
   resumes.pop()(false);
   await new Promise(resolve=>setImmediate(resolve));
   assert.equal(api.state.effects.size,0);
  }
  for(const [i,finish] of resumes.entries())finish(action!=='all-rejected'&&(action!=='first-rejected'||i>0));
  await new Promise(resolve=>setImmediate(resolve));
  const expected=['normal','first-rejected','sync-end','last-rejected','delayed-suspend','delayed-interrupt'].includes(action)?['coin','coin']:
   ['late','partial'].includes(action)?['click']:[];
  assert.deepEqual(Array.from(api.state.effects.values(),v=>v.name),expected,action);
  assert.equal(api.state.pending,null,action);
 }
});

test('a rejected pointer resume preserves only fresh feedback for touchend or click',async()=>{
 for(const action of ['touchend','click','stale','hide','mute','scene','rejected']){
  const {api,gesture,hide,advance}=engine();api.musicScene('battle');gesture();
  const {ctx,track}=api.state;
  api.sfx('warning');
  ctx.state='interrupted';
  ctx.resume=async()=>{throw Error('need the end of the gesture')};
  const event={type:'pointerdown',eventPhase:1};
  api.unlockAudio(event);event.eventPhase=2;api.sfx('correct');event.eventPhase=0;
  // The rejection microtask precedes touchend, even on a quick tap.
  await new Promise(resolve=>setImmediate(resolve));
  api.sfx('hit');
  assert.equal(api.state.effects.size,0);
  assert.equal(api.state.last.warning,undefined);
  if(action==='hide'){hide(true);hide(false)}
  if(action==='mute'){api.configureAudio({sfxMuted:true});api.configureAudio({sfxMuted:false})}
  if(action==='scene')api.musicScene('battle',{newRound:true});
  if(action==='click'||action==='rejected'){
   gesture('touchend');
   await new Promise(resolve=>setImmediate(resolve));
  }
  if(action!=='rejected')ctx.resume=async()=>{ctx.state='running'};
  advance(action==='stale'?150:70);
  gesture(action==='click'||action==='rejected'?'click':'touchend');
  await new Promise(resolve=>setImmediate(resolve));
  ctx.dispatchEvent(new Event('statechange'));
  const expected=['touchend','click'].includes(action)?['correct','correct','correct']:[];
  assert.deepEqual(Array.from(api.state.effects.values(),v=>v.name),expected,action);
  assert.equal(api.state.pending,null);
  assert.equal(api.state.track,track);
 }
});

test('native capture can reject resume before the answer reaches its target listener',async()=>{
 for(const action of ['touchend','click','same-task','expired','mute','hide','scene']){
  const {api,gesture,advance,hide}=engine();
  api.configureAudio({musicMuted:true});gesture();
  const {ctx}=api.state;
  ctx.state='suspended';
  ctx.resume=()=>Promise.reject(Error('touchend required'));
  const event={type:'pointerdown',eventPhase:1};
  api.unlockAudio(event);
  // Unlike dispatchEvent from JS, a platform event can run microtasks
  // between the window capture listener and the target listener.
  await Promise.resolve();
  event.eventPhase=2;api.sfx('correct');event.eventPhase=0;
  api.sfx('hit');
  if(action==='mute'){api.configureAudio({sfxMuted:true});api.configureAudio({sfxMuted:false})}
  if(action==='hide'){hide(true);hide(false)}
  if(action==='scene')api.musicScene('battle',{newRound:true});
  if(action!=='same-task')await new Promise(resolve=>setTimeout(resolve,0));
  if(action==='click'){
   gesture('touchend');await Promise.resolve();
  }
  ctx.resume=async()=>{await Promise.resolve();ctx.state='running'};
  advance(action==='expired'?150:60);
  gesture(action==='click'?'click':'touchend');
  await new Promise(resolve=>setTimeout(resolve,0));
  ctx.dispatchEvent(new Event('statechange'));
  const expected=['touchend','click','same-task'].includes(action)?['correct','correct','correct']:[];
  assert.deepEqual(Array.from(api.state.effects.values(),v=>v.name),expected,action);
  assert.equal(api.state.pending,null);
 }
});

test('a running device delivers fresh gesture feedback before a delayed resume result',async()=>{
 for(const action of ['running','late','mute','hide','scene','resuspend']){
  const {api,gesture,advance,hide}=engine();gesture();
  const {ctx,track}=api.state;
  ctx.state='interrupted';
  let release;
  ctx.resume=()=>new Promise(resolve=>{release=resolve});
  const event={type:'pointerdown',eventPhase:1};
  api.unlockAudio(event);
  api.sfx('hit');
  event.eventPhase=0;
  if(action==='late')advance(150);
  if(action==='mute')api.configureAudio({sfxMuted:true});
  if(action==='hide')hide(true);
  if(action==='scene')api.musicScene('menu',{newRound:true});
  // A device can recover independently, while the original promise is pending.
  ctx.state='running';ctx.dispatchEvent(new Event('statechange'));
  const expected=action==='running'||action==='resuspend'?3:0;
  assert.equal(api.state.effects.size,expected,action);
  if(action==='resuspend'){
   ctx.state='suspended';ctx.dispatchEvent(new Event('statechange'));
   assert.equal(api.state.effects.size,0);
  }
  ctx.currentTime+=.1;
  release();await new Promise(resolve=>setImmediate(resolve));
  assert.equal(ctx.sources.filter(s=>!s.loop).length,expected,action+' duplicate');
  assert.equal(api.state.track,track);
  assert.equal(api.state.pending,null);
 }
});

test('touchend or a combat tick can observe recovery before either audio notification',async()=>{
 for(const observedBy of ['touchend','impact','expired']){
  const {api,gesture,advance}=engine();api.musicScene('battle');gesture();
  const {ctx,track}=api.state;
  ctx.state='interrupted';
  let release;
  ctx.resume=()=>new Promise(resolve=>{release=resolve});
  const event={type:'pointerdown',eventPhase:1};
  api.unlockAudio(event);
  api.sfx('correct');
  event.eventPhase=0;
  advance(observedBy==='expired'?150:70);
  // The next task sees a running device, but neither the queued
  // statechange nor the original resume promise has been delivered.
  ctx.state='running';
  if(observedBy==='touchend')gesture('touchend');
  else api.sfx('hit');
  const expected=observedBy==='expired'?[]:['correct','correct','correct'];
  if(observedBy!=='touchend')expected.push('hit','hit','hit');
  assert.deepEqual(Array.from(api.state.effects.values(),v=>v.name),expected,observedBy);
  assert.equal(api.state.pending,null);
  // An immediate second interruption must not freeze these new voices.
  ctx.state='interrupted';ctx.dispatchEvent(new Event('statechange'));
  assert.equal(api.state.effects.size,0);
  ctx.state='running';ctx.dispatchEvent(new Event('statechange'));
  release();await new Promise(resolve=>setImmediate(resolve));
  assert.equal(ctx.sources.filter(s=>!s.loop).length,expected.length);
  assert.equal(api.state.track,track);
 }
});

test('a fresh scene retires battle and result cues, even without background music',()=>{
 for(const musicMuted of [false,true]){
  const {api,gesture}=engine();
  api.configureAudio({musicMuted});api.musicScene('battle');gesture();
  const {ctx}=api.state;
  ctx.currentTime=1;api.sfx('warning');api.sfx('hit');
  const before=ctx.sources.filter(node=>!node.loop),stops=before.map(s=>s.until);
  ctx.currentTime+=.02;
  // Returning to a paused battle and finishing it should both retain the last impact.
  api.musicScene('battle');api.musicScene(null);api.sfx('win');api.musicScene(null);
  assert.deepEqual(before.map(s=>s.until),stops);
  const old=ctx.sources.filter(node=>!node.loop);
  assert.equal(old.length,11);
  ctx.currentTime+=.01;
  api.sfx('click');
  const click=ctx.sources.at(-1),end=click.until;
  api.musicScene('menu');
  assert.equal(click.until,end);
  for(const voice of old){
   if(voice.at>ctx.currentTime)assert.ok(voice.until<=ctx.currentTime,'queued note');
   else assert.ok(voice.until>ctx.currentTime&&voice.until<=ctx.currentTime+.02,'short release');
  }
  api.sfx('warning');
  const warning=ctx.sources.at(-1);
  assert.ok(warning.at>ctx.currentTime);
  api.musicScene('menu');
  assert.ok(warning.until>warning.at);
  api.musicScene('battle');
  assert.ok(warning.until<=ctx.currentTime);
  const count=ctx.sources.length;
  api.sfx('hit');api.sfx('hit');
  assert.equal(ctx.sources.length-count,3);
 }
});

test('switching seats releases the old round while a normal resume retains its cues and theme',()=>{
 for(const musicMuted of [false,true]){
  const {api,gesture}=engine();
  api.configureAudio({musicMuted});api.musicScene('battle');gesture();
  const {ctx,track}=api.state;
  ctx.currentTime=1;
  api.sfx('warning');api.sfx('hit');
  const old=ctx.sources.filter(s=>!s.loop),stops=old.map(s=>s.until);
  ctx.currentTime+=.02;
  api.musicScene('battle');
  assert.deepEqual(old.map(s=>s.until),stops);
  api.sfx('click');
  const click=ctx.sources.at(-1),end=click.until;
  api.musicScene('battle',{newRound:true});
  assert.equal(api.state.track,track);
  assert.equal(track?.source.until,undefined);
  assert.equal(click.until,end);
  for(const s of old)assert.ok(s.until<=ctx.currentTime+(s.at>ctx.currentTime?0:.012));
  const count=ctx.sources.length;
  api.sfx('hit');api.sfx('hit');
  assert.equal(ctx.sources.length,count+3);
 }
});

test('muting effects discards pending cues independently of music and preserves the next hit',()=>{
 for(const mute of [{sfxMuted:true},{sfxVolume:0}]){
  const {api,gesture}=engine();gesture();
  const {ctx,track}=api.state;
  ctx.currentTime=1;
  api.sfx('warning');api.sfx('hit');
  const old=ctx.sources.slice(1),stops=old.map(s=>s.until);
  ctx.currentTime+=.02;
  api.configureAudio({musicMuted:true,sfxVolume:.3});
  assert.deepEqual(old.map(s=>s.until),stops);
  api.configureAudio(mute);
  ctx.currentTime+=.02;
  api.configureAudio({sfxMuted:false,sfxVolume:.5});
  assert.ok(old.every(s=>s.until<=ctx.currentTime));
  assert.equal(api.state.track,track);
  assert.equal(track.source.until,undefined);
  api.sfx('hit');
  assert.equal(ctx.sources.length,1+old.length+3);
 }
});

test('a device that resumes independently while hidden is suspended again until the page returns',()=>{
 for(const cached of [false,true]){
  const {api,gesture,hide}=engine();gesture();
  const {ctx,track}=api.state;
  ctx.state='interrupted';ctx.dispatchEvent(new Event('statechange'));
  if(cached)gesture('pagehide');else hide(true);
  // The OS ends an interruption. No pending resume() promise or user input.
  ctx.state='running';ctx.dispatchEvent(new Event('statechange'));
  assert.equal(ctx.state,'suspended');
  if(cached)gesture('pageshow');else hide(false);
  assert.equal(ctx.state,'running');
  assert.equal(api.state.track,track);
  assert.equal(ctx.sources.length,1);
 }
});

test('a late Web Audio transition cannot leave a visible game silent or a hidden game playing',async()=>{
 const {api,gesture,hide}=engine();gesture();
 const {ctx,track}=api.state;
 ctx.suspend=async()=>{await Promise.resolve();ctx.state='suspended'};
 ctx.resume=async()=>{await Promise.resolve();ctx.state='running'};
 const settle=()=>new Promise(resolve=>setImmediate(resolve));
 hide(true);hide(false);await settle();
 assert.equal(ctx.state,'running');
 hide(true);await settle();assert.equal(ctx.state,'suspended');
 hide(false);hide(true);await settle();
 assert.equal(ctx.state,'suspended');
 hide(false);await settle();
 assert.equal(ctx.state,'running');assert.equal(api.state.track,track);
});

function combatAudio(){
 const modules=['engine','canvas','roster','levels','abilities','units','battle','skill-panel']
  .map(n=>fs.readFileSync(path.join(__dirname,'../src/'+n+'.js'),'utf8')).join('\n');
 const el={getContext:()=>({})},sounds=[];
 const combat=vm.runInNewContext(modules+`
  reset();game.phase='play';game.foes=[];
  ({game,put,spawn,signatureCast,visitorStep,foeStats,seeds,plantStep,foeSkill,skillStep,
   toggleSkill,targetSkill,setSpeed(value){speed=value}})
 `,{document:{getElementById:()=>el,createElement:()=>el},checkpoint(){},sound:name=>sounds.push(name)});
 return {...combat,sounds};
}

test('every shooting plant matches the launch cue to its projectile, one cue per volley',()=>{
 const {game,seeds,put,spawn,plantStep,sounds}=combatAudio();
 spawn(2,0);
 for(const [t,plant] of seeds.entries()){
  if(!plant.shot)continue;
  game.plants=[];game.shots=[];sounds.length=0;
  put(t,2,1).timer=0;
  plantStep(1/60,true);
  const ice=t===2||plant.trait==='slow';
  assert.ok(game.shots.length&&game.shots.every(s=>s.ice===ice),plant.name);
  assert.deepEqual(sounds,[ice?'frost':'shoot'],plant.name);
 }
});

test('mixed volleys retain both sounds in either order and throttle each for 95 ms',()=>{
 const {api,gesture}=engine();api.configureAudio({musicMuted:true});gesture();
 const {ctx,effects}=api.state;
 for(const pair of [['shoot','frost'],['frost','shoot']]){
  const start=ctx.currentTime+1;
  for(const elapsed of [0,.09,.10]){
   ctx.currentTime=start+elapsed;
   const before=effects.size;
   for(const name of pair){api.sfx(name);api.sfx(name)}
   const played=Array.from(effects.values(),v=>v.name).slice(before);
   assert.deepEqual(played,elapsed===.09?[]:pair.flatMap(name=>[name,name]));
  }
 }
});

test('offensive skills play one impact per cast, including automatic attacks',()=>{
 const {game,put,spawn,signatureCast,sounds}=combatAudio();
 const shooter=put(1,4,3),ice=put(2,4,4),fire=put(4,4,5);
 game.ticket=1;
 assert.equal(signatureCast(shooter,true),false);
 assert.deepEqual(sounds,[]);
 for(let i=0;i<2;i++)spawn(4,0,fire.x+50).hp=2000;
 assert.equal(signatureCast(shooter,true),true);
 assert.equal(signatureCast(ice,false),true);
 assert.equal(signatureCast(fire,false),true);
 game.ticket=1;
 assert.equal(signatureCast(put(0,4,0),true),true);
 assert.deepEqual(sounds,['plant:1:hit','plant:2:hit','plant:4:hit','plant:0:hit']);
});

test('all 58 plants cue their own charge, release and contact on both manual and automatic clocks',()=>{
 const {game,put,spawn,seeds,skillStep,toggleSkill,targetSkill,setSpeed,sounds}=combatAudio();
 assert.equal(seeds.length,58);
 for(const manual of [false,true])for(const speed of [1,2])for(const {id,name} of seeds){
  setSpeed(speed);
  game.plants=[];game.foes=[];game.fx=[];game.ticket=1;game.skillCd=0;
  const p=put(id,2,3);
  p.hp-=50;
  spawn(2,10,p.x+60);
  if(manual)toggleSkill();
  sounds.length=0;
  if(manual)targetSkill(p);
  else {p.roll=0;skillStep(p,1/60,()=>.05)}
  const cue=phase=>'plant:'+id+':'+phase;
  assert.deepEqual(sounds,[cue('charge')],name);
  const frames=48*speed;
  for(let i=1;i<frames;i++)skillStep(p,1/60,()=>1);
  assert.deepEqual(sounds,[cue('charge'),cue('release')],name);
  skillStep(p,1/60,()=>1);
  assert.deepEqual(sounds,[cue('charge'),cue('release'),cue('hit')],name);
  assert.equal(game.ticket,manual?0:1);
 }
});

test('cancelled casts cannot play a delayed launch or an impact against a missing target',()=>{
 const {game,put,spawn,skillStep,toggleSkill,targetSkill,sounds}=combatAudio();
 game.plants=[];game.ticket=1;
 const p=put(1,2,3);
 for(const cancel of [true,false]){
  spawn(2,10,p.x+60);
  toggleSkill();
  sounds.length=0;
  targetSkill(p);
  if(cancel)toggleSkill();else game.foes=[];
  for(let i=0;i<49;i++)skillStep(p,1/60,()=>1);
  assert.deepEqual(sounds,['plant:1:charge']);
  assert.equal(game.ticket,1);
  game.foes=[];
 }
});

test('wave and nova sound once per enemy cast that strikes one or more front rows',()=>{
 for(const trait of ['wave','nova']){
  const {game,put,spawn,visitorStep,foeStats,foeSkill,sounds}=combatAudio();
  const boss=spawn(0,foeStats.findIndex(s=>s.trait===trait&&s.rank==='final'));
  const cue=phase=>'foe:'+boss.t+':'+phase;
  const cast=()=>{
   boss.skillTime=1.25;
   for(let i=0;i<75;i++)foeSkill(boss,1/60);
  };
  game.plants=[];
  cast();
  put(4,0,2); // A cherry does not block an enemy attack.
  cast();
  // Nova still grants haste to living allies even without a wall to damage.
  assert.equal(sounds.filter(x=>x===cue('hit')).length,trait==='nova'?2:0);
  sounds.length=0;
  const rear=put(3,0,0),front=put(3,0,3),other=put(3,4,5);
  const hp=front.hp;
  cast();
  assert.equal(rear.hp,hp);
  for(const p of [front,other])assert.equal(p.hp,hp-foeStats[boss.t].power);
  visitorStep(boss,1/60);
  assert.deepEqual(sounds,[cue('charge'),cue('release'),cue('hit')],trait);
 }
});

test('a four-player burst shares one accent per finisher and cancels delayed tails on restart',()=>{
 const {api,gesture}=engine();api.musicScene('battle');gesture();
 const {ctx,track}=api.state;
 const soundVolley=()=>{
  const first=ctx.sources.length;
  for(let i=0;i<4;i++){api.sfx('nova');api.sfx('thunder');api.sfx('hit')}
  return ctx.sources.slice(first);
 };
 ctx.currentTime=1;
 const voices=soundVolley();
 assert.equal(voices.length,11);
 const cues=voices.map(s=>api.state.effects.get(s).name);
 assert.deepEqual(cues,['nova','nova','nova','nova','thunder','thunder','thunder','thunder','hit','hit','hit']);
 // Both effects start on impact. Only the star and rumble tails are delayed.
 for(const cue of ['nova','thunder']){
  const times=voices.filter((s,i)=>cues[i]===cue).map(s=>s.at);
  assert.equal(Math.min(...times),ctx.currentTime);
  assert.ok(Math.max(...times)>ctx.currentTime+.08);
 }
 ctx.currentTime+=.015;
 api.musicScene('battle',{newRound:true});
 assert.equal(api.state.track,track);
 for(const s of voices)assert.ok(s.until<=ctx.currentTime+(s.at>ctx.currentTime?0:.012));
 assert.equal(soundVolley().length,11);
 ctx.currentTime+=.14;
 assert.equal(soundVolley().length,3,'only ordinary hits may retrigger inside the same burst');
 ctx.currentTime+=.02;
 assert.equal(soundVolley().length,8,'a fresh burst must sound through the ordinary hit cooldown');
});

test('all game cues use distinct envelopes, throttle simultaneous hits and apply volume once',()=>{
 const {api,gesture}=engine();api.configureAudio({musicMuted:true,sfxVolume:.25});gesture();
 const {ctx,out}=api.state;
 const cues=['click','plant','dig','coin','shoot','frost','hit','fall','chomp','blast','cart','warning',
  'start','correct','wrong','ultimate','win','lose','error','nova','thunder'];
 function record(name){
  const i=ctx.sources.length;
  api.sfx(name);
  return ctx.sources.slice(i).map(n=>{
   const g=n.frequency?n.target:n.target.target;
   assert.equal(g.target,out);assert.ok(n.until>n.at);
   const f=(n.frequency||n.target.frequency).events;
   return [n.type||'noise',f[0][1],f[1][1],g.gain.events[1][1]];
  });
 }
 const sounds=cues.map(name=>{
  ctx.currentTime++;
  const voices=record(name);assert.ok(voices.length>0,name);
  return JSON.stringify(voices);
 });
 assert.equal(new Set(sounds).size,cues.length);
 const first=record('hit');
 assert.ok(first.length);assert.equal(record('hit').length,0);
 api.configureAudio({sfxVolume:.8});
 const hits=[first];
 for(let i=0;i<3;i++){ctx.currentTime+=.1;hits.push(record('hit'))}
 assert.equal(out.gain.value,.8);
 assert.equal(new Set(hits.map(v=>v[0][1])).size,3,'consecutive hits should vary');
 for(const voices of hits)assert.deepEqual(voices.map(v=>v[3]),first.map(v=>v[3]));
 assert.deepEqual(hits[3],first);
 api.configureAudio({sfxMuted:true});ctx.currentTime++;
 assert.equal(out.gain.value,0);assert.equal(record('hit').length,0);
});

test('a failed multi-voice impact releases only its own notes and allows a same-frame retry',()=>{
 for(const failure of ['allocate','start','stop']){
  const {api,gesture}=engine();gesture();
  const {ctx,track,effects,last}=api.state;
  ctx.currentTime=1;
  api.sfx('hit');api.sfx('warning');
  const old=Array.from(effects.keys()),deadlines=old.map(s=>s.until);
  const hit=api.state.hitIndex,noise=api.state.noiseIndex;
  ctx.currentTime+=.1;
  const make=ctx.createOscillator;
  ctx.createOscillator=function(){
   if(failure==='allocate')throw Error('oscillator temporarily unavailable');
   const source=make.call(ctx);
   const saved=source[failure];
   source[failure]=function(...args){
    this[failure]=saved;
    throw Error('transient scheduling error');
   };
   return source;
  };
  const first=ctx.sources.length;
  api.sfx('hit');
  ctx.createOscillator=make;
  assert.equal(effects.size,old.length,failure+' left a partial chord');
  assert.deepEqual(old.map(s=>s.until),deadlines);
  for(const s of ctx.sources.slice(first))if(s.at!==undefined)assert.ok(s.until<=ctx.currentTime);
  assert.equal(last.hit,1);
  assert.equal(api.state.hitIndex,hit);
  assert.equal(api.state.noiseIndex,noise);
  // A second player's impact arrives in the same audio block.
  api.sfx('hit');api.sfx('hit');
  assert.equal(effects.size,old.length+3);
  assert.equal(last.hit,ctx.currentTime);
  assert.equal(api.state.hitIndex,(hit+1)%3);
  assert.equal(api.state.noiseIndex,(noise+5)%16);
  assert.equal(api.state.track,track);
  assert.equal(track.source.until,undefined);
 }
});

test('a failed queued chord cannot silence the next answer or strand a delayed note',async()=>{
 const {api,gesture}=engine();gesture();
 const {ctx,track,effects}=api.state;
 ctx.state='interrupted';
 let release;
 ctx.resume=()=>new Promise(resolve=>{release=resolve});
 const event={type:'pointerdown',eventPhase:1};
 api.unlockAudio(event);
 event.eventPhase=2;
 api.sfx('correct');api.sfx('wrong');
 event.eventPhase=0;
 const make=ctx.createOscillator;
 let count=0;
 ctx.createOscillator=function(){
  if(++count===3)throw Error('third note unavailable');
  return make.call(ctx);
 };
 ctx.state='running';release();await Promise.resolve();
 ctx.createOscillator=make;
 assert.equal(api.state.pending,null);
 assert.deepEqual(Array.from(effects.values(),v=>v.name),['wrong','wrong']);
 assert.equal(api.state.last.correct,undefined);
 assert.ok(ctx.sources.slice(1,3).every(s=>s.until<=ctx.currentTime));
 api.sfx('correct');api.sfx('wrong');
 assert.deepEqual(Array.from(effects.values(),v=>v.name),['wrong','wrong','correct','correct','correct']);
 assert.equal(api.state.track,track);
});

for(const action of ['new-round','mute','pause']){
 for(const problem of ['early-stop','late-stop','ramp']){
  if(problem==='ramp'&&action==='pause')continue;
  test(action+' tolerates a transient '+problem+' failure and leaves no stale feedback',()=>{
   const {api,gesture}=engine();api.musicScene('battle');gesture();
   const {ctx,track,effects,out}=api.state;
   ctx.currentTime=1;
   api.sfx('correct');api.sfx('ultimate');
   assert.equal(effects.size,7);
   const nodes=Array.from(effects.keys());
   const now=ctx.currentTime=1.02;
   const failed=nodes[problem==='early-stop'?1:0];
   const target=problem==='ramp'?effects.get(failed).gain:failed;
   const op=problem==='ramp'?'linearRampToValueAtTime':'stop';
   const fn=target[op];
   let tries=0;
   target[op]=function(...a){
    if(++tries===1)throw Error('simulated transient audio failure');
    return fn.apply(this,a);
   };
   failed.disconnect=()=>{failed.detached=true};
   assert.doesNotThrow(()=>{
    if(action==='new-round')api.musicScene('battle',{newRound:true});
    else if(action==='mute')api.configureAudio({sfxMuted:true});
    else{ctx.state='interrupted';api.sfx('hit')}
   });
   assert.ok(tries,'injected failure was not reached');
   if(action==='mute')assert.equal(out.gain.value,0,'master effects level');
   assert.ok(nodes.every(s=>s.detached||s.until<=(s.at>=now?now:now+(action==='pause'?.001:.012))),'stale voices left');
   assert.ok(!effects.has(failed),'failed node retained');
   assert.equal(api.state.last.correct,undefined);
   assert.equal(api.state.track,track);
   assert.equal(track.source.until,undefined);
   if(action==='pause'){assert.equal(effects.size,0);ctx.state='running'}
   if(action==='mute')api.configureAudio({sfxMuted:false});
   api.sfx('correct');api.sfx('correct');
   assert.equal(Array.from(effects.values()).filter(v=>!v.retired&&v.name==='correct').length,3);
  });
 }
}
test('hiding on a fractional sample boundary closes both buses before the next audio block',()=>{
 const {api,gesture,hide}=engine();gesture();
 const {ctx,musicOut,effects,track}=api.state;
 ctx.currentTime=.25;
 api.configureAudio({musicVolume:.7});
 api.sfx('thunder');api.sfx('warning');
 const voices=[...effects.values()];
 const now=ctx.currentTime=13440/48000;
 assert.ok(now*48000>13440);
 assert.ok(voices.some(v=>v.start>now));
 const detached=new Set();
 for(const {node} of voices)node.disconnect=()=>detached.add(node);
 hide(true);
 assert.equal(detached.size,voices.length);
 for(const gain of [musicOut.gain,...voices.map(v=>v.gain)])
  assert.deepEqual(gain.events.filter(e=>e[2]>=now),[['linear',0,now]]);
 hide(false);
 assert.equal(api.state.track,track);
 assert.equal(effects.size,0);
 assert.deepEqual(musicOut.gain.events.at(-1),['linear',.7,now+.035]);
});

test('a delayed or denied suspension cannot play music behind another app',async()=>{
 for(const action of ['pending','denied','automatic','cache']){
  const {api,gesture,hide}=engine();gesture();
  const {ctx,musicOut,track}=api.state;
  ctx.currentTime=1;
  api.sfx('hit');
  let finish;
  if(action==='automatic')ctx.state='interrupted';
  else if(action==='denied')ctx.suspend=async()=>{throw Error('suspend declined')};
  else ctx.suspend=()=>new Promise(resolve=>{finish=resolve});
  if(action==='cache')gesture('pagehide');else hide(true);
  await Promise.resolve();
  assert.equal(musicOut.gain.value,0,action+' left the music audible');
  assert.equal(api.state.effects.size,0);
  ctx.currentTime+=.4;
  api.sfx('hit');
  api.configureAudio({musicVolume:.7,sfxVolume:.6});
  assert.equal(musicOut.gain.value,0,'settings must not reopen the hidden output');
  assert.equal(api.state.effects.size,0);
  if(action==='automatic'){
   ctx.state='running';ctx.dispatchEvent(new Event('statechange'));
   assert.equal(musicOut.gain.value,0);
  }
  if(action==='cache'){hide(true);gesture('pageshow');assert.equal(musicOut.gain.value,0)}
  hide(false);
  if(finish){ctx.state='suspended';finish();await Promise.resolve()}
  assert.equal(ctx.state,'running');
  assert.equal(api.state.track,track);
  assert.equal(musicOut.gain.value,.7);
  api.sfx('hit');assert.equal(api.state.effects.size,3);
  api.configureAudio({musicMuted:true});hide(true);hide(false);
  assert.equal(musicOut.gain.value,0,'return must preserve mute');
 }
});

test('Android focus waits for grant, cancels a pending fade on loss and ignores obsolete grants',()=>{
 let focus;
 const calls=[],plugin={
  addListener(type,fn){assert.equal(type,'focus');focus=fn},
  async setActive(data){calls.push(data)}
 };
 const {api,gesture,hide}=engine(true,{Capacitor:{Plugins:{SproutAudio:plugin}}});
 assert.equal(calls.length,0);
 // Node resets eventPhase between its EventTarget listeners. Model the
 // browser's capture and target phases on the same pending focus request.
 const down={type:'pointerdown',eventPhase:1};
 api.unlockAudio(down);
 down.eventPhase=2;api.sfx('click');
 // A delayed focus grant may give feedback on a tap but must not start
 // an obsolete combat animation's charge, projectile or hit.
 for(const name of ['plant:14:release','boss:meteor:charge:7','foe:46:hit'])api.sfx(name);
 down.eventPhase=0;
 const {ctx,track,musicOut,effects,releases}=api.state;
 assert.equal(ctx.state,'suspended');assert.equal(effects.size,0);assert.equal(musicOut.gain.value,0);
 assert.equal(calls.length,1);assert.equal(calls[0].active,true);
 const send=(state,generation=calls.at(-1).generation)=>focus({state,generation});
 send('granted');
 assert.equal(ctx.state,'running');assert.equal(effects.size,1);
 ctx.currentTime=.02;
 ctx.state='interrupted';ctx.dispatchEvent(new Event('statechange'));
 assert.equal(releases.size,1);
 send('interrupted');gesture();
 assert.equal(releases.size,0);assert.equal(calls.length,1);
 assert.equal(musicOut.gain.value,0);assert.equal(effects.size,0);
 ctx.state='running';ctx.dispatchEvent(new Event('statechange'));
 assert.equal(ctx.state,'suspended');
 send('granted');assert.equal(ctx.state,'running');
 send('denied');send('granted');
 assert.equal(ctx.state,'suspended');
 gesture();assert.equal(calls.length,2);send('granted');
 assert.equal(ctx.state,'running');
 hide(true);assert.equal(calls.at(-1).active,false);hide(false);
 send('granted',1);assert.equal(ctx.state,'suspended');
 send('granted');assert.equal(ctx.state,'running');
 api.configureAudio({musicMuted:true,sfxMuted:true});
 assert.equal(calls.at(-1).active,false);assert.equal(ctx.state,'suspended');
 api.configureAudio({musicMuted:false});
 assert.equal(calls.at(-1).active,true);send('granted');
 assert.equal(ctx.state,'running');assert.equal(api.state.track,track);
});

test('iOS ambient session handles system recovery before or after visibility restoration',()=>{
 const session=new EventTarget();
 const {api,gesture,hide}=engine(true,{navigator:{audioSession:session}});
 assert.equal(session.type,'ambient');
 const set=state=>{session.state=state;session.dispatchEvent(new Event('statechange'))};
 gesture();const {ctx,musicOut,track}=api.state;
 for(const early of [true,false]){
  api.sfx('hit');set('interrupted');gesture();
  assert.equal(ctx.state,'suspended');assert.equal(musicOut.gain.value,0);
  assert.equal(api.state.effects.size,0);
  hide(true);
  if(early)set('inactive');else hide(false);
  assert.equal(ctx.state,'suspended');
  if(early)hide(false);else set('active');
  assert.equal(ctx.state,'running');assert.equal(api.state.track,track);
 }
});

function mobileAudio(){
 let notify;
 const session=new EventTarget(),tasks=[];
 const App={addListener(type,listener){
  assert.equal(type,'appStateChange');notify=isActive=>listener({isActive});
 }};
 const player=engine(true,{Capacitor:{Plugins:{App}},navigator:{audioSession:session}},
  (fn,delay)=>tasks.push({fn,delay}));
 const tick=ms=>{
  const due=tasks.filter(task=>task.delay===ms);
  for(const task of due){tasks.splice(tasks.indexOf(task),1);task.fn()}
 };
 return {...player,notify,session,tasks,tick};
}

test('shell foreground, page cache and visibility gates agree even with a lost session notification',()=>{
 const {api,notify,session,hide,gesture,contexts,tick}=mobileAudio();
 notify(false);gesture();notify(true);
 assert.equal(contexts.length,0);
 api.musicScene('battle');gesture();api.sfx('warning');
 const {ctx,musicOut,track,effects}=api.state;
 notify(false);assert.equal(ctx.state,'suspended');assert.equal(effects.size,0);
 gesture('focus');gesture('pageshow');gesture('click');
 assert.equal(ctx.state,'suspended');
 hide(true);gesture('pagehide');notify(true);hide(false);
 assert.equal(ctx.state,'suspended');
 session.state='interrupted';session.dispatchEvent(new Event('statechange'));
 gesture('pageshow');tick(120);
 assert.equal(musicOut.gain.value,0);assert.equal(ctx.state,'suspended');
 session.state='active'; // State changed while JS was frozen. No event.
 tick(480);notify(true);gesture('pageshow');
 assert.equal(ctx.state,'running');assert.equal(musicOut.gain.value,.2);
 assert.equal(track,api.state.track);assert.equal(ctx.sources.filter(s=>s.loop).length,1);
 api.sfx('warning');assert.equal(effects.size,2);
});

test('app-only and overlapping departures pause once per visit even without an audio device',()=>{
 const {window,contexts,notify,hide,gesture}=mobileAudio();
 let pauses=0;
 window.addEventListener('sproutbackground',()=>pauses++);
 notify(false);notify(false);hide(true);gesture('pagehide');
 notify(true);hide(false);notify(false);gesture('pageshow');
 assert.equal(pauses,1);
 notify(true);gesture('pagehide');gesture('pageshow');
 hide(true);hide(false);notify(false);notify(true);
 assert.equal(pauses,4);
 assert.equal(contexts.length,0);
});

test('a late running notification restores music after a missed iOS session event',()=>{
 const {api,gesture,notify,session,tick,contexts}=mobileAudio();
 api.musicScene('battle');gesture();api.sfx('warning');
 const {ctx,track,musicOut,effects}=api.state;
 notify(false);
 session.state='interrupted';notify(true);
 tick(120);tick(480);tick(1200);
 assert.equal(api.state.recovery,null);
 assert.equal(ctx.state,'suspended');assert.equal(musicOut.gain.value,0);
 // Only the audio device reports that a long interruption has ended.
 session.state='active';ctx.state='running';ctx.dispatchEvent(new Event('statechange'));
 assert.equal(musicOut.gain.value,.2);assert.equal(effects.size,0);
 assert.equal(api.state.track,track);assert.equal(contexts.length,1);
 assert.equal(ctx.sources.filter(s=>s.loop).length,1);
 api.sfx('hit');assert.equal(effects.size,3);
});

test('a late suspended device recovers after the foreground retries ended unless the app left again',()=>{
 for(const exit of [true,false]){
  const {api,gesture,notify,tick,contexts,tasks}=mobileAudio();
  api.musicScene('battle');gesture();
  const {ctx,track,effects}=api.state;
  notify(false);notify(true);
  ctx.currentTime=2;tick(120);tick(480);tick(1200);
  assert.equal(api.state.recovery,null);
  api.sfx('warning');
  // Web Audio can change *after* the shell and document both reported
  // foreground. No further visibility, session or gesture event is coming.
  ctx.state='suspended';ctx.dispatchEvent(new Event('statechange'));
  assert.equal(effects.size,0);
  if(exit)notify(false);
  tick(120);ctx.currentTime+=.3;tick(480);tick(1200);
  assert.equal(ctx.state,exit?'suspended':'running');
  assert.equal(api.state.track,track);assert.equal(contexts.length,1);
  assert.equal(ctx.sources.filter(s=>s.loop).length,1);
  assert.equal(tasks.length,0);
  api.sfx('hit');assert.equal(effects.size,exit?0:3);
 }
});

test('automatic foreground retry recovers a rejected resume and a late suspension, respecting mute and exit',async()=>{
 const {api,gesture,notify,tick,tasks}=mobileAudio();
 gesture();const {ctx,track,musicOut}=api.state;
 api.configureAudio({musicMuted:true});notify(false);
 const resume=ctx.resume;
 ctx.resume=()=>Promise.reject(Error('audio route not ready'));
 notify(true);await Promise.resolve();
 assert.equal(ctx.state,'suspended');
 ctx.resume=resume;tick(120);
 assert.equal(ctx.state,'running');assert.equal(musicOut.gain.value,0);
 ctx.state='suspended';ctx.dispatchEvent(new Event('statechange'));tick(480);
 assert.equal(ctx.state,'running');assert.equal(track,api.state.track);
 api.sfx('click');assert.equal(api.state.effects.size,1);
 notify(false);tick(1200);
 assert.equal(ctx.state,'suspended');assert.equal(tasks.length,0);
 assert.equal(api.state.effects.size,0);
});

test('a stalled running clock gets one cycle with no duplicate loop, and a later hide wins',async()=>{
 for(const hideDuringCycle of [true,false]){
  const {api,gesture,notify,tick,tasks,contexts}=mobileAudio();
  gesture();const {ctx,track}=api.state;
  notify(false);notify(true);gesture('focus');gesture('pageshow');
  let finish,cycles=0;
  ctx.suspend=()=>new Promise(done=>{cycles++;finish=()=>{ctx.state='suspended';done()}});
  tick(120);tick(480);
  assert.equal(cycles,1);
  if(hideDuringCycle){delete ctx.suspend;notify(false)}
  finish();await Promise.resolve();tick(1200);
  assert.equal(ctx.state,hideDuringCycle?'suspended':'running');
  assert.equal(api.state.track,track);assert.equal(contexts.length,1);
  assert.equal(ctx.sources.filter(s=>s.loop).length,1);assert.equal(tasks.length,0);
 }
});
