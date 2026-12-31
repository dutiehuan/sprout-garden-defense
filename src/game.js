function applyAudioSettings(){
 muted=profile.muted;
 engine.audio.configure({
  musicMuted:muted||profile.musicMuted,sfxMuted:muted||profile.sfxMuted,
  musicVolume:profile.musicVolume,sfxVolume:profile.sfxVolume
 });
}
function sound(name){engine.audio.play(name)}
function buttonAt(p,drop=dropAt(worldPoint(p))){
 if(panel)return '';
 if(inBox(p,sideRect('atlas')))return 'atlas';
 if(inBox(p,sideRect('change')))return game.phase==='ready'?'change':'skill';
 for(const name of ['map','school','ultimate'])if(inBox(p,navRect(name)))return name;
 for(let i=0;i<topIDs.length;i++)if(inBox(p,toolRect(i)))return topIDs[i];
 let m=worldPoint(p);
 for(let i=0;i<SLOT_COUNT;i++)if(inBox(p,cardRect(i)))return 'card'+i;
 if(inBox(p,shovelRect()))return 'card7';
 if(game.phase==='ready'&&inBox(p,mainRect()))return 'go';
 if(game.rules&&!drop&&!cellAt(m.x,m.y)){
  const hit=GameSettingsCampaign.touch(p);if(hit)return hit;
 }
 if(game.aiming||game.pick===SHOVEL&&cellAt(m.x,m.y))return 'tile';
 if(drop)return 'collect';
 if(cellAt(m.x,m.y))return 'tile';
 return ''
}
function act(id,p=pointer){
 if(panel)return;
 if(game.versus?.action(id))return;
 if(id==='skill')return toggleSkill();
 if(game.aiming){
  if(!id||id==='tile'||id==='collect')return targetSkill(worldPoint(p));
  game.aiming=false;tipLeft=0;
 }
 if(!id)return;
 if(id==='help')return helpPanel();
 if(id==='pause')return pausePanel();
 if(id==='school')return school();
 if(id==='map')return mapPanel();
 if(id==='atlas')return atlas();
 if(id==='change'&&game.phase==='ready')return lineup(game.level.id,closePanel,true);
 if(id==='ultimate')return askUltimate();
 if(id==='tile'&&game.pick===null&&game.phase==='play'){
  const m=worldPoint(p),loc=cellAt(m.x,m.y),plant=loc&&findPlant(loc);
  if(plant)return note(seeds[plant.t].signature.name+' · 先点技能，再点植物');
 }
 if(id.startsWith('card')&&id!=='card7'){
   const t=cardType(+id.slice(4));
   if(t===undefined)return game.phase==='ready'?lineup(game.level.id,closePanel,true):note('空卡位，下次出战前可更换阵容');
   if(!hasPlant(t))return;
 }
 if(id==='sound'){profile.muted=!muted;applyAudioSettings();save();sound('click');return}
 if(id==='speed'){speed=profile.speed=speed===1?2:1;save();sound('click');return}
 if(id==='go'){start();return}
 const before=game.gold;
 gardenInput(id,worldPoint(p));
 if(before!==game.gold)game.dirty=true;
}
function locate(e,b=view.getBoundingClientRect()){
 return {x:((e.clientX-b.left)*view.width/b.width-ox)/scale,y:((e.clientY-b.top)*view.height/b.height-oy)/scale}
}
// A WebView can deliver a tap or a drag before the resize notification.
// Use the same bounds for the bitmap and the pointer, then draw its preview.
function updateGardenPointer(e){
 const bounds=view.getBoundingClientRect(),changed=resize(bounds);
 if(changed===null)return false;
 keycell=null;pointer=locate(e,bounds);
 if(changed)render();
 return true;
}
view.addEventListener('pointermove',e=>{
 if(!panel&&e.isPrimary)updateGardenPointer(e);
});
for(const type of ['pointerleave','pointercancel','pointerup'])view.addEventListener(type,e=>{
 if(e.isPrimary&&(type!=='pointerup'||e.pointerType!=='mouse'))pointer={x:-1,y:-1};
});
view.addEventListener('touchstart',GameSettingsCampaign.guardTouch,{passive:false});
view.addEventListener('pointerdown',e=>{
 if(panel||e.button!==0||!e.isPrimary)return;
 e.preventDefault();
 if(!updateGardenPointer(e))return;
 act(buttonAt(pointer));
 if(e.pointerType!=='mouse')pointer={x:-1,y:-1}
});
function cancelGardenTool(){
 game.pick=null;tipLeft=0;keycell=null;
 cancelSkill();
}
view.addEventListener('contextmenu',e=>{e.preventDefault();if(!panel)cancelGardenTool()});
window.addEventListener('keydown',e=>{
 // Finishing an answer focuses the next action before Enter is released.
 // Ignore native auto-clicks on that button until a fresh key press.
 if(panel==='quiz'&&e.key==='Enter'&&e.repeat&&e.target.matches?.('[data-next]')){
   e.preventDefault();return;
 }
 // Repeated Escape can trigger a non-cancelable native dialog close.
 // Own this press even when there is no parent panel, such as the menu.
 if(sheet.open&&e.key==='Escape'){
   if(e.defaultPrevented||e.isComposing)return;
   e.preventDefault();
   if(!e.repeat)escapePanel?.();
   return;
 }
 const k=e.key.toLowerCase();if(e.ctrlKey||e.metaKey||e.altKey||e.repeat)return;
 if(panel){
   if(panel==='lineup'&&k==='enter'&&e.target.tagName!=='BUTTON'){e.preventDefault();sheet.querySelector('[data-deploy]')?.click()}
   else if((panel==='result'||panel==='pause')&&k==='r')enterLevel(game.level.id);
   else if(panel==='result'&&['enter',' '].includes(k)&&e.target.tagName!=='BUTTON'){
    e.preventDefault();sheet.querySelector('.primary')?.click();
   }
   else if(panel==='quiz'&&/^[1-3]$/.test(k))sheet.querySelectorAll('.choice')[Number(k)-1]?.click();
   else if(panel==='pause'&&(k==='p'||(k===' '&&e.target.tagName!=='BUTTON'))){e.preventDefault();closePanel()}
   else if(panel==='help'&&k==='h')escapePanel?.();
   return;
 }
 if(k===' '||k.startsWith('arrow'))e.preventDefault();
 if(k==='l')return act('map');
 if(k==='i')return act('atlas');
 if(k==='s')return act('skill');
 if(k==='q')return act('ultimate');
 if(k==='b')return act('school');
 if(k==='escape')return cancelGardenTool();
 if(k===' ')act(game.phase==='ready'?'go':'pause');
 if(k==='p')act('pause');if(k==='h')act('help');if(k==='m')act('sound');if(k==='f')act('speed');
 if(/^[1-8]$/.test(k))act('card'+(Number(k)-1));
 if(k.startsWith('arrow')){
   keycell=keycell||{row:2,col:3};keycell.row=clamp(keycell.row+(k==='arrowdown')-(k==='arrowup'),0,4);
   keycell.col=clamp(keycell.col+(k==='arrowright')-(k==='arrowleft'),0,8)
 }
 if(k==='enter'&&keycell){
  // A physical keyboard can still send Enter while rotation hides the board.
  // Keep the selected row and column until a visible projection is available.
  const changed=resize();
  if(changed===null)return;
  if(changed)render();
  act('tile',{x:midX(keycell.col)-(vertical?224:0),y:midY(keycell.row)+fieldY()});
 }
 if(k==='a'){if(game.drops.length)game.dirty=true;for(const d of [...game.drops])collect(d)}
});
window.addEventListener('sproutbackground',()=>{
 priorTime=0;
 // A mobile webview can be discarded without pagehide. Keep any open panel intact.
 if(inGarden&&game.phase==='play'&&!panel)pausePanel();
 else saveBeforeExit();
});
function refreshGardenView(){
 if(panel==='people-defense')return;
 if(resize())render();
 menuScene();
}
let pendingResize=0;
function scheduleLayout(){
 if(pendingResize||panel==='people-defense')return;
 pendingResize=requestAnimationFrame(()=>{pendingResize=0;refreshGardenView()});
}
// Orientation can arrive before the webview exposes its new size. Observe the
// actual safe area and menu cell too, including late address bar/font changes.
// Observer notifications already run between layout and paint. Deferring them
// by another frame stretches the previous bitmap when the cutout moves late.
const menuObserver=new ResizeObserver(menuScene);
const gardenObserver=new ResizeObserver(refreshGardenView);
gardenObserver.observe(view);gardenObserver.observe(gardenBounds);
gardenObserver.observe(gardenBounds.firstElementChild);
window.addEventListener('resize',scheduleLayout);
window.addEventListener('orientationchange',scheduleLayout);
window.screen?.orientation?.addEventListener?.('change',scheduleLayout);
window.visualViewport?.addEventListener('resize',scheduleLayout);
window.visualViewport?.addEventListener('scroll',scheduleLayout);
window.addEventListener('pageshow',scheduleLayout);
engine.define('home',paintTitle);
engine.define('garden',
 (_state,backgroundReady)=>drawBase(backgroundReady),prepareWorld,()=>drawCarts(),s=>drawGarden(s.loc),()=>drawFoes(),
 s=>drawFX(s.drop),drawSkillState,()=>end(),()=>hud(),()=>waveUI());
const renderState={loc:null,drop:null};
const gardenLights=engine.effects('garden',null,({scatter,flash,layer})=>{
 const reduce=reducedGardenMotion.matches;
 layer.position.set(ox+(vertical?-224*scale:0),oy+fieldY()*scale);
 layer.scale.set(scale);
 for(const f of game.fx){
  const dt=f.dur-f.life;
  if(f.kind==='spark'&&!f.contactColor){
   scatter(f.x+f.vx*dt,f.y+f.vy*dt+175*dt*dt,f.r,dt*9,f.fill,Math.min(1,2.5*f.life/f.dur));
  }else if(!reduce&&f.kind==='foeStrike'&&!f.bite&&typeof foeSkillFX==='undefined'){
   flash(f.x,f.y,34,f.color,dt/f.dur);
  }else if(!reduce&&(f.impact||f.contactColor||f.kind==='boom')){
   flash(f.x,f.y,f.impact?82:f.contactColor?29:116,f.contactColor||f.color||'#ffdd85',dt/.34);
  }
 }
});
const reducedGardenMotion=window.matchMedia('(prefers-reduced-motion: reduce)');
function render(){engine.paint('garden',renderState)}
function prepareWorld(state){
 const pt=worldPoint(pointer),drop=!panel&&pointer.x>=0&&pointer.y>=0?dropAt(pt):null;
 hover=buttonAt(pointer,drop);
 // Only preview planting where the same tap would act on the tile.
 // Collecting a sun keeps the card selected. Shovels and keys target tiles.
 const loc=keycell||(hover==='tile'?cellAt(pt.x,pt.y):null);
 view.classList.toggle('digging',!panel&&game.pick===SHOVEL);
 view.style.cursor=game.aiming?'crosshair':game.pick===SHOVEL?'':hover&&!(hover==='tile'&&game.pick===null&&!(loc&&findPlant(loc)&&game.phase==='play'))?'pointer':'default';
 world();
 // Recoil is limited to the combat layer. Menus, hit tests and HUD stay fixed.
 if(!panel&&!reducedGardenMotion.matches){
  for(let i=game.fx.length-1;i>=0;i--){
   const f=game.fx[i];
   if(!f.impact?.shake)continue;
   const t=f.dur-f.life;
   if(t<.18)c.translate(3.5*(1-t/.18)*sin(96*t),1.8*(1-t/.18)*sin(130*t));
   break;
  }
 }
 if(!panel&&loc&&(game.aiming||game.pick!==null||keycell))cellFocus(loc.row,loc.col,isValid(loc));
 state.loc=loc;
 state.drop=hover==='collect'?drop:null;
}
let gardenFrame=null;
function scheduleGardenFrame(){
 if(!panel){engine.enter('garden');gardenFrame=engine.next('garden',frame)}
}
function frame(now){
 gardenFrame=null;
 if(panel)return;
 // A pending viewport event and the combat clock can share this very draw.
 if(pendingResize||!gardenReady||gardenSuspended){
  if(pendingResize){cancelAnimationFrame(pendingResize);pendingResize=0}
  if(resize()===null){scheduleGardenFrame();return}
 }
 const dt=priorTime?min(.1,(now-priorTime)/1000):0;priorTime=now;
 acc=engine.advance(dt,acc,game.phase==='play'?speed:1,tick);
 if(game.time>=lastCheckpoint+5)checkpoint();
 render();scheduleGardenFrame();
}
applyAudioSettings();
reset(profile.last,profile.deck);home();resize();
