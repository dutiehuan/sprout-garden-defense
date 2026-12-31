'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {browserName,html,meta,out,checkLayout,sizes}=require('./plant-pick-ui.cjs');
// Include transition widths where the number of rows, card flow or font size
// changes. Sweep the complete collection as well as a fresh save with locks.
const extra=[
 [320,423,0,24,24],[320,441,0,24,24],[320,452,0,47,34],[320,467,0,59,52],
 [320,475,0,24,24],[320,510,0,24,34],[320,529,0,40,21],[320,560],[320,580,0,42,21],
 [320,600,0,30,16],[325,460,0,59,34],[336,460,0,59,34],[340,600,0,40,21],
 [343,450,0,28,21],[350,440,0,34,21],[352,500,0,28,21],[353,450,0,34,21],
 [360,420,0,32,21],[360,780,0,24,24],[361,476,0,31,22],[378,800,0,47,34],
 [384,599,0,40,21],[390,451,0,59,34],[393,852,0,59,34],[412,915,0,24,24],
 [414,896,0,44,34],[441,441,0,47,34],[440,320,30,24,24],[442,281,0,26,18],
 [480,280,36,24,24],[480,310,0,30,34],[480,320],[480,340,0,28,24],[497,312,44,0,21],
 [500,355],[500,398],[500,420],[514,390],[520,407],[525,410],[532,402],[550,350,48,0,18],
 [551,390,47,0,34],[568,320],[580,320,0,20],[590,352,48,0,21],[600,540,0,30,20],
 [635,320,0,24,24],[640,360,0,24,24],[670,375,44,0,21],[720,416,56,0,24],
 [735,373,48,0,21],[780,360,0,24,24],[800,360,44,0,21],[860,391,47,0,21],
 [867,411,48,0,21],[896,414,44,0,21],[932,430,59,0,21],[945,614],[1024,645],
 [960,727],[1184,737],[1120,768],[1180,782],[1366,1024],[1600,900],[1400,1050],
 [320,400],[320,400,0,24,24],[320,440,0,47,34],[320,470,0,59,52],[320,500,0,59,52],
 [320,480,0,44,34],[320,480,0,24,21],[320,490,0,59,52],[331,480,0,37,34],
 [340,480,0,59,52],[341,480,0,59,52],[342,480,0,59,52],[342,480,0,47,34],
 [369,480,0,59,52],[481,500],[482,500],[484,500],[495,500],[496,500],[498,500],
 [500,580],[501,580],[502,580],[503,580],[505,580],[808,320,0,59,24]
];
const views=[...new Map([...sizes,...extra].map(s=>[s.join('-'),s])).values()];
const report={browserName,...meta,views:views.length,layouts:[],errors:[]};
function sweep(full){
 const $=s=>document.querySelector(s),issues=[],seen=new Set(),profiles=new Set();
 let count=0,tap=100,art=500;
 function measure(step){
  const result=window.checkPicker();
  count++;
  tap=Math.min(tap,result.min.tap);art=Math.min(art,result.min.art);
  if(result.issues.length)issues.push([step,result.issues.slice(0,3)]);
 }
 const pages=Number($('.pp-pages b').textContent.split('/')[1]);
 for(let i=0;i<pages;i++){
  measure(i);
  for(const b of document.querySelectorAll('.pp-card'))seen.add(b.dataset.seed);
  $('.pp-pages button:last-child').click();
 }
 const spare=$('.pp-card:enabled:not([data-order])');
 if(spare){spare.click();measure('full');$('[data-pp-fill]').click()}
 $('[data-pp-info]').click();
 const detail=$('.pp-detail'),profile=$('.pp-profile'),back=$('[data-pp-return]');
 for(let i=0;i<(full?58:5);i++){
  const id=profile.querySelector('canvas').dataset.preview;
  profiles.add(id);
  const b=profile.getBoundingClientRect(),text=profile.lastElementChild.getBoundingClientRect();
  if(Math.min(b.top,text.top)<detail.getBoundingClientRect().top-1||
    Math.max(text.bottom,b.bottom)>back.getBoundingClientRect().top+1||
    profile.scrollHeight>profile.clientHeight+1||profile.scrollWidth>profile.clientWidth+1)issues.push(['profile',id]);
  if(i===0)measure('detail');
  $('.pp-pages button:last-child').click();
 }
 back.click();
 if(seen.size!==58||profiles.size!==(full?58:5))issues.push(['missing',seen.size,profiles.size]);
 return {count,tap,art,profiles:profiles.size,issues};
}
async function run(){
 const browser=await require('playwright')[browserName].launch(browserName==='chromium'?{channel:'msedge'}:{});
 try{
  const page=await browser.newPage({reducedMotion:'reduce',hasTouch:true,deviceScaleFactor:1});
  page.on('pageerror',e=>report.errors.push(e.message));
  await page.route('**/*',route=>route.request().url()==='http://sprout.test/'?
   route.fulfill({body:html,contentType:'text/html; charset=utf-8'}):route.abort());
  for(const full of [false,true]){
   await page.goto('http://sprout.test/');
   if(full){
    await page.evaluate(()=>localStorage.setItem('sprout.garden.v2',JSON.stringify({edition:4,open:50,best:Array(50).fill(3)})));
    await page.reload();
   }
   await page.waitForFunction(()=>window.picker?.state().panel==='home');
   await page.addScriptTag({content:'window.checkPicker='+checkLayout.toString()});
   await page.evaluate(()=>{picker.open({localPlayers:2,action:'P1 布阵'});document.querySelector('[data-pp-fill]').click()});
   for(const size of views){
    const [width,height,left=0,top=0,bottom=0,right=left]=size;
    await page.setViewportSize({width,height});
    await page.evaluate(safe=>{
     for(const [key,n] of Object.entries(safe))document.documentElement.style.setProperty('--safe-'+key,n+'px');
     return new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())));
    },{left,top,bottom,right});
    const row=await page.evaluate(sweep,full);
    report.layouts.push({full,size,...row});
    if(row.issues.length&&report.layouts.filter(r=>r.issues.length).length<=3)
     await page.screenshot({path:path.join(out,'layout-'+full+'-'+size.join('-')+'.png')});
   }
  }
  const bad=report.layouts.filter(r=>r.issues.length);
  console.log(browserName,report.layouts.length,'layouts',report.layouts.reduce((sum,r)=>sum+r.count,0),'checks',bad.length,'failed');
  assert.deepEqual(bad.slice(0,3),[]);assert.deepEqual(report.errors,[]);
  report.passed=true;
 }finally{
  fs.writeFileSync(path.join(out,'layout.json'),JSON.stringify(report,null,2));
  await browser.close();
 }
}
run().catch(error=>{console.error(error);process.exitCode=1});
