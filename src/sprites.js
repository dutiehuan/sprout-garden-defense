// Illustrations share the same local coordinates on the lawn, seed packets and field guide.
let petalHighlights,cultivarParts;
// The caller isolates the flower's pen. Keep the gradient in petal-local
// coordinates and preserve fill/stroke order where the petals overlap.
function bloomPetals(fill,ink,angle){
 const petal=shape('M0 1 Q-30 -35 0 -47 Q30 -33 0 1Z');
 c.fillStyle=fill;c.strokeStyle=ink;c.lineWidth=2.6;
 petalRing(9,()=>{c.fill(petal);c.stroke(petal)},angle);
}
// The nine highlights lie outside the overlap between petals. Rotate their
// shared path with the ring, keeping each underlying gradient petal-local.
function bloomHighlights(angle){
 if(!petalHighlights){
  const glint=ellipsePath(0,-34,4,7);
  petalHighlights=new Path2D();
  for(let i=0;i<9;i++){
   const a=cos(i*TAU/9),b=sin(i*TAU/9);
   petalHighlights.addPath(glint,{a,b,c:-b,d:a});
  }
 }
 c.save();c.rotate(angle);
 fillstroke(petalHighlights,'#ffffff70');
 c.restore();
}
// These contours are local to the face or the projectile. The canvas still
// supplies the current sway, kick and scale for every plant and seed packet.
function makeCultivarParts(){
 const cheeks=ellipsePath(-15,4,4,2.5);
 cheeks.addPath(ellipsePath(15,4,4,2.5));
 return {face:ellipsePath(0,0,25,21),cheeks,orb:ellipsePath(0,0,13,13)};
}
function cultivarArt(t,tm,bob,blink,kick){
 const seed=seeds[t],{shape,color}=seed,ink='#493149';
 at(-kick*5,bob*2-2*kick,1,.035*bob);
 const fill=grad(-36,69,'#fffac7',color,color,'#683950');
 if(t>=50){
  for(let i=0;i<8;i++)star(cos(tm*.55+i*PI/4)*43,sin(tm*.55+i*PI/4)*41,6+2*sin(tm+i),'#fff6a3',tm);
  at(0,-37,1,.07*bob);
  path('M-25 5L-29 -12L-11 -5L0 -19L11 -5L29 -12L25 5Z','#ffc642',ink,2.4);
  disk(0,-6,6,color,'#fff9bc',2);end();
 }
 if(shape==='pearl'){
  for(let i=-3;i<=3;i++){
   at(0,20,1,i*.44);
   oval(0,-31,13,32,fill,ink,2.5);line(0,-50,0,-18,'#f4ffff',2.5);end();
  }
  disk(0,8,27,grad(-19,54,'#ffffff','#d6f6ff',color),ink,3);
 }else if(shape==='cactus'){
  for(const d of [-1,1]){
   at(d*22,8,d,0,1);path('M-7 10H14Q24 10 24 -4V-24Q16 -38 9 -23V-8H-7Z',fill,ink,3);end();
  }
  box(-26,-35,52,72,23,fill,ink,3);
  for(let j=-1;j<=1;j++)for(const y of [-22,23])star(j*15,y,6,'#fffbd2');
 }else if(shape==='reed'){
  for(let i=-1;i<=1;i++){
   at(i*22,i?0:-9,1,i*.21);
   box(-10,-35,20,72,10,fill,ink,3);
   for(const y of [-30,-7,16])box(-12,y,24,6,3,'#e3f083',ink,2);
   leaf(0,-29,.52,i*.8+.4);end();
  }
 }else if(shape==='berry'){
  for(const [x,y] of [[0,-25],[-22,-12],[21,-8],[-16,15],[15,14],[0,23]]){
   disk(x,y,17,fill,ink,3);oval(x-6,y-7,5,3,'#fff6cf');
  }
  leaf(0,-38,.6,-1.1);leaf(0,-37,.73,.87);
 }else if(shape==='bloom'){
  bloomPetals(fill,ink,tm*.17);
  bloomHighlights(tm*.17);
 }else if(shape==='cap'){
  box(-23,-16,46,53,17,'#ffefbc',ink,3);
  path('M-45 -1 Q-41 -37 -6 -47 Q27 -54 45 -1 Q26 11 0 3 Q-20 12 -45 -1Z',fill,ink,3);
  for(const [x,y,r] of [[-17,-29,9],[5,-15,6],[23,-21,8],[-32,-9,4]])disk(x,y,r,'#fff8ce');
 }else if(shape==='pine'){
  for(let j=0;j<3;j++){
   at(0,12-j*20,1-j*.17);
   path('M-42 11 Q-12 -12 0 -41 Q14 -12 42 11 Q22 19 12 10 Q0 23 -12 10 Q-24 19 -42 11Z',fill,ink,3);end();
  }
  star(0,-48,12,'#ffd444',.24);star(0,-48,7);
 }else if(shape==='herb'){
  for(let j=-2;j<=2;j++){
   at(0,28,1,j*.62+bob*.06);
   path('M0 3 Q-27 -29 0 -74 Q26 -26 0 3Z',fill,ink,3);
   path('M0 -12 L0 -58 M-9 -47 L0 -40 L9 -47',null,'#ffffb5',2.5);end();
  }
 }else if(shape==='gourd'){
  box(-8,-46,16,23,6,'#769949',ink,3);leaf(3,-37,.6,1.25);
  for(const x of [-22,22,0])oval(x,3,21,33,fill,ink,3);
 }else if(shape==='bulb'){
  for(let i=-1;i<=1;i++)leaf(0,-24,.85,i*.77,color,'#3e9552');
  path('M-33 15 Q-38 -5 -17 -18 L0 -41 L14 -19 Q50 4 25 28 Q-8 48 -33 15Z',fill,ink,3);
  path('M-23 6 Q-24 -6 -11 -12',null,'#ffffce',4);
 }else{
  line(0,-28,8,-49,ink,6);leaf(6,-41,.74,-1.2);
  path('M0 -27 C-53 -47 -42 35 -10 35 Q-4 35 0 32 C30 47 54 -42 0 -27Z',fill,ink,3.2);
  oval(-21,-13,8,4,'#fff9c5',null,0,-.7);
 }
 cultivarFace(seed,tm,blink,kick,ink);
 end();
}
function cultivarFace({shape,color,shot},tm,blink,kick,ink){
 const parts=cultivarParts??=makeCultivarParts();
 const y=shape==='cap'?17:shape==='bulb'||shape==='pearl'?8:4;
 at(0,y);
 if(['herb','berry','bloom','reed','pine','gourd'].includes(shape))
  fillstroke(parts.face,grad(-20,42,'#fffdd6','#ffdc79','#eb9340'),ink,2.8);
 eyes(0,-3,.92,blink,shot>1.5);
 path('M-5 6 Q0 12 6 5',null,ink,2.4);
 fillstroke(parts.cheeks,'#fa776c');
 end();
 if(shot){at(29+kick*3,19,.76);fillstroke(parts.orb,color,ink,3);star(0,0,10,'#fff9bd',tm*.7);end()}
}
function newSprout(t,tm,bob,blink,kick){
 if(t>=13)return cultivarArt(t,tm,bob,blink,kick);
 const ink=['#7a3022','#59361c','#795020','#174b45','#482263','#263462'][t-7];
 const light=seeds[t].tint;
 at(-4*kick,bob*2-3*kick,1,bob*.042-kick*.065);
 if(t===7){
  // A flame-shaped pepper holding a glowing ember.
  path('M-26 -9 Q-42 -29 -25 -42 Q-30 -28 -17 -26 Q-14 -43 2 -55 Q-1 -40 12 -33 Q27 -26 21 -4Z',grad(-52,47,'#ffeb55','#ff7626','#c4231d'),ink,3);
  path('M-16 -20 Q-17 -35 -6 -38 L-4 -25 L6 -32 L13 -17Z','#fff496');
  path('M-17 -21 C18 -34 42 -7 23 19 Q11 40 -30 33 Q-12 25 -25 8 Q-37 -7 -17 -21Z',grad(-23,59,'#ffae33','#ff4829','#af1f31'),ink,3.4);
  path('M-18 -12 Q-13 -19 1 -19',null,'#ffe998',4);
  eyes(1,0,1,blink,true);path('M-3 10 Q3 14 8 8',null,ink,2.5);
  at(29,14,1+kick*.32);
  disk(0,0,13,grad(-10,24,'#fff379','#ff681c'),ink,2.8);star(-2,-2,10,'#fffacf',tm);end();
 }else if(t===8){
  for(let i=0;i<12;i++){
   at(0,0,1,i*TAU/12);
   path('M-13 -24 L0 -48 L14 -24Z',grad(-48,23,'#ffffbd','#9ac833','#4b842b'),ink,3);end();
  }
  disk(0,0,36,grad(-36,72,'#eaff83','#89bb36','#397736'),ink,3.6);
  path('M-25 2 Q-25 -17 1 -25 Q31 -12 27 8 Q26 30 0 29 Q-27 29 -25 2Z',grad(-25,55,'#ffe8a7','#db8037','#aa5521'),ink,3);
  path('M-21 12 Q2 3 23 12 Q19 29 1 28 Q-17 29 -21 12Z','#ffdc8b',ink,2);
  eyes(1,1,1.2,blink,true);path('M-4 18 Q1 12 6 18',null,ink,2.4);
  leaf(-2,-25,.65,-.87,'#eeff71','#81b633');
 }else if(t===9){
  for(const d of [-1,1]){
   at(13*d,21,.93,d*.31);
   line(0,18,0,-59,ink,8);line(0,17,0,-59,'#ffc84d',3.8);
   for(let i=0;i<3;i++)for(const side of [-1,1]){
    at(6*side,-32-i*10,1,side*.8);
    oval(0,0,6.7,11,grad(-9,18,'#fffab0','#ffbe20','#e58611'),ink,2.2);
    line(-2,-5,-2,-1,'#fff9ce',2.7);end();
   }
   oval(0,-59,6,11,'#ffda37',ink,2.4);end();
  }
  oval(0,10,28,23,grad(-11,44,'#fffad6','#ffdf71','#ed991f'),ink,3);
  eyes(0,8,1,blink);path('M-5 15 Q0 22 5 15',null,ink,2.5);
  leaf(0,33,.89,-1.07);leaf(0,33,.91,1.06);
 }else if(t===10){
  line(-3,34,-4,-3,ink,11);line(-3,34,-4,-3,'#5cd385',5);
  at(-4,-7,1,bob*.21+kick*.95);
  for(let i=0;i<3;i++){
   at(0,0,1,i*TAU/3);
   path('M0 -8 C-16 -29 -2 -51 29 -42 C12 -33 28 -12 0 -8Z',grad(-45,35,'#e3ff8b','#58de8b','#0f988f'),ink,3.2);
   path('M3 -14 Q3 -31 17 -37',null,'#f8ffac',3);end();
  }end();
  disk(-4,-7,22,grad(-28,43,'#f4ffd6','#9bf8ce','#37ceab'),ink,3.2);
  eyes(-3,-9,.92,blink);oval(-2,0,3,4,ink);
  for(const dy of [-9,1,11])line(24,dy,40-abs(dy)*.6,dy,'#fffbdc',3);
 }else if(t===11){
  for(const d of [-1,1])for(let i=0;i<3;i++){
   at(0,24,1,d*(.4+i*.58));
   path('M0 4 Q-28 -13 0 -54 Q25 -28 0 4Z',grad(-53,53,'#fff8bf','#c187ff','#6840c8'),ink,3);
   path('M0 -39 L4 -14 L-3 -10Z','#ffebff');end();
  }
  disk(0,-5,25,grad(-30,48,'#fff9c9','#ffdf5b','#f1982b'),ink,3);
  eyes(1,-5,1,blink,true);path('M-3 3 Q2 9 8 3',null,ink,2.3);
  at(2,-34-3*bob,1,.1);
  path('M-2 -20 L13 -20 L4 -6 H15 L-9 17 L-5 2 H-16Z','#ffec37',ink,3);
  path('M1 -16 H7 L-3 -3Z','#fff9cd');end();
  star(-35,-23,7+2*bob,'#fff');star(36,-17,8-2*bob,'#fff');
 }else if(t===12){
  oval(0,12,25,25,grad(-9,45,'#fffdec','#bdeeff','#6c9adc'),ink,3.3);
  eyes(1,12,1,blink);path('M-4 19 Q1 24 6 19',null,ink,2.4);
  path('M-43 1 Q-32 -47 0 -45 Q32 -47 43 1 Q23 14 0 1 Q-23 14 -43 1Z',grad(-45,53,'#c1f7ff','#7199ee','#4942af'),ink,3.5);
  path('M-19 -31 A17 17 0 1 0 6 -10 Q-18 -9 -19 -31Z','#fff5a7',ink,2);
  star(12,-27,9,'#fffdf5',tm);star(27,-10,6,'#fff');star(-32,-7,4);
  oval(0,34,33,5,null,'#c6fbff',3);
 }
 end();
}

// The four emblem designs are fixed. Only the hat's parent transform moves.
const emblems=[];
function hatEmblem(n){
 if(!emblems[n]){
  const rays=new Path2D();
  for(let i=0;i<n;i++){
   const a=i*TAU/n;
   rays.moveTo(0,0);rays.lineTo(7*sin(a),-7*cos(a));
  }
  emblems[n]=rays;
 }
 fillstroke(emblems[n],null,'#fffbdc',2.6);
}
function spiritHat(t,step,low){
 const ink='#302247';
 at(0,-28,1,step*.045);
 if(t>=11){
  const {color,shape,world,rank}=foeStats[t];
  const fill=grad(-33,42,'#fffbc6',color,'#433568');
  if(rank==='final'){
   for(const d of [-1,1]){
    at(d*22,1,d,0,1);
    path('M-4 8 Q20 -8 18 -33 L30 -26 L24 -12 L34 -14 Q27 8 0 13Z',fill,ink,3);end();
   }
   path('M-32 4 L-35 -27 L-16 -15 L0 -35 L16 -15 L35 -27 L32 4Z','#ffd052',ink,3);
  }else if(rank){
   path('M-37 4 L-27 -22 L-10 -14 L0 -33 L12 -15 L26 -22 L36 4Z',fill,ink,3);
   for(const d of [-1,1])disk(29*d,-12,7,color,ink,2);
  }else if(shape===0){
   path('M-31 5 Q-35 -23 0 -30 Q35 -23 31 5Z',fill,ink,3);
   for(let i=-1;i<=1;i++)line(i*11,-8,i*16,-18,'#fff8cb',3);
  }else if(shape===1){
   path('M-28 0 Q-3 -44 29 -23 L18 -14 L30 1Z',fill,ink,3);
   disk(28,-23,7,'#ffe99b',ink,2);
  }else{
   path('M-34 0 L-29 -23 L-18 -17 L-12 -27 L0 -17 L15 -27 L25 -15 L33 -20 L32 1Z',fill,ink,3);
  }
  box(-35,-6,70,14,6,color,ink,2.8);
  at(0,-5,rank==='final'?1.22:.9);
  disk(0,0,13,'#ffe994',ink,2.4);disk(0,0,10,color);
  hatEmblem(3+world%4);end();
 }else if(t===5){
  path('M-30 2 Q-19 -32 12 -23 Q24 -22 30 4Z','#cf3552',ink,3);
  for(const d of [-1,1]){
   line(15*d,-7,24*d,-27,ink,7);line(15*d,-7,24*d,-27,'#f6b250',3);
   disk(24*d,-27,6,'#ffe27b',ink,2.4);
  }
  box(-35,-6,70,13,6,'#ffbe42',ink,3);
  for(let i=-2;i<=2;i++)disk(i*13,0,2.6,ink);
 }else if(t===6){
  for(let i=-2;i<=2;i++)disk(13*i,abs(i)*5-10,14,grad(-27,33,'#baf753','#389963','#1a6560'),ink,2.8);
  leaf(0,-12,.71,-.92);leaf(1,-13,.64,.72);
  for(const x of [-25,-4,16])daisy(x,-6,7,'#fff0b1');
 }else if(t===7||t===8){
  const ice=t===8,top=ice?'#eefeff':'#ffdfae',mid=ice?'#6ddcff':'#a98976',base=ice?'#3950ae':'#625063';
  for(const d of [-1,1]){
   at(d*29,1,d,0,1);
   path('M-7 2 Q9 -13 11 -33 L23 -20 Q22 2 1 10Z',grad(-34,44,top,mid,base),ink,3);
   path('M9 -2 L15 -19',null,top,3);end();
  }
  path('M-34 6 L-27 -17 L0 -29 L26 -19 L34 6 L0 2Z',grad(-28,32,top,mid,base),ink,3.2);
  path('M-35 -2 L0 -7 L36 -2 L31 9 L0 5 L-32 9Z',base,ink,2.8);
  path('M0 -23 L12 -6 L0 10 L-12 -6Z',ice?'#78ffff':'#ff9e2b',ink,2.6);star(0,-7,8,'#fffddb');
  if(!ice&&low)path('M-25 -18 L-12 -12 L-20 -4 L-12 5',null,ink,3.5);
 }else{
  const fire=t===9;
  for(const d of [-1,1]){
   at(28*d,1,d,0,1);
   path('M-12 3 Q2 -11 5 -38 L15 -24 L26 -33 L22 -12 L29 -15 Q24 6 1 10Z',grad(-39,47,fire?'#fff477':'#f6eaff',fire?'#ff6b22':'#9784ff',fire?'#a51d42':'#43259e'),ink,3);
   path('M3 3 L14 -13 L10 -3 L20 -6',null,'#ffebb2',2.8);end();
  }
  path('M-30 4 L-33 -25 L-14 -14 L0 -36 L16 -14 L34 -25 L28 4 L0 11Z',grad(-36,40,'#fff7aa','#ffbd48','#a95130'),ink,3.3);
  disk(0,-7,17,fire?'#d72e31':'#353391',ink,3);
  if(fire)path('M0 -22 Q-2 -12 -9 -9 Q-13 3 0 6 Q14 2 6 -14 L4 -9Z','#ffec79');
  else path('M-4 -19 A12 12 0 1 0 10 -2 Q-6 -1 -4 -19Z','#fff9ba');
 }
 end();
}
