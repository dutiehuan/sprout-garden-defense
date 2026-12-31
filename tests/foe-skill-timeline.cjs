// From the project root, set NODE_PATH=.build/webkit-check/node_modules and run
// node tests/foe-skill-timeline.cjs. Produces only the enemy-skill listening takes.
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {createHash}=require('node:crypto'),{chromium}=require('playwright');
const out=path.resolve(__dirname,'..',process.env.FOE_TEST_DIR||'.build','foe-skill-performance/audio');
const source=name=>fs.readFileSync(path.resolve(__dirname,'../src',name+'.js'),'utf8').replaceAll('\r\n','\n');
const hash=data=>createHash('sha256').update(data).digest('hex');
const phases=['charge','release','hit'],sampleRate=24000;

// Run the current combat rules. Passive defences depend on a real approaching
// ice shot, so neither their warning time nor contact can be derived from lead.
function measure(){
 const modules=['engine','canvas','roster','sprites','abilities','units'].map(source).join('\n');
 const stub=()=>({getContext(){}});
 const api=vm.runInNewContext("'use strict';\n"+modules+`
  Math.random=seeded(350);
  function begin(){
   game={gold:500,phase:'play',deck:[],plants:[],foes:[],shots:[],fx:[],drops:[]};
   gardenInit();battleInit();
   game.drops=[];
  }
  ({begin,foeStats,foeSigns,put,spawn,hurt,fireSeed,battleStep})
 `,{document:{createElement:stub,getElementById:stub},sound:name=>events.push(name)});
 const casts=[],events=[];
 for(const {id,name} of api.foeStats){
  api.begin();
  const {melee,passive,kind,lead}=api.foeSigns[id];
  const wall=api.put(3,2,2),enemy=api.spawn(2,id,wall.x+(melee?50:430));
  if(passive)api.fireSeed(api.put(2,2,0));
  if(kind==='fire'||kind==='rage')api.hurt(enemy,Math.ceil(enemy.maxHp/2));
  if(kind==='mend')api.hurt(enemy,100);
  const ticks=[],heard=[];
  for(let frame=1;frame<=300;frame++){
   events.length=0;
   api.battleStep(1/60);
   for(const cue of events)if(cue.startsWith('foe:')){
    heard.push(cue);
    ticks.push(frame);
   }
   if(heard.includes('foe:'+id+':hit'))break;
  }
  assert.deepEqual(heard,phases.map(phase=>'foe:'+id+':'+phase),name);
  const firstFrame=ticks[0],frames=ticks.map(f=>f-firstFrame);
  assert.ok(frames[1]>0&&frames[2]>frames[1]&&!enemy.tell,name);
  casts.push({id,name,lead,firstFrame,frames,takes:{}});
 }
 assert.equal(casts.length,50);
 return casts;
}

function linkedMixer(){
 return [source('foe-skill-sound'),source('audio')].join('\n');
}

// The offline clock accepts future starts while the production mixer sees
// each actual event time. Use one new seeded graph per take to isolate tails.
async function render({id,frames,speed,sampleRate,phases}){
 const times=frames.map(f=>f/(60*speed));
 const samples=Math.round((times[2]+.55)*sampleRate);
 const clock=new OfflineAudioContext(1,samples,sampleRate);
 const ctx={sampleRate,currentTime:0,state:'running',destination:clock.destination};
 for(const key of ['createWaveShaper','createBuffer','createBufferSource','createGain','createBiquadFilter','createOscillator'])
  ctx[key]=clock[key].bind(clock);
 const window={AudioContext:function(){return ctx}},document={hidden:false};
 /*MIXER*/
 configureAudio({musicMuted:true,sfxVolume:1});
 unlockAudio();
 const starts=[],ends=[],taps=[];
 for(const [j,phase] of phases.entries()){
  const cue='foe:'+id+':'+phase;
  ctx.currentTime=times[j];
  sfx(cue);
  const notes=[...audioState.effects.values()].filter(v=>v.name===cue);
  if(audioState.last[cue]!==times[j]||notes.length!==3)throw Error('Missing layers for '+cue);
  starts.push(Math.min(...notes.map(v=>v.start)));
  ends.push(Math.max(...notes.map(v=>v.end)));
  taps.push(Math.max(...notes.map(v=>v.start)));
 }
 const pcm=(await clock.startRendering()).getChannelData(0);
 let data='',peak=0,power=0;
 for(let i=0;i<pcm.length;i+=8192){
  const block=pcm.subarray(i,i+8192);
  for(const x of block){peak=Math.max(peak,Math.abs(x));power+=x*x}
  data+=String.fromCharCode(...new Uint8Array(Int16Array.from(block,x=>Math.round(x*32767)).buffer));
 }
 const level=chunk=>chunk.reduce((m,x)=>Math.max(m,Math.abs(x)),0);
 const peaks=starts.map((s,i)=>level(pcm.subarray(Math.round(s*sampleRate),
  Math.round(Math.min(s+.05,starts[i+1]??Infinity)*sampleRate))));
 const tail=level(pcm.subarray(-Math.floor(.04*sampleRate)));
 return {data:btoa(data),times,starts,ends,taps,peaks,tail,peak,rms:Math.sqrt(power/pcm.length)};
}

function wav(pcm){
 const h=Buffer.alloc(44);
 h.write('RIFF');h.writeUInt32LE(pcm.length+36,4);h.write('WAVEfmt ',8);
 h.writeUInt32LE(16,16);h.writeUInt16LE(1,20);h.writeUInt16LE(1,22);
 h.writeUInt32LE(sampleRate,24);h.writeUInt32LE(2*sampleRate,28);
 h.writeUInt16LE(2,32);h.writeUInt16LE(16,34);
 h.write('data',36);h.writeUInt32LE(pcm.length,40);
 return Buffer.concat([h,pcm]);
}

async function run(){
 const casts=measure(),linked=linkedMixer(),unique=new Set();
 const browser=await chromium.launch({channel:'msedge'});
 const report={browser:browser.version(),sampleRate,phases,linkedMixer:hash(linked),casts};
 let maxPeak=0,minOnset=1,maxHitLag=0;
 try{
  const page=await browser.newPage();
  await page.addScriptTag({content:'window.take='+render.toString().replace('/*MIXER*/',()=>linked)});
  fs.mkdirSync(out,{recursive:true});
  for(const {id,name,frames,takes} of casts)for(const speed of [1,2]){
   const {data,...r}=await page.evaluate(args=>window.take(args),{id,frames,speed,sampleRate,phases});
   const pcm=Buffer.from(data,'base64'),file=id+'-'+speed+'.wav',label=name+' '+file;
   const [charge,release,hit]=r.starts;
   assert.equal(charge,0,label);
   assert.equal(release,r.times[1],label);
   assert.equal(hit,r.times[2],label);
   assert.ok(r.taps[0]<release,label+' charge overlaps release onset');
   assert.ok(r.taps[1]<hit,label+' release overlaps impact onset');
   assert.ok(r.peaks.every(x=>x>.01)&&r.peak<.38&&r.rms>.001,label+' silent or clipped');
   assert.ok(r.tail<.0001&&Math.max(...r.ends)<pcm.length/(2*sampleRate)-.04,label+' truncated');
   assert.equal(pcm.length,2*Math.round((r.times[2]+.55)*sampleRate),label);
   const sha256=hash(pcm);
   assert.ok(!unique.has(sha256),label+' duplicate performance');
   unique.add(sha256);
   maxPeak=Math.max(maxPeak,r.peak);
   minOnset=Math.min(minOnset,...r.peaks);
   maxHitLag=Math.max(maxHitLag,hit-r.times[2]);
   takes[speed]={file,sha256,duration:pcm.length/(2*sampleRate),...r};
   fs.writeFileSync(path.join(out,file),wav(pcm));
  }
  assert.equal(unique.size,100);
  report.summary={count:unique.size,maxPeak,minOnset,maxHitLag};
  fs.writeFileSync(path.join(out,'timing.json'),JSON.stringify(report,null,2)+'\n');
  console.log(report.summary);
 }finally{await browser.close()}
}
run().catch(error=>{console.error(error);process.exitCode=1});
