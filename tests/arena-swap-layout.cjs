'use strict';
// The dialog is the real one. Only advance simulation time between rounds.
// All coordinates are CSS pixels, with left/top/bottom/right safe insets.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {mount,ui,enter}=require('./arena-swap-fixture.cjs');
const browserName=process.argv[2]||'chromium';
const {out,launch}=ui(browserName);
const {html,meta}=mount(function(){
 const create=ArenaSwapModel.create;
 let match,advance;
 ArenaSwapModel.create=first=>{
  match=create(first);
  advance=match.tick;
  match.tick=()=>{};
  return match;
 };
 window.swapEndRound=()=>advance(ArenaSwapModel.rules.seconds);
 window.swapQueue=()=>advance(13);
});
const sizes=[
 [390,844,0,47,34],[844,390,59,0,21,0],[320,480,0,59,52],[480,280,36,24,24],
 [568,320,44,24,21],[360,640,0,24,24],[430,932,0,59,34],[812,375,0,0,21,47],
 [480,320,34,0,18],[844,390,47,0,21],[667,375],[740,360],[441,441,0,24,24],
 [500,500,0,28,24],[768,1024],[1024,768],[1280,720]
];
const report={...meta,browserName,errors:[],layouts:[],catalogs:[]};
function measure(kind){
 const sheet=document.querySelector('#sheet'),rect=el=>el.getBoundingClientRect(),safe=rect(document.querySelector('#garden-safe'));
 const issues=[],buttons=[],min={tap:Infinity,art:Infinity};
 const inside=(b,a)=>b.left>=a.left-1&&b.top>=a.top-1&&b.right<=a.right+1&&b.bottom<=a.bottom+1;
 const label=el=>el.className||el.tagName+' '+Object.keys(el.dataset).join(' ');
 const active=kind==='pause'||kind==='ready'?'.as-curtain':kind==='play'?'.as-play':null;
 const scope=active?sheet.querySelector(active):sheet;
 for(const el of [...new Set([sheet,scope,...scope.querySelectorAll('*')])]){
  if(!el.getClientRects().length||getComputedStyle(el).visibility==='hidden')continue;
  const b=rect(el),name=label(el);
  if(!inside(b,safe)||!inside(b,rect(sheet)))issues.push([name,'safe',b.x,b.y,b.width,b.height]);
  const dx=el.scrollWidth-el.clientWidth,dy=el.scrollHeight-el.clientHeight;
  if(dx>1||dy>1)issues.push([name,'overflow',dx,dy]);
  if(el.matches('button')){
   min.tap=Math.min(min.tap,b.width,b.height);
   if(!el.contains(document.elementFromPoint(b.left+b.width/2,b.top+b.height/2)))issues.push([name,'obscured']);
   for(const other of buttons){
    const a=rect(other);
    if(Math.min(a.right,b.right)-Math.max(a.left,b.left)>1&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>1)
     issues.push([name,'overlap',label(other)]);
   }
   buttons.push(el);
  }
  if(el.matches('.as-duo canvas,.asp-portrait canvas,.as-cards canvas,.asp-profile canvas,.pp-portrait canvas')){
   min.art=Math.min(min.art,b.width,b.height);
   if(!inside(b,rect(el.closest('button,.asp-profile,.as-duo')||scope)))issues.push([name,'art']);
  }
  for(const node of el.childNodes){
   if(node.nodeType!==3||!node.textContent.trim())continue;
   const range=document.createRange();range.selectNode(node);
   const owner=el.closest('button,.asp-profile,.pp-profile,.as-bar,.as-tips,.as-results,header,.content')||scope;
   if(!inside(range.getBoundingClientRect(),rect(owner)))issues.push([name,'text',node.textContent]);
  }
 }
 if(min.tap<24||min.art<12)issues.push(['minimum',min]);
 if(kind==='play'){
  const field=rect(sheet.querySelector('.as-field'));
  for(let row=0;row<5;row++){
   const lane=rect(sheet.querySelector('[data-lane="'+row+'"]'));
   if(lane.left<field.right-1||Math.abs(lane.y+lane.height/2-field.y-field.height*(row+.5)/5)>5)issues.push(['row',row]);
   for(let col=0;col<5;col++){
    const target=document.elementFromPoint(field.x+field.width*(col+.5)/6,field.y+field.height*(row+.5)/5);
    if(target?.dataset.cell!==String(row*5+col))issues.push(['cell',row,col]);
   }
  }
 }
 return {panel:sheet.dataset.panel,count:buttons.length,min,issues};
}
function sweep(kind){
 const detail=kind==='detail',next=document.querySelector('[data-asp-next]');
 const total=Number(document.querySelector('.asp-pages b').textContent.split('/')[1]);
 const seen=new Set(),issues=[];
 for(let i=0;i<total;i++){
  const visible=detail?'.asp-profile canvas[data-asp-art]':'[data-asp-card]';
  const ids=Array.from(document.querySelectorAll(visible),e=>e.dataset.aspArt??e.dataset.aspCard);
  for(const id of ids)seen.add(id);
  const row=window.measureSwap(kind);
  if(row.issues.length)issues.push({ids,issues:row.issues});
  next.click();
 }
 if(seen.size!==50)issues.push({missing:50-seen.size});
 return {total,seen:seen.size,issues};
}
async function run(){
 const browser=await launch();
 report.version=browser.version();
 try{
  const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,deviceScaleFactor:1,reducedMotion:'reduce'});
  page.setDefaultTimeout(5000);
  page.on('pageerror',e=>{report.errors.push(e.message);console.error(e.message)});
  await page.route('**/*',route=>route.request().url()==='http://swap-layout.test/'?
   route.fulfill({body:html,contentType:'text/html; charset=utf-8'}):route.abort());
  await page.addInitScript(()=>localStorage.setItem('sprout.garden.v2',JSON.stringify({edition:4,open:50,best:Array(50).fill(3)})));
  await page.goto('http://swap-layout.test/');
  await page.addScriptTag({content:'window.measureSwap='+measure.toString()});
  const tap=selector=>page.locator(selector).tap();
  async function resize([width,height,left=0,top=0,bottom=0,right=left]){
   await page.setViewportSize({width,height});
   await page.evaluate(insets=>{
    for(const [key,n] of Object.entries(insets))document.documentElement.style.setProperty('--safe-'+key,n+'px');
    return new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())));
   },{left,top,bottom,right});
  }
  async function check(kind){
   let failures=0;
   for(const size of sizes){
    await resize(size);
    const row=await page.evaluate(measure,kind);
    assert.ok(row.count>0,kind+' missing controls');
    report.layouts.push({kind,size,...row});
    if(row.issues.length&&++failures<=2)console.log(kind,size.join('-'),JSON.stringify(row.issues.slice(0,4)));
    if(sizes.indexOf(size)<4||row.issues.length)
     await page.screenshot({path:path.join(out,'layout-'+kind+'-'+size.join('-')+'.png')});
    if(kind==='foes'||kind==='detail'){
     const result=await page.evaluate(sweep,kind);
     if(result.issues.length&&++failures<=2)console.log(kind,size.join('-'),JSON.stringify(result.issues[0]));
     report.catalogs.push({kind,size,...result});
    }
   }
   await resize(sizes[0]);
  }
  await enter(page);
  await check('hall');
  await tap('[data-as-first="1"]');
  await tap('[data-pp-fill]');
  assert.equal(await page.locator('.pp-slot').count(),7);
  await check('plants');
  await tap('[data-pp-start]');
  await tap('[data-asp-fill]');
  assert.equal(await page.locator('.asp-slot').count(),5);
  await check('foes');
  await tap('[data-asp-info]');
  await check('detail');
  await tap('[data-asp-return]');
  await tap('[data-asp-start]');
  await check('ready');
  await tap('[data-as-resume]');
  await page.evaluate(()=>window.swapQueue());
  await tap('[data-plant="1"]');
  await tap('[data-cell="0"]');
  await tap('[data-foe="7"]');
  await tap('[data-lane="4"]');
  await tap('[data-foe="0"]');
  await tap('[data-plant="2"]');
  assert.equal(await page.locator('[data-lane="4"] small').innerText(),'1.2s');
  assert.equal(await page.locator('[data-plant="2"]').getAttribute('aria-pressed'),'true');
  assert.equal(await page.locator('[data-foe="0"]').getAttribute('aria-pressed'),'true');
  await check('play');
  await tap('[data-pause]');
  await check('pause');
  await tap('[data-as-resume]');
  await page.evaluate(()=>window.swapEndRound());
  await page.locator('[data-as-next]').waitFor();
  await check('swap');
  await tap('[data-as-next]');
  for(const selector of ['[data-pp-fill]','[data-pp-start]','[data-asp-fill]','[data-asp-start]','[data-as-resume]'])await tap(selector);
  await page.evaluate(()=>window.swapEndRound());
  await page.locator('[data-as-replay]').waitFor();
  assert.equal(await page.locator('[data-as-result]').count(),2);
  await check('final');
  const failed=[...report.layouts,...report.catalogs].filter(r=>r.issues.length);
  const pages=report.catalogs.reduce((n,r)=>n+r.total,0);
  console.log(browserName,report.layouts.length,'layouts,',pages,'catalog and profile pages, failures',failed.length);
  assert.equal(failed.length,0);assert.deepEqual(report.errors,[]);
  report.passed=true;
 }finally{
  fs.writeFileSync(path.join(out,'layout.json'),JSON.stringify(report,null,2));
  await browser.close();
 }
}
run().catch(error=>{console.error(error);process.exitCode=1});
