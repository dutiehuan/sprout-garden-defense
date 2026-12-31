// node tests/people-questions.cjs chromium|webkit page.html .build/output
// Use the in-game question renderer, leaving the roster, CSS and text fitting intact.
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {createHash}=require('node:crypto'),{pathToFileURL}=require('node:url');
const [engine,source,dest]=process.argv.slice(2),out=path.resolve(dest);
assert.ok(['chromium','webkit'].includes(engine)&&out.startsWith(path.resolve(__dirname,'../.build')+path.sep));
const html=fs.readFileSync(source,'utf8'),probe=path.join(out,'probe.html');
const report={engine,sha256:createHash('sha256').update(html).digest('hex'),results:[],errors:[]};
const views=[
 [568,320,44,0,21,true],[320,568,0,24,16,true],
 [844,390,47,0,21],[390,844,0,47,34],[1024,576],[576,1024],
 [420,320,32,0,21],[394,298,42,0,21,true],[480,280,44,0,21],[568,260,0,24,24],
 [320,480,0,24,16],[320,601,0,59,52],[320,640,0,32,24],
 [320,400,0,59,34],[440,360,0,24,24],[480,280,0,24,24]
];
function check({count,view}){
 const [width,height,x=0,top=0,bottom=0,full=false]=view;
 const root=document.querySelector('.people-defense-screen'),zones=[...root.querySelectorAll('.people-player-zone')];
 root.style.cssText='--safe-x:'+x+'px;--safe-top:'+top+'px;--safe-bottom:'+bottom+'px';
 window.dispatchEvent(new Event('resize'));
 const field=root.querySelector('.people-boss-zone').getBoundingClientRect();
 const safe={top:Math.max(top,field.bottom),bottom:height-bottom,left:x,right:width-x};
 const questions=[...questionBank.values()];
 const row={count,view,full,bank:questions.length,states:0,seatStates:zones.map(()=>0),
  minType:Infinity,minBadge:Infinity,minButton:Infinity,failures:0,examples:[]};
 const inside=(a,b)=>a.left>=b.left-1&&a.top>=b.top-1&&a.right<=b.right+1&&a.bottom<=b.bottom+1;
 const overlap=(a,b)=>Math.min(a.right,b.right)-Math.max(a.left,b.left)>1&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>1;
 const rect=n=>n.getBoundingClientRect(),range=document.createRange();
 let id,seat;
 function fail(reason){
  row.failures++;
  if(row.examples.length<8&&!row.examples.some(e=>e.reason===reason))row.examples.push({seat,id,reason});
 }
 function checkScroll(node,label){
  if(node.scrollLeft||node.scrollTop||node.scrollWidth>node.clientWidth+1||node.scrollHeight>node.clientHeight+1)
   fail(label+' scroll');
 }
 function box(node,label){
  const b=rect(node);
  if(!b.width||!b.height||!inside(b,rect(node.parentElement))||!inside(b,safe))fail(label+' bounds');
  checkScroll(node,label);
  return b;
 }
 function text(node,expected,label){
  const b=box(node,label);
  range.selectNodeContents(node);
  const t=range.getBoundingClientRect();
  const style=getComputedStyle(node);
  if(node.textContent!==expected||!t.width||!t.height||style.visibility!=='visible'||style.opacity==='0'||!inside(t,b))
   fail(label+' missing or clipped');
  const px=parseFloat(style.fontSize);
  if(node.tagName==='B')row.minBadge=Math.min(row.minBadge,px);
  else if(px<row.minType){row.minType=px;row.smallest={seat,id,label}}
  return t;
 }
 function test(q,i){
  seat=i;id=q.id;
  showQuestion(i,q);
  const zone=zones[i],buttons=[...zone.querySelectorAll('.people-choice')];
  if(buttons.length!==3)throw Error('Expected exactly three answers');
  checkScroll(root,'viewport');
  checkScroll(zone.parentElement,'panels');
  checkScroll(zone,'seat');
  const prompt=text(zone.querySelector('h2'),q.prompt,'prompt');
  const group=box(zone.querySelector('.people-choices'),'answers');
  if(overlap(prompt,group)||overlap(prompt,rect(zone.querySelector('.pd-info'))))fail('prompt overlap');
  const seen=[];
  buttons.forEach((button,j)=>{
   const letter='ABC'[j],b=box(button,letter);
   if(seen.some(r=>overlap(b,r)))fail('buttons overlap');
   seen.push(b);
   if(button.disabled||!button.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2)))fail(letter+' obscured');
   row.minButton=Math.min(row.minButton,b.width,b.height);
   const badge=button.querySelector('b');
   text(badge,letter,letter+' badge');
   const label=text(button.querySelector('span'),q.choices[j],letter+' label');
   if(overlap(rect(badge),label))fail(letter+' badge overlaps label');
  });
  row.seatStates[i]++;row.states++;
 }
 if(zones.length!==count||width!==innerWidth||height!==innerHeight)throw Error('Wrong viewport or player count');
 const avatar=rect(root.querySelector('.pa-avatar'));
 for(const plant of root.querySelectorAll('.pa-plant')){
  if(overlap(avatar,rect(plant)))fail('boss overlaps plant');
  if(!inside(rect(plant.querySelector('span')),field))fail('plant ID clipped');
 }
 for(const [i,z] of zones.entries()){
  seat=i;
  const b=box(z,'seat');
  if(zones.slice(i+1).some(n=>overlap(b,rect(n))))fail('seats overlap');
 }
 // Distribute each full bank across seats. On every other viewport put the
 // longest prompts, longest words and widest combined answers in every seat.
 if(full)questions.forEach((q,i)=>test(q,i%count));
 else{
  const samples=new Set();
  for(const key of [q=>q.prompt.length,q=>q.prompt.replace(/[ -~]/g,'').length,
   q=>q.choices.join('').length,q=>Math.max(...q.choices.map(s=>s.length)),
   q=>Math.max(...q.choices.join(' ').split(' ').map(s=>s.length)),
   q=>q.choices.join('').replace(/[ -~]/g,'').length]){
   samples.add(questions.reduce((a,b)=>key(a)>key(b)?a:b));
  }
  for(const q of samples)zones.forEach((_,i)=>test(q,i));
 }
 return row;
}
async function run(){
 fs.mkdirSync(out,{recursive:true});
 const pageSource=html.replace('const questions = new Map();','const questions = window.questionBank = new Map();')
  .replace('const initial=battle.start();','window.showQuestion=renderQuestion;const initial=battle.start();')
  .replaceAll("frameId=engine.next('arena',animate);",'frameId=null;');
 assert.ok(pageSource.includes('window.questionBank')&&pageSource.includes('window.showQuestion'));
 fs.writeFileSync(probe,pageSource);
 const browser=await require('playwright')[engine].launch(engine==='chromium'?{channel:'msedge'}:{});
 try{
  report.version=browser.version();
  const page=await browser.newPage({isMobile:true,hasTouch:true,reducedMotion:'reduce',offline:true,deviceScaleFactor:2});
  page.setDefaultTimeout(5000);
  page.on('pageerror',e=>report.errors.push(e.message));
  await page.addInitScript(()=>localStorage.setItem('sprout.garden.v2',JSON.stringify({best:[3]})));
  for(const count of [2,3,4]){
   await page.setViewportSize({width:844,height:390});
   await page.goto(pathToFileURL(probe).href);
   for(const selector of ['.menu-item.people','[data-seats="'+count+'"]','[data-start-boss]'])await page.locator(selector).tap();
   await page.evaluate(require('./people-deploy.cjs'));
   for(const view of views){
    await page.setViewportSize({width:view[0],height:view[1]});
    const row=await page.evaluate(check,{count,view});
    report.results.push(row);
    console.log(count,view.slice(0,2).join('x'),row.states,row.minType,row.minButton,row.failures,JSON.stringify(row.examples));
    assert.ok(row.bank===1812&&row.seatStates.every(n=>n>0)&&(!row.full||row.states===row.bank));
   }
  }
  report.states=report.results.reduce((n,r)=>n+r.states,0);
  assert.deepEqual(report.errors,[]);
  assert.ok(report.results.every(r=>r.failures===0),'See report.json for failed layouts');
  report.passed=true;
 }finally{
  fs.writeFileSync(path.join(out,'report.json'),JSON.stringify(report,null,2)+'\n');
  await browser.close();
 }
}
run().catch(e=>{console.error(e);process.exitCode=1});
