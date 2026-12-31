'use strict';
// Exercise real campaign prompts, their feedback and both actions after a
// rotation. Only choose the built-in question and fast-forward the battle.
const assert=require('node:assert/strict'),path=require('node:path');
const {mount}=require('./game-settings-fixture.cjs');
const root=path.resolve(__dirname,'..'),tools=path.join(root,'.build','webkit-check');
process.env.PLAYWRIGHT_BROWSERS_PATH ||=path.join(tools,'browsers');
const pw=require(require.resolve('playwright',{paths:[tools,root]}));
const sizes=[
 [390,844,0,47,34],[844,390,47,0,21],[320,480,0,24,24],[480,320],
 [568,320,44,24,21],[667,375],[480,280,30,24,34],[280,380],[393,240],
 [320,568],[740,360,25,0,21],[768,1024],[1024,768]
];
function observe(){
 const pool=Study.builtins();
 const longest=key=>pool.reduce((a,b)=>key(a)>key(b)?a:b);
 const examples=[longest(q=>q.prompt.length),longest(q=>q.explanation.length),
  longest(q=>q.choices.join('').length),longest(q=>q.topic.length)];
 scheduleGardenFrame=()=>{};
 Math.random=seeded(380);
 window.promptCase=({source,index,need})=>{
  reset(1,profile.deck);
  inGarden=source!=='unlock';
  const q=Study.review(examples[index].id);
  Study.drawFor=()=>q;
  if(inGarden){
   GameSettingsCampaign.prepare({skillNeed:need,ultimateNeed:need,frequency:15});
   start();
   if(source==='random')GameSettingsCampaign.step(15);
   else GameSettingsCampaign.open(source);
  }else{
   profile.open=49;
   profile.best[48]=3;
   profile.nextGate=GameSettingsRules.gateFor(49,profile.best,null,need);
   GameSettingsCampaign.unlock(50,home);
  }
  return q;
 };
}
function inspect(){
 const sheet=document.querySelector('dialog'),body=sheet.querySelector('.content');
 const errors=[],box=e=>e.getBoundingClientRect(),safe=box(document.querySelector('#garden-safe'));
 const inside=(a,b)=>a.top>=b.top-1&&a.bottom<=b.bottom+1&&a.left>=b.left-1&&a.right<=b.right+1;
 if(!inside(box(sheet),safe))errors.push('安全区');
 if(!sheet.querySelector('[data-gs-quiz]'))errors.push('未使用设置规则');
 const style=getComputedStyle(body),scroll=body.scrollHeight-body.clientHeight;
 if(scroll>1&&(!['auto','scroll'].includes(style.overflowY)||style.touchAction==='none'))errors.push('无法滚动');
 let minSize=Infinity,minType=Infinity;
 for(const el of sheet.querySelectorAll('.inside,header,h1,.content,.quiz-stage,.quiz-meta,.choices,.prompt,.hint,.quiz-feedback,.explain,.foot,button')){
  const name=el.className||el.tagName;
  if(el.scrollWidth>el.clientWidth+1||el!==body&&el.scrollHeight>el.clientHeight+1)
   errors.push([name,el.scrollWidth-el.clientWidth,el.scrollHeight-el.clientHeight]);
  if(el.matches('.prompt,.hint,.explain,.choice,.foot button'))
   minType=Math.min(minType,parseFloat(getComputedStyle(el).fontSize));
  if(!el.matches('button:enabled'))continue;
  el.scrollIntoView({block:'nearest'});
  const r=box(el);
  minSize=Math.min(minSize,r.width,r.height);
  if(!inside(r,box(sheet))||body.contains(el)&&!inside(r,box(body)))errors.push([name,'裁剪']);
  for(const y of [.15,.5,.85]){
   if(!el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height*y)))errors.push([name,'遮挡']);
  }
 }
 return {errors,minSize,minType,scroll};
}
async function run(kind){
 assert.ok(['chromium','webkit'].includes(kind));
 const {html,integrated}=mount(observe);
 const browser=await pw[kind].launch(kind==='chromium'?{channel:'msedge'}:{});
 try{
  const page=await browser.newPage({hasTouch:true,deviceScaleFactor:2,reducedMotion:'reduce'});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',route=>route.fulfill({contentType:'text/html; charset=utf-8',body:html}));
  await page.goto('http://garden-settings.test/');
  await page.waitForSelector('.menu-item');
  page.setDefaultTimeout(5000);
  let states=0,minSize=Infinity,minType=Infinity;
  const scrolling={};
  async function check(size,source,done){
   const [width,height,x=0,top=0,bottom=0]=size;
   await page.setViewportSize({width,height});
   await page.evaluate(({x,top,bottom})=>{
    const css=document.documentElement.style;
    for(const [name,n] of Object.entries({left:x,right:x,top,bottom}))css.setProperty('--safe-'+name,n+'px');
    return new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())));
   },{x,top,bottom});
   const result=await page.evaluate(inspect);
   states++;minType=Math.min(minType,result.minType);minSize=Math.min(minSize,result.minSize);
   if(result.scroll>1){
    const key=width+'×'+height;
    scrolling[key]=(scrolling[key]||0)+1;
   }
   if(result.errors.length||result.minType<12||result.minSize<43.99)
    errors.push({size,source,done,...result});
  }
  for(const [source,index,need,correct] of [
   ['skill',0,5,true],['ultimate',1,5,true],['random',2,5,false],
   ['unlock',3,5,false],['unlock',1,1,true],['ultimate',2,1,true],['skill',1,1,true]
  ]){
   const q=await page.evaluate(args=>promptCase(args),{source,index,need});
   for(const size of sizes)await check(size,source,false);
   assert.equal(await page.locator('.prompt').textContent(),q.prompt);
   await page.locator('.choice').nth((q.answer+Number(!correct))%3).tap();
   const second=source==='unlock'?need>1:correct;
   assert.equal(await page.locator('.foot button').count(),second?2:1);
   for(const size of sizes)await check(size,source,true);
   assert.ok((await page.locator('.explain').innerText()).includes(q.explanation));
   if(source==='unlock'&&need===1)await page.locator('.close').tap();
   else await page.locator('.foot button').first().tap();
  }
  console.log(kind,browser.version(),{integrated,states,minSize,minType,scrolling,errors:errors.length});
  assert.deepEqual(errors.slice(0,5),[]);
 }finally{await browser.close()}
}
run(process.argv[2]||'chromium').catch(e=>{console.error(e);process.exitCode=1});
