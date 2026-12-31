// node tests/plant-render.cjs chromium|webkit .build/dir entry.html
// Use the same pose and opaque background for the screen cache and vector reference.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto'),{pathToFileURL}=require('node:url');
const root=path.resolve(__dirname,'..'),[engine,dir,source]=process.argv.slice(2);
const out=path.resolve(dir);
assert.ok(['chromium','webkit'].includes(engine)&&out.startsWith(path.join(root,'.build')+path.sep));
fs.mkdirSync(out,{recursive:true});
const html=fs.readFileSync(source,'utf8'),file=path.join(out,'plants.html'),marker='reset(profile.last,profile.deck);';
assert.equal(html.split(marker).length,2);
function fixture(){
 const bed=drawPlantBed,gradient=grad,leaves=baseLeaves,face=eyes,drawFace=cultivarFace;
 const petals=bloomPetals;
 function originalPetals(fill,ink,angle){
  petalRing(9,()=>path('M0 1 Q-30 -35 0 -47 Q30 -33 0 1Z',fill,ink,2.6),angle);
 }
 const ring=typeof petalRing==='function'?petalRing:null;
 const getImage=unitImage,cachedShadow=drawSpriteShadow;
 window.plantsReady=()=>Object.values(plantIllustrations).every(name=>getImage(name));
 function samples(){
  const saved=c,tile=document.createElement('canvas');
  tile.width=tile.height=128;
  c=tile.getContext('2d',{willReadFrequently:true});
  function paint(t,kick){
   c.clearRect(0,0,128,128);drawPlant(t,64,64,1,.75,kick,.5);
   return c.getImageData(0,0,128,128).data;
  }
  try{
   return Object.keys(plantIllustrations).map(Number).map(t=>{
    unitImage=getImage;
    const still=paint(t,0),strike=paint(t,1);
    unitImage=()=>null;
    const fallback=paint(t,0);
    let coverage=0,changed=0,motion=0;
    for(let j=3;j<still.length;j+=4){
     if(still[j]>128)coverage++;
     if(abs(still[j]-fallback[j])>32)changed++;
     if(abs(still[j]-strike[j])>32)motion++;
    }
    return {t,coverage,changed,motion};
   });
  }finally{c=saved;unitImage=getImage}
 }
 function separatePetals(count,paint,angle=0){
  for(let i=0;i<count;i++){at(0,0,1,i*TAU/count+angle);paint();end()}
 }
 // Retain the original independent ellipses for the replant and motion images.
 function directFace({shape,color,shot},tm,blink,kick,ink){
  const y=shape==='cap'?17:shape==='bulb'||shape==='pearl'?8:4;
  at(0,y);
  if(['herb','berry','bloom','reed','pine','gourd'].includes(shape))
   oval(0,0,25,21,grad(-20,42,'#fffdd6','#ffdc79','#eb9340'),ink,2.8);
  eyes(0,-3,.92,blink,shot>1.5);
  path('M-5 6 Q0 12 6 5',null,ink,2.4);
  for(const d of [-1,1])oval(d*15,4,4,2.5,'#fa776c');
  end();
  if(shot){at(29+kick*3,19,.76);disk(0,0,13,color,ink,3);star(0,0,10,'#fff9bd',tm*.7);end()}
 }
 // Original interleaved painting is an independent raster reference.
 function bloomWork(){
  const main=c,tile=document.createElement('canvas');
  tile.width=tile.height=224;
  c=tile.getContext('2d',{willReadFrequently:true});
  c.lineJoin=c.lineCap='round';
  const fill=c.fill;
  let draws=0,writes=0;
  for(const key of ['fillStyle','strokeStyle','lineWidth']){
   const {get,set}=Object.getOwnPropertyDescriptor(Object.getPrototypeOf(c),key);
   Object.defineProperty(c,key,{get,set(value){writes++;set.call(this,value)}});
  }
  c.fill=function(...args){draws++;return fill.apply(this,args)};
  function sample(z,angle,direct){
   c.resetTransform();c.fillStyle='#86bd43';c.fillRect(0,0,224,224);
   c.setTransform(z,0,0,z,112.31,111.57);
   const color=grad(-36,69,'#fffac7','#e4de81','#e4de81','#683950');
   draws=writes=0;
   if(direct)petalRing(9,()=>{
    path('M0 1 Q-30 -35 0 -47 Q30 -33 0 1Z',color,'#493149',2.6);
    fillstroke(ellipsePath(0,-34,4,7),'#ffffff70');
   },angle);
   else{bloomPetals(color,'#493149',angle);bloomHighlights(angle)}
   return {draws,writes,data:c.getImageData(0,0,224,224).data};
  }
  try{
   return [.64,.903,1.28,2].map((z,i)=>{
    const a=sample(z,i*.71,true),b=sample(z,i*.71,false);
    let sum=0,large=0;
    for(let j=0;j<a.data.length;j++){
     const d=abs(a.data[j]-b.data[j]);sum+=d;if(d>32)large++;
    }
    return {z,saved:a.draws-b.draws,penSaved:a.writes-b.writes,mean:sum/a.data.length,large:large/a.data.length};
   });
  }finally{c=main}
 }
 function dandelionWork(){
  // Track actual fills of the same three paths in two different poses.
  const fill=screenCtx.fill,parts=cultivarParts,uses={face:0,cheeks:0,orb:0};
  screenCtx.fill=function(...args){
   for(const key of Object.keys(uses))if(args[0]===parts[key])uses[key]++;
   return fill.apply(this,args);
  };
  function sample(fn){
   cultivarFace=fn;ellipses=0;
   drawPlant(38,100,100,1,.73,0,1,true);
   drawPlant(38,160,147,.8,.87,.7,1,true);
   return ellipses;
  }
  try{
   return {cached:sample(drawFace),direct:sample(directFace),uses};
  }finally{
   delete screenCtx.fill;cultivarFace=drawFace;
  }
 }
 function flowerWork(){
  const save=screenCtx.save;
  let saves=0,fills=0;
  screenCtx.save=function(){saves++;save.call(this)};
  grad=(y,h,...colors)=>{
   if(y===-43&&h===31||y===-42&&h===35)fills++;
   return gradient(y,h,...colors);
  };
  function sample(){
   saves=fills=0;
   for(const t of [0,5,38])drawPlant(t,100,100,1,.73,0,1,true);
   return {saves,fills};
  }
  try{
   const shared=sample();
   if(ring)petalRing=separatePetals;
   return {shared,separate:sample()};
  }finally{
   if(ring)petalRing=ring;
   delete screenCtx.save;grad=gradient;
  }
 }
 let builds=0,creates=0,ellipses=0;
 const ellipse=screenCtx.ellipse;
 screenCtx.ellipse=function(...args){ellipses++;return ellipse.apply(this,args)};
 function separateEyes(x,y,z,blink,angry){
  at(x,y,z);
  for(const d of [-1,1]){
   if(blink)line(9*d-3,0,9*d+3,0,'#39241e',2.8);
   else{
    oval(9*d,0,3.6,5.4,'#372126');disk(9*d-1,-2.3,1.52,'#fff');
    if(angry)line(5*d,-3,12*d,-7,'#372126',2.7);
   }
   oval(15*d,5,4.3,2.4,'#ff826695');
  }
  end();
 }
 baseLeaves=()=>{builds++;leaves()};
 const create=screenCtx.createLinearGradient;
 screenCtx.createLinearGradient=function(...args){creates++;return create.apply(this,args)};
 function uncached(y,h,...colors){
  const g=c.createLinearGradient(0,y,0,y+h);
  colors.forEach((color,i)=>g.addColorStop(i/(colors.length-1),color));
  return g
 }
 function draw(direct){
  drawSpriteShadow=direct?({x,y})=>shadow(x,y+36,40,10):cachedShadow;
  drawPlantBed=direct?()=>false:bed;
  grad=direct?uncached:gradient;
  eyes=direct?separateEyes:face;
  cultivarFace=direct?directFace:drawFace;
  bloomPetals=direct?originalPetals:petals;
  if(ring)petalRing=direct?separatePetals:ring;
  builds=creates=ellipses=0;
  drawBase();world();drawGarden(null);drawFoes();end();
  eyes=face;cultivarFace=drawFace;bloomPetals=petals;if(ring)petalRing=ring;
  return {builds,creates,ellipses};
 }
 function pixels(){
  const m=worldPoint({x:0,y:0});
  return game.plants.map(p=>screenCtx.getImageData(
   floor(ox+(p.x-54-m.x)*scale),floor(oy+(p.y-58-m.y)*scale),
   Math.ceil(108*scale),Math.ceil(116*scale)).data);
 }
 function compare(label){
  const cold=draw(false),warm=draw(false),a=pixels();
  const vector=draw(true),b=pixels();
  const errors=a.map((data,j)=>{
   let sum=0,large=0;
   for(let i=0;i<data.length;i++){
    const d=abs(data[i]-b[j][i]);
    sum+=d;if(d>32)large++;
   }
   return {mean:sum/data.length,large:large/data.length};
  });
  return {label,cold,warm,vector,maxMean:max(...errors.map(e=>e.mean)),maxLarge:max(...errors.map(e=>e.large))};
 }
 window.inspectPlants=left=>{
  scheduleGardenFrame=()=>{};closePanel();inGarden=true;
  document.documentElement.style.setProperty('--safe-left',left+'px');
  Math.random=seeded(4419);reset(50,[0,1,2,3,5,6,7]);resize();
  game.phase='play';game.plants=[];game.foes=[];ambient=.85;
  for(let row=0;row<ROWS;row++){
   for(let col=0;col<COLS;col++)put([0,1,2,5,3][col%5],row,col,false);
   const e=spawn(row,row,midX(7));e.slow=row%2;e.flash=.25;
  }
  const sprites=samples();
  const live=compare('illustrated');
  // Exercise the entire original cache matrix with missing resources too.
  unitImage=()=>null;
  plantBeds=null;
  const results=[compare('full')];
  // Same square, new resident. Keep kicks, shields and damaged artwork live.
  for(let i=0;i<game.plants.length;i++){
   const p=game.plants[i];p.t=(i+13)%seeds.length;
   p.hp=seeds[p.t].hp*.4;p.kick=.7;p.shield=i%2;
  }
  ambient=2.5;results.push(compare('replant'));
  for(const [i,p] of game.plants.entries()){
   if(i%3===0)p.flash=.19;
   if(i%3===1)p.age=.12;
   if(i%3===2)p.x+=1.25;
  }
  results.push(compare('motion'));
  grad=gradient;drawPlantBed=bed;drawSpriteShadow=cachedShadow;
  const flowers=flowerWork();
  flowers.dandelion=dandelionWork();flowers.bloom=bloomWork();
  unitImage=getImage;
  return {results,flowers,sprites,live,slots:plantBeds.slots.filter(Boolean).length,
   bytes:plantBeds.tile.width*plantBeds.tile.height*4,colors:palette.size};
 };
}
fs.writeFileSync(file,html.replace(marker,()=>'('+fixture.toString()+')();'+marker));
async function run(){
 const browser=await require('playwright')[engine].launch(engine==='chromium'?{channel:'msedge'}:{});
 const errors=[],runs=[];
 try{
  for(const dpr of [1.25,2]){
   const page=await browser.newPage({deviceScaleFactor:dpr});
   page.on('pageerror',e=>errors.push(e.message));
   await page.goto(pathToFileURL(file).href);
   await page.waitForFunction(()=>window.plantsReady?.());
   for(const [width,height,left] of [[844,390,47.5],[390,844,0],[720,710,0],[1440,864,0],[844,390,0]]){
    await page.setViewportSize({width,height});
    const data=await page.evaluate(left=>inspectPlants(left),left);
    runs.push({width,height,left,dpr,...data});
   }
   await page.close();
  }
  assert.deepEqual(errors,[]);
  const all=runs.flatMap(r=>r.results);
  console.log(engine,'plants',all.length*45,'maxMean',Math.max(...all.map(e=>e.maxMean)),
   'maxLarge',Math.max(...all.map(e=>e.maxLarge)),runs[0].results[0]);
  for(const r of runs){
   const [full,replant,motion]=r.results;
   assert.equal(r.sprites.length,8);
   for(const sample of r.sprites)assert.ok(sample.coverage>400&&sample.changed>200&&sample.motion>30,JSON.stringify(sample));
   assert.ok(r.live.maxMean<1&&r.live.maxLarge<.01,'illustrated beds differ from direct paint');
   assert.ok(r.live.vector.ellipses-r.live.warm.ellipses>=90,'expected two cached ellipses for each plant');
   for(const ring of r.flowers.bloom)assert.ok(ring.saved===8&&ring.penSaved===32&&ring.mean<.15&&ring.large<.001,JSON.stringify(ring));
   const {shared,separate}=r.flowers;
   assert.equal(shared.fills,2,'one gradient per ring, including rotated petals');
   assert.equal(separate.saves-shared.saves,21,'one save per ring, including rotating dandelions');
   const {cached,direct,uses}=r.flowers.dandelion;
   assert.equal(direct-cached,8,'each dandelion should skip four ellipse draws');
   assert.deepEqual(uses,{face:2,cheeks:2,orb:2},'reuse the same three outlines between poses');
   assert.equal(r.slots,45);assert.ok(r.colors<=192);
   assert.equal(full.cold.builds,45);assert.equal(full.warm.builds,0);
   assert.equal(full.warm.creates,0);assert.ok(full.vector.creates>100);
   assert.ok(full.vector.ellipses-full.warm.ellipses>=45*2+40*6,'plant faces still repeat individual ellipses');
   assert.equal(replant.warm.builds,0);assert.equal(motion.warm.builds,45);
   for(const e of r.results)assert.ok(e.maxMean<1&&e.maxLarge<.01,e.label+' differs from direct paint');
  }
 }finally{
  await browser.close();
  fs.writeFileSync(path.join(out,'plants.json'),JSON.stringify({engine,sha256:createHash('sha256').update(html).digest('hex'),runs,errors},null,2));
 }
}
run().catch(e=>{console.error(e);process.exitCode=1});
