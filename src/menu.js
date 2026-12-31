// Only transient battle state belongs in a checkpoint. Rebuild the campaign schedule on load.
let inGarden=false,lastCheckpoint=0,volumePending=false;
function saveVolume(){
 if(!volumePending)return;
 volumePending=false;save();
}
function checkpoint(){
 if(game.versus)return game.versus.checkpoint();
 if(!inGarden||!['play','ready'].includes(game.phase))return;
 const {level,initial,queue,times,markers,total,fx,shots,...state}=game;
 const flying=shots.map(b=>({...b,hits:b.hits?.map(e=>game.foes.indexOf(e))||null}));
 profile.slot=JSON.parse(JSON.stringify({...state,shots:flying,id:level.id}));
 lastCheckpoint=game.time;volumePending=false;save();
}
function restoreBattle(){
 const s=profile.slot;
 if(!s||s.id!==profile.last||!['play','ready'].includes(s.phase))return false;
 try{
  const row=o=>o&&Number.isInteger(o.row)&&o.row>=0&&o.row<ROWS;
  const nums=(o,names)=>names.split(' ').every(k=>Number.isFinite(o[k]));
  if(!Array.isArray(s.deck)||JSON.stringify(cleanDeck(s.deck))!==JSON.stringify(s.deck)||
    (!s.rules&&![0,1].includes(s.ticket))||typeof s.armCherry!=='boolean'||
    !nums(s,'time index wave gold sky harvest kills casts charge banner ratio used answered right')||
    !Number.isInteger(s.index)||s.index<0||s.index>Campaign.plan(s.id).queue.length||
    s.cd.length!==seeds.length||!s.cd.every(Number.isFinite)||s.carts.length!==ROWS||
    !s.carts.every(o=>row(o)&&Number.isFinite(o.x))||
    !s.plants.every(o=>row(o)&&s.deck.includes(o.t)&&nums(o,'col x y hp age anim timer kick flash roll'))||
    !s.foes.every(o=>row(o)&&foeStats[o.t]&&nums(o,'x hp maxHp speed stride bite seed skillTime slow haste cycle flash'))||
    !s.drops.every(o=>nums(o,'x y age dx duration seed fromX fromY toY'))||
    !s.shots.every(o=>row(o)&&seeds[o.t]?.shot&&nums(o,'x y age')&&(!o.hits||Array.isArray(o.hits))))return false;
  const state=JSON.parse(JSON.stringify(s));
  reset(s.id,s.deck);
  if(!Number.isFinite(state.questionWait)||state.questionWait<=0||state.questionWait>questionDelayMax)delete state.questionWait;
  // Keep the energy from a 3.3 cherry reservation. Targeting is transient
  // like a shovel selection. A charge, however, belongs to a specific plant.
  for(const k of Object.keys(game))if(Object.hasOwn(state,k)&&!['level','initial','queue','times','markers','total','fx','pick','aiming','armCherry'].includes(k))game[k]=state[k];
  if(!Number.isFinite(game.skillCd)||game.skillCd<0||game.skillCd>skillRecovery)game.skillCd=0;
  if(game.charge<0||game.charge>25)game.charge=0;
  if(typeof GameSettingsRules!=='undefined')GameSettingsRules.restore(game,s);
  let manualAllowed=game.ticket>0&&!game.skillCd;
  for(const p of game.plants){
   const w=p.windup;
   if(!w)continue;
   if(game.phase!=='play'||p.hp<=0||typeof w.manual!=='boolean'||!Number.isFinite(w.left)||
      w.left<=0||w.left>skillWindup||w.manual&&!manualAllowed)p.windup=null;
   else if(w.manual)manualAllowed=false;
  }
  game.dirty=!!s.dirty;
  for(const b of game.shots)if(b.hits)b.hits=b.hits.map(i=>game.foes[i]||null);
  lastCheckpoint=game.time;return true;
 }catch{return false}
}
function returnHome(){
 checkpoint();inGarden=false;home();
}
function resumeGarden(){
 if(!restoreBattle())return enterLevel(profile.last);
 inGarden=true;speed=profile.speed;engine.audio.scene(game.phase==='play'?'battle':'menu');closePanel();resize();render();
 if(game.phase==='play')pausePanel();
}
function coverArt(image,w,h){
 const z=max(w/image.naturalWidth,h/image.naturalHeight);
 const iw=w/z,ih=h/z;
 c.drawImage(image,(image.naturalWidth-iw)/2,(image.naturalHeight-ih)/2,iw,ih,0,0,w,h);
}
function drawMenuCover(w,h){
 const garden=clayImage('bg-menu');
 if(garden){
  coverArt(garden,w,h);
  box(0,0,w,h,0,grad(0,h,'#ffeabe22','#fff8df08','#133d482e','#0b3b4977'));
  return;
 }
 const z=max(w/1440,h/870);
 at(w/2-720*z,h*.39,z);landscape(c);end();
 box(0,0,w,h,0,grad(0,h,'#50b6f355','#ffffff00','#40892330','#145a3670'));
}
function paintMenuBackdrop(w,h){
 // On the first tap the title's full-size landscape is still available.
 // After rotation repaint just that landscape, without building a battle.
 const cover=sheet.querySelector('.cover[data-ready]');
 const previous=c;
 c=screenCtx;c.save();
 try{
  c.setTransform(view.width/w,0,0,view.height/h,0,0);
  if(cover&&Math.abs(cover.width/cover.height-w/h)<.01)c.drawImage(cover,0,0,w,h);
  else drawMenuCover(w,h);
 }finally{c.restore();c=previous}
}
function menuScene(){if(panel==='home')engine.paint('home')}
function paintTitle(){
 if(panel!=='home')return;
 const previous=c,dpr=min(2,window.devicePixelRatio||1);
 function paint(selector,draw){
  const el=sheet.querySelector(selector),{width:w,height:h}=el.getBoundingClientRect();
  if(!w||!h)return;
  const width=Math.round(w*dpr),height=Math.round(h*dpr);
  if(el.width===width&&el.height===height&&el.dataset.ready)return;
  el.width=width;el.height=height;
  c=el.getContext('2d');c.scale(width/w,height/h);c.lineCap=c.lineJoin='round';
  try{draw(w,h);el.dataset.ready='1'}finally{c=previous}
 }
 paint('.cover',drawMenuCover);
 paint('.menu-art',drawMenuArt);
}
function drawMenuArt(w,h){
 // The title never shares pixels with the button panel. Scale from the actual
 // grid cell after safe insets, button wrapping and the live viewport settle.
 const x=w/2,unit=min(w/390,h/315),groupHeight=min(h,465*unit);
 const top=(h-groupHeight)*.5,y=top+groupHeight*.24;
 at(x,y,unit);at(-190,-64);logo();end();
 box(-105,48,210,28,14,'#235f4b','#fff5ba',2);
 label('学 习 冒 险  ·  花 园 远 征',0,62,14,'#fff8c4');end();
 const floorY=top+groupHeight*.854,scale=min(w/430,groupHeight/395);
 at(x,floorY,scale);
 oval(0,14,184,24,'#1c551f39');
 for(const [t,px,py,sz] of [[3,-134,-30,1.03],[2,128,-39,1.14],[0,-61,-58,1.57],[1,55,-49,1.36]]){
  shadow(px,py+sz*36,39*sz,9*sz);drawPlant(t,px,py,sz,2+px);
 }
 const sprout=clayImage('logo-sprout');
 if(sprout){
  shadow(0,26,32,7);
  c.drawImage(sprout,-33,-73,66,101);
 }
 for(const [px,py] of [[-142,-112],[105,-113],[159,-60],[-168,-53],[74,-137]])star(px,py,8,'#fffcb4',.2);
 end();
}
function home(){
 engine.audio.scene('menu');
 const level=Campaign.levels[profile.last-1],canResume=profile.started||!!profile.slot;
 const item=(icon,title,fn,css='',sub='')=>btn(`<span class="menu-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="${icon}"/></svg></span><span>${title}${sub?'<small>'+sub+'</small>':''}</span>`,fn,'menu-item '+css);
 screen('home','萌芽保卫战',()=>`
  <canvas class="cover" aria-hidden="true"></canvas>
  <div class="menu-stage" aria-hidden="true"><canvas class="menu-art"></canvas></div>
  <div class="menu-board">
  ${item('M6 4L20 12L6 20Z','开始游戏',()=>mapPanel(home),'primary wide')}
  ${item('M5 8H1V4M2 8a10 10 0 1 1 1 10M12 6v6l4 3','继续',canResume?resumeGarden:null,'green wide',canResume?'第 '+level.id+' 关 · '+level.name+(profile.slot?' · 已存档':''):'尚无冒险进度')}
  ${item('M4 5h16v11H4zM8 20h8M12 16v4','多人防御战',()=>peopleBossPicker(),'people','2–4 人合作')}
  ${item('M4 4L20 20M20 4L4 20M3 14L10 21M21 14L14 21','双人擂台战',arenaMenu,'plant-duel','同机三种玩法')}
  ${item('M3 6h4m4 0h10M3 18h10m4 0h4M7 3h4v6H7zM13 15h4v6h-4z','设置',()=>settings(home))}
  ${item('M12 6Q6 2 2 4v15q4-2 10 1 6-3 10-1V4q-5-2-10 2v14','图鉴',()=>atlas(home))}
  ${item('M5 3h14v18H5zM9 8l1 1 2-2m-3 7h6m-6 3h4','题库',()=>bankPanel(home))}
  ${item('M11 4H4v16h7m3-13 6 5-6 5m6-5H9','退出',quitPanel)}
  ${profile.available?'':'<small>存档不可用，请检查本机存储。</small>'}
  </div>`,null);
 menuObserver.disconnect();
 menuObserver.observe(sheet.querySelector('.menu-stage'));
 menuScene();
}
function arenaMenu(){
 const mode=(id,title,rule,launch,attr)=>btn(
  `${artTag('plant',id)}<span><b>${title}</b><small>${rule}</small></span><i aria-hidden="true">›</i>`,
  ()=>launch(arenaMenu),'arena-mode',attr);
 screen('arena-menu','双人擂台战',()=>
  mode(3,'轮流守关','各守一次第 1 关，比比谁守得好',PlantPickDuel.open,'data-arena-turn')+
  mode(2,'同屏双线','各守一条线，先漏掉 3 只就输',ArenaDual.open,'data-arena-dual')+
  mode(1,'攻防互换','一人种植物，一人派僵灵，换边比总分',ArenaSwap.open,'data-arena-swap'),
  home,4);
}
function settings(back){
 const redraw=()=>settings(back);
 const option=(name,key,value)=>settingOption(name,key,value,()=>{
  if(key==='speed')speed=value;
  else{
   applyAudioSettings();
   sheet.querySelector('[data-muted-note]').hidden=!profile.muted;
  }
 },redraw);
 const channel=(name,label)=>{
  const key=name+'Volume',mute=name+'Muted',value=profile[key];
  return `<div class="channel">
   <div class="filters"><b>${label}</b>${option('开启',mute,false)}${option('静音',mute,true)}</div>
   <label class="audio-volume"><input type="range" min="0" max="1" step="0.01" value="${value}" data-audio-volume="${key}" aria-label="${label}音量"><output>${Math.round(value*100)}%</output></label>
  </div>`;
 };
 screen('settings','游戏设置',()=>`
 ${GameSettingsPanel.entry(redraw)}
 <div class="sheet audio-settings">
  <div class="filters"><b>全部声音</b>${option('开启','muted',false)}${option('静音','muted',true)}<small data-muted-note ${profile.muted?'':'hidden'}>已全部静音，开启后恢复下方设置</small></div>
  ${channel('music','背景音乐')}${channel('sfx','游戏音效')}
  <div class="filters"><b>战斗速度</b>${option('正常','speed',1)}${option('两倍速','speed',2)}</div>
 </div>
 ${studySettings(redraw)}
 ${foot(btn('学习园地',()=>school(redraw)),btn('花园指南',()=>helpPanel(redraw)),btn('返回',back,'primary'))}`,back,3);
 for(const input of sheet.querySelectorAll('input[data-audio-volume]')){
  input.addEventListener('input',()=>{
   const value=input.valueAsNumber;
   profile[input.dataset.audioVolume]=value;
   input.nextElementSibling.value=Math.round(value*100)+'%';
   // Preview each step, but serialize the entire notebook only on commit.
   applyAudioSettings();volumePending=true;
  });
  input.addEventListener('change',saveVolume);
  input.addEventListener('blur',saveVolume);
  input.addEventListener('pointercancel',saveVolume);
  if(input.dataset.audioVolume==='sfxVolume')input.addEventListener('change',()=>sound('coin'));
 }
}
function quitPanel(){
 screen('quit','退出游戏',()=>`<p class="center">确定退出《萌芽保卫战》吗？</p>
 ${foot(btn('返回',home),btn('确认退出',()=>{
  // A browser can keep this tab open after window.close().
  engine.audio.scene(null);
  screen('quit','已结束本次游戏',()=>`<p class="center">浏览器若未自动关闭，请关闭此标签页。</p>${foot(btn('返回主菜单',home))}`,home);
  window.close();
 },'primary'))}`,home);
}
function saveBeforeExit(){
 checkpoint();saveVolume();
}
window.addEventListener('beforeunload',saveBeforeExit);
