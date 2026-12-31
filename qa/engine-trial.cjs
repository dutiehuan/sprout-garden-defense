// node qa/engine-trial.cjs .build/rc340/engines/final [frames=72] [rounds=3]
// Offline layer experiment. Extract npm phaser@4.3.0 and pixi.js@8.24.0
// package/dist/{phaser,pixi}.min.js under .build/rc340/engines, and
// kontra@10.0.2 package/kontra.min.js under .build/rc340/package.
// Never alters a release page. Byte deltas exclude the common test harness.
'use strict';
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto'),{gzipSync}=require('node:zlib'),{pathToFileURL}=require('node:url');
const root=path.resolve(__dirname,'..'),cache=path.join(root,'.build/rc340/engines');
const out=path.resolve(process.argv[2]),length=Number(process.argv[3]||72),rounds=Number(process.argv[4]||3);
assert.ok(out.startsWith(cache+path.sep)&&length>=2&&rounds>=1);
const manifest={
 canvas:null,
 kontra:['kontra','10.0.2','../package/kontra.min.js','e9bf6a3b29e8d25132cd971bfd129c0dce8dcca2a51527bb64273b95c389caf0'],
 pixi:['pixi.js','8.24.0','pixi.min.js','f049bd1ae2a586a7eb5c66ade02636149e02215f8c524d7863cdbbc5a17efbe1'],
 phaser:['phaser','4.3.0','phaser.min.js','6b0258dbe3caae278134e43b08d69820a9723ab1ae82c4ac365d9b839ad3131c']
};
const modes=['canvas','kontra','pixi-2d','phaser-2d','pixi-gl','phaser-gl'];
const hash=val=>createHash('sha256').update(val).digest('hex');
const source=fs.readFileSync(path.join(root,'.build/rc330-close/release/萌芽保卫战.html'),'utf8');
assert.equal(hash(source),'889e3ae0e2d7c3de40efd31484d0ad82007a457158203b5c4ec3af841c8be952');
process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.join(root,'.build/webkit-check/browsers');
const pw=require(require.resolve('playwright',{paths:[process.env.NODE_PATH||path.join(root,'.build/webkit-check/node_modules'),root]}));

// Executes in the existing page closure, after normal initialization and image decode.
function fixture(){
 window.runTrial=async function({mode,n}){
  const next=()=>new Promise(requestAnimationFrame);
  const make=(width,height)=>Object.assign(document.createElement('canvas'),{width,height});
  const gl2=!!make(1,1).getContext('webgl2'),gl1=!!make(1,1).getContext('webgl');
  scheduleGardenFrame=()=>{};
  closePanel();muted=true;inGarden=true;ambient=0;Math.random=seeded(7305);
  reset(50,[0,1,2,3,5,11,57]);resize();
  game.phase='play';game.ticket=1;game.foes=[];game.plants=[];game.drops=[];
  for(let i=0;i<25;i++){
   put([0,1,2,5,3][i/5|0],i%5,i/5|0,false).timer=8;
   spawn(i%5,10,midX(5)+(i/5|0)*(R-midX(5))/5);
  }
  const {width,height}=view,canvas=make(width,height);
  document.body.appendChild(canvas);
  const start=performance.now();
  const sheet=make(44,44),spark=make(12,12);
  sheet.getContext('2d').drawImage(clayImage('plant-sunflower'),0,0,44,44);
  const pen=spark.getContext('2d');
  pen.fillStyle='#ffde61';pen.beginPath();pen.arc(6,6,6,0,Math.PI*2);pen.fill();
  const textures=[sheet,spark],images=Array.from({length:242},(_,i)=>textures[+(i>=50)]);
  const gl=mode.endsWith('-gl');
  let nodes,draw,version='',backend='';
  const meta={gl1,gl2,width,height,protocol:location.protocol};
  window.trialStatus=meta;
  if(mode.startsWith('phaser')){
   version=Phaser.VERSION;
   const type=gl?Phaser.WEBGL:Phaser.CANVAS;
   const scene=await new Promise((resolve,reject)=>{
    const timeout=setTimeout(()=>reject(Error('No Phaser Scene.create in 5s')),5000);
    new Phaser.Game({type,width,height,canvas,transparent:true,banner:false,autoFocus:false,
     input:{keyboard:false,mouse:false,touch:false},audio:{noAudio:true},
     scene:{create(){clearTimeout(timeout);resolve(this)}}});
   });
   const ph=scene.game;
   ph.loop.stop();
   if(ph.renderer.type!==type)throw Error('Unexpected Phaser renderer');
   backend=gl?'webgl':'2d';
   textures.forEach((texture,i)=>scene.textures.addCanvas('tex'+i,texture));
   nodes=images.map((_,i)=>scene.add.sprite(0,0,'tex'+Number(i>=50)).setOrigin(0,0));
   draw=frame=>ph.step(frame*1000/60,1000/60);
  }else if(mode.startsWith('pixi')){
   version=PIXI.VERSION;
   const renderer=gl?new PIXI.WebGLRenderer():new PIXI.CanvasRenderer();
   await renderer.init({width,height,canvas,backgroundAlpha:0,antialias:false});
   const stage=new PIXI.Container();
   const tex=textures.map(texture=>PIXI.Texture.from(texture));
   nodes=images.map((_,i)=>stage.addChild(new PIXI.Sprite(tex[Number(i>=50)])));
   backend=gl?'webgl':'2d';
   draw=()=>renderer.render(stage);
  }else{
   const ctx=canvas.getContext('2d');
   backend='2d';
   if(mode==='kontra'){
    kontra.init(canvas);
    nodes=images.map(image=>kontra.Sprite({image,context:ctx}));
    const scene=kontra.Scene({id:'trial',context:ctx,objects:nodes,cullObjects:false});
    draw=()=>{ctx.clearRect(0,0,width,height);scene.render()};
   }else{
    nodes=images.map(image=>({image}));
    draw=()=>{
     ctx.clearRect(0,0,width,height);
     for(const o of nodes)ctx.drawImage(o.image,o.x,o.y);
    };
   }
  }
  canvas.style.cssText='position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:5';
  if(gl?!canvas.getContext('webgl2')&&!canvas.getContext('webgl'):!canvas.getContext('2d'))throw Error('Unexpected context');
  const frameStep=i=>{
   const begin=performance.now();
   tick(1/60);render();
   const layerStart=performance.now();
   for(let k=0;k<nodes.length;k++){
    const o=nodes[k],a=i*.063+k*2.39996;
    if(k<50){
     o.x=(width*.18+k%10*width*.069+8*Math.cos(a))|0;
     o.y=(height*.19+(k/10|0)*height*.14+10*Math.sin(a))|0;
    }else{
     const r=.075+((k*23+i)%67)/245;
     o.x=(width*(.5+r*Math.cos(a)))|0;
     o.y=(height*(.48+r*Math.sin(a)))|0;
    }
   }
   draw(i);
   const end=performance.now();
   return [begin,end-begin,end-layerStart];
  };
  frameStep(0);
  Object.assign(meta,{version,backend,initFirstMs:performance.now()-start});
  const pixels=()=>{
   const check=make(width,height).getContext('2d');
   check.drawImage(canvas,0,0);
   const data=check.getImageData(0,0,width,height).data;
   let opaque=0,particle=0,checksum=0;
   for(let i=0;i<data.length;i+=4)if(data[i+3]>200){
    opaque++;
    if(data[i]===255&&data[i+1]===222&&data[i+2]===97)particle++;
    checksum=(checksum+i*data[i])>>>0;
   }
   if(opaque<23000||particle<6000)throw Error('Incomplete sprite or particle render '+opaque+'/'+particle);
   return {opaque,particle,checksum};
  };
  meta.first=pixels();
  for(let i=1;i<=12;i++){await next();frameStep(i)}
  const frames=[];
  for(let i=0;i<n;i++){await next();frames.push(frameStep(i+13))}
  meta.last=pixels();
  if(meta.first.checksum===meta.last.checksum)throw Error('Static layer');
  const state=[game.time,game.plants.length,game.foes.map(o=>[o.hp,o.x]),game.ticket];
  return {...meta,state,frames};
 };
}
const bytes=html=>Buffer.byteLength(html);
const compressed=html=>gzipSync(html,{level:9}).length;
function prepare(key){
 const pkg=manifest[key],js=pkg?fs.readFileSync(path.join(cache,pkg[2]),'utf8'):'';
 if(pkg)assert.equal(hash(js),pkg[3]);
 assert.doesNotMatch(js,/<\/script/i);
 const html=js?source.replace('<script>',()=>'<script>\n'+js+'\n</script>\n<script>'):source;
 const where='reset(profile.last,profile.deck);home();resize();';
 assert.equal(html.split(where).length,2);
 const page=html.replace(where,()=>where+'\n('+fixture.toString()+')();');
 fs.writeFileSync(path.join(out,key+'.html'),page);
 return {package:pkg?.[0],version:pkg?.[1],sha256:pkg?.[3],jsBytes:bytes(js),
  htmlBytes:bytes(html),gzipBytes:compressed(html),htmlAdded:bytes(html)-bytes(source),
  gzipAdded:compressed(html)-compressed(source),probeSHA256:hash(page)};
}
function stats(arr){
 const values=arr.slice().sort((a,b)=>a-b);
 const q=p=>+values[Math.ceil(values.length*p)-1].toFixed(2);
 return {n:values.length,p50:q(.5),p95:q(.95),p99:q(.99),max:q(1)};
}
async function sample(kind,browser,mode,round){
 const page=await browser.newPage({viewport:{width:844,height:390},deviceScaleFactor:2,offline:true});
 const record={kind,browser:browser.version(),mode,round,errors:[],remote:[]};
 page.on('pageerror',e=>record.errors.push(e.message));
 page.on('request',r=>{if(/^https?:/.test(r.url()))record.remote.push(new URL(r.url()).hostname)});
 try{
  const file=path.join(out,mode.split('-')[0]+'.html');
  await page.goto(pathToFileURL(file).href);
  const {state,...result}=await page.evaluate(args=>window.runTrial(args),{mode,n:length});
  Object.assign(record,result,{state:hash(JSON.stringify(state))});
  assert.equal(result.protocol,'file:');
  assert.deepEqual([result.width,result.height],[1688,780]);
  if(result.version)assert.equal(result.version,manifest[mode.split('-')[0]][1]);
  assert.equal(result.frames.length,length);
  assert.deepEqual(record.errors,[]);
  assert.deepEqual(record.remote,[]);
  record.ok=true;
  if(!round)await page.screenshot({path:path.join(out,kind+'-'+mode+'.png')});
 }catch(error){
  record.ok=false;
  record.meta=await page.evaluate(()=>window.trialStatus).catch(()=>undefined);
  record.failure=error.message.split('\n')[0];
 }finally{await page.close()}
 return record;
}
async function main(){
 fs.mkdirSync(out);
 const report={reference:hash(source),script:hash(fs.readFileSync(__filename)),length,rounds,
  sizes:Object.fromEntries(Object.keys(manifest).map(key=>[key,prepare(key)])),runs:[],summary:{}};
 const save=()=>fs.writeFileSync(path.join(out,'results.json'),JSON.stringify(report,null,2));
 console.log(report.sizes);
 for(const kind of ['chromium','webkit']){
  const browser=await pw[kind].launch(kind==='chromium'?{channel:'msedge'}:{});
  try{
   for(let i=0;i<rounds;i++){
    const order=modes.map((_,j)=>modes[(j+2*i)%modes.length]);
    for(const mode of order){
     const r=await sample(kind,browser,mode,i);
     console.log(kind,i,mode,r.ok?r.first:r.failure);
     report.runs.push(r);
     save();
    }
   }
   const states=new Set();
   for(const mode of modes){
    const runs=report.runs.filter(r=>r.kind===kind&&r.mode===mode&&r.ok);
    const label=kind+'-'+mode;
    if(runs.length!==rounds){
     process.exitCode=1;
     report.summary[label]={ok:runs.length,attempts:rounds};continue;
    }
    runs.forEach(r=>states.add(r.state));
    report.summary[label]={initFirstMs:stats(runs.map(r=>r.initFirstMs)),
     frameMs:stats(runs.flatMap(r=>r.frames.map(f=>f[1]))),
     layerMs:stats(runs.flatMap(r=>r.frames.map(f=>f[2]))),
     callbackMs:stats(runs.flatMap(r=>r.frames.slice(1).map((f,i)=>f[0]-r.frames[i][0])))};
   }
   save();
   assert.equal(states.size,1,'Different end state for same fixture');
   for(const key of ['first','last'])for(const field of ['opaque','particle']){
    const values=report.runs.filter(r=>r.kind===kind&&r.ok).map(r=>r[key][field]);
    assert.ok(Math.min(...values)>=Math.max(...values)*.99,'Layer coverage differs by > 1%');
   }
  }finally{await browser.close()}
 }
}
main().catch(e=>{console.error(e);process.exitCode=1});
