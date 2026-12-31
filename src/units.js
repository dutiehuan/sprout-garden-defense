// Both halves share a fill and pose. Build each pair once for the Path2D
// cache, keeping blink and expression independent of the plant's motion.
function facePair(distance,y,rx,ry,offset=0){
 const arc='a'+rx+' '+ry+' 0 1 0 ';
 return [-distance,distance].map(x=>'M'+(x+offset-rx)+' '+y+arc+(2*rx)+' 0'+arc+(-2*rx)+' 0').join('');
}
const pupils=facePair(9,0,3.6,5.4),glints=facePair(9,-2.3,1.52,1.52,-1),cheeks=facePair(15,5,4.3,2.4);
function eyes(x,y,z,blink,angry=false){
 at(x,y,z);
 if(blink)path('M-12 0h6M6 0h6',null,'#39241e',2.8);
 else{
  path(pupils,'#372126');path(glints,'#fff');
  if(angry)path('M-5 -3L-12 -7M5 -3L12 -7',null,'#372126',2.7);
 }
 path(cheeks,'#ff826695');
 end()
}
// Each petal uses the same local gradient. Restore the flower's transform
// once after the ring so the centre and face keep their own pose.
function petalRing(count,paint,angle=0){
 c.save();
 if(angle)c.rotate(angle);
 for(let i=0;i<count;i++){
  if(i)c.rotate(TAU/count);
  paint();
 }
 c.restore();
}
function starOrchid(tm,bob,blink,kick){
 const ink='#462661';
 at(-kick*5,0,1,-kick*.09);
 path('M-3 35 Q-21 15 -4 -10',null,'#204f35',11);
 path('M-3 35 Q-21 15 -4 -10',null,'#86d548',5);
 leaf(-5,34,.9,-1.1,'#b3f06f','#3ca64b');leaf(1,34,.77,.7);
 at(-7,-12+bob*2,1,bob*.07);
 // The petal seams lead into the golden centre of the flower.
 const petal=grad(-42,35,'#ffcdf6','#bd7afa','#7040b5');
 petalRing(5,()=>{
  path('M-8 -7 Q-27 -27 -1 -42 Q22 -34 14 -15 L5 -7Z',petal,ink,3);
  path('M-9 -26 Q-7 -34 -1 -36',null,'#fff4ff',3);
  path('M-5 -14 L2 -30 L5 -12Z','#ffe3fd98');
 });
 disk(0,0,23,grad(-23,46,'#fffddd','#ffe27b','#ff994b'),ink,3);
 eyes(1,-1,.98,blink);
 path('M-4 6 Q1 12 6 6',null,'#763042',2.1);
 star(1,-19,10,ink);star(1,-19,7,'#fffbea');end();
 at(25,5,1,.33-.35*kick);
 line(0,23,0,-12,ink,9);line(0,23,0,-12,'#fda638',4);
 oval(-5,14,10,7,'#cb8dfc',ink,2.6);
 star(0,-10,23,ink);star(0,-10,18,'#ffb627');star(0,-10,12,'#ffffa6');
 disk(0,-10,3.4,'#fff');
 star(15,-18,5+sin(tm*4)*1.5,'#fffbe7',tm*.65);end();end()
}
function dewBell(tm,bob,blink,kick){
 const ink='#15445b';
 leaf(-1,39,1.08,-.81,'#aaffbe','#38bc8c');
 leaf(3,38,1,.8,'#affd8b','#27af80');
 at(0,1+bob*2-5*kick,1,.04*bob);
 path('M0 -22 Q-4 -51 -25 -44',null,'#235240',8);
 path('M0 -22 Q-4 -51 -25 -44',null,'#95f04e',3.5);
 leaf(-5,-34,.76,1.22,'#cefb5b','#6ecc46');
 at(-25,-44,1,bob*.19);
 path('M0 0 Q-15 14 -1 18 Q13 17 0 0Z',grad(0,18,'#ecffff','#55caff'),ink,2.5);
 disk(-3,11,2.7,'#fff');end();
 disk(0,28,10,'#ffb53b',ink,2.8);disk(-3,24,3,'#fffee1');
 path('M-35 13 Q-28 38 0 26 Q26 38 35 13Z',grad(12,22,'#2b6ba8','#35d7bf'),ink,3.4);
 path('M-23 3 Q-25 24 0 24 Q25 24 23 3 Q2 -26 -23 3Z',grad(-12,33,'#fffee6','#cef8ed'),ink,2.6);
 eyes(0,9,.89,blink);path('M-4 15 Q0 20 4 15',null,ink,2);
 path('M-36 14 Q-29 5 -28 -6 C-26 -36 23 -46 28 -7 Q28 6 36 14 Q23 22 16 5 Q6 8 0 -1 Q-9 8 -16 5 Q-22 22 -36 14Z',grad(-34,53,'#dcffee','#55eccb','#148ab6'),ink,3.3);
 path('M-20 -12 Q-15 -23 -7 -24 M-26 4 L-24 -1',null,'#f2fff2',3.4);
 disk(20,-16,12,'#fffcda',ink,2.5);
 path('M20 -22 V-10 M14 -16 H26',null,'#159879',5.5);
 star(35,-21,5+cos(tm*3)*2,'#fff');end()
}
function baseLeaves(){
 leaf(-2,39,.93,-1.38);leaf(2,39,.93,1.34,'#a8e448','#4aad38');
 leaf(0,40,.71,-.84,'#bbef55','#54b836');leaf(0,40,.64,.92)
}
// IDs follow roster.js. Only characters with an illustration replace their
// vector drawing. Keep the sprite's feet at the same point while it sways.
const plantIllustrations={
 0:'plant-sunflower',1:'plant-peashooter',2:'plant-snowpea',3:'plant-wallnut',
 4:'plant-cherrybomb',8:'plant-cactus',12:'plant-mushroom',14:'plant-repeater'
};
const foeIllustrations={
 0:'zombie-normal',1:'zombie-cone',2:'zombie-bucket',3:'zombie-runner',
 5:'zombie-dancer',7:'zombie-giant',9:'zombie-boss',14:'zombie-flag'
};
function unitImage(key){
 return key&&typeof clayImage==='function'?clayImage(key):null;
}
function unitSprite(image,w,h){engine.sprite(c,image,w,h)}
function drawPlant(t,x,y,z=1,tm=0,kick=0,life=1,rooted=false,image=unitImage(plantIllustrations[t])){
 const bob=sin(tm*2.65),blink=tm>0&&sin(tm*1.8)>.995;
 if(image){
  const mirror=t===1||t===2||t===14;
  const sway=bob*(t===3?.014:.035)-kick*.09;
  at(x-3*kick*z,y+39*z,mirror?-z:z,sway,z*(1+.016*bob-.065*kick));
  unitSprite(image,92,94);
  if(t===3&&life<.6)path('M-24 -54 L-16 -44 L-21 -37 L-12 -29',null,'#67321f',3);
  end();
  return;
 }
 at(x,y,z);
 if(t!==4&&!rooted)baseLeaves();
 if(t===0){
  path('M1 34 Q-7 9 2 -1',null,'#315325',12);path('M1 34 Q-7 9 2 -1',null,'#86d235',6);
  leaf(0,31,.91,.99);leaf(-2,32,.77,-1.02,'#9eda32','#57a838');
  at(bob*2,-9+bob*2.4,1,.085*bob);
  const petal=grad(-43,31,'#fff683','#ffbf0d','#f27a0b');
  petalRing(10,()=>{
   path('M-8 -14 Q-19 -31 -1 -43 Q17 -34 9 -14Z',petal,'#a95512',2.6);
   path('M-7 -28 Q-7 -34 -2 -37',null,'#fffaca',2.5);
  });
  disk(0,0,27,'#ee8b15','#9d531a',3);disk(0,0,23,'#ffd650','#ffef77',2.5);
  path('M-19 -6 L-17 -19 L-8 -13 Q0 -16 8 -13 L17 -19 L19 -6 Q25 16 0 19 Q-25 16 -19 -6Z',grad(-17,37,'#fffde4','#ffefb0','#ffb957'),'#ad581a',2.2);
  eyes(0,0,1,blink);path('M-5 6 Q0 15 5 6Z','#f7804b','#6c361d',1.8);end()
 }else if(t===1||t===2){
  const ice=t===2,ink=ice?'#174976':'#205129',bright=ice?'#c6fcff':'#e0ff83',mid=ice?'#50ccff':'#85da29',low=ice?'#2364b4':'#359c38',scarf=ice?'#966aea':'#fa7430';
  at(-7-kick*9,1+bob*2.2,1,-kick*.09);
  path('M-16 4 Q-24 16 -17 30 Q1 42 17 29 Q22 14 14 4Z',grad(4,30,mid,low),ink,3);
  oval(4,23,11,10,bright,ink,2);oval(-12,33,11,6,mid,ink,3);oval(12,33,11,6,mid,ink,3);
  path('M-12 9 Q-24 9 -39 2 L-34 12 L-41 18 Q-24 23 -12 17Z',scarf,ink,2.6);
  path('M-20 3 Q0 13 19 5 L16 15 Q-3 23 -20 13Z',scarf,ink,2.6);
  if(!ice){
   leaf(-11,-32,.82,-1.37,'#c6ed51','#639d21');leaf(-9,-31,.76,-.53);
  }else{
   for(let i=-1;i<=1;i++){at(-6,-26,.9,i*.68);
    path('M-10 -7 L0 -33 L11 -7 L0 4Z','#64dbff',ink,3);path('M0 -30 L1 -5 L-8 -9Z','#fff');end()
   }
  }
  path('M-31 -7 C-36 -25 -25 -44 -6 -42 C8 -44 24 -36 28 -17 Q34 7 13 11 Q-20 19 -31 -7Z',grad(-42,55,bright,mid,low),ink,3.5);
  path('M-17 -22 Q-1 -32 20 -22 Q32 -13 23 2 Q12 13 -7 8 Q-26 4 -17 -22Z',grad(-25,36,'#ffffea',ice?'#c1f4ff':'#fff0b2'),ink,2.5);
  eyes(6,-10,1.04,blink,true);path('M6 -2 Q9 0 12 -3',null,'#5b3423',1.9);
  path('M-28 -12 Q-17 -46 12 -39 Q28 -33 34 -20 Q12 -27 -5 -18 Q-18 -10 -28 -12Z',grad(-39,27,bright,mid),ink,2.9);
  path('M-19 -22 Q-11 -34 2 -34',null,'#ffffffac',3.3);
  if(ice){star(-16,-12,11,ink);star(-16,-12,8,'#f0ffff');star(-30,-28,5,'#fff')}
  else {disk(-19,-13,6,'#ffd84b',ink,2.4);disk(-20,-15,2.4,'#fffda7')}
  oval(17,16,9,7,mid,ink,2.4);
  at(36,5,1,-.07);path('M-6 -23 Q17 0 -6 23',null,ink,8);path('M-6 -23 Q17 0 -6 23',null,ice?'#b7ffff':'#ffbb37',4);
  path('M-5 -24 L-14 0 L-5 24',null,ink,2.4);
  disk(-1,0,9,ice?'#7ffaff':'#a4f73d',ink,2.8);disk(-3,-3,3,'#fffcd2');end();end()
 }else if(t===3){
  const ink='#61321b';
  at(0,0,1+.012*bob,.02*bob,1-.01*bob);
  path('M-34 -17 Q-46 30 0 42 Q44 30 34 -18Z',grad(-17,61,'#ffce70','#ed9741','#b75d26'),ink,3.5);
  path('M-24 -3 Q-26 17 -12 25 M23 -1 Q27 12 21 19',null,'#ffdb8c',3.5);
  path('M-7 -33 Q-15 -49 -6 -51 Q1 -51 4 -35', '#b46a36',ink,3.5);
  leaf(0,-35,.67,1.08);
  path('M-39 -13 C-41 -46 34 -54 39 -15 Q40 -6 32 -7 Q-1 -16 -33 -6 Q-40 -6 -39 -13Z',grad(-42,36,'#db9550','#aa562a','#894524'),ink,3.5);
  path('M-31 -21 Q-24 -30 -13 -31 M-19 -25 L-14 -19 M-7 -31 L-2 -23 M6 -32 L12 -24 M20 -28 L25 -20',null,'#f5b86d',3.5);
  eyes(2,2,1.23,blink,true);path('M-4 14 Q1 9 7 14',null,'#632e1f',2.3);
  path('M9 14 L28 8 L46 13 Q47 35 28 42 Q9 37 9 14Z','#ffc762',ink,3);
  path('M14 18 L28 13 L41 17 Q39 32 28 36 Q15 30 14 18Z','#ba6132',ink,2);
  star(28,24,9,'#ffef96');
  if(life<.6)path('M-30 -7 L-21 5 L-27 13 L-13 19',null,ink,3);end()
 }else if(t===5){
  starOrchid(tm,bob,blink,kick)
 }else if(t===6){
  dewBell(tm,bob,blink,kick)
 }else if(t>=7){
  newSprout(t,tm,bob,blink,kick)
 }else{
  at(0,0,1+.04*bob,bob*.04);
  path('M-10 -9 Q-19 -27 1 -39 Q17 -29 27 3',null,'#543225',7);
  path('M-10 -9 Q-19 -27 1 -39 Q17 -29 27 3',null,'#8fab32',3.6);
  leaf(1,-37,.86,1.86);star(0,-39,12,'#ff9811',tm*4);star(0,-39,7,'#fff97d');
  disk(23,17,21,'#ce163c','#702438',3.5);oval(30,10,6,4,'#ff827b');
  disk(-10,7,31,grad(-24,62,'#ff9783','#ff3b49','#b90f39'),'#682337',3.6);
  oval(-25,-10,8,4,'#ffe9d3',null,0,-.6);
  path('M-33 12 Q-14 22 15 13 L13 23 Q-10 35 -31 22Z','#542938','#652437',2.4);
  eyes(-8,1,1.21,blink,true);star(-8,21,8,'#ffdc3b');end()
 }
 end()
}
function bar(x,y,v,bad=false){
 at(x,y);box(-29,-4,58,8,4,'#43321cbd','#fffbd299',1.2);
 if(v>0)box(-27,-2,max(2,54*v),4,2,bad?(v<.33?'#ff533f':'#ffc042'):'#91ef40');end()
}

// Cache still card illustrations at this viewport's resolution.
const portraitCache=new Map();
function portrait(i,x,y,z,hot){
 if(hot){drawPlant(i,x,y,z,ambient);return}
 let tile=portraitCache.get(i);
 if(!tile){
  tile=document.createElement('canvas');
  const res=Math.ceil(118*max(.8,z*scale));
  tile.width=tile.height=res;
  const main=c;c=tile.getContext('2d');c.lineJoin=c.lineCap='round';
  drawPlant(i,res/2,res/2,res/118);c=main;portraitCache.set(i,tile)
 }
 c.drawImage(tile,x-59*z,y-59*z,118*z,118*z)
}
// Cache one idle card per slot, including its name and price, at the
// current pixel origin. Price colour changes at the affordability boundary.
// Selection, hover motion, dimming and the cooldown still update live.
const cardFaces=[];
let cardLettering;
function drawCard(i,b,slot){
 const [x,y,w,h]=b,sel=game.pick===i,hot=hover==='card'+slot;
 const s=seeds[i],poor=game.gold<s.cost,cd=game.cd[i];
 const cx=vertical?w/2:39,cy=tall?77:vertical?37:h/2-2;
 if(sel||hot){
  at(x+(sel&&!vertical?6:0),y-(hot?2:0));
  paintCardFace(i,w,h,cx,cy,sel,hot);
  paintCardText(s,cx,cy,poor);
 }
 else{
  let face=cardFaces[slot];
  const cacheText=scale>=.5;
  if(!face||face.id!==i){
   const main=c,pad=Math.ceil(12*scale)+1;
   at(x,y);
   const m=main.getTransform();
   end();
   const left=floor(m.e)-pad,top=floor(m.f)-pad;
   const tile=face?.tile||document.createElement('canvas');
   sizeBitmap(tile,Math.ceil(w*scale)+2*pad,Math.ceil(h*scale)+2*pad);
   c=tile.getContext('2d');c.lineJoin=c.lineCap='round';
   c.resetTransform();c.clearRect(0,0,tile.width,tile.height);
   c.setTransform(scale,0,0,scale,m.e-left,m.f-top);
   const next={tile,left,top,id:i,poor};
   try{
    paintCardFace(i,w,h,cx,cy,false,false);
    if(cacheText)cacheCardText(next,m.e-left,m.f-top,w,h,s,cx,cy);
   }finally{c=main}
   face=cardFaces[slot]=next;
  }
  // Keep both source bitmaps immutable after the first paint. Writing to
  // a recently composited tile can stall the rest of a busy WebKit frame.
  c.save();c.resetTransform();c.drawImage(face.tile,face.left,face.top);
  if(cacheText){
   face.poor=poor;
   if(poor)c.drawImage(face.prices,face.left+face.x,face.top+face.y);
  }
  c.restore();
  // A complete idle face is already in screen pixels. Only overlays
  // and live text need a second transform into card coordinates.
  if(cacheText&&!poor&&!cd)return;
  at(x,y);
  if(!cacheText)paintCardText(s,cx,cy,poor);
 }
 if(poor&&!cd)box(1,1,w-2,h-5,11,'#52331d23');
 if(cd>0){
   c.save();const p=new Path2D();p.roundRect(0,0,w,h-3,12);c.clip(p);
   const depth=(h-3)*cd/s.cd;
   box(0,h-3-depth,w,depth,0,'#3529249c');c.restore();
   disk(cx,cy,tall?44:22,'#4b2b1ae6','#ffd778',2.7);label(Math.ceil(cd),cx,cy+1,tall?44:23,'#fff8d6')
 }
 end()
}
function paintCardFace(i,w,h,cx,cy,sel,hot){
 const s=seeds[i];
 if(sel||hot)box(-3,-3,w+6,h+6,15,sel?'#fdf54a':'#fff5b1',sel?'#753b18':'#965d29',2.8);
 box(0,1,w,h,12,'#bd7836','#5a2e16',3);
 box(1,0,w-2,h-5,11,grad(0,h,sel?'#ffffca':'#fff8e1',sel?'#ffeb7e':'#ffe6ad'),'#f2b859',2.6);
 box(4,3,w-8,h-11,9,null,'#fffde0',2);
 const radius=tall?62:vertical?31:27;
 disk(cx,cy,radius,s.tint,'#d5a063',1.5);
 shadow(cx,cy+radius*.8,radius*.78,radius*.16);
 portrait(i,cx,cy+2,radius/45,hot);
 at(vertical?cx:126,tall?226:vertical?111:cy+14,tall?1.52:1);
 box(-38,-12,76,25,12,'#84431121');
 sunIcon(-22,0,13);
 end();
}
function cacheCardText(face,dx,dy,w,h,s,cx,cy){
 const {tile}=face;
 // An opaque surface keeps the same glyph antialiasing as the screen.
 // Copy only the interior, preserving transparency at rounded corners.
 const letters=cardLettering??=document.createElement('canvas');
 sizeBitmap(letters,tile.width,tile.height);
 const layer=c;c=letters.getContext('2d',{alpha:false});
 c.resetTransform();c.globalCompositeOperation='copy';c.drawImage(tile,0,0);
 c.globalCompositeOperation='source-over';
 c.setTransform(scale,0,0,scale,dx,dy);
 paintCardName(s,cx,cy);
 const insetX=vertical?6:65,insetY=vertical?(tall?136:65):5;
 const x0=floor(dx+insetX*scale),y0=floor(dy+insetY*scale);
 const dw=Math.ceil((w-insetX-5)*scale),dh=Math.ceil((h-insetY-8)*scale);
 layer.resetTransform();layer.drawImage(letters,x0,y0,dw,dh,x0,y0,dw,dh);
 // Keep the same fractional glyph origin as the full card. Restrict both
 // price colours to the opaque interior so a flip never covers the border.
 const z=tall?1.52:1,px=(vertical?cx:126)+11*z,py=(tall?226:vertical?111:cy+14)+z;
 const x=face.x=Math.max(x0,floor(dx+(px-24*z)*scale)-1);
 const y=face.y=Math.max(y0,floor(dy+(py-13*z)*scale)-1);
 const pw=Math.min(x0+dw,Math.ceil(dx+(px+24*z)*scale)+1)-x;
 const ph=Math.min(y0+dh,Math.ceil(dy+(py+13*z)*scale)+1)-y;
 const prices=face.prices=document.createElement('canvas');
 sizeBitmap(prices,pw,ph);
 // Only the red price needs its own strip. Put the ordinary price into
 // the face after restoring the clean background beneath those glyphs.
 paintCardPrice(s,cx,cy,true);
 prices.getContext('2d',{alpha:false}).drawImage(letters,x,y,pw,ph,0,0,pw,ph);
 c.resetTransform();c.drawImage(tile,x,y,pw,ph,x,y,pw,ph);
 c.setTransform(scale,0,0,scale,dx,dy);
 paintCardPrice(s,cx,cy,false);
 layer.drawImage(letters,x,y,pw,ph,x,y,pw,ph);
}
function paintCardText(s,cx,cy,poor){
 paintCardName(s,cx,cy);
 paintCardPrice(s,cx,cy,poor);
}
function paintCardName(s,cx,cy){
 const tx=vertical?cx:126;
 label(s.name,tx,tall?166:vertical?83:cy-12,tall?32:vertical?23:20,'#4f2c18');
}
function paintCardPrice(s,cx,cy,poor){
 at(vertical?cx:126,tall?226:vertical?111:cy+14,tall?1.52:1);
 label(s.cost,11,1,20,poor?'#bb301d':'#613518');
 end();
}
function put(t,row,col,fresh=true){
 let s=seeds[t];
 const p={row,col,x:midX(col),y:midY(row),t,hp:s.hp,roll:t===4?.12:8+Math.random()*4,age:fresh?0:1,anim:row*1.27+col*1.73,kick:0,flash:0,timer:s.period&&!s.shot?s.period:t===0?6+row*.57:t===4?.68:t===6?3:t===9?8:.18};
 game.plants.push(p);return p
}
function gardenInit(){
 game.cd=seeds.map(()=>0);game.sky=3.8;game.harvest=0;
 for(const [t,r,j] of [[1,0,2],[0,1,0],[2,2,1],[3,2,4],[0,3,0],[1,3,2]]){
  if(game.deck.includes(t))put(t,r,j,false);
 }
 game.drops.push({x:midX(3)+5,y:midY(1)-9,age:4,seed:2,toY:midY(1)-9,fromY:0,fromX:0,duration:1,dx:midX(3)+5})
}
function findPlant({row,col}){return game.plants.find(p=>p.row===row&&p.col===col&&p.hp>0)}
function cardProblem(t){
 if(game.cd[t]>0)return '冷却中，还需 '+Math.ceil(game.cd[t])+' 秒';
 if(game.gold<seeds[t].cost)return '还差 '+(seeds[t].cost-game.gold)+' 阳光';
}
function isValid(pos){
 if(game.aiming||game.pick===SHOVEL)return !!findPlant(pos);
 return !findPlant(pos)&&(game.pick===null||!cardProblem(game.pick));
}
function dropAt(m){
 // Later drops are painted on top. Walk backwards without copying the list.
 for(let i=game.drops.length-1;i>=0;i--){
  const d=game.drops[i];
  if(hypot(m.x-d.x,m.y-d.y)<41)return d;
 }
 return null;
}
function addDrop(x,y,sky,offset=46){
 const tx=sky?x:clamp(x+offset,L+22,R-20),ty=sky?y:y-32;
 game.drops.push({fromX:x,fromY:sky?T+14:y,x,y:sky?T+14:y,dx:tx,toY:ty,age:0,seed:Math.random()*7,sky,duration:sky?(ty-T-14)/107+.4:.66})
}
function effect(kind,x,y,dur,props={}){engine.emit(game.fx,{kind,x,y,life:dur,dur,...props})}
function burst(x,y,color,n=8,power=1){
 for(let i=0;i<n;i++){
   let a=Math.random()*TAU,v=(42+Math.random()*96)*power;
   effect('spark',x,y,.22+Math.random()*.32,{vx:cos(a)*v,vy:sin(a)*v-45,r:2.5+Math.random()*4,fill:i%3?color:'#ffffae'})
 }
}
function collect(d){
 const i=game.drops.indexOf(d);if(i<0)return;
 game.drops.splice(i,1);game.gold+=25;game.harvest+=25;
 effect('collect',d.x,d.y,.43);effect('text',d.x,d.y-13,.83,{txt:'+25'});sound('coin')
}
function reject(why){note(why,1.25);sound('error')}
function gardenInput(id,pt){
 if(id==='collect'){const d=dropAt(pt);if(d)collect(d);return}
 if(id.startsWith('card')){
   const slot=Number(id.slice(4));tipLeft=0;
   if(!Number.isInteger(slot)||slot<0||slot>SLOT_COUNT)return;
   const i=slot===SLOT_COUNT?SHOVEL:game.deck[slot];
   if(i===undefined)return;
   if(game.pick===i){game.pick=null;sound('click');return}
   const problem=i!==SHOVEL&&cardProblem(i);
   if(problem)return reject(problem);
   game.pick=i;sound('click');return
 }
 if(id!=='tile')return;
 if(game.pick===null){note('先选择一张植物卡，再点击草坪');return}
 const m=cellAt(pt.x,pt.y);if(!m)return;
 const old=findPlant(m),t=game.pick;
 if(t===SHOVEL){
   if(!old)return reject('请点击要铲除的植物');
   let refund=Math.floor(seeds[old.t].cost/2);
   game.plants.splice(game.plants.indexOf(old),1);game.gold+=refund;effect('text',old.x,old.y,.9,{txt:'+'+refund});
   burst(old.x,old.y+18,'#96552c');sound('dig');
   if(old.windup?.manual){
    game.pick=null;
    note('植物已铲除，蓄力中断，保留技能机会');
    checkpoint();
    return;
   }
 }else{
   let s=seeds[t];
   if(old)return reject('这里已经有植物了');
   // A visitor can drain sunlight after selection. Keep the card selected.
   const problem=cardProblem(t);
   if(problem)return reject(problem);
   game.gold-=s.cost;game.cd[t]=s.cd;
   const p=put(t,m.row,m.col);burst(p.x,p.y+22,'#c9ef47');sound('plant')
 }
 game.pick=null;tipLeft=0
}
function healNearby(p,power=60){
 let active=false;
 for(const ally of game.plants){
  if(ally.hp<=0||abs(ally.row-p.row)>1||abs(ally.col-p.col)>1)continue;
  if(ally.hp>=seeds[ally.t].hp)continue;
  if(!active){
   active=true;p.kick=1;
   effect('remedy',p.x,p.y,.68);
  }
  healPlant(ally,power);
 }
}
// Snap at whole seconds so the countdown label and unlock agree at 60 Hz.
function cooldownStep(seconds,dt){
 const left=seconds-dt,whole=Math.round(left);
 return left<=0?0:abs(left-whole)<1e-8?whole:left;
}
function stillPlanted(p){
 if(p.hp>0)return true;
 if(p.windup?.manual)note('植物倒下，蓄力中断，保留技能机会');
 return false;
}
function firstInLane(row,x){
 let first;
 for(const e of game.foes)if(e.hp>0&&e.row===row&&e.x>=x-34&&e.x<=R+62&&(!first||first.x>e.x))first=e;
 return first;
}
function fireSeed(p,second=false){
 const stats=seeds[p.t],flight=stats.flight,spread=flight==='scatter'?1:0;
 const ice=p.t===2||stats.trait==='slow';
 const x=p.x+24,y=p.y-2;
 for(let row=max(0,p.row-spread);row<=min(ROWS-1,p.row+spread);row++){
  const b={t:p.t,x,y,row,ice,age:0,hits:flight==='pierce'?[]:null,flight};
  if(flight==='arc'||flight==='fuse'){
   const target=firstInLane(row,x);
   if(!target)return;
   b.origin=x;
   b.landing=clamp((target.x-x)/560,.22,1.6);
   b.wait=flight==='fuse'?.24:0;
   // Commit to a point on the ground. A jump, push or newly interposed
   // enemy can change who receives the direct hit after launch.
   const lead=target.biting||target.freeze>0?0:target.speed*(target.slow>0?.54:1);
   b.aim=target.x-min(65,lead*(b.landing+b.wait));
   b.lift=min(42+row*CH,48+abs(b.aim-x)*.13);
  }else if(flight==='scatter'&&row!==p.row){
   b.sourceY=y;
   b.cross=clamp((firstInLane(row,x)?.x??R)-x-18,8,228);
   b.travel=hypot(b.cross,CH)/585;
   b.origin=x;
  }else if(flight==='burst'){
   b.damage=second?floor(stats.damage/2):Math.ceil(stats.damage/2);
   if(!second)p.followup=.1;
  }else if(flight==='seek'){
   b.launchRow=row;b.angle=-.4;
  }
  game.shots.push(b);
 }
 p.kick=1;
 sound(ice?'frost':'shoot');
}
function plantStep(dt,live){
 for(let i=0;i<seeds.length;i++)if(game.cd[i]>0)game.cd[i]=cooldownStep(game.cd[i],dt);
 engine.stepParticles(game.fx,dt,false);
 for(const p of game.plants){
  if(p.hp<=0)continue;
  p.age+=dt;p.kick=max(0,p.kick-dt*5);p.flash=max(0,p.flash-dt);
  if(!live)continue;
  skillStep(p,dt);
  if(p.hp<=0)continue;
  // Carry sub-frame overshoot only between consecutive shots. Waiting for
  // a target never builds up a burst of missed shots.
  const remaining=p.timer>0?p.timer-dt:0;
  p.timer=remaining<1e-8?0:remaining;
  const stats=seeds[p.t];
  if(p.followup>0&&stats.flight==='burst'){
   p.followup=cooldownStep(p.followup,dt);
   if(!p.followup)fireSeed(p,true);
  }
  if(!p.timer&&stats.period&&!stats.shot){
   p.timer=stats.period;p.kick=1;
   if(stats.trait==='mend')healNearby(p,stats.power);
   if(stats.trait==='sun')for(let j=0;j<stats.power/25;j++)addDrop(p.x,p.y,false,j?-46:46);
  }
  if(!p.timer&&p.t===0){p.timer=12;addDrop(p.x,p.y,false);p.kick=1}
  // Its ordinary fuse keeps counting down but cannot outrun a charge.
  if(!p.timer&&p.t===4&&!p.windup){
    blast(p);
    p.hp=0;
  }
  if(!p.timer&&p.t===6){p.timer=3;healNearby(p)}
  if(!p.timer&&p.t===9){
   p.timer=10;p.kick=1;addDrop(p.x,p.y,false,-46);addDrop(p.x,p.y,false);
  }
  if(!p.timer&&p.t===12){
   const edge=p.x+4*CW;
   const targets=game.foes.filter(e=>e.hp>0&&abs(e.row-p.row)<=1&&e.x>=p.x-10&&e.x<=edge);
   if(targets.length){
    p.timer=2;p.kick=1;sound('frost');
    // Instant area damage. The advancing crystals are a visual echo only.
    effect('moonRing',p.x,p.y,.86,{row:p.row,reach:min(edge,foeEntryX)-p.x});
    for(const e of targets){
     hurt(e,28);e.slow=max(e.slow,2.6);
     effect('iceBloom',e.x,midY(e.row),.72);
    }
   }
  }
  if(!p.timer&&seeds[p.t].shot){
   const spread=stats.flight==='scatter'?1:0;
   if(!game.foes.some(e=>e.hp>0&&abs(e.row-p.row)<=spread&&e.x>=p.x-10&&e.x<=R+62))continue;
   p.timer=stats.shot+min(0,remaining);
   fireSeed(p)
  }
 }
 game.plants=game.plants.filter(stillPlanted);
 if(!live)return;
 // A floating-point remainder must not delay every sunlight drop by a frame.
 const skyLeft=game.sky>0?game.sky-dt:0;
 game.sky=abs(skyLeft)<1e-8?0:skyLeft;
 if(game.sky<=0){
  game.sky+=5.3;
  addDrop(L+42+Math.random()*(R-L-84),T+56+Math.random()*(B-T-93),true)
 }
 for(const d of game.drops){
   d.age+=dt;let q=min(d.age/d.duration,1);
   d.x=mix(d.fromX,d.dx,q)+(d.sky?sin(q*PI)*22:0);
   // Keep the 41-unit pickup radius clear of the portrait toolbar.
   const lift=d.fromY===midY(0)?32:45;
   d.y=mix(d.fromY,d.toY,q)-(d.sky?0:sin(PI*q)*lift)
 }
 game.drops=game.drops.filter(d=>d.age<d.duration+12);
}
// Each cell has its own subpixel origin. Pack the static leaves and shadow
// into one bitmap at the current projection, then blit at integer pixels.
// Complete every slot before the first blit. Updating a live atlas on the
// frame a new plant takes root can stall all earlier draws of that bitmap.
let plantBeds;
function buildPlantBeds(){
 const main=c,m=main.getTransform(),slots=[];
 const tile=document.createElement('canvas'),w=Math.ceil(92*scale)+4,h=Math.ceil(56*scale)+4;
 tile.width=w*COLS;tile.height=h*ROWS;
 const ctx=tile.getContext('2d');
 if(!ctx||ctx.isContextLost?.())return null;
 tile.addEventListener('contextlost',()=>{if(plantBeds?.tile===tile)plantBeds=null},{once:true});
 try{
  c=ctx;c.lineJoin=c.lineCap='round';
  for(let row=0;row<ROWS;row++)for(let col=0;col<COLS;col++){
   const cx=m.e+midX(col)*scale,cy=m.f+midY(row)*scale;
   const left=floor(cx-46*scale)-2,top=floor(cy)-2;
   c.setTransform(scale,0,0,scale,col*w+cx-left,row*h+cy-top);
   shadow(0,36,40,10);baseLeaves();
   slots.push([col*w,row*h,w,h,left,top,w,h]);
  }
 }finally{c=main}
 return {tile,ctx,slots};
}
function drawPlantBed({row,col,x,y}){
 if(!Number.isInteger(row)||row<0||row>=ROWS||!Number.isInteger(col)||col<0||col>=COLS||
    x!==midX(col)||y!==midY(row))return false;
 if(!plantBeds||plantBeds.ctx.isContextLost?.())plantBeds=buildPlantBeds();
 if(!plantBeds)return false;
 c.save();c.resetTransform();c.drawImage(plantBeds.tile,...plantBeds.slots[row*COLS+col]);c.restore();
 return true
}
// These are world coordinates. The canvas applies its current projection
// on every fill, so rotation and DPR changes require no new bitmaps.
const spriteShadows=[];
function drawSpriteShadow({x,y,row,col}){
 if(!Number.isInteger(row)||row<0||row>=ROWS||!Number.isInteger(col)||col<0||col>=COLS||
    x!==midX(col)||y!==midY(row))return shadow(x,y+36,40,10);
 const slot=row*COLS+col;
 const pair=spriteShadows[slot]??=[ellipsePath(x,y+36,40,10),ellipsePath(x,y+35,32,10*.72)];
 fillstroke(pair[0],'#24562d42');
 fillstroke(pair[1],'#163c2836');
}
function drawGarden(loc){
 for(let p of game.plants){
   let sz=p.age<.3?.18+.82*sin(min(p.age/.26,1)*PI/2)+.14*sin(p.age/.3*PI):1;
   const wiggle=p.flash*28*sin(ambient*80);
   // The transparent sprites already have leaves, so only add their shadow.
   const image=unitImage(plantIllustrations[p.t]);
   const rooted=!image&&p.t!==4&&sz===1&&!p.flash&&drawPlantBed(p);
   if(image)drawSpriteShadow(p);
   else if(!rooted)shadow(p.x,p.y+36,40,10);
   if(p.t===4&&game.phase==='play'){disk(p.x,p.y,55,glow(p.x,p.y,55,'#ffed63','#ff301000'));sz+=.15*(1-p.timer/.68)}
   drawPlant(p.t,p.x+wiggle,p.y,sz,ambient+p.anim,p.kick,p.hp/seeds[p.t].hp,rooted,image);
   if(p.shield>0)disk(p.x,p.y,49,'#a0fffa38','#e7ffff',3);
   if(p.hp<seeds[p.t].hp)bar(p.x,p.y+48,p.hp/seeds[p.t].hp);
 }
 if(loc&&game.pick!==null&&!panel&&game.phase!=='lost'&&game.phase!=='won'&&isValid(loc)&&game.pick!==SHOVEL){
  at(0,0);fade(.6);
  if(game.pick===4||game.pick===6){
   const a=max(loc.col-1,0),b=min(loc.col+2,COLS),j=max(loc.row-1,0),k=min(loc.row+2,ROWS);
   box(L+a*CW,T+j*CH,(b-a)*CW,(k-j)*CH,16,game.pick===4?'#ff5d3266':'#3bf4d282','#fffad3',4)
  }else if(game.pick===10||game.pick===12){
   const top=max(0,loc.row-1),bottom=min(ROWS,loc.row+2);
   box(midX(loc.col),T+top*CH,min(R-midX(loc.col),game.pick===12?4*CW:R),CH*(bottom-top),16,'#8cf4ff88','#fffad3',4);
  }else if(game.pick===5){
   box(midX(loc.col),T+loc.row*CH+26,R-midX(loc.col),CH-52,16,'#e2a7ff95','#fffad3',4)
  }
  drawPlant(game.pick,midX(loc.col),midY(loc.row),1,ambient);end()
 }
}
// Keep overlapping bursts in paint order. A run of sparks only changes
// opacity and fill, and ellipse accepts the particle's angle directly.
function drawSparks(fx,i){
 // Pixi owns sparks only on the visible screen context. Offscreen probes and
 // the renderer fallback must still paint the same particles in Canvas.
 if(typeof gardenLights!=='undefined'&&gardenLights&&c===screenCtx){
  do{i++}while(i<fx.length&&fx[i].kind==='spark'&&!fx[i].contactColor);
  return i;
 }
 const alpha=c.globalAlpha;
 let opacity=alpha,color;
 c.save();
 do{
  const f=fx[i++],q=1-f.life/f.dur,dt=q*f.dur;
  // A fresh burst spends most of its life at full opacity. Keep the
  // original compositing order even when neighboring particles overlap.
  const next=alpha*min(1,(1-q)*2.5);
  if(next!==opacity)c.globalAlpha=opacity=next;
  if(color!==f.fill)c.fillStyle=color=f.fill;
  c.beginPath();
  c.ellipse(f.x+f.vx*dt,f.y+f.vy*dt+175*dt*dt,f.r,f.r*.66,dt*9,0,TAU);
  c.fill();
 }while(i<fx.length&&fx[i].kind==='spark'&&!fx[i].contactColor);
 c.restore();
 return i;
}
// Local vector outlines stay sharp across rotations and DPR changes.
function ellipsePath(x,y,rx,ry){
 const p=new Path2D();
 p.ellipse(x,y,rx,ry,0,0,TAU);
 return p;
}
let shotParts;
function makeShotShapes(){
 const glint=new Path2D();
 glint.addPath(new Path2D(starOutline),{a:9,d:9});
 const sparkle=new Path2D();
 sparkle.addPath(new Path2D(starOutline),{a:5,d:5});
 return {tail:ellipsePath(-11,0,23,6),body:ellipsePath(0,0,11,11),glint,
  trail:ellipsePath(-14,0,22,6),pea:ellipsePath(0,0,10,10),spot:ellipsePath(-3,-3.5,3,3),sparkle};
}
// Opaque edges keep the ice legible over pale enemies and sunlit grass.
// All positions are local to the cast, so moving the camera or digging up
// the plant after a hit cannot move the wave or attach it to another plant.
function moonRing(f,q){
 const still=typeof reducedGardenMotion!=='undefined'&&reducedGardenMotion.matches;
 const u=still ? .76 : 1-(1-min(1,q*1.55))**2;
 const reach=f.reach,tip=18+(reach-38)*u;
 const first=max(-1,-f.row),last=min(1,ROWS-1-f.row);
 for(let side=first;side<=last;side++){
  const y=side*CH;
  at(0,y);
  // Reveal all affected lanes on frame one, including a single side hit.
  const radius=18+9*u;
  oval(reach/2,0,reach/2-3,radius,'#299ef22b','#164795',7);
  oval(reach/2,0,reach/2-3,radius,null,'#83faff',4);
  oval(reach/2,-2,reach/2-6,radius-3,null,'#f3ffff',2);
  if(side){
   // Break the connector above the health strip between the two lanes.
   const top=min(0,-y),bottom=max(0,-y);
   line(0,top,0,top+35,'#14499e',10);line(0,top,0,top+35,'#98faff',5);
   line(0,bottom-53,0,bottom,'#14499e',10);line(0,bottom-53,0,bottom,'#98faff',5);
   disk(0,0,10,'#efffff','#1958a9',4);
  }
  at(tip,0);
  path('M-52 0L-9 -6L0 -15L19 0L0 15L-9 6Z','#39cbff','#183d90',4);
  path('M-36 0L0 -10L15 0L0 -3Z','#fff');
  path('M-10 1L12 2L1 10Z','#bbffff');
  end();end();
 }
 disk(0,0,31+7*u,'#2473bd33','#143d8c',8);
 disk(0,0,31+7*u,null,'#acffff',4);
 path('M10 -23A25 25 0 1 0 23 10A22 22 0 0 1 10 -23Z','#f7ffff','#2457ae',3);
 star(10,-8,14,'#fff');
}
function iceBloom(q){
 const r=23+16*q;
 disk(0,-5,r,'#208aff55','#183f89',7);
 disk(0,-5,r,null,'#a6ffff',4);
 at(0,-5,1+.32*q);
 const crystal='M0 -21V21M-18 -10L18 10M18 -10L-18 10M-6 -15L0 -10L6 -15M-6 15L0 10L6 15';
 path(crystal,null,'#1654ad',8);path(crystal,null,'#fcffff',4);
 end();
}
function drawContact(f,q){
 if(f.kind==='remedy'){
  const r=31+14*q;
  oval(0,18,r,r*.4,null,'#11644e',8);oval(0,18,r,r*.4,null,'#86fff2',4);
  at(0,-27-9*q);
  path('M-14 0H14M0 -14V14',null,'#12654b',15);
  path('M-14 0H14M0 -14V14',null,'#d5ffbe',8);end();
 }else if(f.kind==='guard'){
  at(0,-5,1+.15*q);
  path('M0 -30L25 -19Q26 14 0 30Q-26 14 -25 -19Z','#1b78c9ca','#1b356d',5);
  path('M0 -24L20 -15Q19 11 0 23Q-19 11 -20 -15Z',null,'#bfffff',4);
  path('M-10 1L-3 9L12 -8',null,'#fff',6);end();
 }else{
  if(f.kind==='counter'){
   at(f.dx,-3);
   path('M-22 3L3 -21L-3 -7L21 0L-3 7L3 21Z','#c5fa45','#285320',4);
   end();
  }
  at(0,-5,.85+.36*sin(PI*q));
  path('M-27 0L-9 -7L-14 -22L1 -12L16 -24L11 -7L27 1L10 8L14 21L0 13L-14 22L-10 7Z',f.color,'#4a2c53',3);
  star(0,0,19,'#fffdec',.3);end();
 }
}
let dropHalo;
function drawFX(hoveredDrop){
 // Resolve each local gradient once for the current canvas and volley.
 let iceFill,peaFill;
 for(let b of game.shots){
   if(b.t>=13){
    const color=seeds[b.t].color,parts=shotParts??=makeShotShapes();
    if(b.landing){
     const grounded=b.age>=b.landing;
     const q=grounded?min(1,(b.age-b.landing)/b.wait):b.age/b.landing;
     const y=midY(b.row);
     oval(b.x,y+16,13,4,'#45354670');
     oval(b.aim,y+13,grounded?CW:23,grounded?20:9,null,grounded?'#fff191':color,2.5);
     if(grounded){
      disk(b.x,b.y,13,color,'#663421',2);
      star(b.x,b.y-6,9+17*q,'#ffffab',b.age*4);
      continue;
     }
    }
    at(b.x,b.y,b.flight==='burst'?1:1.18,b.angle);
    if(b.flight==='pierce'){
     path('M-43 0L-21 -9L17 0L-21 9Z',color,'#533349',2.5);
     path('M-34 0L-12 -3L13 0L-12 3Z','#fff9e3');
     end();continue;
    }
    if(b.flight==='scatter'){
     path('M-31 4Q-11 -15 14 -7Q8 9 -10 11Z',color,'#36553b',2);
     path('M-24 6Q-3 2 10 -6',null,'#ffffd4',3);
     end();continue;
    }
    if(b.flight==='seek'){
     path('M-36 -8Q-6 -4 1 -12L14 0L1 12Q-6 4 -36 8L-21 0Z',color,'#40355f',2);
     star(0,0,12,'#fffdf0',b.age*5);
     end();continue;
    }
    fillstroke(parts.tail,color+'95');
    fillstroke(parts.body,color,'#573044',2);
    c.rotate(b.age*7);fillstroke(parts.glint,'#fffad6');
    end();continue;
   }
   if(b.t===7||b.t===10||b.t===11){
    at(b.x,b.y,1.15,b.angle);
    const col=b.t===7?'#ff7427':b.t===10?'#41d3a1':'#9d65ff';
    path('M-43 0 L0 -9 V9Z',col+'ba');
    if(b.t===10)path('M-10 -14 Q18 -1 -10 14 Q-2 0 -10 -14Z','#afffbd','#248376',2);
    else{disk(0,0,12,col,'#fff6ac',2);star(0,0,12,'#fffedf',b.age*8)}
    end();continue;
   }
   if(b.hits){
    at(b.x,b.y);
    path('M-51 0 L-4 -9 L0 8Z','#ab60eaad');
    star(-23,-1,7,'#fff4bc',b.age*7);
    star(0,0,19,'#703b9a',b.age*5);star(0,0,15,'#ffb234',b.age*5);star(0,0,10,'#fffde1',b.age*5);end();continue
   }
   // Keep the gradient in local coordinates, even for a fractional flight path.
   const parts=shotParts??=makeShotShapes(),ice=b.ice;
   at(b.x,b.y,1.26);
   fillstroke(parts.trail,ice?'#baf9ff88':'#eaff8180');
   const fill=ice?(iceFill??=grad(-10,20,'#fbffe4','#82efff','#238ce9')):
     (peaFill??=grad(-10,20,'#fbffe4','#bbff58','#59bd24'));
   fillstroke(parts.pea,fill,ice?'#175f9c':'#306719',2.5);
   fillstroke(parts.spot,'#fff');
   if(ice){c.translate(-10,-5);c.rotate(ambient*6);fillstroke(parts.sparkle,'#fff')}
   end();
 }
 drawSkillFlights();
 let firstCast=-1,glints=0;
 for(let i=0;i<game.fx.length;){
   const f=game.fx[i];
   if(f.kind==='spark'&&!f.contactColor){i=drawSparks(game.fx,i);continue}
   i++;
   if(f.impact){if(firstCast<0)firstCast=i-1;continue}
   if(f.contactColor&&++glints>10)continue;
   const q=1-f.life/f.dur;at(f.x,f.y);fade(min(1,(1-q)*2.5));
   if(f.kind==='moonRing')moonRing(f,q);
   else if(f.kind==='iceBloom')iceBloom(q);
   else if(f.kind==='guard'||f.kind==='counter'||f.kind==='seedHit'||f.kind==='remedy')drawContact(f,q);
   else if(f.kind==='foeStrike'){
    drawFoeStrike(f,q);
   }else if(f.contactColor){
    // Full-area hits share their large flash by lane. Additional targets
    // get a small twinkle instead of one radial gradient and six stars each.
    star(0,0,25-13*q,f.contactColor,q*2);star(0,0,17-10*q,'#fff',q*2+.6);
   }else if(f.kind==='splash'){
    oval(0,9,CW*Math.sqrt(q),8+21*q,null,f.color,6-4*q);
   }else if(f.kind==='flame'||f.kind==='frost'){
    const fire=f.kind==='flame',color=fire?'#ff7c20':'#82eeff',rad=15+q*49;
    disk(0,0,rad,glow(0,0,rad,'#ffffda',color+'40'),color,4);
    for(let j=0;j<6;j++)star(cos(j*PI/3+q)*rad,sin(j*PI/3+q)*rad,9,'#fff',q);
   }
   if(f.kind==='bolt'){
    for(const [col,w] of [['#632eb7',9],['#fff9a4',4]]){
     line(0,0,f.dx*.55-9,f.dy*.55+10,col,w);line(f.dx*.55-9,f.dy*.55+10,f.dx*.47+7,f.dy*.47-10,col,w);
     line(f.dx*.47+7,f.dy*.47-10,f.dx,f.dy,col,w);
    }
   }
   if(f.kind==='flare'){
     box(L,T,R-L,B-T,15,'#fff99e42');
     for(let i=0;i<40;i++)star(L+((i*233)%1001),T+((i*147+q*430)%582),7+13*(1-q),'#ffffcc',i+q*4);
   }
   if(f.kind==='text')label(f.txt,0,-q*58,27,'#fffa93','#84450e',4);
   if(f.kind==='heal'){
    oval(0,32-9*q,29+q*17,10+q*5,null,'#bdfff2',5-3*q);
    for(let i of [-1,1]){
     at(i*(25+sin(q*PI)*8),25-57*q+6*i);
     path('M-5 0 H5 M0 -5 V5',null,'#157354',6);
     path('M-5 0 H5 M0 -5 V5',null,'#dcffd3',3.5);end()
    }
    label('+'+f.amount,0,-24-q*32,22,'#e3ffd4','#156c52',4)
   }
   if(f.kind==='collect'){
    const a=q*q;sunIcon(((tall?335:vertical?290:74)-f.x)*a,((tall?293:vertical?372:179)-fieldY()-f.y)*a-sin(q*PI)*65,29-q*15,q)
   }
   if(f.kind==='boom'){
    let rad=32+135*Math.sqrt(q);
    disk(0,0,rad,glow(0,0,rad,'#fff9c1','#ff481b55'),'#fff5aa',7*(1-q));
    const fire=grad(-rad,rad*2,'#fff5ab','#ffca27','#ff5228');
    for(let i=0;i<10;i++){let a=i*TAU/10;disk(cos(a)*rad*.66,sin(a)*rad*.65,rad*.35*(1-q*.55),fire,'#f96b1c',3)}
    star(0,0,rad*.89,'#fffed8',q*2)
   }
   end()
 }
 if(firstCast>=0)drawSkillImpacts(firstCast);
 for(const d of game.drops){
   let t=ambient+d.seed,x=d.x,y=d.y+sin(t*3)*4;
   at(x,y);if(d.age>d.duration+9&&game.phase==='play')fade(.69+sin(ambient*13)*.29);
   // A single local gradient serves every pulsing drop, even when a
   // collection changes several card prices during the same frame.
   const r=52+sin(t*4)*4;
   at(0,0,r/52);
   disk(0,0,52,dropHalo??=glow(0,0,52,'#ffff8d','#fffa3b00'));
   end();
   sunIcon(0,0,(d===hoveredDrop?36:31)+sin(t*3)*1.6,t*.28);
   star(28,-22,6+sin(t*4)*3);star(-27,20,6+cos(t*3)*2);end()
 }
}

function cartArt(x,y,rolling,tm){
  const ink='#582829',metal='#293643',rot=rolling?tm*33:0;
  at(x,y);
  box(-24,7,55,13,5,'#694329',ink,3);
  at(0,rolling?sin(rot)*1.1:0);
  path('M-21 4L-29-20Q-30-24-36-24',null,metal,8);
  path('M-21 4L-29-20Q-30-24-36-24',null,'#c1ced0',3);
  box(-40,-29,15,9,4,'#914121',ink,2.5);
  line(-37,-26,-30,-26,'#ef9253',2);
  path('M-29-12L-22 12Q-21 15-17 15H18Q23 15 24 9L28-12Z',grad(-12,27,'#a72726','#ff5332','#d62228'),ink,3);
  path('M-26-8L-25-4H25L26-8Z','#ff9364');
  path('M-22 6H23L21 11H-20Z','#ad2026');
  box(-32,-18,62,10,4,grad(-18,10,'#fff093','#ffae29','#e57316'),ink,3);
  line(-28,-15,26,-15,'#fff4ac',2);
  for(const u of [-22,21])disk(u,-12.5,1.85,'#984f22');
  at(-1,-2,1,rolling?tm*12:0);
  disk(0,0,13.5,'#ff9e2a',ink,2.2);
  disk(0,0,11,'#b83b23');
  for(let k=0;k<5;k++){
    c.rotate(TAU/5);
    path('M0 0Q-9-7-1-10Q6-10 0 0','#ffdf39');
    oval(-1.7,-7,1.5,1.7,'#fff8a4');
  }
  disk(0,0,3.6,'#fffac0','#cc631c',1.5);
  end();end();
  path('M22 7L27-5Q28-8 31-6Q29 9 40 21L36 25L17 20Z',grad(-6,28,'#f4ffff','#819fb0','#cee6e2'),metal,2.8);
  path('M29-1Q29 10 37 21L34 20Q28 12 29-1','#fefff3');
  for(const u of [-17,16]){
    at(u,19);
    disk(0,0,11.6,grad(-11,22,'#63717b','#353741','#222530'),'#292329',2.8);
    at(0,0,1,rot);
    for(let k=0;k<7;k++){c.rotate(TAU/7);line(-1,-10,1,-9,'#181d25',1.7)}
    disk(0,0,7,'#f0ac35','#202433',1.8);
    line(-4,0,4,0,'#fff47d',2);line(0,-4,0,4,'#fff47d',2);
    disk(0,0,2.6,'#c57835','#804620',1);
    end();
    oval(-2.5,-4.3,2,1.2,'#fffcc3',null,0,-.6);end();
  }
  end();
}

function wingedVisor(step,dashing){
 const ink='#272345';
 at(0,-24,1,.03+step*.07);
 path('M-33 1 Q-30 -23 -6 -23 Q21 -25 35 -5 L32 10 Q7 -2 -32 10Z',grad(-22,34,'#c4efff','#5a86f3','#444fa2'),ink,3.2);
 path('M-16 -14 Q-3 -21 9 -17 M-28 0 Q-1 -9 22 0',null,'#c6feff',3);
 path('M-38 8 Q-26 0 -10 2 L17 4 Q-22 5 -35 17Z','#58f7ea',ink,2.7);
 at(21,2,1,dashing?.23:-.11);
 path('M-2 -3 Q14 -23 32 -23 L24 -10 L33 -11 L22 0 L27 2 Q13 14 -2 7Z',grad(-22,35,'#fffdff','#acfffb','#4ed3ea'),ink,2.8);
 path('M0 3 L18 -11 M4 5 L17 0',null,'#519add',2.7);
 disk(0,1,10,'#ffad38',ink,2.8);
 path('M1 -7 L-6 2 L-1 2 L-2 9 L6 -1 L1 -1Z','#fff9bd');end();end()
}
function thornCrown(step,rage){
 const ink='#421f42',metal=grad(-36,44,'#ffffa0','#ffb643','#b4432e');
 at(0,-26,1,step*.045);
 for(let d of [-1,1]){
  at(29*d,-4,d,0,1);
  path('M-8 8 Q3 -1 10 -25 L16 -16 L24 -19 Q22 10 3 14Z',grad(-25,36,'#ff88a6','#c1376b','#6a2759'),ink,3);
  path('M7 7 L16 -8',null,'#ffbb91',3);end()
 }
 path('M-29 2 L-38 -26 L-15 -13 L0 -37 L16 -13 L36 -27 L29 2 Q-2 13 -29 2Z',metal,ink,3.5);
 path('M-29 -3 Q0 4 30 -3 L33 4 Q0 14 -32 4Z','#ffc953',ink,3.2);
 path('M-29 0 L-15 2 M17 1 L26 0',null,'#fffbc3',2.8);
 for(let d of [-1,1])disk(d*36,-25,4.5,'#ffe47c',ink,2.4);
 at(0,-7,1.1);
 path('M0 -16 L11 -2 L0 14 L-11 -2Z',rage?'#ff4027':'#f33787',ink,3);
 path('M0 -13 L-7 -2 L1 -5Z','#ffd6bf');
 if(rage)star(0,-1,12,'#ffff9f');end();end()
}
// All imps share these local outlines. Keep their walk, bite, colours and
// status effects live, and transform both eyes together with the head.
let foeParts;
function makeFoeShapes(){
 // Reflect the outlines in head space. Their vertical gradient and
 // paint order are common, and the left and right halves never overlap.
 function mirrored(d){
  const p=new Path2D(),half=new Path2D(d);
  for(const side of [-1,1])p.addPath(half,{a:side,e:side*29,f:-14});
  return p;
 }
 function pair(source){
  const p=new Path2D();
  for(const side of [-1,1]){
   const a=cos(.31),b=-side*sin(.31);
   p.addPath(source,{a,b,c:-b,d:a,e:-6+side*12,f:-5});
  }
  return p;
 }
 return {
  horns:mirrored('M-6 5 Q5 4 11 -15 Q20 -4 8 11Z'),
  ears:mirrored('M-9 -8 Q-25 -17 -18 -30 Q-12 -20 -3 -20Z'),
  foot:ellipsePath(0,2,13,9),shine:ellipsePath(-5,0,4,2),hand:ellipsePath(-7,0,13,8),
  mask:ellipsePath(-6,-2,28,17),eyes:pair(ellipsePath(0,0,6.7,8)),glints:pair(ellipsePath(-2,-2,3.4,4.6)),
  blink:pair(new Path2D('M-5 0H5')),brows:pair(new Path2D('M-6 -7L5 -6'))
 };
}
// The planted foot travels 16 world units back in body space over half a
// cycle. This exactly cancels forward movement, even during a sprint.
const strideLength=32;
const bootOutline='M-11 -2 Q-13 -9 -4 -9 Q-3 -12 4 -11 Q9 -10 8 -3 Q8 0 4 0 H-8Z';
function walkPhase(stride){
 const turns=stride/TAU;
 return 1-2*abs((turns-floor(turns))*2-1);
}
// Waist cut (in 324ths of the source height), centre and half width of the
// hem (same units), trouser and boot colours. The two legs replace the baked
// standing poses, including the dancer's permanently raised foot.
const foeHips={
 0:[258,19,54,'#744739','#492e32'],
 1:[277,-10,53,'#9d5639','#542f2a'],
 2:[274,1,61,'#50464c','#403440'],
 3:[249,-14,58,'#ce393d','#962335'],
 5:[230,5,44,'#955ccc','#382643'],
 7:[265,7,73,'#77974e','#50463b'],
 9:[292,21,72,'#952836','#412332'],
 14:[279,8,49,'#80a57b','#584239']
};
function walkingSprite(image,pose,e,x,y,size,step,swing,chew,dashing){
 const [cut,centre,radius,cloth,shoe]=foeHips[pose];
 const {naturalWidth:iw,naturalHeight:ih}=image;
 const height=min(pose===0?97:108,97*ih/iw),width=height*iw/ih;
 const k=height/324,body=cut*k,flip=pose===7?-1:1;
 const rise=abs(swing),hipY=body-height-rise*3,hipX=centre*k*flip;
 const span=radius*k,stance=span*.61,ink='#392332';
 at(x,y+42,size);
 for(let d=-1;d<=1;d+=2){
  const up=max(0,-d*swing),lift=up*(pose===3||pose===5?11:8);
  const foot=hipX+d*(stance+step*strideLength/(4*size));
  const hip=hipX+d*stance,knee=(hip+foot)*.5-4*up;
  const kneeY=(hipY+2-lift)*.5-5;
  // Knee bends forward while the heel clears the grass.
  line(hip,hipY,knee,kneeY,cloth,span*.72);
  line(knee,kneeY,foot,-6-lift,cloth,span*.67);
  at(foot,-lift,span/19,-up*step*d*.33,1);
  path(bootOutline,shoe,ink,1.6);
  path('M-8 -6 L-5 -7 M-8 -2 H5',null,d===1?'#ffc486':'#b48a6f',1.6);
  end();
 }
 // Pivot the jacket around the hips so the soles stay grounded on a bite.
 at(hipX,hipY,1,step*.057-chew*.115-(dashing?.11:0),1-.045*chew);
 if(typeof foeSkillPerformance!=='undefined')foeSkillPerformance.pose(e);
 oval(0,-.4,span,3.3,cloth);
 at(-hipX-chew*3+(e.flash>0?3:0),0,flip,0,1);
 const texture=engine.projectedTexture(image,c,Math.max(width,height));
 c.drawImage(texture,0,0,texture.naturalWidth||texture.width,(texture.naturalHeight||texture.height)*cut/324,-width/2,-body,width,body);
 if(pose===2&&e.hp<320)path('M6 -84 L0 -78 L8 -73 L3 -65',null,ink,2.5);
 end();end();end();
}
function vectorFoe(e,tm,x,y,type,armour,boss,rage,cold,dashing,step,swing,chew,blink){
 const parts=foeParts??=makeFoeShapes();
 const size=boss?1.13:type===3?.92:1,wave=abs(swing);
 const ink='#291d3a',
   dark=cold?'#1b5f99':boss?'#551837':'#37234e',
   mid=cold?'#4099d6':boss?'#8c315b':'#584186',
   hi=cold?'#8af0ff':boss?'#ea6b7b':'#9069be';
 at(x,y+3,size);
 if(boss){
  path('M-22 1 Q-43 6 -45 33 Q-17 42 4 33 Q37 42 51 28 Q31 19 28 1Z',type===10?grad(0,40,'#735aff','#452cab','#311976'):grad(0,40,'#f63d43','#921931','#551b41'),ink,3);
  path('M-41 31 L-27 33 M23 32 L39 29',null,'#ffb63b',3.8)
 }
 for(let d=-1;d<=1;d+=2){
  const up=max(0,-d*swing);
  at(d*(13+step*strideLength/(4*size)),28-up*9,1,-.12-up*step*d*.48);
  fillstroke(parts.foot,dark,ink,3.5);fillstroke(parts.shine,'#c4b2d555');end()
 }
 at(-chew*7+(e.flash>0?3:0),-wave*4,1,-.02+step*.08-chew*.1-(dashing?.14:0),1+wave*.05);
 if(typeof foeSkillPerformance!=='undefined')foeSkillPerformance.pose(e,20);
 path('M15 4 Q36 20 43 -1 Q48 22 25 29Z',mid,ink,3);
 path('M-24 -4 Q-41 17 -25 30 Q-18 35 -9 29 Q-3 40 9 32 Q24 37 30 24 Q33 11 21 1Z',grad(2,31,mid,dark),ink,3.5);
 const scarf=['#da5578','#ff8748','#36c3ba','#6df5ff','#f4a02e','#ffc44d','#98e440','#d89d67','#7be3ff','#ff7639','#9e94ff'][type];
 path('M18 7 L42 11 L36 17 L42 24 Q20 23 15 17Z',scarf,ink,2.8);
 path('M-28 5 L26 4 L25 17 Q3 25 -28 16Z',scarf,ink,3);
 path('M-19 15L2 17',null,'#fff6c473',2.3);
 if(boss){star(0,21,12,ink);star(0,21,9,'#ffd572');star(0,21,5,'#fff')}
 for(const d of [-1,1]){
   at(d*(19-step*6)-8,18+d*swing*3,1,d*.2+step*.2+chew*.85);
   fillstroke(parts.hand,mid,ink,3);path('M-13 -1L-10 -4',null,hi,2);end()
 }
 if(type===5){
  at(-26,22,1,step*.2);box(-14,-7,29,17,5,'#d65134',ink,2.5);
  path('M-10 -6 L-5 8 L1 -6 L7 8 L11 -6',null,'#ffe27a',2.5);
  oval(0,-7,15,5,'#fff2b3',ink,2);end();
 }
 at(-3,-7);
 // Tapered horns, ears and a stitched patch.
 fillstroke(parts.horns,grad(-28,26,'#fff0af','#feaf51','#bf6437'),ink,3);
 fillstroke(parts.ears,mid,ink,2.8);
 path('M-34 3 C-46 -23 -21 -40 1 -39 Q36 -41 37 -6 Q39 19 2 21 Q-27 22 -34 3Z',grad(-38,60,hi,mid,dark),ink,3.5);
 path('M-26 -22 Q-15 -35 1 -32',null,'#d2b8f17e',4);
 path('M18 -16 L27 -5 M20 -9 L26 -14 M24 -4 L30 -9',null,ink,2.3);
 fillstroke(parts.mask,cold?'#123964':'#271a39');
 if(blink)fillstroke(parts.blink,null,'#ffea81',3);
 else{
  fillstroke(parts.eyes,cold?'#bcffff':rage?'#ff653a':'#ffdb59');
  fillstroke(parts.glints,'#fffee3');
  fillstroke(parts.brows,null,'#271a39',3);
 }
 at(-8,8,1,0,1+chew*1.55);
 path('M-11 -2 Q-1 3 12 -3 Q2 13 -11 -2Z','#f37189',ink,2);
 path('M-11 -2 L-5 -1 L-8 4Z M6 -1 L11 -3 L9 3Z','#fffbd6');end();
 if(armour===1){
  at(-1,-31,1,.12+step*.04);
  path('M-23 0 L-7 -34 Q-5 -38 5 -37 L24 1Z',grad(-37,40,'#ffb94b','#ff7833','#e94317'),'#5b2d26',3.4);
  path('M-16 -15 L-11 -26 L12 -26 L18 -14 Q0 -10 -16 -15Z','#fff8cb','#843e1d',1.65);
  path('M-27 -5 Q0 -1 27 -5 L30 3 Q0 12 -30 3Z','#ff7838','#572538',3.3);
  line(-19,-4,5,-3,'#ffbd52',2.6);end()
 }else if(armour===2){
  at(1,-30,1,-.11+step*.035);
  path('M-27 0 L-23 -29 Q1 -36 25 -29 L29 1Z',grad(-30,35,'#d2ecfa','#8399b6','#50637c'),ink,3.3);
  oval(1,-28,24,5,'#bcd7de',ink,2.8);
  path('M-17 -21 L-9 -20 L-10 -3 L-20 -2Z','#ecffff9e');
  path('M-31 -3 Q-8 1 31 -4 L31 4 Q2 11 -31 4Z','#9db5cb',ink,3);
  path('M-25 -7 C-19 17 23 14 27 -8',null,'#38405c',2);
  disk(23,-10,4,'#fff5bd',ink,1.7);disk(-24,-9,3,'#fff5bd',ink,1.7);
  if(e.hp<320)path('M6 -23 L0 -16 L8 -12 L3 -4',null,'#293e58',2.5);
  end()
 }else if(type===3)wingedVisor(step,dashing);
 else if(type===4)thornCrown(step,rage);
 else if(type>=5)spiritHat(type,step,e.hp<=e.maxHp/2);
 else{path('M-3 -33 Q-14 -42 -5 -49 Q-4 -44 6 -43 Q19 -41 14 -30',mid,ink,3);line(-1,-38,5,-36,hi,3)}
 end();end();end();
}
// Moving enemies share two pairs of local outlines. Position them at the
// exact foot point, independent of stride, attack and armour animation.
let iceSpokes;
const foeShadows=[];
function foeShadow(x,y,boss){
 const slot=boss?1:0,r=boss?49:40;
 const pair=foeShadows[slot]??=[ellipsePath(0,0,r,10),ellipsePath(0,-1,r*.8,10*.72)];
 at(x,y);
 fillstroke(pair[0],'#24562d42');
 fillstroke(pair[1],'#163c2836');
 end();
}
// Shadow imps wear scavenged armour. Each has a separate walk and bite cycle.
function foeArt(e,tm,preview=false){
 let x=e.x,y=midY(e.row),ch=e.biting;
 const step=ch?0:walkPhase(e.stride),swing=ch?0:sin(e.stride),
   chew=ch?.5+.5*cos(e.bite*9.52):0,blink=!(e.freeze>0)&&cos(tm*2+e.seed)>.993;
 const type=e.t,armour=e.hp>120?type:0,boss=type===4||foeStats[type].rank==='final',rage=isEnraged(e),dashing=isDashing(e)&&!ch&&!(e.freeze>0);
 const cold=e.slow>0||e.freeze>0;
 foeShadow(x,y+40,boss);
 if(dashing){
  for(let i=0;i<3;i++){
   let tail=x+50+11*sin(20*tm+i*4),dy=y+17*i-18;
   line(x+23,dy,tail+12,dy,'#397da9',5);
   line(x+23,dy,tail+12,dy,'#daffff',2.5)
  }
 }
 if(rage||boss)disk(x,y,64,glow(x,y,64,type===10?'#9055ff':'#ffa535','#ff3f1b00'));
 if(e.haste>0){
  at(x+30,y+28,1);path('M0 -6 L-7 0 L0 6 M11 -6 L4 0 L11 6',null,'#fff09b',4);end();
 }
 // Lose the cone or bucket on the same hit as the original armour.
 const pose=type===1||type===2?armour:type,image=unitImage(foeIllustrations[pose]);
 if(image){
  walkingSprite(image,pose,e,x,y,boss?1.13:type===3?.92:1,step,swing,chew,dashing);
 }else vectorFoe(e,tm,x,y,type,armour,boss,rage,cold,dashing,step,swing,chew,blink);
 if(e.flash>0){at(x,y);fade(e.flash*3.5);disk(0,0,42,glow(0,0,42,'#fff','#fff9ce00'));end()}
 if(cold){
  at(x+32,y+16,.85,tm*.48);
  // Three diameters share their centre. Stroke each colour in one pass.
  const spokes=iceSpokes??=new Path2D('M-11 0H11 M-5.5 -9.52628L5.5 9.52628 M-5.5 9.52628L5.5 -9.52628');
  fillstroke(spokes,null,'#1973b4',5);
  fillstroke(spokes,null,'#e4ffff',3);
  end()
 }
 if(e.ward>0||e.freeze>0)disk(x,y,48,'#b4edf839',e.freeze>0?'#c5fcff':'#ffcf68',3);
 if(e.mark>0)star(x-30,y-25,13,'#ff4266',tm);
 if(!preview&&(e.hp<e.maxHp||foeStats[type].rank))bar(x,y+49,e.hp/e.maxHp,true)
}
function drawFoes(){
 for(const e of game.foes)if(e.hp>0)foeArt(e,ambient);
 // Keep the warning above crossing enemies but below sunlight and the HUD.
 if(typeof foeSkillFX!=='undefined')return foeSkillFX.warnings(game.foes);
 for(const e of game.foes)if(e.hp>0&&e.tell)drawFoeTell(e);
}
// Only the rolling wheels and body move. Keep one still at the current scale.
let parkedCart;
function drawParkedCart(x,y){
 if(!parkedCart){
  const tile=document.createElement('canvas'),size=Math.ceil(96*max(1,scale));
  tile.width=tile.height=size;
  const main=c;
  c=tile.getContext('2d');c.lineJoin=c.lineCap='round';
  c.setTransform(size/96,0,0,size/96,size/2,size/2);
  cartArt(0,0,false,0);
  c=main;parkedCart=tile;
 }
 c.drawImage(parkedCart,x-48,y-48,96,96);
}
function drawCarts(){
 for(const a of game.carts)if(a.state!=='gone'){
  let y=midY(a.row)+9;
  shadow(a.x,y+30,37,8);
  if(a.state==='parked')drawParkedCart(a.x,y);
  else cartArt(a.x,y,true,ambient+a.row);
 }
}

function isDashing(e){return e.slow<=0&&(e.t===3&&e.cycle>=2.8||foeStats[e.t].trait==='dash'&&e.cycle>=4)}
function isEnraged(e){return e.t===4&&e.hp<=e.maxHp/2&&!(e.fury>0)}
function spawn(row,t,x=foeEntryX){
 const {hp,speed}=foeStats[t];
 let e={t,row,x,hp,maxHp:hp,speed,slow:0,haste:0,skillTime:t===5?3:t===6?2:4,flash:0,bite:0,biting:false,cycle:0,seed:Math.random()*6,stride:Math.random()*TAU};
 game.foes.push(e);return e
}
function battleInit(){
 game.kills=0;game.used=0;game.waveSerial=0;
 game.carts=Array.from({length:5},(_,row)=>({row,x:L-52,state:'parked'}));
}
function hurt(e,n){
 if(e.hp<=0)return;
 const wasHigh=e.hp>e.maxHp/2;
 e.hp=max(0,e.hp-(e.mark>0?Math.round(n*1.5):n));e.flash=.105;
 if((e.t===9||e.t===4)&&e.hp&&wasHigh&&e.hp<=e.maxHp/2&&!e.triggered){
   e.triggered=true;
   e.fury=foeSigns[e.t].lead;
   if(e.t===9)note('烬羽王蓄力！保护各排前方',1.6);
 }
 if(!e.hp){
   game.kills++;sound('fall');burst(e.x,midY(e.row),'#875ea9',13,1.4);effect('spark',e.x,midY(e.row),.5,{vx:-12,vy:-70,r:11,fill:'#e9b3ff'})
 }
}
function blast(p){
 sound('blast');effect('boom',p.x,p.y,.53);burst(p.x,p.y,'#ff6d25',24,2.6);
 for(const e of game.foes)if(abs(e.row-p.row)<=1&&abs(e.x-p.x)<=CW*1.5)hurt(e,900)
}
function hitShot(b,target){
 const armour=target.t===7&&target.hp>target.maxHp/2;
 foeDefense(target,b);
 // At bite range a shot can be launched and removed before the first paint.
 // Leave a contact mark even then, independent of the small random sparks.
 effect('seedHit',b.x,b.y,.42,{color:seeds[b.t].color||(b.ice?'#38cfff':b.t===7?'#ff792b':b.t===5||b.t===11?'#b486ff':'#a8eb38')});
 const {trait,power,damage}=seeds[b.t],enemy=foeStats[target.t];
 const resist=enemy.trait==='shell'?enemy.power:0;
 hurt(target,max(1,Math.round(((b.damage??damage)-resist)*(armour?.6:1)*(target.ward>0?.5:1))));
 if(b.ice)target.slow=max(target.slow,power||2.6);
 if(trait==='push')pushFoe(target,power);
 if(trait==='burn')ignite(target,power);
 if(trait==='splash')splashSeed(b,target);
 if(b.t===7){
  effect('flame',target.x,b.y,.42);
  for(const e of game.foes)if(e!==target&&e.row===b.row&&abs(e.x-target.x)<=CW)hurt(e,18);
 }
 if(b.t===11){
  const distance=e=>hypot(e.x-target.x,(e.row-target.row)*CH);
  const nearby=game.foes.filter(e=>e!==target&&e.hp>0&&distance(e)<=2*CW);
  for(const e of nearby.sort((a,b)=>distance(a)-distance(b)).slice(0,2)){
   effect('bolt',target.x,b.y,.28,{dx:e.x-target.x,dy:midY(e.row)-b.y});hurt(e,32);
  }
 }
}
// In roster order. The seal marks the actual threat, the smaller crest
// identifies its caster. Lead times are measured on the combat clock.
const foeGlyphs={
 fang:'M-12 -7H12L7 9L2 -1H-2L-7 9Z',
 cone:'M-10 8L-2 -11H2L10 8Z M-6 0H6 M-12 10H12',
 steel:'M-8 8L-10 -7Q0 -11 10 -7L8 8Z M-12 9H12 M-5 -4L-4 2',
 dash:'M-4 -10L-13 0L-4 10H2L-6 0L2 -10Z M6 -9L0 0L6 9H12L6 0L12 -9Z',
 rage:'M-12 -7L-5 -2L0 -12L5 -2L12 -7L9 8H-9Z',
 drum:'M-10 -4Q0 -9 10 -4V6Q0 11 -10 6Z M-10 -4Q0 0 10 -4 M-6 -10L2 -4',
 mend:'M-4 -11H4V-4H11V4H4V11H-4V4H-11V-4H-4Z',
 shell:'M-10 6V-1Q-8 -11 0 -10Q8 -11 10 -1V6Z M-5 6V-3L0 -9L5 -3V6',
 cold:'M-3 -11H3V-5L9 -8L12 -3L6 0L12 3L9 8L3 5V11H-3V5L-9 8L-12 3L-6 0L-12 -3L-9 -8L-3 -5Z',
 fire:'M0 -13Q8 -9 6 -1L10 -5Q14 11 0 11Q-13 10 -9 -5L-5 -1Z',
 horn:'M-12 6L-7 0L1 0L10 -10V9L1 4H-5L-8 8Z',
 jump:'M-11 7Q-6 -16 8 -6L11 -11L12 2L0 -2L5 -4Q-3 -8 -7 10Z',
 rally:'M-10 -10H-6V-8Q-3 -12 3 -9L10 -10L8 2L1 4L-6 1V11H-10Z',
 wave:'M-12 7Q-7 -12 7 -9Q12 -7 10 -1Q2 -5 4 1Q6 6 12 3L9 9Z',
 thorn:'M-12 -8H11L5 8L2 -3H-2L-8 11Z M-1 4L3 10L-3 10Z',
 eclipse:'M3 -11Q-13 -1 3 8L10 5Q4 16 -8 8Q-18 -5 3 -11Z',
 gust:'M-11 -5H4Q6 -12 10 -7Q11 -1 5 -1H-11Z M-7 3H4Q9 4 6 9Q2 12 1 7H-7Z',
 ward:'M0 -11L10 -7V1Q8 8 0 12Q-8 8 -10 1V-7Z M0 -8V8',
 bite:'M-10 -10H10L13 0L8 9H-9L-12 0Z M-9 -3L-4 3L0 -3L5 3L10 -3',
 nova:'M0 -13L4 -5L11 -7L8 -1L13 4L5 5L4 12L0 8L-7 11L-6 4L-13 2L-7 -3L-9 -9L-3 -6Z'
};
const foeSigns=[
 ['fang',.23,'#ff915f'],['cone',.22,'#ff8b31'],['steel',.28,'#88d8ff'],
 ['dash',.48,'#3bc8ff'],['rage',.5,'#ff484a'],['drum',.56,'#ffad32'],
 ['mend',.38,'#73ee78'],['shell',.26,'#ffa74b'],['cold',.31,'#75eeff'],
 ['fire',.9,'#ff6734'],['horn',.94,'#bf7aff'],
 ['shell',.19],['mend',.47],['jump',.52],['rally',.63],['wave',.89],
 ['jump',.4],['thorn',.17],['rally',.42],['shell',.3],['eclipse',.86],
 ['dash',.36],['gust',.57],['mend',.53],['jump',.68],['mend',.84],
 ['cold',.24],['dash',.43],['ward',.59],['bite',.22],['gust',.91],
 ['shell',.25],['rally',.48],['thorn',.2],['ward',.63],['ward',.87],
 ['bite',.18],['gust',.51],['shell',.29],['wave',.74],['wave',.96],
 ['mend',.41],['mend',.61],['thorn',.23],['eclipse',.67],['rally',.78],
 ['dash',.55],['ward',.71],['gust',.76],['nova',1.08]
].map(([kind,lead,color],t)=>({
 kind,lead,color:color||foeStats[t].color,glyph:foeGlyphs[kind],
 // Five crest silhouettes identify the enemy's place in its expedition.
 crest:['M-7 0L0 -6L7 0Z','M-6 0Q0 -10 6 0Z','M-8 -5L0 -1L8 -5L5 1H-5Z',
  'M-9 1L-5 -5L0 -2L5 -5L9 1Z','M-10 -5L-4 -2L0 -8L4 -2L10 -5L7 1H-7Z'][foeStats[t].shape??t%5],
 melee:kind==='fang'||kind==='thorn'||kind==='bite',
 passive:['cone','steel','shell','cold'].includes(kind)
}));
function drawFoeTell(e){
 if(typeof foeSkillFX!=='undefined')return foeSkillFX.tell(e);
 const {kind,color,glyph,crest}=foeSigns[e.t];
 const y=midY(e.row),q=e.tell.q;
 const still=typeof reducedGardenMotion!=='undefined'&&reducedGardenMotion.matches;
 const ink='#431d40',rim=e.freeze>0?'#bde7ff':e.tell.released?'#fffcbb':color;
 const x=clamp(e.x-32,L+19,R-19);
 if(kind==='fire'||kind==='wave'||kind==='nova'){
  // Mark the actual front line. This follows digging and new blockers.
  for(const p of foeFronts(e))if(p){
   at(p.x,p.y+28);
   oval(0,0,39,11,'#fc3c222e',rim,3);
   for(const i of [-1,1]){
    at(i*(45-9*q),-17,1,i*PI/2);
    path('M-7 -6L0 3L7 -6V1L0 9L-7 1Z',rim,ink,2);
    end();
   }
   end();
  }
 }else if(kind==='dash'||kind==='jump'){
  const stop=max(L+8,kind==='jump'?jumpLanding(e):e.x-96);
  if(stop<e.x-18){
   line(e.x-8,y+31,stop,y+31,ink,7);line(e.x-8,y+31,stop,y+31,rim,3);
   at(stop,y+31);path('M0 -6L-8 0L0 6Z',rim,ink,2);end();
  }
 }
 // The top of the crest must stay clear of the preceding row's health.
 at(x,y-29,still?1:.85+.14*q+.05*sin(q*PI*4));
 disk(0,0,17,ink,rim,3);
 path(glyph,rim,'#fffceb',1.15);
 at(0,-16);path(crest,color,ink,1.5);end();
 box(-14,17,28,5,2,ink);
 if(q>.01)box(-13,18,26*q,3,1,rim);
 end();
}
function drawFoeStrike(f,q){
 if(typeof foeSkillFX!=='undefined')return foeSkillFX.strike(f,q);
 const {kind,glyph,color,crest}=foeSigns[f.t];
 const still=typeof reducedGardenMotion!=='undefined'&&reducedGardenMotion.matches;
 const u=still?.45:q,ink='#531d43',r=10+25*u;
 if(f.bite){
  for(let i=-1;i<=1;i++){
   const x=i*11;
   line(x+8,-15+u*13,x-5,5+u*13,ink,6);
   line(x+8,-15+u*13,x-5,5+u*13,color,3);
  }
  return;
 }
 if(f.distance){
  for(let i=0;i<5;i++){
   const t=(i+u)/5;
   disk(-t*f.distance,-26*sin(t*PI),5-2*t,color,'#fffeec',1.5);
  }
  return;
 }
 if(f.ground){
  oval(0,18,r*1.3,r*.39,color+'44',color,3);
  for(let i=-1;i<=1;i++){
   const x=i*20,h=(i?33:51)*(1-u);
   at(x,20-h,.91-u*.28,i*.34);
   path(glyph,color,'#fff2dd',2.5);end();
  }
  return;
 }
 if(kind==='ward'&&foeStats[f.t].rank==='final'){
  // The ruler protects all five lanes. Open five facets across a dome;
  // the captain's one-lane barrier below stays a single upright shield.
  const spread=25+19*u;
  oval(0,-2,spread,spread*.8,null,ink,6);
  oval(0,-2,spread,spread*.8,null,color,3);
  for(let i=-2;i<=2;i++){
   const a=i*PI/5;
   at(spread*sin(a),-2-spread*.8*cos(a),1-.23*u,a);
   path('M0 -11L7 0L0 9L-7 0Z',color,'#fff8dd',2);
   path('M0 -8L4 0L0 6Z','#fff8dd');
   end();
  }
 }else if(kind==='shell'||kind==='ward'||kind==='cone'||kind==='steel'||kind==='cold'){
  at(-19-6*u,0,1+u*.2);
  path('M7 -33L-14 -20V8L1 29',null,ink,9);
  path('M7 -33L-14 -20V8L1 29',null,color,6);
  end();
 }else if(kind==='dash'||kind==='jump'||kind==='gust'){
  for(let i=-1;i<=1;i++){
   const n=-22-31*u+i*6;
   line(n,i*13,n+45,i*13,color,4);
   star(n,i*13,9,'#ffffea',PI/2);
  }
 }else{
  oval(0,6,r+11,r*.68,null,color,4);
  const n=3+(foeStats[f.t].shape??f.t%5);
  for(let j=0;j<n;j++){
   const a=TAU*j/n+u;
   at((r+12)*cos(a),6+r*.72*sin(a),.85,a+PI/2);
   path(crest,color,'#fffce7',1.5);end();
  }
 }
 at(-23,-19-13*u,1.24-.35*u);
 path(glyph,color,ink,3);path(glyph,color,'#fff8dd',1);
 end();
}
function foeTell(e,left){
 const lead=foeSigns[e.t].lead;
 if(left>lead+1e-8){e.tell=null;return}
 if(!e.tell){
  e.tell={q:0,released:false};
  sound('foe:'+e.t+':charge');
 }
 e.tell.q=clamp(1-left/lead,0,1);
 if(!e.tell.released&&left<=min(.14,lead*.34)){
  e.tell.released=true;
  sound('foe:'+e.t+':release');
 }
}
function foeResolve(e){
 if(!e.tell?.released)sound('foe:'+e.t+':release');
 sound('foe:'+e.t+':hit');
 e.tell=null;
 effect('foeStrike',e.x,midY(e.row),.38,{t:e.t,color:foeSigns[e.t].color});
}
function canBrace(e,b){
 if(e.t===1||e.t===2)return e.hp>120;
 if(e.t===7)return e.hp>e.maxHp/2;
 return foeSigns[e.t].kind!=='cold'||b.ice;
}
function foeDefense(e,b){
 if(!foeSigns[e.t].passive||!canBrace(e,b)||e.brace>0||e.freeze>0)return;
 foeResolve(e);
 e.brace=.38;
}
// A sideways shot joins its new lane along a fixed diagonal. Test both
// the defender and any intervening bodies against that same segment.
function scatterArrival(b,e){
 const left=b.travel-b.age,end=b.origin+b.cross;
 const speed=e.biting||e.freeze>0?0:e.speed*(e.slow>0?.54:1);
 const dx=end-b.x+speed*left,dy=midY(b.row)-2-b.y;
 const contact=seedContact(b.x,b.y,dx,dy,e);
 if(contact<=1)return left*contact;
 const beyond=e.x-speed*left-end;
 return beyond<0?Infinity:left+max(0,beyond-34)/(465+speed);
}
// Recheck the current lane every tick. A seeker can change its target,
// but the front body still absorbs its single hit until that happens.
function screenedShot(e,b){
 let budget=b.hits?(seeds[b.t].power||3)-b.hits.length:1;
 let before=true;
 for(const front of game.foes){
  // flySeed breaks an exact tie by retaining the first enemy in the list.
  if(front===e){before=false;continue}
  if(front.hp<=0||front.row!==e.row||front.x>e.x||front.x===e.x&&!before||
     front.x+34<b.x||b.hits?.includes(front))continue;
  if(b.age<b.travel&&scatterArrival(b,front)===Infinity)continue;
  if(!--budget)return true;
 }
 return false;
}
function braceStep(e,dt){
 // Passive resistances don't delay a shot. Read the approaching projectile
 // for the windup and only play contact on the real collision in hitShot.
 if(e.brace>0){e.brace=cooldownStep(e.brace,dt);return}
 let left=Infinity;
 for(const b of game.shots){
  if(b.row!==e.row||!b.landing&&b.x>e.x+34||b.dead||b.hits?.includes(e)||!canBrace(e,b))continue;
  const time=b.landing!=null
   ?b.landing+(b.wait||0)-b.age
   :b.travel&&b.age<b.travel
   ?scatterArrival(b,e)
   :b.flight==='seek'
   ?(hypot(e.x-b.x,midY(e.row)-2-b.y)-34)/(485+e.speed)
   :(e.x-34-b.x)/(465+e.speed);
  if(time<left&&time<=foeSigns[e.t].lead+1e-8&&
     (b.landing?groundContact(b,time)===e:!screenedShot(e,b)))left=time;
 }
 foeTell(e,left);
}
function foeSkill(e,dt){
 const sign=foeSigns[e.t];
 if(sign.passive)return braceStep(e,dt);
 if(sign.melee||sign.kind==='dash')return;
 if(e.t===4||e.t===9){
  if(!(e.fury>0))return;
  foeTell(e,e.fury);
  e.fury=cooldownStep(e.fury,dt);
  if(e.fury)return;
  if(e.t===4||strikeFronts(e,100))foeResolve(e);
  else e.tell=null;
  return;
 }
 const suppressed=e.slow>0&&(sign.kind==='jump'||sign.kind==='mend');
 if(suppressed||sign.kind==='jump'&&e.biting||e.t===6&&e.hp>=e.maxHp)e.tell=null;
 else foeTell(e,e.skillTime);
 if(e.t>=11)return visitorStep(e,dt);
 const king=e.t===10;
 if(!foeSkillDue(e,dt,king?12:e.t===6?2:7))return;
 if(e.t===6){
  const amount=min(16,e.maxHp-e.hp);
  if(e.slow<=0&&amount>0){e.hp+=amount;effect('heal',e.x,midY(e.row),.65,{amount});foeResolve(e)}
  return;
 }
 for(const ally of game.foes)if(ally.hp>0&&(king||ally.row===e.row)){
  ally.haste=max(ally.haste,king?6:3);
 }
 foeResolve(e);
 if(king)note('永夜号角！全场僵灵加速 6 秒',2.5);
}
function splashSeed(b,target){
 const x=b.aim??target.x,{power,color}=seeds[b.t];
 effect('splash',x,b.y,.32,{color});
 for(const e of game.foes)if(e!==target&&e.hp>0&&e.row===b.row&&abs(e.x-x)<=CW)hurt(e,power);
}
// During a windup predict which body will take the direct hit. On impact
// use the actual positions, even if a jump or knockback changed the target.
function groundContact(b,left=0){
 let direct=null,nearest=34;
 for(const e of game.foes){
  if(e.hp<=0||e.row!==b.row)continue;
  const travel=left&&!e.biting&&!(e.freeze>0)?e.speed*left*(e.slow>0?.54:1):0;
  const d=abs(e.x-travel-b.aim);
  // Keep spawn order on ties just like traceSeed, including the rim.
  if(d<nearest||!direct&&d===nearest){direct=e;nearest=d}
 }
 return direct;
}
function groundShot(b){
 const u=min(1,b.age/b.landing);
 b.x=mix(b.origin,b.aim,u);
 b.y=midY(b.row)-2-4*b.lift*u*(1-u);
 b.angle=Math.atan2(4*b.lift*(2*u-1),b.aim-b.origin);
 if(b.age+1e-8<b.landing+b.wait)return;
 const direct=groundContact(b);
 if(direct)hitShot(b,direct);
 else if(seeds[b.t].trait==='splash')splashSeed(b,null);
 burst(b.x,b.y,seeds[b.t].color,9,1.1);
 sound(b.wait?'blast':'hit');b.dead=true;
}
function steerSeed(b,dt){
 // Reacquire after a kill or a knockback. Prefer the original lane,
 // then try either adjacent lane without snapping to the new heading.
 let target=firstInLane(b.launchRow,b.x);
 if(!target){
  const up=firstInLane(b.launchRow-1,b.x),down=firstInLane(b.launchRow+1,b.x);
  target=!down||up&&up.x<down.x?up:down;
 }
 if(target){
  b.row=target.row;
  const wanted=Math.atan2(midY(target.row)-2-b.y,target.x-b.x);
  const diff=wanted-b.angle;
  b.angle+=clamp(Math.atan2(sin(diff),cos(diff)),-9*dt,9*dt);
 }
}
// First contact of a segment with the enemy's body. Testing both axes
// prevents a diagonal shot hitting a lane while still over its neighbour.
function seedContact(x,y,dx,dy,e){
 const rx=e.x-x,ry=midY(e.row)-2-y;
 const outside=rx*rx+ry*ry-34*34;
 if(outside<=0)return 0;
 const length2=dx*dx+dy*dy,along=rx*dx+ry*dy;
 if(along<=0||!length2)return Infinity;
 const d=along*along-length2*outside;
 return d<0?Infinity:(along-Math.sqrt(d))/length2;
}
function flySeed(b,dt){
 if(b.dead)return;
 const previous=b.age;
 b.age+=dt;
 if(b.landing)return groundShot(b);
 let nx=b.x+465*dt,ny=b.y;
 if(b.travel){
  // The last diagonal and first horizontal segments can share a tick.
  // A chord between their endpoints cuts the corner used by scatterArrival.
  if(previous<b.travel){
   const u=min(1,b.age/b.travel);
   nx=b.origin+b.cross*u;
   ny=mix(b.sourceY,midY(b.row)-2,u);
   b.angle=Math.atan2(ny-b.y,nx-b.x);
   traceSeed(b,nx,ny);
   if(b.dead||b.age<=b.travel)return;
   nx+=465*(b.age-b.travel);
  }
  b.angle=0;
 }else if(b.flight==='seek'){
  // Sweep up to the lifetime or garden boundary, even on the last tick.
  // Dropping the whole segment can skip a contact just before expiry.
  dt=min(dt,3-previous);
  if(dt<=0){b.dead=true;return}
  steerSeed(b,dt);
  nx=b.x+485*dt*cos(b.angle);ny=b.y+485*dt*sin(b.angle);
  let end=1;
  if(nx<L)end=min(end,(L-b.x)/(nx-b.x));
  if(ny<T+10)end=min(end,(T+10-b.y)/(ny-b.y));
  if(ny>B-10)end=min(end,(B-10-b.y)/(ny-b.y));
  if(end<1||b.age>=3-1e-8){
   if(end>0)traceSeed(b,mix(b.x,nx,end),mix(b.y,ny,end));
   b.dead=true;return;
  }
 }
 traceSeed(b,nx,ny);
}
function traceSeed(b,nx,ny){
 const x=b.x,y=b.y,dx=nx-x,dy=ny-y;
 const left=min(x,nx)-34,right=max(x,nx)+34,seeking=b.flight==='seek';
 do{
  let target=null,first=Infinity;
  for(const e of game.foes){
   if(e.hp<=0||!seeking&&e.row!==b.row||e.x<left||e.x>right||b.hits?.includes(e))continue;
   const t=seedContact(x,y,dx,dy,e);
   if(t<=1&&(t<first||t===first&&e.x<target.x)){target=e;first=t}
  }
  if(!target)break;
  b.x=x+dx*first;b.y=y+dy*first;
  hitShot(b,target);
  sound('hit');burst(b.x,b.y,b.hits?'#cb8dff':b.ice?'#80eeff':'#b5ff53',5,.7);
  b.dead=!b.hits||b.hits.push(target)>=(seeds[b.t].power||3);
 }while(!b.dead);
 if(!b.dead){b.x=nx;b.y=ny}
}
function battleStep(dt){
 for(const b of game.shots)flySeed(b,dt);
 game.shots=game.shots.filter(b=>!b.dead&&b.x<R+96);
 for(const e of game.foes){
   if(e.hp<=0)continue;
   foeStatuses(e,dt);e.flash=max(0,e.flash-dt);
 }
 for(const e of game.foes)if(e.hp>0&&!(e.freeze>0))foeSkill(e,dt);
 for(const e of game.foes){
   if(e.hp<=0)continue;
   if(e.freeze>0)continue;
   const enemy=foeStats[e.t];
   const sign=foeSigns[e.t];
   if(sign.kind==='dash'){
    const left=(e.t===3?2.8:4)-e.cycle;
    if(left>0&&e.slow<=0&&!e.biting)foeTell(e,left);
    else e.tell=null;
    e.cycle=(e.cycle+dt)%(e.t===3?4:5);
    if(e.tell&&isDashing(e))foeResolve(e);
   }
   let food=null;
   for(const p of game.plants)if(blocksLane(p,e)&&e.x-p.x<=biteReach&&(!food||p.x>food.x))food=p;
   if(food){
    // Reacquiring a plant after knockback must not shorten the bite cooldown.
    if(!e.biting)e.bite=max(e.bite,.23);
    if(sign.melee)foeTell(e,e.bite);
    else if(!e.snap&&e.bite<=.18){
     e.snap=true;sound('bite:'+e.t+':charge');
    }
    e.biting=true;e.bite-=dt;
    if(e.bite<=0){
     e.bite+=.66;const stats=seeds[food.t];
     if(sign.melee)foeResolve(e);
     else sound('bite:'+e.t+':hit');
     e.snap=false;
     effect('foeStrike',food.x+14,food.y,.25,{t:e.t,bite:true});
     damagePlant(food,(isEnraged(e)?72:bitePower(e.t))-(stats.trait==='guard'?stats.power:0));
     if(enemy.trait==='thorn')e.hp=min(e.maxHp,e.hp+enemy.power);
     if(stats.trait==='thorns'||food.t===8){
      hurt(e,food.t===8?28:stats.power);
      effect('counter',e.x,food.y,.5,{dx:food.x+19-e.x,color:'#ffad29'});
     }else if(stats.trait==='guard'||food.t===3){
      effect('guard',food.x+22,food.y,.5);
     }
     burst(food.x+14,food.y,food.t===3?'#f6c852':'#80cc27',food.hp?3:12,food.hp?.45:1)
    }
   }else{
    e.biting=false;e.snap=false;
    if(sign.melee)e.tell=null;
    if(e.bite>0)e.bite=max(0,e.bite-dt);
    const v=(e.slow>0?(e.t===8?.82:enemy.trait==='cold'?enemy.power/100:.54):1)*(e.haste>0?1.4:1)*(isDashing(e)?(enemy.power||1.85):isEnraged(e)?1.5:1);
    const distance=e.speed*dt*v;
    e.stride+=distance*TAU/strideLength;e.x-=distance;
   }
 }
 // Resolve the whole frame under the effects present at its start, including
 // the final protected bite and all lanes of a boss attack. Frozen enemies
 // skip their actions above but must still advance these clocks.
 for(const e of game.foes){
   if(e.freeze>0)e.freeze=cooldownStep(e.freeze,dt);
   if(e.mark>0)e.mark=cooldownStep(e.mark,dt);
   if(e.slow>0)e.slow=cooldownStep(e.slow,dt);
   if(e.haste>0)e.haste=cooldownStep(e.haste,dt);
 }
 for(const p of game.plants)if(p.shield>0)p.shield=cooldownStep(p.shield,dt);
 game.plants=game.plants.filter(stillPlanted);
 for(const a of game.carts){
   const intruder=game.foes.some(e=>e.hp>0&&e.row===a.row&&e.x<=L-5);
   if(intruder&&a.state==='parked'){a.state='moving';game.used++;sound('cart')}
   if(a.state==='moving'){
     a.x+=620*dt;
     for(const e of game.foes)if(e.row===a.row&&e.hp>0&&e.x<=a.x+60)hurt(e,9999);
     if(a.x>R+140)a.state='gone'
   }else if(intruder){
     finishGame(false);return
   }
 }
 game.foes=game.foes.filter(e=>e.hp>0)
}

