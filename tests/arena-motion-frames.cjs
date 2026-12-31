'use strict';
// node tests/arena-motion-frames.cjs [chromium|webkit] [smoke]
// Real arena panel, real Pixi pass, controlled RAF timestamps. Capture only
// the seat surface, so flying projectiles, labels and particles cannot pass it.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {candidateHtml,replaceOnce}=require('./arena-motion-fixture.cjs');
const root=path.resolve(__dirname,'..'),cache=path.join(root,'.build/webkit-check');
process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.join(cache,'browsers');
const pw=require(require.resolve('playwright',{paths:[cache,root]}));
const smoke=process.argv.includes('smoke');
const html=candidateHtml(),sourceHash=createHash('sha256').update(html).digest('hex');

function install(){
  const fail=(ok,label)=>{if(!ok)throw Error(label)};
  let pending,scene,node,results,bolts,ms,battle,root,fixedLeaves;
  const all=s=>Array.from(root.querySelectorAll(s));
  const click=el=>el.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,button:0,cancelable:true}));
  const next=engine.next;
  engine.next=(name,fn)=>name==='arena'?(pending=fn,1):next(name,fn);
  const pixi=!!gardenRenderer;
  if(pixi){
    fail(PIXI.VERSION==='8.24.0'&&gardenRenderer instanceof PIXI.CanvasRenderer,'Wrong renderer');
    const render=gardenRenderer.render;
    gardenRenderer.render=function(arg,...rest){
      const stage=arg.container;
      if(stage?.label==='arena'&&stage!==scene){
        scene=stage;
        for(const child of stage.children)if(child instanceof PIXI.RenderContainer){
          const draw=child.render;
          child.render=function(...args){
            node=this.label;
            try{return draw.apply(this,args)}finally{node=null}
          };
        }
      }
      return render.call(this,arg,...rest);
    };
  }
  const draw=drawPeoplePlant,body=drawPlant;
  drawPeoplePlant=function(id,p,...rest){
    const index=Number(c.canvas.parentElement.dataset.plant);
    if(results)results[index]={...p,node:node||'native',id};
    draw(id,p,...rest);
    // Hold only the leaf joints at frame 1. Body, clock, texture, facing,
    // blink and crown matrix stay identical to the visible frame 7.
    if(fixedLeaves){
      const pen=c,copy=document.createElement('canvas');
      copy.width=pen.canvas.width;copy.height=pen.canvas.height;
      const {left,right}=fixedLeaves[index];
      try{
        c=copy.getContext('2d');
        c.lineCap=c.lineJoin='round';
        c.setTransform(pen.getTransform());
        draw(id,{...p,left,right},...rest);
        results[index].frozen=c.getImageData(0,0,copy.width,copy.height).data;
      }finally{c=pen}
    }
  };
  drawPlant=function(id,...args){
    if(results&&c.canvas.classList.contains('pa-live')){
      const i=Number(c.canvas.parentElement.dataset.plant),m=c.getTransform();
      fail(results[i]?.id===id&&results[i].tm===args[3]&&results[i].kick===args[4],'Campaign pose mismatch');
      results[i].matrix=[m.a,m.b,m.c,m.d,m.e,m.f];
    }
    return body(id,...args);
  };
  window.observeBolt=(s,t)=>{if(bolts&&!s.down)bolts.push({kind:s.kind,i:s.player,t,age:s.age})};
  function frame(at){
    results=[];bolts=[];
    fail(!!pending,'No arena frame');
    const call=pending;
    pending=null;call(1000+at);
    fail(c===screenCtx,'Canvas context leak');
    ms=at;
  }
  function open({count,ids,swap=false}){
    Math.random=seeded(312+count);profile.best.fill(3);
    const draft=PeopleDefenseDraft.create({count});
    for(let i=0;i<count;i++)draft.recommend(i);
    const decks=ids?ids.map(id=>[id,(id+1)%seeds.length,(id+2)%seeds.length]):draft.ids;
    if(swap)for(const row of decks)[row[0],row[1]]=[row[1],row[0]];
    const lineup={decks,difficulty:'normal'};
    fail(draft.valid(lineup),'Invalid animation lineup');
    battle=peopleDefensePanel(()=>{},count,{},49,lineup);
    root=document.querySelector('.people-defense-screen');
    fail(!!battle&&!!root,'Unable to open arena');
    frame(0);
    const list=all('.pa-plant');
    fail(list.length===count&&list.every(p=>{
      const surface=p.querySelector('canvas.pa-live');
      return !p.querySelector('img')&&
        surface.width>0&&getComputedStyle(surface).visibility==='visible'&&getComputedStyle(surface).pointerEvents==='none';
    }),'Static art showing');
    return {pixi,ids:all('.pa-live').map(n=>+n.dataset.seed),decks};
  }
  function record(options){
    let plants=all('.pa-live');
    const count=plants.length;
    const seats=plants.map(el=>{
      const strip=document.createElement('canvas'),id=+el.dataset.seed;
      strip.width=8*el.width;strip.height=el.height;
      return {strip,id,name:seeds[id].name,frames:[],idleDiff:[],poses:[]};
    });
    const prev=[],summary=[],volleys=[];
    let last;
    function difference(pixels,old){
      let change=0;
      for(let k=0;k<pixels.length;k+=4){
        if(Math.max(old[k+3],pixels[k+3])<40)continue;
        for(let j=k;j<k+4;j++)if(Math.abs(old[j]-pixels[j])>=8){change++;break}
      }
      return change;
    }
    function sample(label,at,slot){
      if(slot===1)fixedLeaves=seats.map(s=>s.poses[0]);
      frame(at);
      fixedLeaves=null;
      fail(results.length===count,'Missing seat');
      for(const [i,el] of plants.entries()){
        const pose=results[i],seat=seats[i];
        fail(pose?.id===seat.id&&pose.node===(pixi?'arena-'+(i+3):'native'),'Wrong render node '+i);
        fail(pose.matrix?.every(Number.isFinite),'Bad plant matrix '+i);
        if(last){
          fail(pose.tm>last[i].tm&&pose.matrix.some((n,j)=>Math.abs(n-last[i].matrix[j])>1e-7),'Frozen body '+label);
          fail(pose.left!==last[i].left&&pose.right!==last[i].right,'Frozen branches '+label);
        }
        if(label==='idle'||slot!==undefined){
          const pixels=el.getContext('2d').getImageData(0,0,el.width,el.height).data;
          if(pose.frozen){
            seat.jointDiff=difference(pixels,pose.frozen);
            delete pose.frozen;
            fail(seat.jointDiff>0,'Leaf joints invisible '+seat.name);
          }
          const w=el.width;
          for(let j=0;j<w;j++){
            for(const x of [j,w*w-1-j,w*j,w*j+w-1])
              fail(pixels[x*4+3]<40,'Clipped '+seat.name+' '+label+' at '+x);
          }
          if(prev[i]){
            const change=difference(pixels,prev[i]);
            fail(change>0,'Unchanged pixels '+seat.name+' '+label);
            if(label==='idle')seat.idleDiff.push(change);
            if(slot>0)seat.frames.push(change);
          }else{
            let solid=0;
            for(let k=3;k<pixels.length;k+=4)if(pixels[k]>=160)solid++;
            fail(solid>el.width*el.height*.12,'Invisible actor '+seat.name);seat.solid=solid;
          }
          prev[i]=pixels;
          if(slot!==undefined)seat.strip.getContext('2d').drawImage(el,slot*el.width,0);
        }
        seat.poses.push({label,at,...pose});
      }
      const badges=all('.pdr-deck [aria-current=true]');
      fail(badges.length===count,'Current slot missing');
      for(const [i,icon] of badges.entries()){
        fail(+icon.dataset.seed===seats[i].id&&+plants[i].dataset.seed===seats[i].id,'Badge drift');
        const a=icon.getContext('2d').getImageData(0,0,icon.width,icon.height).data;
        fail(a.some((v,j)=>j%4===3&&v>150),'Blank current slot');
        seats[i].poses.at(-1).badge=true;
      }
      if(bolts.length)volleys.push({at,bolts});
      last=results;
      return battle.getState();
    }
    function launch(kind,prop,norm){
      fail(bolts.length===count&&new Set(bolts.map(b=>b.i)).size===count,'Missing '+kind+' projectiles at '+ms);
      for(const b of bolts)fail(b.kind===kind&&Math.abs(b.t-norm)<1e-7&&results[b.i][prop]>0,
        'Pose/flight not aligned '+JSON.stringify({ms,b,prop,norm}));
      if(norm===0){
        const surface=root.querySelector('.pd-effects'),ctx=surface.getContext('2d');
        for(const el of plants){
          const box=el.getBoundingClientRect();
          const x=(box.left+box.width/2)*surface.width/surface.clientWidth;
          const y=(box.top+box.height/2)*surface.height/surface.clientHeight;
          fail(ctx.getImageData(x,y,1,1).data[3]>160,'No bolt over '+el.dataset.seed+' at '+ms);
        }
      }
    }
    for(let i=1;i<=7;i++)sample('idle',i*1000/60,i===6?0:i===7?1:undefined);
    const start=ms,initial=battle.getState();
    for(const p of initial.players)click(root.querySelector('[data-player="'+p.index+'"][data-choice="'+p.question.answer+'"]'));
    for(const time of [15,32,50,70,90,109]){
      sample('windup',start+time,time===90?2:undefined);
      fail(!bolts.length&&results.every(p=>p.wind>0&&!p.fire&&p.kick<0),'Premature shot');
    }
    sample('fire',start+110,3);launch('bolt','fire',0);
    sample('flight',start+126);launch('bolt','fire',16/270);
    for(const t of [190,280,379])sample('flight',start+t);
    fail(battle.getState().boss.hp===initial.boss.hp&&bolts.length===count,'Early damage');
    // A landed answer advances every seat. To inspect one plant through all
    // actions, replay with that plant in slot 2 for the impact and later
    // samples. Both rounds must rotate correctly, with no model overrides.
    frame(start+380);
    fail(!bolts.length&&initial.boss.hp-battle.getState().boss.hp===92*count,'Wrong first hit');
    const successors=plants.map(p=>+p.dataset.seed);
    fail(successors.every((id,i)=>id!==seats[i].id),'First lineup did not rotate');
    root.querySelector('[data-action=home]').click();
    fail(!root.isConnected&&(!pixi||scene.destroyed),'Stale first arena');
    const second=open({...options,swap:true});
    fail(second.ids.every((id,i)=>id===successors[i]),'Reversed lineup mismatch');
    plants=all('.pa-live');
    for(let i=1;i<=7;i++)frame(i*1000/60);
    for(const p of battle.getState().players)click(root.querySelector('[data-player="'+p.index+'"][data-choice="'+p.question.answer+'"]'));
    for(const time of [15,32,50,70,90,109,110,126,190,280,379])frame(start+time);
    fail(battle.getState().boss.hp===initial.boss.hp&&bolts.length===count&&
      plants.every((p,i)=>+p.dataset.seed===successors[i]),'Early second hit');
    const hit=sample('hit',start+380);
    fail(!bolts.length&&initial.boss.hp-hit.boss.hp===92*count,'Wrong 380ms hit');
    sample('incoming',580);
    const before=sample('incoming',649);
    fail(results.every(p=>!p.hit),'Premature hurt');
    const hurt=sample('hurt',650,4);
    fail(hurt.players.every((p,i)=>p.hp<before.players[i].hp&&results[i].hit>.99),'Missing damage response');
    for(const t of [670,703,765,850,950,1020])sample('recover',t);
    fail(results.every(p=>!p.hit),'Stale flinch');
    // A different caster on every lane. The actual plant target launches.
    const buttons=all('.pa-plant');
    all('.pd-skill').forEach((skill,i)=>{click(skill);click(buttons[(i+1)%count])});
    fail(battle.getState().players.every((p,i)=>p.channel?.plant===(i+1)%count),'Bad ally selection');
    const at=ms;
    for(const t of [25,100,195,290,370,450,510,511]){
      sample('charge',at+t,t===450?5:undefined);
      fail(!bolts.length&&results.every(p=>p.focus>0&&!p.cast),'Premature skill');
    }
    sample('cast',at+512,6);launch('channel','cast',0);
    sample('flight',at+531);launch('channel','cast',19/288);
    for(const t of [610,706,799])sample('flight',at+t);
    fail(bolts.length===count&&battle.getState().boss.hp===hit.boss.hp,'Early channel damage');
    const end=sample('skillHit',at+800);
    fail(!bolts.length&&hit.boss.hp-end.boss.hp===150*count,'Wrong 800ms hit');
    sample('recovered',at+880,7);
    fail(results.every(p=>!p.hit&&!p.draw&&!p.release&&!p.assist),'Stale action');
    summary.push({initial:initial.boss.hp,hit:hit.boss.hp,skill:end.boss.hp,hurt:hurt.players.map((p,i)=>before.players[i].hp-p.hp)});
    results=bolts=null;
    root.querySelector('[data-action=home]').click();
    fail(!root.isConnected&&(!pixi||scene.destroyed),'Stale arena');
    return {summary,volleys,seats:seats.map(({strip,...s},i)=>({...s,successor:successors[i],edge:strip.height,
      minDiff:Math.min(...s.idleDiff),png:strip.toDataURL().split(',')[1]}))};
  }
  window.plantProbe={open,record,roster:seeds.map(s=>s.id)};
}
function instrument(native){
  let body=replaceOnce(html,'const initial=battle.start();',
    'battle.start();battle.tick(9.35);const initial=battle.getState();');
  body=replaceOnce(body,'stats(initial);','fx.step(initial.time);now=initial.time;stats(initial);');
  body=replaceOnce(body,'function bolt(s,t){','function bolt(s,t){window.observeBolt(s,t);');
  if(native)body=replaceOnce(body,'await renderer.init({canvas,','throw Error("test-only init failure");await renderer.init({canvas,');
  const start='reset(profile.last,profile.deck);home();resize();';
  return replaceOnce(body,start,start+'\n('+install.toString()+')();');
}
async function run(kind){
  const dir=path.join(require('./arena-motion-fixture.cjs').outputDir,smoke?'smoke':'',kind);
  fs.mkdirSync(dir,{recursive:true});
  const browser=await pw[kind].launch(kind==='chromium'?{channel:'msedge'}:{});
  const report={kind,browser:browser.version(),sourceHash,cases:[],roster:[],extra:[],
    method:'Paired normal-difficulty lineups with slots 1 and 2 reversed. Record one ID before impact in round 1 and from impact in round 2. Both rotate on the 380 ms hit.'};
  const write=(filename,s)=>fs.writeFileSync(path.join(dir,filename),s);
  try{
    for(const mode of ['pixi','reduced','native']){
      const body=instrument(mode==='native'),errors=[];
      const page=await browser.newPage({isMobile:true,hasTouch:true,deviceScaleFactor:2,
        reducedMotion:mode==='reduced'?'reduce':'no-preference'});
      await page.addInitScript(()=>localStorage.setItem('sprout.garden.v2',JSON.stringify({edition:4,open:50,best:Array(50).fill(3)})));
      page.on('pageerror',e=>errors.push(e.message));
      await page.route('**/*',r=>r.request().isNavigationRequest()?r.fulfill({contentType:'text/html; charset=utf-8',body}):r.abort());
      await page.goto('https://arena-motion.invalid/');
      assert.deepEqual(errors,[]);
      await page.waitForFunction(()=>!!window.plantProbe,null,{timeout:7000});
      const roster=await page.evaluate(()=>plantProbe.roster);
      assert.deepEqual(roster,Array.from({length:58},(_,i)=>i));
      async function capture(count,layout,ids){
        const prefix=count+'-'+layout;
        const state=await page.evaluate(o=>plantProbe.open(o),{count,ids});
        assert.equal(state.pixi,mode!=='native');
        assert.deepEqual(state.ids,ids||({2:[2,4],3:[4,2,0],4:[4,2,0,1]})[count]);
        const screen=prefix+'.png';
        if(!ids&&mode==='pixi')await page.screenshot({path:path.join(dir,screen)});
        const row=await page.evaluate(o=>plantProbe.record(o),{count,ids});
        for(const [i,s] of row.seats.entries()){
          const strip=ids?'seed-'+s.id+'.png':prefix+'-'+i+'.png';
          if(mode==='pixi'){write(strip,Buffer.from(s.png,'base64'));s.strip=strip}
          delete s.png;
          assert.equal(s.idleDiff.length,6);assert.ok(s.minDiff>0);
          assert.equal(s.frames.length,7);
        }
        if(mode!=='pixi')report.extra.push({mode,count,layout,...row});
        else if(ids)report.roster.push(...row.seats);
        else report.cases.push({count,layout,screen,...row});
      }
      for(const layout of ['wide','tall']){
        await page.setViewportSize(layout==='wide'?{width:844,height:390}:{width:390,height:844});
        for(const count of smoke?[4]:[2,3,4])await capture(count,layout);
      }
      if(!smoke)for(let i=0;i<roster.length;i+=4){
        const group=roster.slice(i,i+4);
        await capture(group.length,'tall',group);
      }
      assert.deepEqual(errors,[]);
      await page.close();
      console.log(kind,mode,'PASS');
    }
    if(!smoke)assert.deepEqual(report.roster.map(s=>s.id),Array.from({length:58},(_,i)=>i));
    write('frames.json',JSON.stringify(report)+'\n');
    console.log(kind,report.cases.length,'layouts',report.roster.length,'roster',report.extra.length,'extra groups');
  }finally{await browser.close()}
}
(async()=>{
  for(const kind of process.argv[2]&&!smoke?[process.argv[2]]:smoke?[process.argv[2]||'chromium']:['chromium','webkit'])await run(kind);
})().catch(e=>{console.error(e);process.exitCode=1});
