'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {foeStats}=require('../src/roster.js');
const read=file=>fs.readFileSync(path.join(__dirname,file),'utf8').replaceAll('\r\n','\n');
const sound=read('../src/foe-skill-sound.js'),mixer=read('../src/audio.js');
const phases=['charge','release','hit'];
const linked=sound+'\n'+mixer;
function load(code,speed=1){
 return vm.runInNewContext(code+'\n({playSkillCue,foeVoices,score:typeof foeSkillTextures!=="undefined"&&foeSkillTextures})',
  {window:new EventTarget(),document:new EventTarget(),speed});
}
function schedule(api,name,load=0,last={},now=1){
 const notes=[],voices=new Set(Array.from({length:load},()=>({end:now+.1})));
 const played=api.playSkillCue(name,(...values)=>notes.push(values),now,last,voices);
 assert.equal(played,notes.length>0,name);
 return notes;
}

test('50 enemy skills use distinct materials and rhythms at all three event boundaries',()=>{
 const api=load(linked),{score}=api;
 assert.equal(score.length,50);
 assert.equal(score.length,foeStats.length);
 assert.equal(api.foeVoices.length,score.length);
 assert.deepEqual(Array.from(sound.matchAll(/\/\/ (\S+) · (.+)/g),m=>m[1]),foeStats.map(f=>f.name));
 const signatures=new Set(),patterns=new Set(),spacings=new Set();
 for(const {id,name} of foeStats){
  patterns.add(score[id].slice(0,3).join('/'));
  spacings.add(score[id][3]);
  const gestures=new Set();
  for(const [index,phase] of phases.entries()){
   const notes=schedule(api,'foe:'+id+':'+phase);
   assert.equal(notes.length,3,name);
   assert.equal(notes[0][5],0);
   if(!index)assert.equal(notes[2][5],score[id][3]/1000,name);
   for(const [kind,from,to,len,vol,delay] of notes){
    assert.ok(['triangle','sine','noise'].includes(kind));
    for(const hz of [from,to])assert.ok(hz>=55&&hz<=(kind==='noise'?3650:2350));
    assert.ok(len>.006&&vol>0&&vol<.21&&delay>=0&&delay+len<.5,name);
   }
   signatures.add(JSON.stringify(notes));
   // Pitch and gain changes alone cannot create a new gesture.
   gestures.add(JSON.stringify(notes.map(([kind,,,length,,delay])=>[kind,length,delay])));
  }
  assert.equal(gestures.size,3,name);
 }
 assert.equal(signatures.size,150);
 assert.equal(patterns.size,50);
 assert.equal(spacings.size,50);
});

test('double speed shortens the two preparatory taps but leaves the contact on its own frame',()=>{
 const normal=load(linked),fast=load(linked,2);
 for(const {id,name} of foeStats){
  const cue='foe:'+id+':';
  for(const phase of ['charge','release']){
   const a=schedule(normal,cue+phase),b=schedule(fast,cue+phase);
   assert.ok(a[2][5]>0&&Math.abs(a[2][5]-2*b[2][5])<1e-8,name);
   assert.equal(a[0][1],b[0][1],name);
  }
  const last={[cue+'release']:1-1/120};
  const impact=schedule(fast,cue+'hit',0,last);
  assert.equal(impact[0][5],0,name);
  assert.deepEqual(impact,schedule(normal,cue+'hit'),name);
 }
});

test('enemy scheduling respects the mixer limit, release overlap and other cue families',()=>{
 const api=load(linked),baseline=load(mixer);
 for(const {id} of foeStats){
  const name='foe:'+id;
  const idle=schedule(api,name+':hit');
  for(const [load,count] of [[31,3],[32,2],[46,2],[47,1],[48,0]]){
   const notes=schedule(api,name+':hit',load,{[name+':release']:1});
   assert.equal(notes.length,count);
   if(count){
    assert.ok(notes[0][4]<idle[0][4]);
    assert.ok(Math.abs(notes[0][5]-.06)<1e-8);
   }
  }
  assert.equal(schedule(api,name+':hit',0,{[name+':release']:.9})[0][5],0);
 }
 for(const cue of ['foe:50:hit','foe:1:unknown','foe:constructor:charge'])assert.deepEqual(schedule(api,cue),[]);
 for(const cue of ['plant:4:release','bite:4:charge','bite:7:hit','boss:frost:hit:8','boss:meteor:release:49']){
  const played=schedule(api,cue);
  assert.ok(played.length);
  assert.equal(JSON.stringify(played),JSON.stringify(schedule(baseline,cue)));
 }
});

test('the actual sfx path suppresses duplicates and drops future enemy onsets on mute',()=>{
 const param=()=>({setValueAtTime(){},linearRampToValueAtTime(){},exponentialRampToValueAtTime(){},cancelScheduledValues(){}});
 const node=()=>({connect(){},disconnect(){this.off=true},start(){},stop(t){this.until=t},frequency:param(),Q:param(),gain:param()});
 const ctx={state:'running',currentTime:1,createOscillator:node,createGain:node,createBufferSource:node,createBiquadFilter:node};
 const state={ctx,noise:{},out:node(),noiseIndex:0,last:{},effects:new Map(),releases:new Map()};
 const api=vm.runInNewContext(linked+'\naudioState=state;({sfx,configureAudio})',
  {window:new EventTarget(),document:new EventTarget(),state});
 api.sfx('foe:9:charge');api.sfx('foe:9:charge');
 assert.equal(state.effects.size,3);
 assert.ok([...state.effects.values()].some(v=>v.start>1.1));
 const sources=[...state.effects.keys()];
 ctx.currentTime=1.04;
 api.configureAudio({sfxMuted:true});
 assert.equal(state.effects.size,0);
 assert.ok(sources.every(s=>s.off&&s.until===1.04));
 api.sfx('foe:9:hit');
 assert.equal(state.effects.size,0);
 api.configureAudio({sfxMuted:false});
 api.sfx('foe:9:charge');
 assert.equal(state.effects.size,3);
 for(const s of state.effects.keys())s.onended();
 assert.equal(state.effects.size,0);
});

// Optional native DSP check, without a bundle or audio output files.
// Set FOE_SKILL_PCM=1 and NODE_PATH=.build/webkit-check/node_modules.
if(process.env.FOE_SKILL_PCM==='1')test('Edge renders 150 balanced and distinguishable enemy cues',async t=>{
 const {chromium}=require('playwright'),{createHash}=require('node:crypto');
 const rate=22050,span=rate*.8;
 // Reuse the existing fixed-noise rendering fixture and its spectral metric.
 // Its CLI normally requires a packaged page and creates WAV files.
 const rack=read('skill-voices.cjs');
 const helpers=rack.slice(rack.indexOf('async function render('),rack.indexOf('function wave(data)'));
 const {render,stats,spectrum,closest}=vm.runInNewContext(helpers+'\n({render,stats,spectrum,closest})',
  {rate,span,hash:pcm=>createHash('sha256').update(pcm).digest('hex')});
 const browser=await chromium.launch({channel:'msedge'});
 try{
  const page=await browser.newPage();
  await page.addScriptTag({content:'window.renderRack='+render.toString().replace('/*SOURCE*/',()=>linked)});
  const inspect=opts=>page.evaluate(args=>window.renderRack(args),{rate,span,...opts});
  const casts={},rms=[],unique=new Set();
  let peak=0;
  for(let i=0;i<foeStats.length;i+=10){
   const batch=foeStats.slice(i,i+10).flatMap(({id})=>phases.map(p=>'foe:'+id+':'+p));
   const pcm=Buffer.from((await inspect({batch})).data,'base64');
   for(const [j,name] of batch.entries()){
    const [,id,phase]=name.split(':'),part=pcm.subarray(j*span*2,(j+1)*span*2);
    const r=stats(part);
    assert.ok(r.rms>.001&&r.peak<.38&&r.slope<1,name);
    peak=Math.max(peak,r.peak);rms.push(r.rms);unique.add(r.sha256);
    (casts[id]??={})[phase]=spectrum(part);
   }
  }
  const balance=Math.max(...rms)/Math.min(...rms),result=closest(casts);
  t.diagnostic(JSON.stringify({rate,peak,balance,...result}));
  assert.equal(unique.size,150);
  assert.ok(balance<2&&result.average<.87&&result.highest<.97);
  for(const mode of ['muted','hidden','zero']){
   const r=await inspect({mode,quickReturn:true});
   assert.ok(r.planned&&r.opening>.01&&r.fresh>.01);
   assert.equal(r.after+r.replay+r.silence,0,mode);
  }
 }finally{await browser.close()}
});
