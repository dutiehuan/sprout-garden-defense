// node tests/foe-render.cjs chromium|webkit .build/dir reference.html current.html
// Compare the same walk, bite and status poses. Read pixels outside timing runs.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto'),{pathToFileURL}=require('node:url');
const root=path.resolve(__dirname,'..'),[engine,dir,previous,current]=process.argv.slice(2);
const out=path.resolve(dir),marker='reset(profile.last,profile.deck);';
assert.ok(['chromium','webkit'].includes(engine)&&out.startsWith(path.join(root,'.build')+path.sep));
fs.mkdirSync(out,{recursive:true});
const [before,after]=[previous,current].map(f=>fs.readFileSync(f,'utf8'));
const hash=s=>createHash('sha256').update(s).digest('hex');
// Bind the old drawing chain together, down to the original hat rays.
function originalFunction(name){
 const i=before.indexOf('function '+name+'('),j=before.indexOf('\nfunction ',i);
 assert.ok(i>=0&&j>i,name);
 const code=before.slice(i,before.lastIndexOf('}',j)+1);
 new (require('node:vm').Script)(code);
 return code;
}
const prior=['spiritHat','vectorFoe','foeArt'].map(originalFunction).join('\n');
// Keep the reference in each horn's local coordinates. Its -14 translation
// and -14 gradient origin give the merged path's -28 gradient origin.
const separate=prior.replace(/fillstroke\(parts\.horns,[^;]+;\s*fillstroke\(parts\.ears,[^;]+;/, `
 for(const side of [-1,1]){
  at(side*29,-14,side,0,1);
  path('M-6 5 Q5 4 11 -15 Q20 -4 8 11Z',grad(-14,26,'#fff0af','#feaf51','#bf6437'),ink,3);
  path('M-9 -8 Q-25 -17 -18 -30 Q-12 -20 -3 -20Z',mid,ink,2.8);
  end();
 }`);
const merged=prior.includes('fillstroke(parts.horns,');
assert.equal(merged,prior!==separate,'unmerged drawing reference');
const reference=code=>'(()=>{'+code+'\nreturn foeArt})()';
assert.equal(after.split(marker).length,2);

function fixture(original,unmerged){
 const getImage=unitImage;
 window.foesReady=()=>Object.values(foeIllustrations).every(name=>getImage(name));
 window.inspectFoes=()=>{
  scheduleGardenFrame=()=>{};closePanel();Math.random=seeded(177);
  const main=c,tile=document.createElement('canvas'),edge=192;
  tile.width=tile.height=edge;
  c=tile.getContext('2d',{alpha:false,willReadFrequently:true});
  c.lineCap=c.lineJoin='round';
  let calls=0,strokes=0,iceStrokes=0;
  const stroke=c.stroke;
  c.stroke=function(...args){strokes++;
   if(this.strokeStyle==='#1973b4'||this.strokeStyle==='#e4ffff')iceStrokes++;
   return stroke.apply(this,args)};
  const ellipse=c.ellipse;
  c.ellipse=function(...args){calls++;return ellipse.apply(this,args)};
  function paint(fn,e,tm,zoom,preview){
   c.resetTransform();c.fillStyle='#99bc54';c.fillRect(0,0,edge,edge);
   c.setTransform(zoom,0,0,zoom,edge/2-e.x*zoom,edge/2+14-midY(e.row)*zoom);
   calls=strokes=iceStrokes=0;fn(e,tm,preview);
   return {calls,strokes,iceStrokes,pixels:c.getImageData(0,0,edge,edge).data};
  }
  const results=[];
  try{
   for(const {id} of foeStats){
    const e=spawn(id%5,id,midX(4)+.37);
    for(const [pose,zoom] of [['walk',.68],['blink',1.1],['bite',1.04],['frozen',.93],['preview',.8]]){
     const tm=pose==='blink'?0:1.23;
     Object.assign(e,{seed:0,stride:id*.33,cycle:4.1,bite:.58,biting:pose==='bite',
      slow:pose==='frozen'?2:0,freeze:pose==='frozen'?1:0,hp:pose==='bite'?e.maxHp*.4:e.maxHp,
      flash:pose==='frozen'?.08:0,mark:pose==='frozen'?1:0});
     unitImage=()=>null;
     const a=paint(unmerged,e,tm,zoom,pose==='preview'),b=paint(foeArt,e,tm,zoom,pose==='preview');
     unitImage=getImage;
     const ref=paint(original,e,tm,zoom,pose==='preview'),live=paint(foeArt,e,tm,zoom,pose==='preview');
     let sum=0,large=0,changed=0,liveSum=0,liveLarge=0;
     for(let i=0;i<a.pixels.length;i++){
      if(abs(live.pixels[i]-b.pixels[i])>32)changed++;
      const diff=abs(live.pixels[i]-ref.pixels[i]);liveSum+=diff;if(diff>32)liveLarge++;
      const delta=abs(a.pixels[i]-b.pixels[i]);sum+=delta;if(delta>32)large++;
     }
     results.push({id,pose,changed,unmergedStrokes:a.strokes,vectorAfter:b.strokes,world:foeStats[id].world,iceStrokes:live.iceStrokes,strokes:live.strokes,priorStrokes:ref.strokes,liveMean:liveSum/a.pixels.length,liveLarge:liveLarge/a.pixels.length,mean:sum/a.pixels.length,large:large/a.pixels.length,before:a.calls,after:b.calls});
    }
   }
  }finally{unitImage=getImage;c=main}
  return results;
 };
}
async function run(){
 const file=path.join(out,'foes.html');
 fs.writeFileSync(file,after.replace(marker,()=>'('+fixture.toString()+')('+reference(prior)+','+reference(separate)+');'+marker));
 const browser=await require('playwright')[engine].launch(engine==='chromium'?{channel:'msedge'}:{});
 const errors=[];
 try{
  const page=await browser.newPage();
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(pathToFileURL(file).href);
  assert.deepEqual(errors,[]);
  await page.waitForFunction(()=>window.foesReady?.());
  const results=await page.evaluate(()=>inspectFoes());
  fs.writeFileSync(path.join(out,'foes.json'),JSON.stringify({engine,previous:hash(before),sha256:hash(after),errors,results},null,2));
  assert.deepEqual(errors,[]);assert.equal(results.length,250);
  console.log(engine,results.length,'poses, max mean',Math.max(...results.map(v=>v.mean)),
   'max large fraction',Math.max(...results.map(v=>v.large)),'base walk ellipses',results[0].before,results[0].after);
  for(const r of results){
   if([0,1,2,3,5,7,9,14].includes(r.id))assert.ok(r.changed>300,'missing sprite '+JSON.stringify(r));
   else assert.equal(r.changed,0,'unmatched character changed '+JSON.stringify(r));
   assert.ok(r.mean<.15&&r.large<.001,'pose changed '+JSON.stringify(r));
   assert.ok(r.liveMean<.15&&r.liveLarge<.001,'sprite pose changed '+JSON.stringify(r));
   // With sprites disabled every character uses the paired outlines.
   // With sprites enabled only vector characters have horns and ears.
   const saved=r.unmergedStrokes-r.vectorAfter;
   assert.equal(saved,2,'two paired strokes against unmerged reference '+r.id+' '+r.pose);
   assert.equal(r.priorStrokes-r.strokes,r.changed||merged?0:saved,'live strokes '+r.id+' '+r.pose);
   if(r.pose==='frozen')assert.equal(r.iceStrokes,2,'ice needs one outline and one core stroke');
   if(!r.id&&r.pose!=='frozen')assert.equal(r.after,0,'plain enemies should reuse both shadow outlines');
  }
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1});

