// NODE_PATH=.build/webkit-check/node_modules node tests/skill-voices.cjs <entry.html> <directory under .build>
// Schedule the shipped graph against native OfflineAudioContext nodes. The
// rack reuses the same noise onset per voice so randomness cannot fake ID.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto'),{chromium}=require('playwright');
const {seeds,foeStats}=require('../src/roster.js');
const [entry,directory]=process.argv.slice(2),dir=path.resolve(directory);
assert.ok(dir.startsWith(path.resolve(__dirname,'../.build')+path.sep));
const raw=fs.readFileSync(entry),code=['foe-skill-sound','audio'].map(name=>fs.readFileSync(path.join(__dirname,'../src/'+name+'.js'),'utf8').replaceAll('\r\n','\n')).join('\n');
assert.ok(raw.includes(code),'packaged Web Audio source mismatch');
fs.mkdirSync(dir,{recursive:true});
const hash=data=>createHash('sha256').update(data).digest('hex');
const rate=22050,span=rate*.8,phases=['charge','release','hit'];
const spells=Object.entries({orb:'暗影弹',meteor:'陨星坠落',frost:'冰晶风暴',shadow:'暗影冲击'});
const lines=[
 ...seeds.map(s=>['plant:'+s.id,s.name+' · '+s.signature.name]),
 ...foeStats.map(f=>['foe:'+f.id,f.name]),
 ...spells.map(([id,name])=>['boss:'+id,name]),
 ...foeStats.filter(f=>f.rank).flatMap(f=>spells.map(([id,name])=>['boss:'+id,f.name+' · '+name,':'+f.id])),
 ...foeStats.map(f=>['bite:'+f.id,f.name+' · 啃咬'])
];
const filename=cue=>cue.replaceAll(':','-')+'.wav';
async function render({batch,rate,span,mode,releaseFrames,quickReturn}){
 const clock=new OfflineAudioContext(1,span*(batch?.length||4),rate);
 const ctx={sampleRate:rate,currentTime:0,state:'running',destination:clock.destination,
  suspend(){this.state='suspended';return Promise.resolve()},resume(){this.state='running';return Promise.resolve()}};
 for(const key of ['createWaveShaper','createBuffer','createBufferSource','createGain','createBiquadFilter','createOscillator'])
  ctx[key]=clock[key].bind(clock);
 const window={AudioContext:function(){return ctx}},document={hidden:false};
 /*SOURCE*/
 configureAudio({musicMuted:true,sfxVolume:1});unlockAudio();
 const phaseNames=['charge','release','hit'];
 let assertions;
 if(batch){
  for(const [i,name] of batch.entries()){
   audioState.noiseIndex=0;
   const times=releaseFrames?[0,releaseFrames[i]/60,.8]:[0];
   for(const [j,time] of times.entries()){
    const cue=releaseFrames?name+':'+phaseNames[j]:name;
    ctx.currentTime=i*span/rate+time;
    sfx(cue);
    if(audioState.last[cue]!==ctx.currentTime)throw Error('not scheduled '+cue);
   }
  }
 }else if(mode==='crowd'){
  let high=0;
  for(let i=0;i<30;i++){
   ctx.currentTime=i*.081;
   for(const id of [1,2,0,4])sfx('plant:'+id+':'+phaseNames[i%3]);
   for(const id of [0,1,8,13,22,24,26,32,47])sfx('bite:'+id+':hit');
   for(const cue of ['correct','hit','frost','shoot','boss:shadow:'+phaseNames[i%3]+':49'])sfx(cue);
   const n=[...audioState.effects.values()].filter(s=>s.end>ctx.currentTime).length;
   high=Math.max(n,high);
  }
  assertions={high};
 }else{
  const stop=clock.suspend(.032),reopen=clock.suspend(.16),strike=clock.suspend(.82);
  for(const cue of ['plant:0:charge','plant:28:charge','plant:4:release','plant:4:hit','foe:31:charge','boss:frost:charge:8'])sfx(cue);
  const result=clock.startRendering();
  await stop;
  ctx.currentTime=clock.currentTime;
  const cutAt=Math.round(ctx.currentTime*rate);
  const before=audioState.effects.size,planned=[...audioState.effects.values()].filter(v=>v.start>ctx.currentTime).length;
  document.hidden=mode==='hidden';
  if(mode==='hidden')audioVisibility();
  else configureAudio(mode==='muted'?{sfxMuted:true}:{sfxVolume:0});
  sfx('plant:14:hit');
  const after=audioState.effects.size;
  // A WebView can unfreeze before the audio thread has consumed a single
  // silent block. Reopen on the same sample to expose any surviving tails.
  const restore=()=>{
   document.hidden=false;
   if(mode==='hidden')audioVisibility();
   else configureAudio({sfxMuted:false,sfxVolume:1});
  };
  if(quickReturn)restore();
  await clock.resume();await reopen;
  ctx.currentTime=clock.currentTime;
  if(!quickReturn)restore();
  await clock.resume();await strike;
  ctx.currentTime=clock.currentTime;
  const replay=audioState.effects.size;
  sfx('plant:4:hit');
  await clock.resume();
  const pcm=(await result).getChannelData(0);
  const peak=(start,end)=>pcm.subarray(Math.ceil(start*rate),Math.floor(end*rate)).reduce((m,n)=>Math.max(m,Math.abs(n)),0);
  const silence=pcm.subarray(cutAt,Math.floor(rate*.81)).reduce((m,n)=>Math.max(m,Math.abs(n)),0);
  return {before,planned,after,replay,cutAt,opening:peak(0,.03),silence,fresh:peak(.83,1.1)};
 }
 const pcm=(await clock.startRendering()).getChannelData(0);
 let data='',peak=0;
 for(let i=0;i<pcm.length;i+=8192){
  const block=pcm.subarray(i,i+8192);
  for(const value of block)peak=Math.max(peak,Math.abs(value));
  const bytes=new Uint8Array(Int16Array.from(block,x=>Math.round(x*32767)).buffer);
  data+=String.fromCharCode(...bytes);
 }
 return {data:batch?btoa(data):undefined,peak,...assertions};
}

function stats(pcm){
 let peak=0,power=0,change=0,prev=0;
 for(let i=0;i<pcm.length;i+=2){
  const n=pcm.readInt16LE(i)/32767;
  peak=Math.max(peak,Math.abs(n));power+=n*n;change+=(n-prev)**2;prev=n;
 }
 return {sha256:hash(pcm),peak,rms:Math.sqrt(power/span),slope:Math.sqrt(change/power)};
}
// Compare time-resolved spectra after normalising energy. A gain-only edit
// or a different noise start must not turn a duplicate into a distinct cast.
// 512-sample Hann windows, 50% overlap, 43–3618 Hz, first 400 ms per phase.
const hann=Float64Array.from({length:512},(_,i)=>1-Math.cos(2*Math.PI*i/512));
const bins=Float64Array.from({length:84},(_,i)=>2*Math.cos(2*Math.PI*(i+1)/512));
function spectrum(pcm){
 const x=new Float64Array(512),values=[];
 for(let t=0;t+512<=.4*rate;t+=256){
  for(let j=0;j<512;j++)x[j]=pcm.readInt16LE(2*(t+j))*hann[j];
  for(const c of bins){
   let a=0,b=0;
   for(let j=0;j<512;j++){
    const n=x[j]+c*a-b;
    b=a;a=n;
   }
   values.push(Math.sqrt(a*a+b*b-c*a*b));
  }
 }
 const norm=Math.hypot(...values);
 return Float64Array.from(values,v=>v/norm);
}
function closest(casts){
 const ids=Object.keys(casts),parts=Object.keys(casts[ids[0]]);
 let average=0,pair,highest=0,phasePair;
 for(let i=1;i<ids.length;i++)for(let j=0;j<i;j++){
  let sum=0;
  for(const phase of parts){
   const a=casts[ids[i]][phase],b=casts[ids[j]][phase];
   let dot=0;
   for(let k=0;k<a.length;k++)dot+=a[k]*b[k];
   sum+=dot;
   if(dot>highest){highest=dot;phasePair=[ids[i],ids[j],phase]}
  }
  if(sum/parts.length>average){average=sum/parts.length;pair=[ids[i],ids[j]]}
 }
 return {average,pair,highest,phasePair};
}
function wave(data){
 const h=Buffer.alloc(44);
 h.write('RIFF');h.writeUInt32LE(36+data.length,4);h.write('WAVEfmt ',8);
 h.writeUInt32LE(16,16);h.writeUInt16LE(1,20);h.writeUInt16LE(1,22);
 h.writeUInt32LE(rate,24);h.writeUInt32LE(2*rate,28);h.writeUInt16LE(2,32);h.writeUInt16LE(16,34);
 h.write('data',36);h.writeUInt32LE(data.length,40);
 return Buffer.concat([h,data]);
}
function gallery(){
 const controls=lines.map(([id,label,suffix=''])=>'<article><strong>'+label+'</strong><span>'+
  (id.startsWith('plant:')?'<button data-src="'+filename(id+':full')+'">整招</button>':'')+
  (id.startsWith('bite:')?['charge','hit']:phases).map(p=>'<button data-src="'+filename(id+':'+p+suffix)+'">'+
   ({charge:'蓄力',release:'释放',hit:'命中'}[p])+'</button>').join('')+'</span></article>').join('');
 return '<!doctype html><html lang="zh"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'+
  '<title>萌芽保卫战 · 技能试听</title><style>body{margin:auto;max-width:920px;padding:16px;color:#efffe6;background:#132734;font:16px/1.55 system-ui}'+
  'main{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,365px),1fr));gap:10px}article{display:flex;align-items:center;flex-wrap:wrap;justify-content:space-between;background:#1b3d4c;padding:12px;border-radius:12px}'+
  'button{cursor:pointer;background:#defbb0;border:0;color:#143b32;border-radius:9px;font-size:15px;padding:10px;margin:2px}button:focus{background:#ffdb91}p{color:#a5d5d0}</style>'+
  '<h1>萌芽保卫战 · 技能试听</h1><p>58 株植物、50 种僵灵、20 位首领各自的 4 招和啃咬音色。点击分段试听，默认音效音量为 48%。「整招」按冒险模式 1 倍速的蓄力、释放和命中时刻合成。实战按触发条件播放。</p><main>'+controls+'</main>'+
  '<script>const a=new Audio();a.volume=.48;document.onclick=e=>{if(e.target.dataset.src){a.src=e.target.dataset.src;a.play()}};document.onvisibilitychange=()=>{if(document.hidden)a.pause()}</script></html>';
}
async function run(){
 const browser=await chromium.launch({channel:'msedge'}),report={browser:browser.version(),entry:hash(raw),audio:hash(code),rate,cues:{},checks:{}};
 try{
  const page=await browser.newPage();
  await page.addScriptTag({content:'window.renderRack='+render.toString().replace('/*SOURCE*/',()=>code)});
  const inspect=opts=>page.evaluate(args=>window.renderRack(args),{rate,span,...opts});
  const cues=lines.flatMap(([id,,suffix=''])=>phases.filter(p=>!id.startsWith('bite:')||p!=='release').map(p=>id+':'+p+suffix));
  const unique=new Set();
  const casts={plant:{},foe:{},bite:{}},bySpell={},byBoss={};
  for(let i=0;i<cues.length;i+=24){
   const batch=cues.slice(i,i+24),{data,peak}=await inspect({batch}),buffer=Buffer.from(data,'base64');
   assert.ok(peak<.38);
   for(const [j,name] of batch.entries()){
    const pcm=buffer.subarray(j*span*2,(j+1)*span*2),r=report.cues[name]=stats(pcm);
    assert.ok(!unique.has(r.sha256),'shared waveform '+name);
    unique.add(r.sha256);
    assert.ok(r.rms>.001&&r.peak<.38&&r.slope<1,name+' silent or clipped');
    const [family,id,phase,actor]=name.split(':');
    if(casts[family])(casts[family][id]??={})[phase]=spectrum(pcm);
    if(family==='boss'&&actor){
     const data=spectrum(pcm);
     ((bySpell[id]??={})[actor]??={})[phase]=data;
     ((byBoss[actor]??={})[id]??={})[phase]=data;
    }
    fs.writeFileSync(path.join(dir,filename(name)),wave(pcm));
   }
  }
  // Render each full cast through the actual mixer, including overlapping
  // tails. At normal speed guideSkill releases on the first fixed step with
  // time left <= flight duration. The hit lands on frame 48.
  assert.match(raw.toString(),/const skillWindup=\.8,/);
  const complete=report.complete={},fullSpan=span*2;
  for(let i=0;i<seeds.length;i+=12){
   const plants=seeds.slice(i,i+12);
   const batch=plants.map(s=>'plant:'+s.id);
   const releaseFrames=plants.map(s=>Math.ceil(48-60*s.signature.duration-1e-8));
   const {data,peak}=await inspect({batch,span:fullSpan,releaseFrames});
   assert.ok(peak<.38);
   const pcm=Buffer.from(data,'base64');
   for(const [j,name] of batch.entries()){
    const buf=pcm.subarray(j*fullSpan*2,(j+1)*fullSpan*2);
    const frames=[0,releaseFrames[j],48];
    const peaks=frames.map(frame=>{
     const start=Math.round(rate*frame/60);
     return stats(buf.subarray(2*start,2*(start+Math.round(.1*rate)))).peak;
    });
    assert.ok(peaks.every(x=>x>.01),name+' missing phase');
    const sha256=hash(buf);
    assert.ok(!unique.has(sha256),'duplicate complete cast '+name);
    unique.add(sha256);
    complete[name]={frames,peaks,sha256};
    fs.writeFileSync(path.join(dir,filename(name+':full')),wave(buf));
   }
  }
  assert.equal(Object.keys(complete).length,58);
  const groups={};
  for(const family of ['plant','foe','boss','bite']){
   const all=Object.entries(report.cues).filter(([name])=>name.startsWith(family+':')).map(([,r])=>r);
   groups[family]={count:all.length,minRms:Math.min(...all.map(r=>r.rms)),maxRms:Math.max(...all.map(r=>r.rms)),
    maxPeak:Math.max(...all.map(r=>r.peak)),maxSlope:Math.max(...all.map(r=>r.slope))};
  }
  report.groups=groups;
  console.log(groups);
  assert.equal(groups.plant.count,174);assert.equal(groups.foe.count,150);
  assert.equal(groups.boss.count,12+20*12);assert.equal(groups.bite.count,100);
  for(const [family,voices] of Object.entries(casts)){
   const r=groups[family].closest=closest(voices);
   console.log(family,r);
  }
  for(const [key,variants] of Object.entries({bySpell,byBoss})){
   const scores=groups.boss[key]={};
   for(const [id,voices] of Object.entries(variants)){
    assert.equal(Object.keys(voices).length,key==='bySpell'?20:4);
    scores[id]=closest(voices);
   }
   console.log(key,Object.values(scores).sort((a,b)=>b.average-a.average)[0],
    'highest phase',Math.max(...Object.values(scores).map(s=>s.highest)));
  }
  for(const [family,group] of Object.entries(groups)){
   const scores=group.closest?[group.closest]:[...Object.values(group.bySpell),...Object.values(group.byBoss)];
   for(const r of scores)assert.ok(r.average<.87&&r.highest<.97,family+' gestures too similar');
   assert.ok(group.maxRms/group.minRms<2,family+' gestures out of balance');
  }
  for(const hz of [rate,44100,48000])for(const quickReturn of [false,true]){
   for(const mode of ['hidden','muted','zero']){
    const label=hz===rate&&!quickReturn?mode:mode+'-'+hz+(quickReturn?'-quick':'');
    const r=report.checks[label]=await inspect({mode,rate:hz,span:hz*.8,quickReturn});
    console.log(label,r);
    assert.ok(r.before&&r.planned&&r.opening>.01&&r.fresh>.01,label);
    assert.equal(r.after+r.replay+r.silence,0,label);
   }
  }
  const crowd=report.checks.crowd=await inspect({mode:'crowd'});
  console.log('crowd',crowd);
  assert.ok(crowd.peak>.3&&crowd.peak<=.91&&crowd.high<110);
  fs.writeFileSync(path.join(dir,'index.html'),gallery());
  report.passed=true;
 }finally{
  fs.writeFileSync(path.join(dir,'voices.json'),JSON.stringify(report,null,2)+'\n');
  await browser.close();
 }
}
run().catch(err=>{console.error(err);process.exitCode=1});
