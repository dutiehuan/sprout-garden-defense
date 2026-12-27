function waveUI(){
 if(panel)return;
 if(game.phase==='play'){
  if(game.banner>0){
   const big=game.warning&&game.wave===3;
   const text=big?'一大波暗影僵灵即将来袭！':'第 '+game.wave+' 波来袭';
   at(vertical?608:844,tall?896:vertical?530:263,tall?1.65:1);
   fade(min(1,game.banner*3));
   const w=big?590:330;
   box(-w/2,-39,w,78,27,'#472126de','#ffd992',3);
   flag(-w/2+32,2,1.3);label(text,14,0,big?36:34,'#ffe586','#6b241a',4);end()
  }
  {
    let time=game.times[game.wave]-game.time;
    const right=game.wave<4?'下一波  '+clockText(Math.ceil(time)):'最后一波';
    at(vertical?608:813,tall?1770:vertical?1108:808,tall?1.94:1);
    box(-203,-25,406,50,23,'#4a3219dc','#ffe1a0',3);
    label('击退  '+game.kills+' / '+game.total,-99,1,22,'#fff4cd');
    line(0,-12,0,12,'#f6bd66',2);label(right,98,1,22,'#fff4cd');end()
  }
 }
}


function sound(name){if(!muted)sfx(name)}
function buttonAt(p){
 if(panel)return '';
 if(inBox(p,sideRect('atlas')))return 'atlas';
 if(inBox(p,sideRect('change')))return game.phase==='ready'?'change':'skill';
 for(const name of ['map','school','ultimate'])if(inBox(p,navRect(name)))return name;
 for(let i=0;i<topIDs.length;i++)if(inBox(p,toolRect(i)))return topIDs[i];
 let m=worldPoint(p);
 for(let i=0;i<SLOT_COUNT;i++)if(inBox(p,cardRect(i)))return 'card'+i;
 if(inBox(p,shovelRect()))return 'card7';
 if(game.phase==='ready'&&inBox(p,mainRect()))return 'go';
 if(game.pick===SHOVEL&&cellAt(m.x,m.y))return 'tile';
 if(dropAt(m))return 'collect';
 if(cellAt(m.x,m.y))return 'tile';
 return ''
}
function act(id,p=pointer){
 unlockAudio();
 if(!id||panel)return;
 if(id==='help')return helpPanel();
 if(id==='pause')return pausePanel();
 if(id==='school')return school();
 if(id==='map')return mapPanel();
 if(id==='atlas')return atlas();
 if(id==='change'&&game.phase==='ready')return lineup(game.level.id,closePanel,true);
 if(id==='ultimate')return askUltimate();
 if(id==='skill')return skillPanel();
 if(id==='tile'&&game.pick===null&&game.phase==='play'){
  const m=worldPoint(p),loc=cellAt(m.x,m.y),plant=loc&&findPlant(loc);
  if(plant)return skillPanel(plant);
 }
 if(id.startsWith('card')&&id!=='card7'){
   const t=cardType(+id.slice(4));
   if(t===undefined)return game.phase==='ready'?lineup(game.level.id,closePanel,true):note('空卡位，下次出战前可更换阵容');
   if(!hasPlant(t))return;
 }
 if(id==='sound'){muted=profile.muted=!muted;save();sound('click');return}
 if(id==='speed'){speed=profile.speed=speed===1?2:1;save();sound('click');return}
 if(id==='go'){start();return}
 const before=game.gold;
 const cherry=game.armCherry&&game.pick===4&&id==='tile';
 gardenInput(id,worldPoint(p));
 if(cherry&&game.gold<before){
  const plant=game.plants.at(-1);
  if(signatureCast(plant,true)){
   game.foes=game.foes.filter(e=>e.hp>0);waveEnd();
  }else note('周围没有目标，保留机会与预约');
  checkpoint();
 }
 if(before!==game.gold)game.dirty=true;
}
function locate(e){return {x:(e.clientX*ratio-ox)/scale,y:(e.clientY*ratio-oy)/scale}}
view.addEventListener('pointermove',e=>{pointer=locate(e);keycell=null});
view.addEventListener('pointerleave',()=>{pointer={x:-1,y:-1}});
view.addEventListener('pointerdown',e=>{
 if(e.button!==0||!e.isPrimary)return;e.preventDefault();keycell=null;pointer=locate(e);act(buttonAt(pointer));
 if(e.pointerType!=='mouse')pointer={x:-1,y:-1}
});
view.addEventListener('contextmenu',e=>{e.preventDefault();game.pick=null;tipLeft=0});
window.addEventListener('keydown',e=>{
 const k=e.key.toLowerCase();if(e.ctrlKey||e.metaKey||e.altKey||e.repeat)return;
 if(panel){
   if(panel==='lineup'&&k==='enter'&&e.target.tagName!=='BUTTON'){e.preventDefault();sheet.querySelector('[data-deploy]')?.click()}
   else if((panel==='result'||panel==='pause')&&k==='r')enterLevel(game.level.id);
   else if(panel==='result'&&['enter',' '].includes(k)&&e.target.tagName!=='BUTTON'){
    e.preventDefault();sheet.querySelector('.primary')?.click();
   }
   else if(panel==='quiz'&&/^[1-3]$/.test(k))sheet.querySelectorAll('.choice')[Number(k)-1]?.click();
   else if(panel==='pause'&&(k==='p'||(k===' '&&e.target.tagName!=='BUTTON'))){e.preventDefault();closePanel()}
   else if(panel==='help'&&k==='h')closePanel();
   return;
 }
 if(k===' '||k.startsWith('arrow'))e.preventDefault();
 if(k==='l')return act('map');
 if(k==='i')return act('atlas');
 if(k==='s')return act('skill');
 if(k==='q')return act('ultimate');
 if(k==='b')return act('school');
 if(k==='escape'){game.pick=null;tipLeft=0;keycell=null}
 if(k===' ')act(game.phase==='ready'?'go':'pause');
 if(k==='p')act('pause');if(k==='h')act('help');if(k==='m')act('sound');if(k==='f')act('speed');
 if(/^[1-8]$/.test(k))act('card'+(Number(k)-1));
 if(k.startsWith('arrow')){
   keycell=keycell||{row:2,col:3};keycell.row=clamp(keycell.row+(k==='arrowdown')-(k==='arrowup'),0,4);
   keycell.col=clamp(keycell.col+(k==='arrowright')-(k==='arrowleft'),0,8)
 }
 if(k==='enter'&&keycell)act('tile',{x:midX(keycell.col)-(vertical?224:0),y:midY(keycell.row)+fieldY()});
 if(k==='a'){unlockAudio();if(game.drops.length)game.dirty=true;for(const d of [...game.drops])collect(d)}
});
document.addEventListener('visibilitychange',()=>{priorTime=0;if(document.hidden&&game.phase==='play'&&!panel)pausePanel()});
window.addEventListener('resize',()=>{resize();render();if(panel==='home')menuScene()});
function render(){
 drawBase();hover=buttonAt(pointer);const pt=worldPoint(pointer);
 const loc=keycell||cellAt(pt.x,pt.y);
 view.classList.toggle('digging',!panel&&game.pick===SHOVEL);
 view.style.cursor=game.pick===SHOVEL?'':hover&&!(hover==='tile'&&game.pick===null&&!(loc&&findPlant(loc)&&game.phase==='play'))?'pointer':'default';
 world();
 if(!panel&&loc&&(game.pick!==null||keycell))cellFocus(loc.row,loc.col,isValid(loc));
 drawCarts();drawGarden(loc);drawFoes();
 drawFX();end();hud();
 waveUI();
}
function frame(now){
 const dt=priorTime?min(.1,(now-priorTime)/1000):0;priorTime=now;uiTime+=dt;
 if(panel){requestAnimationFrame(frame);return}
 acc+=dt*(game.phase==='play'?speed:1);
 while(acc>=1/60){tick(1/60);acc-=1/60}
 if(game.time>=lastCheckpoint+5)checkpoint();
 render();requestAnimationFrame(frame);
}
reset(profile.last,profile.deck);resize();render();home();requestAnimationFrame(frame);
