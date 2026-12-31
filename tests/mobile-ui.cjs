// Exercise the bundled game in an isolated renderer, including the real reward and detail buttons.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const root=path.resolve(__dirname,'..'),build=path.join(root,'.build');
const tmp=path.resolve(process.env.MOBILE_TEST_DIR||build),screens=path.join(tmp,'screens');
assert.ok(tmp===build||tmp.startsWith(build+path.sep));
fs.mkdirSync(screens,{recursive:true});
// Keep the two engines independent. Test reporting never depends on an open stdout pipe.
const logFile=path.join(tmp,process.versions.electron?'mobile-ui.log':'mobile-webkit.log');
fs.writeFileSync(logFile,'');
const log=(...args)=>fs.appendFileSync(logFile,args.join(' ')+'\n');

// Injected inside the game's closure in a test-only copy of the HTML.
function fixtures(){
 muted=true;
 function result(id,replay=false){
  reset(id);
  profile.open=id;
  profile.best.fill(0).fill(3,0,replay?id:id-1);
  profile.cards.splice(0,profile.cards.length,...Profile.rewards.slice(0,id-1).flat());
  Object.assign(game,{phase:'won',time:135,kills:game.total,harvest:12550,answered:12,right:10});
  showResult(true);
 }
 function detail(id,kind='plant'){
  profile.cards.splice(0,profile.cards.length,...Profile.rewards.flat());
  profile.best.fill(3);
  unitInfo(kind,id,home);
 }
 function correctChoice(){
  const q=Study.review(recent.at(-1));
  return [...sheet.querySelectorAll('.choice')].find(b=>b.childNodes[1].textContent===q.choices[q.answer]);
 }
 function check(){
  const box=sheet.getBoundingClientRect(),body=sheet.querySelector('.content').getBoundingClientRect();
  const issues=[];
  if(box.left<0||box.right>innerWidth||box.top<0||box.bottom>innerHeight)issues.push('viewport');
  const {style}=sheet;
  const inset=k=>parseFloat(style.getPropertyValue('--safe-'+k))||0;
  if(box.left<inset('x')||box.right>innerWidth-inset('x')||box.top<inset('top')||box.bottom>innerHeight-inset('bottom'))issues.push('safe area');
  for(const el of sheet.querySelectorAll('.inside,.content,.content *')){
   if(getComputedStyle(el).display==='contents')continue;
   const r=el.getBoundingClientRect(),label=el.className||el.tagName;
   if(el.clientWidth&&(el.scrollWidth>el.clientWidth+1||el.scrollHeight>el.clientHeight+1))
    issues.push(label+' overflow '+(el.scrollWidth-el.clientWidth)+'x'+(el.scrollHeight-el.clientHeight));
   if(!el.matches('.inside')&&(r.top<body.top-1||r.bottom>body.bottom+1||r.left<body.left-1||r.right>body.right+1))
    issues.push(label+' outside');
   if(el.matches('button')){
    if(r.height<35||!el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)))issues.push('button '+el.textContent.trim());
   }
  }
  return issues.slice(0,4);
 }
 window.mobile={
  result,detail,check,
  answerIndex:()=>Number(correctChoice().dataset.index),
  savedLevel:()=>JSON.parse(localStorage.getItem(Profile.key)).open,
  progress:()=>[game.time,game.questionWait,game.ticket,game.answered,game.right,profile.data.log.at(-1)?.[3]],
  background(){
   // Read the stored snapshot before navigation can mask a missed save via pagehide.
   let departures=0;
   const count=()=>departures++;
   const hide=()=>{
    window.addEventListener('sproutbackground',count);
    Object.defineProperty(document,'hidden',{configurable:true,value:true});
    try{
     document.dispatchEvent(new Event('visibilitychange'));
     document.dispatchEvent(new Event('visibilitychange'));
     return JSON.parse(localStorage.getItem(Profile.key)).slot;
    }finally{
     // Finish this foreground/background cycle before testing the next one.
     window.removeEventListener('sproutbackground',count);
     Object.defineProperty(document,'hidden',{configurable:true,value:false});
     document.dispatchEvent(new Event('visibilitychange'));
     delete document.hidden;
    }
   };
   closePanel();profile.last=1;reset(1);GameSettingsCampaign.prepare(GameSettings.defaults);inGarden=true;checkpoint();
   put(0,4,0);game.dirty=true;
   const ready=hide();
   const layout=ready.phase==='ready'&&ready.dirty===true&&ready.plants.length===game.plants.length;
   start();game.questionWait=.001;tick(1/60);
   const asking=hide();
   const quizSaved=panel==='quiz'&&asking.phase==='play'&&asking.time===game.time
     &&asking.questionWait===game.questionWait&&asking.ticket===0&&asking.answered===0&&asking.rules.retry===5;
   sheet.querySelector('button.close').click();tick(1/60);
   const battle=hide();
   const paused=panel==='pause'&&battle.time===game.time&&battle.questionWait===game.questionWait;
   return {layout,quizSaved,paused,departures};
  },
  sweep(){
   const errors=[];
   function verify(name){
    const issues=check();
    if(issues.length)errors.push([name,...issues]);
   }
   closePanel();reset(1);start();inGarden=true;
   pausePanel();verify('pause');
   returnHome();
   const actions=[...sheet.querySelectorAll('.menu-item')];
   const inset=k=>parseFloat(sheet.style.getPropertyValue('--safe-'+k))||0;
   const blocked=actions.filter(b=>{
    const r=b.getBoundingClientRect();
    return r.left<inset('x')-1||r.right>innerWidth-inset('x')+1||r.top<inset('top')-1||r.bottom>innerHeight-inset('bottom')+1||
     r.height<35||!b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
   });
   const uniqueEntrances=['people','plant-duel'].every(cls=>actions.filter(b=>b.classList.contains(cls)).length===1);
   if(actions.length!==8||!uniqueEntrances||blocked.length||sheet.querySelector('.content').scrollHeight>innerHeight+1)
    errors.push(['home',...blocked.map(b=>b.textContent.slice(0,5))]);
   for(let id=1;id<=Campaign.levels.length;id++){result(id);verify('level '+id)}
   result(5,true);verify('replay');
   game.phase='lost';resultPanel();verify('revive');
   profile.cards.length=0;
   unitInfo('plant',57,home);verify('locked');
   for(const s of seeds){detail(s.id);verify(s.name)}
   for(const s of foeStats){detail(s.id,'foe');verify(s.name)}
   return {failed:errors.length,examples:errors.slice(0,3)};
  },
  question(){
   closePanel();profile.last=1;reset(1);GameSettingsCampaign.prepare(GameSettings.defaults);inGarden=true;start();
   game.questionWait=.001;tick(1/60);
   const t=game.time;tick(1);
   const title=sheet.querySelector('h1').textContent;
   correctChoice().click();sheet.querySelector('[data-next]').click();
   const resumed=panel==='';
   pausePanel();
   return [title,t===game.time,resumed];
  },
  peopleDefense(){
   home();
   profile.best[0]=3;profile.arenaBoss=7;save();
   const saved=localStorage.getItem(Profile.key);
   sheet.querySelector('.menu-item.people').click();
   sheet.querySelector('[data-start-boss]').click();
   for(const b of sheet.querySelectorAll('[data-pd-fill]'))b.click();
   sheet.querySelector('[data-pd-start]').click();
   const battle=document.querySelector('main.people-defense-screen');
   const zones=[...battle.querySelectorAll('.people-player-zone')];
   const rect=e=>e.getBoundingClientRect();
   const visible=e=>rect(e).top>=0&&rect(e).bottom<=innerHeight+1&&rect(e).width>0;
   const result={
    overflow:sheet.open||battle.scrollHeight>innerHeight+1||battle.scrollWidth>innerWidth+1,
    controlsVisible:[...battle.querySelectorAll('button')].every(visible),
    split:zones.length===2&&rect(zones[0]).right<=rect(zones[1]).left&&zones.every(visible)
   };
   battle.querySelector('[data-action=home]').click();
   result.preserved=panel==='home'&&sheet.open&&localStorage.getItem(Profile.key)===saved;
   return result;
  },
  skill(){
   closePanel();reset(1);GameSettingsCampaign.prepare(GameSettings.defaults);start();
   resize();render();
   const [x,y,w,h]=sideRect('change'),center={x:x+w/2,y:y+h/2};
   const visible=ox+x*scale>=0&&ox+(x+w)*scale<=view.width&&oy+y*scale>=0&&oy+(y+h)*scale<=view.height;
   act(buttonAt(center),center);
   correctChoice().click();
   [...sheet.querySelectorAll('.foot button')].find(b=>b.textContent==='选择植物').click();render();
   const aiming=!sheet.open&&game.aiming&&view.style.cursor==='crosshair';
   const target={x:midX(0)-(vertical?224:0),y:midY(1)+fieldY()};
   act(buttonAt(target),target);render();
   return {visible,aiming,charging:manualCaster()?.t===0&&!game.aiming&&!sheet.open};
  }
 };
}

const entry=path.join(tmp,process.versions.electron?'mobile-test.html':'mobile-webkit-test.html');
const html=fs.readFileSync(process.env.MOBILE_TEST_ENTRY||path.join(root,'萌芽保卫战.html'),'utf8');
const init='reset(profile.last,profile.deck);';
assert.ok(html.includes(init));
fs.writeFileSync(entry,html.replace(init,()=> '('+fixtures.toString()+')();'+init));
const noAnimation='*{animation:none!important;transition:none!important}';
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));

async function chromium(BrowserWindow){
 const win=new BrowserWindow({show:false,frame:false,useContentSize:true,webPreferences:{
  contextIsolation:true,sandbox:true,offscreen:true,backgroundThrottling:false
 }});
 const wc=win.webContents,js=code=>wc.executeJavaScript(code,true);
 const shot=async name=>{
  wc.invalidate();await wait(100);
  fs.writeFileSync(path.join(screens,'mobile-'+name+'.png'),(await wc.capturePage()).toPNG());
 };
 const reload=async()=>{await win.loadFile(entry);await wc.insertCSS(noAnimation)};
 await reload();
 await run({js,shot,reload,resize:(w,h)=>win.setContentSize(w,h),tap:selector=>js(`sheet.querySelector(${JSON.stringify(selector)}).click()`)});
}

async function webkit(){
 const browser=await require('playwright').webkit.launch();
 try{
  const page=await browser.newPage({isMobile:true,hasTouch:true,deviceScaleFactor:2});
  const reload=async()=>{await page.goto(pathToFileURL(entry).href);await page.addStyleTag({content:noAnimation})};
  await reload();
  await run({
   reload,
   js:code=>page.evaluate(code),
   resize:(width,height)=>page.setViewportSize({width,height}),
   tap:selector=>page.locator(selector).first().tap({timeout:3000}),
   shot:name=>page.screenshot({path:path.join(screens,'mobile-webkit-'+name+'.png')})
  });
 }finally{await browser.close()}
}

async function run({js,shot,resize,tap,reload}){
 assert.deepEqual(await js('mobile.background()'),{layout:true,quizSaved:true,paused:true,departures:3});
 log('PASS 模拟切后台时保存布阵和未答随机题的战斗进度，正常战斗自动暂停');
 const sizes=[[480,280],[480,300],[480,320],[568,280],[568,300],[568,320],[640,320],[640,360],[667,375],[740,360],
  [812,375,44,0,21],[844,390,47,0,21],[915,412,32,0,24],[1024,600],[1024,768],
  [320,480],[320,568],[360,640,0,24,24],[390,844,0,47,34],
  [320,568,0,20,20],[360,640,0,24,48],[375,812,0,44,34],[393,852,0,59,34],
  [568,320,0,20,20],[640,360,0,24,24],[640,360,24,24,24],[667,375,0,24,24]];
 let failed=0;
 for(const [w,h,x=0,top=0,bottom=0] of sizes){
  await resize(w,h);await wait(60);
  assert.deepEqual(await js('[innerWidth,innerHeight]'),[w,h]);
  await js(`sheet.style.cssText='--safe-x:${x}px;--safe-top:${top}px;--safe-bottom:${bottom}px'`);
  const result=await js('mobile.sweep()');
  failed+=result.failed;
  log(w+'x'+h+' insets='+[x,top,bottom].join('/'),result.failed?JSON.stringify(result):'PASS');
  if((w===568&&h===320&&!top)||w===844){
   await js('mobile.result(5)');await shot('win-'+w);
   assert.deepEqual(await js('[...sheet.querySelectorAll(".prize b")].map(b=>b.textContent.split(" · ")[0])'),['雷光莲','双穗麦']);
   assert.deepEqual(await js('[...sheet.querySelectorAll(".result-actions button:enabled")].map(b=>b.textContent)'),
    ['冒险地图','再试一次','答题开启下一关','主菜单','花园图鉴','学习园地']);
   assert.match(await js('sheet.innerText'),/本局答对 10 \/ 12 题/);
   assert.match(await js('sheet.innerText'),/新僵灵图鉴/);
   await tap('.prize.rare');await shot('plant-'+w);
   assert.equal(await js('sheet.querySelector("h1").textContent'),'雷光莲');
   if(w===568){
    await resize(320,480);await wait(60);
    assert.deepEqual(await js('[innerWidth,innerHeight]'),[320,480]);
    assert.deepEqual(await js('mobile.check()'),[]);
    await shot('lotus-portrait');
    await tap('.unit-guidance .foot button');
    assert.equal(await js('sheet.dataset.panel'),'result');
    await resize(w,h);await wait(60);
    assert.deepEqual(await js('mobile.check()'),[]);
    await tap('.prize.rare');
   }
   await tap('.foot button');
   assert.equal(await js('sheet.dataset.panel'),'result');
   await tap('.result-actions .primary');
   assert.equal(await js('sheet.querySelector("h1").textContent'),'答题解锁');
   const wrong=(await js('mobile.answerIndex()')+1)%3;
   await tap(`.choice[data-index='${wrong}']`);
   assert.equal(await js('mobile.savedLevel()'),5);
   await tap('[data-next]');
   await tap(`.choice[data-index='${await js('mobile.answerIndex()')}']`);
   assert.equal(await js('mobile.savedLevel()'),6);
   await tap('[data-next]');
   assert.equal(await js('sheet.dataset.panel'),'lineup');
   assert.equal(await js('sheet.querySelector("h1").textContent'),'第 6 关 · 银杏长廊');
   log(w+'x'+h+' PASS 第五关双奖励、资料返回、答错重试与第六关解锁');
  }
  if(w===320||w===390){await js('mobile.detail(12)');await shot('portrait-'+h+(w===320&&top?'-bars':''))}
   if((w===320&&h===480)||(w===568&&h===320&&!top)){
    const people=await js('mobile.peopleDefense()');
    log(w+'x'+h+' people-defense '+(people.overflow||!people.controlsVisible||!people.split?'FAIL ':'PASS ')+JSON.stringify(people));
    assert.equal(people.overflow,false,'多人防御战内容区出现溢出');
    assert.ok(people.preserved,'多人防御战返回后应保留冒险存档');
    assert.ok(people.controlsVisible&&people.split,'全屏左右双区及操作应全部可见');
    const skill=await js('mobile.skill()');
    log(w+'x'+h+' skill '+(Object.values(skill).every(Boolean)?'PASS ':'FAIL ')+JSON.stringify(skill));
    assert.deepEqual(skill,{visible:true,aiming:true,charging:true});
   }
 }
 assert.deepEqual(await js('mobile.question()'),['技能答题',true,true]);
 const saved=await js('mobile.progress()');
 assert.ok(saved[0]>0);assert.equal(saved[1],30);
 assert.deepEqual(saved.slice(2),[1,1,1,'random']);
 await reload();
 await tap('.menu-item.green');
 assert.equal(await js('sheet.dataset.panel'),'pause');
 assert.deepEqual(await js('mobile.progress()'),saved);
 assert.equal(failed,0,'移动端布局异常');
 log('PASS 单屏结算、资料、奖励往返、下一关、随机题暂停、发奖和重载续玩');
}
if(process.versions.electron){
 const {app,BrowserWindow}=require('electron');
 app.setPath('userData',fs.mkdtempSync(path.join(tmp,'mobile-ui-')));
 app.disableHardwareAcceleration();
 app.commandLine.appendSwitch('force-device-scale-factor','1');
 app.whenReady().then(()=>chromium(BrowserWindow)).then(()=>app.exit(0)).catch(e=>{log(e.stack);app.exit(1)});
}else webkit().catch(e=>{log(e.stack);process.exitCode=1});
