// Only transient battle state belongs in a checkpoint. Rebuild the campaign schedule on load.
let inGarden=false,lastCheckpoint=0;
function checkpoint(){
 if(!inGarden||!['play','ready'].includes(game.phase))return;
 const {level,initial,queue,times,markers,total,fx,shots,...state}=game;
 const flying=shots.map(b=>({...b,hits:b.hits?.map(e=>game.foes.indexOf(e))||null}));
 profile.slot=JSON.parse(JSON.stringify({...state,shots:flying,id:level.id}));
 lastCheckpoint=game.time;save();
}
function restoreBattle(){
 const s=profile.slot;
 if(!s||s.id!==profile.last||!['play','ready'].includes(s.phase))return false;
 try{
  const row=o=>o&&Number.isInteger(o.row)&&o.row>=0&&o.row<ROWS;
  const nums=(o,names)=>names.split(' ').every(k=>Number.isFinite(o[k]));
  if(!Array.isArray(s.deck)||JSON.stringify(cleanDeck(s.deck))!==JSON.stringify(s.deck)||
    ![0,1].includes(s.ticket)||typeof s.armCherry!=='boolean'||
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
  for(const k of Object.keys(game))if(Object.hasOwn(state,k)&&!['level','initial','queue','times','markers','total','fx','pick'].includes(k))game[k]=state[k];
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
 inGarden=true;speed=profile.speed;closePanel();resize();render();
 if(game.phase==='play')pausePanel();
}
function menuScene(){
 const art=sheet.querySelector('.cover'),w=art.clientWidth,h=art.clientHeight;
 if(!w||!h)return;
 const previous=c,dpr=Math.min(2,window.devicePixelRatio||1);
 art.width=w*dpr;art.height=h*dpr;
 c=art.getContext('2d');c.scale(dpr,dpr);c.lineCap=c.lineJoin='round';
 const narrow=w<670||w/h<1.08;
 const z=max(w/1440,h/870);
 at(w/2-720*z,h*.39,z);landscape(c);end();
 box(0,0,w,h,0,grad(0,h,'#50b6f355','#ffffff00','#40892330','#145a3670'));
 const x=narrow?w*.5:w*.302,y=narrow?h*.145:h*.26;
 const size=narrow?min(w/425,h/685):min(w/700,h/405);
 at(x,y,size);at(-190,-64);logo();end();
 const ribbon=narrow?60:62;
 box(-105,ribbon-14,210,28,14,'#235f4b','#fff5ba',2);
 label('学 习 冒 险  ·  花 园 远 征',0,ribbon,14,'#fff8c4');end();
 const floorY=narrow?h*.405:h*.747,scale=narrow?min(w/480,h/1020):min(w/790,h/480);
 at(x,floorY,scale);
 oval(0,14,184,24,'#1c551f39');
 for(const [t,px,py,sz] of [[3,-135,-25,.85],[2,125,-28,1.06],[0,-52,-63,1.55],[1,38,-36,1.44],[6,-107,-2,.8]]){
  shadow(px,py+sz*36,39*sz,9*sz);drawPlant(t,px,py,sz,2+px);
 }
 for(const [px,py] of [[-142,-112],[105,-113],[159,-60],[-168,-53],[74,-137]])star(px,py,8,'#fffcb4',.2);
 end();c=previous;
}
function home(){
 const level=Campaign.levels[profile.last-1],canResume=profile.started||!!profile.slot;
 const item=(icon,title,fn,css='',sub='')=>btn(`<span class="menu-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="${icon}"/></svg></span><span>${title}${sub?'<small>'+sub+'</small>':''}</span>`,fn,'menu-item '+css);
 screen('home','萌芽保卫战',()=>`
  <canvas class="cover" aria-hidden="true"></canvas>
  <div class="menu-board">
  ${item('M6 4L20 12L6 20Z','开始游戏',()=>mapPanel(home),'primary wide')}
  ${item('M5 8H1V4M2 8a10 10 0 1 1 1 10M12 6v6l4 3','继续',canResume?resumeGarden:null,'green wide',canResume?'第 '+level.id+' 关 · '+level.name+(profile.slot?' · 已存档':''):'尚无冒险进度')}
  ${item('M3 6h4m4 0h10M3 18h10m4 0h4M7 3h4v6H7zM13 15h4v6h-4z','设置',()=>settings(home))}
  ${item('M12 6Q6 2 2 4v15q4-2 10 1 6-3 10-1V4q-5-2-10 2v14','图鉴',()=>atlas(home))}
  ${item('M5 3h14v18H5zM9 8l1 1 2-2m-3 7h6m-6 3h4','题库',()=>bankPanel(home))}
  ${item('M11 4H4v16h7m3-13 6 5-6 5m6-5H9','退出',quitPanel)}
  ${profile.available?'':'<small>存档不可用，请检查本机存储。</small>'}
  </div>`,null);
 menuScene();
}
function settings(back){
 const redraw=()=>settings(back);
 const option=(name,key,value)=>btn(name,()=>{
  profile[key]=value;muted=profile.muted;speed=profile.speed;save();redraw();
 },profile[key]===value?'chosen':'');
 screen('settings','游戏设置',()=>`
 <div class="sheet"><div class="filters"><b>游戏音效</b>${option('开启','muted',false)}${option('静音','muted',true)}</div>
 <div class="filters"><b>战斗速度</b>${option('正常','speed',1)}${option('两倍速','speed',2)}</div></div>
 ${studySettings(redraw)}
 ${foot(btn('学习园地',()=>school(redraw)),btn('花园指南',()=>helpPanel(redraw)),btn('返回',back,'primary'))}`,back,3);
}
function quitPanel(){
 screen('quit','退出游戏',()=>`<p class="center">确定退出《萌芽保卫战》吗？</p>
 ${foot(btn('返回',home),btn('确认退出',()=>{
  screen('quit','已结束本次游戏',()=>`<p class="center">浏览器若未自动关闭，请关闭此标签页。</p>${foot(btn('返回主菜单',home))}`,home);
  window.close();
 },'primary'))}`,home);
}
window.addEventListener('pagehide',checkpoint);
window.addEventListener('beforeunload',checkpoint);
