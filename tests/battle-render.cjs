// node tests/battle-render.cjs chromium|webkit .build/dir previous.html current.html [pairs] [layers|total] [opening|late|crossing] [previous-first|current-first]
// One simulation tick per animation frame. Durations measure Canvas submission on
// the main thread, not GPU rasterization. Compare each viewport separately.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto'),{pathToFileURL}=require('node:url');
const root=path.resolve(__dirname,'..'),[engine,dir,previous,current,pairs='4',mode='layers',scenario='opening',order='previous-first']=process.argv.slice(2);
const out=path.resolve(dir),count=Number(pairs);
assert.ok(['chromium','webkit'].includes(engine)&&out.startsWith(path.join(root,'.build')+path.sep));
assert.ok(Number.isInteger(count)&&count>=2&&count%2===0&&['layers','total'].includes(mode));
assert.ok(['previous-first','current-first'].includes(order));
assert.ok(['opening','late','crossing'].includes(scenario));
// These two one-second windows were chosen by object counts, before timing.
// Replay from the first planting, including cooldowns, deaths and skill rolls.
const late=scenario!=='opening';
const starts=late?[7171,9131]:[13];
fs.mkdirSync(out,{recursive:true});
const hash=s=>createHash('sha256').update(s).digest('hex');
const stages=['base','input','carts','plants','foes','effects','hud','wave'];
function fixture(){
 function campaign(crossing){
  Math.random=seeded(2751);
  reset(50,[0,1,2,3,38,4,5]);
  // Like the campaign unit simulation, exclude quiz pauses and user audio.
  quiz=undefined;muted=true;
  const plan=[[1,4,1],[1,1,1],[0,0,0],[0,2,0],[0,4,0],
   [4,1,2],[4,3,3],[4,2,2],...[0,4,1,3,2].map(r=>[2,r,r===2?3:4]),
   ...[2,0,4,1,3].map(r=>[3,r,6]),...[0,4,2,1,3].map(r=>[4,r,5])];
  return frame=>{
   if(frame%30===0){
    // Leave real drops on the lawn before each purchase window. No
    // balance override, cooldown bypass or synthetic resource generation.
    const hold=crossing&&((frame>=5670&&frame<7230)||(frame>=7650&&frame<9190));
    if(!hold)for(const d of [...game.drops])collect(d);
    if(plan.length){
     const [slot,row,col]=plan[0];
     if(!cardProblem(game.deck[slot])){
      gardenInput('card'+slot);gardenInput('tile',{x:midX(col),y:midY(row)});
      if(game.pick!==null)throw Error('planting failed at tick '+frame);
      plan.shift();
     }
    }
   }
   if(crossing){
    const offset=frame-(frame>=9130?9130:7170);
    if(offset>=0&&offset<60&&offset%8===0){
     const drop=game.drops[0];
     if(!drop)throw Error('missing pickup at tick '+frame);
     gardenInput('collect',drop);
    }
   }
   tick(1/60);
  };
 }
 window.fixedBattle=async({split,starts,crossing=false})=>{
  // Disable the game's wall clock before closing the menu.
  scheduleGardenFrame=()=>{};
  closePanel();
  const late=starts.length>1;
  let advance;
  if(late)advance=campaign(crossing);
  else{
   Math.random=seeded(4419);
   reset(50,[0,1,2,3,5,6,7]);
   game.plants=[];game.foes=[];
   for(let row=0;row<5;row++){
    [0,1,2,5,3].forEach((t,col)=>put(t,row,col,false));
    for(let i=0;i<3;i++)spawn(row,[0,1,3][i],midX(6+i));
   }
   advance=()=>tick(1/60);
  }
  inGarden=true;resize();ambient=0;
  start();render();
  let stamps;
  // Record boundaries without inserting getImageData or a flush in the timed loop.
  if(split){
   const after=fn=>(...args)=>{fn(...args);stamps.push(performance.now())};
   const before=fn=>(...args)=>{stamps.push(performance.now());fn(...args)};
   drawBase=after(drawBase);
   drawCarts=after(before(drawCarts));
   drawGarden=after(drawGarden);
   drawFoes=after(drawFoes);
   hud=after(before(hud));
  }
  const frames=[],states=[],balances=[];
  let frame=0;
  for(const first of starts){
   const warm=late?24:12;
   while(frame<first-1-warm)advance(frame++);
   for(let i=-warm;i<60;i++){
    const raf=await new Promise(requestAnimationFrame);
    stamps=[];
    const begin=performance.now();
    advance(frame++);
    // In the uninstrumented late run include both update and render, with
    // no intermediate clock calls, layer hooks, pixel reads or state copies.
    const t=late&&!split?begin:performance.now();
    render();
    const end=performance.now();
    if(crossing&&i===-1)balances.push(game.gold);
    if(i<0)continue;
    const marks=[t,...stamps,end];
    const sample={raf,ms:end-t,parts:split?marks.slice(1).map((v,j)=>v-marks[j]):[]};
    // Reuse the existing boundaries. These totals include layer hooks.
    if(split&&late){sample.update=t-begin;sample.instrumented=end-begin}
    frames.push(sample);
    // Match legacy particles across builds. Count the new contact overlays
    // separately and require the exact same sequence on each replay.
    const contacts=game.fx.filter(f=>f.kind==='seedHit'||f.kind==='guard').length;
    const state=[game.time,game.plants.length,game.foes.length,game.shots.length,game.fx.length-contacts,game.drops.length,game.kills];
    if(late)state.push(game.wave,game.fx.filter(f=>f.kind==='spark').length,game.foes.some(e=>e.t>=48),game.gold,game.foes.reduce((s,e)=>s+e.hp,0));
    state.push(game.foes.map(e=>e.hp),game.plants.map(p=>p.hp),contacts);
    states.push(state);
   }
  }
  return {frames,states,balances,costs:game.deck.map(id=>seeds[id].cost),size:[view.width,view.height,scale,ox,oy],phase:game.phase};
 };
}
function instrument(name,file){
 const html=fs.readFileSync(file,'utf8'),marker='reset(profile.last,profile.deck);';
 assert.equal(html.split(marker).length,2);
 fs.writeFileSync(path.join(out,name+'.html'),html.replace(marker,()=>'('+fixture.toString()+')();'+marker));
 return {name,sha256:hash(html)};
}
function stats(a){
 const sorted=[...a].sort((a,b)=>a-b);
 const q=p=>+sorted[Math.ceil(sorted.length*p)-1].toFixed(3);
 return {median:q(.5),p95:q(.95),mean:+(a.reduce((x,y)=>x+y,0)/a.length).toFixed(3)};
}
// Keep each pair together. The P95 of all frame times and the change in
// each run's P95 answer different questions, especially on a busy host.
function pairedWindows(summary){
 return summary.filter(s=>s.name==='current').map(row=>{
  const {viewport,first}=row;
  const old=summary.find(s=>s.name==='previous'&&s.viewport===viewport&&s.first===first);
  const differences=row.p95ByPair.map((v,i)=>+(v-old.p95ByPair[i]).toFixed(3));
  const ordered=[...differences].sort((a,b)=>a-b),middle=ordered.length/2;
  return {viewport,first,framesPerBuild:row.n,pooledP95:[old.ms.p95,row.ms.p95],
   p95Changes:differences,medianChange:+((ordered[middle-1]+ordered[middle])/2).toFixed(3),
   lower:differences.filter(d=>d<0).length,equal:differences.filter(d=>d===0).length,
   higher:differences.filter(d=>d>0).length};
 });
}
async function run(){
 const builds=[instrument('previous',previous),instrument('current',current)];
 const browser=await require('playwright')[engine].launch(engine==='chromium'?{channel:'msedge'}:{});
 const errors=[],runs=[],summary=[],sizes={},dpr=2;
 let reference,crossings;
 const overlays={};
 try{
  for(let pair=0;pair<count;pair++){
   const currentFirst=(pair%2===1)!==(order==='current-first');
   for(const [width,height] of [[844,390],[390,844]]){
    const viewport=width+'x'+height;
    for(const {name} of currentFirst?[...builds].reverse():builds){
     const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:dpr});
     page.on('pageerror',e=>errors.push(e.message));
     await page.goto(pathToFileURL(path.join(out,name+'.html')).href);
     const {frames,states,size,phase,balances,costs}=await page.evaluate(options=>fixedBattle(options),{split:mode==='layers',starts,crossing:scenario==='crossing'});
     await page.close();
     assert.equal(phase,'play');assert.equal(frames.length,60*starts.length);
     assert.ok(states.every(([time],i)=>time===(starts[Math.floor(i/60)]+i%60)/60),'simulation clock drifted');
     if(late)assert.ok(states.every((r,i)=>r[7]===3+Math.floor(i/60)&&r[2]>=5&&r[3]>=18&&r[4]>=30&&r[9]),'density or boss coverage lost');
     assert.ok(frames.every(f=>f.parts.length===(mode==='layers'?stages.length:0)));
     if(late&&mode==='layers')for(const f of frames){
      assert.ok(f.update>=0&&f.ms>=0&&f.parts.every(x=>x>=0));
      assert.ok(Math.abs(f.update+f.ms-f.instrumented)<1e-6);
      assert.ok(Math.abs(f.parts.reduce((a,b)=>a+b,0)-f.ms)<1e-6);
     }
     if(scenario==='crossing'){
      assert.deepEqual(balances,[50,100]);
      const changes=[];
      for(const [i,row] of states.entries()){
       const before=i%60===0?balances[i/60]:states[i-1][10],after=row[10];
       const slots=costs.flatMap((cost,j)=>(before<cost)!==(after<cost)?[j]:[]);
       if(slots.length)changes.push({i,before,after,slots});
      }
      assert.deepEqual(changes.map(r=>[r.i,r.after,r.slots.length]),[
       [0,75,1],[8,100,1],[24,150,2],[29,200,2],
       [68,150,2],[76,175,2],[80,0,7],[92,50,1],[100,75,1],[108,100,1]
      ]);
      crossings??=changes;assert.deepEqual(changes,crossings);
     }
     sizes[viewport]??=size;assert.deepEqual(size,sizes[viewport]);
     const contacts=states.map(row=>row.pop());
     overlays[name]??=contacts;assert.deepEqual(contacts,overlays[name]);
     if(!late&&name==='current')assert.ok(contacts.some(n=>n>0),'missing impact overlays');
     reference??=states;assert.deepEqual(states,reference);
     runs.push({viewport,pair,name,frames,contacts});
    }
   }
  }
  assert.deepEqual(errors,[]);
  for(const viewport of Object.keys(sizes))for(const [index,first] of starts.entries())for(const {name} of builds){
   const rows=runs.filter(r=>r.viewport===viewport&&r.name===name).map(r=>({...r,frames:r.frames.slice(index*60,index*60+60)}));
   const frames=rows.flatMap(r=>r.frames);
   const parts=mode==='layers'?Object.fromEntries(stages.map((s,j)=>[s,stats(frames.map(f=>f.parts[j]))])):{};
   const gaps=rows.flatMap(r=>r.frames.slice(1).map((f,i)=>f.raf-r.frames[i].raf));
   const row={viewport,first,name,n:frames.length,ms:stats(frames.map(f=>f.ms)),byPair:rows.map(r=>stats(r.frames.map(f=>f.ms)).median),rafGap:stats(gaps),parts};
   if(late){
    if(mode==='layers'){
     row.update=stats(frames.map(f=>f.update));
     row.instrumented=stats(frames.map(f=>f.instrumented));
    }
    row.p95ByPair=rows.map(r=>stats(r.frames.map(f=>f.ms)).p95);
    row.gapsOver25=gaps.filter(ms=>ms>25).length;
    row.gaps=gaps.length;
   }
   if(crossings){
    const indexes=crossings.filter(r=>Math.floor(r.i/60)===index).map(r=>r.i%60);
    const subset=yes=>rows.flatMap(r=>r.frames.filter((_,k)=>indexes.includes(k)===yes).map(f=>f.ms));
    row.crossing={n:subset(true).length,...stats(subset(true))};
    row.steady={n:subset(false).length,...stats(subset(false))};
   }
   summary.push(row);
   console.log(viewport,first,name,row.ms,'rAF',row.rafGap,'mean by layer',Object.fromEntries(Object.entries(parts).map(([k,v])=>[k,v.mean])));
  }
  const scope=late&&mode==='total'?'update+render':'render';
  const paired=late?pairedWindows(summary):undefined;
  if(paired)console.table(paired.map(({p95Changes,...rest})=>rest));
  fs.writeFileSync(path.join(out,'battle.json'),JSON.stringify({engine,version:browser.version(),builds,mode,scenario,order,scope,starts,dpr,sizes,stages,summary,paired,crossings,states:reference,runs,errors},null,2));
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1});
