// Run .build/electron/electron.exe tests/orientation-acceptance.cjs after building the HTML.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {app,BrowserWindow}=require('electron');
const root=path.resolve(__dirname,'..'),out=path.resolve(process.env.ORIENTATION_TEST_DIR||path.join(root,'.build/rotation-final/orientation'));
assert.ok(out.startsWith(path.join(root,'.build')+path.sep),'orientation report must stay under .build');
fs.mkdirSync(out,{recursive:true});
const entry=path.join(out,'test.html');
const html=fs.readFileSync(path.join(root,'萌芽保卫战.html'),'utf8');
const marker='reset(profile.last,profile.deck);';
assert.equal(html.split(marker).length,2,'game bootstrap marker missing');

// Run inside the game's closure in a test-only copy. Record the actual glyphs
// and transforms on the current canvas instead of estimating the logo position.
function fixture(){
 const draw=label,title=new Map(),wave=new Map();
 // The menu reuses the same bitmap when the cutout just swaps sides.
 const drawArt=drawMenuArt;
 drawMenuArt=(w,h)=>{title.clear();drawArt(w,h)};
 label=function(text,x,y,...args){
  draw(text,x,y,...args);
  const menu=c.canvas.matches('.menu-art');
  if(menu?!/^[萌芽保卫战]$/.test(text):c.canvas!==view||!/^(击退 |下一波 |第 [23] 波来袭|末波 |最后一波)/.test(text))return;
  const m=c.measureText(text),matrix=c.getTransform(),points=[];
  for(const dx of [-m.actualBoundingBoxLeft,m.actualBoundingBoxRight])
   for(const dy of [-m.actualBoundingBoxAscent,m.actualBoundingBoxDescent])
    points.push(matrix.transformPoint({x:x+dx,y:y+dy}));
  const xs=points.map(p=>p.x),ys=points.map(p=>p.y);
  const key=menu?text:text.startsWith('击退')?'kills':'next';
  (menu?title:wave).set(key,{text,left:min(...xs),right:max(...xs),top:min(...ys),bottom:max(...ys)});
 };
 const rect=e=>e.getBoundingClientRect().toJSON();
 function project([x,y,w,h]){
  const b=rect(view),sx=b.width/view.width,sy=b.height/view.height;
  return {left:b.left+(ox+x*scale)*sx,top:b.top+(oy+y*scale)*sy,
    right:b.left+(ox+(x+w)*scale)*sx,bottom:b.top+(oy+(y+h)*scale)*sy};
 }
 const canvas=e=>({bounds:rect(e),width:e.width,height:e.height});
 window.orientationQA={
  async measure([left=0,top=0,right=0,bottom=0]){
   document.documentElement.style.cssText='--safe-left:'+left+'px;--safe-top:'+top+'px;--safe-right:'+right+'px;--safe-bottom:'+bottom+'px';
   wave.clear();
   // Let resize events, the grid observer and the next paint all run normally.
   for(let i=0;i<4;i++)await new Promise(requestAnimationFrame);
   const state={panel,phase:game.phase,open:sheet.open,w:innerWidth,h:innerHeight,safe:rect(gardenBounds),
    vertical,tall,dpr:devicePixelRatio,garden:canvas(view),
    field:project([0,0,vertical?1216:1440,tall?1940:vertical?1230:864])};
   if(panel==='home'){
    const art=sheet.querySelector('.menu-art');
    return {...state,board:rect(sheet.querySelector('.menu-board')),cover:canvas(sheet.querySelector('.cover')),
      art:canvas(art),title:[...title.values()]};
   }
   const controls={map:navRect('map'),school:navRect('school'),ultimate:navRect('ultimate'),
    atlas:sideRect('atlas'),skill:sideRect('change'),wave:waveRect()};
   const boxes={},hits={};
   for(const [id,b] of Object.entries(controls)){
    const r=boxes[id]=project(b),clientX=(r.left+r.right)/2,clientY=(r.top+r.bottom)/2;
    hits[id]=document.elementFromPoint(clientX,clientY)===view?buttonAt(locate({clientX,clientY})):'obstructed';
   }
   return {...state,boxes,hits,labels:Object.fromEntries(wave)};
  },
  battle(scene){
   closePanel();reset(50);resize();start();game.kills=game.total-1;game.questionWait=60;
   if(scene==='battle')return;
   // Freeze only the game clock. Keep repainting on each orientation change
   // while the short-lived wave notification and a separate tip coexist.
   tick=()=>{};
   const {times}=game;
   game.time={incoming:times[1],third:times[2],warning:times[3]-4,finalSecond:times[3]-.2,last:times[3]}[scene];
   game.index=game.queue.findIndex(n=>n.time>=game.time);
   game.wave=scene==='incoming'?1:scene==='third'?2:3;
   waveStep(1/60);
   if(scene==='finalSecond')game.banner=0;
   note('第 1 行缺少火力，记得补防！',4);
  }
 };
}
fs.writeFileSync(entry,html.replace(marker,()=> '('+fixture.toString()+')();'+marker));

function inside(a,b){
 return a.left>=b.left-1&&a.right<=b.right+1&&a.top>=b.top-1&&a.bottom<=b.bottom+1;
}
function separate(a,b){
 return a.right<=b.left||b.right<=a.left||a.bottom<=b.top||b.bottom<=a.top;
}
function check(s,scene,[w,h,l=0,t=0,r=0,b=0]){
 const at=scene+' '+w+'x'+h;
 assert.ok(Math.abs(s.w-w)<=1&&Math.abs(s.h-h)<=1,at+' viewport '+s.w+'x'+s.h);
 assert.ok(inside(s.safe,{left:l,top:t,right:w-r,bottom:h-b}),at+' safe area');
 assert.ok(Math.abs(s.field.left+s.field.right-s.safe.left-s.safe.right)<=2&&
   Math.abs(s.field.top+s.field.bottom-s.safe.top-s.safe.bottom)<=2,at+' stale safe-area offset');
 assert.equal(s.vertical,s.safe.width/s.safe.height<1.08,at+' vertical');
 assert.equal(s.tall,s.safe.width/s.safe.height<.69,at+' tall');
 assert.equal(s.open,scene==='home',at+' dialog');
 assert.equal(s.panel,scene==='home'?'home':'',at+' panel');
 const pixels=c=>({left:0,top:0,right:c.width,bottom:c.height});
 const dpr=Math.min(2,s.dpr);
 for(const c of [s.garden,s.art,s.cover].filter(Boolean)){
  assert.ok(c.width&&c.height,at+' empty canvas');
  assert.equal(c.width,Math.round(c.bounds.width*dpr),at+' bitmap width');
  assert.equal(c.height,Math.round(c.bounds.height*dpr),at+' bitmap height');
 }
 if(scene==='home'){
  assert.ok(inside(s.board,s.safe)&&inside(s.art.bounds,s.safe),at+' unsafe menu');
  assert.ok(separate(s.board,s.art.bounds),at+' board covers art');
  assert.equal(s.title.map(g=>g.text).join(''),'萌芽保卫战',at+' missing title');
  for(const g of s.title)assert.ok(inside(g,pixels(s.art)),at+' clipped title '+g.text);
  return;
 }
 assert.equal(s.phase,'play',at);
 for(const [id,box] of Object.entries(s.boxes)){
  assert.ok(inside(box,s.safe),at+' unsafe '+id);
  assert.equal(s.hits[id],id==='wave'?'':id,at+' hit '+id);
  for(const [other,otherBox] of Object.entries(s.boxes))
   if(id<other)assert.ok(separate(box,otherBox),at+' overlap '+id+' '+other);
 }
 const {kills,next}=s.labels;
 assert.match(kills?.text||'',/^击退 96 \/ 97$/,at+' missing kill count');
 if(scene==='battle')assert.match(next?.text||'',/^下一波 \d\d:\d\d$/,at+' missing countdown');
 else assert.equal(next?.text,{incoming:'第 2 波来袭',third:'第 3 波来袭',warning:'末波 00:04',
  finalSecond:'末波 00:01',last:'最后一波'}[scene],at+' wrong wave notice');
 const bar=s.boxes.wave,center=(bar.left+bar.right)/2;
 for(const [label,slot] of [[kills,{...bar,right:center}],[next,{...bar,left:center}]]){
  const {bounds,width,height}=s.garden;
  const x=p=>bounds.left+p*bounds.width/width,y=p=>bounds.top+p*bounds.height/height;
  assert.ok(inside({left:x(label.left),right:x(label.right),top:y(label.top),bottom:y(label.bottom)},slot),
   at+' outside wave column '+label.text);
 }
}

app.disableHardwareAcceleration();
app.setPath('userData',fs.mkdtempSync(path.join(out,'profile-')));
app.commandLine.appendSwitch('force-device-scale-factor','1.5');
app.whenReady().then(async()=>{
 const win=new BrowserWindow({show:false,frame:false,width:390,height:844,useContentSize:true,
  webPreferences:{contextIsolation:true,sandbox:true,backgroundThrottling:false}});
 const js=code=>win.webContents.executeJavaScript(code,true);
 await win.loadFile(entry);
 const sizes=[[390,844,0,47,0,34],[844,390,47,0,0,21],[844,390,0,0,47,21],
  [320,568],[568,320],[480,280],[600,590],[650,590],[600,900],[1200,720],[390,844]];
 const report=[];
 const sha256=createHash('sha256').update(html).digest('hex');
 for(const scene of ['home','battle','incoming','third','warning','finalSecond','last']){
  if(scene!=='home')await js('orientationQA.battle('+JSON.stringify(scene)+')');
  for(const size of sizes){
   win.setContentSize(size[0],size[1]);
   const s=await js('orientationQA.measure('+JSON.stringify(size.slice(2))+')');
   report.push({scene,sha256,...s});
   fs.writeFileSync(path.join(out,'report.json'),JSON.stringify(report,null,2));
   check(s,scene,size);
  }
 }
 console.log('PASS Electron',report.length,'layouts at DPR',report[0].dpr,'menu title, safe area, wave labels and controls');
 app.quit();
}).catch(error=>{console.error(error.stack||error);app.exit(1)});
