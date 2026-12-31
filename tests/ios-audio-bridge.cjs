'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto'),{pathToFileURL}=require('node:url');
const sha256=data=>createHash('sha256').update(data).digest('hex');
// node tests/ios-audio-bridge.cjs <unsigned.ipa> <new directory under .build>
// Exercise the shipped page and bridge in desktop browsers. Only the iOS
// message handlers and native plugin export are simulated here.
const {execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'..'),ipa=path.resolve(process.argv[2]),out=path.resolve(process.argv[3]);
assert.ok(out.startsWith(path.join(root,'.build')+path.sep));
fs.mkdirSync(path.dirname(out),{recursive:true});fs.mkdirSync(out);
function entry(name){
 return execFileSync('python',['-B','-c',
  'import sys,zipfile; sys.stdout.buffer.write(zipfile.ZipFile(sys.argv[1]).read(sys.argv[2]))',
  ipa,'Payload/App.app/'+name],{maxBuffer:8*1024*1024,windowsHide:true});
}
const source=path.join(out,'index.html'),html=entry('public/index.html');
assert.deepEqual(html,fs.readFileSync(path.join(root,'萌芽保卫战.html')));
fs.writeFileSync(source,html);
const bridge=entry('Frameworks/Capacitor.framework/native-bridge.js').toString('utf8');
const report={ipaSha256:sha256(fs.readFileSync(ipa)),pageSha256:sha256(html),bridgeSha256:sha256(bridge),simulation:'iOS native message endpoints and App wrapper simulated. Desktop browsers and original Capacitor native-bridge.js, not an iOS device.'};
function setup(){
 const registrations=[];
 window.webkit={messageHandlers:{bridge:{postMessage(data){
  if(data.pluginId==='App'&&data.methodName==='addListener'&&data.options.eventName==='appStateChange')
   registrations.push(data.callbackId);
 }}}};
 window.Capacitor={Plugins:{},DEBUG:false,isLoggingEnabled:false};
 window.WEBVIEW_SERVER_URL='capacitor://localhost';
 window.CapacitorNativeConfig={cookiesEnabled:false,httpEnabled:false};
 let pauses=0,devices=[],loops=new Set();
 window.addEventListener('sproutbackground',()=>pauses++);
 if(window.AudioContext){
  const Original=window.AudioContext;
  window.AudioContext=class extends Original{
   constructor(...args){super(...args);devices.push(this)}
   createBufferSource(){
    const src=super.createBufferSource(),start=src.start;
    src.start=function(...args){
     if(src.loop){loops.add(src);src.addEventListener('ended',()=>loops.delete(src))}
     return start.apply(src,args);
    };
    return src;
   }
  };
 }
 window.signal=isActive=>{
  if(registrations.length!==1)throw Error('Expect one App listener, got '+registrations.length);
  Capacitor.fromNative({callbackId:registrations[0],pluginId:'App',methodName:'addListener',success:true,save:true,data:{isActive}});
 };
 window.read=()=>({platform:Capacitor.getPlatform(),registered:registrations.length,pauses,webAudio:!!window.AudioContext,
  devices:devices.length,state:devices[0]?.state,clock:devices[0]?.currentTime,loops:loops.size,
  paused:!!document.querySelector('.pd-intermission')});
}
function appExport(){
 window.Capacitor.Plugins.App={addListener:(type,fn)=>Capacitor.addListener('App',type,fn)};
 if(!localStorage.getItem('sprout.garden.v2'))localStorage.setItem('sprout.garden.v2',JSON.stringify({best:[3]}));
}
async function run(kind){
 const browser=await require('playwright')[kind].launch(kind==='chromium'?{channel:'msedge'}:{});
 try{
  const page=await browser.newPage({viewport:{width:844,height:390},hasTouch:true,isMobile:true});
  const rows=report[kind]={version:browser.version(),errors:[],events:[]};
  page.setDefaultTimeout(5500);
  page.on('pageerror',err=>rows.errors.push(err.message));
  await page.addInitScript({content:'('+setup+')();\n'+bridge+'\n;('+appExport+')();'});
  await page.goto(pathToFileURL(source).href);
  const sample=async(stage)=>{
   const state=await page.evaluate(()=>window.read());rows.events.push({stage,...state});return state;
  };
  const initial=await sample('boot');
  assert.equal(initial.platform,'ios');assert.equal(initial.registered,1);
  await page.locator('.menu-item').filter({hasText:'多人防御战'}).tap();
  await page.locator('[data-boss="7"]').tap();
  await page.locator('[data-start-boss]').tap();
  await page.evaluate(require('./people-deploy.cjs'));
  if(initial.webAudio)await page.waitForFunction(()=>read().loops===1&&read().clock>.55&&read().state==='running');
  for(const overlap of [false,true]){
   const start=await sample('battle');
   assert.ok(!start.paused);
   await page.evaluate(overlap=>{
    signal(false);signal(false);
    if(overlap){
     dispatchEvent(new Event('pagehide'));signal(true);dispatchEvent(new Event('focus'));
    }
   },overlap);
   await page.waitForFunction(()=>read().paused&&(!read().webAudio||read().state==='suspended'));
   const away=await sample(overlap?'shellBackBeforePage':'shellOnlyAway');
   assert.equal(away.pauses,start.pauses+1);
   if(initial.webAudio)assert.equal(away.state,'suspended');
   await page.evaluate(overlap=>{
    if(overlap)dispatchEvent(new Event('pageshow'));else signal(true);
    signal(true);
   },overlap);
   if(initial.webAudio)await page.waitForFunction(at=>read().clock>at+.25&&read().state==='running',away.clock);
   const active=await sample('automaticReturn');
   assert.equal(active.pauses,away.pauses);assert.ok(active.paused);
   if(initial.webAudio){assert.equal(active.loops,1);assert.equal(active.devices,1)}
   await page.locator('[data-action=resume]').tap();
  }
  assert.deepEqual(rows.errors,[]);
  console.log(kind,'webAudio',initial.webAudio,'2 departures and returns, original bridge and in-game pause pass');
 }finally{await browser.close()}
}
(async()=>{for(const kind of ['chromium','webkit'])await run(kind)})().catch(e=>{console.error(e);process.exitCode=1})
.finally(()=>fs.writeFileSync(path.join(out,'report.json'),JSON.stringify(report,null,2)));
