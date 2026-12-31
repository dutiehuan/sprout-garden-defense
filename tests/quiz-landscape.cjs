'use strict';
// node tests/quiz-landscape.cjs chromium|webkit [page.html] [output folder in .build]
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const {pathToFileURL}=require('node:url'),{createHash}=require('node:crypto');
const engine=process.argv[2],root=path.resolve(__dirname,'..');
const out=path.resolve(process.argv[4]||path.join(root,'.build','quiz-landscape',engine));
assert.ok(['chromium','webkit'].includes(engine)&&out.startsWith(path.join(root,'.build')+path.sep));
fs.mkdirSync(out,{recursive:true});
const html=fs.readFileSync(process.argv[3]||path.join(root,'萌芽保卫战.html'),'utf8');
function fixture(){
 muted=true;
 const drawFor=Study.drawFor,write=Storage.prototype.setItem;
 const questions=[...quizBank.values()];
 const longest=key=>questions.reduce((a,b)=>key(a)>key(b)?a:b);
 const selected=[longest(q=>q.prompt.length),longest(q=>q.explanation.length),longest(q=>q.choices.join('').length),
  longest(q=>q.topic.length),longest(q=>q.prompt.replace(/[ -~]/g,'').length)];
 const bad=[],test=(ok,name)=>{if(!ok&&bad.length<5)bad.push(name)};
 function inside(r,b){
  return r.top>=b.top-1&&r.left>=b.left-1&&r.right<=b.right+1&&r.bottom<=b.bottom+1;
 }
 function boxes(group){
  const list=[...group.children].filter(n=>n.clientWidth).map(n=>n.getBoundingClientRect());
  test(list.every((a,i)=>list.slice(i+1).every(b=>
   Math.min(a.right,b.right)-Math.max(a.left,b.left)<=1||Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)<=1)),group.className+' overlap');
 }
 function check(el){
  if(!el.clientWidth)return;
  const name=el.className||el.tagName;
  test(el.scrollHeight<=el.clientHeight+1&&el.scrollWidth<=el.clientWidth+1&&!el.scrollTop,
   [name,el.scrollHeight-el.clientHeight,el.scrollWidth-el.clientWidth,el.scrollTop]);
  if(!el.matches('dialog,main'))test(inside(el.getBoundingClientRect(),el.parentElement.getBoundingClientRect()),name+' outside');
  if(el.matches('button,h1,h2,.prompt,.hint,.dim,.tag,.people-choice span,.explain,.warning')){
   const range=document.createRange();range.selectNodeContents(el);
   test(inside(range.getBoundingClientRect(),el.getBoundingClientRect()),name+' text');
  }
 }
 function insets(el,[w,h,x=0,t=0,b=0]){
  el.style.cssText='--safe-x:'+x+'px;--safe-top:'+t+'px;--safe-bottom:'+b+'px';
 }
 window.rotateQuiz=async(view,start=false)=>{
  bad.length=0;
  insets(sheet,view);
  const q=selected[0];
  if(start){
   Study.drawFor=()=>({...q,choices:q.choices.slice()});
   quiz({source:'random',back:home});
   Study.drawFor=drawFor;
   sheet.querySelectorAll('.choice')[(q.answer+1)%3].click();
  }
  await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
  const next=sheet.querySelector('[data-next]');
  test(next&&document.activeElement===next,'lost focus');
  test(sheet.querySelector('.prompt').textContent===q.prompt,'question changed');
  test(sheet.querySelector('.explain').textContent.includes(q.explanation),'feedback changed');
  if(view[0]>view[1]){
   for(const node of sheet.querySelectorAll('.inside,.content,.quiz-stage,.quiz-feedback,.foot')){check(node);boxes(node)}
   test(next.closest('.quiz-feedback')&&sheet.querySelector('.content').scrollTop===0,'scroll');
   const r=next.getBoundingClientRect();
   test(next.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)),'action hit');
  }
  return {view,bad};
 };
 window.solo=(view,full=false)=>{
  bad.length=0;inGarden=true;insets(sheet,view);
  const [width,height,x=0,t=0,b=0,warning]=view;
  Storage.prototype.setItem=warning?()=>{throw new Error('test storage unavailable')}:write;
  const pool=full?questions:selected;
  let minType=100,states=0;
  for(const [i,q] of pool.entries()){
   profile.available=!warning;
   Study.drawFor=()=>({...q,choices:q.choices.slice()});
   quiz({source:'random',back:home});
   for(const done of [false,true]){
    if(done)sheet.querySelectorAll('.choice')[(q.answer+Number(i%4!==3))%3].click();
    const copy=sheet.querySelector('.hint').textContent;
    test(copy.includes(done&&i%4===3?'技能机会 +1':'答对本题获得'),'random');
    test(sheet.querySelector('.prompt').textContent===q.prompt&&sheet.querySelectorAll('.choice').length===3,'question');
    test(sheet.querySelector('.quiz-meta').textContent.includes('暂停'),'status');
    test(!!sheet.querySelector('.warning')===!!warning,'warning');
    if(done)test(sheet.querySelector('.explain').textContent.includes(q.explanation),'explanation');
    const body=sheet.querySelector('.content');
    test(body.scrollHeight===body.clientHeight&&!body.scrollTop,'scroll');
    test(inside(sheet.getBoundingClientRect(),{left:x,top:t,right:width-x,bottom:height-b}),'safe');
    for(const node of sheet.querySelectorAll('.inside,header,.content,.quiz-stage,.quiz-question,.choices,.quiz-feedback,.foot,.quiz-meta')){
     check(node);boxes(node);
    }
    for(const node of sheet.querySelectorAll('.tag,.dim,button,h1,.prompt,.hint,.explain,.warning'))check(node);
    for(const node of sheet.querySelectorAll('button')){
     const r=node.getBoundingClientRect();
     test(node.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)),node.className+' hit');
    }
    minType=Math.min(minType,parseFloat(getComputedStyle(body).fontSize));
    states++;
    if(bad.length)return {bad,id:q.id,done,minType,states};
   }
  }
  Storage.prototype.setItem=write;
  Study.drawFor=drawFor;
  return {bad,minType,states};
 };
 window.familyQuiz=()=>{
  const short={id:'family-cn-1',subject:'cn',grade:3,prompt:'春天之后是哪个季节？',correct:'夏天',wrong1:'秋天',wrong2:'冬天',explanation:'四季依次为春夏秋冬。'};
  const large={...short,id:'family-cn-2',prompt:'夏'.repeat(250),correct:'日'.repeat(100),wrong1:'星'.repeat(100),wrong2:'月'.repeat(100),explanation:'云'.repeat(500)};
  const launch=q=>{
   Study.setBank([q]);
   quiz({source:'random',subject:'cn',back:home});
   return recent.at(-1);
  };
  profile.grade=3;profile.prefer=true;
  const log=profile.data.log.length;
  const shortId=launch(short);
  const fallback=quizBank.get(launch(large));
  const intact=Study.matching('cn',3)[0].prompt===large.prompt&&profile.data.log.length===log;
  quiz({source:'practice',ids:[large.id],subject:'cn',round:1,score:0,back:home});
  const practice=sheet.querySelector('.prompt').textContent===large.prompt;
  Study.setBank([]);
  return {shortId,subject:fallback.subject,grade:fallback.grade,builtIn:!fallback.id.startsWith('family-'),intact,practice};
 };
 window.quad=async(view,full=false)=>{
  bad.length=0;
  if(!document.querySelector('.people-defense-screen')){
   profile.best[0]=3;
   const draft=PeopleDefenseDraft.create({count:4,difficulty:'normal'});
   for(let i=0;i<4;i++)draft.recommend(i);
   if(!draft.confirm(lineup=>!!peopleDefensePanel(home,4,{fullscreen:false},7,lineup)))throw Error('四人选卡失败');
  }
  const arena=document.querySelector('.people-defense-screen');
  insets(arena,view);
  await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
  let minType=100;
  for(const node of arena.querySelectorAll('.people-answer-zones,.people-player-zone,.pd-info,.people-choices')){
   check(node);boxes(node);
  }
  const zones=arena.querySelectorAll('.people-player-zone');
  test(zones.length===4,'seats');
  for(const [i,zone] of [...zones].entries()){
   test(zone.querySelectorAll('.people-choice span').length===3,'answer count');
   test(zone.querySelector('.pd-info').textContent.includes('连对')&&zone.querySelector('.pd-info').textContent.includes('得分'),'status');
   for(const q of full?questions:selected){
    zone.querySelector('h2').textContent=q.prompt;
    zone.querySelectorAll('.people-choice span').forEach((n,k)=>n.textContent=q.choices[k]);
    fitPeopleText(zone);
    for(const n of zone.querySelectorAll('h2,.people-choice span,.people-choice')){
     check(n);minType=Math.min(minType,parseFloat(getComputedStyle(n).fontSize));
    }
    if(bad.length)return {bad,seat:i,id:q.id,minType};
   }
  }
  return {bad,minType,states:zones.length*(full?questions:selected).length};
 };
}
async function run(){
 const marker='reset(profile.last,profile.deck);',file=path.join(out,'fixture.html');
 assert.ok(html.includes(marker)&&html.includes('const questions = new Map();'));
 fs.writeFileSync(file,html.replace('const questions = new Map();','const questions = window.quizBank = new Map();')
  .replace(marker,()=>marker+'('+fixture.toString()+')();'));
 const report={engine,sha256:createHash('sha256').update(html).digest('hex'),results:[],errors:[]};
 const browser=await require('playwright')[engine].launch(engine==='chromium'?{channel:'msedge'}:{});
 try{
  const page=await browser.newPage({isMobile:true,hasTouch:true,deviceScaleFactor:2,reducedMotion:'reduce'});
  page.on('pageerror',e=>report.errors.push(e.message));
  await page.goto(pathToFileURL(file).href);
  await page.addStyleTag({content:'*{animation:none!important;transition:none!important}'});
  const views=[[480,280,44,0,21,true],[568,260,0,24,24,true],[568,320,0,24,24],[640,320,0,24,24,true],[812,375,44,0,21],[844,390,47,0,21],[915,412,32,0,24],[1024,600],[1200,720]];
  for(const mode of ['solo','quad']){
   for(const view of views){
    const [width,height]=view,full=width===568&&height===320&&!process.env.QUIZ_QUICK;
    await page.setViewportSize({width,height});
    const row=await page.evaluate(([m,v,f])=>window[m](v,f),[mode,view,full]);
    console.log(mode,view.join('x'),JSON.stringify(row));
    report.results.push({mode,view,...row});
    if([480,568,844].includes(width)||row.bad.length)await page.screenshot({path:path.join(out,mode+width+'x'+height+'.png')});
   }
   if(mode==='solo'){
    report.rotation=[];
    for(const view of [[320,568],[568,320,0,24,24],[320,568],[844,390,47,0,21],[480,280,44,0,21]]){
     await page.setViewportSize({width:view[0],height:view[1]});
     report.rotation.push(await page.evaluate(([v,start])=>rotateQuiz(v,start),[view,!report.rotation.length]));
    }
    await page.setViewportSize({width:568,height:320});
    report.family=await page.evaluate(()=>familyQuiz());
    assert.deepEqual(report.family,{shortId:'family-cn-1',subject:'cn',grade:3,builtIn:true,intact:true,practice:true});
   }
  }
  fs.writeFileSync(path.join(out,'report.json'),JSON.stringify(report,null,2));
  assert.deepEqual(report.errors,[]);assert.ok(report.results.every(r=>!r.bad.length));
  if(!process.env.QUIZ_QUICK)for(const mode of ['solo','quad']){
   const full=report.results.find(r=>r.mode===mode&&r.view[0]===568&&r.view[1]===320);
   assert.equal(full.states,1812*(mode==='solo'?2:4));
  }
  for(const row of report.rotation)assert.deepEqual(row.bad,[],JSON.stringify(row));
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1});
