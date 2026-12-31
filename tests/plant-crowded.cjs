// node tests/plant-crowded.cjs chromium|webkit extracted.html .build/new-report
// Rasterize the fourth automatic caster with and without its own marks.
// All three competing casts stay active in both sides of each comparison.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto'),{pathToFileURL}=require('node:url');
const root=path.resolve(__dirname,'..');
const [kind,input,folder]=process.argv.slice(2),out=path.resolve(folder);
assert.ok(['chromium','webkit'].includes(kind)&&out.startsWith(path.join(root,'.build')+path.sep));
process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.join(root,'.build/webkit-check/browsers');
const pw=require(require.resolve('playwright',{paths:[path.join(root,'.build/webkit-check'),root]}));

function install(){
 scheduleGardenFrame=()=>{};
 const tmp=document.createElement('canvas');
 tmp.width=1440;tmp.height=864;
 const ctx=tmp.getContext('2d',{willReadFrequently:true});
 const width=R-L,height=B-T;
 function renderMarks(draw){
  const original=c,write=label;
  try{
   c=ctx;label=()=>{};
   ctx.clearRect(0,0,tmp.width,tmp.height);
   draw();
   return ctx.getImageData(L,T,width,height).data;
  }finally{c=original;label=write}
 }
 // Count only visibly changed pixels in the specified region. Include
 // alpha in the difference so solid ink over a clear background counts.
 function changed(a,b,x=(L+R)/2,y=(T+B)/2,rx=width/2,ry=height/2){
  let count=0;
  for(let i=max(0,floor(y-T-ry));i<min(height,y-T+ry);i++){
   for(let j=max(0,floor(x-L-rx));j<min(width,x-L+rx);j++){
    const k=(i*width+j)*4;
    if(b[k+3]>=160&&max(abs(a[k]-b[k]),abs(a[k+1]-b[k+1]),abs(a[k+2]-b[k+2]),abs(a[k+3]-b[k+3]))>=48)count++;
   }
  }
  return count;
 }
 window.measureCrowded=function(id){
  function check(pass,stage){if(!pass)throw Error(id+' '+seeds[id].name+' '+stage)}
  Math.random=seeded(360);muted=true;
  reset(1);game.phase='play';speed=1;
  game.plants=[];game.foes=[];game.shots=[];game.fx=[];game.drops=[];
  for(let row=0;row<5;row++){
   const enemy=spawn(row,0,midX(4));
   enemy.hp=enemy.maxHp=10000;
  }
  // Use self-only supports for the competitors. A second strike on the
  // exact same enemy would mask the first star in the A/B subtraction.
  const others=[put(0,0,1,false),put(0,4,2,false),put(0,0,3,false)];
  const p=put(id,2,3,false);
  p.hp-=60;
  // Keep roster draw order, resolve p first so both newest large rings
  // are spent on other rows at impact.
  const order=[p,...others];
  for(const plant of order){plant.roll=0;skillStep(plant,1/60,()=>0)}
  check(game.plants[3]===p&&order.every(o=>o.windup&&!o.windup.manual),'auto setup');
  let flight;
  for(let n=1;n<=48;n++){
   for(const plant of order)skillStep(plant,1/60);
   if(n!==42)continue;
   check(order.every(o=>o.windup?.launched),'concurrent launch');
   const actual=p.windup;
   p.windup=null;
   const base=renderMarks(drawSkillFlights);
   p.windup=actual;
   flight=changed(base,renderMarks(drawSkillFlights));
   check(flight>=90,'fourth flight '+flight);
  }
  const casts=game.fx.filter(f=>f.impact),target=casts[0];
  check(casts.length===4&&casts.map(f=>f.impact.row).join(',')==='2,0,4,0','impact order');
  const {scope,flight:delivery}=seeds[id].signature;
  const expected=delivery==='bloom'?0:scope==='field'?5:['band','near'].includes(scope)?3:1;
  check(new Set(target.impact.hits.map(h=>h.row)).size===expected,'hit rows');
  const marks=[];
  for(const step of [0,.2]){
   if(step)engine.stepParticles(casts,step,false);
   game.fx=casts.slice(1);
   const base=renderMarks(()=>drawSkillImpacts(0));
   game.fx=casts;
   const full=renderMarks(()=>drawSkillImpacts(0));
   const caster=changed(base,full,p.x,p.y+25,32,32);
   const contacts=target.impact.hits.map(h=>changed(base,full,h.x,midY(h.row),21,21));
   check(caster>=90,'compact ring '+caster);
   check(contacts.every(n=>n>=40),'compact hit '+contacts);
   marks.push({step,caster,contacts});
  }
  return {id,name:seeds[id].name,flight,marks};
 };
}
(async()=>{
 const source=fs.readFileSync(input,'utf8'),marker='reset(profile.last,profile.deck);';
 assert.equal(source.split(marker).length,2);
 fs.mkdirSync(out,{recursive:true});
 const file=path.join(out,'probe.html');
 fs.writeFileSync(file,source.replace(marker,()=> '('+install.toString()+')();\n'+marker));
 const report={kind,sha256:createHash('sha256').update(source).digest('hex'),runs:[],errors:[]};
 const browser=await pw[kind].launch(kind==='chromium'?{channel:'msedge'}:{});
 try{
  for(const reducedMotion of ['no-preference','reduce']){
   const page=await browser.newPage({offline:true,reducedMotion,viewport:{width:390,height:844}});
   page.on('pageerror',e=>report.errors.push(e.message));
   await page.goto(pathToFileURL(file).href);
   await page.waitForFunction(()=>!!window.measureCrowded);
   const rows=await page.evaluate(()=>Array.from({length:58},(_,i)=>window.measureCrowded(i)));
   await page.close();
   assert.deepEqual(rows.map(r=>r.id),Array.from({length:58},(_,i)=>i));
   report.runs.push({reducedMotion,rows});
  }
  assert.deepEqual(report.errors,[]);
  fs.writeFileSync(path.join(out,'crowded.json'),JSON.stringify(report,null,2)+'\n');
  console.log('PASS',kind,'fourth caster 58 x 2',report.sha256);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
