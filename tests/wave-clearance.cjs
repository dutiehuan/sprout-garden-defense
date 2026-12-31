// node tests/wave-clearance.cjs chromium|webkit [entry.html] [directory under .build]
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url'),{createHash}=require('node:crypto');
const root=path.resolve(__dirname,'..'),engine=process.argv[2]||'chromium';
const out=path.resolve(process.argv[4]||path.join(root,'.build/wave-clearance',engine));
assert.ok(['chromium','webkit'].includes(engine)&&out.startsWith(path.join(root,'.build')+path.sep));
fs.mkdirSync(out,{recursive:true});
const html=fs.readFileSync(process.argv[3]||path.join(root,'萌芽保卫战.html'),'utf8');
const marker='reset(profile.last,profile.deck);',file=path.join(out,'probe.html');
assert.equal(html.split(marker).length,2);
function fixture(){
 // Draw each layer into its own transparent surface at the current projection.
 // Measure real silhouettes, including the crown at the high point of a stride.
 function layer(draw){
  const tile=document.createElement('canvas'),main=c;
  tile.width=view.width;tile.height=view.height;
  try{
   c=tile.getContext('2d',{willReadFrequently:true});c.lineCap=c.lineJoin='round';
   c.setTransform(scale,0,0,scale,ox,oy);draw();
   return c.getImageData(0,0,tile.width,tile.height).data;
  }finally{c=main}
 }
 window.clearance=()=>{
  scheduleGardenFrame=()=>{};closePanel();inGarden=true;muted=true;reset(40);resize();
  const entry=game.queue.find(n=>n.row===0&&foeStats[n.type].rank==='final');
  Object.assign(game,{phase:'play',wave:4,kills:game.total-2,foes:[],plants:[],drops:[]});
  ambient=Math.PI/2;
  // Include the sun bank and shovel at either end of the first row, plus
  // the wave counter and its neighbours below the last row.
  for(const row of [0,4])for(const col of [0,2,4,6,8]){
   const e=spawn(row,entry.type,midX(col));e.seed=0;
  }
  const foes=layer(()=>{
   world();
   for(const stride of [-Math.PI/2,Math.PI/2]){
    for(const e of game.foes)e.stride=stride;
    drawFoes();
   }
   end();
  });
  // At the top of a first-row arc, the upper edge of the collection
  // radius must not activate the map, school or ultimate after a turn.
  for(let col=0;col<COLS;col++)addDrop(midX(col),midY(0),false);
  for(const d of game.drops)d.seed=0;
  for(let i=0;i<23;i++)plantStep(1/60,true);
  const touch=game.drops.map(d=>buttonAt({x:d.x-(vertical?224:0),y:d.y+fieldY()-40}));
  const suns=layer(()=>{world();drawFX(game.drops[6]);end()});
  const hits=[];
  for(const tip of [false,true]){
   game.pick=tip?11:null;
   const ui=layer(()=>{hud();waveUI()});
   let covered=0,body=0;
   for(let i=3;i<foes.length;i+=4)if(foes[i]>127){
    body++;if(ui[i]>127)covered++;
   }
   let sunCovered=0;
   for(let i=3;i<suns.length;i+=4)if(suns[i]>127&&ui[i]>127)sunCovered++;
   hits.push({tip,covered,body,sunCovered});
  }
  // The final row of grass ends before the wooden rim and its shadow.
  // Inspect the projected strip in both phases, including raised buttons.
  const rim=[];
  for(const [phase,hot] of [['ready','go'],['play','skill'],['play','atlas']]){
   game.phase=phase;hover=hot;game.pick=null;
   const ui=layer(()=>{hud();waveUI()});
   const left=Math.ceil(ox+(L-(vertical?224:0))*scale),right=Math.floor(ox+(R-(vertical?224:0))*scale);
   const top=Math.ceil(oy+(fieldY()+B)*scale),bottom=Math.floor(oy+(fieldY()+B+24)*scale);
   let pixels=0;
   for(let y=top;y<bottom;y++)for(let x=left;x<right;x++)if(ui[4*(y*view.width+x)+3]>32)pixels++;
   rim.push({phase,hot,pixels,area:(bottom-top)*(right-left)});
  }
  // A raised neighbour or a long plant tip must not draw into the wave slot.
  // Check the alpha of the HUD alone, including a border around the counter.
  const slot=[],[sx,sy,sw,sh]=waveRect();
  game.phase='play';tipLeft=0;game.pick=null;
  const status=layer(waveUI);
  for(const hot of ['skill','atlas','ultimate','school']){
   hover=hot;
   tip='第 1、2、3、4、5 行缺少火力，记得补防！';tipLeft=2;
   const neighbour=layer(hud);
   let changed=0,pixels=0;
   for(let y=Math.ceil(oy+(sy-2)*scale);y<Math.floor(oy+(sy+sh+2)*scale);y++){
    for(let x=Math.ceil(ox+(sx-2)*scale);x<Math.floor(ox+(sx+sw+2)*scale);x++){
     const i=4*(y*view.width+x);
     if(status[i+3])pixels++;
     if(neighbour[i+3])changed++;
    }
   }
   slot.push({hot,pixels,changed});
  }
  hover='';tipLeft=0;
  // Inspect the browser's actual glyph bounds, including the widest counter.
  // A panel-sized rectangle alone cannot detect text crossing the divider.
  const text=[],original=label,[wx,wy,ww,wh]=waveRect();
  const snapshot={wave:game.wave,kills:game.kills,total:game.total,banner:game.banner,
   warning:game.warning,time:game.time};
  label=function(...args){
   original(...args);
   const [value,x,y]=args,m=c.measureText(value),i=x<wx+ww/2?0:1;
   const gap=Math.min(x-m.actualBoundingBoxLeft-(wx+i*ww/2),wx+(i+1)*ww/2-x-m.actualBoundingBoxRight,
    y-m.actualBoundingBoxAscent-wy,wy+wh-y-m.actualBoundingBoxDescent);
   text.push({value,gap});
  };
  try{
   for(const [wave,banner,warning] of [[2,2,false],[3,0,false],[3,0,true],[4,0,false]]){
    Object.assign(game,{wave,banner,warning,kills:188,total:188,time:game.times[3]-(warning?4:43)});
    layer(waveUI);
   }
  }finally{label=original;Object.assign(game,snapshot)}
  // A cherry in the last row throws a bright ring well beyond the lawn.
  // Check the plate itself rather than inferring opacity from the HUD bounds.
  const blast=[];
  const {fx,drops,shots}=game;
  try{
   Object.assign(game,{fx:[],drops:[],shots:[]});
   effect('boom',midX(3),midY(4),.53);game.fx[0].life=.08;
   const light=layer(()=>{world();drawFX();end()});
   for(const [wave,banner,warning] of [[2,0,false],[3,1,false],[3,1,true],[4,0,true]]){
    Object.assign(game,{wave,banner,warning});
    const plate=layer(waveUI);
    let pixels=0,overlap=0,translucent=0;
    for(let y=Math.ceil(oy+(wy+wh*.2)*scale);y<Math.floor(oy+(wy+wh*.8)*scale);y++){
     for(let x=Math.ceil(ox+(wx+ww*.1)*scale);x<Math.floor(ox+(wx+ww*.9)*scale);x++){
      const i=4*(y*view.width+x)+3;
      pixels++;if(light[i]>16)overlap++;
      if(plate[i]!==255)translucent++;
     }
    }
    blast.push({wave,banner,warning,pixels,overlap,translucent});
   }
  }finally{Object.assign(game,snapshot,{fx,drops,shots})}
  const buttons=[...topIDs.map((name,i)=>[name,toolRect(i)]),['map',navRect('map')]];
  const safe=gardenBounds.getBoundingClientRect();
  const tools=buttons.every(([id,[x,y,w,h]])=>{
   const py=(oy+y*scale)*view.clientHeight/view.height;
   return py>=safe.top&&buttonAt({x:x+w/2,y:y+h/2})===id;
  });
  return {layout:tall?'tall':vertical?'square':'wide',hits,tools,touch,rim,text,slot,blast};
 };
}
fs.writeFileSync(file,html.replace(marker,()=>'('+fixture.toString()+')();'+marker));
async function run(){
 const browser=await require('playwright')[engine].launch(engine==='chromium'?{channel:'msedge'}:{});
 const runs=[],errors=[];
 try{
  const page=await browser.newPage({deviceScaleFactor:2});
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(pathToFileURL(file).href);
  for(const [width,height,top] of [[844,390,12],[390,844,47],[540,550,16],[844,390,0]]){
   await page.setViewportSize({width,height});
   runs.push(await page.evaluate(top=>{
    document.documentElement.style.setProperty('--safe-top',top+'px');
    return window.clearance();
   },top));
  }
  const report={engine,sha256:createHash('sha256').update(html).digest('hex'),runs,errors};
  fs.writeFileSync(path.join(out,'clearance.json'),JSON.stringify(report,null,2));
  assert.deepEqual(errors,[]);
  assert.deepEqual(runs.map(r=>r.layout),['wide','tall','square','wide']);
  console.log(engine,'covered pixels',runs.map(r=>r.hits.map(h=>h.covered)));
  console.log(engine,'covered sunlight pixels',runs.map(r=>r.hits.map(h=>h.sunCovered)));
  console.log(engine,'covered rim pixels',runs.map(r=>r.rim.map(h=>h.pixels)));
  for(const r of runs){
   assert.ok(r.blast.length===4&&r.blast.every(b=>b.pixels>100&&!b.translucent&&
    (r.layout==='tall'||b.overlap>0)),r.layout+' wave under blast '+JSON.stringify(r.blast));
   assert.ok(r.slot.length===4&&r.slot.every(h=>h.pixels>100&&!h.changed),r.layout+' wave slot '+JSON.stringify(r.slot));
   assert.ok(r.text.length===8&&r.text.every(t=>t.gap>=3),r.layout+' wave glyphs '+JSON.stringify(r.text));
   assert.ok(r.rim.every(h=>h.area>0&&!h.pixels),r.layout+' rim clipped '+JSON.stringify(r.rim));
   assert.deepEqual(r.touch,Array(9).fill('collect'),r.layout+' intercepted sunlight');
   assert.ok(r.hits.every(h=>h.sunCovered===0));
  }
  assert.ok(runs.every(r=>r.tools&&r.hits.every(h=>h.body>100&&h.covered===0)));
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1});
