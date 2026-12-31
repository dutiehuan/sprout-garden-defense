// node tests/audio-mix.cjs .build/mix [packaged.html] [chromium|webkit]
// Render the real graph offline. Long frames and overlapping hits can hide
// peaks from a live analyser, so inspect every sample before WAV conversion.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const playwright=require('playwright');
const root=path.resolve(__dirname,'..'),build=path.join(root,'.build');
const [output=path.join(build,'mix'),entry,engine='chromium']=process.argv.slice(2);
assert.ok(['chromium','webkit'].includes(engine),'expected chromium or webkit');
const out=path.resolve(output);
assert.ok(out.startsWith(build+path.sep));
fs.mkdirSync(out,{recursive:true});
const code=['foe-skill-sound','audio'].map(name=>fs.readFileSync(path.join(root,'src/'+name+'.js'),'utf8').replaceAll('\r\n','\n')).join('\n');
const html=entry&&fs.readFileSync(entry,'utf8');
if(entry)assert.ok(html.includes(code),'audio source differs from package');

// Some WebKit builds omit Web Audio. The game's score generator only needs
// storage for a mono channel, so its raw PCM can still be checked separately.
function inspectScores(){
 /*ENGINE*/
 const capabilities={live:!!(window.AudioContext||window.webkitAudioContext),
  offline:typeof OfflineAudioContext==='function'};
 if(!capabilities.live){
  unlockAudio();musicScene('battle');sfx('hit');musicScene(null);
  if(audioState!==undefined)throw Error('missing Web Audio was not handled');
 }
 const storage={createBuffer(channels,length,sampleRate){
  if(channels!==1)throw Error('expected a mono score');
  const pcm=new Float32Array(length);
  return {sampleRate,getChannelData:()=>pcm};
 }};
 const scores={};
 for(const mode of ['menu','battle']){
  const buffer=renderMusicBuffer(storage,mode),pcm=buffer.getChannelData(0);
  let peak=0,sum=0;
  for(const x of pcm){peak=Math.max(peak,Math.abs(x));sum+=x*x}
  scores[mode]={duration:pcm.length/buffer.sampleRate,rms:Math.sqrt(sum/pcm.length),peak,
   seamJump:Math.abs(pcm[0]-pcm[pcm.length-1])};
 }
 return {capabilities,scores};
}

async function render({mode,seconds,volume,events,preview,legacy}){
 const rate=44100,offline=new OfflineAudioContext(1,Math.ceil(seconds*rate),rate);
 // A controllable scheduling clock with native Web Audio nodes.
 const ctx={sampleRate:rate,currentTime:0,state:'running',destination:offline.destination};
 for(const method of ['createBuffer','createGain','createBufferSource','createBiquadFilter',
   'createOscillator','createWaveShaper'])ctx[method]=offline[method].bind(offline);
 const window={AudioContext:function(){return ctx}},document={hidden:false};
 /*ENGINE*/
 if(volume)configureAudio({musicVolume:volume,sfxVolume:volume});
 let pcm;
 if(mode==='transition'||mode==='musicVolume'||mode==='sfxVolume'){
  // A constant half-scale signal makes the sum of both native gain ramps
  // measurable, independent of the phase and melody of each recording.
  renderMusicBuffer=()=>{
   const tone=offline.createBuffer(1,rate,rate);
   tone.getChannelData(0).fill(.5);
   return tone;
  };
  musicScene('battle');unlockAudio();
  if(mode!=='transition'){
   // Send the same steady signal through either volume bus. Pause the
   // native audio clock at block boundaries, like input during a fade.
   if(mode==='sfxVolume'){
    audioState.track.fade.disconnect();
    audioState.track.fade.connect(audioState.out);
   }
   // Exercise WebViews that only expose cancelScheduledValues. Keep the
   // real native automation, block timing and gain nodes on both paths.
   if(legacy){
    const bus=mode==='sfxVolume'?audioState.out:audioState.musicOut;
    Object.defineProperty(bus.gain,'cancelAndHoldAtTime',{value:undefined});
   }
   const changes=Array.from({length:15},(_,i)=>offline.suspend(.25+i*.017));
   const rendered=offline.startRendering();
   for(const [i,change] of changes.entries()){
    await change;
    ctx.currentTime=offline.currentTime;
    configureAudio({[mode]:i%2?1:0});
    await offline.resume();
   }
   pcm=(await rendered).getChannelData(0);
   let maxStep=0;
   for(let i=Math.round(rate*.23);i<pcm.length;i++)maxStep=Math.max(maxStep,Math.abs(pcm[i]-pcm[i-1]));
   return {...stats(0,seconds),attack:stats(0,.08),settled:stats(.7,.99),maxStep};
  }
  ctx.currentTime=.5;musicScene(null);
  ctx.currentTime=.55;musicScene('menu');
  pcm=(await offline.startRendering()).getChannelData(0);
  return {...stats(0,seconds),attack:stats(0,.08),overlap:stats(.55,.85),settled:stats(.86,.99)};
 }
 musicScene(mode);unlockAudio();
 const loop=audioState.track?.source.buffer.duration;
 for(const [time,...names] of events){
  ctx.currentTime=time;
  for(const name of names)sfx(name);
 }
 pcm=(await offline.startRendering()).getChannelData(0);
 function stats(start,end){
  const part=pcm.subarray(Math.round(start*rate),Math.round(end*rate));
  let peak=0,overs=0,sum=0;
  for(const x of part){
   peak=Math.max(peak,Math.abs(x));sum+=x*x;
   if(Math.abs(x)>=1)overs++;
  }
  return {peak,rms:Math.sqrt(sum/part.length),overs};
 }
 const result={loop,...stats(0,seconds),attack:stats(0,.08),tail:stats(.08,.16)};
 if(preview&&!loop){
  result.onsets=events.map(([time,name])=>({time,name,...stats(time,time+.08)}));
 }
 if(loop&&loop+.2<=seconds){
  // Compare the repeated downbeat after the initial 65 ms fade-in has ended.
  const offset=Math.round(loop*rate);
  let error=0;
  for(let i=Math.round(.08*rate);i<Math.round(.2*rate);i++){
   error=Math.max(error,Math.abs(pcm[offset+i]-pcm[i]));
  }
  result.repeat={...stats(loop+.08,loop+.2),error,seamJump:Math.abs(pcm[offset]-pcm[offset-1])};
 }
 if(preview){
  const samples=new Int16Array(loop?Math.round(loop*rate):pcm.length);
  for(let i=0;i<samples.length;i++){
   const fade=Math.min(1,(samples.length-i-1)/(.15*rate));
   samples[i]=Math.round(32767*fade*Math.max(-1,Math.min(1,pcm[i])));
  }
  const bytes=new Uint8Array(samples.buffer);
  let str='';
  for(let i=0;i<bytes.length;i+=8192)str+=String.fromCharCode(...bytes.subarray(i,i+8192));
  result.data=btoa(str);
 }
 return result;
}

function save(name,data){
 const samples=Buffer.from(data,'base64'),header=Buffer.alloc(44);
 header.write('RIFF');header.writeUInt32LE(36+samples.length,4);
 header.write('WAVEfmt ',8);header.writeUInt32LE(16,16);
 header.writeUInt16LE(1,20);header.writeUInt16LE(1,22);
 header.writeUInt32LE(44100,24);header.writeUInt32LE(88200,28);
 header.writeUInt16LE(2,32);header.writeUInt16LE(16,34);
 header.write('data',36);header.writeUInt32LE(samples.length,40);
 fs.writeFileSync(path.join(out,name+'.wav'),Buffer.concat([header,samples]));
}

async function run(){
 const browser=await playwright[engine].launch(engine==='chromium'?{channel:'msedge'}:{});
 const samples={},report={engine,sha256:createHash('sha256').update(html||code).digest('hex'),samples};
 try{
  const page=await browser.newPage();
  const inject=fn=>fn.toString().replace('/*ENGINE*/',()=>code);
  await page.addScriptTag({content:'window.inspectScores='+inject(inspectScores)+';window.renderMix='+inject(render)});
  Object.assign(report,await page.evaluate(()=>window.inspectScores()));
  for(const [name,score] of Object.entries(report.scores)){
   console.log(name,'raw PCM',score.duration.toFixed(3),'s, seam jump',score.seamJump.toFixed(6));
   assert.ok(score.rms>.001&&score.peak<1&&score.duration>=28,name+' invalid score');
   assert.ok(score.seamJump<.001,name+' abrupt score boundary');
  }
  if(!report.capabilities.offline){
   assert.equal(engine,'webkit','Edge must support offline rendering');
   report.status='score-only';
   console.log('SKIP native mix and effects: OfflineAudioContext unavailable');
   return;
  }
  async function check(name,mode,seconds,events=[],volume,preview=false,legacy=false){
   const {data,...s}=await page.evaluate(args=>window.renderMix(args),{mode,seconds,events,volume,preview,legacy});
   if(preview)save(name,data);
   samples[name]=s;
   console.log(name,'peak',s.peak.toFixed(4),'overs',s.overs,'first 80ms RMS',s.attack.rms.toFixed(5),'loop',s.loop);
  }
  await check('menu','menu',31,[],undefined,true);
  await check('battle','battle',31,[],undefined,true);
  await check('transition','transition',1,[],1);
  const {peak,overlap,settled}=samples.transition;
  assert.ok(peak<=.5001&&overlap.rms>.42&&settled.rms>.4999,'retry music level jumped or dropped');
  for(const key of ['musicVolume','sfxVolume'])for(const legacy of [false,true]){
   const name=key+(legacy?'Fallback':'');
   await check(name,key,1,[],1,false,legacy);
   const {maxStep,settled,peak}=samples[name];
   assert.ok(maxStep<.001&&settled.peak<.0001&&peak>.4999,name+' discontinuity '+maxStep);
  }
  await check('hit',null,.4,[[0,'hit']]);
  await check('effects',null,5.5,[[0,'shoot'],[.26,'hit'],[.65,'frost'],[.91,'hit'],[1.27,'chomp'],
   [1.7,'fall'],[2.26,'blast'],[2.96,'ultimate'],[4.12,'nova'],[4.74,'thunder']],undefined,true);
  const barrage=Array.from({length:60},(_,i)=>[.5+i*.05,'hit','blast','fall','shoot','frost','chomp','coin']);
  for(let i=0;i<barrage.length;i+=10)barrage[i].push('nova','nova','thunder','thunder');
  await check('crowd','battle',4.5,barrage,1);
  for(const [name,s] of Object.entries(samples)){
   assert.ok(s.rms>.001&&s.peak<1&&s.overs===0,name+' silent or clipped');
  }
  for(const name of ['menu','battle']){
   const {attack,repeat}=samples[name];
   assert.ok(attack.rms>.005,name+' opening too quiet');
   assert.ok(repeat&&repeat.rms>.005&&repeat.error<.001,name+' loop did not replay the opening');
   assert.ok(repeat.seamJump<.001,name+' abrupt loop boundary');
  }
  for(const {name,time,peak,rms} of samples.effects.onsets){
   // Brief filtered noise (chomp) peaks clearly but has little sustained power.
   assert.ok(peak>.01&&rms>.001,name+' missing at '+time+' s');
   if(name==='nova'||name==='thunder')assert.ok(rms>.015,name+' impact too quiet');
  }
  assert.ok(samples.hit.attack.rms>.018&&samples.hit.tail.rms<samples.hit.attack.rms/8);
  assert.ok(samples.crowd.peak>.8&&samples.crowd.peak<=.91,'simultaneous effects missing or too loud');
  report.passed=true;
 }finally{
  fs.writeFileSync(path.join(out,'mix.json'),JSON.stringify(report,null,2)+'\n');
  await browser.close();
 }
}
run().catch(error=>{console.error(error);process.exitCode=1});
