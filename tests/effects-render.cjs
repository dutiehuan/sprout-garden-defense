// node tests/effects-render.cjs chromium|webkit .build/dir entry.html
// Check overlays outside any timed run. The independent reference gives
// each spark its own local translation, rotation and inherited opacity.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto'),{pathToFileURL}=require('node:url');
const [engine,dir,source]=process.argv.slice(2),out=path.resolve(dir);
assert.ok(['chromium','webkit'].includes(engine)&&out.startsWith(path.resolve(__dirname,'../.build')+path.sep));
const html=fs.readFileSync(source,'utf8'),marker='reset(profile.last,profile.deck);';
assert.equal(html.split(marker).length,2);
function fixture(){
 window.checkBursts=()=>{
  scheduleGardenFrame=()=>{};closePanel();Math.random=seeded(942);
  game.shots=[];game.drops=[];game.fx=[];
  burst(8,-3,'#ffc658',64,1.25);
  effect('text',0,7,.83,{txt:'+25'});
  burst(-5,3,'#69cfff',48,.7);
  const canvas=document.createElement('canvas'),side=256;
  canvas.width=canvas.height=side;
  c=canvas.getContext('2d',{willReadFrequently:true});
  let saves=0,gradients=0,ellipses=0,opacityWrites=0,fillWrites=0;
  for(const key of ['globalAlpha','fillStyle']){
   const {get,set}=Object.getOwnPropertyDescriptor(Object.getPrototypeOf(c),key);
   Object.defineProperty(c,key,{get,set(v){
    if(key==='globalAlpha')opacityWrites++;else fillWrites++;
    set.call(this,v);
   }});
  }
  const ellipse=c.ellipse;
  c.ellipse=function(...args){ellipses++;return ellipse.apply(this,args)};
  const save=c.save,gradient=c.createLinearGradient;
  c.save=function(){saves++;save.call(this)};
  c.createLinearGradient=function(...args){gradients++;return gradient.apply(this,args)};
  function reference(){
   for(const f of game.fx){
    const q=1-f.life/f.dur,dt=q*f.dur;
    at(f.x,f.y);fade(min(1,(1-q)*2.5));
    if(f.kind==='spark'){
     at(f.vx*dt,f.vy*dt+175*dt*dt,1,dt*9);
     oval(0,0,f.r,f.r*.66,f.fill);end();
    }else label(f.txt,0,-q*58,27,'#fffa93','#84450e',4);
    end();
   }
  }
  function paint(fn,zoom,alpha){
   c.resetTransform();c.globalAlpha=1;c.fillStyle='#487140';c.fillRect(0,0,side,side);
   c.setTransform(zoom,0,0,zoom,128.37,128.53);c.globalAlpha=alpha;
   c.fillStyle='#6fc3ab';const before=[c.globalAlpha,c.fillStyle,...c.getTransform().toFloat64Array()];
   saves=opacityWrites=fillWrites=0;fn();
   const after=[c.globalAlpha,c.fillStyle,...c.getTransform().toFloat64Array()];
   // The original shot loop leaves the last body colour on the context.
   if(before.some((x,i)=>x!==after[i]&&!(fn===shots&&i===1)))throw Error('effect state leaked');
   return c.getImageData(0,0,side,side).data;
  }
  const rows=[];
  for(const zoom of [.64,.9,1.5,2])for(const alpha of [1,.43])for(const age of [0,.1,.18,.26,.36,.47]){
   for(const f of game.fx)f.life=max(.001,f.dur-age);
   const a=paint(reference,zoom,alpha),before=saves,oldOpacity=opacityWrites,oldFill=fillWrites,b=paint(drawFX,zoom,alpha);
   let sum=0,large=0;
   for(let i=0;i<a.length;i++){
    const delta=abs(a[i]-b[i]);sum+=delta;if(delta>32)large++;
   }
   rows.push({zoom,alpha,age,before,oldOpacity,oldFill,opacityWrites,fillWrites,after:saves,mean:sum/a.length,large:large/a.length});
  }
  game.fx=[];effect('boom',0,0,.53);game.fx[0].life=.33;
  gradients=0;drawFX();game.fx=[];
  const blastGradients=gradients;
  function shots(){
   for(const b of game.shots){
    if(b.t===1||b.t===2){
     const {x,y,ice}=b;
     // Independent world-space reference for the larger mobile silhouettes.
     const z=1.26;
     oval(x-14*z,y,22*z,6*z,ice?'#baf9ff88':'#eaff8180');
     disk(x,y,10*z,grad(y-10*z,20*z,'#fbffe4',ice?'#82efff':'#bbff58',ice?'#238ce9':'#59bd24'),ice?'#175f9c':'#306719',2.5*z);
     disk(x-3*z,y-3.5*z,3*z,'#fff');
     if(ice)star(x-10*z,y-5*z,5*z,'#fff',ambient*6);
     continue;
    }
    const color=seeds[b.t].color,z=1.18;
    oval(b.x-11*z,b.y,23*z,6*z,color+'95');
    disk(b.x,b.y,11*z,color,'#573044',2*z);star(b.x,b.y,9*z,'#fffad6',b.age*7);
   }
  }
  const volleys=[],mixed=[];
  for(const zoom of [.64,.9,1.5,2])for(const age of [0,.27,1.38]){
   ambient=age;
   for(const types of [[38,25,30,45,57],[1,2,38,2,1]]){
    game.shots=Array.from({length:32},(_,i)=>({t:types[i%5],ice:types[i%5]===2,x:(i%8-4)*11.25+age*3,y:floor(i/8)*19-24+age*.74,age:age+i/23}));
    const a=paint(shots,zoom,.85),before=saves;
    gradients=ellipses=0;
    const b=paint(drawFX,zoom,.85);
    let sum=0,large=0;
    for(let i=0;i<a.length;i++){
     const delta=abs(a[i]-b[i]);sum+=delta;if(delta>32)large++;
    }
    (types[0]===1?mixed:volleys).push({zoom,age,before,after:saves,ellipses,gradients,mean:sum/a.length,large:large/a.length});
   }
  }
  c=screenCtx;
  return {rows,gradients:blastGradients,volleys,mixed};
 };
}
async function run(){
 fs.mkdirSync(out,{recursive:true});
 const file=path.join(out,'effects.html');
 fs.writeFileSync(file,html.replace(marker,()=>'('+fixture.toString()+')();'+marker));
 const browser=await require('playwright')[engine].launch(engine==='chromium'?{channel:'msedge'}:{});
 try{
  const page=await browser.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(pathToFileURL(file).href);
  const {rows,gradients,volleys,mixed}=await page.evaluate(()=>checkBursts());
  const sha256=createHash('sha256').update(html).digest('hex');
  fs.writeFileSync(path.join(out,'effects.json'),JSON.stringify({engine,sha256,rows,gradients,volleys,mixed,errors},null,2));
  console.log(engine,rows.length,'poses, saves',rows[0].before,rows[0].after,'gradients',gradients,
   'max mean',Math.max(...rows.map(r=>r.mean)),'max large fraction',Math.max(...rows.map(r=>r.large)));
  assert.deepEqual(errors,[]);assert.equal(rows.length,48);
  for(const row of rows){
   assert.ok(row.mean<.05&&row.large<.0005,JSON.stringify(row));
   assert.ok(row.fillWrites<row.oldFill&&row.opacityWrites<=row.oldOpacity,'redundant spark state changes');
   if(!row.age)assert.equal(row.opacityWrites,1,'only the intervening text needs fade');
   assert.ok(row.after<=3,'at most one save per burst plus intervening text');
  }
  assert.equal(gradients,1,'share the local fill across the ten lobes of one blast');
  assert.equal(volleys.length,12);
  assert.equal(mixed.length,12);
  for(const row of mixed){
   assert.ok(row.mean<.05&&row.large<.0005,JSON.stringify(row));
   assert.equal(row.ellipses,0,'reuse the outlines of the pea and ice shots');
   assert.equal(row.gradients,2,'one gradient each for pea and ice');
   assert.equal(row.after,32,'one transform per shot, including rotating ice stars');
  }
  for(const row of volleys){
   assert.ok(row.mean<.05&&row.large<.0005,JSON.stringify(row));
   assert.equal(row.after,row.before,'one transform per rotating projectile');
   assert.equal(row.ellipses,0,'reuse projectile outlines');
  }
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1});
