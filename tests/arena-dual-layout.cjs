'use strict';
// Exercise one continuous match through both rotations, cutout changes, pause
// and the natural result. All viewport values and hit tests use CSS pixels.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const fixture=require('./arena-dual-fixture.cjs');
const browserName=process.argv[2]||'chromium';
assert.ok(['chromium','webkit'].includes(browserName));
const {html,meta}=fixture.mount(),out=fixture.out(browserName);
fs.mkdirSync(out,{recursive:true});
const report={browserName,...meta,dpr:2,layouts:[],errors:[],passed:false};
// width, height, left, top, bottom, right (defaults to left). Keep the two
// one-sided notches adjacent to test a moving safe area at constant size.
const sizes=[
 [390,844,0,47,34],[844,390,47,0,21],[320,480,0,59,52],[480,280,30,24,24],
 [844,390,59,0,21,0],[844,390,0,0,21,59],[568,320,44,24,21],
 [320,568],[360,640,0,24,24],[667,375],[740,360],[430,932,0,59,34],
 [768,1024],[1024,768],[1280,720],[360,740,0,38,18],[600,600,0,24,20],
 [740,412,25,0,21,0],[480,320],[375,667,0,20,22],[932,430,59,0,21],
 [480,280,30,24,34]
];
function measure(stage){
 const bounds=el=>el.getBoundingClientRect(),safe=bounds(document.getElementById('garden-safe'));
 const visible=el=>el.getClientRects().length&&getComputedStyle(el).visibility!=='hidden';
 const shown=(el,selector)=>[...el.querySelectorAll(selector)].filter(visible);
 const inside=(b,r)=>b.left>=r.left-1&&b.top>=r.top-1&&b.right<=r.right+1&&b.bottom<=r.bottom+1;
 const rect=b=>[b.x,b.y,b.width,b.height];
 const issues=[],battle=stage==='battle'||stage==='cooldowns',controls=[],zones=[];
 const surfaces=shown(document,battle?'.ad-lane':'.ad-modal');
 const wide=innerWidth>innerHeight;
 if(surfaces.length!==(battle?2:1))issues.push(['surface count',surfaces.length]);
 if(document.documentElement.scrollWidth>innerWidth+1||document.documentElement.scrollHeight>innerHeight+1)
  issues.push(['page scroll']);
 if(battle&&surfaces.length===2){
  const [first,second]=surfaces.map(bounds);
  if(wide?first.right>second.left+.1:first.bottom>second.top+.1)
   issues.push(['lane order or overlap',wide?'horizontal':'vertical',rect(first),rect(second)]);
 }
 for(const [i,surface] of surfaces.entries()){
  const zone=bounds(surface),buttons=shown(surface,'button'),name=battle?'P'+(i+1):stage;
  zones.push({name,box:rect(zone),buttons:buttons.length});
  if(battle){
   const count=shown(surface,'[data-card][data-cd] i').length;
   zones.at(-1).cooldowns=count;
   if(count!==(stage==='cooldowns'?2:0))issues.push([name,'cooldowns',count]);
   if(stage==='cooldowns'&&bounds(surface.querySelector('.ad-field')).height<84){
    const hint=surface.querySelector('.ad-clock').textContent;
    zones.at(-1).hint=hint;
    if(hint!=='技能还需 12 秒')issues.push([name,'missing skill cooldown',hint]);
   }
  }
  if(!inside(zone,safe))issues.push([name,'safe',rect(zone)]);
  if(!buttons.length)issues.push([name,'no buttons']);
  if(battle)for(const [key,count] of Object.entries({card:7,cell:4,shovel:1,pause:1})){
   const found=buttons.filter(el=>el.matches('[data-'+key+']')).length;
   if(found!==count)issues.push([name,key,'expected',count,'found',found]);
  }
  for(const [j,button] of buttons.entries()){
   const b=bounds(button),id=name+' '+(button.getAttribute('aria-label')||button.className||'button')+' #'+j;
   if(!inside(b,safe)||!inside(b,zone))issues.push([id,'outside',rect(b)]);
   if(Math.min(b.width,b.height)<43.99)issues.push([id,'small',rect(b)]);
   // The centre alone misses a neighbouring card stealing part of a cell.
   for(const [x,y] of [[.5,.5],[.2,.5],[.8,.5],[.5,.2],[.5,.8]]){
    const hit=document.elementFromPoint(b.x+x*b.width,b.y+y*b.height);
    if(!button.contains(hit)){
     issues.push([id,'obscured',x,y,hit?.className||hit?.tagName]);break;
    }
   }
   for(const other of controls){
    const r=other.box;
    if(Math.min(b.right,r.right)-Math.max(b.left,r.left)>.1&&Math.min(b.bottom,r.bottom)-Math.max(b.top,r.top)>.1)
     issues.push([id,'overlap',other.id]);
   }
   controls.push({id,box:b});
  }
  for(const el of [surface,...shown(surface,'*')]){
   const tag=name+' '+(el.className||el.tagName);
   if(el.clientWidth&&el.clientHeight&&(el.scrollWidth>el.clientWidth+1||el.scrollHeight>el.clientHeight+1))
    issues.push([tag,'overflow',el.scrollWidth-el.clientWidth,el.scrollHeight-el.clientHeight]);
   for(const node of el.childNodes){
    if(node.nodeType!==Node.TEXT_NODE||!node.textContent.trim())continue;
    const range=document.createRange();range.selectNodeContents(node);
    const b=range.getBoundingClientRect(),owner=el.closest('button')||surface;
    if(b.width&&b.height&&(!inside(b,bounds(owner))||!inside(b,safe)))
     issues.push([tag,'text clipped',node.textContent.trim(),rect(b)]);
   }
  }
 }
 const minTap=controls.length?Math.min(...controls.map(({box})=>Math.min(box.width,box.height))):0;
 return {safe:rect(safe),wide,zones,minTap,issues};
}
async function run(){
 const browser=await require('playwright')[browserName].launch(browserName==='chromium'?{channel:'msedge'}:{});
 report.version=browser.version();
 try{
  const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,deviceScaleFactor:report.dpr});
  page.setDefaultTimeout(7000);
  page.on('pageerror',e=>report.errors.push(e.message));
  const url='http://dual-layout.test/';
  await page.route('**/*',route=>route.request().url()===url?
   route.fulfill({body:html,contentType:'text/html; charset=utf-8'}):route.abort());
  await page.goto(url);
  await page.waitForFunction(()=>!!window.dualTest);
  const tap=selector=>page.locator(selector).first().tap();
  async function resize([width,height,left=0,top=0,bottom=0,right=left]){
   await page.setViewportSize({width,height});
   await page.evaluate(insets=>{
    for(const [side,n] of Object.entries(insets))document.documentElement.style.setProperty('--safe-'+side,n+'px');
    return new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())));
   },{left,right,top,bottom});
  }
  async function sweep(stage){
   await page.locator(stage==='battle'||stage==='cooldowns'?'.ad-lane':'.ad-modal').first().waitFor({state:'visible'});
   for(const [i,size] of sizes.entries()){
    await resize(size);
    const row={stage,size,...await page.evaluate(measure,stage)};
    report.layouts.push(row);
    if(i<4||i===sizes.length-1||row.issues.length){
     row.image='layout-'+stage+'-'+size.join('-')+'.png';
     await page.screenshot({path:path.join(out,row.image)});
    }
   }
   await resize(sizes[0]);
  }
  // Keep both layout sweeps at a known game time. On slow runs enemies can
  // otherwise reach column 4 while the browser cycles through 22 viewports.
  await page.evaluate(()=>{dualTest.unlock();dualTest.hold(true);dualTest.open()});
  await sweep('rules');
  await tap('[data-dual-pick]');
  for(let i=0;i<2;i++){
   await tap('[data-pp-fill]');
   assert.equal(await page.locator('.pp-slot').count(),7);
   await tap('[data-pp-start]');
  }
  await page.evaluate(()=>dualTest.advance(1));
  await sweep('battle');
  await page.evaluate(()=>{
   const m=dualTest.match;
   for(const [i,l] of m.lanes.entries()){
    for(const [slot,col] of [[1,0],[3,3]]){
     if(!m.select(i,slot)||!m.cell(i,col)||l.plants[col]?.t!==l.deck[slot]||!(l.cd[slot]>0))
      throw Error('P'+(i+1)+' 未种下第 '+(slot+1)+' 张卡 '+l.notice);
    }
    if(!m.cell(i,0)||m.cell(i,0)||l.skillCd!==12||l.notice!=='技能还需 12 秒')
     throw Error('P'+(i+1)+' 未进入技能冷却 '+l.notice);
   }
  });
  await sweep('cooldowns');
  await page.evaluate(()=>dualTest.hold(false));
  await tap('.ad-lane button[data-pause]');
  await sweep('pause');
  await tap('[data-dual-resume]');
  await page.evaluate(()=>dualTest.finish());
  await sweep('result');
  const failed=report.layouts.filter(row=>row.issues.length);
  report.minTap=Math.min(...report.layouts.map(row=>row.minTap));
  console.log(browserName,report.layouts.length,'layouts',failed.length,'failed','min tap',report.minTap);
  assert.deepEqual(report.errors,[]);
  assert.deepEqual(failed.slice(0,2),[]);
  report.passed=true;
 }finally{
  fs.writeFileSync(path.join(out,'layout.json'),JSON.stringify(report,null,2));
  await browser.close();
 }
}
run().catch(error=>{console.error(error);process.exitCode=1});
