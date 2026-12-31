// node tests/gait-render.cjs chromium|webkit page.html .build/dir
// Compare real advancing frames in the actor's local coordinates. A static
// translated sprite would have identical pixels and no alternating contacts.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto'),{pathToFileURL}=require('node:url');
const [kind,input,dir]=process.argv.slice(2),root=path.resolve(__dirname,'..'),out=path.resolve(dir);
assert.ok(['chromium','webkit'].includes(kind)&&out.startsWith(path.join(root,'.build')+path.sep));
const source=fs.readFileSync(input,'utf8'),marker='reset(profile.last,profile.deck);';
assert.equal(source.split(marker).length,2);
fs.mkdirSync(out,{recursive:true});
function fixture(){
 scheduleGardenFrame=()=>{};
 window.bossWalks=()=>{
  const root=document.createElement('main'),rows=[];
  root.className='people-defense-screen';
  root.dataset.players=4;
  document.body.appendChild(root);
  try{
   for(const {id,name} of foeStats.filter(f=>f.rank)){
    root.innerHTML=peopleArena(4,id);
    const zone=root.querySelector('.people-boss-zone');
    const patrol=zone.querySelector('.pa-patrol'),canvas=zone.querySelector('.pa-avatar');
    const motion=peopleBossMotion(zone),frames=[];
    const ctx=canvas.getContext('2d'),heart=zone.querySelector('.pa-pulse');
    const fx=peopleEffects(root,[...root.querySelectorAll('.people-player-zone')]);
    const effects=root.querySelector('.pd-effects').getContext('2d');
    const gradient=effects.createRadialGradient.bind(effects);
    let glow;
    effects.createRadialGradient=(x,y,...args)=>{glow=[x,y];return gradient(x,y,...args)};
    fx.resize();
    let last;
    // Sample both legs at the same intervals on the return trip. Spanning
    // an entire stride in one sample would hide the alternating contacts.
    for(const time of [0,.12,.24,.36,.36,1.6,2.84,2.96,3.08,3.2]){
     motion.move(time);
     const x=patrol.getBoundingClientRect().left;
     // Sample just the drawn feet in local space, ignoring CSS movement.
     const rgba=ctx.getImageData(62,308,268,65).data;
     let changed=0,lit=0;
     for(let j=3;j<rgba.length;j+=4){
      if(rgba[j]>128)lit++;
      if(last&&Math.abs(last[j]-rgba[j])>32)changed++;
     }
     // Compare each crystal against the actual burst, including the recoil.
     fx.step(1);
     fx.react({kind:'hit',player:1,damage:92},.07);
     glow=null;fx.paint();
     const b=heart.getBoundingClientRect(),a=canvas.getBoundingClientRect();
     const cx=b.x+b.width/2,cy=b.y+b.height/2;
     const pixel=ctx.getImageData(Math.floor((cx-a.x)*canvas.width/a.width),Math.floor((cy-a.y)*canvas.height/a.height),1,1).data;
     frames.push({time,x,lit,changed,facing:-Math.sign(ctx.getTransform().a),
      crystalAlpha:pixel[3],hitError:glow?Math.hypot(glow[0]-cx,glow[1]-cy):Infinity});
     last=rgba;
    }
    // Exclude the breathing pose and recoil. During a short interval at the
    // middle of each pass the stance boot must cancel the patrol movement.
    const fill=fillstroke,outline=path,steps=[];
    const stage=zone.querySelector('.people-boss-stage');
    let feet;
    const contact=()=>{
     const m=ctx.getTransform();
     feet.push([patrol.getBoundingClientRect().left+m.e*stage.clientHeight*295/300/canvas.width,m.f]);
    };
    fillstroke=(p,...args)=>{if(p===foeParts?.foot)contact();fill(p,...args)};
    path=(d,...args)=>{if(d===bootOutline)contact();outline(d,...args)};
    try{
     for(const t of [0,.01,3.2,3.21]){
      feet=[];motion.move(t);steps.push(feet);
     }
    }finally{fillstroke=fill;path=outline}
    rows.push({id,name,frames,steps});
   }
  }finally{root.remove()}
  return rows;
 };
 window.walks=()=>{
  closePanel();muted=true;inGarden=true;reset(1);game.phase='play';game.plants=[];
  Math.random=seeded(44);
  const main=c,tile=document.createElement('canvas'),sheet=document.createElement('canvas');
  const size=152,base=89,marks=[0,8,16,24,32,40];
  tile.width=tile.height=size;sheet.width=2*marks.length*size;sheet.height=26*size;
  const board=sheet.getContext('2d');
  c=tile.getContext('2d',{willReadFrequently:true});c.lineCap=c.lineJoin='round';
  const results=[];
  try{
   for(let i=0;i<52;i++){
    const id=i<50?i:i-49;
    game.foes=[];
    const e=spawn(2,id,midX(6));e.stride=0;
    if(i>=50)e.hp=120;
    const start=e.x,y=midY(e.row),frames=[];
    let last;
    for(const mark of marks){
     for(let tick=0;tick<60&&start-e.x<mark-1e-7;tick++)battleStep(1/60);
     c.resetTransform();c.fillStyle='#79b851';c.fillRect(0,0,size,size);
     c.translate(size/2-e.x,base-y);
     // Record the two sole positions during the actual paint.
     const contacts=[],paint=fillstroke,outline=path,draw=c.drawImage;
     let body;
     function torso(art){
      const m=c.getTransform();
      body={art,rotation:Math.atan2(-m.c,m.d)};
     }
     function contact(){
      const m=c.getTransform();
      contacts.push([m.e-size/2,m.f-base]);
     }
     fillstroke=(p,...args)=>{
      if(p===foeParts?.foot)contact();
      if(p===foeParts?.mask)torso('vector');
      paint(p,...args);
     };
     path=(d,...args)=>{if(d===bootOutline)contact();outline(d,...args)};
     c.drawImage=(image,...args)=>{
      if(image.dataset?.clay?.startsWith('zombie-')){
       torso(image.dataset.clay);
       body.cropped=args.length===8&&args[3]>0&&args[3]<(image.naturalHeight||image.height);
      }
      draw.call(c,image,...args);
     };
     try{foeArt(e,1)}finally{fillstroke=paint;path=outline;c.drawImage=draw}
     const pixels=c.getImageData(40,base+23,72,21).data;
     let changed=0;
     if(last)for(let j=0;j<pixels.length;j+=4){
      if(max(...[0,1,2].map(k=>abs(pixels[j+k]-last[j+k])))>30)changed++;
     }
     const col=(i%2)*marks.length+frames.length,row=floor(i/2);
     board.drawImage(tile,col*size,row*size);
     board.fillStyle='#17271b';board.fillText(id+' '+foeStats[id].name,col*size+3,row*size+12);
     frames.push({mark,moved:start-e.x,contacts,body,changed});
     last=pixels;
    }
    results.push({id,name:foeStats[id].name,unarmoured:i>=50,frames});
   }
  }finally{c=main}
  return {results,png:sheet.toDataURL().split(',')[1]};
 };
}
async function run(){
 const file=path.join(out,'probe.html');
 fs.writeFileSync(file,source.replace(marker,()=> '('+fixture.toString()+')();'+marker));
 const browser=await require('playwright')[kind].launch(kind==='chromium'?{channel:'msedge'}:{});
 try{
  const errors=[],page=await browser.newPage({viewport:{width:844,height:390},reducedMotion:'no-preference'});
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(pathToFileURL(file).href);
  assert.deepEqual(errors,[]);
  const {results,png}=await page.evaluate(()=>walks());
  const sha256=createHash('sha256').update(source).digest('hex');
  fs.writeFileSync(path.join(out,'gait.png'),Buffer.from(png,'base64'));
  const bosses=await page.evaluate(()=>bossWalks());
  fs.writeFileSync(path.join(out,'gait.json'),JSON.stringify({kind,sha256,results,bosses,errors},null,2));
  assert.deepEqual(errors,[]);assert.equal(results.length,52);
  assert.equal(bosses.length,20);
  for(const {name,frames:f,steps} of bosses){
   assert.ok(f.every(row=>row.lit>150),name+' missing boots');
   assert.ok(f[5].x-f[0].x>30,name+' patrol');
   assert.ok(f.every(row=>row.crystalAlpha>200&&Number.isFinite(row.hitError)&&row.hitError<.25),name+' crystal hit');
   for(const j of [1,2,3,6,7,8,9])assert.equal(f[j].facing,Math.sign(f[j].x-f[j-1].x),name+' facing at '+f[j].time);
   for(let j=0;j<4;j++)assert.ok(Math.abs(f[j].x-f[9-j].x)<.2,name+' return position');
   for(const j of [1,2,3,7,8,9])assert.ok(f[j].changed>100,name+' gait '+j);
   assert.equal(f[4].x,f[3].x);assert.equal(f[4].changed,0,name+' frozen clock');
   assert.ok(steps.every(feet=>feet.length===2),name+' two moving boots');
   for(const j of [0,2]){
    const slip=steps[j].map(([x,y],i)=>Math.hypot(x-steps[j+1][i][0],y-steps[j+1][i][1]));
    assert.ok(Math.min(...slip)<.03&&Math.max(...slip)>1,name+' patrol foot slip '+slip);
   }
  }
  const art={0:'normal',1:'cone',2:'bucket',3:'runner',5:'dancer',7:'giant',9:'boss',14:'flag'};
  assert.deepEqual(results.map(r=>r.id),[...Array(50).keys(),1,2]);
  for(const {id,name,frames,unarmoured} of results){
   const key=art[unarmoured?0:id];
   assert.deepEqual(frames.map(f=>f.mark),[0,8,16,24,32,40]);
   for(const f of frames){
    assert.ok(Math.abs(f.moved-f.mark)<.7,name+' displacement');
    assert.equal(f.body?.art,key?'zombie-'+key:'vector',name+' actual torso');
    if(key)assert.ok(f.body.cropped,name+' static feet removed');
    assert.equal(f.contacts.length,2,name);
    if(f.mark)assert.ok(f.changed>45,name+' lower body pixels '+f.changed);
   }
   assert.ok(Math.abs(frames[0].body.rotation-frames[2].body.rotation)>.09,name+' torso swing');
   // Include the first planted foot of the next walk cycle.
   for(const i of [0,2,4]){
    const first=frames[i],next=frames[i+1],planted=i===2?0:1;
    assert.ok(next.contacts[1-planted][1]+6<next.contacts[planted][1],name+' alternate lifted foot');
    const [x,y]=first.contacts[planted],[X,Y]=next.contacts[planted];
    assert.ok(Math.abs(Y-y)<.01&&Math.abs(X-x-(next.moved-first.moved))<.01,name+' grounded at '+first.mark);
   }
  }
  console.log(kind,browser.version(),sha256,'50 walking enemies + 2 armour breaks, 312 frames, torso swing, alternating feet, planted contacts and 20 arena patrols pass');
 }finally{await browser.close()}
}
run().catch(error=>{console.error(error);process.exitCode=1});
