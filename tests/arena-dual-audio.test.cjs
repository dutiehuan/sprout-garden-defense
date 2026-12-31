'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const src=name=>fs.readFileSync(path.join(__dirname,'../src/'+name+'.js'),'utf8');
const source=['engine','audio','arena-dual-audio'].map(src).join('\n');
function harness(){
 let ms=0;
 const names=[];
 const api=vm.runInNewContext(source+`
  let muted=false;
  const mixer=arenaDualAudio();
  engine.audio.scene('battle');
  const send=engine.audio.play;
  engine.audio.play=name=>{names.push(name);send(name)};
  ({...mixer,get mode(){return musicMode},get count(){return plantVoices.length}})
 `,{names,performance:{now:()=>ms},document:{hidden:false}});
 return {api,names,advance:n=>ms+=n};
}
test('同帧双线各有反馈，密集连发合并，暂停后可立刻重放',()=>{
 const {api,names,advance}=harness();
 function burst(){
  for(let i=0;i<100;i++)for(const side of [1,0]){
   for(const kind of ['plant','shot','hit','skill','leak'])api.play(side,kind,1);
  }
 }
 burst();
 assert.equal(names.length,10);
 assert.equal(new Set(names).size,10);
 advance(80);burst();
 assert.equal(names.length,10);
 advance(75);burst();
 assert.equal(names.length,14);
 api.stop();
 assert.equal(api.mode,'battle');
 burst();
 assert.deepEqual(names.slice(14),names.slice(0,10));
});
test('同株专属双线音色、无植物时的技能、胜利和平局',()=>{
 const {api,names,advance}=harness();
 for(let id=0;id<api.count;id++){
  api.play(0,'skill',id);api.play(1,'skill',id);
  assert.deepEqual(names.slice(-2),['plant:'+id+':release','plant:'+id+':hit']);
  advance(301);
 }
 api.play(0,'skill');api.play(1,'skill',api.count);
 api.play(0,'win');api.play(0,'draw');
 api.play(-1,'win');api.play(2,'hit');api.play(0,'unknown');
 assert.deepEqual(names.slice(-4),['nova','thunder','win','start']);
});

// Set ARENA_DUAL_MIX=1 to render the production master bus, including battle
// music. No realtime sampling: count every out-of-range PCM sample at 44.1 kHz.
if(process.env.ARENA_DUAL_MIX==='1')test('双线原生离线混音、静音、暂停及背景音乐',async t=>{
 const browser=await require('playwright').chromium.launch({channel:'msedge'});
 try{
  const page=await browser.newPage();
  const render=async mode=>{
   const rate=44100,offline=new OfflineAudioContext(1,4*rate,rate);
   const ctx={sampleRate:rate,currentTime:0,state:'running',destination:offline.destination};
   for(const method of ['createBuffer','createGain','createBufferSource','createBiquadFilter',
    'createOscillator','createWaveShaper','createPeriodicWave'])ctx[method]=offline[method].bind(offline);
   const window={AudioContext:function(){return ctx}},document={hidden:false};
   const performance={now:()=>1000*ctx.currentTime};
   let muted=false;
   /*MIXER*/
   engine.audio.configure({musicVolume:1,sfxVolume:1,musicMuted:mode!=='dense'});
   engine.audio.scene('battle');unlockAudio();
   const adapter=arenaDualAudio();
   const burst=(s,id)=>{
    for(const name of ['plant','shot','hit','leak','skill'])adapter.play(s,name,id);
   };
   if(mode==='dense'){
    for(let i=0;i<180;i++){
     ctx.currentTime=i/60;
     burst(0,i%plantVoices.length);burst(1,i%plantVoices.length);
    }
   }else{
    muted=true;burst(0,2);
    ctx.currentTime=.5;muted=false;engine.audio.configure({sfxMuted:true});burst(1,2);
    ctx.currentTime=1;engine.audio.configure({sfxMuted:false});
    ctx.currentTime=1.1;burst(0,2);
    ctx.currentTime=1.6;burst(1,2);
    ctx.currentTime=2.1;burst(0,2);burst(1,2);
    ctx.currentTime=2.12;adapter.stop();
    ctx.currentTime=2.8;burst(1,2);
    ctx.currentTime=3;adapter.stop();engine.audio.scene(null);adapter.play(0,'win');
    ctx.currentTime=3.1;adapter.stop();
   }
   const pcm=(await offline.startRendering()).getChannelData(0);
   function stats(from,to){
    const part=pcm.subarray(Math.round(rate*from),Math.round(rate*to));
    let peak=0,sum=0,overs=0;
    for(const x of part){
     peak=Math.max(peak,Math.abs(x));sum+=x*x;
     if(Math.abs(x)>=1)overs++;
    }
    return {peak,rms:Math.sqrt(sum/part.length),overs};
   }
   if(mode==='dense')return stats(0,4);
   return {muted:stats(0,1),p1:stats(1.1,1.45),p2:stats(1.6,1.95),both:stats(2.1,2.12),
    paused:stats(2.2,2.8),resume:stats(2.8,3),win:stats(3,3.1),exit:stats(3.2,4)};
  };
  const run=mode=>page.evaluate('('+render.toString().replace('/*MIXER*/',()=>source)+')("'+mode+'")');
  const dense=await run('dense'),flow=await run('flow');
  t.diagnostic(JSON.stringify({dense,flow}));
  assert.equal(dense.overs,0);
  assert.ok(dense.peak<=.901&&dense.rms>.05);
  for(const key of ['muted','paused','exit'])assert.equal(flow[key].peak,0,key);
  for(const key of ['p1','p2','both','resume','win'])assert.ok(flow[key].rms>.005,key);
 }finally{await browser.close()}
});
