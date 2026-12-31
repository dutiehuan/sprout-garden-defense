// Run with the existing offline page. Only the isolated test copy references local WebPs.
// node tests/ice-archer-render.cjs chromium|webkit [--before|--after|--integrated] [entry.html]
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {createHash}=require('node:crypto');
const {pathToFileURL}=require('node:url');
const root=path.resolve(__dirname,'..'),dir=path.join(root,'.build','ice-archer');
const [engine,mode='--after',entry='萌芽保卫战.html']=process.argv.slice(2);
assert.ok(['chromium','webkit'].includes(engine));
assert.ok(['--before','--after','--integrated'].includes(mode));
const out=path.join(dir,engine,mode.slice(2));
const tools=path.join(root,'.build','webkit-check');
process.env.PLAYWRIGHT_BROWSERS_PATH||=path.join(tools,'browsers');
const pw=require(require.resolve('playwright',{paths:[tools,root]}));
const local=name=>path.join(root,'src','art','plant-'+name+'.webp');
let html=fs.readFileSync(path.resolve(root,entry),'utf8');
for(const name of ['snowpea','mushroom','cherrybomb','peashooter','cactus','repeater']){
 const tag='data-clay="plant-'+name+'" src="';
 assert.equal(html.split(tag).length,2,name);
 const start=html.indexOf(tag)+tag.length, end=html.indexOf('"',start);
 if(mode==='--integrated'){
  assert.ok(html.slice(start,end)==='data:image/webp;base64,'+fs.readFileSync(local(name),'base64'),name+' stale in page');
 }else{
  const image=mode==='--before'?path.join(dir,name==='snowpea'?'before.webp':name+'-before.webp'):local(name);
  assert.ok(fs.existsSync(image),image);
  html=html.slice(0,start)+'data:image/webp;base64,'+fs.readFileSync(image,'base64')+html.slice(end);
 }
}
fs.mkdirSync(out,{recursive:true});
const start='reset(profile.last,profile.deck);';
assert.equal(html.split(start).length,2);
const sha256=createHash('sha256').update(html).digest('hex');
if(mode==='--after')fs.writeFileSync(path.join(out,'regression-fixture.html'),html);
const file=path.join(out,'probe.html');
fs.writeFileSync(file,html.replace(start,()=>'('+probe.toString()+')('+(mode==='--before')+');'+start));

// Follow the real sprite and both card caches to their final canvases.
// A normalized texture point can then be sampled *after* all compositing.
function probe(before){
 scheduleGardenFrame=()=>{};
 muted=true;
 Math.random=seeded(371);
 const frames=new WeakMap(),draw=CanvasRenderingContext2D.prototype.drawImage;
 CanvasRenderingContext2D.prototype.drawImage=function(image,...args){
  const dest=this.canvas;
  if(!dest.dataset.clay&&(image.dataset?.clay==='plant-snowpea'||frames.has(image))){
   const [x,y,w=image.width,h=image.height]=args.length===8?args.slice(4):args;
   const project=this.getTransform().translate(x,y).scale(w,h);
   if(image.dataset?.clay==='plant-snowpea')frames.set(dest,[project]);
   else if(args.length!==8){
    const propagated=frames.get(image).map(matrix=>project.scale(1/image.width,1/image.height).multiply(matrix));
    frames.set(dest,[...(frames.get(dest)||[]),...propagated]);
   }
  }
  return draw.call(this,image,...args);
 };
 function measure(canvas,matrix){
  const rect=canvas.getBoundingClientRect(),ctx=canvas.getContext('2d');
  const at=(x,y)=>matrix.transformPoint({x,y});
  const css=p=>[rect.left+p.x*rect.width/canvas.width,rect.top+p.y*rect.height/canvas.height];
  const corners=[[0,0],[0,1],[1,0],[1,1]].map(([u,v])=>at(u,v));
  const points=corners.map(css),xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
  const box=[Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)];
  const image=unitImage(plantIllustrations[2]),h=image.naturalHeight;
  if(image.naturalWidth!==552||h!==(before?702:719))throw Error('Unexpected snowpea crop');
  const samples=[];
  // The same JPEG pixels in the cropped old and corrected textures.
  // Compare with source RGB. A pale card background alone can look white enough.
  for(const [x,y,...rgb] of [[605,266,242,242,242],[620,277,237,238,240],[635,283,228,227,232],
    [644,290,227,228,233],[657,297,216,219,228],[659,310,201,204,221],
    [675,306,202,208,222],[681,316,215,213,226]]){
   const p=at((x-226)/image.naturalWidth,(y-(before?204:188))/h);
   const pixel=Array.from(ctx.getImageData(Math.floor(p.x),Math.floor(p.y),1,1).data);
   samples.push({source:[x,y],css:css(p),pixel,rgb});
  }
  const visible=points.every(([x,y])=>x>=0&&y>=0&&x<=innerWidth&&y<=innerHeight);
  const inside=corners.every(({x,y})=>x>=0&&y>=0&&x<=canvas.width&&y<=canvas.height);
  return {box,visible,inside,mirrored:matrix.a<0,samples};
 }
 window.iceAtlas=()=>atlas();
 window.iceMeasure=tile=>{
  const [matrix]=frames.get(tile);
  return measure(tile,matrix);
 };
 window.iceBattle=()=>{
  closePanel();inGarden=true;reset(1,[0,1,2,3,4,8,12]);
  game.phase='play';game.gold=600;game.plants=[];game.foes=[];game.drops=[];
  for(const [id,row,col] of [[0,0,1],[1,1,2],[2,2,3],[3,2,6],[12,3,2],[8,4,1]])put(id,row,col,false);
  ambient=1.5;resize();portraitCache.clear();cardFaces.length=0;
  frames.set(view,[]);render();
  const [field,slot,...other]=frames.get(view);
  if(other.length)throw Error('unexpected duplicate');
  return {battle:measure(view,field),slot:measure(view,slot)};
 };
}

// Read the final screenshot as well as the backing canvas. A DOM overlay or
// clipped scroll container can hide an otherwise intact canvas drawing.
async function capture(page,filename,...views){
 const png=await page.screenshot({path:path.join(out,filename+'.png'),animations:'disabled'});
 const samples=views.flatMap(view=>view.samples);
 const pixels=await page.evaluate(async ({url,points})=>{
  const image=new Image();
  image.src=url;
  await image.decode();
  const scale=devicePixelRatio;
  if(image.naturalWidth!==innerWidth*scale||image.naturalHeight!==innerHeight*scale)
   throw Error('Screenshot and viewport dimensions differ');
  const tile=document.createElement('canvas');
  tile.width=tile.height=1;
  const ctx=tile.getContext('2d',{willReadFrequently:true});
  return points.map(([x,y])=>{
   ctx.clearRect(0,0,1,1);
   ctx.drawImage(image,Math.floor(x*scale),Math.floor(y*scale),1,1,0,0,1,1);
   return Array.from(ctx.getImageData(0,0,1,1).data);
  });
 },{url:'data:image/png;base64,'+png.toString('base64'),points:samples.map(s=>s.css)});
 samples.forEach((s,i)=>{s.screenPixel=pixels[i]});
 for(const view of views){
  const count=key=>view.samples.filter(s=>s[key][3]>=235&&s.rgb.every((v,i)=>Math.abs(v-s[key][i])<=12)).length;
  view.intact=count('pixel');
  view.screenshot=count('screenPixel');
 }
}

async function main(){
 const browser=await pw[engine].launch(engine==='chromium'?{channel:'msedge',headless:true}:{});
 const errors=[],results={};
 try{
  for(const [label,width,height] of [['landscape',844,390],['portrait',390,844],['large',1280,720]]){
   const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:2,isMobile:true,hasTouch:true,
    reducedMotion:'reduce',offline:true});
   page.on('pageerror',e=>errors.push(e.message));
   page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push('external request')});
   await page.goto(pathToFileURL(file).href);
   await page.waitForFunction(()=>typeof window.iceAtlas==='function',null,{timeout:12000});
   await page.evaluate(()=>iceAtlas());
   const row=results[label]={width,height};
   const locate=async selector=>{
    const tile=page.locator(selector+' canvas[data-art="plant"][data-id="2"]');
    await tile.scrollIntoViewIfNeeded();
    await tile.evaluate(el=>el.closest('.packet-wrap,.unit-detail')?.scrollIntoView({block:'nearest'}));
    return tile.evaluate(el=>iceMeasure(el));
   };
   row.icon=await locate('.artwell');
   await capture(page,label+'-icon',row.icon);
   await page.locator('button[data-unit="2"]').click();
   row.detail=await locate('.sample-art');
   await capture(page,label+'-detail',row.detail);
   Object.assign(row,await page.evaluate(()=>iceBattle()));
   await capture(page,label+'-battle',row.battle,row.slot);
   await page.close();
   console.log(engine,mode,label,'canvas/screen out of 8',
    ...['icon','detail','battle','slot'].map(k=>k+'='+row[k].intact+'/'+row[k].screenshot));
  }
  assert.deepEqual(errors,[]);
  for(const [label,row] of Object.entries(results))for(const k of ['icon','detail','battle','slot']){
   const p=row[k],message=label+' '+k+' '+JSON.stringify(p);
   assert.ok(p.visible&&p.inside&&p.mirrored,message);
   assert.ok(p.box[2]-p.box[0]>10&&p.box[3]-p.box[1]>12,message);
   if(mode==='--before')assert.ok(p.intact<=2&&p.screenshot===0,'failure no longer reproduced '+message);
   else assert.ok(p.intact>=7&&p.screenshot>=7,message);
  }
 }finally{
  fs.writeFileSync(path.join(out,'render.json'),JSON.stringify({engine,mode,sha256,errors,results},null,2));
  await browser.close();
 }
}
main().catch(e=>{console.error(e);process.exitCode=1});
