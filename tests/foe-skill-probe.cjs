// NODE_PATH=.build/webkit-check/node_modules PLAYWRIGHT_BROWSERS_PATH=.build/webkit-check/browsers
// node tests/foe-skill-probe.cjs chromium|webkit
// Use production warning and strike dispatch. No packaged page or build required.
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {createHash}=require('node:crypto');
const kind=process.argv[2]||'chromium';
assert.ok(['chromium','webkit'].includes(kind));
const root=path.resolve(__dirname,'..'),out=path.resolve(root,process.env.FOE_TEST_DIR||'.build','foe-skill-probe',kind);
const read=name=>fs.readFileSync(path.join(root,'src',name+'.js'),'utf8').replaceAll('\r\n','\n');
const digest=data=>createHash('sha256').update(data).digest('hex');
const inputs=['engine','canvas','roster','levels','sprites','abilities','units','foe-skill-fx','foe-skill-performance','battle'];
const files=Object.fromEntries(inputs.map(n=>[n,read(n)]));
const hashes=Object.fromEntries(Object.entries(files).map(([name,s])=>[name,digest(s)]));
const combat=inputs.map(n=>files[n]).join('\n');
function inspect(){
 /*COMBAT*/
 const reducedGardenMotion={matches:false},events=[];
 let frame=0;
 function sound(name){if(name.startsWith('foe:'))events.push({frame,name})}
 const clayImage=key=>document.getElementById(key);
 const check=(ok,message)=>{if(!ok)throw Error(message)};
 const surface=(w,h)=>{
  const tile=document.createElement('canvas');
  tile.width=w;tile.height=h;
  return tile.getContext('2d',{willReadFrequently:true});
 };
 Math.random=seeded(351);
 reset(50);game.phase='play';
 const layer=surface(1440,864),sheet=surface(1500,1500);
 const png=ctx=>ctx.canvas.toDataURL().split(',')[1];
 const clear=()=>layer.clearRect(0,0,1440,864);
 function setup(){
  game.plants=[];game.foes=[];game.shots=[];game.fx=[];game.drops=[];game.gold=500;
  frame=0;events.length=0;c=layer;
 }
 function scan(ctx=layer){
  const bytes=ctx.getImageData(0,0,1440,864).data;
  let pixels=0,mask=2166136261,leak=0,peakRow=0;
  const counts=Array(ROWS).fill(0);
  for(let i=3;i<bytes.length;i+=4)if(bytes[i]>0){
   const n=i>>>2,x=n%1440,y=floor(n/1440),r=floor((y-T)/CH);
   if(x<L||x>=R||y<T||y>=B||(y-T)%CH>=101)leak++;
   else counts[r]++;
   pixels++;
   // Ink is opaque too. Compare the binary bright shape against the dark
   // medallion: no hue or per-pixel shade contributes to the fingerprint.
   if(bytes[i]>127&&Math.max(bytes[i-3],bytes[i-2],bytes[i-1])>150)
    mask=Math.imul(mask^n,16777619);
  }
  peakRow=max(...counts);
  return {pixels,leak,mask:mask>>>0,peakRow};
 }
 function sample(e,f,q){
  clear();
  const x=890,y=midY(2),actor={...e,x,row:2,tell:{q,released:q>.78}};
  const state=JSON.stringify(game),before=events.length;
  if(f){at(x,y);drawFoeStrike({...f,x,y},q);end()}
  else drawFoeTell(actor);
  check(state===JSON.stringify(game)&&before===events.length,'paint mutated combat');
  check(layer.getTransform().isIdentity&&layer.globalAlpha===1,'unbalanced drawing');
  return scan();
 }
 const rows=[];
 sheet.fillStyle='#203a35';sheet.fillRect(0,0,1500,1500);
 sheet.font='bold 16px sans-serif';
 for(const {id,name} of foeStats){
  setup();
  const sign=foeSigns[id],p=put(3,2,2),e=spawn(2,id,p.x+(sign.melee?50:430));
  if(sign.passive)fireSeed(put(2,2,0));
  if(['fire','rage'].includes(sign.kind))hurt(e,Math.ceil(e.maxHp/2));
  if(sign.kind==='mend')hurt(e,100);
  let warning,hit;
  const x=id%5*300,y=floor(id/5)*150;
  sheet.fillStyle='#fff3c8';
  sheet.fillText(id+'   '+name+'   '+Math.round(sign.lead*1000)+' ms',x+10,y+21);
  function tile(isHit){
   const left=x+(isHit?151:5);
   sheet.fillStyle=isHit?'#6d994c':'#87b561';
   sheet.fillRect(left,y+27,144,118);
   sheet.drawImage(layer.canvas,818,midY(2)-59,144,118,left,y+27,144,118);
  }
  for(frame=1;frame<=320;frame++){
   engine.stepParticles(game.fx,1/60,false);
   battleStep(1/60);
   if(e.tell&&!warning&&e.tell.q>=.35){
    warning=sample(e,null,.52);
    tile(false);
    clear();drawFoes();
   }
   const fx=game.fx.find(f=>f.kind==='foeStrike'&&f.t===id&&!f.ground&&!f.distance&&!f.bite);
   if(fx){
    hit=sample(e,fx,.34);tile(true);
    const late=sample(e,fx,.86);
    check(late.mask!==hit.mask&&late.leak===0,'impact motion '+id);
    reducedGardenMotion.matches=true;
    const steady=sample(e,fx,.1);
    check(steady.mask===sample(e,fx,.9).mask&&steady.leak===0,'reduced motion '+id);
    reducedGardenMotion.matches=false;
    clear();drawFoes();drawFX();
    break;
   }
  }
  check(warning&&hit,'missing '+name);
  rows.push({id,name,kind:sign.kind,lead:sign.lead,warning,hit,events:events.slice()});
 }
 // Look for any pixel outside the lawn or on health bars at either edge,
 // including bites, multi-lane ground slams and the jump departure point.
 setup();
 clear();
 for(let row=0;row<ROWS;row++){
  for(let col=0;col<COLS;col++)put(3,row,col,false);
  for(const {id} of foeStats)for(const x of [L-2,R+10]){
   const e=spawn(row,id,x);
   e.tell={q:.91,released:true};e.hp--;e.biting=true;e.snap=true;
   for(const props of [{},{ground:true},{bite:true},{distance:88}]){
    const f={t:id,x,y:midY(row),...props};
    at(x,f.y);drawFoeStrike(f,.4);end();
   }
  }
 }
 foeSkillFX.warnings(game.foes);
 const boundary=scan();
 check(!boundary.leak&&boundary.pixels>10000,'boundary leak '+boundary.leak);
 // The rear wall should become the new target on the very next paint.
 setup();
 const king=spawn(2,9,1130),front=put(3,1,5),rear=put(3,1,2);
 const ignored=put(4,1,7);
 hurt(king,910);battleStep(1/60);
 const lit=p=>layer.getImageData(p.x-50,p.y+15,100,25).data.some((v,i)=>i%4===3&&v);
 clear();foeSkillFX.warnings(game.foes);
 check(lit(front)&&!lit(rear)&&!lit(ignored),'front line prediction');
 front.hp=0;king.freeze=.5;
 clear();foeSkillFX.warnings(game.foes);
 check(!lit(front)&&lit(rear),'stale front');
 const frozen=scan();
 for(let i=0;i<24;i++)battleStep(1/60);
 clear();foeSkillFX.warnings(game.foes);
 check(scan().mask===frozen.mask,'frozen warning drift');
 hurt(king,2000);
 clear();foeSkillFX.warnings(game.foes);
 check(!scan().pixels&&events.length===1,'ghost hit or warning on death');
 setup();
 const a=spawn(0,12,960),b=spawn(0,0,700),d=spawn(1,0,700);
 b.hp--;d.hp--;a.tell={q:.57,released:false};
 clear();foeSkillFX.warnings(game.foes);
 const marked=e=>lit({x:e.x,y:midY(e.row)});
 check(!marked(a)&&marked(b)&&!marked(d),'local heal scope');
 a.t=25;
 clear();foeSkillFX.warnings(game.foes);
 check(marked(b)&&marked(d),'global heal scope');
 setup();
 const jumper=spawn(4,24,950),wall=put(3,4,4);
 wall.x=870;jumper.tell={q:.83,released:true};
 clear();foeSkillFX.warnings(game.foes);
 const point=x=>layer.getImageData(x-10,midY(4)+23,20,14).data.some((v,i)=>i%4===3&&v);
 check(point(930)&&!point(862),'blocked jump');
 wall.hp=0;clear();foeSkillFX.warnings(game.foes);
 check(point(862),'open jump');
 // A pressure spell targets all eligible plants. A line strike takes only
 // the living front. The foot markers must keep following digs and deaths.
 setup();
 const gust=spawn(1,22,1110);
 gust.tell={q:.4,released:false};
 const p=put(1,1,1),q=put(3,1,3),bomb=put(4,1,5),other=put(2,2,2);
 for(const [id,expected] of [[22,'1100'],[30,'1101'],[39,'0100'],[40,'0101']]){
  gust.t=id;
  clear();foeSkillFX.warnings(game.foes);
  check([p,q,bomb,other].map(o=>Number(lit(o))).join('')===expected,'target selection '+id);
 }
 // When casters stack, the final boss must keep its badge in either input
 // order. Compare the inside of the opaque badge, excluding the transparent
 // corners where a defender's ward can legitimately show through.
 setup();
 const stack=[0,7,49,3].map(id=>spawn(2,id,910));
 for(const e of stack)e.tell={q:.6,released:false};
 const badgeImage=foes=>{
  clear();foeSkillFX.warnings(foes);
  return layer.getImageData(856,midY(2)-46,24,24).data;
 };
 const top=badgeImage([stack[2]]);
 check(top.some(v=>v),'missing boss badge');
 for(const crowd of [stack,stack.slice().reverse()]){
  const visible=badgeImage(crowd);
  check(top.every((v,i)=>v===visible[i]),'covered boss badge');
 }
 // A warning and a real bite may coexist. The ordinary bite telegraph
 // must disappear when there is no live wall left to receive it.
 setup();
 const active=spawn(2,5,midX(3)+50),food=put(3,2,3);
 active.snap=true;active.biting=true;active.bite=.1;
 clear();foeSkillFX.warnings(game.foes);
 check(scan().pixels>100,'missing bite');
 food.hp=0;clear();foeSkillFX.warnings(game.foes);
 check(!scan().pixels,'bite on dead plant');
 return {rows,boundary,sheet:png(sheet),...crowd()};

 function crowd(){
  setup();
  const ids=[49,3,13,17,5,25,38,10,12,29,9,40,35,16,31,30,23,21,22,1,14,20,46,27,26];
  for(let row=0;row<ROWS;row++){
   for(let col=0;col<4;col++)put(col===3?3:1,row,col,false);
   for(let j=0;j<5;j++){
    const e=spawn(row,ids[row*5+j],806+j*117);
    e.tell={q:.3+j*.16,released:j===4};e.hp-=45;
   }
  }
  function measure(actors){
   const times=[];
   for(let n=0;n<80;n++){
    for(let i=0;i<actors.length;i++){
     const tell=actors[i].tell;
     tell.q=((n+i*7)%41)/40;
     tell.released=tell.q>=.8;
    }
    clear();
    const start=performance.now();
    foeSkillFX.warnings(actors);
    layer.getImageData(L,T,1,1);
    if(n>=8)times.push(performance.now()-start);
   }
   times.sort((a,b)=>a-b);
   return {n:times.length,median:times[36],p95:times[68]};
  }
  const timing={one:measure(game.foes.slice(0,1)),five:measure(game.foes.slice(0,5)),all:measure(game.foes)};
  for(let i=0;i<game.foes.length;i++)game.foes[i].tell={q:.3+i%5*.16,released:i%5===4};
  clear();foeSkillFX.warnings(game.foes);
  const coverage=scan();
  check(!coverage.leak&&coverage.peakRow<CH*(R-L)*.25,'crowded lane coverage');
  clear();
  for(let i=0;i<ROWS;i++)for(let j=0;j<COLS;j++){
   layer.fillStyle=(i+j)%2?'#7ca853':'#8fb756';
   layer.fillRect(L+j*CW,T+i*CH,CW,CH);
  }
  drawGarden(null);drawFoes();
  const board=surface(R-L,B-T);
  board.drawImage(layer.canvas,L,T,R-L,B-T,0,0,R-L,B-T);
  return {crowd:png(board),coverage,timing};
 }
}

async function main(){
 const browser=await require('playwright')[kind].launch(kind==='chromium'?{channel:'msedge'}:{});
 try{
  const page=await browser.newPage();
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const art=['normal','cone','bucket','runner','dancer','giant','boss','flag'].map(s=>'zombie-'+s)
   .concat(['plant-wallnut','plant-peashooter']);
  const tags=art.map(name=>'<img hidden id="'+name+'" src="data:image/webp;base64,'+
   fs.readFileSync(path.join(root,'src','art',name+'.webp')).toString('base64')+'">').join('');
  await page.setContent('<canvas width="1440" height="864" id="game"></canvas><div id="a11y"></div>'+tags);
  await page.evaluate(()=>Promise.all(Array.from(document.images,img=>img.decode())));
  await page.addScriptTag({content:"'use strict';window.inspectFoes="+inspect.toString().replace('/*COMBAT*/',()=>combat)});
  assert.deepEqual(errors,[]);
  const {sheet,crowd,...report}=await page.evaluate(()=>window.inspectFoes());
  const {rows}=report;
  assert.equal(rows.length,50);
  assert.deepEqual(Array.from(files['foe-skill-fx'].matchAll(/\/\/ (\S+) · (.+)/g),m=>m[1]),rows.map(r=>r.name));
  for(const r of rows){
   assert.deepEqual(r.events.map(e=>e.name),['charge','release','hit'].map(s=>'foe:'+r.id+':'+s));
   const [a,b,d]=r.events.map(e=>e.frame);
   assert.ok(a<b&&b<d,r.name);
   for(const shot of [r.warning,r.hit])assert.ok(shot.pixels>100&&shot.leak===0,r.name);
  }
  for(const key of ['warning','hit'])assert.equal(new Set(rows.map(r=>r[key].mask)).size,50,key);
  fs.mkdirSync(out,{recursive:true});
  for(const [file,data] of Object.entries({sheet,crowd}))fs.writeFileSync(path.join(out,file+'.png'),Buffer.from(data,'base64'));
  assert.deepEqual(errors,[]);
  fs.writeFileSync(path.join(out,'report.json'),JSON.stringify({kind,hashes,...report,errors},null,2));
  console.log('PASS',kind,'50 casters, 50 distinct masks per phase, 150 timed events,',
   'boundary',report.boundary,'crowd',report.coverage,'draw+readback ms',report.timing);
 }finally{await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1});
