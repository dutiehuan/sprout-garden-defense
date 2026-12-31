'use strict';
// Run against the same in-memory game as the interaction tests. No screenshots
// or copies of the shipped page are written into another lane's workspace.
const assert=require('node:assert/strict');
const {seeds}=require('../src/roster.js');
const {launch,openPicker}=require('./people-defense-fixture.cjs');
const engine=process.argv.slice(2).find(a=>!a.startsWith('--'))||'chromium';
assert.ok(['chromium','webkit'].includes(engine));
// Width, height, left, top, bottom, right. The same-size pair also exercises
// cutouts changing sides without an intervening viewport resize.
const views=[
 [320,568],[568,320],[360,640,0,24,24],[640,360,30,0,16],
 [390,844,0,47,34],[844,390,59,0,21,0],[844,390,0,0,21,59],
 [430,932,0,59,34],[932,430,59,0,21],[768,1024,0,24,20],
 [1024,768,0,24,20],[1280,720]
];
if(process.argv.includes('--stress'))views.push([320,480],[480,320],[568,320,44,24,21],
 [320,480,0,47,34],[480,280,30,24,24],[480,480,0,24,24],[600,600],[1366,1024]);

async function resize(page,[width,height,left=0,top=0,bottom=0,right=left]){
 await page.setViewportSize({width,height});
 await page.evaluate(safe=>{
  for(const [side,pixels] of Object.entries(safe))
   document.documentElement.style.setProperty('--safe-'+side,pixels+'px');
  return new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())));
 },{left,top,bottom,right});
}

function measure({count,filled,full,names,checkHealth}){
 const root=document.querySelector('#sheet[data-panel=people-defense-pick]');
 const box=el=>el.getBoundingClientRect(),area=box(document.querySelector('#garden-safe'));
 const visible=el=>el.getClientRects().length&&getComputedStyle(el).visibility!=='hidden';
 const shown=(el,selector)=>[...el.querySelectorAll(selector)].filter(visible);
 const inside=(b,r)=>b.left>=r.left-1&&b.top>=r.top-1&&b.right<=r.right+1&&b.bottom<=r.bottom+1;
 const overlap=(a,b,tolerance=0.1)=>Math.min(a.right,b.right)-Math.max(a.left,b.left)>tolerance&&
  Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>tolerance;
 const rect=b=>[b.x,b.y,b.width,b.height].map(n=>+n.toFixed(1));
 const seats=shown(root,'[data-pd-seat]'),controls=[],issues=[],decks=[];
 const min={tap:Infinity,art:Infinity,font:Infinity};
 const requireCount=(owner,selector,n)=>{
  const found=shown(owner,selector);
  if(found.length!==n)issues.push([selector,'expected',n,'visible',found.length]);
  return found;
 };
 for(const selector of ['#panel-title','header .close','[data-pd-start]',
  ...['easy','normal','hard'].map(key=>'[data-pd-level="'+key+'"]')])requireCount(root,selector,1);
 if(checkHealth||root.querySelector('.pdp-health')){
  for(const key of ['short','standard','long']){
   const [button]=requireCount(root,'[data-pd-health="'+key+'"]',1);
   if(button&&Math.min(box(button).width,box(button).height)<43.99)issues.push(['血量触控区不足 44px',key,rect(box(button))]);
  }
 }
 if(seats.length!==count)issues.push(['seats',seats.length]);
 if(root.querySelector('[data-pd-start]').disabled===filled)issues.push(['start state',filled]);
 for(const [i,seat] of seats.entries()){
  const cards=shown(seat,'[data-pd-card]');
  if(+seat.dataset.pdSeat!==i||!cards.length)issues.push(['missing seat or plants',i]);
  for(const key of ['[data-pd-prev]','[data-pd-next]','.pdp-page','[data-pd-fill]'])requireCount(seat,key,1);
  const slots=requireCount(seat,'[data-pd-slot]',3);
  const ids=slots.map(s=>s.dataset.seed??null);
  if(slots.some((s,n)=>+s.dataset.pdSlot!==n)||ids.some(id=>(id!==null)!==filled)||
    (filled&&new Set(ids).size!==3))issues.push(['slots',i,ids]);
  decks.push(ids);
  for(const card of cards){
   if(full&&card.disabled)issues.push(['locked on complete save',card.dataset.pdCard]);
   const label=card.innerText.trim();
   if(card.disabled?!/^第\s*\d+\s*关$/.test(label):label!==names[card.dataset.pdCard])
    issues.push(['incorrect plant label',card.dataset.pdCard,label]);
   if(card.disabled&&!getComputedStyle(card.querySelector('canvas')).filter.includes('grayscale'))
    issues.push(['missing lock tint',label]);
  }
  for(const parent of [...cards,...(filled?slots:[])]){
   const [art]=requireCount(parent,'canvas',1);
   if(!art)continue;
   const b=box(art);
   min.art=Math.min(min.art,b.width,b.height);
   if(!inside(b,box(parent))||b.width<1||b.height<1)issues.push(['clipped art',rect(b),rect(box(parent))]);
  }
  for(const other of seats.slice(0,i))if(overlap(box(other),box(seat)))issues.push(['seat overlap',i]);
 }
 for(const el of [root,...shown(root,'*')]){
  const b=box(el),seat=el.closest('[data-pd-seat]'),name=el.getAttribute('aria-label')||el.className||el.tagName;
  if(!inside(b,area)||!inside(b,box(root))||(seat&&!inside(b,box(seat))))issues.push([name,'outside',rect(b)]);
  if(el.clientWidth&&el.clientHeight&&(el.scrollWidth>el.clientWidth+1||el.scrollHeight>el.clientHeight+1))
   issues.push([name,'overflow',el.scrollWidth-el.clientWidth,el.scrollHeight-el.clientHeight]);
  if(!el.matches('button'))continue;
  min.tap=Math.min(min.tap,b.width,b.height);
  if(Math.min(b.width,b.height)<25.99)issues.push([name,'small',rect(b)]);
  for(const other of controls)if(overlap(b,other.b))issues.push([name,'overlap',other.name]);
  controls.push({el,b,name});
  for(const [x,y] of [[.5,.5],[.2,.5],[.8,.5],[.5,.2],[.5,.8]]){
   const hit=document.elementFromPoint(b.left+b.width*x,b.top+b.height*y);
   if(!el.contains(hit)&&(!el.disabled||hit?.closest('button'))){
    issues.push([name,'obscured',x,y,hit?.className||hit?.tagName]);break;
   }
  }
 }
 const range=document.createRange(),walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
 while(walker.nextNode()){
  const node=walker.currentNode,el=node.parentElement,label=node.textContent.trim();
  if(!label||!visible(el))continue;
  const owner=el.closest('button,[data-pd-seat],header')||root;
  range.selectNodeContents(node);
  for(const b of range.getClientRects()){
   if(!b.width||!b.height)continue;
   min.font=Math.min(min.font,parseFloat(getComputedStyle(el).fontSize));
   if(!inside(b,box(owner))||!inside(b,area))issues.push([label,'text clipped',rect(b),rect(box(owner))]);
   for(const c of controls)if(c.el!==owner&&overlap(b,c.b,1))issues.push([label,'text over button',c.name]);
  }
 }
 return {decks,min,issues:issues.slice(0,6)};
}

async function run(){
 const browser=await launch(engine),failures=[],errors=[],min={tap:Infinity,art:Infinity,font:Infinity};
 let layouts=0,lockedPages=0;
 try{
  for(const count of [2,3,4])for(const full of [false,true]){
   const page=await browser.newPage({viewport:{width:320,height:568},hasTouch:true,deviceScaleFactor:2});
   page.setDefaultTimeout(6000);
   page.on('pageerror',e=>errors.push(e.message));
   await openPicker(page,count,{full});
   let firstDeck;
   async function check(size,filled){
    const row=await page.evaluate(measure,{count,full,filled,names:seeds.map(s=>s.name),
     checkHealth:process.env.PEOPLE_DEFENSE_BOSS_HP_SOURCE==='1'});
    layouts++;
    for(const key of Object.keys(min))min[key]=Math.min(min[key],row.min[key]);
    if(filled)assert.deepEqual(row.decks,firstDeck??=row.decks,'rotation changed picks');
    if(row.issues.length)failures.push({count,full,filled,size,issues:row.issues});
   }
   await resize(page,views[0]);
   await check(views[0],false);
   for(let i=0;i<count;i++)await page.locator('[data-pd-seat="'+i+'"] [data-pd-fill]').tap();
   await page.locator('[data-pd-level="hard"]').tap();
   // Advance only P1 to the last page. This also tests short final rows,
   // disabled cards alongside active trays and independent seat pagination.
   const first=page.locator('[data-pd-seat="0"]');
   const seen=await first.evaluate((seat,total)=>{
    const ids=[];
    const pages=()=>Array.from(document.querySelectorAll('.pdp-page'),el=>el.textContent);
    const others=pages().slice(1).join();
    for(let i=0;i<total;i++){
     const cards=seat.querySelectorAll('[data-pd-card]');
     for(const c of cards)ids.push(+c.dataset.pdCard);
     if(pages().slice(1).join()!==others)throw Error('P1 changed another player’s page');
     if(ids.length>=total||!cards.length)break;
     seat.querySelector('[data-pd-next]').click();
    }
    return ids;
   },seeds.length);
   assert.equal(seen.length,seeds.length);
   assert.deepEqual(new Set(seen),new Set(seeds.map(s=>s.id)));
   if(!full){
    assert.ok(await first.locator('[data-pd-card]:disabled').count(),'missing locked cards');
    lockedPages++;
   }
   for(const size of views){
    await resize(page,size);
    await check(size,true);
   }
   await page.close();
  }
  console.log(engine,{layouts,lockedPages,views:views.length,min,failed:failures.length});
  assert.deepEqual(errors,[]);
  if(failures.length)console.error('First failures',JSON.stringify(failures.slice(0,3)));
  assert.equal(failures.length,0);
 }finally{await browser.close()}
}
run().catch(error=>{console.error(error);process.exitCode=1});
