// node tests/garden-performance.cjs chromium|webkit output-dir [previous.html] [current.html]
// Compare two local builds in alternating order. Timings are observations, not pass thresholds.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto'),{pathToFileURL}=require('node:url');
const root=path.resolve(__dirname,'..'),engine=process.argv[2]||'chromium';
const out=path.resolve(process.argv[3]||path.join(root,'.build/performance',engine));
assert.ok(['chromium','webkit'].includes(engine)&&out.startsWith(path.join(root,'.build')+path.sep));
fs.mkdirSync(out,{recursive:true});
const marker='reset(profile.last,profile.deck);';
function fixture(){
 const draw=render,paint=lawn,run=frame,cart=cartArt,icon=portrait;
 let draws=[],lawns=0,carts=0,callbacks=0,cardPaints=0;
 render=function(){
  const t=performance.now();
  draw();
  draws.push([t,performance.now()-t]);
 };
 lawn=function(){lawns++;paint()};
 cartArt=function(...args){carts++;cart(...args)};
 portrait=function(...args){cardPaints++;icon(...args)};
 frame=function(t){callbacks++;run(t)};
 const wait=async n=>{for(let i=0;i<n;i++)await new Promise(requestAnimationFrame)};
 window.perfProbe={
  drops(){
   // Two columns of double sunflowers. Hover the oldest sun and then
   // overlap it with a fresh drop, which must win both preview and tap.
   game.plants=[];game.drops=[];game.fx=[];game.sky=10;game.shots=[];
   for(let row=0;row<5;row++)for(let col=0;col<2;col++){
    put(9,row,col,false);game.plants.at(-1).timer=0;
   }
   plantStep(1/60,true);
   for(let i=0;i<42;i++)plantStep(1/60,true);
   const first=game.drops[0],n=game.drops.length;
   pointer={x:first.x-(vertical?224:0),y:first.y+fieldY()};
   const find=dropAt,fx=drawFX,icon=sunIcon;
   let lookups=0,lit=[],index=0;
   dropAt=p=>{lookups++;return find(p)};
   drawFX=(...args)=>{
    sunIcon=(x,y,r,...rest)=>{
     if(r>33)lit.push(index);
     index++;icon(x,y,r,...rest);
    };
    try{fx(...args)}finally{sunIcon=icon}
   };
   try{
    render();const initial={lookups,lit};
    const top={...first};game.drops.push(top);
    lookups=0;lit=[];index=0;
    render();const overlap={lookups,lit};
    const gold=game.gold;
    act(buttonAt(pointer));
    return {n,initial,overlap,collected:game.gold-gold,correct:game.drops[0]===first&&!game.drops.includes(top)};
   }finally{dropAt=find;drawFX=fx}
  },
  async menu(){
   await wait(5);
   const ready=sheet.querySelector('.menu-art')?.dataset.ready;
   const n=callbacks;
   await wait(10);
   return {ready,lawns,callbacks:callbacks-n};
  },
  async battle(){
   // Include the first panel off the menu so that moving work there is visible.
   const time=performance.now();
   settings(home);
   const settingsMs=performance.now()-time;
   const lawnsInSettings=lawns;
   const behind=screenCtx.getImageData(view.width>>1,view.height>>1,1,1).data;
   const backdrop=behind[1]>0;
   closePanel();
   Math.random=seeded(4419);
   reset(50,[0,1,2,3,5,6,7]);resize();
   game.plants=[];game.foes=[];
   for(let row=0;row<5;row++){
    [0,1,2,5,3].forEach((t,col)=>put(t,row,col,false));
    for(let i=0;i<3;i++)spawn(row,[0,1,3][i],midX(6+i));
   }
   start();render();
   await wait(6);
   draws=[];carts=0;cardPaints=0;
   await wait(60);
   const result={settingsMs,lawnsInSettings,backdrop,draws:draws.slice(),carts,cardPaints,phase:game.phase};
   pausePanel();await wait(3);
   const n=callbacks,t=game.time;
   await wait(10);
   result.pauseCallbacks=callbacks-n;
   result.frozen=game.time===t;
   for(let i=0;i<5;i++){closePanel();pausePanel()}
   closePanel();await wait(2);
   draws=[];await wait(8);
   result.resumed=game.time>t;
   result.resumeFrames=draws.length;
   return result;
  }
 };
}
function make(name,source){
 const html=fs.readFileSync(source,'utf8'),file=path.join(out,name+'.html');
 assert.equal(html.split(marker).length,2);
 fs.writeFileSync(file,html.replace(marker,()=>'('+fixture.toString()+')();'+marker)
   .replace('</script>','window.menuReadyMs=performance.now();</script>'));
 return {name,url:pathToFileURL(file).href,sha256:createHash('sha256').update(html).digest('hex'),bytes:Buffer.byteLength(html),runs:[]};
}
const quantile=(values,q)=>[...values].sort((a,b)=>a-b)[Math.ceil(values.length*q)-1];
const median=values=>quantile(values,.5);
const round=n=>Math.round(n*100)/100;
async function run(){
 const current=make('current',process.argv[5]||path.join(root,'萌芽保卫战.html'));
 const builds=process.argv[4]?[make('previous',process.argv[4]),current]:[current];
 const browser=await require('playwright')[engine].launch(engine==='chromium'?{channel:'msedge'}:{});
 const errors=[];
 try{
  for(let i=0;i<8;i++)for(const b of i%2?[...builds].reverse():builds){
   const portrait=i%4>=2,viewport=portrait?{width:390,height:844}:{width:844,height:390};
   const page=await browser.newPage({viewport,deviceScaleFactor:2});
   page.on('pageerror',e=>errors.push(e.message));
   await page.goto(b.url);
   const menu=await page.evaluate(()=>perfProbe.menu());
   assert.equal(menu.ready,'1');
   const menuReadyMs=await page.evaluate(()=>window.menuReadyMs);
   const row={portrait,menuReadyMs,...menu};
   if(i%2===0){
    const result=await page.evaluate(()=>perfProbe.battle());
    assert.ok(result.backdrop&&result.frozen&&result.resumed&&result.phase==='play');
    if(b===current){
     assert.equal(result.lawnsInSettings,0,'opening settings should reuse the title landscape');
     assert.equal(menu.callbacks+result.pauseCallbacks,0,'paused views should not tick the garden');
     assert.equal(result.carts,0,'parked cart art should be cached');
     assert.equal(result.cardPaints,0,'unchanged card faces should be cached');
    }
    assert.equal(result.resumeFrames,8);
    const {draws}=result;
    assert.equal(draws.length,60);
    const drops=await page.evaluate(()=>perfProbe.drops());
    assert.equal(drops.n,20);
    assert.deepEqual(drops.initial.lit,[0]);
    assert.deepEqual(drops.overlap.lit,[20]);
    assert.ok(drops.collected===25&&drops.correct);
    if(b===current)assert.deepEqual([drops.initial.lookups,drops.overlap.lookups],[1,1]);
    Object.assign(row,result,{drops,fps:round(59000/(draws.at(-1)[0]-draws[0][0]))});
   }
   b.runs.push(row);
   await page.close();
  }
  assert.deepEqual(errors,[]);
  for(const b of builds){
   const runs=b.runs.filter(r=>r.draws),times=runs.flatMap(r=>r.draws.map(d=>d[1]));
   b.summary={menuReadyMs:round(median(b.runs.map(r=>r.menuReadyMs))),
    settingsMs:round(median(runs.map(r=>r.settingsMs))),fps:runs.map(r=>r.fps),
    drawMs:round(median(times)),drawP95Ms:round(quantile(times,.95)),
    lawnsOnHome:Math.max(...b.runs.map(r=>r.lawns)),lawnsInSettings:Math.max(...runs.map(r=>r.lawnsInSettings)),
    homeFrames:Math.max(...b.runs.map(r=>r.callbacks)),
    pauseFrames:Math.max(...runs.map(r=>r.pauseCallbacks)),cartDraws:Math.max(...runs.map(r=>r.carts)),
    cardPaints:Math.max(...runs.map(r=>r.cardPaints))};
   delete b.url;
   console.log(b.name,b.summary);
  }
  fs.writeFileSync(path.join(out,'performance.json'),JSON.stringify({engine,version:browser.version(),builds,errors},null,2));
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1});
