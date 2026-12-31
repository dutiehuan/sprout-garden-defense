// Run after foe-skill-timeline.cjs. This is a source-level rehearsal. It
// never opens the user's save, runs a build, or writes a game entry point.
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {createHash}=require('node:crypto'),{pathToFileURL}=require('node:url');
const root=path.join(__dirname,'..'),out=path.resolve(root,process.env.FOE_TEST_DIR||'.build','foe-skill-performance');
const read=n=>fs.readFileSync(path.join(root,'src',n+'.js'),'utf8').replaceAll('\r\n','\n');
const inputs=['engine','canvas','roster','levels','sprites','abilities','units','foe-skill-fx','foe-skill-performance','battle'];
const modules=Object.fromEntries(inputs.map(n=>[n,read(n)]));
const hash=s=>createHash('sha256').update(s).digest('hex');
const hashes=Object.fromEntries(inputs.map(n=>[n,hash(modules[n])]));
const {casts}=JSON.parse(fs.readFileSync(path.join(out,'audio/timing.json'),'utf8'));
const labels=source=>Array.from(source.matchAll(/\/\/ (\S+) · (.+)/g),m=>m.slice(1));
const poses=labels(modules['foe-skill-performance']),sounds=labels(read('foe-skill-sound'));
const combat=inputs.map(n=>modules[n]).join('\n');
function scene(){
 /*SOURCE*/
 const reducedGardenMotion={matches:false},images=new Map(),events=[],scenes=[];
 let frame=0,illustrated=true;
 const sound=name=>{if(name.startsWith('foe:'))events.push([name,frame])};
 const clayImage=name=>illustrated?images.get(name):null;
 function canvas(w,h){
  const el=document.createElement('canvas');el.width=w;el.height=h;
  const pen=el.getContext('2d',{willReadFrequently:true});
  pen.lineCap=pen.lineJoin='round';
  return pen;
 }
 const tile=canvas(600,164),mask=canvas(1440,864);
 function requireTest(ok,msg){if(!ok)throw Error(msg)}
 function pixels(x,y,w,h){
  const data=c.getImageData(x,y,w,h).data;
  let total=0;
  for(let i=3;i<data.length;i+=4)if(data[i])total++;
  return total;
 }
 function make(id){
  Math.random=seeded(350+id);
  const index=id<11?Number(id===10):2+foeStats[id].world;
  reset(index*5+1);game.phase='play';game.gold=500;
  for(const key of ['plants','foes','fx','shots','drops'])game[key]=[];
  frame=0;events.length=0;ambient=0;
  const sign=foeSigns[id],p=put(3,2,2,false),e=spawn(2,id,p.x+(sign.melee?50:430));
  if(sign.passive)fireSeed(put(2,2,0,false));
  if(sign.kind==='fire'||sign.kind==='rage')hurt(e,Math.ceil(e.maxHp/2));
  if(sign.kind==='mend')hurt(e,100);
  return e;
 }
 function step(){
  frame++;ambient=frame/60;
  plantStep(1/60,false);battleStep(1/60);
 }
 function test(){
  const curves=new Set();
  let changes=0,clay=0;
  c=mask;
  for(const {id,name} of foeStats){
   const e=make(id);e.tell={q:0,released:false};
   const transforms=[];
   for(const q of [0,.19,.46,.65,.76,.88,.94,1]){
    e.tell.q=q;
    for(const pivot of [0,20]){
     c.save();foeSkillPerformance.pose(e,pivot);
     const {a,b,c:k,d,e:x,f:y}=c.getTransform();
     requireTest(Math.abs(x+k*pivot)<.0001&&Math.abs(y+d*pivot-pivot)<.0001,'moving pivot '+id);
     transforms.push([a,b,k,d]);
     c.restore();
    }
   }
   curves.add(JSON.stringify(transforms));
   const signature=()=>{
    c.clearRect(0,0,1440,864);foeArt(e,0);
    const rgba=c.getImageData(e.x-90,midY(2)-100,180,160).data;
    let n=0;
    for(const v of rgba)n=Math.imul(n^v,16777619);
    return n;
   };
   const modes=foeIllustrations[id]?[true,false]:[false];
   for(const mode of modes){
    illustrated=mode;if(mode)clay++;
    e.tell=null;const base=signature();
    e.tell={q:.57,released:false};
    requireTest(signature()!==base,'no movement '+name);
    changes++;
    reducedGardenMotion.matches=true;
    requireTest(signature()===base,'moving in reduced mode '+name);
    reducedGardenMotion.matches=false;
    e.flash=0;e.freeze=.5;const first=signature();
    for(let j=0;j<24;j++)step();
    requireTest(signature()===first,'frozen drift '+name);
    e.freeze=0;
   }
   // A neighbour with no cast still owns its vulnerability star.
   e.x=995;e.mark=1;e.tell={q:.91,released:true};
   for(const pos of [995,R-5]){
    c.clearRect(0,0,1440,864);e.x=pos;
    foeSkillFX.warnings(game.foes);
    requireTest(!pixels(pos-42,midY(2)-37,24,22),'mark obscured '+id);
    requireTest(pixels(pos-100,midY(2)-56,165,24)>130,'lost warning '+id);
   }
  }
  illustrated=true;
  const e=make(9),p=game.plants[0];
  e.x=p.x+54;e.tell={q:.68,released:false};p.windup={left:.5,manual:true};
  c.clearRect(0,0,1440,864);foeSkillFX.warnings(game.foes);
  requireTest(!pixels(p.x-40,p.y-51,80,43)&&pixels(e.x+24,p.y-50,36,30)>640,'plant channel');
  const healer=make(25);
  for(const q of [.02,.35,.7,.98]){
   c.clearRect(0,0,1440,864);
   at(healer.x,midY(2));drawFoeStrike({t:25,x:healer.x,y:midY(2)},q);end();
   requireTest(!pixels(healer.x-22,midY(2)-36-Math.round(20*q),44,24),'heal text');
  }
  requireTest(curves.size===50&&changes===58&&clay===8,'gesture coverage '+curves.size);
  return {curves:curves.size,changes,clay,markChecks:100,healChecks:4};
 }
 function take({id,firstFrame,frames,save}){
  const e=make(id),sign=foeSigns[id],map=game.level.map;
  const left=sign.melee?344:532,top=midY(2)-91;
  if(!scenes[map.index]){
   c=scenes[map.index]=canvas(1440,864);lawn();
  }
  // Stop just after the longest ground strike but before the next bite.
  const last=frames[2]+(sign.melee?24:28),cols=6,n=last+1;
  const strip=save?canvas(cols*600,Math.ceil(n/cols)*164):null;
  const wanted=new Set([0,Math.floor(frames[1]*.65),frames[1],frames[2],frames[2]+8,last]);
  let paints=0;
  for(let i=1;i<=firstFrame+last;i++){
   step();
   const k=i-firstFrame;
   if(k<0||!save&&!wanted.has(k))continue;
   const before=JSON.stringify(game),count=events.length;
   c=tile;c.drawImage(scenes[map.index].canvas,-left,-top);
   c.save();c.translate(-left,-top);drawGarden(null);drawFoes();drawFX();c.restore();
   requireTest(c.getTransform().isIdentity&&c.globalAlpha===1,'unbalanced '+id);
   requireTest(count===events.length&&before===JSON.stringify(game),'draw changed simulation '+id);
   paints++;
   if(save)strip.drawImage(tile.canvas,k%cols*600,Math.floor(k/cols)*164);
  }
  return {events,n,paints,data:save?strip.canvas.toDataURL('image/jpeg',.92).split(',')[1]:null};
 }
 for(const img of document.images)images.set(img.id,img);
 return {test,take};
}
function gallery(entries){
 const markup='<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
  '<title>萌芽保卫战 · 僵灵技能回放</title><style>'+
  '*{box-sizing:border-box}body{margin:0;background:#102a29;color:#fcf4da;font:16px/1.55 system-ui,"Microsoft YaHei",sans-serif}'+
  'main{max-width:980px;margin:auto;padding:clamp(12px,4vw,42px)}h1{font-size:clamp(23px,4vw,36px);margin:.4em 0}h2,p{margin:.4em 0}'+
  'small,output{color:#c2eab9}section{background:#21413b;padding:clamp(12px,3vw,26px);border-radius:22px;border:1px solid #41655a;margin:20px 0}'+
  'canvas{display:block;width:100%;height:auto;border-radius:14px;margin:15px 0;background:#152e2b}nav{display:flex;align-items:center;gap:9px;flex-wrap:wrap}'+
  'button,select{font:inherit;font-weight:bold;color:#fff8dd;background:#33584d;border:1px solid #678f74;border-radius:12px;padding:9px 14px;max-width:100%}'+
  'button{cursor:pointer}button:disabled{opacity:.5}button:focus-visible,select:focus-visible{outline:3px solid white}#play,[aria-pressed=true]{background:#ffd47c;color:#432817;border-color:#ffe8ad}'+
  'select{flex:auto;min-width:120px}input{accent-color:#ffd47c;width:100%;margin:12px 0}output{font-variant-numeric:tabular-nums;margin-left:auto}'+
  'aside{display:grid;grid-template-columns:repeat(auto-fit,minmax(114px,1fr));gap:7px}aside button{font-size:14px;padding:9px 3px}strong{color:#ffdb8d}'+
  '</style><main><small>萌芽保卫战　/　冒险模式　/　50 种僵灵</small><h1>技能声画回放</h1>'+
  '<nav><button id="prev" aria-label="上一种">←</button><select aria-label="选择僵灵" id="choice"></select><button id="next" aria-label="下一种">→</button></nav>'+
  '<section><h2 id="title"></h2><p id="pose"></p><canvas width="600" height="164" aria-label="战斗行回放"></canvas>'+
  '<nav><button id="play" disabled>播放整招</button><button id="one" aria-pressed="true">1 倍</button><button id="two" aria-pressed="false">2 倍</button><output></output></nav>'+
  '<input type="range" aria-label="逐帧查看" id="seek" min="0" value="0"><p id="sound"></p><small id="detail"></small></section>'+
  '<p>选择僵灵后点击播放，拖动进度条可静音逐帧检查。画面截取游戏中的一行，声音只保留本次技能，末帧停留至余音结束。</p>'+
  '<small>桌面离线测试样本。前摇为设定上限，实际触发以战斗帧为准。真机听感与美术签核待验。</small><aside></aside></main>';
 return markup+'<script>('+player.toString()+')('+JSON.stringify(entries)+')</script></html>';
}
function player(rows){
 const get=id=>document.getElementById(id),choice=get('choice'),seek=get('seek'),play=get('play');
 const ctx=document.querySelector('canvas').getContext('2d'),status=document.querySelector('output');
 const audio=new Audio();audio.volume=.48;
 let id=9,rate=1,image,raf=0;
 const current=()=>rows[id];
 function draw(k){
  if(!image.complete||!image.naturalWidth)return;
  const {n,frames}=current();
  k=Math.max(0,Math.min(n-1,k));seek.value=k;
  ctx.drawImage(image,k%6*600,Math.floor(k/6)*164,600,164,0,0,600,164);
  status.value=(k<frames[1]?'蓄力':k<frames[2]?'释放':k===frames[2]?'结算':'余效')+'　'+k+' / '+(n-1)+' 帧';
 }
 function pause(){
  cancelAnimationFrame(raf);audio.pause();play.textContent='播放整招';
 }
 function tempo(v){
  pause();rate=v;
  for(const el of ['one','two'])get(el).setAttribute('aria-pressed',String((el==='one'?1:2)===v));
  audio.src='audio/'+id+'-'+v+'.wav';
 }
 function choose(next){
  id=(next+rows.length)%rows.length;choice.value=id;
  tempo(rate);
  const r=current();seek.max=r.n-1;
  get('title').textContent=r.name+' · '+r.pose;
  get('pose').textContent='前摇 '+Math.round(r.lead*1000)+' 毫秒　·　释放第 '+r.frames[1]+' 帧　·　结算第 '+r.frames[2]+' 帧';
  get('sound').textContent=r.sound;
  get('detail').textContent='从蓄力起算，每秒 60 个战斗帧。音画均由同一组实测事件驱动。';
  [...document.querySelectorAll('aside button')].forEach((b,i)=>b.setAttribute('aria-pressed',String(i===id)));
  play.disabled=true;
  const img=image=new Image();
  img.onload=()=>{if(image===img){draw(Math.floor(r.frames[1]*.68));play.disabled=false}};
  img.src=id+'.jpg';
 }
 for(const row of rows){
  choice.add(new Option(String(row.id).padStart(2,'0')+'   '+row.name,row.id));
  const b=document.createElement('button');b.textContent=row.name;b.onclick=()=>choose(row.id);document.querySelector('aside').appendChild(b);
 }
 function step(){
  draw(Math.floor(audio.currentTime*rate*60));
  if(!audio.paused)raf=requestAnimationFrame(step);
 }
 play.onclick=async()=>{
  if(!audio.paused){pause();return}
  audio.currentTime=0;draw(0);
  try{await audio.play();play.textContent='停止';step()}catch(e){
   if(e.name!=='AbortError')get('detail').textContent='当前浏览器未能播放音频，仍可拖动查看画面。';
  }
 };
 audio.onended=()=>{pause();draw(current().n-1)};
 get('prev').onclick=()=>choose(id-1);get('next').onclick=()=>choose(id+1);
 get('one').onclick=()=>tempo(1);get('two').onclick=()=>tempo(2);
 choice.onchange=()=>choose(Number(choice.value));seek.oninput=()=>{pause();draw(Number(seek.value))};
 document.onvisibilitychange=()=>{if(document.hidden)pause()};
 choose(id);
}
async function verify(page){
 await page.goto(pathToFileURL(path.join(out,'index.html')).href);
 assert.equal(await page.locator('option').count(),50);
 for(const [width,height] of [[360,780],[844,390]]){
  await page.setViewportSize({width,height});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 }
 for(const id of [0,25,49]){
  await page.selectOption('#choice',String(id));
  await page.waitForSelector('#play:enabled');
  // The file viewer draws a sibling JPEG. A file: URL cannot read its
  // pixels back via getImageData. Inspect the composited view instead.
  const shot=await page.locator('canvas').screenshot();
  assert.ok(shot.length>10000,'empty replay '+id);
  if(id===49)fs.writeFileSync(path.join(out,'preview-'+page.viewportSize().width+'.png'),shot);
 }
 await page.click('#two');
 await page.click('#play');
 await page.waitForFunction(()=>document.querySelector('#detail').textContent.includes('未能播放')||
  (document.querySelector('#play').textContent==='播放整招'&&
   +document.querySelector('#seek').value===+document.querySelector('#seek').max),null,{timeout:6000});
 const played=!(await page.locator('#detail').innerText()).includes('未能播放');
 if(!played){
  await page.locator('#seek').evaluate(el=>{el.value=el.max;el.dispatchEvent(new Event('input'))});
  assert.match(await page.locator('output').innerText(),/余效/);
 }
 return played;
}
async function run(){
 const kind=process.argv[2]||'chromium',save=kind==='chromium';
 assert.ok(save||kind==='webkit');
 const browser=await require('playwright')[kind].launch(save?{channel:'msedge'}:{});
 try{
  const page=await browser.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const names=['normal','cone','bucket','runner','dancer','giant','boss','flag'].map(s=>'zombie-'+s).concat('plant-wallnut','plant-snowpea');
  const imgs=names.map(n=>'<img hidden id="'+n+'" src="data:image/webp;base64,'+fs.readFileSync(path.join(root,'src/art',n+'.webp')).toString('base64')+'">');
  await page.setContent('<canvas id="game"></canvas><div id="a11y"></div>'+imgs.join(''));
  await page.evaluate(()=>Promise.all(Array.from(document.images,i=>i.decode())));
  await page.addScriptTag({content:"'use strict'; window.scene=("+scene.toString().replace('/*SOURCE*/',()=>combat)+')();'});
  assert.deepEqual(errors,[]);
  const result=await page.evaluate(()=>window.scene.test());
  const entries=[];
  for(const {id,name,firstFrame,frames,lead,takes} of casts){
   const {events,n,paints,data}=await page.evaluate(o=>window.scene.take(o),{id,firstFrame,frames,save});
   assert.deepEqual(events,['charge','release','hit'].map((s,i)=>['foe:'+id+':'+s,firstFrame+frames[i]]));
   assert.equal(poses[id][0],name);assert.equal(sounds[id][0],name);
   for(const rate of [1,2]){
    const take=takes[rate];
    assert.equal(hash(fs.readFileSync(path.join(out,'audio',take.file)).subarray(44)),take.sha256);
    assert.deepEqual(take.starts,frames.map(x=>x/(rate*60)));
   }
   if(save)fs.writeFileSync(path.join(out,id+'.jpg'),Buffer.from(data,'base64'));
   entries.push({id,name,frames,lead,n,paints,pose:poses[id][1],sound:sounds[id][1]});
  }
  assert.equal(entries.length,50);
  if(save)fs.writeFileSync(path.join(out,'index.html'),gallery(entries));
  if(fs.existsSync(path.join(out,'index.html')))result.played=await verify(page);
  if(save)assert.equal(result.played,true,'Edge audio replay');
  assert.deepEqual(errors,[]);
  const summary={browser:browser.version(),...result,hashes,paints:entries.reduce((s,e)=>s+e.paints,0),errors};
  fs.writeFileSync(path.join(out,kind+'.json'),JSON.stringify({...summary,entries},null,2));
  console.log(kind,JSON.stringify({...summary,hashes:undefined}));
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1});
