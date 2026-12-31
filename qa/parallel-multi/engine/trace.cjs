// Offline observation only. No bundle creation and no writes into release folders.
// From project root: node qa/parallel-multi/engine/trace.cjs [entry.html] [tag]
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto'),{pathToFileURL}=require('node:url');
const root=path.resolve(__dirname,'../../..');
const sha=x=>createHash('sha256').update(x).digest('hex');
const read=name=>fs.readFileSync(path.resolve(root,name),'utf8');
const baseline='6afe83ab797dd9b7d4227ec1e2816544b38897c75ac8b29427b230229bd82b04';
const input=process.argv[2]||'.build/rc351/close/candidate.html',tag=process.argv[3]||'rc351';
assert.match(tag,/^[a-z0-9_-]+$/i);
const file=path.resolve(root,input),html=read(input),digest=sha(html);
if(tag==='rc351')assert.equal(digest,baseline,'Pass a fresh tag for another build');
const version=html.match(/name="application-version" content="([.\d]+)"/)?.[1];
const source=file=>read('src/'+file).replaceAll('\r\n','\n');
const library=source('vendor/pixi/pixi.min.js');
assert.ok(html.includes(library.replace(/\/\/# sourceMappingURL=.*$/m,'')));
const compact=s=>s.replace(/^[ \t]*(?:\/\/[^\n]*)?/gm,'').trim();
// Compare the shared rendering path separately from ongoing changes to asset cache/quality.
const engine=source('engine.js'),cut=engine.indexOf('function advance(');
assert.ok(cut>0);
const routing=compact(engine.slice(0,cut));
const binding=engine.split('\n').find(l=>l.startsWith('const engine=createGardenEngine('));
const shared={engineSha:sha(engine),routingSha:sha(routing),routingMatches:html.includes(routing),
 bindingMatches:!!binding&&html.includes(binding),fullEngineMatches:html.includes(compact(engine)),
 files:Object.fromEntries(['game.js','people-screen.js','people-effects.js','menu.js','panels.js'].map(name=>{
  const s=source(name);
  return [name,{sha:sha(s),matches:html.includes(s.trim())||html.includes(compact(s))}];
 }))};
process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.join(root,'.build/webkit-check/browsers');
const pw=require(require.resolve('playwright',{paths:[path.join(root,'.build/webkit-check'),root]}));

// Observe visible targets independently of Pixi stage labels. A RenderContainer
// can drive native drawing on a different canvas from the renderer's target.
function observe(mode){
 localStorage.setItem('sprout.garden.v2',JSON.stringify({best:[3],muted:true}));
 const t=window.traceMulti={mode,init:0,frames:{},calls:{},outputs:{},ops:{},failed:0,lights:0};
 const inc=(map,key)=>map[key]=(map[key]||0)+1;
 window.addEventListener('load',()=>{
  t.version=PIXI.VERSION;
  let node='direct';
  const proto=PIXI.CanvasRenderer.prototype,{init,render}=proto,seen=new WeakSet();
  proto.init=function(...args){t.init++;return init.apply(this,args)};
  if(mode==='setup-error'){
   const remove=PIXI.extensions.remove;
   PIXI.extensions.remove=function(...args){
    PIXI.extensions.remove=remove;
    t.failed++;
    throw Error('test/setup');
   };
  }
  const targets=['#game','.cover','.menu-art','.pa-meadow','.pa-avatar','.pd-effects','.pa-lights'];
  const target=canvas=>canvas?.id==='game'?'#game':targets.find(key=>canvas?.matches?.(key));
  const ctx=CanvasRenderingContext2D.prototype;
  for(const method of ['drawImage','fillText','arc','fill']){
   const draw=ctx[method];
   ctx[method]=function(...args){
    const key=target(this.canvas);
    if(key){
     const group=t.ops[key]??={};
     inc(group[node]??={},method);
    }
    return draw.apply(this,args);
   };
  }
  proto.render=function(input,...args){
   const stage=input.container||input,name=stage.label;
   if(mode==='frame-error'&&name==='arena'&&t.frames.arena===3&&!t.failed){
    t.failed++;
    throw Error('test/arena-frame');
   }
   const output=target(input.target?.source.resource||this.canvas);
   t.outputs[name]=output;
   if(!seen.has(stage)){
    seen.add(stage);
    for(const child of stage.children){
     if(!(child instanceof PIXI.RenderContainer))continue;
     const draw=child.render;
     child.render=function(...a){
      const previous=node;node=child.label;inc(t.calls,node);
      try{return draw.apply(this,a)}finally{node=previous}
     };
    }
   }
   const previous=node;node=name+'/pixi';
   try{
    const result=render.call(this,input,...args);
    inc(t.frames,name);
    if(stage.getChildByLabel(name+'-lights')?.visible)t.lights++;
    return result;
   }finally{node=previous}
  };
 },{once:true});
}

async function sample(browser,mode){
 const page=await browser.newPage({offline:true,viewport:{width:844,height:390},deviceScaleFactor:2,
  reducedMotion:mode==='reduced'?'reduce':'no-preference'});
 const warnings=[],errors=[],panels={},remote=[];
 page.setDefaultTimeout(15000);
 page.on('pageerror',e=>errors.push(e.message));
 page.on('request',r=>{if(/^https?:/.test(r.url()))remote.push(new URL(r.url()).host)});
 page.on('console',m=>{if(m.text().includes('PixiJS 初始化失败'))warnings.push(m.type())});
 const tap=selector=>page.locator(selector).click();
 const snapshot=()=>page.evaluate(()=>window.traceMulti);
 async function quiet(name){
  const changes=await page.evaluate(async()=>{
   const frames=()=>JSON.stringify(window.traceMulti.frames);
   const wait=()=>new Promise(requestAnimationFrame);
   await wait();await wait();
   const before=frames();
   for(let i=0;i<5;i++)await wait();
   return {panel:document.querySelector('#sheet[open]')?.dataset.panel||
    (document.querySelector('.pd-paused')?'arena-pause':'arena'),before:JSON.parse(before),after:JSON.parse(frames())};
  });
  assert.equal(changes.panel,name);assert.deepEqual(changes.after,changes.before,name);
  panels[name]=changes;
 }
 try{
  await page.addInitScript(observe,mode);
  await page.goto(pathToFileURL(file).href);
  await page.locator('.cover[data-ready]').waitFor({state:'attached'});
  if(mode==='normal'){
   for(const [label,name] of [['开始游戏','map'],['图鉴','atlas'],['设置','settings'],['题库','bank']]){
    await page.getByRole('button',{name:label,exact:true}).click();
    await quiet(name);
    await page.keyboard.press('Escape');
   }
   await tap('.menu-item.green');await quiet('lineup');await tap('[data-deploy]');
   await page.keyboard.press('Space');
   await page.waitForFunction(()=>window.traceMulti.frames.garden>=5);
   await page.keyboard.press('p');await quiet('pause');
   await page.getByRole('button',{name:'主菜单',exact:true}).click();
  }
  await tap('.menu-item.people');
  if(mode==='normal')await quiet('boss-picker');
  await tap('[data-seats="2"]');await tap('[data-start-boss]');
  if(mode==='frame-error'){
   await page.waitForFunction(()=>window.traceMulti.failed===1);
   await quiet('arena');
  }else{
   await page.locator('.pa-avatar').waitFor();
   await tap('[data-skill="0"]');await tap('[data-plant="0"]');
   await page.waitForFunction(()=>Object.values(window.traceMulti.ops['.pd-effects']||{}).some(v=>v.fillText>0));
  }
  const surface=await page.evaluate(()=>{
   const c=document.querySelector('.pa-lights');
   const rgba=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
   let nonzero=0;
   for(let i=3;i<rgba.length;i+=4)if(rgba[i])nonzero++;
   return {width:c.width,height:c.height,nonzero,
    controls:document.querySelectorAll('button.people-choice').length,
    hp:document.querySelector('.pd-vitals b').textContent};
  });
  if(mode==='normal'){
   await tap('[data-action=mode]');await quiet('arena-pause');
   await tap('[data-action=resume]');
   await page.waitForFunction(n=>window.traceMulti.frames.arena>n,panels['arena-pause'].after.arena);
  }
  const t=await snapshot(),native=mode==='setup-error',interrupted=mode==='frame-error';
  assert.equal(t.version,'8.24.0');assert.equal(t.init,Number(!native));
  assert.equal(t.failed,Number(native||interrupted));
  assert.equal(warnings.length,Number(native));assert.deepEqual(remote,[]);
  if(interrupted){
   assert.equal(errors.length,1);assert.match(errors[0],/test\/arena-frame/);assert.equal(t.frames.arena,3);
  }else{
   assert.deepEqual(errors,[]);assert.ok(t.ops['.pd-effects'][native?'direct':'arena-1'].fillText>0);
  }
  assert.equal(surface.controls,6);
  assert.ok(t.ops['.pa-meadow'].direct.fill>0);
  assert.ok(t.ops['.cover'][native?'direct':'home-0'].drawImage>0);
  if(native){
   assert.deepEqual(t.frames,{});assert.ok(t.ops['.pa-avatar'].direct.drawImage>0);
  }else{
   assert.ok(t.frames.home>0&&t.frames.arena>0);
   assert.equal(t.outputs.arena,'.pa-lights');
   for(const i of [0,1])assert.equal(t.calls['arena-'+i],t.frames.arena);
   // With no patrol transform, the unchanged portrait reuses its first paint.
   assert.ok(t.ops['.pa-avatar'][mode==='reduced'?'direct':'arena-0'].drawImage>0);
  }
  if(mode==='normal'){
   assert.ok(t.ops['#game']['garden/pixi'].drawImage>0);
   assert.ok(t.ops['.pa-lights']['arena/pixi'].drawImage>0);
  }
  assert.equal(surface.nonzero>0,!native&&mode!=='reduced');
  return {...t,surface,panels,errors,warnings,remote};
 }catch(e){console.error(mode,{errors,warnings,trace:await snapshot()});throw e}
 finally{await page.close()}
}
async function main(){
 const report={entry:path.relative(root,file),version,sha256:digest,pixiSha256:sha(library),shared,
  desktop:{},sampledAt:new Date().toISOString()};
 for(const kind of ['chromium','webkit']){
  const browser=await pw[kind].launch(kind==='chromium'?{channel:'msedge'}:{});
  try{
   const rows=report.desktop[kind]={version:browser.version(),runs:[]};
   for(const mode of ['normal','reduced','setup-error','frame-error']){
    const r=await sample(browser,mode);rows.runs.push(r);
    console.log(kind,mode,r.frames,r.surface.nonzero,r.errors.length);
   }
  }finally{await browser.close()}
 }
 assert.equal(sha(read(input)),digest);
 fs.writeFileSync(path.join(__dirname,tag+'-trace.json'),JSON.stringify(report,null,2)+'\n');
}
main().catch(err=>{console.error(err);process.exitCode=1});
