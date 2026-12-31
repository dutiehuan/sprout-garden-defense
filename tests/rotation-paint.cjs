// node tests/rotation-paint.cjs chromium|webkit [entry.html] [output-dir under .build]
// Sample the first ResizeObserver delivery, before waiting for settled layout.
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {pathToFileURL}=require('node:url'),{createHash}=require('node:crypto');
const root=path.resolve(__dirname,'..'),engine=process.argv[2]||'chromium';
const out=path.resolve(process.argv[4]||path.join(root,'.build/paint-'+engine));
assert.ok(['chromium','webkit'].includes(engine)&&out.startsWith(path.join(root,'.build')+path.sep));
fs.mkdirSync(out,{recursive:true});
const html=fs.readFileSync(process.argv[3]||path.join(root,'萌芽保卫战.html'),'utf8');
const marker='reset(profile.last,profile.deck);',file=path.join(out,'paint.html');
assert.equal(html.split(marker).length,2);
function fixture(){
 const wait=async(n=1)=>{for(let i=0;i<n;i++)await new Promise(requestAnimationFrame)};
 const paint=render;
 let draws=0;
 render=()=>{draws++;paint()};
 // Read actual glyphs in the bottom strip. A stopped battle loop must not
 // leave the old counter behind a panel when no resize event follows it.
 function stripDifference(){
  const [x,y,w,h]=waveRect();
  const rect=[ox+x*scale,oy+y*scale,w*scale,h*scale];
  const pixels=screenCtx.getImageData(...rect).data,background=bg.getImageData(...rect).data;
  let changed=0;
  for(let i=0;i<pixels.length;i+=4)if(Math.abs(pixels[i]-background[i])>3||
   Math.abs(pixels[i+1]-background[i+1])>3||Math.abs(pixels[i+2]-background[i+2])>3)changed++;
  return changed;
 }
 function state(){
  const s=gardenBounds.getBoundingClientRect(),b=view.getBoundingClientRect(),ratioWH=s.width/s.height;
  const mode=ratioWH<.69?'tall':ratioWH<1.08?'square':'wide';
  const actual=tall?'tall':vertical?'square':'wide';
  const cx=b.left+(ox+(vertical?608:720)*scale)*b.width/view.width;
  const cy=b.top+(oy+(tall?970:vertical?615:432)*scale)*b.height/view.height;
  const error=Math.max(Math.abs(cx-s.left-s.width/2),Math.abs(cy-s.top-s.height/2));
  const stretched=Math.abs(view.width/b.width-view.height/b.height)>.005;
  return {mode,actual,error,stretched,draws};
 }
 const resets=[];
 const bitmap=new MutationObserver(records=>{
  for(const r of records)resets.push((r.target===view?'view':'base')+'.'+r.attributeName);
 });
 for(const canvas of [view,base])bitmap.observe(canvas,{attributeFilter:['width','height']});
 window.turns={
  resets,
  async compact(id){
   if(id==='pause')pausePanel();
   await this.inset([0,24,0,48]);
   const visible=sheet.querySelector(id==='home'?'.menu-board':'.pause-actions').getBoundingClientRect();
   const content=sheet.querySelector('.content'),safe=gardenBounds.getBoundingClientRect();
   const row={id,top:visible.top-safe.top,bottom:safe.bottom-visible.bottom,overflow:content.scrollHeight-content.clientHeight};
   if(id==='pause')closePanel();
   return row;
  },
  async answer(correct){
   await wait(3);
   const before=stripDifference();
   act('ultimate');
   const q=Study.review(recent.at(-1));
   const choices=[...sheet.querySelectorAll('.choice')];
   choices.find(b=>(b.childNodes[1].textContent===q.choices[q.answer])===correct).click();
   this.paused=game.time;
   return {correct,before,casts:game.casts};
  },
  async feedback(values){
   await this.inset(values);
   const next=sheet.querySelector('[data-next]'),r=next.getBoundingClientRect();
   const x=r.x+r.width/2,y=r.y+r.height/2;
   const content=sheet.querySelector('.content'),safe=gardenBounds.getBoundingClientRect();
   const below=r.bottom-Math.min(safe.bottom,sheet.getBoundingClientRect().bottom);
   const visible=next.contains(document.elementFromPoint(x,y))&&below<=1&&r.top>=safe.top;
   const body=content.getBoundingClientRect(),title=content.querySelector('.explain h2').getBoundingClientRect();
   return {x,y,visible,below,focused:document.activeElement===next,behind:stripDifference(),
    frozen:this.paused===game.time,readable:content.clientHeight>50&&title.top>=body.top-1&&title.bottom<=body.bottom+1};
  },
  async resume(){
   await wait(3);
   return {panel,casts:game.casts,after:stripDifference()};
  },
  async play(){
   muted=true;closePanel();reset(50);inGarden=true;start();game.questionWait=38;
   resize();render();await wait(3);
   this.records=[];
   const observer=new ResizeObserver(()=>this.records.push(state()));
   for(const el of [view,gardenBounds,gardenBounds.firstElementChild])observer.observe(el);
   await wait(2);this.records=[];
  },
  async inset(values){
   this.records=[];
   // A cutout can settle after the viewport resize callback has run.
   await wait();
   ['left','top','right','bottom'].forEach((k,i)=>document.documentElement.style.setProperty('--safe-'+k,values[i]+'px'));
   await wait(3);
   return this.read();
  },
  read(){
   const first=this.records[0],settled=state();
   this.records=[];
   return {first,settled};
  },
  async panels(){
   const rows=[];
   for(const id of ['ultimate','atlas','school','pause']){
    const before=stripDifference();
    act(id);const time=game.time;
    await wait(3);
    const row={id,panel,before,behind:stripDifference(),frozen:time===game.time};
    closePanel();await wait(2);
    rows.push({...row,after:stripDifference()});
   }
   return rows;
  },
  emptyTurn(){
   // End the previous animation loop. Drive genuine game frames across
   // the last 150 ms of a warning while its projection is inaccessible.
   if(gardenFrame!==null)cancelAnimationFrame(gardenFrame);
   gardenFrame=null;
   if(pendingResize)cancelAnimationFrame(pendingResize);
   pendingResize=0;
   const rows=[],style=document.documentElement.style;
   function area(left,top){
    for(const [k,v] of Object.entries({left,top,right:0,bottom:0}))style.setProperty('--safe-'+k,v+'px');
   }
   function drive(now){
    frame(now);
    if(gardenFrame===null)throw Error('rotation stopped the frame loop');
    cancelAnimationFrame(gardenFrame);gardenFrame=null;
   }
   for(const [axis,route,edge] of [
    ['width','observer',0],['height','frame',0],['width','pause',0],
    ['width','frame',.5],['height','observer',1],['width','observer',8],['height','frame',4]
   ]){
    area(0,0);reset(50);inGarden=true;muted=true;resize();
    const until=game.times[3]-.15;
    Object.assign(game,{phase:'play',time:until,warning:true,wave:3,pick:0,plants:[],drops:[],
     index:game.queue.findIndex(n=>n.wave===4),questionWait:30});
    priorTime=1000;lastCheckpoint=until;render();
    const b=view.getBoundingClientRect(),point={
     clientX:b.left+(ox+(midX(2)-(vertical?224:0))*scale)*b.width/view.width,
     clientY:b.top+(oy+(midY(3)+fieldY())*scale)*b.height/view.height};
    const before=draws;
    area(axis==='width'?innerWidth-edge:0,axis==='height'?innerHeight-edge:0);
    if(route==='frame')scheduleLayout();else refreshGardenView();
    const extent=gardenBounds.getBoundingClientRect()[axis];
    for(const now of [1100,1200,1300])drive(now);
    const dark=draws-before,elapsed=game.time-until,wave=game.wave;
    const retained=game.pick===0&&game.plants.length===0;
    let behind=0;
    if(route==='pause'){pausePanel();behind=stripDifference()}
    area(0,0);
    const prior=draws;
    if(route==='observer'){
     // First touch arrives before the restoring ResizeObserver callback.
     view.dispatchEvent(new PointerEvent('pointerdown',{pointerType:'touch',pointerId:1,isPrimary:true,button:0,...point}));
    }else if(route==='pause'){
     refreshGardenView();
     behind+=stripDifference();
     closePanel();cancelAnimationFrame(gardenFrame);gardenFrame=null;
    }
    const firstTap=route!=='observer'||(draws>prior&&game.plants.length===1&&findPlant({row:3,col:2})?.t===0);
    drive(2300);
    const first=game.time-until,warning=game.wave===3&&game.warning&&stripDifference()>10;
    drive(2320);
    const resumed=Math.abs((game.time-until)-1/60)<1e-8;
    rows.push({axis,route,edge,extent,dark,elapsed,wave,retained,firstTap,behind,first,warning,resumed});
   }
   return rows;
  },
  async visibleTurn(){
   // Mobile browser chrome can resize or shift only the visible viewport.
   // Keep the canvas and fixed safe area unchanged to isolate that signal.
   if(gardenFrame!==null)cancelAnimationFrame(gardenFrame);
   gardenFrame=null;
   const v=window.visualViewport,rows=[];
   function set(left,top,width,height,scale=1){
    for(const [k,value] of Object.entries({offsetLeft:left,offsetTop:top,width,height,scale}))
     Object.defineProperty(v,k,{value,configurable:true});
   }
   function read(step,left,top,width,height){
    const b=view.getBoundingClientRect(),[x,y,w,h]=waveRect();
    const screenX=x=>b.left+(ox+x*scale)*b.width/view.width;
    const screenY=y=>b.top+(oy+y*scale)*b.height/view.height;
    const dx=screenX(vertical?608:720)-left-width/2,dy=screenY(tall?970:vertical?615:432)-top-height/2;
    const margin=Math.min(screenX(x-2)-left,left+width-screenX(x+w+2),top+height-screenY(y+h+2));
    rows.push({step,mode:tall?'tall':vertical?'square':'wide',error:Math.max(Math.abs(dx),Math.abs(dy)),margin,painted:stripDifference()>10});
   }
   try{
    reset(50);inGarden=true;muted=true;
    Object.assign(game,{phase:'play',plants:[],drops:[],pick:0,gold:500,wave:3,warning:true,time:game.times[3]-1});
    set(0,0,182,320);refreshGardenView();render();
    read('portrait',0,0,182,320);
    set(20,12,532,246);
    // First tap on the last row before the viewport event or observer.
    const z=246/864;
    view.dispatchEvent(new PointerEvent('pointerdown',{pointerType:'touch',pointerId:1,isPrimary:true,button:0,
     clientX:20+266+(midX(7)-720)*z,clientY:12+123+(midY(4)-432)*z}));
    read('tap',20,12,532,246);
    set(20,51,532,246);
    v.dispatchEvent(new Event('scroll'));await wait(2);
    read('pan',20,51,532,246);
    set(0,0,568,272);
    v.dispatchEvent(new Event('resize'));await wait(2);
    read('resize',0,0,568,272);
    // A deliberate pinch must still magnify, never shrink the board to fit.
    set(0,27,284,160,2);refreshGardenView();
    read('pinch',0,0,568,320);
    return {rows,planted:game.plants.map(p=>[p.row,p.col])};
   }finally{
    for(const key of ['offsetLeft','offsetTop','width','height','scale'])delete v[key];
    refreshGardenView();
   }
  },
  async resizeBurst(){
   // Deliver all notifications between paints, before the next combat tick.
   await wait(2);await new Promise(resolve=>setTimeout(resolve,0));draws=0;
   for(let i=0;i<8;i++)window.dispatchEvent(new Event('resize'));
   document.documentElement.style.setProperty('--safe-left','33px');
   await wait();
   return state();
  }
 };
}
fs.writeFileSync(file,html.replace(marker,()=>'('+fixture.toString()+')();'+marker));
async function run(){
 const browser=await require('playwright')[engine].launch(engine==='chromium'?{channel:'msedge'}:{});
 const report={engine,sha256:createHash('sha256').update(html).digest('hex'),layouts:[],panels:[],compact:[],answers:[],errors:[]};
 try{
  const page=await browser.newPage({viewport:{width:720,height:372},hasTouch:true,isMobile:true,deviceScaleFactor:2,reducedMotion:'reduce'});
  page.on('pageerror',e=>report.errors.push(e.message));
  await page.goto(pathToFileURL(file).href);
  report.compact.push(await page.evaluate(()=>turns.compact('home')));
  await page.setViewportSize({width:844,height:390});
  await page.evaluate(()=>turns.play());
  const inset=values=>page.evaluate(v=>turns.inset(v),values);
  for(const [width,height,area] of [[390,844,[0,47,0,34]],[590,600,[10,13,10,17]],[844,390,[47,0,0,21]]]){
   await page.setViewportSize({width,height});
   await page.waitForFunction(()=>turns.records.length);
   report.layouts.push(await page.evaluate(()=>turns.read()),await inset(area));
   report.panels.push(...await page.evaluate(()=>turns.panels()));
  }
  await page.evaluate(()=>turns.resets.length=0);
  report.layouts.push(await inset([0,0,47,21]));
  report.cutoutResets=await page.evaluate(()=>turns.resets);
  report.burst=await page.evaluate(()=>turns.resizeBurst());
  await page.setViewportSize({width:375,height:375});
  report.compact.push(await page.evaluate(()=>turns.compact('pause')));
  for(const correct of [false,true]){
   await page.setViewportSize({width:390,height:844});
   await inset([0,47,0,34]);
   const row=await page.evaluate(v=>turns.answer(v),correct);
   report.answers.push(row);
   row.turns=[];
   for(const [width,height,area] of [[844,390,[47,0,47,21]],[390,844,[0,47,0,34]],[568,320,[0,24,0,24]]]){
    await page.setViewportSize({width,height});
    row.turns.push(await page.evaluate(v=>turns.feedback(v),area));
   }
   const last=row.turns.at(-1);
   if(last.visible){
    await page.touchscreen.tap(last.x,last.y);
    if(!correct)await page.locator('[data-panel=quiz] .choice:enabled').first().waitFor({timeout:2500});
   }
   if(!last.visible||!correct)await page.keyboard.press('Escape');
   row.result=await page.evaluate(()=>turns.resume());
  }
  report.empty=await page.evaluate(()=>turns.emptyTurn());
  report.visible=await page.evaluate(()=>turns.visibleTurn());
  console.log(engine,'visual viewport',JSON.stringify(report.visible));
  assert.deepEqual(report.visible.planted,[[4,7]]);
  assert.deepEqual(report.visible.rows.map(r=>r.mode),['tall','wide','wide','wide','wide']);
  assert.ok(report.visible.rows.every(r=>r.error<=1&&r.margin>=0&&r.painted),'wave outside visual viewport');
  console.log(engine,'collapsed safe area during rotation',JSON.stringify(report.empty));
  assert.ok(report.empty.length===7&&report.empty.every(r=>r.extent===r.edge&&r.dark===0&&r.elapsed===0&&r.wave===3&&
   r.retained&&r.firstTap&&!r.behind&&!r.first&&r.warning&&r.resumed),'lost warning or stale first frame during rotation');
  console.log(engine,'bitmap resets',report.cutoutResets,'compact',report.compact,
   'answer overflow',report.answers.map(r=>r.turns.map(t=>t.below)));
  const stale=({first:s})=>!s||s.mode!==s.actual||s.error>1||s.stretched;
  const leaks=report.panels.filter(p=>p.behind!==0);
  console.log(engine,report.sha256,'stale layouts',report.layouts.filter(stale).length,
   'stale counters',leaks.length,'burst draws',report.burst.draws);
  assert.deepEqual(report.errors,[]);
  assert.ok(report.layouts.every(row=>!stale(row)&&!stale({first:row.settled})));
  assert.ok(report.panels.every(p=>(p.id==='ultimate'?'quiz':p.id)===p.panel&&p.before>10&&p.after>10&&p.frozen));
  assert.deepEqual(leaks,[]);
  assert.equal(report.burst.draws,1);
  assert.deepEqual(report.cutoutResets,[],'unchanged bitmap size on cutout swap');
  assert.ok(report.compact.every(r=>r.top>=-1&&r.bottom>=-1&&r.overflow<=1));
  for(const row of report.answers){
   assert.ok(row.before>10&&row.turns.every(t=>t.visible&&t.focused&&t.frozen&&t.readable&&t.behind===0));
   assert.equal(row.result.panel,'');
   assert.equal(row.result.casts,row.casts-Number(row.correct));
   assert.ok(row.result.after>10);
  }
 }finally{
  fs.writeFileSync(path.join(out,'paint.json'),JSON.stringify(report,null,2));
  await browser.close();
 }
}
run().catch(e=>{console.error(e);process.exitCode=1});
