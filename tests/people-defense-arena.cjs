'use strict';
// Include the real four-digit score, active slot and three-digit health after
// four correct volleys. Keep geometry checks separate from timed touch tests.
const assert=require('node:assert/strict');
const {launch,openPicker,enter}=require('./people-defense-fixture.cjs');
const engine=process.argv[2]||'chromium';
const views=[[320,480],[320,568],[360,640,0,24,24],[390,844,0,47,34],[430,932,0,59,34],
 [480,280],[568,320,44,0,21],[640,360,30,0,16],[740,360],[844,390,59,0,21],[932,430,59,0,21],
 [600,600],[768,1024,0,24,20],[1024,768,0,24,20],[1280,720],[1366,1024]];
if(process.argv.includes('--stress'))views.push(
 [420,880],[440,880],[450,880],[460,880],[480,880],[500,900],[540,960],[550,932],[580,980],
 [610,610],[612,612],[700,700],[800,800],[960,540],[1100,710],[1160,820],[1200,800],
 [1440,900],[400,600],[390,600],[320,640],[375,667],[812,375,44,0,21],[852,393,59,0,21],
 [450,340],[1280,800],[1920,1080],[2560,1440]);
async function measure([width,height,x=0,top=0,bottom=0]){
 const root=document.querySelector('.people-defense-screen');
 for(const [key,n] of Object.entries({x,top,bottom}))root.style.setProperty('--safe-'+key,n+'px');
 await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())));
 const safe={left:x,right:width-x,top,bottom:height-bottom};
 const box=e=>e.getBoundingClientRect(),visible=e=>e.getClientRects().length;
 const all=(el,sel)=>[...el.querySelectorAll(sel)].filter(visible);
 const inside=(a,b)=>a.left>=b.left-1&&a.right<=b.right+1&&a.top>=b.top-1&&a.bottom<=b.bottom+1;
 const overlap=(a,b)=>Math.min(a.right,b.right)>Math.max(a.left,b.left)+1&&Math.min(a.bottom,b.bottom)>Math.max(a.top,b.top)+1;
 const issues=new Set();
 const err=(...args)=>issues.add(args.join(' '));
 const zones=all(root,'.people-player-zone');
 if(zones.length!==+root.dataset.players||root.scrollWidth>width+1||root.scrollHeight>height+1)err('viewport');
 for(const [i,zone] of zones.entries()){
  const deck=all(zone,'.pdr-deck canvas');
  const actor=root.querySelector('[data-plant="'+i+'"]');
  if(deck.length!==3||deck[1].getAttribute('aria-current')!=='true'||deck[1].dataset.seed!==actor.dataset.seed||
    actor.dataset.seed!==actor.querySelector('.pa-live').dataset.seed)err('turn',i);
  if(!inside(box(zone),safe)||!inside(box(actor),safe))err('safe area',i);
  if(all(zone,'.people-choice').length!==3||all(zone,'.pd-skill').length!==1)err('missing controls');
  if(!all(zone,'.pd-health b,.pd-health .pd-meter').length)err('missing health');
  for(const el of all(zone,'.pd-info,.pd-info>*,.pd-health span,.pd-health b,.pdr-deck,.pdr-deck canvas,h2,.people-choice,.people-choice span,.people-choice b')){
   const b=box(el),name=el.className||el.tagName;
   if(!inside(b,box(el.parentElement)))err(name,'outside',el.parentElement.className);
   if(el.clientWidth&&(el.scrollWidth>el.clientWidth+1||el.scrollHeight>el.clientHeight+1))
    err(name,'overflow',el.scrollWidth-el.clientWidth,el.scrollHeight-el.clientHeight);
   if(el.matches('button')&&(b.height<21.99||!el.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2))))
    err(name,'tap');
   if(el.matches('canvas')&&Math.min(b.width,b.height)<10.99)err('tiny icon');
  }
  for(const parent of [zone,...all(zone,'.pd-info,.pdr-deck,.people-choices')]){
   const children=[...parent.children].filter(visible);
   for(const [j,a] of children.entries())for(const b of children.slice(0,j))
    if(overlap(box(a),box(b)))err('overlap',a.className,b.className);
  }
 }
 return [...issues];
}
async function run(){
 const browser=await launch(engine),failures=[],errors=[];
 try{
  const page=await browser.newPage({hasTouch:true,viewport:{width:844,height:390}});
  page.setDefaultTimeout(9000);
  page.on('pageerror',e=>errors.push(e.message));
  for(const count of [2,3,4]){
   if(count===2)await openPicker(page,count,{full:true,clock:true});
   else await enter(page,count);
   await page.locator('[data-pd-fill]').evaluateAll(buttons=>buttons.forEach(b=>b.click()));
   await page.locator('[data-pd-start]').tap();
   const result=await page.evaluate(()=>{
    for(let turn=0;turn<4;turn++){
     for(const p of pdGame.getState().players)
      document.querySelector('[data-player="'+p.index+'"][data-choice="'+p.question.answer+'"]').click();
     pdStep(500);
    }
    return pdGame.getState().players.map(p=>[p.correct,p.score]);
   });
   assert.ok(result.every(([correct,score])=>correct===4&&score>=1000));
   for(const size of views){
    await page.setViewportSize({width:size[0],height:size[1]});
    const issues=await page.evaluate(measure,size);
    if(issues.length)failures.push({count,size,issues});
   }
   await page.locator('[data-action=home]').tap();
  }
  console.log(engine,{battleLayouts:views.length*3,failed:failures.length});
  assert.deepEqual(errors,[]);
  if(failures.length)console.error(JSON.stringify(failures.slice(0,14)));
  assert.equal(failures.length,0);
 }finally{await browser.close()}
}
run().catch(error=>{console.error(error);process.exitCode=1});
