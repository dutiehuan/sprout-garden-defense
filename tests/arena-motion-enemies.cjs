// node tests/arena-motion-enemies.cjs [chromium|webkit] [--baseline]
// Compare the 3.6.0 control and the integrated release at matching timestamps.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const root=path.resolve(__dirname,'..'),cache=path.join(root,'.build/webkit-check');
process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.join(cache,'browsers');
const playwright=require(require.resolve('playwright',{paths:[cache,root]}));
const current=require('./arena-motion-fixture.cjs').baselineHtml();
const {foeStats}=require('../src/roster.js');
const sha=s=>createHash('sha256').update(s).digest('hex');
const baselineOnly=process.argv.includes('--baseline');
// Freeze one version for both browsers and keep evidence from earlier candidates.
const candidate=baselineOnly?null:require('./arena-motion-fixture.cjs').candidateHtml();
const out=path.join(require('./arena-motion-fixture.cjs').outputDir,'enemies',sha(candidate??current).slice(0,12));

function probe(){
 window.checkEnemies=async(withPlants)=>{
  function check(ok,message){if(!ok)throw new Error(message)}
  check(gardenRenderer instanceof PIXI.CanvasRenderer&&PIXI.VERSION==='8.24.0','missing Pixi pass');
  check(Object.values(foeIllustrations).every(key=>unitImage(key)),'missing foe sprites');
  const hashes=[],bosses=[],foes=[],coexist=[];
  function capture(ctx){
   const {width,height}=ctx.canvas,p=ctx.getImageData(0,0,width,height).data;
   hashes.push(crypto.subtle.digest('SHA-256',p).then(buf=>
    Array.from(new Uint8Array(buf),n=>n.toString(16).padStart(2,'0')).join('')));
   return p;
  }
  function delta(a,b){
   check(a.length===b.length,'bitmap resized');
   let n=0;
   for(let i=0;i<a.length;i+=4)for(let j=i;j<i+4;j++){
    if(Math.abs(a[j]-b[j])>=32){n++;break}
   }
   return n;
  }
  // Control timestamps only. Use the panel's own animate, simulation and Pixi draw callbacks.
  let pending;
  engine.next=(name,fn)=>{if(name==='arena')pending=fn;return null};
  profile.best.fill(3);
  for(const {id,rank} of foeStats){
   if(!rank)continue;
   Math.random=seeded(101+id);
   window.combatRandom=seeded(101+id);
   const count=2+id%3;
   let lineup;
   if(withPlants){
    const draft=PeopleDefenseDraft.create({count});
    for(let i=0;i<count;i++)draft.recommend(i);
    lineup={decks:draft.ids,difficulty:'normal'};
   }
   const battle=peopleDefensePanel(()=>{},count,{},id,lineup);
   const root=document.querySelector('.people-defense-screen'),el=s=>root.querySelector(s);
   const avatar=el('.pa-avatar'),ctx=avatar.getContext('2d'),frames=[];
   const style=s=>getComputedStyle(el(s));
   let ms=-100;
   function frame(at){
    while(ms<at){
     const call=pending;pending=null;
     ms=Math.min(at,ms+100);call(1000+ms);
    }
    check(c===screenCtx,'arena context leak '+id);
    const state=battle.getState(),pixels=capture(ctx);
    frames.push({ms,patrol:style('.pa-patrol').transform,pose:style('.people-boss-monster').transform,
     hit:style('.pa-body').transform,rune:style('.pa-rune').transform,
     fists:[...root.querySelectorAll('.pa-fist')].map(a=>a.getAttribute('transform')),
     cast:state.casting?.skill.id||null,warning:el('.pd-warning').textContent,
     hp:state.boss.hp,party:state.players.map(p=>p.hp)});
    return pixels;
   }
   // Reject a disconnected candidate even if all enemy frames still match.
   const live=[...root.querySelectorAll('.pa-plant canvas.pa-live')];
   if(withPlants)check(live.length===count,'missing arena plant '+id);
   const seatPixels=el=>el.getContext('2d').getImageData(0,0,el.width,el.height).data;
   const a=frame(100),first=live.map(seatPixels),b=frame(650);
   if(withPlants){
    const changed=live.map((el,i)=>delta(first[i],seatPixels(el)));
    check(changed.every(n=>n>0),'frozen arena plant '+id);
    coexist.push({id,changed});
   }
   const choice=battle.getState().players[0].question.answer;
   el('[data-player="0"][data-choice="'+choice+'"]').click();
   frame(1100);
   for(const t of [4000,4500,5050,9000,9500,10050])frame(t);
   const [idle,walk,hit,wind,launch,hurt,cast,release,end]=frames;
   const changed=delta(a,b);
   check(changed>80&&idle.patrol!==walk.patrol&&idle.pose!==walk.pose,'boss walk '+id);
   check(hit.hp<idle.hp&&hit.hit!==idle.hit,'boss recoil '+id);
   for(const [up,down] of [[wind,launch],[cast,release]]){
    check(up.cast&&!down.cast&&up.warning&&!down.warning&&up.rune!==down.rune&&up.pose!==down.pose,'boss cast '+id);
    check(up.fists.length===2&&up.fists.every((f,i)=>f!==down.fists[i]),'boss arms '+id);
   }
   check(wind.cast==='orb'&&cast.cast!=='orb'&&hurt.party.some((h,i)=>h<hit.party[i])&&
    end.party.every((h,i)=>h<hurt.party[i]),'boss damage '+id);
   bosses.push({id,count,changed,frames});
   el('[data-action="home"]').click();
   check(!root.isConnected&&c===screenCtx,'arena disposal '+id);
  }
  // Enter the campaign after leaving all arena instances. Mirror each actual foe
  // call onto a centred surface to exclude world translation, text and plant FX.
  engine.enter('garden');
  Math.random=seeded(712);
  reset(1);resize();
  const surface=document.createElement('canvas'),edge=192;
  surface.width=surface.height=edge;
  const isolated=surface.getContext('2d',{willReadFrequently:true}),paint=foeArt;
  isolated.lineJoin=isolated.lineCap='round';
  let target,pixels;
  foeArt=function(e,t,preview){
   paint(e,t,preview);
   if(e!==target||preview)return;
   const prev=c;
   try{
    c=isolated;c.resetTransform();c.clearRect(0,0,edge,edge);
    c.setTransform(1,0,0,1,edge/2-e.x,edge/2-midY(e.row));
    paint(e,t);pixels=capture(c);
   }finally{c=prev}
  };
  function sample(steps){
   for(let i=0;i<steps;i++)battleStep(1/60);
   pixels=null;render();
   check(pixels&&c===screenCtx,'missing campaign pass '+target.t);
   return pixels;
  }
  for(const {id} of foeStats){
   game.foes=[];game.plants=[];game.fx=[];
   target=spawn(2,id,midX(4)+55);
   const start=target.stride,walk=delta(sample(1),sample(9));
   check(walk>80&&target.stride>start&&!target.biting,'zombie stride '+id);
   const p=put(3,2,4,false),hp=p.hp;
   const bite=delta(sample(1),sample(13));
   check(bite>80&&target.biting&&p.hp<hp,'zombie bite '+id);
   foes.push({id,walk,bite,damage:hp-p.hp});
  }
  return {version:PIXI.VERSION,bosses,foes,coexist,rgbaHashes:await Promise.all(hashes)};
 };
}

async function run(name){
 assert.ok(['chromium','webkit'].includes(name));
 const browser=await playwright[name].launch(name==='chromium'?{channel:'msedge'}:{});
 const marker='reset(profile.last,profile.deck);';
 async function inspect(html,withPlants=false){
  assert.equal(html.split(marker).length,2);
  const page=await browser.newPage({viewport:{width:844,height:390},deviceScaleFactor:2,
   isMobile:true,hasTouch:true,reducedMotion:'no-preference'});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  // Question selection now consumes different amounts of randomness. Supply
  // both builds the same combat RNG so the target and attack sequences match.
  const rng='const rng=options.random||Math.random;';
  assert.equal(html.split(rng).length,2);
  const body=html.replace(marker,()=>'('+probe.toString()+')();'+marker)
   .replace(rng,'const rng=options.random||window.combatRandom;');
  await page.route('**/*',r=>r.request().isNavigationRequest()?
   r.fulfill({contentType:'text/html; charset=utf-8',body}):r.abort());
  await page.goto('https://arena-motion.invalid/');
  assert.deepEqual(errors,[]);
  await page.waitForFunction(()=>typeof window.checkEnemies==='function');
  const result=await page.evaluate(active=>window.checkEnemies(active),withPlants);
  assert.deepEqual(errors,[]);
  await page.close();
  assert.deepEqual(result.foes.map(f=>f.id),foeStats.map(f=>f.id));
  assert.deepEqual(result.bosses.map(b=>b.id),foeStats.filter(f=>f.rank).map(f=>f.id));
  assert.deepEqual(new Set(result.bosses.map(b=>b.count)),new Set([2,3,4]));
  assert.deepEqual(new Set(result.bosses.map(b=>b.frames[6].cast)),new Set(['shadow','frost','meteor']));
  assert.equal(result.rgbaHashes.length,result.foes.length*4+result.bosses.length*9);
  return result;
 }
 try{
  const baseline=await inspect(current);
  const report={name,browser:browser.version(),baseline:sha(current),...baseline};
  if(!baselineOnly){
   report.candidate=sha(candidate);
   assert.notEqual(report.baseline,report.candidate);
   const after=await inspect(candidate,true);
   report.coexist=after.coexist;
   for(const kind of ['foes','bosses','rgbaHashes'])for(const [i,item] of baseline[kind].entries())
    assert.deepEqual(after[kind][i],item,name+' '+kind+' #'+i);
   report.identical=true;
  }
  fs.mkdirSync(out,{recursive:true});
  fs.writeFileSync(path.join(out,name+(baselineOnly?'-baseline':'')+'.json'),JSON.stringify(report,null,2));
  const min=(items,k)=>Math.min(...items.map(x=>x[k]));
  console.log(path.basename(out),name,baselineOnly?'baseline':'identical',report.rgbaHashes.length,'frames',
   report.bosses.length,'bosses',report.foes.length,'foes, min changed pixels for patrol / walk / bite',
   min(report.bosses,'changed'),min(report.foes,'walk'),min(report.foes,'bite'));
 }finally{await browser.close()}
}
(async()=>{
 for(const name of process.argv[2]&&!process.argv[2].startsWith('--')?[process.argv[2]]:['chromium','webkit'])await run(name);
})().catch(error=>{console.error(error);process.exitCode=1});
