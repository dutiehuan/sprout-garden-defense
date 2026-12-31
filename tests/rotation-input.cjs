// node tests/rotation-input.cjs chromium|webkit [entry.html] [output directory under .build]
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {pathToFileURL}=require('node:url');
const root=path.resolve(__dirname,'..'),engine=process.argv[2]||'chromium';
assert.ok(['chromium','webkit'].includes(engine));
const source=fs.readFileSync(process.argv[3]||path.join(root,'萌芽保卫战.html'),'utf8');
const out=path.resolve(process.argv[4]||path.join(root,'.build/rotation-input',engine));
assert.ok(out.startsWith(path.join(root,'.build')+path.sep));
fs.mkdirSync(out,{recursive:true});
const entry=path.join(out,'test.html'),marker='reset(profile.last,profile.deck);';
assert.equal(source.split(marker).length,2);

// Track the actual tile highlight. Rotate the cutout mid-gesture before the
// browser delivers ResizeObserver, then let the next few frames settle.
function fixture(){
 let drawn=null;
 const highlight=cellFocus;
 cellFocus=function(row,col,ok){drawn=[row,col];highlight(row,col,ok)};
 function paint(){drawn=null;render();return drawn}
 function inset(side){
  for(const s of ['left','right'])document.documentElement.style.setProperty('--safe-'+s,(s===side?44:0)+'px');
 }
 function project(x,y){
  const b=view.getBoundingClientRect();
  return {clientX:b.left+(ox+x*scale)*b.width/view.width,clientY:b.top+(oy+y*scale)*b.height/view.height};
 }
 function card(i){
  const [x,y,w,h]=cardRect(i);
  return project(x+w/2,y+h/2);
 }
 function send(type,point,primary=true){
  view.dispatchEvent(new PointerEvent(type,{pointerId:primary?1:2,isPrimary:primary,pointerType:'touch',
   buttons:type==='pointerup'||type==='pointercancel'?0:1,...point}));
 }
 window.inspectInput=async()=>{
  closePanel();inset('left');refreshGardenView();
  send('pointerdown',card(0));
  const cell=project(midX(5),midY(4)),other=project(midX(1),midY(4));
  const left=gardenBounds.getBoundingClientRect().left;
  inset('right');
  const shift=gardenBounds.getBoundingClientRect().left-left;
  cell.clientX+=shift;other.clientX+=shift;
  send('pointermove',cell);
  const immediate=paint();
  for(let i=0;i<3;i++)await new Promise(requestAnimationFrame);
  const settled=paint();
  send('pointermove',cell);
  send('pointermove',other,false);
  const secondary=paint();
  send('pointerleave',other,false);
  const afterLeave=paint();
  send('pointercancel',cell);
  const cancelled=paint(),selected=game.pick;
  send('pointerdown',cell);send('pointerup',cell);
  return {shift,immediate,settled,secondary,afterLeave,cancelled,selected,planted:findPlant({row:4,col:5})?.t};
 };
 window.beginTurn=()=>{
  send('pointerdown',card(1));send('pointermove',project(midX(7),midY(3)));
  const before=paint();
  inset('');
  return before;
 };
 window.inPortrait=()=>tall;
 window.finishTurn=()=>{
  const target=project(midX(7)-224,midY(3)+fieldY()),stale=paint();
  send('pointermove',target);
  const resumed=paint();
  send('pointerup',target);
  return {target,stale,resumed,released:paint(),selected:game.pick};
 };
 window.planted=()=>findPlant({row:3,col:7})?.t;
 // Change the usable rectangle and tap in one JS task, before resize
 // notifications. Reuse known-good screen coordinates measured while stable.
 window.cornerTurns=()=>{
  const sizes=[
   ['wide',44,240,12,270],
   ['tall',258,47,252,34],
   ['square',128,130,136,126]
  ];
  const corners=[[0,0],[0,8],[4,0],[4,8]];
  function setArea([,left,top,right,bottom]){
   for(const [key,value] of Object.entries({left,top,right,bottom}))
    document.documentElement.style.setProperty('--safe-'+key,value+'px');
  }
  const cases=sizes.map(area=>{
   setArea(area);refreshGardenView();
   if((tall?'tall':vertical?'square':'wide')!==area[0])throw Error('unexpected fixture layout '+area[0]);
   const points=corners.map(([r,j])=>project(midX(j)-(vertical?224:0),midY(r)+fieldY()));
   return {area,points};
  });
  const results=[];
  // On rotation a WebView may briefly report a zero-width or zero-height
  // safe area while the outer canvas still has its previous dimensions.
  const blocked=[],restored=[];
  for(const [axis,blank] of [['width',['empty',innerWidth,0,0,0]],['height',['empty',0,innerHeight,0,0]]]){
   setArea(cases[1].area);reset(1);refreshGardenView();
   const chosen=card(0);
   send('pointerdown',chosen);send('pointerup',chosen);
   const count=game.plants.length,old=cases[1].points[3];
   send('pointermove',old);
   const before=paint();
   setArea(blank);refreshGardenView();
   setArea(cases[1].area);refreshGardenView();
   restored.push({axis,before,after:paint(),selected:game.pick});
   setArea(blank);
   const extent=gardenBounds.getBoundingClientRect()[axis];
   send('pointermove',old);
   const highlight=paint();
   send('pointerdown',old);send('pointerup',old);
   const ignored=game.plants.length===count&&game.pick===0;
   setArea(cases[0].area);
   send('pointerdown',cases[0].points[0]);send('pointerup',cases[0].points[0]);
   const added=game.plants.slice(count).map(p=>[p.t,p.row,p.col]);
   blocked.push({axis,extent,highlight,ignored,added});
  }
  for(const [i,[row,col]] of corners.entries()){
   for(const {area,points} of cases){
    reset(1);
    const chosen=card(0);
    send('pointerdown',chosen);send('pointerup',chosen);
    setArea(area);
    const count=game.plants.length;
    send('pointerdown',points[i]);send('pointerup',points[i]);
    const added=game.plants.slice(count).map(p=>[p.t,p.row,p.col]);
    results.push({expected:area[0],layout:tall?'tall':vertical?'square':'wide',row,col,added});
   }
  }
  // The canvas itself can shift before the safe-area rectangle changes.
  // The same physical tap must still hit the tile at that safe-area point.
  const moved=[];
  for(const [x,y] of [[64,0],[0,64]]){
   setArea(cases[2].area);reset(1);game.plants=[];refreshGardenView();
   send('pointerdown',card(0));send('pointerup',card(0));
   const target=project(midX(4)-224,midY(2)+fieldY());
   view.style.transform='translate('+x+'px,'+y+'px)';
   send('pointermove',target);
   const preview=paint();
   send('pointerdown',target);send('pointerup',target);
   moved.push({preview,planted:findPlant({row:2,col:4})?.t});
   view.style.transform='';refreshGardenView();
  }
  // A sun can cover a tile during rotation. The first drag preview must
  // agree with the action at that point. The shovel still wins over a sun.
  const pickups=[];
  for(const {area,points} of cases){
   setArea(cases.find(c=>c.area!==area).area);
   reset(1);game.plants=[];game.drops=[];refreshGardenView();
   const chosen=card(0);
   send('pointerdown',chosen);send('pointerup',chosen);
   const target=points[3],gold=game.gold;
   addDrop(midX(8),midY(4),false);
   setArea(area);send('pointermove',target);
   const preview=paint(),action=hover;
   send('pointerdown',target);send('pointerup',target);
   const collected=game.gold-gold,selected=game.pick;
   send('pointermove',target);
   const resumed=paint();
   send('pointerdown',target);send('pointerup',target);
   const planted=findPlant({row:4,col:8})?.t;
   addDrop(midX(8),midY(4),false);
   const [x,y,w,h]=shovelRect(),shovel=project(x+w/2,y+h/2);
   send('pointerdown',shovel);send('pointerup',shovel);
   send('pointermove',target);
   const digging=paint();
   send('pointerdown',target);send('pointerup',target);
   pickups.push({layout:area[0],preview,action,collected,selected,resumed,planted,digging,
    remaining:game.plants.length,suns:game.drops.length});
  }
  // During a turn the 100dvh canvas can shrink before the fixed inset
  // rectangle. Compare the first tap with the settled visible rectangle.
  const clipped=[];
  for(const [axis,size,area] of [['height',390,['wide',28,12,16,510]],['width',390,['tall',28,12,510,20]]]){
   setArea(area);reset(1);game.plants=[];refreshGardenView();
   const target=project(midX(8)-(vertical?224:0),midY(4)+fieldY());
   const chosen=card(0);
   send('pointerdown',chosen);send('pointerup',chosen);
   game.phase='play';
   setArea(['stale',28,12,axis==='width'?0:16,axis==='height'?0:20]);
   view.style[axis]=size+'px';
   send('pointermove',target);
   const preview=paint(),[x,y,w,h]=waveRect();
   const visible=ox+(x+w+2)*scale<=view.width&&oy+(y+h+2)*scale<=view.height;
   send('pointerdown',target);send('pointerup',target);
   clipped.push({axis,layout:tall?'tall':vertical?'square':'wide',visible,preview,
    planted:game.plants.map(p=>[p.row,p.col])});
   view.style[axis]='';refreshGardenView();
  }
  // A hardware keyboard can still deliver Enter while the safe area is
  // temporarily empty. Keep the logical selection, but never act blindly.
  const keyboard=[];
  function press(key){window.dispatchEvent(new KeyboardEvent('keydown',{key,cancelable:true}))}
  for(const edge of [0,.5,1])for(const axis of ['width','height']){
   const blank=['collapsed',axis==='width'?innerWidth-edge:0,axis==='height'?innerHeight-edge:0,0,0];
   setArea(cases[0].area);reset(1);game.plants=[];game.drops=[];refreshGardenView();
   press('1');press('ArrowRight');
   const before=paint(),gold=game.gold;
   setArea(blank);press('Enter');
   const ignored=game.gold===gold&&game.pick===0&&!game.plants.length;
   setArea(cases[1].area);press('Enter');
   const planted=game.plants.map(p=>[p.row,p.col]),portrait=tall;
   press('8');setArea(blank);press('Enter');
   const preserved=game.pick===SHOVEL&&game.plants.length===1;
   setArea(cases[2].area);press('Enter');
   keyboard.push({edge,axis,before,ignored,planted,portrait,preserved,removed:game.plants.length===0&&game.pick===null});
  }
  return {turns:results,blocked,restored,moved,pickups,clipped,keyboard};
 };
}
fs.writeFileSync(entry,source.replace(marker,()=> '('+fixture.toString()+')();'+marker));

async function run(){
 const browser=await require('playwright')[engine].launch(engine==='chromium'?{channel:'msedge',headless:true}:{});
 try{
  const page=await browser.newPage({isMobile:true,hasTouch:true,deviceScaleFactor:2,viewport:{width:812,height:375}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(pathToFileURL(entry).href);
  const result=await page.evaluate(()=>window.inspectInput());
  console.log(engine,JSON.stringify(result));
  assert.deepEqual(result,{shift:-44,immediate:[4,5],settled:[4,5],secondary:[4,5],afterLeave:[4,5],
   cancelled:null,selected:0,planted:0});
  assert.deepEqual(await page.evaluate(()=>window.beginTurn()),[3,7]);
  await page.setViewportSize({width:375,height:812});
  await page.waitForFunction(()=>window.inPortrait());
  const {target,...turn}=await page.evaluate(()=>window.finishTurn());
  await page.touchscreen.tap(target.clientX,target.clientY);
  turn.planted=await page.evaluate(()=>window.planted());
  console.log(engine,'portrait',JSON.stringify(turn));
  assert.deepEqual(turn,{stale:null,resumed:[3,7],released:null,selected:1,planted:1});
  await page.setViewportSize({width:900,height:900});
  const {turns,blocked,restored,moved,pickups,clipped,keyboard}=await page.evaluate(()=>window.cornerTurns());
  console.log(engine,'keyboard during rotation',JSON.stringify(keyboard));
  assert.deepEqual(keyboard,[0,.5,1].flatMap(edge=>['width','height'].map(axis=>({edge,axis,before:[2,4],ignored:true,
   planted:[[2,4]],portrait:true,preserved:true,removed:true}))));
  console.log(engine,'clipped viewport',JSON.stringify(clipped));
  assert.deepEqual(clipped,['wide','tall'].map((layout,i)=>({axis:i?'width':'height',layout,
   visible:true,preview:[4,8],planted:[[4,8]]})));
  console.log(engine,'cancelled and shifted rotation',JSON.stringify({restored,moved}));
  assert.deepEqual(restored,['width','height'].map(axis=>({axis,before:[4,8],after:null,selected:0})));
  assert.deepEqual(moved,Array(2).fill({preview:[2,4],planted:0}));
  console.log(engine,'sun on target',JSON.stringify(pickups));
  assert.deepEqual(pickups,['wide','tall','square'].map(layout=>({layout,preview:null,action:'collect',
   collected:25,selected:0,resumed:[4,8],planted:0,digging:[4,8],remaining:0,suns:1})));
  console.log(engine,'zero-area rotation',JSON.stringify(blocked));
  assert.deepEqual(blocked,['width','height'].map(axis=>({axis,extent:0,highlight:null,ignored:true,added:[[0,0,0]]})));
  assert.equal(turns.length,12);
  for(const {expected,layout,row,col,added} of turns){
   assert.equal(layout,expected);
   assert.deepEqual(added,[[0,row,col]],'first tap after switching to '+layout+' at '+row+','+col);
  }
  assert.deepEqual(errors,[]);
  const sha256=createHash('sha256').update(source).digest('hex');
  fs.writeFileSync(path.join(out,'input.json'),JSON.stringify({engine,sha256,result,turn,turns,blocked,restored,moved,pickups,clipped,keyboard,errors},null,2)+'\n');
  console.log(engine,'PASS',turns.length,'same-frame corner taps');
 }finally{await browser.close()}
}
run().catch(error=>{console.error(error.message);process.exitCode=1});
