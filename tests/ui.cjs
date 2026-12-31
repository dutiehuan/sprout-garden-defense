const {app,BrowserWindow}=require('electron');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),build=path.join(root,'.build');
const tmp=process.env.GARDEN_UI_DIR?path.resolve(process.env.GARDEN_UI_DIR):build;
assert.ok(tmp===build||tmp.startsWith(build+path.sep),'UI test output must stay inside .build');
const entry=path.join(tmp,'test.html'),screens=path.join(tmp,'screens');
fs.mkdirSync(screens,{recursive:true});
const logFile=path.join(tmp,'ui.log');
fs.writeFileSync(logFile,'');
const log=(...args)=>fs.appendFileSync(logFile,args.join(' ')+'\n');
app.setPath('userData',fs.mkdtempSync(path.join(tmp,'ui-')));
// Offscreen captures must also work when Windows loses its GPU surface during a resize.
app.disableHardwareAcceleration();
app.commandLine.appendSwitch('force-device-scale-factor','1');
const run=async()=>{
 const target=process.env.GARDEN_UI_ENTRY||path.join(root,'萌芽保卫战.html');
 const original=fs.readFileSync(target,'utf8');
 fs.writeFileSync(entry,original.replace('reset(profile.last,profile.deck);',`
   window.g={
    get state(){return [game.phase,panel,game.level.id,game.kills,game.casts,game.revived,game.pick,profile.data.log.length]},
    clear(){inGarden=false;localStorage.clear()},
    get timer(){return game.time},get ticket(){return game.ticket},get gold(){return game.gold},
    get aiming(){return game.aiming},get charging(){return manualCaster()?.t},
    randomQuiz(){game.questionWait=.001;tick(1/60)},
    get retry(){return game.rules.retry},
    finishRetry(){for(let i=0;i<300&&game.rules.retry>0;i++)tick(1/60);return game.rules.retry},
    get deck(){return game.deck.slice()},
    get cards(){return [...profile.cards]},
    get prize(){return game.prizes[0]},
    get plants(){return game.plants.map(p=>p.t)},
    get data(){return JSON.parse(window.localStorage.getItem(Profile.key))},
    showBoss(){const q=game.queue.find(e=>foeStats[e.type].rank==='final');spawn(q.row,q.type,midX(6));render()},
    hit:(x,y)=>buttonAt({x,y}),
    lose(){game.carts[1].state='gone';spawn(1,0,300);tick(1/60)},
    win(){game.index=game.queue.length;game.foes=[];game.kills=game.total;waveEnd()},
    get answer(){const p=sheet.querySelector('.prompt').textContent;
      let q;for(const item of [recent.at(-1),...profile.data.log.map(r=>r[1])]){
       const t=Study.review(item);if(t.prompt===p){q=t;break}
      }
      return [...sheet.querySelectorAll('.choice')].findIndex(el=>el.childNodes[1].textContent===q.choices[q.answer])},
    demo(){reset(10,[0,1,7,8,9,11,12]);resize();put(7,4,0);put(8,2,3);put(9,1,1);put(10,3,1);put(11,0,1);put(12,2,2);
     spawn(1,4,midX(6));spawn(3,3,midX(5));spawn(4,10,midX(7));spawn(2,5,midX(5));spawn(0,7,midX(4));render()}
   };reset(profile.last,profile.deck);`));
 const errors=[];
 const w=new BrowserWindow({width:1200,height:720,useContentSize:true,show:false,frame:false,
 webPreferences:{contextIsolation:true,sandbox:true,nodeIntegration:false,backgroundThrottling:false,offscreen:true}});
 const wc=w.webContents;
 wc.on('console-message',event=>{if(event.level==='error'){log(event.message,event.lineNumber);errors.push(event.message)}});
 wc.on('render-process-gone',(_,details)=>{throw Error(JSON.stringify(details))});
 const js=code=>wc.executeJavaScript(code,true);
 const state=()=>js('g.state');
 const wait=ms=>new Promise(r=>setTimeout(r,ms));
 const shot=async(name)=>{
  await wait(260);
  const open=await js("document.getElementById('sheet').open");
  if(open){
   const visible=await js("document.querySelector('.content').getBoundingClientRect().height");
   assert.ok(visible>50,'面板未渲染 '+name);
  }
  // Offscreen rendering can return the previous menu frame briefly after a resize.
  let pic,pixels;
  for(let attempt=0;attempt<10;attempt++){
   wc.invalidate();await wait(90);
   pic=await wc.capturePage();
   if(!open||name.startsWith('menu'))break;
   pixels=pic.toBitmap();
   if(pixels[1]<170)break;
  }
  if(open&&!name.startsWith('menu'))
   assert.ok(pixels[1]<170,'面板背景未出现 '+name+' '+pixels.slice(0,4).toString('hex'));
  fs.writeFileSync(path.join(screens,name+'.png'),pic.toPNG());
  const overflow=await js("document.querySelector('dialog').open?[...document.querySelectorAll('.content, .inside, header, .deploy, button')].filter(e=>e.scrollWidth>e.clientWidth+2).map(e=>e.textContent.slice(0,25)):[]");
  assert.deepEqual(overflow,[],'横向溢出 '+name+' '+overflow);
 };
 const click=async text=>{
  const clicked=await js(`(()=>{const b=[...document.querySelectorAll('#sheet button')].find(b=>b.textContent.includes(${JSON.stringify(text)})&&!b.disabled);if(b)b.click();return !!b})()`);
  if(!clicked)throw Error('找不到 '+text+' '+await js("sheet.innerText"));
 };
 const key=k=>js(`window.dispatchEvent(new KeyboardEvent("keydown",{key:${JSON.stringify(k)}}))`);
 const pick=correct=>js(`document.querySelectorAll('.choice')[(g.answer+${correct?0:1})%3].click()`);
 const next=()=>js(`document.querySelector('[data-next]').click()`);
 const pointer=(x,y)=>js(`document.querySelector('#game').dispatchEvent(new PointerEvent('pointerdown',{isPrimary:true,button:0,clientX:${x},clientY:${y}}))`);
 const tap=selector=>js(`document.querySelector(${JSON.stringify(selector)}).click()`);
 const deploy=async()=>{
  assert.equal(await js("sheet.dataset.panel"),'lineup');
  await tap('[data-deploy]');
  assert.ok(!await js("sheet.open"));
 };
 const panelIs=async kind=>assert.equal((await state())[1],kind);
 const begin=async()=>{await click('开始游戏');await tap('.waypoint.current')};
 await w.loadFile(target);
 const {productName}=require('../desktop/package.json');
 assert.equal(wc.getTitle(),productName);
 assert.equal(w.getTitle(),productName);
 assert.equal(await js("document.querySelector('#panel-title').textContent"),productName);
 await shot('menu');
 assert.ok(await js("document.querySelector('.menu-item.green').disabled"));
 await click('设置');await click('两倍速');await click('正常');await click('返回');
 await click('退出');
 assert.ok(await js("sheet.textContent").then(text=>text.includes('《'+productName+'》')));
 await click('返回');
 log('PASS Electron 网页标题、窗口标题、主菜单与退出确认名称一致');
 await click('多人防御战');
 assert.ok(await js('sheet.querySelector("[data-start-boss]").disabled'));
 await tap('button.close');
 await js("localStorage.setItem('sprout.garden.v2',JSON.stringify({best:[3]}))");
 await w.loadFile(target);
 await click('多人防御战');
 await tap('[data-start-boss]');
 await js('('+require('./people-deploy.cjs').toString()+')()');
 assert.equal(await js('sheet.open'),false);
 assert.equal(await js("document.querySelectorAll('.people-player-zone').length"),2);
 await tap('.people-choice');
 assert.equal(await js("document.querySelectorAll('.pd-right').length"),1);
 await key('Escape');
 assert.ok(await js("!!document.querySelector('.pd-intermission')"));
 await tap('[data-action=switch]');
 await js('('+require('./people-deploy.cjs').toString()+')()');
 assert.equal(await js("document.querySelectorAll('.people-player-zone').length"),4);
 await shot('people-desktop');
 await tap('[data-action=home]');
 assert.ok(await js("sheet.open&&sheet.dataset.panel==='home'&&!document.querySelector('.people-defense-screen')"));
 await js('localStorage.clear()');await w.loadFile(target);
 log('PASS Electron 双人答题、Esc 暂停、切换四人、回到主菜单');
 for(const [x,y] of [[390,844],[850,570],[1200,720]]){
  w.setContentSize(x,y);await shot('menu'+x);await click('开始游戏');await shot('world'+x);
  assert.equal(await js("sheet.querySelectorAll('.waypoint:disabled').length"),4);
  assert.equal(await js("sheet.querySelectorAll('.province:disabled').length"),9);
  assert.ok(await js(`(()=>{
    const p=sheet.querySelector('.waypoint.current').getBoundingClientRect(),v=sheet.querySelector('.terrain').getBoundingClientRect();
    return p.x>v.x&&p.y>v.y&&p.right<v.right&&p.bottom<v.bottom
  })()`));
  await click('全图');await shot('globe'+x);
  assert.ok(await js("!!sheet.querySelector('.atlas-land.overview')"));
  await click('定位');
  assert.ok(await js(`(()=>{
   const v=sheet.querySelector('.terrain'),l=v.scrollLeft;
   for(const [name,x] of [['pointerdown',270],['pointermove',100],['pointerup',100]])v.dispatchEvent(new PointerEvent(name,{pointerType:'mouse',pointerId:1,buttons:1,clientX:x,clientY:125,bubbles:true}));
   return v.scrollLeft>l;
  })()`));
  await click('返回');
 }
 await click('题库');await click('批量导入');await click('填入示例');await click('确认导入');
 await click('新增题目');
 await js(`Object.entries({subject:'en',grade:'6',prompt:'<b>Hello</b>',correct:'hi',wrong1:'a',wrong2:'b'}).forEach(([k,v])=>document.querySelector('form').elements[k].value=v)`);
 await click('保存题目');await shot('bank');
 assert.ok(await js("sheet.innerText.includes('<b>Hello</b>')"));
 await w.loadFile(target);await click('题库');await click('六年级');
 assert.equal(await js("sheet.querySelectorAll('.entry').length"),1);
 await click('编辑');await js("document.querySelector('[name=prompt]').value='Hello'");await click('保存题目');
 await click('删除');await click('确认删除');await click('全部科目');await click('全部年级');
 await click('试答');assert.ok(await js("sheet.innerText.includes('24 ÷ 6')"));await click('×');
 await click('删除');await click('确认删除');await click('返回');
 await begin();
 await shot('lineup');
 assert.equal(await js("sheet.querySelectorAll('.packet').length"),5);
 await click('图鉴');await shot('atlas');
 assert.equal(await js("sheet.querySelectorAll('.packet').length"),58);
 assert.equal(await js("sheet.querySelectorAll('.packet.unowned .silhouette').length"),53);
 assert.equal(await js("sheet.querySelectorAll('.packet.unowned em').length"),53);
 assert.equal(await js("sheet.querySelectorAll('.packet.rare').length"),10);
 assert.ok(!await js("sheet.innerText.includes('星芒兰')"));
 await tap('.packet[data-unit="5"]');await shot('sealed');
 assert.ok(await js("sheet.innerText.includes('第 1 关')&&!sheet.innerText.includes('星芒兰')&&!sheet.innerText.includes('专属技能')"));
 await click('返回');await click('向日葵');await shot('unit');await click('返回');
 await click('僵灵 ·');await shot('foes');
 assert.equal(await js("sheet.querySelectorAll('.packet.unowned .silhouette').length"),50);
 await tap('.packet[data-unit="10"]');assert.ok(!await js("sheet.innerText.includes('永夜王')"));await click('返回');await click('返回');
 await tap('.scout-foe.mini');assert.ok(await js("sheet.innerText.includes('尚未解锁')"));await click('返回');
 await tap('.packet[data-unit="1"]');await tap('.packet[data-unit="2"]');
 assert.ok(await js("document.querySelector('[data-deploy]').disabled"));
 assert.ok(await js("document.querySelector('.deck-note').textContent.includes('攻击')"));
 await click('推荐阵容');await deploy();
 await shot('home');
 await pointer(351,676);
 assert.equal(await js("document.getElementById('sheet').dataset.panel"),'school');
 await shot('school');
 const art=await js('document.querySelector("header canvas").toDataURL()');
 fs.writeFileSync(path.join(tmp,'icon.png'),Buffer.from(art.split(',')[1],'base64'));
 await js(`document.querySelector('#sheet .close').click()`);
 await key('l');await shot('map');
 assert.equal(await js("document.querySelectorAll('.waypoint').length"),5);
 assert.equal(await js("document.querySelectorAll('.province').length"),10);
 assert.equal(await js("document.querySelectorAll('.mist').length"),9);
 await w.loadFile(entry);
 // File selection, combat selection, wrong answers and unspent credits use a temporary Electron profile.
 await click('题库');await click('批量导入');
 await js(`(()=>{
  const file=new File(['英语,6,Pick the fruit,apple,car,bus,Apple is a fruit.'],'family.csv',{type:'text/csv'});
  const dt=new DataTransfer();dt.items.add(file);const input=document.querySelector('input[type=file]');
  input.files=dt.files;input.dispatchEvent(new Event('change'));
 })()`);
 for(let i=0;i<50&&!await js("document.querySelector('textarea').value");i++)await wait(20);
 await click('确认导入');await click('设置');await click('六年级');await click('英语');await click('返回');await click('返回');
 await begin();await deploy();await key(' ');assert.equal(await js('g.ticket'),0);
 await js('g.randomQuiz()');await panelIs('quiz');
 assert.equal(await js("document.querySelector('.prompt').textContent"),'Pick the fruit');
 await pick(false);assert.equal(await js('g.retry'),5);await next();await panelIs('');
 await key('s');await key('q');await panelIs('');assert.equal(await js('g.ticket'),0);
 assert.equal(await js('g.finishRetry()'),0);
 await key('s');await panelIs('quiz');await pick(true);await next();
 assert.deepEqual(await js('g.data.data.log.map(r=>r[3])'),['random','skill']);
 assert.equal(await js('g.aiming'),false);await key('s');await panelIs('game-stock');
 await tap('[data-gs-use]');assert.equal(await js('g.aiming'),true);
 await key('p');await click('主菜单');await w.loadFile(entry);await click('继续');
 await panelIs('pause');assert.equal(await js('g.ticket'),1);assert.equal(await js('g.aiming'),false);
 await click('继续游戏');await key('5');await pointer(984,188);await key('s');
 await panelIs('game-stock');await tap('[data-gs-use]');await pointer(984,188);
 assert.equal(await js('g.ticket'),1);assert.equal(await js('g.charging'),4);
 for(let i=0;i<40&&await js('g.ticket');i++)await wait(50);
 assert.equal(await js('g.ticket'),0);
 await js('g.clear()');await w.loadFile(entry);await begin();
 await panelIs('lineup');
 await tap('.packet[data-unit="4"]');await click('图鉴');await click('返回');
 assert.ok(!await js("sheet.querySelector('[data-unit=\"4\"]').classList.contains('picked')"));
 await deploy();assert.deepEqual(await js('g.deck'),[0,1,2,3]);
 await pointer(614,278);await pointer(876,675);await click('推荐阵容');await tap('[data-deploy]');
 await panelIs('confirm');await click('保留原阵容');assert.deepEqual(await js('g.deck'),[0,1,2,3]);
 await pointer(876,675);await click('推荐阵容');await tap('[data-deploy]');await click('重新布阵');
 assert.deepEqual(await js('g.deck'),[0,1,2,3,4]);
 await js("g.clear()");await w.loadFile(entry);await begin();await deploy();
 assert.deepEqual(await state(),['ready','',1,0,0,false,null,0]);
 await key('6');await panelIs('lineup');await click('回到草坪');
 const shovel=async()=>js(`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>{
   resolve(getComputedStyle(document.querySelector('#game')).cursor.includes('svg'));
  })))`);
 await pointer(110,630);assert.equal((await state())[6],-1);
 assert.ok(await shovel(),await js("document.querySelector('#game').outerHTML.slice(0,240)+' '+getComputedStyle(document.querySelector('#game')).cursor.slice(0,60)"));
 await js("document.querySelector('#game').dispatchEvent(new PointerEvent('pointermove',{pointerType:'mouse',clientX:516,clientY:188}))");
 await wait(100);assert.ok(await shovel());await pointer(516,188);await wait(100);
 assert.equal(await js('g.plants.length'),5);assert.equal(await js('g.gold'),300);assert.ok(!await shovel());
 await key('8');await wait(100);assert.ok(await shovel());await key('Escape');await wait(100);assert.ok(!await shovel());
 await pointer(876,675);await panelIs('lineup');
 await tap('.packet[data-unit="3"]');await tap('[data-deploy]');await click('重新布阵');
 assert.ok(!await js("g.plants.includes(3)"));
 await key('4');assert.equal((await state())[6],4);
 await pointer(876,675);await click('推荐阵容');await deploy();
 await key('b');await click('三年级');await click('英语');
 await click('语文'); // set battle subject
 await js(`document.querySelector('.subjects button').click()`);
 for(let i=0;i<5;i++){await pick(i!==0);await next()}
 assert.equal((await state())[1],'summary');
 await click('返回学习园地');await click('错题本');await shot('book');
 await click('重做');await pick(true);await next();await click('返回错题本');await click('已掌握');
 assert.equal(await js('document.querySelectorAll(".entry").length'),1);
 await click('返回');await click('家长报告');await shot('report');
 await click('返回');await click('返回');
 assert.equal((await state())[7],6);
 await key(' ');await key('i');await panelIs('atlas');
 const paused=await js('g.timer');await click('向日葵');await shot('paused-guide');assert.equal(await js('g.timer'),paused);
 await click('返回');await click('返回');
 assert.equal(await js('g.ticket'),0);await key('s');await panelIs('quiz');
 await pick(true);assert.equal(await js('g.retry'),2);await click('选择植物');
 await panelIs('');await shot('skills');assert.equal(await js('g.ticket'),1);
 const gold=await js('g.gold');
 assert.equal(await js('g.aiming'),true);await pointer(330,286);assert.equal(await js('g.charging'),0);
 assert.equal(await js('g.gold'),gold);
 for(let i=0;i<40&&await js('g.ticket');i++)await wait(50);
 assert.equal(await js('g.ticket'),0);assert.equal(await js('g.gold'),gold+50);
 assert.equal(await js('g.finishRetry()'),0);await key('q');await panelIs('quiz');
 const t=await js('g.timer');await shot('ultimate');assert.equal(await js('g.timer'),t);
 for(let i=1;i<=3;i++){
  await pick(true);assert.equal((await state())[4],Number(i===3));
  await next();await panelIs(i===3?'':'quiz');
 }
 assert.deepEqual((await state()).slice(0,5),['play','',1,0,1]);
 await key('q');await panelIs('game-stock');await tap('[data-gs-use]');
 assert.deepEqual((await state()).slice(0,5),['play','',1,3,0]);
 await js('g.lose()');await shot('lost');await click('答题复活');await pick(false);await next();await pick(true);await next();
 assert.deepEqual((await state()).slice(0,6),['play','',1,4,0,true]);
 await js('g.win()');await shot('won');
 const prize=await js('g.prize');assert.equal(prize,5);
 const cards=await js('g.cards');await click('查看资料');await click('返回');
 assert.deepEqual(await js('g.cards'),cards);
 await click('答题开启');await pick(true);await next();
 await panelIs('lineup');await tap('.packet[data-unit="'+prize+'"]');
 assert.equal(await js('sheet.querySelectorAll(".packet.picked").length'),6);
 await click('图鉴');await click('星芒兰');await click('返回');await click('僵灵 ·');await click('普通僵灵');await click('返回');await click('返回');
 await deploy();assert.equal((await state())[2],2);
 await key('6');assert.equal((await state())[6],prize);
 await w.loadFile(entry);
 await click('继续');assert.equal(await js('g.deck[5]'),prize);
 assert.equal((await state())[2],2);assert.equal((await state())[7],13);
 assert.deepEqual(await js('g.data.data.log.slice(6).map(r=>r[3])'),
  ['skill','ultimate','ultimate','ultimate','revive','revive','unlock']);
 await key('6');assert.equal((await state())[6],prize);
 await key(' ');await wait(240);await key(' ');await panelIs('pause');
 const timeSaved=await js('g.timer');await click('主菜单');await panelIs('home');await w.loadFile(entry);await click('继续');
 await panelIs('pause');assert.ok(timeSaved>0);assert.equal(await js('g.timer'),timeSaved);await click('继续游戏');
 await js('g.lose()');await click('答题复活');await pick(true);await next();await js('g.lose()');
 assert.equal(await js('document.querySelector("#sheet").innerText.includes("答题复活")'),false);
 await click('再试一次');await deploy();await js('g.demo()');await shot('boss');
 for(const [x,y] of [[390,844],[820,860],[1024,600]]){
  w.setContentSize(x,y);await shot('garden'+x);
  await key('b');await shot('school'+x);await click('家长报告');await shot('report'+x);await click('返回');await click('返回');
  await key('l');await shot('map'+x);await click('返回');
  await key('i');await shot('atlas'+x);await click('僵灵 ·');await shot('foes'+x);
  await tap('.packet[data-unit="9"]');await shot('detail'+x);await click('返回');await click('返回');
 }
 await w.loadFile(entry);await begin();
 for(let id=2;id<=50;id++){
  await panelIs('lineup');
  if(id===5||id===10||id===50){
   for(const [x,y] of [[390,844],[820,860],[1024,600],[850,520],[1200,720]]){
    w.setContentSize(x,y);await shot('lineup'+id+'-'+x);
    assert.ok(await js('document.querySelector("[data-deploy]").getBoundingClientRect().bottom<innerHeight'));
   }
  }
  await deploy();
  assert.equal((await state())[2],id);
  await key(' ');
  if(id===5||id===10||id===50){await js('g.showBoss()');await shot('boss'+id)}
  await js('g.win()');
  if(id===50){
   assert.equal(await js("document.getElementById('panel-title').textContent"),'五十关全胜！');
   await click('冒险地图');
   assert.equal(await js("document.querySelectorAll('.waypoint.done').length"),50);
   assert.equal(await js("document.querySelectorAll('.mist').length"),0);
   await shot('world-complete');await click('全图');await shot('world-open');
   assert.equal(await js("sheet.querySelectorAll('.waypoint:not(:disabled)').length"),50);
   await tap('[data-map="4"]');await shot('world-sakura');
   assert.ok(await js("sheet.querySelector('[data-area]').innerText.includes('绯樱庭院')"));
   break;
  }
  await click('答题开启');await pick(false);
  await click('稍后再答');assert.equal((await state())[2],id);
  assert.deepEqual(await js('g.data.nextGate'),{id:id+1,need:1,right:0});
  if(id%5===0){
   await click('冒险地图');
   assert.equal(await js("document.querySelectorAll('.mist').length"),10-id/5);
   await click('驱雾 · 还差 1 题');await pick(true);await next();
  }else{await click('答题开启');await pick(true);await next()}
  assert.equal(await js('g.data.nextGate'),null);assert.equal(await js('g.data.open'),id+1);
 }
 await w.loadFile(entry);await begin();assert.equal((await state())[2],50);
 assert.equal(await js('g.cards.length'),53);
 await click('图鉴');assert.equal(await js("sheet.querySelectorAll('.unowned').length"),0);
 await click('银河葵');await shot('rare58');await click('返回');await click('僵灵 ·');
 assert.equal(await js("sheet.querySelectorAll('.unowned').length"),0);
 await click('永夜王');assert.ok(await js("sheet.innerText.includes('2400')"));await click('返回');await click('返回');
 await click('推荐阵容');await tap('.packet[data-unit="57"]');
 assert.ok(await js('sheet.querySelector(".deck-note").innerText.includes("卡位已满")'));
 await deploy();
 await key('b');
 for(let i=1;i<3;i++){
  await js("document.querySelectorAll('.subjects button')["+i+"].click()");
  await pick(true);await click('×');
 }
 await click('返回');await key(' ');await key('p');await key('r');
 await panelIs('lineup');await deploy();
 assert.equal((await state())[0],'ready');
 assert.deepEqual(errors,[]);
 log('PASS Electron 选卡与换阵、锁定剪影、铲子指针、逐关奖励、首领、地形图拖动与定位、五十关与迷雾、家长题库、专属技能、学习与错题、复活、存档和跨尺寸检查');
};
app.whenReady().then(run).then(()=>app.exit(0)).catch(e=>{log(e.stack);app.exit(1)});
