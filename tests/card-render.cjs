// Compare actual slot pixels with the same game drawing directly to the screen.
// node tests/card-render.cjs chromium|webkit [entry.html] [output-dir]
'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict'),path=require('node:path');
const {createHash}=require('node:crypto'),{pathToFileURL}=require('node:url');
const root=path.resolve(__dirname,'..'),engine=process.argv[2]||'chromium';
const html=fs.readFileSync(process.argv[3]||path.join(root,'萌芽保卫战.html'),'utf8');
const out=path.resolve(process.argv[4]||path.join(root,'.build/cards-'+engine));
assert.ok(['chromium','webkit'].includes(engine)&&out.startsWith(path.join(root,'.build')+path.sep));
fs.mkdirSync(out,{recursive:true});
const entry=path.join(out,'cards.html'),start='reset(profile.last,profile.deck);',branch='if(sel||hot){';
for(const mark of [start,branch])assert.equal(html.split(mark).length,2);
function probe(){
 window.compareCards=left=>{
  document.documentElement.style.setProperty('--safe-left',left+'px');
  panel='';inGarden=true;resize();
  const rows=[];
  // Inspect a copy of the output, never the live screen or the card source.
  // A readback from the live surface can change how later glyphs rasterize.
  const sample=document.createElement('canvas');
  sample.width=view.width;sample.height=view.height;
  const cpu=sample.getContext('2d',{willReadFrequently:true});
  let textCalls=0;
  const fillText=screenCtx.fillText;
  screenCtx.fillText=function(...args){textCalls++;return fillText.apply(this,args)};
  function inspect(step){
   function paint(direct){
    window.directCards=direct;
    drawBase();
    for(let j=0;j<SLOT_COUNT;j++)drawCard(game.deck[j],cardRect(j),j);
   }
   const before=cardFaces.slice(),states=before.map(f=>f.poor);
   textCalls=0;paint(false);
   const reuse=cardFaces.filter((f,i)=>f===before[i]).length;
   const flips=cardFaces.filter((f,i)=>f===before[i]&&f.poor!==states[i]).length;
   const bytes=cardFaces.reduce((n,f)=>n+4*(f.prices?.width||0)*(f.prices?.height||0),0);
   const live=textCalls;
   const cached=pixels();
   textCalls=0;paint(true);
   const direct=textCalls;
   const reference=pixels();
   rows.push({step,live,direct,reuse,flips,bytes,errors:cached.map((data,i)=>{
    let delta=0,large=0;
    for(let j=0;j<data.length;j++){
     const diff=abs(data[j]-reference[i][j]);
     delta+=diff;if(diff>32)large++;
    }
    return {mean:delta/data.length,large:large/data.length};
   })});
  }
  function pixels(){
   cpu.drawImage(view,0,0);
   return game.deck.map((id,j)=>{
    const [x,y,w,h]=cardRect(j);
    return cpu.getImageData(floor(ox+(x-5)*scale),floor(oy+(y-5)*scale),
     Math.ceil((w+15)*scale),Math.ceil((h+10)*scale)).data;
   });
  }
  game.pick=null;hover='';game.cd.fill(0);game.gold=500;
  for(let k=0;k<seeds.length;k+=SLOT_COUNT){
   game.deck=Array.from({length:SLOT_COUNT},(_,j)=>(j+k)%seeds.length);
   inspect('deck-'+k);
  }
  inspect('reuse');
  for(let n=0;n<10;n++){
   game.gold=n%2?9999:0;
   inspect('flip-'+n);
  }
  game.gold=seeds[game.deck[0]].cost-1;inspect('short-by-one');
  game.gold++;inspect('exact-price');
  game.gold=0;inspect('poor');
  for(const id of game.deck)game.cd[id]=seeds[id].cd*.65;
  inspect('cooldown');
  game.gold=500;game.pick=game.deck[2];hover='card5';inspect('selected');
  game.cd.fill(0);game.pick=null;hover='';inspect('restored');
  // Mask only the live affordability shade. For every threshold compare
  // all RGBA channels, including all the other slots, against the last
  // frame. A changed price must stay inside its small immutable strip.
  const audit={transitions:0,changed:0,outside:0,unexpected:0,writes:0,drift:0};
  if(scale>=.5){
   window.directCards=false;window.pricesOnly=true;
   game.deck=[0,1,2,3,38,4,5];
   function paintBank(gold){
    game.gold=gold;drawBase();
    game.deck.forEach((id,j)=>drawCard(id,cardRect(j),j));
    return pixels();
   }
   const initial=paintBank(9999),faces=cardFaces.slice();
   const sources=faces.flatMap(f=>[f.tile,f.prices]);
   const proto=CanvasRenderingContext2D.prototype,originals={};
   let prior=initial;
   for(const name of ['drawImage','fillText','clearRect']){
    const fn=originals[name]=proto[name];
    proto[name]=function(...args){
     if(sources.includes(this.canvas))audit.writes++;
     return fn.apply(this,args);
    };
   }
   try{
    for(const value of [99,100,99,100,100,0,175,0,49,50,75,100,150,175,9999]){
     const before=game.gold,next=paintBank(value);
     for(const [j,f] of faces.entries()){
      const [x,y,w]=cardRect(j),stride=Math.ceil((w+15)*scale);
      const left=f.left+f.x-floor(ox+(x-5)*scale),top=f.top+f.y-floor(oy+(y-5)*scale);
      const cost=seeds[f.id].cost,flip=(value<cost)!==(before<cost);
      if(f!==cardFaces[j]||f.poor!==(value<cost)||f.tile!==sources[2*j]||f.prices!==sources[2*j+1])
       throw Error('card or strip replaced at '+value+' in slot '+j);
      let changed=false;
      for(let k=0;k<next[j].length;k++){
       if(value>=175&&next[j][k]!==initial[j][k])audit.drift++;
       if(next[j][k]===prior[j][k])continue;
       changed=true;
       const n=k>>2,u=n%stride-left,v=floor(n/stride)-top;
       if(u<0||u>=f.prices.width||v<0||v>=f.prices.height)audit.outside++;
      }
      if(flip)audit.transitions++;
      if(changed)audit.changed++;
      if(changed!==flip)audit.unexpected++;
     }
     prior=next;
    }
   }finally{
    Object.assign(proto,originals);window.pricesOnly=false;
   }
  }
  delete screenCtx.fillText;
  return {scale,layout:tall?'tall':vertical?'square':'wide',left,slots:cardFaces.length,rows,audit};
 };
}
fs.writeFileSync(entry,html.replace(branch,'if(window.directCards||sel||hot){')
 .replace('if(poor&&!cd)box(', 'if(!window.pricesOnly&&poor&&!cd)box(')
 .replace(start,()=>'('+probe.toString()+')();'+start));
async function run(){
 const browser=await require('playwright')[engine].launch(engine==='chromium'?{channel:'msedge'}:{});
 const report={engine,sha256:createHash('sha256').update(html).digest('hex'),runs:[],errors:[]};
 try{
  for(const deviceScaleFactor of [1,1.25,2]){
   const page=await browser.newPage({deviceScaleFactor});
   page.on('pageerror',e=>report.errors.push(e.message));
   await page.goto(pathToFileURL(entry).href);
   for(const [width,height,left] of [[320,480,0],[480,320,23],[844,390,47.5],[390,844,0],[720,710,0],[844,390,0]]){
    await page.setViewportSize({width,height});
    const result=await page.evaluate(left=>window.compareCards(left),left);
    report.runs.push({width,height,deviceScaleFactor,...result});
   }
   await page.close();
  }
  for(const {rows,scale} of report.runs)for(const {step,live,direct,reuse,flips,bytes} of rows){
   if(step.startsWith('flip-')||step==='reuse'){
    assert.equal(reuse,7,step+' must retain every slot');
    assert.equal(flips,step==='reuse'||scale<.5?0:7,step+' changed strips');
    assert.equal(bytes>0,scale>=.5,step+' strip allocation');
   }
   const moving=step==='selected'?2:0;
   const timers=['selected','cooldown'].includes(step)?7:0;
   assert.equal(direct,14+timers,step+' reference');
   assert.equal(live,scale<.5?direct:moving*2+timers,step+' uncached text');
  }
  const checks=report.runs.filter(r=>r.scale>=.5);
  assert.ok(checks.length>=9);
  for(const {audit} of checks){
   assert.equal(audit.transitions,32);
   assert.equal(audit.changed,audit.transitions);
   for(const key of ['unexpected','outside','writes','drift'])assert.equal(audit[key],0,key);
  }
  console.log(engine,'isolated price transitions',checks.reduce((n,r)=>n+r.audit.transitions,0));
  const errors=report.runs.flatMap(r=>r.rows.flatMap(row=>row.errors));
  report.summary={cards:errors.length,maxMean:Math.max(...errors.map(e=>e.mean)),maxLarge:Math.max(...errors.map(e=>e.large))};
  console.log(engine,report.summary);
  assert.deepEqual(report.errors,[]);
  assert.ok(report.runs.every(r=>r.slots===7));
  assert.deepEqual(report.runs.map(r=>r.layout),Array(3).fill(['tall','wide','wide','tall','square','wide']).flat());
  // Allow ordinary rounding at antialiased edges of a composited canvas.
  assert.ok(report.summary.maxMean<1&&report.summary.maxLarge<.01,'card pixels differ from direct drawing');
 }finally{
  await browser.close();
  fs.writeFileSync(path.join(out,'cards.json'),JSON.stringify(report,null,2)+'\n');
 }
}
run().catch(e=>{console.error(e);process.exitCode=1});
