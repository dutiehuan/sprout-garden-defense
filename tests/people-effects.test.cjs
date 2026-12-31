'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../src/engine.js'),'utf8')+'\n'+fs.readFileSync(path.join(__dirname,'../src/people-effects.js'),'utf8');
const create=vm.runInNewContext(source+'\npeopleEffects',{
 window:{devicePixelRatio:3},sound(){},matchMedia:()=>({matches:false}),
 peopleScenery:()=>()=>{}
});
const rect=(left,top,width,height)=>({left,top,width,height,right:left+width,bottom:top+height});
const overlaps=(a,b)=>a.left<b.right&&b.left<a.right&&a.top<b.bottom&&b.top<a.bottom;
function arena(count){
 const labels=[],flashes=[],lights=[],animations=[];
 const ctx=new Proxy({
  clearRect(){labels.length=lights.length=0},
  createRadialGradient(x,y,r,...args){lights.push([x,y,args[2]]);return {addColorStop(){}}},
  fillText(text,x,y,w){
   const h=parseFloat(this.font.split(' ')[1])*1.3+this.lineWidth;
   labels.push({text,...rect(x-(w+this.lineWidth)/2,y-h/2,w+this.lineWidth,h)});
  }
 },{get:(target,k)=>target[k]??(()=>{})});
 const resets=[];
 const canvas={getContext:()=>ctx};
 for(const key of ['width','height']){
  let value;
  Object.defineProperty(canvas,key,{get:()=>value,set(n){resets.push(key);value=n}});
 }
 const box=()=>({getBoundingClientRect(){return this.r},animate(frames){
  flashes.push(frames);
  const animation={currentTime:0,playState:'running',
   pause(){this.playState='paused'},play(){this.playState='running'},cancel(){this.playState='idle'}};
  animations.push(animation);
  return animation;
 }});
 const hud=box(),stage=box(),upper=box(),warning=box(),heart=box();
 const zones=Array.from({length:count},box);
 const nodes={'.pd-effects':canvas,'.pd-hud':hud,'.people-boss-stage':stage,
  '.people-boss-monster .pa-pulse':heart,
  '.pa-body':box(),'.people-boss-zone':upper,'.pd-warning':warning};
 const plants=Array.from({length:count},(_,i)=>({...box(),dataset:{color:['#ff83a7','#58cfff','#ffcf52','#93ec60'][i]}}));
 const fx=create({querySelector:s=>nodes[s],querySelectorAll:s=>s==='.pa-plant'?plants:[]},zones);
 function resize(w,h,cutout=0,top=0){
  canvas.clientWidth=w;canvas.clientHeight=h;
  const split=count===4&&w<h,cols=split?2:count;
  const horizon=h*(split?.36:.43);
  const dx=(w-2*cutout)/cols,dy=(h-horizon)/(split?2:1);
  hud.r=rect(0,0,w,top+38);
  upper.r=rect(0,0,w,horizon);
  stage.r=rect(w/2-50,hud.r.bottom,100,horizon-hud.r.bottom-4);
  heart.r=rect(w/2-10,stage.r.top+stage.r.height*.65-10,20,20);
  warning.r=rect(cutout+6,horizon*.6,76,24);
  zones.forEach((z,i)=>{z.r=rect(cutout+dx*(i%cols)+5,horizon+dy*Math.floor(i/cols)+4,dx-10,dy-8)});
  const lane=(w-2*cutout)*.88/count;
  plants.forEach((plant,i)=>{plant.r=rect(w/2+(i-(count-1)/2)*lane-16,horizon*.77-16,32,32)});
  fx.resize();
 }
 function check(){
  fx.paint();assert.equal(labels.length,3*count);
  for(const a of labels){
   assert.ok(a.left>=zones[0].r.left&&a.right<=zones.at(-1).r.right);
   assert.ok(a.top>=hud.r.bottom&&a.bottom<=upper.r.bottom);
   if(warning.textContent)assert.ok(!overlaps(a,warning.r));
   for(const b of labels)if(a!==b)assert.ok(!overlaps(a,b),a.text+' overlaps '+b.text);
  }
  if(count>2)for(let i=1;i<=count;i++)assert.equal(labels.filter(l=>l.text.startsWith('P'+i)).length,3);
 }
 return {resize,check,fx,labels,warning,flashes,animations,lights,zones,plants,stage,heart,resets};
}
const frost={id:'frost',color:'#88eeff'};
const heal={healed:21,capRaised:true};
test('successive hits inside one late frame recoil from the last impact, grouped by hit time',()=>{
 const split=arena(4),late=arena(4);
 for(const a of [split,late]){
  a.resize(844,390);
  for(let player=0;player<4;player++){
   if(a===split&&player===2)a.fx.step(.05);
   const elapsed=a===split?0:(player<2 ? .08 : .03);
   a.fx.react({kind:'hit',player,damage:92},elapsed);
  }
  if(a===split)a.fx.step(.03);
  a.resize(390,844,0,47);
 }
 for(const dt of [0,.269,.001]){
  for(const a of [split,late]){
   a.fx.step(dt);a.fx.paint();
   assert.equal(a.labels.length,4);
   assert.equal(a.animations.length,2);
   assert.equal(a.animations[0].playState,'idle');
  }
  // Only the latest recoil is visible. The first was cancelled on a different frame.
  const read=a=>[a.playState,Math.round(a.currentTime)];
  assert.deepEqual(read(late.animations[1]),read(split.animations[1]));
 }
 assert.equal(late.animations[1].playState,'idle');
});
test('late area damage and combo effects expire at the same instant as on-time hits',()=>{
 const early=arena(4),late=arena(4);
 for(const a of [early,late]){
  a.resize(844,390);
  const delay=a===early?0:.09;
  for(let player=0;player<4;player++){
   a.fx.react({kind:'hurt',player,damage:24,skill:frost},delay);
   a.fx.react({kind:'hit',player,damage:244,skill:{id:'nova',color:'#ffda55'}},delay);
  }
  if(!delay)a.fx.step(.09);
  a.resize(390,844,0,47);
 }
 for(const dt of [0,.37,.02,.35,.03]){
  for(const a of [early,late]){a.fx.step(dt);a.fx.paint()}
  assert.deepEqual(late.lights,early.lights);
  assert.deepEqual(late.labels,early.labels);
  assert.deepEqual(late.animations.map(a=>[a.currentTime,a.playState]),early.animations.map(a=>[a.currentTime,a.playState]));
 }
 assert.deepEqual(late.labels,[]);
 assert.deepEqual(late.lights,[]);
});
test('all four hits and combo effects lock onto a moving heart with one measurement per frame',()=>{
 const {resize,fx,lights,heart}=arena(4);
 resize(844,390);
 let reads=0;
 heart.getBoundingClientRect=()=>{reads++;return heart.r};
 for(let player=0;player<4;player++)fx.fire(player,{duration:.38},heal);
 fx.step(.379999);
 heart.r=rect(430,96,20,20);
 fx.paint();
 assert.equal(lights.length,4);
 assert.ok(lights.every(([x,y])=>Math.hypot(x-440,y-106)<.01));
 assert.equal(reads,1);
 fx.step(.000001);
 for(let player=0;player<4;player++)fx.react({kind:'hit',player,damage:200,skill:{id:'nova',color:'#ffda55'}});
 heart.r=rect(406,104,24,24);
 fx.paint();
 assert.equal(lights.length,5);
 assert.ok(lights.every(([x,y])=>x===418&&y===116));
 assert.equal(reads,2);
});
test('a frame straddling a boss launch removes the bolt at impact, including after rotation',()=>{
 const {resize,fx,lights,zones,plants}=arena(4);
 resize(844,390);
 fx.react({kind:'windup',duration:.85,targets:[3],skill:frost},.05);
 fx.step(.80);
 fx.react({kind:'launch',targets:[3],duration:.55,skill:frost},.05);
 fx.paint();
 assert.equal(lights.length,1);
 fx.step(.40);
 resize(390,844,0,47);
 assert.ok(lights[0][1]<zones[3].r.top);
 fx.step(.10);
 fx.react({kind:'hurt',player:3,damage:24,skill:frost});
 fx.paint();
 assert.equal(lights.length,1);
 assert.deepEqual(lights[0].slice(0,2),[plants[3].r.left+16,plants[3].r.top+16]);
});
test('after a finisher, rotation redraws the combo and numbers without canceled bolts or targeting',()=>{
 const {resize,fx,lights,labels,warning}=arena(4);
 resize(844,390);
 warning.textContent='冰晶风暴';
 fx.react({kind:'windup',duration:.85,targets:[0,1,2,3],skill:frost});
 fx.fire(3,{duration:.38},heal);
 fx.react({kind:'hit',player:2,damage:80,skill:{id:'thunder',color:'#89f5ff'}});
 fx.paint();
 assert.equal(lights.length,4);
 warning.textContent='';
 fx.cancelAttacks();
 resize(390,844,0,47);
 assert.equal(lights.length,2);
 assert.deepEqual(labels.map(l=>l.text),['P4 上限 +21','P3 −80']);
});
test('simultaneous hits share one boss flash while damage numbers and player flashes remain independent',()=>{
 const {resize,fx,animations,labels}=arena(4);
 resize(844,390);
 for(let player=0;player<4;player++)fx.react({kind:'hit',player,damage:92});
 fx.paint();
 assert.equal(labels.length,4);
 assert.equal(animations.length,1);
 for(let player=0;player<4;player++)fx.react({kind:'hurt',player,damage:24,skill:frost});
 assert.equal(animations.length,5);
 assert.ok(animations.every(a=>a.playState==='paused'));
 fx.step(.01);
 fx.react({kind:'hit',player:0,damage:104});
 fx.step(.01);
 fx.react({kind:'hit',player:1,damage:104});
 assert.equal(animations[0].playState,'idle');
 assert.deepEqual(animations.slice(5).map(a=>a.playState),['idle','paused']);
 assert.ok(animations.slice(1,5).every(a=>a.currentTime===20&&a.playState==='paused'));
 fx.step(.44);
 assert.ok(animations.slice(1,5).every(a=>a.playState==='idle'));
});
test('boss recoil and burst use hit time across a late frame, rotation and the last millisecond',()=>{
 const {resize,fx,animations,lights}=arena(2);
 resize(844,390);
 fx.react({kind:'hit',player:1,damage:92},.05);
 const [recoil]=animations;
 function check(ms){
  fx.paint();
  assert.equal(recoil.playState,'paused');
  assert.equal(Math.round(recoil.currentTime),ms);
  assert.equal(lights.length,1);
  const radius=(42+ms/480*36)*390/415;
  assert.ok(Math.abs(lights[0][2]-radius)<1e-6);
 }
 check(50);
 fx.step(.05);
 check(100);
 resize(390,844);
 check(100);
 fx.step(.199);
 check(299);
 fx.step(.001);
 fx.paint();
 assert.equal(recoil.playState,'idle');
 assert.equal(lights.length,1);
 fx.step(.18);
 fx.paint();
 assert.equal(lights.length,0);
});
test('arena reuses unchanged backing dimensions and repaints shots at new anchors before the next tick',()=>{
 const {resize,fx,lights,zones,plants,resets}=arena(4);
 resize(844,390);
 fx.fire(0,{duration:.38},heal);fx.paint();
 const from=lights[0][0];
 resize(844,390,47);
 assert.deepEqual(resets,['width','height']);
 assert.ok(lights[0][0]>from);
 resize(390,844,0,47);
 assert.equal(lights[0][0],plants[0].r.left+16);
 assert.equal(lights[0][1],plants[0].r.top+16);
 assert.ok(lights[0][1]<zones[0].r.top);
 resize(390,800);
 assert.deepEqual(resets,['width','height','width','height','height']);
});
test('rounded-down simultaneous finisher never flashes a minus-zero damage number',()=>{
 const {resize,fx,flashes,labels}=arena(4);
 resize(844,390);
 for(let i=0;i<4;i++)fx.react({kind:'hit',player:i,damage:i===0?1:0});
 fx.paint();
 assert.equal(flashes.length,1);
 assert.deepEqual(labels.map(l=>l.text),['P1 −1']);
});
for(const count of [2,3,4])test(count+' players can heal, hit and take damage while rotating during a warning',()=>{
 const {resize,check,fx,warning,labels,flashes}=arena(count);
 resize(568,320);
 const targets=Array.from({length:count},(_,i)=>i);
 for(const player of targets)fx.fire(player,{duration:.38},heal);
 fx.step(.38);
 for(const player of targets){
  fx.react({kind:'hit',player,damage:112,skill:{id:player%2?'nova':'thunder',color:'#ffffff'}});
  fx.react({kind:'hurt',player,damage:24,skill:frost});
 }
 check();
 assert.ok(flashes[0].some(f=>f.transform.includes('-5%')&&f.filter.includes('saturate')));
 warning.textContent='冰晶风暴';
 fx.react({kind:'windup',duration:.85,targets,skill:frost});
 for(const size of [[480,280,44],[320,480],[390,844,0,47],[844,390,47],[1280,720]]){
  resize(...size);fx.step(.09);check();
 }
 fx.step(1);fx.paint();assert.equal(labels.length,0);
});
test('channeled shots leave the selected ally after the windup, interrupt and re-anchor across rotation',()=>{
 const {resize,fx,lights,plants}=arena(3);
 resize(390,844,0,47);
 fx.channel(0,2,.8);fx.step(.5);fx.paint();
 assert.deepEqual(lights[0].slice(0,2),[plants[2].r.left+16,plants[2].r.top+16]);
 resize(844,390,47);
 assert.deepEqual(lights[0].slice(0,2),[plants[2].r.left+16,plants[2].r.top+16]);
 fx.step(.1);fx.paint();
 assert.ok(lights[0][1]<plants[2].r.top+16);
 fx.interrupt(0);fx.paint();
 assert.deepEqual(lights,[]);
});

test('volley paths between each plant and the crystal are reversible and never enter any answer panel',()=>{
 for(const [w,h,top] of [[390,844,47],[320,480,24],[430,932,59]]){
  for(const i of [0,1,2,3]){
   const {resize,fx,lights,zones,plants,heart}=arena(4);
   resize(w,h,0,top);
   const port=plants[i].r,crystal=[heart.r.left+10,heart.r.top+10];
   const out=[],length=([x,y],[u,v])=>Math.hypot(x-u,y-v);
   for(const down of [false,true]){
    const duration=down?.55:.38;
    if(down)fx.react({kind:'launch',targets:[i],duration,skill:frost});
    else fx.fire(i,{duration},heal);
    const steps=[];
    let prev;
    for(let j=0;j<100;j++){
     fx.paint();
     const [p]=lights;
     if(!j&&!down)assert.deepEqual(p.slice(0,2),[port.left+16,port.top+16]);
     assert.ok(p[1]<zones[0].r.top,"crossed answers");
     assert.ok(p[1]>=crystal[1]-.01&&p[1]<=port.top+16.01,"crossed endpoints");
     assert.ok(p[0]>0&&p[0]<w,"off screen");
     assert.ok(p[1]<zones[i].r.top,
      'bolt crossed its own answer area at '+[w,h,i,j,...p]);
     if(down)assert.ok(length(p,j?out[100-j]:crystal)<.01);
     else out.push(p);
     if(prev)steps.push(length(prev,p));
     prev=p;
     fx.step(duration/100);
    }
    // The sinusoidal bend changes speed continuously. Bound the acceleration
    // per step by the curve's second derivative, in CSS pixels.
    for(let j=1;j<steps.length;j++)assert.ok(Math.abs(steps[j]-steps[j-1])<=Math.PI**2*w*.06/100**2+.001);
   }
  }
 }
});

test('four-column volleys stay in seat order until they meet the moving crystal in either direction',()=>{
 for(const [w,h,inset] of [[480,280,50],[568,320,44],[844,390,47],[1024,768,0],[1280,720,0]]){
  for(const down of [false,true]){
   const {resize,fx,heart,lights}=arena(4);
   resize(390,844,0,47);
   const duration=down?.55:.38,targets=[0,1,2,3];
   if(down)fx.react({kind:'launch',duration,targets,skill:frost});
   else for(const i of targets)fx.fire(i,{duration},heal);
   resize(w,h,inset);
   for(let i=1;i<100;i++){
    heart.r=rect(w*(.33+.34*i/100)-10,h*.24-10,20,20);
    fx.step(duration/100);fx.paint();
    assert.equal(lights.length,4);
    for(let j=1;j<4;j++)assert.ok(lights[j-1][0]<lights[j][0],
     'crossed adjacent seats at '+[w,h,down,i,j]);
   }
   fx.step(duration/100);fx.paint();
   assert.deepEqual(lights,[]);
  }
 }
});

test('meteor falls from the crystal on a steeper final approach after rotation',()=>{
 for(const id of ['meteor','frost','shadow']){
  const {resize,fx,heart,lights,plants,zones}=arena(4);
  resize(844,390,47);
  fx.react({kind:'launch',targets:[0,1,2,3],duration:.55,skill:{...frost,id}});
  for(let tick=0;tick<10;tick++){
   if(tick===5)resize(390,844,0,47);
   fx.paint();
   assert.equal(lights.length,4);
   const t=tick/10,fall=id==='meteor'?.52*t+.48*t*t:t;
   for(const [i,[,y]] of lights.entries()){
    const top=heart.r.top+10,port=plants[i].r.top+16;
    assert.ok(Math.abs(y-top-(port-top)*fall)<1e-6);
    assert.ok(y<zones[0].r.top);
   }
   fx.step(.055);
  }
  fx.paint();assert.equal(lights.length,0);
 }
});
