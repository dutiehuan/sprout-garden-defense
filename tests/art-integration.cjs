// Run on the packaged page. No real save, networking or image reads in timed tests.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url'),{createHash}=require('node:crypto');
const [engine,input,folder]=process.argv.slice(2),root=path.resolve(__dirname,'..');
const out=path.resolve(folder),source=fs.readFileSync(input,'utf8');
assert.ok(['chromium','webkit'].includes(engine)&&out.startsWith(path.join(root,'.build')+path.sep));
fs.mkdirSync(out,{recursive:true});
function fixture(){
 scheduleGardenFrame=()=>{};
 muted=true;Math.random=seeded(2751);
 const used=new Set();
 const locations=new Map();
 let omit;
 // Record the real projected bounds, including flipped artwork. Ignore
 // cached seed cards, which can use the same image as a live plant.
 window.artLocations=()=>Object.fromEntries(locations);
 function record(ctx,key,args){
  if(!key)return;
  const el=ctx.canvas;
  if(el!==view&&!(key==='logo-sprout'&&el.matches('.menu-art')))return;
  const [x,y,w,h]=args.slice(-4);
  const m=ctx.getTransform(),r=el.getBoundingClientRect();
  const corners=[[x,y],[x+w,y],[x,y+h],[x+w,y+h]].map(([x,y])=>m.transformPoint({x,y}));
  const xs=corners.map(p=>r.left+p.x*r.width/el.width),ys=corners.map(p=>r.top+p.y*r.height/el.height);
  const box=[min(...xs),min(...ys),max(...xs),max(...ys)];
  if(!locations.has(key))locations.set(key,box);
 }
 const original=CanvasRenderingContext2D.prototype.drawImage;
 CanvasRenderingContext2D.prototype.drawImage=function(image,...args){
  const key=image.dataset?.clay;
  if(key){
   used.add(key);
   if(omit===key)return;
   record(this,key,args);
  }
  return original.call(this,image,...args);
 };
 window.inventory=async()=>{
  const images=Object.values(clayArt);
  await Promise.all(images.map(i=>i.decode()));
  const tile=document.createElement('canvas');
  tile.width=tile.height=96;
  const ctx=tile.getContext('2d',{willReadFrequently:true});
  return images.map(image=>{
   ctx.clearRect(0,0,96,96);original.call(ctx,image,0,0,96,96);
   const pixels=ctx.getImageData(0,0,96,96).data;
   let opaque=0,transparent=0,edge=0;
   for(let i=0;i<96*96;i++){
    const a=pixels[4*i+3];
    if(a>224)opaque++;
    if(!a)transparent++;
    if((i%96===0||i%96===95||i<96||i>=95*96)&&a>96)edge++;
   }
   return {name:image.dataset.clay,opaque,transparent,edge};
  });
 };
 window.scene=id=>{
  if(panel)closePanel();
  locations.clear();inGarden=true;reset(id,[0,1,2,3,4,8,12]);
  game.phase='play';game.wave=2;game.kills=13;game.gold=225;
  game.plants=[];game.foes=[];ambient=2.7;
  for(const [row,types] of [[0,[0,1,3]],[1,[1,2,8]],[2,[0,14,3]],[3,[12,2,4]],[4,[0,1,8]]]){
   types.forEach((t,col)=>put(t,row,col*2,false));
   spawn(row,[0,1,9,2,3][row],midX(7)+(row%2?40:-50));
  }
  for(const [row,t] of [[0,5],[2,14],[4,7]])spawn(row,t,midX(8));
  resize();render();return [...used];
 };
 // Verify that each live character actually survives compositing on the
 // field. Read only the chosen instance, with all movement frozen.
 window.artExposure=()=>{
  const rows=[];
  for(const [key,box] of locations){
   if(!/^(plant|zombie)-/.test(key))continue;
   const [x,y,right,bottom]=box.map(v=>Math.round(v*ratio));
   const read=()=>screenCtx.getImageData(x,y,right-x,bottom-y).data;
   const a=read();
   omit=key;
   try{render()}finally{omit=null}
   const b=read();
   render();
   const restored=read();
   let visible=0,noise=0;
   for(let i=0;i<a.length;i+=4){
    if(max(abs(a[i]-b[i]),abs(a[i+1]-b[i+1]),abs(a[i+2]-b[i+2]))>24)visible++;
    if(max(abs(a[i]-restored[i]),abs(a[i+1]-restored[i+1]),abs(a[i+2]-restored[i+2]))>24)noise++;
   }
   rows.push({key,box,visible,noise,area:a.length/4});
  }
  return rows;
 };
 window.medal=()=>{
  game.phase='won';game.stars=3;game.firstClear=true;
  game.prizes=[8];game.entries=[];resultPanel();
 };
}
async function main(){
 const marker='reset(profile.last,profile.deck);';
 assert.equal(source.split(marker).length,2);
 const file=path.join(out,'art.html');
 fs.writeFileSync(file,source.replace(marker,()=> '('+fixture.toString()+')();'+marker));
 const browser=await require('playwright')[engine].launch(engine==='chromium'?{channel:'msedge',headless:true}:{});
 try{
  const errors=[],page=await browser.newPage({isMobile:true,hasTouch:true,viewport:{width:1280,height:720},deviceScaleFactor:1.5});
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push('external asset')});
  await page.context().setOffline(true);
  await page.goto(pathToFileURL(file).href);
  const assets=await page.evaluate(()=>inventory());
  assert.equal(assets.length,24);
  for(const item of assets){
   if(item.name.startsWith('bg-'))assert.equal(item.opaque,96*96);
   else assert.ok(item.opaque>1100&&item.transparent>780&&item.edge<15,JSON.stringify(item));
  }
  const shot=async name=>{
   await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
   await page.screenshot({path:path.join(out,name+'.png')});
  };
  const regions={};
  async function region(key,selector,scene){
   const {x,y,width,height}=await page.locator(selector).first().boundingBox();
   regions[key]={scene,box:[x,y,x+width,y+height]};
  }
  await shot('menu');
  regions['logo-sprout']={scene:'menu',box:(await page.evaluate(()=>artLocations()))['logo-sprout']};
  const exposure={};
  let used;
  for(const [width,height,id,name] of [[390,844,1,'day-portrait'],[600,590,1,'day-square'],[844,390,6,'night-landscape'],[1280,720,1,'day']]){
   await page.setViewportSize({width,height});
   used=await page.evaluate(id=>scene(id),id);
   await shot(name);
   if(name==='day'||name==='night-landscape'){
    exposure[name]=await page.evaluate(()=>artExposure());
    assert.equal(exposure[name].length,16);
    for(const {key,box,visible,noise,area} of exposure[name]){
     assert.ok(visible>area*.08&&noise<area*.01,JSON.stringify({key,visible,noise,area}));
     if(name==='day')regions[key]={scene:name,box};
    }
   }
  }
  const expected=assets.map(a=>a.name).filter(k=>!['icon-star','icon-coin','icon-heart'].includes(k));
  assert.deepEqual(used.sort(),expected.sort());
  await page.evaluate(()=>medal());
  assert.ok(await page.locator('.prize-medal').evaluate(async img=>{
   await img.decode();
   return img.src===document.querySelector('[data-clay=icon-coin]').src&&img.offsetWidth>0;
  }));
  await shot('reward');
  await region('icon-coin','.prize-medal','reward');
  // Three illustrations use DOM images. Check the real medal and each
  // player's score and health icon independently of the canvas inventory.
  await page.evaluate(()=>localStorage.setItem('sprout.garden.v2',JSON.stringify({best:[3]})));
  await page.reload();
  await page.locator('.menu-item.people').click();
  await page.locator('[data-start-boss]').click();
  await page.evaluate(require('./people-deploy.cjs'));
  await page.locator('[data-action=mode]').click();
  await page.locator('[data-action=switch]').click();
  await page.evaluate(require('./people-deploy.cjs'));
  await page.locator('.people-player-zone').nth(3).waitFor();
  // The deck layout uses icons in place of words through 290 px per seat. Capture the
  // wide layout for the artwork crop, then check both compact widths.
  await page.setViewportSize({width:1600,height:900});
  await page.locator('.pd-score img').first().waitFor({state:'visible'});
  const dom=['icon-coin'];
  for(const [selector,name] of [['.pd-health img','icon-heart'],['.pd-score img','icon-star']]){
   const matches=await page.locator(selector).evaluateAll(async(images,name)=>{
    const art=document.querySelector('[data-clay="'+name+'"]');
    return Promise.all(images.map(async img=>{
     await img.decode();
     const r=img.getBoundingClientRect();
     return img.src===art.src&&img.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})&&
      r.width>0&&r.height>0&&r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight;
    }));
   },name);
   assert.deepEqual(matches,[true,true,true,true],name);
   dom.push(name);
  }
  await shot('team-icons');
  await region('icon-heart','.pd-health img','team-icons');
  await region('icon-star','.pd-score img','team-icons');
  for(const [key,scene,width,height] of [['bg-menu','menu',1280,720],['bg-garden-day','day',1280,720],['bg-garden-night','night-landscape',844,390]])regions[key]={scene,box:[0,0,width,height]};
  // Counter centred on (74,179) in the landscape 1440 by 864 projection.
  regions['icon-sun']={scene:'day',box:[40,145,108,213].map((v,i)=>v*720/864+(i%2?0:40))};
  assert.deepEqual(Object.keys(regions).sort(),assets.map(i=>i.name).sort());
  for(const {box} of Object.values(regions))assert.ok(box&&box.every(Number.isFinite)&&box[2]>box[0]&&box[3]>box[1]);
  for(const [width,height,icons] of [[1280,720,0],[720,360,4],[844,390,4]]){
   await page.setViewportSize({width,height});
   await page.waitForFunction(n=>[...document.querySelectorAll('.pd-score img')].filter(img=>img.offsetWidth>0).length===n,icons);
   assert.equal(await page.locator('.pd-score img:visible').count(),icons);
   assert.equal(await page.locator('.pd-score b:visible').count(),4);
  }
  await shot('team-compact');
  assert.deepEqual([...used,...dom].sort(),assets.map(a=>a.name).sort());
  assert.deepEqual(errors,[]);
  const sha256=createHash('sha256').update(source).digest('hex');
  fs.writeFileSync(path.join(out,'art.json'),JSON.stringify({engine,sha256,assets,used,dom,regions,exposure,errors},null,2));
  console.log('PASS',engine,assets.length,'offline images, 21 transparent, menu, two gardens, first-clear reward, four health and score icons');
 }finally{await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1});

