function cardRect(i){return tall?[15+i*170,402,162,274]:vertical?[15+i*170,182,162,136]:[40,222+i*72,188,66]}
function shovelRect(){return tall?[833,1445,357,113]:vertical?[949,331,235,72]:[40,730,188,54]}
function cardType(slot){return game.deck[slot]}
function sideRect(id){
 const book=id==='atlas';
 return tall?[book?42:934,1832,240,88]:vertical?[book?87:901,1070,224,72]:[book?532:game.phase==='play'?1023:997,782,book?100:game.phase==='play'?90:112,52];
}
function sideButton(id){
 const [x,y,w,h]=sideRect(id);
 at(x+w/2,y+h/2-(hover===id||id==='change'&&hover==='skill'?2:0));
 wood(-w/2,-h/2,w,h,16,hover===id);
 if(id==='change'&&game.phase==='play'&&game.ticket)box(-w/2,-h/2,w,h,16,'#6abf3a','#ffec99',3);
 label(id==='atlas'?'图鉴':game.phase==='play'?'技能×'+game.ticket:'换阵',0,-1,tall?43:vertical?32:game.phase==='play'?20:23,cream,brown,3);
 end();
}
function bank(){
 let x=tall?46:vertical?32:40,y=tall?232:vertical?340:147;
 if(!vertical){wood(28,133,212,665,21);box(36,215,196,510,13,'#6d381e');for(const X of [42,226])for(const Y of [157,770])rivet(X,Y)}
 else if(tall)wood(4,389,1208,309,25);else wood(5,169,1206,163,18);
 at(x,y,tall?1.9:1);x=0;y=0;
 if(vertical)wood(x-10,y-7,212,81,24);
 box(x+1,y+2,186,63,22,'#864924',brown,3);box(x+4,y+5,180,56,19,grad(y,64,'#f4c475','#ffe7a0','#fff3bf'),'#ffc662',2);
 sunIcon(x+34,y+32,33,-.14);label(game.gold,x+120,y+34,34,'#5b2c17','#fff6d1',3);
 end();
 for(let i=0;i<SLOT_COUNT;i++){
  const b=cardRect(i),id=cardType(i);
  if(id!==undefined)drawCard(id,b,i);
  else{
   const [x,y,w,h]=b;
   box(x,y,w,h-3,12,'#65341899','#efa85a',2);
   label(game.phase==='ready'?'+ 换阵':'空卡位',x+w/2,y+h/2,tall?30:21,'#ffe0ac');
  }
 }
 let s=shovelRect(),hot=game.pick===SHOVEL||hover==='card7';
 at(s[0]+s[2]/2,s[1]+s[3]/2,tall?1.85:1);
 if(tall)s=[0,0,s[2]/1.85,s[3]/1.85];
 box(-s[2]/2,-s[3]/2,s[2],s[3],13,hot?'#fff1a5':'#99542b','#64311b',3);
 box(-s[2]/2+3,-s[3]/2+3,s[2]-6,s[3]-7,10,null,'#ffc571',2);
 at(-45,-2,.85,.72);line(0,-15,0,13,'#452815',11);line(0,-16,0,13,'#dc9647',6);
 path('M-9 -25 L9 -25 Q10 -13 0 -13 Q-10 -13 -9 -25Z','#ed653b',dk,3);
 line(-4,-21,4,-21,'#ffd9a0',3);
 path('M-14 5 H14 V19 Q13 24 0 30 Q-13 24 -14 19Z',grad(4,25,'#a1b7c4','#e6f5ee','#839da8'),dk,3);
 line(0,6,0,18,'#84909b',4);end();
 label('铲 除',17,1,23,hot?brown:cream,hot?'#ffffaa':brown,2);
 end()
}
function mainRect(){return tall?[367,1704,482,137]:vertical?[440,1064,336,88]:[710,767,268,76]}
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
function hud(){
 progress();topTools();bank();
 if(game.phase==='ready')bigButton(mainRect(),'开始迎战',hover==='go');
 let text=tipLeft>0?tip:'';
 if(!text&&game.pick!==null)text=game.pick===SHOVEL?'点击植物铲除 · 返还一半阳光':seeds[game.pick].desc;
 if(!text&&game.phase==='ready')text=game.level.id===1?'点击阳光收集，选卡后点击草坪种植':game.level.hint;
 if(text){
  at(tall?608:vertical?590:844,tall?1630:vertical?373:128,tall?1.6:1);
  const z=min(1,(tall?722:vertical?620:870)/(21*text.length+54));
  at(0,0,z);c.font='bold 21px '+font;const width=c.measureText(text).width+54;
  box(-width/2,-21,width,42,21,'#382514e8','#ffe2a1',2);
  label(text,0,1,21,'#fff9d7');end();end();
 }else if(game.phase==='play'){
  const boss=game.foes.find(e=>e.hp>0&&foeStats[e.t].rank==='final')||game.foes.find(e=>e.hp>0&&foeStats[e.t].rank);
  if(boss){
   at(tall?608:vertical?590:844,tall?1630:vertical?373:128,tall?1.6:1);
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
function navRect(id){
 const pos={
  map:tall?[28,706,402,74]:vertical?[71,110,309,51]:[382,35,232,60],
  school:tall?[457,706,339,74]:vertical?[463,110,285,51]:[320,777,200,62],
  ultimate:tall?[824,706,364,74]:vertical?[834,110,304,51]:[1120,777,229,62]
 };
 return pos[id];
}
function navButton(id){
 const [x,y,w,h]=navRect(id),hot=hover===id;
 const map=id==='map',school=id==='school',z=tall?1.43:vertical?1.05:1;
 const waiting=!map&&!school&&(!game.casts||game.charge>0);
 const shades=map?['#b4ec55','#559c22','#315316']:school?['#8ceaff','#168ac2','#123f63']:
   waiting?['#b6bacc','#6f7692','#363754']:['#efabff','#8e46be','#512673'];
 at(x+w/2,y+h/2-(hot?3:0));
 box(-w/2,-h/2+5,w,h,20,'#42241860');
 box(-w/2,-h/2,w,h,20,shades[2],dk,3.7);
 box(-w/2+3,-h/2+2,w-6,h-9,17,grad(-h/2,h*.76,hot?'#fffab4':shades[0],shades[1]),'#ffebad',2.7);
 const txt=map?`${game.level.id} · ${game.level.name}`:school?'学习园地':
   !game.casts?'必杀已用完':game.charge>0?'冷却 '+Math.ceil(game.charge)+' 秒':'答题必杀 ×'+game.casts;
 at(0,-2,z);
 if(map){
   flag(-81,1,1.05);path('M79 -5 L92 -5 L85 4Z','#fff5b3','#3c691b',2);
 }else if(school){
  at(-66,0);
  path('M0 -11 Q-10 -19 -23 -16 L-23 13 Q-10 11 0 18 Q10 11 23 13 L23 -16 Q9 -18 0 -11Z','#fffce0','#205582',3.2);
  path('M0 -11 V14 M-17 -7 L-6 -4 M-17 0 L-6 3 M7 -4 L17 -7 M7 3 L17 0',null,'#6da7bb',2.6);
  path('M10 -16 H17 V-3 L13 -6 L10 -3Z','#ff7540');end();
 }else{
  star(-80,0,25,'#703189',.3);star(-80,0,21,'#ffcc26',.3);
  star(-80,0,13,'#fffce3',.3);star(-65,-10,8);
 }
 label(txt,map?0:22,1,map?23:25,'#fffce1',shades[2],4);end();end();
}
