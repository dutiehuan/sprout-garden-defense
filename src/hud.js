function cardRect(i){return tall?[15+i*170,402,162,274]:vertical?[15+i*170,182,162,136]:[40,222+i*72,188,66]}
function shovelRect(){return tall?[833,1445,357,113]:vertical?[949,331,235,72]:[40,730,188,54]}
function cardType(slot){return game.deck[slot]}
// Draw and hit-test the same slots. Only the centre switches from Start to wave status.
// The lawn shadow extends 24 units past the last tile. Reserve room
// for the raised button and its outline on both sides of the wave slot.
const hudLayouts={
 wide:{
  map:[382,13,232,60],
  school:[286,788,204,66],atlas:[506,788,112,66],
  go:[694,788,268,66],wave:[634,788,388,66],
  change:[1038,788,130,66],ultimate:[1184,788,228,66]
 },
 // In portrait the card row leaves too little room for a 44 px target.
 // Put the two battle actions on either side of the wave counter.
 square:{
  map:[71,110,309,51],school:[463,110,285,51],atlas:[834,110,304,51],
  ultimate:[68,1084,236,92],go:[440,1086,336,88],wave:[329,1084,558,92],change:[912,1084,236,92]
 },
 tall:{
  map:[28,706,402,74],school:[457,706,339,74],atlas:[824,706,364,74],
  ultimate:[24,1740,224,124],go:[367,1734,482,136],wave:[272,1740,672,124],change:[968,1740,224,124]
 }
};
function navRect(id){return (tall?hudLayouts.tall:vertical?hudLayouts.square:hudLayouts.wide)[id]}
function sideRect(id){return navRect(id)}
function mainRect(){return navRect('go')}
function waveRect(){return navRect('wave')}
function waveUI(){
 if(!panel&&game.phase==='play')drawWaveStatus();
}
function hideWaveStatus(){
 // Opening a sheet stops the frame loop. Restore only the dedicated status
 // slot from the still background, including the antialiased outer stroke.
 const [x,y,w,h]=waveRect();
 const left=floor(ox+(x-3)*scale),top=floor(oy+(y-3)*scale);
 const width=Math.ceil(ox+(x+w+3)*scale)-left,height=Math.ceil(oy+(y+h+3)*scale)-top;
 screenCtx.save();screenCtx.resetTransform();
 screenCtx.drawImage(base,left,top,width,height,left,top,width,height);
 screenCtx.restore();
}
function drawWaveStatus(){
 const [x,y,w,h]=waveRect(),size=tall?43:vertical?33:25;
 // Keep the warning off the playable rows, even while a card or boss tip is visible.
 const warning=game.wave===3&&game.warning;
 const incoming=game.wave<4&&game.banner>0&&!warning;
 let next='最后一波';
 if(incoming)next='第 '+game.wave+' 波来袭';
 else if(game.wave<4)next=(warning?'末波 ':'下一波 ')+clockText(Math.max(0,Math.ceil(game.times[game.wave]-game.time)));
 // Last-row blasts reach under the counter. Keep both text backgrounds opaque.
 box(x,y,w,h,h*.4,warning?'#70201a':incoming?'#693312':'#4a3219','#ffe1a0',3);
 line(x+w/2,y+h*.24,x+w/2,y+h*.76,'#f6bd66',3);
 label('击退 '+game.kills+' / '+game.total,x+w*.25,y+h/2,size,'#fff4cd');
 label(next,x+w*.75,y+h/2,size,warning||incoming?'#ffe586':'#fff4cd');
}
function sideButton(id){
 const [x,y,w,h]=sideRect(id),r=h*.3,hot=hover===id||id==='change'&&hover==='skill';
 const skill=id==='change'&&game.phase==='play';
 const charging=skill&&manualCaster();
 const lit=skill&&game.aiming?'aim':charging?'charge':skill&&game.ticket&&!game.skillCd?'ready':'';
 const cy=y+h/2-(hot?2:0);
 hudFace(id,lit,hot,()=>{
  at(x+w/2,cy);
  wood(-w/2,-h/2,w,h,r,hot);
  if(lit)box(-w/2,-h/2,w,h,r,lit==='charge'?'#de7b24':lit==='aim'?'#0b9980':'#6abf3a','#ffec99',3);
  end();
 });
 at(x+w/2,cy);
 const text=id==='atlas'?'图鉴':!skill?'换阵':charging?'取消蓄力':game.aiming?'点植物':
  game.rules?GameSettingsCampaign.hudText('skill'):game.skillCd>0?'冷却 '+Math.ceil(game.skillCd)+'s':'技能×'+game.ticket;
 label(text,0,-1,id==='atlas'&&vertical?(tall?36:26):tall?43:vertical?33:25,cream,brown,3);
 end();
}
// Cache ornaments at the screen projection. Keep changing amounts and labels
// on the opaque screen. Split the two strips in portrait to avoid a large gap.
function bank(){
 const x=tall?46:vertical?32:40,y=tall?232:vertical?340:147,z=tall?1.9:1;
 const rail=tall?[4,389,1208,309]:vertical?[5,169,1206,163]:[28,133,212,665];
 function counter(){
  at(x,y,z);
  if(vertical)wood(-10,-7,212,81,24);
  box(1,2,186,63,22,'#864924',brown,3);box(4,5,180,56,19,grad(0,64,'#f4c475','#ffe7a0','#fff3bf'),'#ffc662',2);
  sunIcon(34,32,33,-.14);end();
 }
 hudFace('rail',false,false,()=>{
  wood(...rail,tall?25:vertical?18:21);
  if(!vertical){
   box(36,215,196,510,13,'#6d381e');
   for(const X of [42,226])for(const Y of [157,770])rivet(X,Y);
   counter();
  }
 },rail);
 if(vertical)hudFace('counter',false,false,counter,[x-10*z,y-7*z,212*z,81*z]);
 at(x,y,z);label(game.gold,120,34,34,'#5b2c17','#fff6d1',3);end();
 for(let i=0;i<SLOT_COUNT;i++){
  const b=cardRect(i),id=cardType(i);
  if(id!==undefined)drawCard(id,b,i);
  else{
   const [x,y,w,h]=b;
   box(x,y,w,h-3,12,'#65341899','#efa85a',2);
   label(game.phase==='ready'?'+ 换阵':'空卡位',x+w/2,y+h/2,tall?30:21,'#ffe0ac');
  }
 }
 const slot=shovelRect(),hot=game.pick===SHOVEL||hover==='card7';
 const [sx,sy,sw,sh]=slot,zoom=tall?1.85:1,cx=sx+sw/2,cy=sy+sh/2;
 hudFace('shovel',false,hot,()=>{
  at(cx,cy,zoom);
  const w=sw/zoom,h=sh/zoom;
  box(-w/2,-h/2,w,h,13,hot?'#fff1a5':'#99542b','#64311b',3);
  box(-w/2+3,-h/2+3,w-6,h-7,10,null,'#ffc571',2);
  at(-45,-2,.85,.72);line(0,-15,0,13,'#452815',11);line(0,-16,0,13,'#dc9647',6);
  path('M-9 -25 L9 -25 Q10 -13 0 -13 Q-10 -13 -9 -25Z','#ed653b',dk,3);
  line(-4,-21,4,-21,'#ffd9a0',3);
  path('M-14 5 H14 V19 Q13 24 0 30 Q-13 24 -14 19Z',grad(4,25,'#a1b7c4','#e6f5ee','#839da8'),dk,3);
  line(0,6,0,18,'#84909b',4);end();
  end();
 },slot);
 at(cx,cy,zoom);
 label('铲 除',17,1,23,hot?brown:cream,hot?'#ffffaa':brown,2);
 end()
}
function bigButton(b,t,hot,icon=true){
 let [x,y,w,h]=b;const bs=w>400?1.8:1;
 at(x+w/2,y+h/2-(hot?3:0),bs);w/=bs;h/=bs;
 box(-w/2,-h/2+6,w,h,25,'#40281155');
 box(-w/2,-h/2,w,h,25,'#b45518','#673414',4);
 box(-w/2+2,-h/2+1,w-4,h-9,23,grad(-h/2,h,hot?'#fff994':'#ffed75','#ffc232','#ff8a12'),'#ffdd56',3);
 box(-w/2+6,-h/2+4,w-12,h-16,20,null,'#fff699',2.7);
 line(-w/2+24,-h/2+9,-w/2+44,-h/2+9,'#fffcd6',4);
 if(icon){at(-75,-4);path('M-10 -13 Q-10 -18 -5 -15 L13 -3 Q17 0 13 3 L-5 15 Q-10 17 -10 12Z','#ffffdc','#874715',3);end()}
 label(t,icon?20:0,-2,31,'#713511','#fff49a',3);end()
}
// Keep just the current face of each button and one strip for the four tools.
// Match the screen's subpixel origin. Draw text directly on the opaque
// screen for native antialiasing, even when the backing stays unchanged.
const hudFaces=new Map();
function hudFace(id,state,hot,paint,bounds){
 if(hot){paint();return}
 let face=hudFaces.get(id);
 if(!face||face.state!==state){
  const tools=id==='tools',[x,y,w,h]=bounds??(tools?toolRect(0):navRect(id));
  const width=tools?toolRect(topIDs.length-1)[0]+w-x:w;
  const left=floor(ox+(x-5)*scale),top=floor(oy+(y-5)*scale);
  const tile=face?.tile||document.createElement('canvas');
  tile.width=Math.ceil(ox+(x+width+5)*scale)-left;
  tile.height=Math.ceil(oy+(y+h+12)*scale)-top;
  const main=c;
  try{
   c=tile.getContext('2d');c.lineCap=c.lineJoin='round';
   c.setTransform(scale,0,0,scale,ox-left,oy-top);
   paint();
  }finally{c=main}
  face={state,tile,left,top};hudFaces.set(id,face);
 }
 c.save();c.resetTransform();c.drawImage(face.tile,face.left,face.top);c.restore();
}
// Tips share the boss strip between the controls and the tallest walking pose.
function statusAnchor(){at(tall?608:vertical?590:844,tall?1630:vertical?365:106,tall?1.6:1)}
function hud(){
 progress();topTools();bank();
 if(game.phase==='ready')bigButton(mainRect(),'开始迎战',hover==='go');
 let text=tipLeft>0?tip:'';
 if(game.aiming)text='点一株植物蓄力 · 点空地取消';
 if(!text&&game.pick!==null)text=game.pick===SHOVEL?'点击植物铲除 · 返还一半阳光':seeds[game.pick].desc;
 if(!text&&game.phase==='play'){
  const caster=manualCaster();
  if(caster)text=chargeHint(caster);
 }
 if(!text&&game.phase==='ready')text=game.level.id===1?'点击阳光收集，选卡后点击草坪种植':game.level.hint;
 if(text){
  statusAnchor();
  const z=min(1,(tall?722:vertical?620:870)/(21*text.length+54));
  at(0,0,z);c.font='bold 21px '+font;const width=c.measureText(text).width+54;
  box(-width/2,-21,width,42,21,'#382514e8','#ffe2a1',2);
  label(text,0,1,21,'#fff9d7');end();end();
 }else if(game.phase==='play'){
  const boss=game.foes.find(e=>e.hp>0&&foeStats[e.t].rank==='final')||game.foes.find(e=>e.hp>0&&foeStats[e.t].rank);
  if(boss){
   statusAnchor();
   box(-285,-22,570,44,21,'#402044f0','#ffdf8a',2);
   label(foeStats[boss.t].name+' · 第 '+(boss.row+1)+' 行',-162,1,21,'#fff4bd');
   box(-49,-8,184,16,7,'#1c1432');
   box(-49,-8,max(3,184*boss.hp/boss.maxHp),16,7,grad(-8,16,'#ffaa72','#f04961'));
   label(boss.hp+' / '+boss.maxHp,206,1,19,'#fff5c7');end();
  }
 }
 for(const id of ['map','school','ultimate'])navButton(id);
 sideButton('atlas');
 sideButton('change');
}
function navButton(id){
 const [x,y,w,h]=navRect(id),hot=hover===id;
 const map=id==='map',school=id==='school',z=tall?1.43:vertical?1.05:1;
 const waiting=!map&&!school&&(game.rules?game.phase!=='play'||(!game.casts&&game.rules.retry>0):!game.casts||game.charge>0);
 const shades=map?['#b4ec55','#559c22','#315316']:school?['#8ceaff','#168ac2','#123f63']:
   waiting?['#b6bacc','#6f7692','#363754']:['#efabff','#8e46be','#512673'];
 const txt=map?`${game.level.id} · ${game.level.name}`:school?'学习园地':
   game.rules?(game.phase==='play'?GameSettingsCampaign.hudText('ultimate'):'必杀'):!game.casts?'必杀已用完':game.charge>0?'冷却 '+Math.ceil(game.charge)+' 秒':'答题必杀 ×'+game.casts;
 const cy=y+h/2-(hot?3:0);
 hudFace(id,waiting,hot,()=>navFace(x+w/2,cy,w,h,z,map,school,shades,hot));
 at(x+w/2,cy-2,z);
 if(vertical&&id==='ultimate')label(txt,0,1,tall?27:31,'#fffce1',shades[2],3);
 else label(txt,map?2:22,1,map?22:25,'#fffce1',shades[2],4);
 end();
}
function navFace(x,y,w,h,z,map,school,shades,hot){
 at(x,y);
 box(-w/2,-h/2+5,w,h,20,'#42241860');
 box(-w/2,-h/2,w,h,20,shades[2],dk,3.7);
 box(-w/2+3,-h/2+2,w-6,h-9,17,grad(-h/2,h*.76,hot?'#fffab4':shades[0],shades[1]),'#ffebad',2.7);
 at(0,-2,z);
 if(map){
   flag(-98,1,1.05);path('M82 -5 L95 -5 L88 4Z','#fff5b3','#3c691b',2);
 }else if(school){
  at(-66,0);
  path('M0 -11 Q-10 -19 -23 -16 L-23 13 Q-10 11 0 18 Q10 11 23 13 L23 -16 Q9 -18 0 -11Z','#fffce0','#205582',3.2);
  path('M0 -11 V14 M-17 -7 L-6 -4 M-17 0 L-6 3 M7 -4 L17 -7 M7 3 L17 0',null,'#6da7bb',2.6);
  path('M10 -16 H17 V-3 L13 -6 L10 -3Z','#ff7540');end();
 }else if(!vertical){
  star(-80,0,25,'#703189',.3);star(-80,0,21,'#ffcc26',.3);
  star(-80,0,13,'#fffce3',.3);star(-65,-10,8);
 }
 end();end();
}
