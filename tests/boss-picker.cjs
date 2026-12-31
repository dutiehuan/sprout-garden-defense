// node tests/boss-picker.cjs chromium|webkit page.html .build/output
// Exercise the shipping entry directly, with isolated browser storage.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url'),{createHash}=require('node:crypto');
const {foeStats}=require('../src/roster'),campaign=require('../src/levels');
const [engine,file,folder]=process.argv.slice(2),out=path.resolve(folder);
assert.ok(['chromium','webkit'].includes(engine)&&out.startsWith(path.resolve(__dirname,'../.build')+path.sep));
fs.mkdirSync(out,{recursive:true});
const html=fs.readFileSync(file,'utf8'),hash=data=>createHash('sha256').update(data).digest('hex');
const bosses=foeStats.filter(f=>f.rank).map(f=>({...f,stage:campaign.levels.find(l=>campaign.preview(l.id).includes(f.id)).id}))
 .sort((a,b)=>a.stage-b.stage);
assert.equal(bosses.length,20);
assert.ok(!html.includes('对'+'人防御战'));
async function run(){
 const browser=await require('playwright')[engine].launch(engine==='chromium'?{channel:'msedge'}:{});
 const report={engine,version:browser.version(),sha256:hash(html),checks:[],encounters:[],layouts:[],errors:[]};
 try{
  const page=await browser.newPage({viewport:{width:844,height:390},hasTouch:true,reducedMotion:'reduce'});
  page.setDefaultTimeout(5000);
  page.on('pageerror',e=>report.errors.push(e.message));
  const tap=s=>page.locator(s).tap(),open=()=>tap('.menu-item.people');
  const card=id=>'[data-boss="'+id+'"]',start='[data-start-boss]',next='[aria-label="下一页首领"]';
  const slot={id:1,time:7.5,phase:'play'};
  await page.goto(pathToFileURL(path.resolve(file)).href);
  const load=async(n,arenaBoss)=>{
   await page.evaluate(save=>localStorage.setItem('sprout.garden.v2',JSON.stringify(save)),
    {best:Array(n).fill(3),open:Math.max(1,n),slot,arenaBoss});
   await page.reload();await open();
  };
  const selected=()=>page.locator('[data-boss][aria-pressed=true]').getAttribute('data-boss');
  const snap=name=>page.screenshot({path:path.join(out,name+'.png')});
  const cards=()=>page.locator('[data-boss]').evaluateAll(nodes=>nodes.map(b=>({
   id:Number(b.dataset.boss),locked:b.disabled,lock:!!b.querySelector('.boss-lock'),
   shade:!!b.querySelector('canvas.silhouette'),title:b.querySelector('b').textContent,detail:b.querySelector('small').textContent
  })));
  for(const n of [0,1,5,25,50]){
   await load(n,n===50?7:49);
   assert.equal(await page.locator('h1').textContent(),'多人防御战');
   assert.equal(await page.locator(start).isDisabled(),!n);
   if(n)assert.equal(await selected(),'7');
   if(!n){
    await snap('locked');
    await page.evaluate(()=>document.querySelector('[data-boss]').click());
    assert.equal(await page.locator(start).isDisabled(),true);
   }
   await tap('header .secondary');
   const lit=await page.locator('.packet.enemy:not(.unowned)').evaluateAll(nodes=>nodes.map(b=>+b.dataset.unit));
   await tap('header .close');
   const list=[];
   for(let i=0;i<5;i++){
    if(i)await tap(next);
    list.push(...await cards());
   }
   assert.equal(list.length,bosses.length);
   for(const [i,b] of bosses.entries()){
    const locked=n<b.stage;
    assert.equal(lit.includes(b.id),!locked);
    assert.deepEqual(list[i],{id:b.id,locked,lock:locked,shade:locked,title:locked?'未点亮':b.name,
     detail:locked?'通过第 '+b.stage+' 关':b.role});
   }
   report.checks.push({n,list});
  }
  await load(5);
  await tap(card(9));await tap('[data-seats="3"]');
  await tap('header .secondary');await tap('header .close');
  assert.equal(await selected(),'9');
  assert.deepEqual(await page.locator('[data-seats]').evaluateAll(items=>items.map(b=>+b.dataset.seats)),[2,3,4]);
  assert.equal(await page.locator('[data-seats][aria-pressed=true]').getAttribute('data-seats'),'3');
  const sizes=[[480,280],[568,320],[844,390],[320,480],[390,844],[1024,768],
   [480,280,30,24,24],[568,320,44,24,21],[844,390,47,0,21],[320,480,0,47,34],[390,551,0,47,34],
   [320,601,0,59,52],[441,441,0,24,24]];
  for(const [width,height,x=0,top=0,bottom=0] of sizes){
   await page.setViewportSize({width,height});
   const issues=await page.evaluate(([x,top,bottom])=>{
    for(const [key,n] of Object.entries({left:x,right:x,top,bottom}))
     document.documentElement.style.setProperty('--safe-'+key,n+'px');
    const nodes=[...document.querySelectorAll('#sheet,header,.inside,.content,.boss-hint,#sheet button')];
    return nodes.flatMap(el=>{
     const r=el.getBoundingClientRect();
     if(el.matches('button')&&!el.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)))
      return [['obscured',el.className,el.textContent]];
     return r.left<x||r.top<top||r.bottom>innerHeight-bottom+1||r.right>innerWidth-x+1||
      el.scrollWidth>el.clientWidth+1||el.scrollHeight>el.clientHeight+1?
      [[el.className,el.scrollWidth-el.clientWidth,el.scrollHeight-el.clientHeight]]:[];
    });
   },[x,top,bottom]);
   report.layouts.push({width,height,x,top,bottom,issues});
   await snap('picker-'+width+(x||top||bottom?'-safe-'+height:''));
  }
  await page.setViewportSize({width:844,height:390});
  await load(50);
  for(const [i,b] of bosses.entries()){
   if(i&&i%4===0)await tap(next);
   const count=[4,2,3][i%3],hp=count*(b.rank==='final'?1200:900);
   await tap(card(b.id));await tap('[data-seats="'+count+'"]');
   assert.equal(await page.locator(start).textContent(),'下一步 · 选植物');
   await tap(start);
   await page.evaluate(require('./people-deploy.cjs'));
   const check=async seats=>{
    assert.equal(await page.locator('main').getAttribute('data-boss-id'),String(b.id));
    assert.equal(await page.locator('.pd-title strong span').textContent(),b.name);
    const life=hp/count*seats;
    assert.equal(await page.locator('.pd-title b').textContent(),life+' / '+life);
    assert.equal(await page.locator('.people-player-zone').count(),seats);
   };
   await check(count);
   assert.equal(await page.locator('.pa-avatar').getAttribute('data-id'),String(b.id));
   const image=await page.locator('.pa-avatar').evaluate(canvas=>canvas.toDataURL());
   assert.match(image,/^data:image\/(png|webp);base64,/);
   if([7,9,49].includes(b.id)){
    await snap('battle-'+b.id);
    for(const seats of [2,3,4].filter(n=>n!==count)){
     await tap('[data-action=mode]');await tap('[data-restart="'+seats+'"]');
     await page.evaluate(require('./people-deploy.cjs'));
     await check(seats);
    }
   }
   report.encounters.push({id:b.id,name:b.name,hp,count,portrait:hash(image)});
   await tap('[data-action=home]');
   const save=await page.evaluate(()=>JSON.parse(localStorage.getItem('sprout.garden.v2')));
   assert.equal(save.arenaBoss,b.id);assert.deepEqual(save.slot,slot);
   assert.deepEqual(save.best,Array(50).fill(3));
   if([7,9,25,49].includes(b.id))await page.reload();
   await open();assert.equal(await selected(),String(b.id));
  }
  assert.equal(new Set(report.encounters.map(e=>e.portrait)).size,20);
  assert.deepEqual(report.errors,[]);
  assert.deepEqual(report.layouts.filter(l=>l.issues.length),[]);
  report.passed=true;
  console.log(engine,'5 saves x 20 atlas entries, 20 distinct encounters, '+sizes.length+' layouts passed');
 }finally{
  fs.writeFileSync(path.join(out,'boss.json'),JSON.stringify(report,null,2)+'\n');
  await browser.close();
 }
}
run().catch(error=>{console.error(error);process.exitCode=1});
