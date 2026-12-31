'use strict';
// Exercise all seven active quiz sources alongside the exhaustive random-question sweep.
// node tests/quiz-sources.cjs chromium|webkit <extracted index.html> <new directory in .build>
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {createHash}=require('node:crypto'),{pathToFileURL}=require('node:url');
const [engine,input,destination]=process.argv.slice(2);
const root=path.resolve(__dirname,'..'),out=path.resolve(destination);
assert.ok(['chromium','webkit'].includes(engine)&&out.startsWith(path.join(root,'.build')+path.sep));
const html=fs.readFileSync(input,'utf8');
assert.equal(html,fs.readFileSync(path.join(root,'萌芽保卫战.html'),'utf8'));
const start='reset(profile.last,profile.deck);',bank='const questions = new Map();';
assert.ok(html.includes(start)&&html.includes(bank));
fs.mkdirSync(path.dirname(out),{recursive:true});
fs.mkdirSync(out);

function install(){
 muted=true;
 const pool=[...window.testBank.values()];
 const longest=length=>pool.reduce((a,b)=>length(a)>length(b)?a:b);
 const examples=[...new Set([longest(q=>q.prompt.length),longest(q=>q.explanation.length),
  longest(q=>q.choices.join('').length),longest(q=>q.topic.length)])];
 const sources=['random','skill','ultimate','revive','unlock','practice','review'];
 const draw=Study.drawFor;
 function requireVisible(ok,reason){if(!ok)throw Error(reason)}
 function check(q,done,managed){
  const body=sheet.querySelector('.content');
  requireVisible(sheet.querySelector('.prompt').textContent===q.prompt,'prompt changed');
  const scroll=body.scrollHeight-body.clientHeight,style=getComputedStyle(body);
  if(managed){
   requireVisible(sheet.querySelector('[data-gs-quiz]'),'missing campaign rules');
   requireVisible(parseFloat(style.fontSize)>=12,'small text');
   // Long prompts can scroll vertically to keep type and controls usable.
   if(scroll>0){
    requireVisible(['auto','scroll'].includes(style.overflowY)&&style.touchAction==='pan-y','no vertical touch scroll');
    body.scrollTop=scroll;requireVisible(Math.abs(body.scrollTop-scroll)<=1,'scroll end');
    body.scrollTop=0;requireVisible(body.scrollTop===0,'scroll start');
   }
  }else requireVisible(body.scrollTop===0&&scroll===0,'scroll');
  const next=sheet.querySelector('[data-next]');
  if(done){
   requireVisible(sheet.querySelector('.explain').textContent.includes(q.explanation),'missing explanation');
   requireVisible(next&&document.activeElement===next,'feedback focus');
  }
  for(const el of sheet.querySelectorAll('.inside,header,.content,.quiz-stage,.quiz-question,.choices,.prompt,.hint,.quiz-feedback,.explain,.foot,button')){
   const enabled=el.matches('button:enabled');
   if(enabled&&managed)el.scrollIntoView({block:'nearest'});
   const r=el.getBoundingClientRect(),p=el.parentElement.getBoundingClientRect();
   const offset=el.parentElement===body?body.scrollTop:0,extent=el.parentElement===body?scroll:0;
   requireVisible((el===body||el.scrollHeight<=el.clientHeight+1)&&el.scrollWidth<=el.clientWidth+1&&
    r.left>=p.left-1&&r.right<=p.right+1&&r.top+offset>=p.top-1&&r.bottom+offset<=p.bottom+extent+1,'overflow '+el.className);
   if(enabled){
    if(managed)requireVisible(Math.min(r.width,r.height)>=43.99,'small target '+el.className);
    for(const ratio of [.15,.5,.85])requireVisible(el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height*ratio)),'unreachable '+el.className);
   }
  }
  return parseFloat(getComputedStyle(body).fontSize);
 }
 window.exercise=([width,height,x,top,bottom])=>{
  sheet.style.cssText='--safe-x:'+x+'px;--safe-top:'+top+'px;--safe-bottom:'+bottom+'px';
  const rows=[];
  for(const source of sources){
   const learning=source==='practice'||source==='review';
   inGarden=!learning;
   const skill=['random','skill','ultimate'].includes(source),managed=skill||source==='unlock';
   const row={source,states:0,minType:Infinity,scrolling:0};
   for(const q of examples)for(const correct of [false,true]){
    const measure=done=>{
     const r=sheet.getBoundingClientRect();
     requireVisible(r.left>=x-1&&r.right<=width-x+1&&r.top>=top-1&&r.bottom<=height-bottom+1,'safe area');
     row.minType=Math.min(row.minType,check(q,done,managed));
     const body=sheet.querySelector('.content');
     if(body.scrollHeight>body.clientHeight)row.scrolling++;
     row.states++;
    };
    try{
     Study.drawFor=()=>({...q,choices:q.choices.slice()});
     const task={source,back:home};
     if(learning)Object.assign(task,{ids:[q.id],round:1,score:0});
     if(skill){
      reset(1,profile.deck);GameSettingsCampaign.prepare(GameSettings.defaults);start();
      if(source==='random')GameSettingsCampaign.step(GameSettings.defaults.frequency);
      else GameSettingsCampaign.open(source);
     }else if(source==='unlock'){
      profile.open=49;profile.best[48]=3;
      profile.nextGate=GameSettingsRules.gateFor(profile.open,profile.best,null,1);
      GameSettingsCampaign.unlock(50,home);
     }else quiz(task);
     measure(false);
     const buttons=[...sheet.querySelectorAll('.choice')];
     const right=buttons.findIndex(b=>b.childNodes[1].textContent===q.choices[q.answer]);
     requireVisible(right>=0&&buttons.length===3,'choices');
     buttons[(right+Number(!correct))%3].click();
     measure(true);
     const record=profile.data.log.at(-1);
     requireVisible(record[1]===q.id&&record[3]===source&&(record[2]===0)===correct,'grading');
     if(skill){
      const status=GameSettingsRules.status(game,source);
      requireVisible(status.stock===Number(correct&&source!=='ultimate')&&
       status.right===Number(correct&&source==='ultimate'),'credit');
     }
     if(source==='unlock')requireVisible(profile.open===(correct?50:49)&&
      (correct?profile.nextGate===null:GameSettingsRules.gateLeft(profile,50)===1),'unlock');
    }catch(err){throw Error([width,height,source,q.id,correct,err.message].join(' '))}
    finally{Study.drawFor=draw}
   }
   rows.push(row);
  }
  return {questions:examples.map(q=>q.id),rows};
 };
}
async function run(){
 const file=path.join(out,'fixture.html');
 fs.writeFileSync(file,html.replace(bank,'const questions = window.testBank = new Map();')
  .replace(start,()=>start+'('+install.toString()+')();'));
 const report={engine,sha256:createHash('sha256').update(html).digest('hex'),views:[],errors:[]};
 const browser=await require('playwright')[engine].launch(engine==='chromium'?{channel:'msedge'}:{});
 try{
  const page=await browser.newPage({isMobile:true,hasTouch:true,deviceScaleFactor:2,reducedMotion:'reduce'});
  page.on('pageerror',e=>report.errors.push(e.message));
  await page.goto(pathToFileURL(file).href);
  await page.addStyleTag({content:'*{animation:none!important;transition:none!important}'});
  for(const view of [[480,280,44,0,21],[568,260,0,24,24],[568,320,0,24,24],[844,390,47,0,21]]){
   await page.setViewportSize({width:view[0],height:view[1]});
   const result=await page.evaluate(v=>window.exercise(v),view);
   report.views.push({view,...result});
   console.log(engine,view.slice(0,2).join('x'),result.rows.reduce((n,r)=>n+r.states,0),'states');
  }
  assert.deepEqual(report.errors,[]);
  report.passed=true;
 }finally{
  fs.writeFileSync(path.join(out,'report.json'),JSON.stringify(report,null,2));
  await browser.close();
 }
}
run().catch(e=>{console.error(e);process.exitCode=1});
