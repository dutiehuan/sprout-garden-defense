// node qa/audio-return.cjs [entry.html] [report.json]
'use strict';
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {chromium}=require(require.resolve('playwright',{paths:[path.resolve('.build/webkit-check')]}));
async function trial({rate,legacy,scenario,gap}){
 const d=new OfflineAudioContext(3,rate,rate),merge=d.createChannelMerger(3);
 merge.connect(d.destination);
 const ctx={state:'running',sampleRate:rate,destination:merge,get currentTime(){return d.currentTime},suspend:async()=>{throw Error('refused')}};
 for(const key of ['createOscillator','createBuffer','createBufferSource','createWaveShaper','createBiquadFilter'])ctx[key]=d[key].bind(d);
 ctx.createGain=()=>{const g=d.createGain();if(legacy)Object.defineProperty(g.gain,'cancelAndHoldAtTime',{value:undefined});return g};
 window.AudioContext=function(){return ctx};
 window.dispatchEvent(new Event('pointerdown'));
 closePanel();
 audioState.out.connect(merge,0,1);
 const info={};
 const plan=[
  [.1,()=>{if(scenario!=='fresh')sound('hit')}],
  [.12,()=>{if(scenario==='afterResume')window.dispatchEvent(new Event('pagehide'))}],
  [.14,()=>{if(scenario==='afterResume')window.dispatchEvent(new Event('pageshow'))}],
  [.3,()=>{info.mute=d.currentTime;act('sound');info.muted=muted}],
  [.3+gap,()=>{
   info.unmute=d.currentTime;info.cachedGain=audioState.out.gain.value;act('sound');info.restored=!muted;
   info.volume=sfxGain();const click=[...audioState.effects.values()].find(v=>v.name==='click');click.node.connect(merge,0,2);
  }]
 ].map(([t,run])=>[d.suspend(t),run]);
 const rendered=d.startRendering();
 for(const [ready,run] of plan){await ready;run();await d.resume()}
 const pcm=await rendered,post=pcm.getChannelData(1),pre=pcm.getChannelData(2);
 const start=Math.round(rate*info.unmute);
 const from=Math.max(0,1-(info.unmute-info.mute)/.035);
 let maxError=0,settled=0,fullError=0,heldPeak=0,level=0;
 // Only inspect the fully muted part. A hit may still ring before the switch.
 const silentStart=Math.ceil((info.mute+.035)*rate);
 for(let i=silentStart;i<start;i++)heldPeak=Math.max(heldPeak,Math.abs(post[i]));
 for(let i=0;i<Math.floor(rate*.07);i++){
  const full=pre[start+i]*info.volume;
  const expected=full*(from+(1-from)*Math.min(i/(rate*.035),1));
  const error=Math.abs(post[start+i]-expected);
  maxError=Math.max(maxError,error);
  fullError=Math.max(fullError,Math.abs(post[start+i]-full));
  if(i>=rate*.036)settled=Math.max(settled,error);
  level=Math.max(level,Math.abs(full));
 }
 return {...info,from,maxError,fullError,settled,heldPeak,level};
}
async function check(browser,entry){
 const html=fs.readFileSync(entry,'utf8');
 const sha256=createHash('sha256').update(html).digest('hex');
 const marker='reset(profile.last,profile.deck);';
 assert.equal(html.split(marker).length,2);
 const body=html.replace(marker,()=> 'window.trial='+trial.toString()+';'+marker);
 const url='https://click-audio.invalid/';
 const result={sha256,edge:browser.version(),method:'Edge OfflineAudioContext, HUD mute toggles, linear 35 ms effects fade, post-bus vs isolated click',rows:[],errors:[]};
 const page=await browser.newPage({serviceWorkers:'block'});
 try{
  page.on('pageerror',e=>result.errors.push(e.message));
  await page.route('**/*',route=>route.request().url()===url
   ? route.fulfill({contentType:'text/html; charset=utf-8',body}) : route.abort());
  for(const rate of [44100,48000])for(const legacy of [false,true])
   for(const scenario of ['fresh','afterHit','afterResume'])for(const gap of [.017,.104]){
    const opts={rate,legacy,scenario,gap};
    await page.goto(url);
    const row={...opts,...await page.evaluate(args=>window.trial(args),opts)};
    result.rows.push(row);
    try{
     assert.ok(row.muted&&row.restored&&row.level>.01,'missing click');
     assert.equal(row.from===0,gap>.035,'wrong interruption time');
     assert.equal(row.heldPeak,0,'signal after mute');
     assert.ok(row.settled<1e-6,'final level');
     assert.ok(row.maxError<1e-6,'click envelope');
    }catch(e){result.errors.push({...opts,message:e.message})}
   }
 }finally{await page.close()}
 return result;
}
async function main(){
 const [entry='萌芽保卫战.html',output='.build/audio-return.json']=process.argv.slice(2);
 const browser=await chromium.launch({channel:'msedge'});
 try{
  const result=await check(browser,entry);
  fs.mkdirSync(path.dirname(output),{recursive:true});
  fs.writeFileSync(output,JSON.stringify(result,null,2)+'\n');
  console.log(result.sha256,result.rows.length,'cases, errors',result.errors.length);
  for(const gap of [.017,.104]){
   const rows=result.rows.filter(r=>r.gap===gap);
   console.log(gap,'peak absolute error',Math.max(...rows.map(r=>r.maxError)));
  }
  assert.equal(result.rows.length,24);
  assert.deepEqual(result.errors,[]);
 }finally{await browser.close()}
}
main().catch(e=>{console.error(e.message.slice(0,600));process.exitCode=1});
