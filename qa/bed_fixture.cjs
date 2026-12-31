// Isolate one scheduling change in a copy of the pinned R2 diagnostic page.
// No build output, source module or archived sample is edited by this fixture.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const {createHash} = require('node:crypto');
const root = path.resolve(__dirname, '..');
const rc = path.join(root, '.build/rc320-r2');
const dir = path.join(root, '.build/rc320-bed-study/paired');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const read = file => fs.readFileSync(file, 'utf8');
const pin = '64df5d46b6eacdb0b4c0c843c5de19fc83f06dd26580d9b7daa72686dd749711';
const sampler = read(path.join(root, 'tests/battle-render.cjs'));
const original = read(path.join(rc, 'release/萌芽保卫战.html'));
const input = read(path.join(rc, 'perf/webkit-current-first/battle.json'));
const control = JSON.parse(input);
assert.equal(hash(original), pin);
assert.equal(hash(input), 'd795ed4c3dc72298e9d1ee15b575738c84b0c4b33919f88c29cf6a552e6a044f');
assert.equal(hash(sampler), '28176ee23248996278b38e11429eb99a34a0438e3b9989288bb3be7b6d61b52c');
assert.equal(control.builds[1].sha256, pin);
const plans = ['once', 'staged'];
const starts = [7171, 9131];
const order = Array.from({length:12}, (_,pair) => {
 const reverse = (pair >= 6) !== (pair % 2 === 1);
 return (reverse ? [...plans].reverse() : plans).map(plan => ({pair,plan}));
}).flat();

function replaceOnce(text, anchor, replacement) {
 assert.equal(text.split(anchor).length, 2, 'ambiguous fixture anchor: '+anchor);
 return text.replace(anchor, () => replacement);
}

// Same 9x5 texture, dimensions, transforms and slot coordinates. Front-load
// every requested bed, then complete one row's worth per render. Never
// append between blits. Keep the original lost-context/old-event guards.
function stagedBuilder(){
 const main=c,m=main.getTransform(),slots=[];
 const tile=document.createElement('canvas'),w=Math.ceil(92*scale)+4,h=Math.ceil(56*scale)+4;
 tile.width=w*COLS;tile.height=h*ROWS;
 const ctx=tile.getContext('2d');
 if(!ctx||ctx.isContextLost?.())return null;
 tile.addEventListener('contextlost',()=>{if(plantBeds?.tile===tile)plantBeds=null},{once:true});
 const cache={tile,ctx,slots,pending:fill};
 let built=0;
 function fill(){
  const batch=new Set();
  for(const p of game.plants){
   if(p.t===4||p.flash||unitImage(plantIllustrations[p.t]))continue;
   const {row,col,x,y}=p;
   if(!Number.isInteger(row)||row<0||row>=ROWS||!Number.isInteger(col)||col<0||col>=COLS||
      x!==midX(col)||y!==midY(row))continue;
   const index=row*COLS+col;
   if(!slots[index])batch.add(index);
  }
  for(let i=0;i<ROWS*COLS&&batch.size<COLS;i++)if(!slots[i])batch.add(i);
  try{
   c=ctx;c.lineJoin=c.lineCap='round';
   for(const i of batch){
    const row=floor(i/COLS),col=i%COLS;
    const cx=m.e+midX(col)*scale,cy=m.f+midY(row)*scale;
    const left=floor(cx-46*scale)-2,top=floor(cy)-2;
    c.setTransform(scale,0,0,scale,col*w+cx-left,row*h+cy-top);
    shadow(0,36,40,10);baseLeaves();
    slots[i]=[col*w,row*h,w,h,left,top,w,h];
    built++;
   }
  }finally{c=main}
  if(built===ROWS*COLS)cache.pending=null;
 }
 fill();
 return cache;
}

function variant(plan){
 assert.ok(plans.includes(plan));
 if(plan==='once')return original;
 const start=original.indexOf('function buildPlantBeds(){');
 const end=original.indexOf('function drawPlantBed(',start);
 assert.ok(start>0 && end>start);
 const v=original.slice(0,start)+stagedBuilder.toString().replace('stagedBuilder','buildPlantBeds')+'\n'+original.slice(end);
 return replaceOnce(v,'function drawGarden(loc){',
  'function drawGarden(loc){\nif(plantBeds?.pending&&!plantBeds.ctx.isContextLost?.())plantBeds.pending();');
}

// Only included in the separate pixel pages. Hash the actual backing store,
// not a PNG encoding. Compare the completed atlas and every rendered frame.
function pixelProbe(){
 const trace=[],writes=[],reads=[];
 async function rgba(ctx){
  const {width,height}=ctx.canvas;
  const data=ctx.getImageData(0,0,width,height).data;
  const digest=await crypto.subtle.digest('SHA-256',data);
  return Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('');
 }
 window.bedWrite=i=>{
  if(reads.length)throw Error('wrote to a live atlas after blit');
  writes.push(i);
 };
 window.bedRead=i=>{
  if(!plantBeds.slots[i])throw Error('missing slot '+i);
  reads.push(i);
 };
 window.bedSnapshot=async frame=>{
  const count=plantBeds.slots.filter(Boolean).length;
  trace.push({frame,count,writes:writes.splice(0),reads:reads.splice(0),screen:await rgba(screenCtx)});
 };
 window.bedResult=async()=>{
  const {slots,tile,ctx}=plantBeds;
  const ink=slots.map(([x,y,w,h])=>{
   const data=ctx.getImageData(x,y,w,h).data;
   let pixels=0;
   for(let i=3;i<data.length;i+=4)if(data[i]>128)pixels++;
   return pixels;
  });
  return {trace,ink,atlas:await rgba(ctx),dimensions:[tile.width,tile.height],slots};
 };
}

function pageFor(plan,pixels){
 const start=sampler.indexOf('function fixture(){'),end=sampler.indexOf('function instrument(');
 assert.ok(start>0 && end>start);
 let fixture=sampler.slice(start,end).trim();
 fixture=replaceOnce(fixture,'start();render();',
  'const launch=performance.now();start();render();const initial=performance.now()-launch,warmups=[];');
 fixture=replaceOnce(fixture,'if(i<0)continue;',
  'if(i<0){warmups.push({frame,raf,begin,end,ms:end-begin});continue;}');
 fixture=replaceOnce(fixture,'const sample={raf,','const sample={frame,begin,end,raf,');
 fixture=replaceOnce(fixture,'return {frames,states,',
  'return {initial,warmups,visible:!document.hidden,opacity:getComputedStyle(view).opacity,frames,states,');
 let source=variant(plan),extra='';
 if(pixels){
  extra='('+pixelProbe.toString()+')();';
  source=replaceOnce(source,'shadow(0,36,40,10);baseLeaves();','shadow(0,36,40,10);baseLeaves();window.bedWrite(row*COLS+col);');
  source=replaceOnce(source,'c.drawImage(plantBeds.tile,','window.bedRead(row*COLS+col);c.drawImage(plantBeds.tile,');
  fixture=replaceOnce(fixture,'const end=performance.now();','const end=performance.now();await window.bedSnapshot(frame);');
  fixture=replaceOnce(fixture,'return {initial,','return {pixels:await window.bedResult(),initial,');
 }
 const marker='reset(profile.last,profile.deck);';
 return replaceOnce(source,marker,extra+'('+fixture+')();'+marker);
}
module.exports={root,dir,hash,read,control,plans,starts,order,variant,pageFor,stagedBuilder,
 inputs:{release:pin,battle:hash(input),sampler:hash(sampler),fixture:hash(read(__filename))}};
