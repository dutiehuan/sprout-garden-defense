// The menu is a lilting 6/8 tune. The battle theme has a straight 4/4 beat.
// Rows contain a chord followed by one melody note per eighth (0 = rest).
const musicTracks={
 menu:{step:.31,bars:[
  [48,52,55, 76,79,0,81,79,76],
  [43,47,50, 74,0,71,74,79,0],
  [45,48,52, 72,76,0,79,76,72],
  [40,43,47, 71,0,67,71,0,0],
  [41,45,48, 69,72,77,81,0,79],
  [48,52,55, 76,0,72,79,0,76],
  [50,53,57, 77,76,74,69,72,0],
  [43,47,50, 71,74,79,74,0,0],
  // Answer the opening phrase in a lower register, with space for the plucks.
  [48,52,55, 72,0,76,79,0,76],
  [47,50,55, 74,71,0,67,0,71],
  [45,48,52, 72,0,69,76,74,72],
  [43,48,52, 67,0,0,64,67,0],
  [41,45,48, 69,72,0,77,79,81],
  [40,43,48, 79,0,76,72,0,67],
  [38,41,45, 69,74,0,77,76,74],
  [43,47,50, 71,0,67,74,0,0]
 ]},
 battle:{step:.235,bars:[
  [45,48,52, 69,0,76,72,0,76,0,79],
  [41,45,48, 77,0,72,0,69,72,77,0],
  [38,41,45, 74,0,77,81,0,77,74,0],
  [40,43,47, 71,74,0,71,76,0,0,67],
  [45,48,52, 69,0,76,72,0,79,81,0],
  [48,52,55, 79,0,76,79,0,76,72,0],
  [41,45,48, 77,76,0,72,69,0,72,74],
  [40,44,47, 76,0,71,68,0,71,76,0],
  [45,48,52, 81,0,0,76,79,0,76,72],
  [43,47,50, 74,0,71,0,67,0,71,74],
  [41,45,48, 77,76,72,0,69,0,72,0],
  [40,43,47, 71,0,0,67,71,74,76,0],
  [38,41,45, 74,0,69,72,0,74,77,0],
  [45,48,52, 76,0,81,0,79,76,72,0],
  [41,45,48, 69,0,72,0,77,0,76,72],
  [40,44,47, 71,68,0,71,76,0,0,0]
 ]}
};

// Mix each score once, then let Web Audio loop it on its own clock. Short
// instrument samples are reused within a score and tails wrap into bar one.
function renderMusicBuffer(ctx,mode){
 const {bars,step}=musicTracks[mode],battle=mode==='battle';
 const rate=22050,beat=Math.round(step*rate),meter=bars[0].length-3;
 const buffer=ctx.createBuffer(1,beat*meter*bars.length,rate);
 const mix=buffer.getChannelData(0),samples=new Map();
 function play(start,voice,key,level){
  const id=voice+key;
  let sample=samples.get(id);
  if(!sample){
   const duration={lead:2.3,pluck:1.6,bass:2.4,kick:.68,snare:.5,hat:.21}[voice];
   const pitch=440*2**((key-69)/12),speed=2*Math.PI*pitch/rate;
   sample=new Float32Array(Math.round(duration*beat));
   const decay=Math.exp(-5/sample.length);
   // Recur from sin(-step), sin(0) for each short pitched note. This keeps
   // the first menu gesture and battle transition free of per-sample trig.
   const harmonic=voice==='lead'&&!battle?2*speed:3*speed;
   const strength=voice==='lead'?(battle ? .36 : .24):voice==='pluck' ? .28 : 0;
   const fundamentalStep=2*Math.cos(speed),harmonicStep=2*Math.cos(harmonic);
   let prev=-Math.sin(speed),base=0,prevHigh=-Math.sin(harmonic),high=0;
   let amp=1,noise=137;
   for(let i=0;i<sample.length;i++,amp*=decay){
    let wave;
    if(voice==='kick'){
     const t=i/rate;
     wave=Math.sin(2*Math.PI*t*(109-40*t/.16));
    }else if(voice==='hat'||voice==='snare'){
     noise=(Math.imul(noise,1664525)+1013904223)>>>0;
     wave=noise/2147483648-1;
     if(voice==='snare')wave=.75*wave+.25*Math.sin(i/rate*1180);
    }else{
     wave=base+amp*strength*high;
     const next=fundamentalStep*base-prev,nextHigh=harmonicStep*high-prevHigh;
     prev=base;base=next;prevHigh=high;high=nextHigh;
    }
    sample[i]=wave*amp*Math.min(1,i/100,(sample.length-i-1)/200);
   }
   samples.set(id,sample);
  }
  for(let i=0,j=start*beat;i<sample.length;i++,j++){
   if(j===mix.length)j=0;
   mix[j]+=level*sample[i];
  }
 }
 bars.forEach((bar,b)=>{
  const answer=b>=bars.length/2;
  const pattern=battle?(answer?[0,1,2,1,2,1,0,1]:[0,2,1,2,0,2,1,2]):
   (answer?[2,1,0,1,0,1]:[0,1,2,1,2,1]);
  for(let i=0;i<meter;i++){
   const start=b*meter+i,key=bar[3+i],accent=i%(meter/2)===0;
   // Shape each four-bar phrase and leave headroom for the answering line.
   const phrase=[1,.94,1.02,.89][b%4];
   if(key)play(start,'lead',key,phrase*(accent ? .32 : battle ? .266 : .247));
   play(start,'pluck',bar[pattern[i]]+12,key ? .084 : .125);
   if(accent)play(start,'bass',battle?bar[answer&&i?2:0]:bar[i===0?0:2]-12,.21);
   if(battle){
    if(accent||i===7&&b%2)play(start,'kick',0,.2);
    if(i===2||i===6)play(start,'snare',0,i===2 ? .1 : .114);
    if(i%2)play(start,'hat',0,i%4===1 ? .029 : .021);
    if(answer&&!key&&i%2)play(start,'pluck',bar[2]+12,.063);
   }else if(!key&&i){
    // A soft upper-register reply in the spaces between the menu bells.
    play(start,'pluck',bar[answer?2:1]+24,answer ? .061 : .043);
   }
  }
 });
 return buffer;
}

let audioState,musicMode='menu',musicMuted=false,sfxMuted=false,musicVolume=.2,sfxVolume=.48;
let audioPageHidden=false,audioAppInactive=false,audioSession,appInBackground=false;
function audioAway(){return audioPageHidden||audioAppInactive||!!document.hidden}
// Capacitor exposes this plugin only on Android. An interrupted session must
// stay silent even if a WebView reports running before the system grants focus.
let nativeFocus,focusState='idle',focusGeneration=0;
function focusBlocked(){
 // WKWebView can drop a statechange notification while JS is frozen.
 return audioAway()||audioSession?.state==='interrupted'||!!nativeFocus&&focusState!=='granted';
}
function syncFocus(retry=false){
 if(!nativeFocus)return;
 const active=!!audioState&&!!(musicGain()||sfxGain())&&!audioAway();
 if(active ? focusState!=='idle'&&!(retry&&focusState==='denied') : focusState==='idle')return;
 const generation=++focusGeneration;
 focusState=active?'pending':'idle';
 if(audioState)audioState.focusCues=audioState.focusGesture=null;
 const failed=()=>{
  if(active&&generation===focusGeneration){
   focusState='denied';
   audioVisibility();
  }
 };
 try{nativeFocus.setActive({active,generation}).catch(failed)}catch{failed()}
}
function listenFocus(){
 // AppPlugin is present in both mobile shells. iOS may resign active
 // without hiding its document, e.g. while opening Control Center.
 window.Capacitor?.Plugins?.App?.addListener?.('appStateChange',({isActive})=>{
  audioAppInactive=!isActive;
  updateVisibility();
 });
 nativeFocus=window.Capacitor?.Plugins?.SproutAudio;
 if(nativeFocus){
  nativeFocus.addListener('focus',({generation,state})=>{
   if(generation!==focusGeneration||focusState==='idle'||focusState==='denied')return;
   focusState=state;
   if(audioState)audioState.focusGesture=null;
   if(state!=='granted'&&audioState)audioState.focusCues=null;
   audioVisibility();
   if(state==='granted')watchAudioRecovery();
  });
 }else{
  // In WKWebView use the OS-backed Audio Session API where available. Keep
  // the ambient game category so the iPhone mute switch remains effective.
  audioSession=window.navigator?.audioSession;
  if(!audioSession)return;
  audioSession.addEventListener?.('statechange',()=>{
   if(audioSession.state==='interrupted'||audioState?.hidden)updateVisibility();
  });
  try{audioSession.type='ambient'}catch{}
 }
}
function updateVisibility(){
 syncFocus();
 audioVisibility();
 watchAudioRecovery();
 // WKWebView may only send the shell event. Treat overlapping page, app
 // and document notifications as one departure, even before audio unlock.
 const away=audioAway();
 if(away!==appInBackground){
  appInBackground=away;
  if(away)window.dispatchEvent(new Event('sproutbackground'));
 }
}
function watchAudioRecovery(){
 // The web view can foreground before the device. Retry briefly, never
 // from the game loop. A later visit or a replacement device owns its own
 // checks. Native denial and session interruptions always take priority.
 if(!audioState)return;
 if(audioAway()||nativeFocus&&focusState!=='granted'){
  audioState.recovery=null;
  return;
 }
 if(audioState.recovery)return;
 const {ctx}=audioState,visit=audioState.recovery={};
 const initialTime=ctx.currentTime;
 for(const delay of [120,480,1200])setTimeout(()=>{
  if(audioState?.recovery!==visit)return;
  if(delay===1200)audioState.recovery=null;
  if(audioAway()||!musicGain()&&!sfxGain())return;
  if(focusBlocked()||audioState.hidden||ctx.state!=='running'){
   audioVisibility();
  }else if(delay===480&&ctx.currentTime===initialTime){
   // Some devices report running with a stalled audio clock. Cycle that
   // same context once, keeping the loop and checking focus again on return.
   const restore=()=>{if(audioState?.ctx===ctx)audioVisibility()};
   try{ctx.suspend().then(restore,restore)}catch{}
  }
 },delay);
}
function audioRamp(param,value,now,duration,current=param.value){
 // Keep the incoming ramp up to this sample. Removing its endpoint
 // outright can expose the previous level for one sample on a fast drag.
 if(param.cancelAndHoldAtTime)param.cancelAndHoldAtTime(now);
 else {
  // Without cancelAndHold, trim the incoming ramp at its current level.
  // A set event alone would replace it with a step at the block boundary.
  param.cancelScheduledValues(now);
  param.linearRampToValueAtTime(current,now);
 }
 param.setValueAtTime(current,now);
 param.linearRampToValueAtTime(value,now+duration);
}
function musicGain(){return musicMuted?0:musicVolume}
function sfxGain(){return sfxMuted?0:sfxVolume}
// A single failed stop or fade must not strand the rest of a round's cues.
// Disconnect even if the device refuses to reschedule this source's stop.
function dropVoice(effects,source,now){
 effects.delete(source);
 try{source.stop(now)}catch{}
 try{source.disconnect()}catch{}
}
// A set event can fall one sample late when currentTime * sampleRate
// rounds above a block boundary. End the ramp at the current frame so
// the bus and filtered tails start the hidden block at zero.
function silenceAudioGain(gain,now){
 gain.cancelScheduledValues(now);
 gain.linearRampToValueAtTime(0,now);
}
function releaseLevel({start,end,peak},now){
 const attack=start+.006;
 return now<attack ? peak*((now-start)/.006)
  : peak*(.0001/peak)**((now-attack)/(end-attack));
}
function retireEffects(reason){
 const {ctx,effects,last,pending}=audioState;
 if(ctx.state==='closed')return;
 if(pending){
  if(reason==='scene'){
   for(const name of pending.cues.keys())if(name!=='click')pending.cues.delete(name);
  }else audioState.pending=null;
 }
 const now=ctx.currentTime;
 // A muted output can be enabled again on the very next input. Sever the
 // skill sends here, including future pulses and frozen de-click tails.
 if(reason==='mute'){
  for(const [source,node] of audioState.releases){
   try{node.disconnect()}catch{}
   dropVoice(audioState.releases,source,now);
  }
  for(const [source,voice] of effects)if(voice.name.includes(':')){
   try{voice.node.disconnect()}catch{}
   dropVoice(effects,source,now);
  }
 }
 if(reason==='suspend'){
  // Combat can keep requesting sounds while the clock is frozen. Clear
  // once in place, including cooldowns whose short voices already ended.
  const muted=focusBlocked(),releases=audioState.releases;
  if(muted&&releases.size){
   for(const [source,node] of releases){
    try{node.disconnect()}catch{}
    dropVoice(releases,source,now);
   }
  }
  if(effects.size){
   for(const [source,voice] of effects){
    const {gain,node}=voice;
    // Low-pass filters can ring after stop(). Silence each old voice after
    // its filter, even if resume and the next hit share this same sample.
    try{
     // A visible, frozen mixer has no samples available before the cut.
     // De-click the currently sounding part within the first block back.
     // Never carry a delayed onset, a hidden page or lost focus across it.
     if(!muted&&!voice.retired&&voice.start<now&&voice.end>now){
      const fade=Math.min(.001,96/ctx.sampleRate,voice.end-now);
      audioRamp(gain,0,now,fade,releaseLevel(voice,now));
      source.stop(now+fade);
      releases.set(source,node);
      source.onended=()=>releases.delete(source);
      continue;
     }
     // Even a zero-ended ramp can round to a tiny residue at 96 kHz.
     // These voices are never reused. Remove their output path as well.
     try{node.disconnect()}catch{}
     silenceAudioGain(gain,now);
     source.stop(now);
    }catch{dropVoice(effects,source,now)}
   }
   effects.clear();
  }
  for(const name in last)delete last[name];
  return;
 }
 for(const [source,voice] of effects){
  // Keep the button feedback that initiated navigation. Stop delayed notes
  // before they start and release sounding voices without a waveform jump.
  if(voice.retired||reason==='scene'&&voice.name==='click')continue;
  voice.retired=true;
  try{
   if(voice.start>=now)source.stop(now);
   else if(voice.end>now+.012){
    // A native hold can lose the entire release at a fractional frame
    // boundary. gain.value can be one sample behind. Anchor both paths to
    // the scheduled attack or exponential decay at this mixer's time.
    audioRamp(voice.gain,0,now,.012,releaseLevel(voice,now));
    source.stop(now+.012);
   }
  }catch{dropVoice(effects,source,now)}
 }
 audioState.last=Object.create(null);
 if(reason==='scene')audioState.last.click=last.click;
}
function configureAudio(options={}){
 const previousMusic=musicGain(),previousSfx=sfxGain();
 if(Object.hasOwn(options,'musicMuted'))musicMuted=!!options.musicMuted;
 if(Object.hasOwn(options,'sfxMuted'))sfxMuted=!!options.sfxMuted;
 if(Number.isFinite(options.musicVolume))musicVolume=Math.min(1,Math.max(0,options.musicVolume));
 if(Number.isFinite(options.sfxVolume))sfxVolume=Math.min(1,Math.max(0,options.sfxVolume));
 if(!audioState)return;
 const {ctx,out,musicOut}=audioState;
 // A slider sends both channels. Repeating the same target would restart
 // the other channel's fade on every input and delay silence.
 if(previousSfx!==sfxGain()){
  if(!sfxGain()){
   audioState.focusCues=null;
   retireEffects('mute');
  }
  // After all voices disconnect, gain.value may stay at the old level.
  // Reconstruct the interrupted fade on this mixer's clock, even mid-block.
  const now=ctx.currentTime,fade=audioState.effectsFade,duration=.035;
  const level=fade&&now<fade.start+duration
   ? fade.from+(previousSfx-fade.from)*((now-fade.start)/duration) : previousSfx;
  audioRamp(out.gain,sfxGain(),now,duration,level);
  audioState.effectsFade={start:now,from:level};
 }
 if(previousMusic!==musicGain()){
  if(!audioState.hidden)audioRamp(musicOut.gain,musicGain(),ctx.currentTime,.12);
  musicScene(musicMode);
 }
 if(nativeFocus&&!!(previousSfx||previousMusic)!==!!(sfxGain()||musicGain()))updateVisibility();
}
function musicScene(mode,{newRound=false}={}){
 if(mode!=='menu'&&mode!=='battle'&&mode!==null)return;
 // Compare requested scenes, even with music disabled. The result screen
 // (null) keeps the final impact and fanfare until the next menu or battle.
 // A seat change starts a new fight with the same theme and playhead.
 if(audioState&&mode&&(newRound||mode!==musicMode))retireEffects('scene');
 if(audioState?.focusCues&&mode&&(newRound||mode!==musicMode)){
  for(const name of audioState.focusCues.keys())if(name!=='click')audioState.focusCues.delete(name);
 }
 musicMode=mode;
 if(!audioState)return;
 // A new song may allocate its first buffer in the middle of a menu action.
 // Finish that action even if audio must wait for the next gesture.
 try{playTheme(mode)}catch(error){discardDevice(audioState.ctx,error)}
}
function playTheme(mode){
 const {ctx,track,musicOut,buffers,tails}=audioState;
 if(audioState.musicMode===mode)return;
 // Synthesis can take several frames. Start both ramps on the same audio tick.
 const buffer=mode&&!musicMuted&&musicVolume&&(buffers[mode]??=renderMusicBuffer(ctx,mode));
 const now=ctx.currentTime;
 if(track){
  // gain.value can still be the node default (1) within its first audio block.
  const level=track.level+(1-track.level)*Math.min(1,(now-track.start)/track.duration);
  audioRamp(track.fade.gain,0,now,.35,level);
  track.source.stop(now+.36);
  tails[audioState.musicMode]={source:track.source,origin:track.origin,at:now,level};
  audioState.track=null;
  audioState.musicMode=null;
 }
 if(!buffer)return;
 // Reverse an unfinished switch at the same sample and gain. A scheduled
 // stop cannot be cancelled, so hand off rather than layering a second copy.
 const tail=tails[mode];
 let origin=now,level=0;
 if(tail&&now-tail.at<.35){
  tail.source.stop(now);
  origin=tail.origin;
  level=tail.level*(1-(now-tail.at)/.35);
 }
 delete tails[mode];
 const source=ctx.createBufferSource(),fade=ctx.createGain();
 source.buffer=buffer;
 source.loop=true;
 source.connect(fade);fade.connect(musicOut);
 // A source can emit its first sample just before the scheduled gain event
 // on a block boundary. Start the new node at the same level as its ramp.
 fade.gain.value=level;
 fade.gain.setValueAtTime(level,now);
 // A result screen can clear track while the other song is still audible.
 // Finish that fade before reaching full gain, even on an immediate retry.
 const other=tails[mode==='menu'?'battle':'menu'];
 const remaining=other?.level ? .35-(now-other.at) : 0;
 const duration=track ? .48 : Math.max(.065,remaining);
 fade.gain.linearRampToValueAtTime(1,now+duration);
 source.start(now,(now-origin)%buffer.duration);
 audioState.track={source,fade,origin,start:now,level,duration};
 audioState.musicMode=mode;
}
function connectMixer(ctx,out,musicOut){
 // Preserve the normal mix exactly. Round only the peaks above 80% when
 // several explosions and the music coincide at high volume.
 const master=ctx.createWaveShaper(),curve=new Float32Array(1025);
 for(let i=0;i<curve.length;i++){
  const x=2*i/(curve.length-1)-1,excess=Math.max(0,Math.abs(x)-.8);
  curve[i]=x-Math.sign(x)*2.5*excess*excess;
 }
 master.curve=curve;
 out.connect(master);musicOut.connect(master);master.connect(ctx.destination);
}
function discardDevice(ctx,error){
 // Missing Web Audio methods cannot be repaired by reopening on every tap.
 // Transient device and buffer failures can. Keep the requested scene.
 audioState=error instanceof TypeError?null:undefined;
 syncFocus();
 try{ctx.close().catch(()=>{})}catch{}
}
function unlockAudio(event){
 if(audioAway()||audioState===null)return;
 let ctx=audioState?.ctx;
 try{
  const Context=window.AudioContext||window.webkitAudioContext;
  if(!Context)return;
  if(!ctx||ctx.state==='closed'){
   // Device creation can fail temporarily. Retry on the next gesture only.
   try{ctx=new Context()}catch{audioState=undefined;return}
   const out=ctx.createGain(),musicOut=ctx.createGain();
   out.gain.value=sfxGain();
   musicOut.gain.value=musicGain();
   connectMixer(ctx,out,musicOut);
   const noise=ctx.createBuffer(1,Math.ceil(ctx.sampleRate*.95),ctx.sampleRate),samples=noise.getChannelData(0);
   // Reopening a device must not consume the game's random sequence.
   let seed=7261;
   for(let i=0;i<samples.length;i++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    samples[i]=seed/2147483648-1;
   }
   audioState={ctx,out,musicOut,hidden:false,noise,noiseIndex:0,effects:new Map(),releases:new Map(),last:Object.create(null),hitIndex:0,
    musicMode:null,track:null,buffers:{},tails:{}};
   // The audio device can be interrupted while the page stays visible.
   // Discard frozen effects even if the system later resumes on its own.
   ctx.addEventListener?.('statechange',()=>{
    if(ctx!==audioState?.ctx)return;
    if(ctx.state==='suspended'||ctx.state==='interrupted'){
     // The statechange task can arrive after pointerdown has already
     // retired frozen voices and queued fresh feedback for touchend.
     if(!audioState.pending||focusBlocked())retireEffects('suspend');
     // A delayed route change can also report "suspended" after every
     // foreground retry finished. Recheck either state while still visible.
     watchAudioRecovery();
    }
    // After a long interruption the device can be the only source of
    // a recovery event. Recheck focus and reopen the muted music bus too.
    else if(ctx.state==='running')audioVisibility();
   });
  }
  syncFocus(!!event);
  if(nativeFocus&&focusState==='pending')audioState.focusGesture=event;
  audioVisibility(event);
  musicScene(musicMode);
 }catch(error){discardDevice(ctx,error)}
}
// A new input or combat tick can observe recovery even before statechange
// or the resume promise. Clear first so the next cue never replays the queue.
function flushGestureCues(){
 const {ctx,pending,focusCues}=audioState;
 if((!pending&&!focusCues)||ctx.state!=='running'||focusBlocked())return;
 audioState.pending=null;
 audioState.focusCues=null;
 const now=Date.now();
 for(const cues of [pending?.cues,focusCues])if(cues)for(const [name,at] of cues)if(now-at<150)sfx(name);
}
function audioVisibility(gesture){
 if(!audioState)return;
 const {ctx}=audioState;
 const hidden=focusBlocked();
 // Suspending the clock also freezes delayed warning notes and hit cooldowns.
 // Keep the music playhead, but discard effects from before the app switch.
 const paused=ctx.state==='suspended'||ctx.state==='interrupted';
 // Drop frozen voices on the first resume attempt, including when the
 // gesture precedes statechange. Later attempts share the fresh feedback.
 if(hidden||(paused&&!audioState.pending))retireEffects('suspend');
 if(ctx.state==='closed')return hidden?undefined:unlockAudio();
 // A background WebView may delay or refuse suspend(), or the OS may
 // resume the clock before statechange. Silence the music bus independently.
 if(audioState.hidden!==hidden){
  audioState.hidden=hidden;
  const gain=audioState.musicOut.gain,now=ctx.currentTime;
  if(hidden){
   silenceAudioGain(gain,now);
  }else audioRamp(gain,musicGain(),now,.035,0);
 }
 let change;
 try{
  if(hidden&&ctx.state==='running')change=ctx.suspend();
  if(!hidden&&paused)change=ctx.resume();
 }catch{return}
 if(!hidden&&ctx.state==='running')flushGestureCues();
 // A WebView may require touchend or click to unlock the pointerdown cue.
 // Retry on each gesture, but let the first successful resume drain it once.
 let pending=audioState.pending;
 if(!hidden&&gesture&&paused&&change&&ctx.state!=='running'){
  pending=audioState.pending??={cues:new Map(),attempts:0};
  pending.gesture=gesture;
 }
 if(pending&&change)pending.attempts++;
 function settled(){
  if(!pending||audioState?.pending!==pending)return;
  if(ctx.state==='running')flushGestureCues();
  else if(!--pending.attempts){
   // A native pointer event can run the rejection microtask between
   // capture and the target. Let the answer handler queue its cue first.
   if(pending.gesture?.eventPhase)setTimeout(finishGesture,0);
   else finishGesture();
  }
 }
 function finishGesture(){
  if(audioState?.pending!==pending||pending.attempts)return;
  if(ctx.state==='running')return flushGestureCues();
  // Keep only the cue timestamps through touchend or click.
  const type=pending.gesture?.type;
  if(pending.cues.size&&(type==='pointerdown'||type==='touchend')){
   const retry=audioState.pending={cues:pending.cues,attempts:0};
   setTimeout(()=>{
    if(audioState?.pending===retry&&!retry.attempts)audioState.pending=null;
   },150);
  }else audioState.pending=null;
 }
 // A quick app switch can finish before the audio thread changes state.
 change?.then(()=>{
  settled();
  if(ctx===audioState?.ctx&&hidden!==focusBlocked())audioVisibility();
 },settled);
}
if(typeof window!=='undefined'&&window.addEventListener){
 listenFocus();
 // Touch WebViews can require the end of the gesture. Retry on the next
 // gesture after an interruption without ever starting audio on page load.
 for(const event of ['pointerdown','touchend','keydown','click'])
  window.addEventListener(event,unlockAudio,{capture:true,passive:true});
 document.addEventListener('visibilitychange',updateVisibility);
 window.addEventListener('focus',updateVisibility);
 window.addEventListener('pagehide',()=>{audioPageHidden=true;updateVisibility()});
 window.addEventListener('pageshow',()=>{audioPageHidden=false;updateVisibility()});
}

// Stable seed ID -> material, Hz, rise, fall, answer pitch, contact sweep,
// harmonics 2–4 (% of fundamental), then the two answering onsets in ms for each stage.
// The first attack of every stage is locked to the corresponding game event.
const plantVoices=[
 ['halo',  523,1.60,.85,1.48, [ .95,1.51], [18, 4, 2], [118,301], [ 13,112], [ 23,165]], // 0 向日葵 · 晨光泛铃
 ['pod',   408,1.28,.31,1.16, [ .89, .23], [ 7,29, 3], [ 54,108], [ 61,122], [  6, 65]], // 1 豌豆弓手 · 豆荚三连
 ['ice',   758,1.33,.59, .76, [1.29, .58], [ 3,11, 7], [104,168], [  7, 53], [ 36,122]], // 2 寒冰弓手 · 冰棱脆响
 ['log',   168,1.18,.44,1.32, [1.26, .61], [46,19,11], [157,241], [ 28,129], [  3,183]], // 3 坚果盾卫 · 厚木扣盾
 ['ember', 213,2.22,.25, .67, [ .91, .31], [39,31,16], [ 71,262], [ 89,113], [ 15, 86]], // 4 樱桃炸弹 · 短芯闷爆
 ['prism', 615,1.85,.67,1.38, [1.56, .66], [ 9,20, 5], [ 82,224], [ 43,102], [ 48,138]], // 5 星芒兰 · 星轨折弦
 ['drop',  683,1.47,1.27,1.53, [ .69,1.34], [21, 2, 1], [133,210], [ 18, 91], [ 68,153]], // 6 铃露草 · 泉滴回弹
 ['flame', 292,1.94,.49,1.28, [1.45, .29], [32,12, 9], [ 89,149], [ 14, 72], [  1,107]], // 7 火绒椒 · 旋焰卷风
 ['quill', 474,1.39,.39, .68, [1.21, .48], [ 5,33, 6], [ 43, 92], [ 22, 45], [ 55, 92]], // 8 刺栗卫 · 短刺连刮
 ['reed',  357,1.25,1.20,1.49, [ .83,1.26], [24,17, 2], [147,306], [ 71,134], [ 24,119]], // 9 双穗麦 · 双簧翻浪
 ['air',   553,1.64,.72, .82, [ .84, .55], [ 2, 7, 8], [ 96,255], [ 63,119], [  8,144]], // 10 风铃蕨 · 风铃掠尾
 ['spark', 329,2.16,.31,1.70, [1.74, .36], [ 6,42,12], [ 52,179], [ 24,100], [ 64, 93]], // 11 雷光莲 · 跳电断续
 ['hollow',249,1.44,.76,1.78, [1.53, .49], [12,35, 1], [169,282], [  3,111], [ 43,190]], // 12 月霜菇 · 空腔月蚀
 ['pod',   239,1.83,.45,1.63, [ .77, .32], [52, 7, 3], [ 95,172], [ 96,147], [  7, 99]], // 13 蜜柚炮 · 圆膛坠果
 ['quill', 634,1.21,.54,1.22, [1.05, .24], [15,23, 0], [ 62,205], [ 11, 62], [ 27, 59]], // 14 青竹镖 · 竹片斜削
 ['ice',   485,1.49,1.34,1.70, [1.31, .96], [10, 4,10], [158,331], [ 76,156], [ 75,182]], // 15 雪绒花 · 雪幕飘晶
 ['log',   226,1.48,.63, .78, [1.11, .68], [28,36, 8], [116,183], [ 37, 88], [ 88,147]], // 16 南瓜堡 · 瓜壳双扣
 ['air',   812,1.28,.94,1.29, [ .62,1.16], [ 6, 1, 3], [ 74,229], [ 27,118], [ 19, 83]], // 17 薄荷芽 · 清气轻拂
 ['prism', 432,2.14,.33, .59, [1.63, .22], [35, 5,11], [141,192], [ 56, 97], [ 10,176]], // 18 蓝莓星 · 坠星低弹
 ['halo',  691,1.26,1.18, .81, [ .79,1.42], [27, 5, 1], [ 75,126], [ 52, 86], [ 72,128]], // 19 金盏菊 · 金露双闪
 ['flame', 159,2.81,.36,1.62, [ .78, .36], [57,28,13], [148,308], [ 12, 82], [ 92,164]], // 20 龙鳞果 · 龙息长吼
 ['reed',  741,1.48,.64,1.08, [1.17, .74], [12,15, 2], [101,159], [ 46,122], [  5, 71]], // 21 白玉葱 · 玉管切风
 ['ember', 129,1.89,.87,1.74, [1.97, .53], [63,14,25], [ 88,276], [ 78,154], [ 46,141]], // 22 熔岩菇 · 岩浆鼓泡
 ['hollow',380,1.86,1.16, .74, [ .68,1.08], [ 4, 8, 1], [112,293], [ 15,132], [ 91,185]], // 23 棉花糖 · 绵云软垫
 ['drop',  537,1.87,.52, .69, [1.44, .64], [ 7, 2,14], [ 87,135], [ 33, 70], [ 29,157]], // 24 水晶梨 · 水镜裂珠
 ['quill', 321,1.72,.94,1.52, [ .93, .52], [22,38, 6], [116,289], [ 61,137], [ 37, 96]], // 25 琥珀松 · 松脂黏落
 ['hollow',456,1.17,.55,1.58, [ .81, .35], [ 3,25, 2], [ 79,199], [ 66,112], [ 86,161]], // 26 夜香藤 · 暗藤拨弦
 ['flame', 397,1.83,.95, .84, [1.37, .33], [41,13, 5], [ 94,155], [ 55, 81], [  2, 56]], // 27 赤焰葱 · 焰鞭回抽
 ['reed',  471,1.91,.83,1.71, [1.23, .91], [ 2,32, 1], [132,252], [ 47,138], [ 52,145]], // 28 芦苇笛 · 苇管回旋
 ['pod',   302,1.38,1.52,1.27, [ .74,1.57], [37, 6, 1], [136,208], [ 25, 75], [ 63,118]], // 29 蜂蜜瓜 · 蜜滴上弹
 ['prism', 760,1.44,1.12, .69, [ .93,1.28], [16, 8, 4], [ 54,202], [ 53,106], [ 82,137]], // 30 彩虹菇 · 虹桥阶光
 ['halo',  395,1.71,1.35,1.24, [ .98,1.35], [11, 3, 0], [164,263], [ 83,129], [ 53,174]], // 31 海棠绒 · 花绒柔鸣
 ['quill', 869,1.36,.28, .72, [1.18, .27], [ 3,17, 1], [ 89,132], [ 18, 47], [ 31, 75]], // 32 松针塔 · 针束飞落
 ['air',   279,1.41,.43,1.67, [ .95, .42], [17,27, 7], [122,315], [ 31,125], [ 35,169]], // 33 紫蒜头 · 蒜雾空吹
 ['spark', 588,1.78,.52, .64, [1.49, .32], [13,26, 8], [ 84,228], [ 34, 68], [ 21,111]], // 34 霹雳豆 · 电链折跳
 ['log',   185,1.31,1.18, .62, [1.52, .73], [49,10,18], [108,179], [ 88,141], [ 59,104]], // 35 翡翠瓜 · 石轮滚落
 ['ice',   369,2.32,.83, .76, [1.96, .92], [ 6,18,14], [ 68,256], [ 67,120], [ 42, 81]], // 36 雾凇松 · 霜枝凝裂
 ['metal', 727,1.13,.91,1.38, [1.02, .87], [20, 3, 7], [142,311], [ 10,143], [ 14,204]], // 37 铃铛果 · 悬铃余振
 ['air',   439,1.33,1.59,1.21, [ .72,1.33], [ 1,13, 0], [162,314], [ 97,158], [ 96,186]], // 38 蒲公英 · 飞絮扬风
 ['halo',  316,1.42,1.27,1.88, [1.05,1.68], [25, 7, 8], [ 87,257], [ 16, 84], [ 77,142]], // 39 月桂叶 · 月光双晕
 ['log',   277,1.25,.26, .61, [ .84, .25], [36,32,19], [ 50,193], [ 35, 61], [  4,129]], // 40 山药棍 · 木棍裂地
 ['drop',  281,1.77,.57,1.86, [1.68, .35], [19,10, 3], [142,236], [ 62,139], [ 28,187]], // 41 碧波菇 · 水浪翻涌
 ['spark', 191,2.75,.44,1.22, [2.26, .41], [24,45,17], [127,181], [ 20,127], [  6,157]], // 42 雷鸣竹 · 竹雷重击
 ['ember', 384,1.56,.53,1.43, [1.33, .46], [29, 9,15], [ 97,242], [ 78,123], [ 61,155]], // 43 红珊果 · 珊瑚火星
 ['drop',  837,1.32,1.43, .86, [ .57,1.25], [14, 1, 0], [ 57,146], [ 36, 93], [ 51, 88]], // 44 朝露葱 · 晨露小跳
 ['air',   346,2.18,.67, .74, [1.92, .40], [ 8,28,11], [ 61,259], [ 82,148], [ 13, 76]], // 45 风暴梨 · 风眼回卷
 ['metal', 414,1.59,1.47,1.74, [1.29,1.62], [31, 7,12], [106,187], [ 40,127], [ 17,151]], // 46 太阳松 · 日轮铜鸣
 ['metal', 172,1.34,.69, .93, [1.71, .71], [22,24,35], [154,246], [ 23, 93], [ 16,114]], // 47 铁皮瓜 · 钢甲合扣
 ['ice',   613,1.68,1.11,1.24, [1.11,1.37], [ 4, 6,12], [ 49,191], [ 84,139], [ 67,109]], // 48 极光蕨 · 极光浮晶
 ['flame', 517,1.98,.76,1.51, [1.54, .39], [19,15, 8], [127,296], [ 44,147], [ 56,178]], // 49 凤凰花 · 凤羽掠焰
 ['drop',  406,1.31,1.13,1.11, [1.23, .62], [16, 1, 6], [166,269], [ 91,145], [ 80,202]], // 50 潮音贝 · 贝壳回潮
 ['quill', 232,1.41,1.25,1.39, [1.63, .77], [43,29, 9], [138,201], [ 17, 67], [  9, 51]], // 51 沙漠星 · 砂砾筑墙
 ['halo',  826,1.28,.68,1.18, [ .89,1.07], [ 5, 2, 4], [148,321], [ 68,121], [ 39,172]], // 52 樱羽姬 · 落樱细铃
 ['ice',   219,1.84,1.34,1.57, [ .87,1.63], [ 7,21, 0], [138,331], [ 98,155], [ 94,215]], // 53 霜鲸兰 · 鲸歌冰鸣
 ['prism', 887,1.31,.41,1.21, [1.28, .55], [10,13, 3], [109,172], [ 42, 77], [ 57,121]], // 54 幻晶竹 · 晶竹折射
 ['ember', 246,2.36,.38,1.77, [1.64, .28], [48,21,23], [ 48,218], [ 68,110], [  8,138]], // 55 熔金果 · 熔金迸裂
 ['reed',  268,1.55,1.76, .88, [1.13,1.49], [15,26, 4], [165,252], [ 30,137], [ 81,177]], // 56 长生木 · 古木簧息
 ['prism', 337,2.61,.83,1.89, [2.13, .45], [34,11,14], [ 65,244], [ 51,158], [ 69,169]], // 57 银河葵 · 星河散辉
];

// Optional ID entry point for callers outside the existing sound(name) path.
// The same mixer owns cooldowns, focus and disposal for both forms.
function playPlantSkill(id,phase){
 if(Number.isInteger(id)&&id>=0&&id<plantVoices.length&&
    (phase==='charge'||phase==='release'||phase==='hit'))sfx('plant:'+id+':'+phase);
}

// One band-limited spectrum per plant, reused across all three gestures.
// Cache on the device, so replacing a context never reuses its PeriodicWave.
function shapePlantTone(source,harmonics){
 const ctx=source.context;
 if(audioState.plantWaves===null||!ctx?.createPeriodicWave||!source.setPeriodicWave)return;
 const waves=audioState.plantWaves??=new Map();
 try{
  let wave=waves.get(harmonics);
  if(!wave){
   const levels=[0,100,...harmonics],norm=Math.hypot(...levels);
   const sine=Float32Array.from(levels,v=>v/norm);
   wave=ctx.createPeriodicWave(new Float32Array(sine.length),sine,{disableNormalization:true});
   waves.set(harmonics,wave);
  }
  source.setPeriodicWave(wave);
 }catch{
  // Some WebViews expose the API but reject making or installing a wave.
  // Keep the native timbre and retry only after replacing the device.
  audioState.plantWaves=null;
 }
}

function schedulePlantSkill(patch,phase,tone,load,offset){
 const [texture,root,lift,fall,echo,contact,harmonics,charge,release,hit]=patch;
 const [body,partial,ratio,decay]=skillResonators[texture];
 const level=1/Math.sqrt(decay*(1+load/16));
 // Keep the pitched core clear on small speakers. The auxiliary voice is
 // a quiet inharmonic ring or a filtered breath, never an unfiltered click.
 function note(kind,a,b,length,gain,ms=0,spectrum=harmonics){
  const hz=k=>Math.max(65,Math.min(kind==='noise'?3200:2050,root*k));
  tone(kind,hz(a),hz(b),length*decay,gain*level,offset+ms/1000,spectrum);
 }
 function color(a,b,length,gain,ms){
  note(partial,ratio*a,ratio*b,length,partial==='noise'?gain*1.55:gain,ms,null);
 }
 if(phase==='charge'){
  note(body,.73,lift,.28,.102);
  note(body,echo,lift*1.12,.24,.085,charge[0]);
  color(.8,1.17,.25,.061,charge[1]);
 }else if(phase==='release'){
  note(body,lift,fall,.186,.133);
  color(lift,fall,.147,.061,release[0]);
  note(body,echo,.81,.134,.088,release[1]);
 }else{
  note(body,contact[0],contact[1],.27,.143);
  color(1,.42,.162,.069,hit[0]);
  note(body,echo,echo*.72,.218,.096,hit[1]);
 }
 return true;
}
// Lower registers and irregular intervals separate approaching threats from
// the garden. Armour rings, healing bubbles and wind all retain a body tone
// that can be heard on small speakers.
const foeVoices=[
 ['log',   157,1.31,.62, .87, 78], // 普通僵灵
 ['pod',   218,1.82,.58,1.37, 57], // 路障僵灵
 ['metal', 192,1.21,.77,1.53,115], // 铁桶僵灵
 ['air',   308,2.17,.38,1.35, 51], // 疾风僵灵
 ['quill', 136,2.29,.54,1.67,139], // 荆冠领主
 ['log',   233,1.50,.41, .68,122], // 鼓点僵灵
 ['drop',  322,1.83,1.31, .84,119], // 苔甲僵灵
 ['metal', 145,1.57,.51,1.94, 75], // 岩盔队长
 ['ice',   381,1.74,.49,1.69, 98], // 霜角队长
 ['flame', 128,2.91,.38,1.81,158], // 烬羽王
 ['reed',  154,1.88,.82,1.48,182], // 永夜王
 ['metal', 287,1.39,.75, .81, 69], // 潮贝兵
 ['drop',  241,1.57,1.12,1.74,146], // 海藻医师
 ['pod',   336,1.63,.36, .70, 83], // 浪花骑手
 ['reed',  279,1.77,.78,1.23,112], // 珊瑚队长
 ['hollow',119,2.32,.68,1.87,168], // 深潮王
 ['air',   247,1.84,.73,1.65, 92], // 流沙客
 ['quill', 355,1.47,.62, .67, 52], // 仙掌卫
 ['metal', 374,1.39,1.18,1.71,134], // 驼铃使
 ['log',   183,1.81,.55,1.39,129], // 砂砾队长
 ['hollow',165,1.23,.32, .78,152], // 日蚀王
 ['air',   472,1.59,.43, .72, 67], // 樱吹雪
 ['reed',  335,1.33,.44,1.58, 82], // 团扇兵
 ['halo',  443,1.55,1.13, .87,108], // 花灯使
 ['quill', 265,2.33,.61,1.36, 89], // 纸鸢队长
 ['halo',  230,1.74,1.20,1.81,176], // 绯樱王
 ['ice',   458,1.33,.63, .73, 69], // 冰锥兵
 ['ice',   296,1.76,.74,1.59, 96], // 雪橇手
 ['prism', 391,1.29,1.26,1.58,131], // 极光使
 ['quill', 207,2.27,.79, .73, 77], // 雪豹队长
 ['air',   408,1.27,1.42, .68,151], // 白夜王
 ['prism', 338,1.48,.69, .78, 97], // 晶簇兵
 ['hollow',287,1.69,.88,1.39,151], // 回音使
 ['spark', 268,1.83,.32,1.71, 46], // 紫晶卫
 ['prism', 206,1.86,.93,1.78, 83], // 棱镜队长
 ['prism', 148,2.13,.67,1.33,161], // 幻晶王
 ['ember', 323,1.54,.39, .68, 59], // 炭火兵
 ['air',   172,1.13,1.48,1.88, 66], // 烟囱怪
 ['metal', 237,1.91,.52,1.38, 86], // 熔铠卫
 ['flame', 220,2.17,.37,1.54,127], // 烈焰队长
 ['ember', 198,1.39,.32,1.67,174], // 熔芯王
 ['pod',   284,1.37,1.24,1.72, 96], // 孢子兵
 ['drop',  182,1.97,1.46,1.42,165], // 苔原医师
 ['log',   264,1.32,.65,1.62, 53], // 藤甲卫
 ['hollow',219,1.58,.41, .66,104], // 古树队长
 ['log',   139,1.41,1.38,1.27,129], // 森罗王
 ['spark', 427,1.92,.43, .70, 79], // 彗尾兵
 ['halo',  304,1.28,1.43,1.49, 74], // 星尘使
 ['spark', 174,2.28,.52,1.32,118], // 银河队长
 ['spark', 218,2.61,.77,1.96,108]  // 星渊王
];
const bossVoices={
 orb:   ['hollow',248,1.51,.62, .70,103],
 meteor:['ember', 132,2.92,.38,1.54,163],
 frost: ['ice',   439,2.01,.74, .69, 73],
 shadow:['reed',  193,1.24,.31,1.86,137]
};
// Body, partial, partial ratio (or low-pass cutoff ratio), decay factor.
const skillResonators={
 halo:  ['sine','sine',2.01,1.18],
 pod:   ['sine','triangle',.55,.72],
 ice:   ['sine','sine',3.13,1.09],
 log:   ['triangle','sine',1.57,.82],
 ember: ['sine','noise',14.5,1.24],
 prism: ['triangle','sine',2.56,1.04],
 drop:  ['sine','sine',1.48,.88],
 flame: ['triangle','noise',8.1,1.15],
 quill: ['triangle','noise',6.4,.68],
 reed:  ['triangle','triangle',1.03,1.13],
 air:   ['sine','noise',3.6,.98],
 spark: ['triangle','triangle',2.82,.84],
 hollow:['sine','triangle',.72,1.28],
 metal: ['triangle','sine',4.31,.93]
};
function playSkillCue(name,tone,now,last,effects){
 const [family,id,phase,actor]=name.split(':');
 const bite=family==='bite',plant=family==='plant',boss=family==='boss';
 if(plant&&actor!==undefined)return false;
 const patch=plant?plantVoices[id]:boss?bossVoices[id]:bite||family==='foe'?foeVoices[id]:null;
 if(!Array.isArray(patch)||!['charge','release','hit'].includes(phase))return false;
 // Count only sounding / scheduled voices. An old onended callback can be
 // waiting on a busy game frame. Shed low-priority bites first in a crowd.
 let load=0;
 if(effects.size>=9)for(const voice of effects.values()){
  if(!voice.retired&&voice.end>now)load++;
 }
 if(load>=(bite?24:plant||boss?72:48))return false;
 if(family==='foe'&&typeof foeSkillSound==='function')
  return foeSkillSound(id,phase,tone,now,last,load,patch,typeof speed==='number'?speed:1);
 // Contact spells may resolve on the launch frame. Keep the short onset
 // separation inside the disposable graph, including for plant voices.
 const offset=phase==='hit'?Math.max(0,(last[name.replace(':hit',':release')]??-1)+.06-now):0;
 if(plant)return schedulePlantSkill(patch,phase,tone,load,offset);
 const [texture,base,rise,drop,accent,ms]=patch;
 const [body,partial,ratio,decay]=skillResonators[texture];
 const foe=boss&&foeVoices[actor];
 // Transpose the actual attacker's register for each spell. The spell
 // supplies its own impact texture and decay, the attacker its contour
 // and rhythm. Anchoring every meteor at the same low pitch used to
 // mask the difference between the deep-sea and molten bosses.
 const response=foe?skillResonators[foe[0]][0]:body;
 const lift=foe?rise*.3+foe[2]*.7:rise;
 const fall=foe?drop*.28+foe[3]*.72:drop;
 const echo=foe?foe[4]:accent;
 const root=foe?foe[1]*(base/135)**.65:base;
 const gap=(foe?ms*.22+foe[5]*.78:ms)/1000;
 // Equal peak gains give short plucks much less energy than ringing
 // instruments. Match their envelopes before ducking a crowded scene.
 // Bites stay in the background and hits keep their stronger accent.
 const level=(foe?1:boss?1.12:bite?.55:.82)/Math.sqrt(decay*(1+load/16));
 function pulse(kind,a,b,length,gain,delay=0){
  const hz=k=>Math.max(55,Math.min(kind==='noise'?3650:2350,root*k));
  tone(kind,hz(a),hz(b),length*decay,gain*level*(kind==='triangle'?1.15:1),offset+delay);
 }
 if(foe){
  // Keep the caster's short overtone audible above the shared spell,
  // especially when small speakers roll off a meteor's low rumble.
  const [,kind,multiplier]=skillResonators[foe[0]];
  const target=phase==='charge'?lift:fall;
  pulse(kind,multiplier,multiplier*target,.16,kind==='noise'?.125:.097,gap*.31);
 }
 if(bite){
  const snap=phase==='hit';
  // Use each creature's accent for the jaw opening, then reverse it
  // into a short knock. Stagger the grit against the tonal transient.
  pulse(body,snap?lift:echo,snap?fall:lift,.129,.106);
  pulse(partial,snap?ratio:ratio*.8,snap?ratio*.52:ratio*1.27,.086,
   partial==='noise'?.098:.077,gap*.47);
 }else if(phase==='charge'){
  pulse(body,.73,lift,.28,.102);
  pulse(response,echo,lift*1.12,.24,.085,gap);
  pulse(partial,ratio*.8,ratio*1.17,.25,partial==='noise'?.086:.062,gap*1.94);
 }else if(phase==='release'){
  pulse(body,lift,fall,.186,.139);
  pulse(partial,ratio*lift,ratio*fall,.147,partial==='noise'?.116:.052);
  pulse(response,echo,.81,.134,.076,gap*.52);
 }else{
  pulse(body,.62+fall*.43,fall*.48,.27,.152);
  pulse(partial,ratio,ratio*.42,.162,partial==='noise'?.132:.064);
  pulse(response,echo,echo*.72,.218,.085,gap*.81);
 }
 return true;
}

// Limit each timbre separately so planting order never silences an ice volley.
const cueIntervals={hit:.085,nova:.15,thunder:.15,shoot:.095,frost:.095,fall:.18,chomp:.25,coin:.06,cart:.3};
function sfx(name){
 if(!audioState||sfxMuted||!sfxVolume||audioAway())return;
 if(focusBlocked()){
  if(!name.includes(':')&&focusState==='pending'&&audioState.focusGesture?.eventPhase)
   (audioState.focusCues??=new Map()).set(name,Date.now());
  return;
 }
 // Losing a one-shot node must not abort a button or a combat tick.
 try{playCue(name)}catch{}
}
function playCue(name){
 const {ctx,out,noise,effects,last,pending}=audioState;
 if(ctx.state!=='running'){
  // A combat tick can observe the interruption before statechange. By
  // delivery the device may already be running again. A pending gesture
  // has already retired the old voices and must keep its fresh feedback.
  if(!pending&&(ctx.state==='suspended'||ctx.state==='interrupted'))retireEffects('suspend');
  if(!name.includes(':')&&pending?.gesture?.eventPhase)pending.cues.set(name,Date.now());
  return;
 }
 if(pending)flushGestureCues();
 const now=ctx.currentTime;
 const interval=cueIntervals[name]||(name.startsWith('bite:')?.2:name.startsWith('foe:')?.11:.035);
 if(now-(last[name]??-1)<interval)return;
 const {hitIndex,noiseIndex}=audioState,voices=[];
 function tone(kind,from,to,len,vol,delay=0,harmonics){
  const t=now+delay,g=ctx.createGain();
  let src,f;
  if(kind==='noise'){
   src=ctx.createBufferSource();src.buffer=noise;
   const filter=ctx.createBiquadFilter();filter.type='lowpass';filter.Q.value=.65;
   f=filter.frequency;src.connect(filter);filter.connect(g);
  }else{
   src=ctx.createOscillator();src.type=kind;f=src.frequency;src.connect(g);
   if(harmonics)shapePlantTone(src,harmonics);
  }
  f.setValueAtTime(from,t);f.exponentialRampToValueAtTime(to,t+len);
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(vol,t+.006);
  g.gain.exponentialRampToValueAtTime(.0001,t+len);
  src.onended=()=>effects.delete(src);
  g.connect(out);
  voices.push(src);
  if(kind==='noise'){
   // Step across the shared sample in a full cycle of 16 different onsets.
   // Even at 105 ms the longest explosion has its full 830 ms release.
   src.start(t,audioState.noiseIndex*.007);
   audioState.noiseIndex=(audioState.noiseIndex+5)%16;
  }else src.start(t);
  src.stop(t+len+.01);
  effects.set(src,{name,node:g,gain:g.gain,start:t,end:t+len,peak:vol,retired:false});
 }
 const bell=(...a)=>tone('sine',...a),dust=(...a)=>tone('noise',...a),tap=(...a)=>tone('triangle',...a);
 // A device can fail partway through a chord. Keep the previous voices,
 // pitch sequence and cooldown intact for another player in the same frame.
 try{
  switch(name){
   case 'click':bell(480,300,.077,.07);break;
   case 'plant':dust(2100,330,.17,.13);bell(155,380,.16,.15,.025);break;
   case 'dig':dust(470,3600,.24,.17);tap(330,112,.13,.07,.05);break;
   case 'coin':bell(784,790,.22,.12);bell(1175,1175,.32,.1,.072);break;
   case 'shoot':bell(510,112,.145,.135);dust(2400,580,.065,.055);break;
   case 'frost':bell(810,265,.16,.11);dust(5200,2200,.16,.08);break;
   case 'hit':{
    // Alternate the pitch of the short attack while retaining one low thump.
    const pitch=[1,1.065,.945][audioState.hitIndex];
    audioState.hitIndex=(audioState.hitIndex+1)%3;
    dust(3350*pitch,510,.063,.114);
    tap(510*pitch,179,.071,.089);
    bell(204,83,.182,.164,.004);
    break;
   }
   case 'fall':tap(258,64,.39,.17);dust(1250,200,.26,.17,.14);bell(115,52,.21,.14,.15);break;
   case 'chomp':dust(3200,230,.115,.09);dust(1500,500,.102,.069,.072);break;
   case 'blast':dust(5600,97,.78,.29);bell(177,38,.53,.22);dust(900,170,.47,.13,.13);break;
   // One accent per shared burst. Differing finishers still sound together.
   case 'nova':
    dust(5100,430,.23,.16);bell(265,105,.31,.18);
    bell(872,880,.37,.092,.028);bell(1310,1320,.43,.076,.084);break;
   case 'thunder':
    dust(7200,420,.16,.21);tap(485,105,.14,.12);
    bell(174,48,.63,.205,.012);dust(2700,95,.55,.18,.091);break;
   case 'cart':tap(72,190,.7,.139);dust(420,1470,.8,.185);tap(129,62,.4,.081,.29);break;
   case 'warning':tap(155,335,.59,.11);tap(156,343,.59,.085,.31);break;
   case 'start':dust(490,3400,.3,.089);bell(245,690,.36,.123);break;
   case 'correct': [523,659,784].forEach((hz,i)=>bell(hz,hz,.36,.16,i*.085));break;
   case 'wrong':tap(330,311,.2,.14);tap(247,220,.32,.14,.13);break;
   case 'ultimate':
    bell(220,1760,.46,.18);dust(900,6200,.47,.18);
    dust(5700,90,.82,.28,.28);tap(210,45,.68,.21,.28);break;
   case 'win': [523,659,784,1047,988,1047].forEach((hz,i)=>bell(hz,hz,i===5 ? .86 : .4,.18,i*.13));break;
   case 'lose': [392,330,294,196].forEach((hz,i)=>tap(hz,hz*.97,i===3 ? .84 : .42,.17,i*.21));break;
   case 'error':tap(188,116,.16,.075);break;
   default:if(!playSkillCue(name,tone,now,last,effects))return;
  }
  last[name]=now;
 }catch{
  audioState.hitIndex=hitIndex;
  audioState.noiseIndex=noiseIndex;
  for(const source of voices)dropVoice(effects,source,now);
 }
}
