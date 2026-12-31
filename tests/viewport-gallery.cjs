// node tests/viewport-gallery.cjs chromium|webkit [entry.html] [output directory]
// Reuse one page and one game session across portrait/landscape changes.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const root=path.resolve(__dirname,'..'),engine=process.argv[2]||'chromium';
assert.ok(['chromium','webkit'].includes(engine));
const source=path.resolve(process.argv[3]||path.join(root,'萌芽保卫战.html'));
const out=path.resolve(process.argv[4]||path.join(root,'.build/gallery-'+engine));
assert.ok(out.startsWith(root+path.sep),'gallery output must stay inside the project');
fs.mkdirSync(out,{recursive:true});
const entry=path.join(out,'gallery-test.html');
const checkOnly=process.env.GALLERY_CHECK_ONLY==='1';
const dpr=Number(process.env.GALLERY_DPR||2);
assert.ok(Number.isFinite(dpr)&&dpr>0);
const html=fs.readFileSync(source,'utf8'),marker='reset(profile.last,profile.deck);';
assert.equal(html.split(marker).length,2,'expected game bootstrap');
// Use the game's own rewards, questions and input handlers in an isolated save.
function fixture(){
 // Keep the browser's end screen open even in a script-created test tab.
 window.close=()=>{};
 // Measure the actual rendered text at the current bitmap transform. A correctly
 // placed status bar alone doesn't prove that both labels fit inside it.
 const drawLabel=label,drawStatus=drawWaveStatus,advance=tick;
 let waveText=[];
 drawWaveStatus=function(){waveText=[];drawStatus()};
 label=function(text,x,y,...args){
  drawLabel(text,x,y,...args);
  if(c.canvas!==view||!/^(击退 |下一波 |最后一波|第 [23] 波来袭|末波 )/.test(text))return;
  const m=c.measureText(text),matrix=c.getTransform();
  const a=matrix.transformPoint({x:x-m.actualBoundingBoxLeft,y:y-m.actualBoundingBoxAscent});
  const b=matrix.transformPoint({x:x+m.actualBoundingBoxRight,y:y+m.actualBoundingBoxDescent});
  waveText.push({text,a,b});
 };
 window.gallery={
  phase:()=>panel||game.phase,
  aiming:()=>game.aiming,
  speed:()=>speed,
  garden(){
   const bounds=view.getBoundingClientRect(),safe=gardenBounds.getBoundingClientRect();
   const project=([x,y,w,h])=>new DOMRect(bounds.left+(ox+x*scale)*bounds.width/view.width,
    bounds.top+(oy+y*scale)*bounds.height/view.height,w*scale*bounds.width/view.width,h*scale*bounds.height/view.height);
   const layout=safe.width/safe.height;
   const wrong=vertical!==(layout<1.08)||tall!==(layout<.69)||
    view.width!==Math.round(bounds.width*ratio)||view.height!==Math.round(bounds.height*ratio)||
    Math.abs(bounds.left+(ox+(vertical?608:720)*scale)/ratio-safe.left-safe.width/2)>1||
    Math.abs(bounds.top+(oy+(tall?970:vertical?615:432)*scale)/ratio-safe.top-safe.height/2)>1;
   const buttons={atlas:sideRect('atlas'),change:sideRect('change'),map:navRect('map'),school:navRect('school'),
    ultimate:navRect('ultimate'),shovel:shovelRect()};
   topIDs.forEach((name,i)=>buttons[name]=toolRect(i));
   for(let i=0;i<SLOT_COUNT;i++)buttons['card'+i]=cardRect(i);
   buttons[game.phase==='play'?'wave':'go']=game.phase==='play'?waveRect():mainRect();
   const rects=Object.entries(buttons).map(([name,box])=>[name,project(box)]);
   const cell=project([midX(0)-(vertical?224:0),midY(4)+fieldY(),0,0]);
   const labels=waveText.map(({text,a,b})=>({text,left:bounds.left+a.x*bounds.width/view.width,
    right:bounds.left+b.x*bounds.width/view.width,top:bounds.top+a.y*bounds.height/view.height,
    bottom:bounds.top+b.y*bounds.height/view.height}));
   return {rects,safe,wrong,cell,labels,planted:findPlant({row:4,col:0})?.t};
  },
  holdBattle(){
   // Screenshots may take longer than the auto-question interval.
   tick=()=>{};
   return [game.ticket,game.casts,game.rules.config.frequency];
  },
  correctAnswer(){
   const q=Study.review(recent.at(-1));
   return [...sheet.querySelectorAll('.choice')].find(b=>b.childNodes[1].textContent===q.choices[q.answer]).dataset.index;
  },
  recover(){
   const retry=game.rules.retry;
   for(let frame=0;frame<retry*60;frame++)advance(1/60);
   return [retry,game.rules.retry,game.ticket,panel];
  },
  randomQuiz(){game.questionWait=.001;advance(1/60);return game.questionWait},
  waveNotice(warning){
   // Hold the short announcement for every screenshot. Enter via waveStep
   // so the text, timing flags and sound all come from the real wave logic.
   tick=()=>{};
   closePanel();reset(50);
   const time=warning?game.times[3]-4:game.times[1];
   const index=game.queue.findIndex(n=>n.time>=time);
   Object.assign(game,{phase:'play',wave:warning?3:1,time,index,kills:index,ratio:index/game.total});
   waveStep(1/60);
   note('第 1 行缺少火力，记得补防！',4);
   resize();render();
  },
  lastWave(){
   tick=advance;
   closePanel();reset(50);
   Object.assign(game,{phase:'play',wave:4,index:game.queue.length,time:game.times[3],warning:true,
    kills:game.total-1,ratio:(game.total-1)/game.total,questionWait:38});
   resize();render();
  },
  wrongAnswer(){
   const q=Study.review(recent.at(-1));
   return [...sheet.querySelectorAll('.choice')].find(b=>b.childNodes[1].textContent!==q.choices[q.answer]).dataset.index;
  },
  result(win){
   closePanel();reset(5);
   profile.last=profile.open=5;profile.best.fill(0).fill(3,0,4);
   profile.cards.splice(0,profile.cards.length,...Profile.rewards.slice(0,4).flat());
   Object.assign(game,{phase:'play',time:135,kills:game.total-(win?0:4),harvest:12550,answered:12,right:10});
   resize();render();finishGame(win);
  }
 };
}
// Freeze only the arena clock between captures. Advance the real frame callback
// to reach the ranking screen without letting a slow screenshot change a round.
// Substitute only the device insets, so every panel still uses the production
// CSS expressions. Change the cutout side without changing the viewport size.
const injected=html.replace(/env\(safe-area-inset-(left|right|top|bottom),0px\)/g,'var(--test-$1,0px)')
 .replace(marker,()=> '('+fixture.toString()+')();'+marker)
 .replaceAll("frameId=engine.next('arena',animate);",'pendingFrame=animate;')
 .replace('const initial=battle.start();',`
  let pendingFrame,stampMs=1000;
  window.finishArena=()=>{
   for(let i=0;i<2000&&pendingFrame;i++){
    const frame=pendingFrame;pendingFrame=null;frame(stampMs+=100);
   }
  };
  const initial=battle.start();`);
assert.ok(injected.includes('pendingFrame=animate;'));
fs.writeFileSync(entry,injected);

function inspect({id,expected,insets}){
 const panel=window.gallery.phase(),issues=[];
 const viewport={left:0,top:0,right:innerWidth,bottom:innerHeight};
 const [left,top,right,bottom]=insets;
 const usable={left,top,right:innerWidth-right,bottom:innerHeight-bottom};
 const rect=el=>el.getBoundingClientRect();
 const inside=(a,b)=>a.left>=b.left-1&&a.right<=b.right+1&&a.top>=b.top-1&&a.bottom<=b.bottom+1;
 const overlap=(a,b)=>Math.min(a.right,b.right)-Math.max(a.left,b.left)>1&&
   Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>1;
 const name=el=>el.getAttribute('aria-label')||el.className||el.textContent.trim().slice(0,12)||el.tagName;
 const active=document.querySelector('main.people-defense-screen,dialog[open]')||document.querySelector('#game');
 const list=selector=>[...active.querySelectorAll(selector)].filter(el=>el.getClientRects().length&&getComputedStyle(el).visibility!=='hidden');
 if(panel!==expected)issues.push('expected '+expected+', found '+panel);
 const safeBox=rect(document.getElementById('garden-safe'));
 if(!inside(safeBox,usable)||!inside(usable,safeBox))issues.push('stale safe area');
 if(active.matches('dialog')&&panel!=='home'&&!inside(rect(active),usable))issues.push('unsafe dialog');
 if(panel==='settings'){
  const view=document.querySelector('#game'),ctx=view.getContext('2d');
  for(const [x,y] of [[.05,.05],[.5,.5],[.95,.95]]){
   const rgb=ctx.getImageData(view.width*x,view.height*y,1,1).data;
   if(!(rgb[0]||rgb[1]||rgb[2]))issues.push('blank settings backdrop');
  }
 }
 if(!inside(rect(active),viewport)||!active.clientHeight||!active.clientWidth)issues.push('viewport');
 if(active.matches('canvas')){
  if(!active.width||!active.height||document.elementFromPoint(innerWidth/2,innerHeight/2)!==active)issues.push('canvas');
  const {rects,safe,wrong,labels}=window.gallery.garden();
  if(wrong)issues.push('stale garden layout');
  for(const [i,[key,r]] of rects.entries()){
   if(!inside(r,safe))issues.push('unsafe '+key);
   for(const [other,b] of rects.slice(0,i))if(overlap(r,b))issues.push(key+' overlaps '+other);
  }
  const wave=rects.find(([name])=>name==='wave')?.[1].toJSON();
  if(wave){
   const mid=wave.x+wave.width/2;
   const notice={incoming:'第 2 波来袭',warning:'末波 00:04',last:'最后一波'}[id];
   if(labels.length!==2||!/^击退 \d+ \/ \d+$/.test(labels[0].text)||
      !(notice?labels[1].text===notice:/^下一波 \d\d:\d\d$/.test(labels[1].text)))issues.push('missing wave labels');
   for(const [i,box] of labels.entries()){
    if(!(box.right>box.left&&box.bottom>box.top)||!inside(box,i?{...wave,left:mid+1}:{...wave,right:mid-1}))issues.push('wave text outside column');
   }
  }
  return {panel,controls:rects.length,scroll:0,wave,labels:wave?labels:undefined,issues};
 }
 const content=active.querySelector('.content'),scroll=content?content.scrollHeight-content.clientHeight:0;
 // Check feedback before the general list checks scroll buttons into view.
 if(panel==='quiz'&&active.querySelector('[data-next]')){
  const next=active.querySelector('[data-next]'),r=rect(next);
  if(!inside(r,usable)||!next.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)))issues.push('hidden quiz action');
  if(!inside(rect(content.querySelector('.explain h2')),rect(content)))issues.push('hidden quiz result');
 }
 if(scroll>1&&['home','unit','pause','result'].includes(panel))issues.push('unexpected scroll '+scroll);
 if(scroll>1&&!['auto','scroll'].includes(getComputedStyle(content).overflowY))issues.push('clipped vertical list');
 if(panel==='home'){
  const art=active.querySelector('.menu-art'),bounds=rect(art);
  if(!art.dataset.ready||!bounds.width||!bounds.height||!inside(bounds,usable)||!inside(rect(active.querySelector('.menu-board')),usable)||
    Math.abs(art.width-bounds.width*Math.min(2,devicePixelRatio))>1||Math.abs(art.height-bounds.height*Math.min(2,devicePixelRatio))>1||
    overlap(bounds,rect(active.querySelector('.menu-board'))))issues.push('menu canvas');
 }
 if(panel==='map'){
  const terrain=active.querySelector('.terrain'),bounds=rect(terrain);
  const left=bounds.left+terrain.clientLeft,top=bounds.top+terrain.clientTop;
  const exposed={left,top,right:left+terrain.clientWidth,bottom:top+terrain.clientHeight};
  for(const selector of terrain.querySelector('.overview')?['.current b']:['.current b','.current .map-caption']){
   const el=terrain.querySelector(selector);
   if(!el||!inside(rect(el),exposed)||!inside(rect(el),rect(content)))issues.push('current level clipped '+selector);
  }
 }
 for(const el of [active,...list('.inside,.content,header,h1,.sheet,.filters,.foot,.audio-volume,.audio-volume output,.packet,.packet b,.packet small,.map-tools,.map-bottom,.unit-detail,.result-summary,.metric,.people-player-zone,h2,.people-choice span,button')]){
  if(el.closest('.terrain')||!el.clientWidth)continue;
  // The P-number straddles the plant's foot. The clipping boundary is the
  // battlefield, not the transparent button that surrounds its illustration.
  if(el.matches('.pa-plant')){
   const field=rect(el.closest('.people-boss-zone')),badge=el.querySelector('span');
   // A deployed deck replaces the placeholder image with a live battlefield canvas.
   const plant=el.querySelector('canvas.pa-live');
   if(!plant||!plant.clientWidth||!plant.clientHeight||!plant.width||!plant.height||
      plant.dataset.seed!==el.dataset.seed||getComputedStyle(plant).visibility!=='visible'||
      !inside(rect(el),field)||!inside(rect(plant),field)||!badge||
      !inside(rect(badge),field)||!inside(rect(badge),usable)||
      badge.scrollWidth>badge.clientWidth+1||badge.scrollHeight>badge.clientHeight+1||
      getComputedStyle(el).overflow!=='visible')issues.push('clipped plant or number '+name(el));
   continue;
  }
  if(el.scrollWidth>el.clientWidth+1)issues.push('horizontal overflow '+name(el)+' '+(el.scrollWidth-el.clientWidth));
  if(el!==content&&el.scrollHeight>el.clientHeight+1)issues.push('vertical overflow '+name(el)+' '+(el.scrollHeight-el.clientHeight));
 }
 // Compare siblings in each row/grid before scrolling to the controls.
 for(const group of list('header,.menu-board,.filters,.foot,.audio-volume,.map-tools,.map-pager,.map-bottom,.packets,.result-actions,.result-summary,.unit-detail,.people-answer-zones,.people-choices,.pd-hud,.pd-actions,.people-rank-row,.deploy,.quick-nav,.deploy-actions,.tray,.scout-list,.choices,.subjects,.statrow,.three,.bank-form,.row,.channel')){
  const boxes=[...group.children].filter(el=>el.getClientRects().length).map(rect);
  if(boxes.some((a,i)=>boxes.slice(i+1).some(b=>overlap(a,b))))issues.push('overlap '+name(group));
 }
 const controls=list('button,input,textarea,select,summary').filter(el=>!el.closest('.terrain')||el.matches('.current'));
 const initial=content?.scrollTop;
 for(const el of controls){
  const inList=content?.contains(el);
  if(inList&&scroll>1&&!inside(rect(el),rect(content))){
   content.scrollTop+=rect(el).top-rect(content).top-(content.clientHeight-rect(el).height)/2;
  }
  // The map's transparent hit target extends beyond the visible circular badge.
  const r=rect(el.matches('.waypoint')?el.querySelector('b'):el);
  if(!inside(r,usable)||inList&&!inside(r,rect(content)))issues.push('outside '+name(el));
  else{
   const hit=el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
   if(el.matches('.pd-paused .pa-plant')){
    if(hit||!el.disabled)issues.push('active plant during pause '+name(el));
   }else if(!hit)issues.push('obstructed '+name(el));
  }
 }
 if(content)content.scrollTop=initial;
 if(!controls.length)issues.push('no controls');
 return {panel,controls:controls.length,scroll,issues:[...new Set(issues)]};
}

const report={engine,dpr,source:path.basename(source),sha256:require('node:crypto').createHash('sha256').update(html).digest('hex'),screens:[],errors:[],complete:false};
// Keep the unmodified viewport PNG. For long, intentionally scrollable lists,
// also join the real scroll positions without resizing the page or its content.
async function captureList(page,file){
 const area=page.locator('dialog[open] .content');
 const {initial,top,left,width,height,extent}=await area.evaluate(el=>{
  const r=el.getBoundingClientRect();
  return {initial:el.scrollTop,top:r.top,left:r.left,width:el.clientWidth,height:el.clientHeight,extent:el.scrollHeight};
 });
 assert.ok(width>0&&height>0);
 const parts=[];
 try{
  for(let y=0;y<extent;y+=height){
   const offset=await area.evaluate((el,y)=>{el.scrollTop=y;return el.scrollTop},y);
   const png=await page.screenshot({clip:{x:Math.round(left),y:Math.round(top),width,height},scale:'css'});
   parts.push({offset,data:png.toString('base64')});
  }
 }finally{await area.evaluate((el,y)=>{el.scrollTop=y},initial)}
 const full=await page.evaluate(async({parts,width,extent})=>{
  const canvas=document.createElement('canvas');
  canvas.width=width;canvas.height=extent;
  const ctx=canvas.getContext('2d');
  let end=0;
  for(const {offset,data} of parts){
   const img=new Image();img.src='data:image/png;base64,'+data;await img.decode();
   if(offset>end+1||img.width!==width)throw Error('scroll capture gap or width mismatch');
   ctx.drawImage(img,0,Math.round(offset));
   end=offset+img.height;
  }
  if(end<extent-1)throw Error('incomplete scroll capture');
  return canvas.toDataURL('image/png').split(',')[1];
 },{parts,width,extent});
 fs.writeFileSync(file,Buffer.from(full,'base64'));
}
function save(){
 fs.writeFileSync(path.join(out,'report.json'),JSON.stringify(report,null,2));
 const names=[...new Set(report.screens.map(r=>r.title))];
 const sections=names.map(title=>'<h2>'+title+'</h2><section>'+report.screens.filter(r=>r.title===title&&r.image).map(r=>
  '<article><a href="'+r.image+'"><img loading="lazy" src="'+r.image+'" alt="'+title+'">'+r.width+' × '+r.height+(r.insetName?' · '+r.insetName:'')+
  (r.issues.length?'　需复查':'　通过')+'</a>'+(r.list?'　<a href="'+r.list+'">完整列表</a>':'')+'</article>').join('')+'</section>');
 fs.writeFileSync(path.join(out,'index.html'),'<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>萌芽保卫战 · 旋屏验收</title>'+
  '<style>body{font:16px system-ui;color:#203d2e;background:#f8f6eb;margin:3vw}h2{margin:2em 0 .6em}section{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(290px,90vw),1fr));gap:1em}a{color:inherit;text-decoration:none;text-align:center}img{width:100%;height:340px;display:block;object-fit:contain;background:#e6ecdf;border-radius:12px;margin-bottom:.4em}</style>'+
  '<h1>萌芽保卫战 · '+engine+' 旋屏验收</h1><p>共 '+names.length+' 个界面状态，'+report.screens.length+' 次检查。每组旋转后回到起始尺寸复核。点击缩略图查看原图，长列表附滚动拼图。 <a href="report.json">查看检测数据</a></p>'+
  sections.join('')+'</html>');
}

async function run(){
 const browser=await require('playwright')[engine].launch(engine==='chromium'?{channel:'msedge',headless:true}:{});
 try{
  const page=await browser.newPage({isMobile:true,hasTouch:true,deviceScaleFactor:dpr,reducedMotion:'reduce',viewport:{width:390,height:844}});
  page.setDefaultTimeout(6000);
  page.on('pageerror',error=>report.errors.push(error.message));
  await page.goto(pathToFileURL(entry).href);
  const tap=selector=>page.locator(selector).tap();
  // Match the main title only. The multiplayer subtitle also mentions 图鉴.
  const menu=title=>page.locator('.menu-item').filter({hasText:new RegExp('^'+title)}).tap();
  const button=name=>page.getByRole('button',{name,exact:true}).first().tap();
  const close=()=>tap('button.close');
  async function touchGarden(key){
   const [x,y]=await page.evaluate(key=>{
    const {cell,rects}=window.gallery.garden();
    const r=key==='cell'?cell:rects.find(([name])=>name===key)[1];
    return [r.x+r.width/2,r.y+r.height/2];
   },key);
   await page.touchscreen.tap(x,y);
  }
  async function rotate(id,title,panel=id){
   // Touch emulation keeps :active for a short time after releasing the finger.
   await page.waitForFunction(()=>!document.querySelector('button:active'));
   const questions=()=>page.locator('.people-player-zone h2').allTextContents();
   const prompts=await questions();
   if(panel==='people-defense')assert.equal(prompts.length,id==='duo'?2:id==='ranking'?0:4);
   const sizes=[
    [390,844],[844,390],[320,568],[568,320],[320,480],[480,280],
    [375,812,[0,44,0,34],'顶部刘海'],[812,375,[44,0,0,21],'左侧刘海'],[812,375,[0,0,44,21],'右侧刘海'],
    [360,640,[0,24,0,48],'系统栏'],[640,360,[0,24,0,24],'系统栏'],
    [590,600],[600,590],[390,844]
   ];
   for(const [i,[width,height,insets=[0,0,0,0],insetName]] of sizes.entries()){
    await page.setViewportSize({width,height});
    await page.waitForFunction(([w,h])=>innerWidth===w&&innerHeight===h,[width,height]);
    await page.evaluate(values=>['left','top','right','bottom'].forEach((key,i)=>
     document.documentElement.style.setProperty('--test-'+key,values[i]+'px')),insets);
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())))));
    const result=await page.evaluate(inspect,{id,expected:panel,insets});
    if(prompts.length)assert.deepEqual(await questions(),prompts,'questions changed on rotation');
    const image=i===sizes.length-1||checkOnly?null:id+'-'+width+'x'+height+(insets[2]?'-right':'')+'.png';
    if(image){
     await page.screenshot({path:path.join(out,image)});
     if(result.scroll>1){
      result.list=image.replace('.png','-list.png');
      await captureList(page,path.join(out,result.list));
     }
    }
    report.screens.push({id,title,width,height,insets,insetName,image,...result});
    if(result.issues.length)console.error(id,width,height,result.issues);
   }
  }
  await rotate('home','主菜单');
  await menu('退出');await rotate('quit','退出确认');
  await button('确认退出');await rotate('ended','浏览器结束页','quit');await button('返回主菜单');
  await menu('设置');await rotate('settings','设置');
  await tap('[data-setting=muted][aria-pressed=false]');await rotate('muted','全部静音','settings');
  await tap('[data-setting=muted][aria-pressed=false]');
  await button('花园指南');await rotate('help','花园指南');await close();
  await button('学习园地');await rotate('school','学习园地');
  await button('家长报告');await rotate('report','家长报告');await close();
  await tap('.subjects button:first-child');await rotate('practice','自主练习','quiz');await close();await close();await close();
  await menu('题库');await rotate('bank','家长题库');
  await button('新增题目');await rotate('editor','新增题目');await close();
  await button('批量导入');await rotate('import','批量导入','editor');
  await button('填入示例');await button('确认导入');
  await rotate('entries','题目列表','bank');await button('删除');await rotate('remove','删除确认');await close();
  await button('编辑');await rotate('edit','编辑题目','editor');await close();
  await button('试答');await rotate('quiz','试答');
  await tap('.choice[data-index="'+await page.evaluate(()=>window.gallery.wrongAnswer())+'"]');
  await rotate('feedback','答题解析','quiz');await tap('[data-next]');await rotate('summary','练习结果');await close();
  await button('学习园地');await page.getByRole('button',{name:/错题本/}).tap();
  await rotate('book','错题本');await button('重做');await rotate('review','错题复习','quiz');await close();
  await close();await close();await close();
  await menu('图鉴');await rotate('atlas','花园图鉴');
  await tap('[data-unit="0"]');await rotate('unit','植物资料');await tap('.unit-guidance button');
  await page.locator('.filters button').last().tap();await rotate('foes','僵灵图鉴','atlas');
  await tap('[data-unit="0"]');await rotate('locked','未解锁资料','unit');await close();await close();
  await menu('开始游戏');await rotate('map','选关');
  await tap('[data-zoom]');await rotate('overview','远征全图','map');await tap('[data-zoom]');
  await tap('.waypoint.current');await rotate('lineup','选卡');await tap('[data-deploy]');
  await rotate('ready','布阵');
  await touchGarden('card0');
  await page.setViewportSize({width:844,height:390});
  await page.waitForFunction(()=>!window.gallery.garden().wrong);
  await touchGarden('cell');
  assert.equal(await page.evaluate(()=>window.gallery.garden().planted),0,'portrait selection missed landscape cell');
  // A 180° turn can move the cutout without changing either viewport dimension.
  // Dispatch in the same task as the inset change, before ResizeObserver runs.
  await page.evaluate(()=>document.documentElement.style.setProperty('--test-left','44px'));
  await page.waitForFunction(()=>!window.gallery.garden().wrong);
  report.immediateTaps=await page.evaluate(()=>{
   const style=document.documentElement.style,canvas=document.querySelector('#game');
   const result=[gallery.speed()];
   for(const [from,to] of [['left','right'],['right','left']]){
    const {rects,safe}=gallery.garden(),r=rects.find(([name])=>name==='speed')[1];
    style.setProperty('--test-'+from,'0px');
    style.setProperty('--test-'+to,'44px');
    const offset=document.querySelector('#garden-safe').getBoundingClientRect().left-safe.left;
    canvas.dispatchEvent(new PointerEvent('pointerdown',{isPrimary:true,pointerType:'touch',button:0,
     clientX:r.x+r.width/2+offset,clientY:r.y+r.height/2}));
    result.push(gallery.speed());
   }
   style.setProperty('--test-left','0px');
   return result;
  });
  assert.deepEqual(report.immediateTaps,[1,2,1],'first tap after moving cutout hit the wrong tool');
  await page.waitForFunction(()=>!window.gallery.garden().wrong);
  await touchGarden('change');await tap('[data-unit="4"]');await tap('[data-deploy]');
  await rotate('confirm','重新布阵确认');await button('保留原阵容');
  await touchGarden('go');
  assert.deepEqual(await page.evaluate(()=>gallery.holdBattle()),[0,0,30]);
  await rotate('play','战斗');
  await touchGarden('change');
  await tap('.choice[data-index="'+await page.evaluate(()=>gallery.correctAnswer())+'"]');
  await button('选择植物');await rotate('skillAim','植物技能选株','play');
  assert.ok(await page.evaluate(()=>window.gallery.aiming()));
  await touchGarden('change');
  assert.deepEqual(await page.evaluate(()=>gallery.recover()),[2,0,1,'']);
  await touchGarden('ultimate');await rotate('ultimate','必杀答题','quiz');await close();
  assert.deepEqual(await page.evaluate(()=>gallery.recover()),[5,0,1,'']);
  assert.equal(await page.evaluate(()=>gallery.randomQuiz()),30);
  await rotate('random','技能自动弹题','quiz');await close();
  await touchGarden('pause');await rotate('pause','暂停');
  await button('冒险地图');await tap('.waypoint.current');await rotate('relocate','重新布置花园','confirm');
  await close();await close();await button('主菜单');await rotate('saved','已存档主菜单','home');
  await menu('开始游戏');await tap('.waypoint.current');await tap('[data-deploy]');
  await rotate('overwrite','覆盖存档确认','confirm');await close();await close();
  await menu('继续');await button('继续游戏');
  await page.evaluate(()=>window.gallery.waveNotice(false));await rotate('incoming','第二波来袭','play');
  await page.evaluate(()=>window.gallery.waveNotice(true));await rotate('warning','末波预警','play');
  await page.evaluate(()=>window.gallery.lastWave());await rotate('last','末波战斗','play');
  for(const won of [true,false]){
   await page.evaluate(win=>window.gallery.result(win),won);
   assert.equal(await page.locator('.result-actions button').count(),6);
   assert.equal(await page.locator('.prize').count(),won?2:0);
   await rotate(won?'won':'lost',won?'胜利结算':'失守结算','result');
   if(won){
    await tap('.prize.rare');await rotate('rare','隐藏植物资料','unit');await close();
    await button('花园图鉴');await page.locator('.filters button').last().tap();
    await page.locator('.enemy:not(.unowned)').first().tap();await rotate('foe','僵灵资料','unit');await close();await close();
   }
   await tap('.result-actions .primary');await rotate(won?'unlock':'revive',won?'解锁答题':'复活答题','quiz');await close();
  }
  await page.getByRole('button',{name:'主菜单'}).tap();
  await menu('多人防御战');await tap('[data-boss="7"]');await tap('[data-start-boss]');
  await page.evaluate(require('./people-deploy.cjs'));
  await rotate('duo','多人防御战 · 双人','people-defense');
  await tap('[data-action=mode]');await tap('[data-restart="4"]');
  await page.evaluate(require('./people-deploy.cjs'));
  await rotate('four','多人防御战 · 四人','people-defense');
  await tap('[data-action=mode]');await rotate('intermission','多人暂停','people-defense');await tap('[data-action=resume]');
  await page.evaluate(()=>window.finishArena());await page.waitForSelector('.pd-summary');
  await rotate('ranking','多人排名','people-defense');await tap('[data-action=home]');
  assert.equal(await page.evaluate(()=>window.gallery.phase()),'home');
  report.complete=true;
  const failed=report.screens.filter(r=>r.issues.length).length;
  console.log(engine,report.screens.length,'layouts',report.screens.filter(r=>r.image).length,'screenshots',failed,'failed');
  assert.deepEqual(report.errors,[]);
  assert.equal(failed,0,'layout defects, see report.json');
 }finally{save();await browser.close()}
}
run().catch(error=>{console.error(error);process.exitCode=1});
