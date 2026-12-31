// node tests/renderer.cjs chromium|webkit entry.html .build/output
// Exercise the unmodified standalone page in fresh, offline contexts.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url'),{createHash}=require('node:crypto');
const root=path.resolve(__dirname,'..');
const [kind,file,folder]=process.argv.slice(2),out=path.resolve(folder);
assert.ok(['chromium','webkit'].includes(kind)&&out.startsWith(path.join(root,'.build')+path.sep));
fs.mkdirSync(out,{recursive:true});
process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.join(root,'.build/webkit-check/browsers');
const pw=require(require.resolve('playwright',{paths:[path.join(root,'.build/webkit-check'),root]}));

function observe(mode){
 // A known family question lets us earn a charge without modifying the page.
 localStorage.setItem('sprout.garden.v2',JSON.stringify({best:[3],muted:true,subject:'math',grade:1,
  bank:[{id:'family-math-1',subject:'math',grade:1,prompt:'2 + 2 等于几？',correct:'4',wrong1:'3',wrong2:'5'}]}));
 const trace=window.rendererTrace={init:0,initialized:false,frames:{},calls:{},lawn:0,lawnPixels:[],released:0,
  effects:{},strikes:0,labels:0,fourSeatFrames:0};
 // Installed before the game's load listener. Exercise its real error path
 // without replacing its renderer selection or injecting into its closure.
 window.addEventListener('load',()=>{
  trace.version=PIXI.VERSION;
  const proto=PIXI.CanvasRenderer.prototype,{init,render}=proto;
  proto.init=async function(options){
   trace.init++;
   if(mode==='immediate')throw Error('simulated renderer init failure');
   await init.call(this,options);
   trace.initialized=this.canvas===game;
   if(mode==='late'){
    await new Promise(requestAnimationFrame);
    throw Error('simulated failure after canvas acquisition');
   }
  };
  const seen=new WeakSet();
  let resource,scene;
  // Verify the actual 2D backend writes pixels for a ParticleContainer
  // and successive AnimatedSprite frames. The observer neither edits the
  // scene nor draws a substitute. Only read back a few active batches.
  for(const [name,adaptor] of [['particles',PIXI.CanvasParticleContainerAdaptor],['animation',PIXI.CanvasBatchAdaptor]]){
   const execute=adaptor.prototype.execute;
   adaptor.prototype.execute=function(pipe,batch,...args){
    const sprite=batch.elements?.find(e=>e.renderable instanceof PIXI.AnimatedSprite)?.renderable;
    const active=name==='particles'?batch.particleChildren.length:sprite;
    const draw=()=>execute.call(this,pipe,batch,...args);
    if(!active||!scene)return draw();
    const proof=trace.effects[scene]??={particles:0,animation:0,frames:[],peakParticles:0,changed:{}};
    proof[name]++;
    if(sprite){
     if(!proof.frames.includes(sprite.currentFrame))proof.frames.push(sprite.currentFrame);
    }else proof.peakParticles=Math.max(proof.peakParticles,active);
    const ctx=pipe.renderer.canvasContext.activeContext,target=ctx.canvas;
    if(target!==(scene==='garden'?game:document.querySelector('.pa-lights')))throw Error('Unexpected effect target');
    if(proof.changed[name]>0)return draw();
    const rgba=()=>ctx.getImageData(0,0,target.width,target.height).data;
    const before=rgba(),result=draw(),after=rgba();
    let changed=0;
    for(let i=0;i<before.length;i+=4){
     if(before[i]!==after[i]||before[i+1]!==after[i+1]||before[i+2]!==after[i+2]||before[i+3]!==after[i+3])changed++;
    }
    proof.changed[name]=changed;
    return result;
   };
  }
  // Never acquire the display context ahead of Pixi or the fallback.
  const game=document.querySelector('#game'),ctx=CanvasRenderingContext2D.prototype;
  const {drawImage,arc,fillText}=ctx;
  ctx.arc=function(...args){
   if(this.canvas.matches('.pd-effects'))trace.strikes++;
   return arc.apply(this,args);
  };
  ctx.fillText=function(...args){
   if(this.canvas.matches('.pd-effects'))trace.labels++;
   return fillText.apply(this,args);
  };
  ctx.drawImage=function(image,...args){
   const result=drawImage.call(this,image,...args);
   if(this.canvas===game&&image===resource){
    trace.lawn++;
    if(!trace.lawnPixels.some(s=>s.width===game.width)){
     const data=c=>c.getImageData(0,0,game.width,game.height).data;
     const from=data(resource.getContext('2d')),to=data(this);
     let samples=0,identical=0;
     for(let i=0;i<from.length;i+=4*719){
      samples++;
      if(from[i]===to[i]&&from[i+1]===to[i+1]&&from[i+2]===to[i+2]&&to[i+3]===255)identical++;
     }
     trace.lawnPixels.push({width:game.width,height:game.height,samples,identical});
    }
   }
   return result;
  };
  proto.render=function(input,...args){
   const stage=input.container||input;
   scene=stage.label;
   if(!seen.has(stage)){
    seen.add(stage);
    if(!(stage instanceof PIXI.Container)||this.canvas!==game)
     throw Error('Wrong stage or renderer target');
    if(scene==='arena')stage.once('destroyed',()=>trace.released++);
    for(const child of stage.children){
     if(child.label===scene+'-lights'){
      if(!(child.children[0] instanceof PIXI.ParticleContainer))throw Error('Expected Pixi particles');
      if(scene==='arena'&&input.target.source.resource!==document.querySelector('.pa-lights'))throw Error('Invisible light surface');
      continue;
     }
     if(child instanceof PIXI.Sprite&&child.label==='lawn')continue;
     if(!(child instanceof PIXI.RenderContainer))throw Error('Unexpected layer '+child.label);
     const draw=child.render;
     child.render=function(...params){
      trace.calls[this.label]=(trace.calls[this.label]||0)+1;
      return draw.apply(this,params);
     };
    }
   }
   trace.frames[scene]=(trace.frames[scene]||0)+1;
   if(scene==='arena'){
    const n=document.querySelectorAll('.pa-plant .pa-live').length;
    if(![3,4].includes(n)||stage.children.filter(c=>c instanceof PIXI.RenderContainer).length!==4+n)
     throw Error('Arena layer count differs from live seats');
    if(n===4)trace.fourSeatFrames++;
   }
   if(scene==='garden'){
    const lawn=stage.children[0],source=lawn.texture.source;
    if(!(lawn instanceof PIXI.Sprite&&source instanceof PIXI.CanvasSource))
     throw Error('No real PixiJS lawn sprite');
    trace.size=[source.width,source.height,this.width,this.height];
    trace.ticker=PIXI.Ticker.system.started;
    resource=source.resource;
   }
   try{return render.call(this,input,...args)}
   finally{resource=scene=undefined}
  };
 },{once:true});
}

async function sample(browser,mode){
 const fallback=mode!=='normal';
 const page=await browser.newPage({viewport:{width:844,height:390},deviceScaleFactor:2,offline:true});
 const errors=[],remote=[],warnings=[],projections=[];
 try{
  page.setDefaultTimeout(8000);
  page.on('pageerror',error=>errors.push(error.message));
  page.on('request',r=>{if(/^https?:/.test(r.url()))remote.push(new URL(r.url()).host)});
  page.on('console',m=>{if(m.text().includes('PixiJS 初始化失败'))warnings.push(m.type())});
  await page.addInitScript(observe,mode);
  await page.goto(pathToFileURL(path.resolve(file)).href);
  const tap=s=>page.locator(s).click();
  const trace=()=>page.evaluate(()=>window.rendererTrace);
  await page.locator('.cover[data-ready]').waitFor({state:'attached'});
  const pixels=selector=>page.locator(selector).evaluate(canvas=>{
   const raw=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
   const colors=new Set();let occupied=0;
   for(let i=0;i<raw.length;i+=52)if(raw[i+3]){
    occupied++;
    colors.add(raw[i]*65536+raw[i+1]*256+raw[i+2]);
   }
   return {occupied,colors:colors.size};
  });
  const surfaces={cover:await pixels('.cover')};
  await tap('.menu-item.green');
  await tap('[data-deploy]');
  for(const [width,height] of [[844,390],[390,844],[844,390]]){
   await page.setViewportSize({width,height});
   const size=[width*2,height*2];
   await page.waitForFunction(([w,h])=>{
    const game=document.querySelector('#game');
    return game.width===w&&game.height===h;
   },size);
   const projection=await page.evaluate(async()=>{
    for(let i=0;i<3;i++)await new Promise(requestAnimationFrame);
    const canvas=document.querySelector('#game'),ctx=canvas.getContext('2d');
    const pixels=ctx.getImageData(0,0,canvas.width,canvas.height).data;
    let opaque=0;const colors=new Set();
    for(let i=0;i<pixels.length;i+=4*257){
     if(pixels[i+3]===255)opaque++;
     colors.add((pixels[i]<<16)+(pixels[i+1]<<8)+pixels[i+2]);
    }
    return {size:[canvas.width,canvas.height],samples:Math.ceil(pixels.length/(4*257)),
     opaque,colors:colors.size,texture:rendererTrace.size};
   });
   projections.push(projection);
   assert.deepEqual(projection.size,size);
   assert.equal(projection.opaque,projection.samples);
   assert.ok(projection.colors>200);
   if(!fallback)assert.deepEqual(projection.texture,[...size,...size]);
  }
  // The starter walnut (row 2, column 4) can shield itself even before
  // enemies reach the board. Drive the regular keyboard skill controls.
  await page.keyboard.press('Space');
  await page.keyboard.press('s');
  assert.equal(await page.locator('[data-gs-quiz] .prompt').textContent(),'2 + 2 等于几？');
  await page.locator('.choice').filter({hasText:/4$/}).click();
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('sprout.garden.v2')).slot.ticket),1);
  await page.getByRole('button',{name:'选择植物',exact:true}).click();
  for(const key of ['ArrowRight','Enter'])await page.keyboard.press(key);
  await page.waitForFunction(()=>JSON.parse(localStorage.getItem('sprout.garden.v2')).slot.ticket===0);
  if(!fallback)await page.waitForFunction(()=>rendererTrace.effects.garden?.frames.length>=2);
  await page.keyboard.press('p');
  await page.getByRole('button',{name:'主菜单',exact:true}).click();
  await tap('.menu-item.people');
  await tap('[data-seats="3"]');
  await tap('[data-start-boss]');
  await page.evaluate(require('./people-deploy.cjs'));
  for(const seats of [3,4]){
   const before=(await trace()).frames.arena||0;
   await page.locator('.people-defense-screen[data-players="'+seats+'"]').waitFor();
   // The clock also contains the defense percentage. Only the time element
   // proves the new arena has advanced beyond its initial frame.
   await page.waitForFunction(()=>document.querySelector('.pd-clock time').textContent!=='00:00');
   if(!fallback)assert.ok((await trace()).frames.arena>before);
   if(seats===3){
    surfaces.meadow=await pixels('.pa-meadow');
    surfaces.boss=await pixels('.pa-avatar');
    await tap('[data-skill="0"]');
    await tap('[data-plant="0"]');
    await page.waitForFunction(()=>rendererTrace.labels>0);
    if(!fallback)await page.waitForFunction(()=>rendererTrace.effects.arena?.frames.length>=2);
    await tap('[data-action=mode]');await tap('[data-restart="4"]');
    await page.evaluate(require('./people-deploy.cjs'));
   }
  }
  await tap('[data-action=home]');
  await page.locator('.cover[data-ready]').waitFor({state:'attached'});
  const r=await trace();
  assert.equal(r.version,'8.24.0');
  assert.equal(r.init,1);
  assert.equal(r.initialized,mode!=='immediate');
  assert.ok(r.strikes>0&&r.labels>0);
  for(const p of Object.values(surfaces))assert.ok(p.occupied>500&&p.colors>50,JSON.stringify(p));
  assert.equal(warnings.length,Number(fallback));
  if(fallback){
   assert.deepEqual(r.frames,{});
   assert.deepEqual(r.effects,{});
  }else{
   assert.equal(r.ticker,false,'Unexpected second clock');
   assert.equal(r.lawn,r.frames.garden);
   assert.equal(r.lawnPixels.length,2);
   for(const p of r.lawnPixels)assert.ok(p.identical===p.samples&&p.samples>1000);
   for(const name of ['garden','arena']){
    const proof=r.effects[name];
    assert.ok(proof.frames.length>=2&&proof.peakParticles>0);
    assert.ok(proof.changed.particles>0&&proof.changed.animation>0,JSON.stringify(proof));
   }
   assert.equal(r.released,2,'Arena stage leaked across restart or exit');
   assert.ok(r.fourSeatFrames>0&&r.fourSeatFrames<r.frames.arena);
  assert.equal(r.calls['arena-7'],r.fourSeatFrames);
  for(const [scene,layers] of Object.entries({home:1,garden:10,arena:7})){
    assert.ok(r.frames[scene]>=2);
    for(let i=0;i<layers;i++)assert.equal(r.calls[scene+'-'+i],r.frames[scene],scene+'-'+i);
   }
  }
  assert.deepEqual(errors,[]);
  assert.deepEqual(remote,[]);
  return {mode,fallback,...r,projections,surfaces,errors,remote,warnings};
 }catch(error){
  console.error({fallback,errors,remote,warnings,projections,trace:await page.evaluate(()=>window.rendererTrace)});
  throw error;
 }finally{await page.close()}
}
async function run(){
 const browser=await pw[kind].launch(kind==='chromium'?{channel:'msedge'}:{});
 const report={kind,version:browser.version(),sha256:createHash('sha256').update(fs.readFileSync(file)).digest('hex'),runs:[]};
 try{
  for(const mode of ['normal','immediate','late']){
   const result=await sample(browser,mode);
   report.runs.push(result);
   console.log('PASS',kind,mode,result.frames,result.effects);
  }
 }finally{
  fs.writeFileSync(path.join(out,'renderer.json'),JSON.stringify(report,null,2));
  await browser.close();
 }
}
run().catch(error=>{console.error(error);process.exitCode=1});
