const view=document.getElementById('game'),screenCtx=view.getContext('2d',{alpha:false});
const base=document.createElement('canvas'), bg=base.getContext('2d',{alpha:false});
const COLS=9,ROWS=5,L=340,T=166,CW=112,CH=118,R=L+COLS*CW,B=T+ROWS*CH,TAU=Math.PI*2;
const {sin,cos,PI,abs,min,max,hypot,floor}=Math;
const clamp=(v,a,b)=>max(a,min(b,v)), mix=(a,b,t)=>a+(b-a)*t;
let c=screenCtx,scale=1,ox=0,oy=0,ratio=1,vertical=false,tall=false,ambient=0,game,muted=false,speed=1,panel='',priorTime=0,acc=0;
let pointer={x:-1,y:-1},keycell=null,hover='',tip='',tipLeft=0;
function seeded(seed){return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}}
function fillstroke(p,f,s,w){if(f){c.fillStyle=f;c.fill(p)}if(s){c.strokeStyle=s;c.lineWidth=w||1;c.stroke(p)}}
const paths=new Map();
function shape(d){let p=paths.get(d);if(!p){p=new Path2D(d);if(paths.size<450)paths.set(d,p)}return p}
function path(d,f,s,w=1){fillstroke(shape(d),f,s,w)}
function paintShape(f,s,w){if(f){c.fillStyle=f;c.fill()}if(s){c.strokeStyle=s;c.lineWidth=w||1;c.stroke()}}
function box(x,y,w,h,r,f,s,b=1){c.beginPath();c.roundRect(x,y,w,h,r);paintShape(f,s,b)}
function oval(x,y,a,b,f,s,w=1,r=0){c.beginPath();c.ellipse(x,y,a,b,r,0,TAU);paintShape(f,s,w)}
function disk(x,y,r,f,s,w){oval(x,y,r,r,f,s,w)}
function line(x,y,X,Y,color,w=2){c.beginPath();c.moveTo(x,y);c.lineTo(X,Y);c.strokeStyle=color;c.lineWidth=w;c.stroke()}
function at(x,y,z=1,r=0,zy=z){c.save();c.translate(x,y);if(r)c.rotate(r);if(z!==1||zy!==1)c.scale(z,zy)}
function end(){c.restore()}
function fade(v){c.globalAlpha*=clamp(v,0,1)}
// Reuse local-coordinate fills across poses. Keep animated fractional
// gradients and off-screen artwork out of this bounded screen palette.
const palette=new Map();
function grad(y,h,...colors){
 const key=c===screenCtx&&Number.isInteger(y)&&Number.isInteger(h)?y+'/'+h+'/'+colors.join('/'):null;
 if(key&&palette.has(key))return palette.get(key);
 const g=c.createLinearGradient(0,y,0,y+h);
 colors.forEach((color,i)=>g.addColorStop(i/(colors.length-1),color));
 if(key&&palette.size<192)palette.set(key,g);
 return g
}
function glow(x,y,r,inside,outside){let g=c.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,inside);g.addColorStop(1,outside);return g}
const font='"Microsoft YaHei UI","Microsoft YaHei","PingFang SC","Noto Sans CJK SC",sans-serif';
function label(t,x,y,size,f,s='',w=2,weight=900,align='center'){
 c.font=weight+' '+size+'px '+font;c.textAlign=align;c.textBaseline='middle';
 if(s){c.strokeStyle=s;c.lineWidth=w;c.strokeText(t,x,y)}
 if(f){c.fillStyle=f;c.fillText(t,x,y)}
}
const starOutline='M0 -1 Q.13 -.15 .82 0 Q.13 .15 0 1 Q-.13 .15 -.82 0 Q-.13 -.15 0 -1';
function star(x,y,r,f='#fffed0',a=0){at(x,y,r,a);path(starOutline,f);end()}
function daisy(x,y,r,color='#fffedf',angle=0){
 at(x,y,r,angle);for(let i=0;i<5;i++){c.rotate(TAU/5);oval(0,-.58,.38,.53,color)}disk(0,0,.42,'#ffa82b');disk(-.07,-.08,.28,'#ffe55a');end()
}
function leaf(x,y,sz,rot,col='#85db44',shade='#379447',ink='#265631'){
 at(x,y,sz,rot);path('M0 0 C-21 -10 -15 -30 3 -39 Q5 -31 12 -24 Q23 -9 0 0',col,ink,2.8);
 path('M0 -1 Q-2 -20 4 -31 C9 -23 23 -11 0 -1',shade);path('M-8 -15 Q-10 -21 -4 -27',null,'#eaff9ab0',3);end()
}
function sunIcon(x,y,r,rot=0){
 const sun=clayImage('icon-sun');
 if(sun){
  at(x,y,r/30,sin(rot)*.16);
  c.drawImage(engine.projectedTexture(sun,c,60),-29,-30,58,60);end();return;
 }
 at(x,y,r/30,rot);
 for(let j=0;j<10;j++){c.rotate(TAU/10);path('M-5 -19 Q-2 -24 -1 -29 Q.2 -32 2 -29 L6 -18Z','#ffdc3c','#b95d12',2.2)}
 disk(0,0,21,'#f7a214','#a65518',2.4);disk(0,-1,18.8,grad(-20,39,'#fff78e','#ffe534','#ffbd13'),'#fff5a3',2.3);
 oval(-7,-10,6,3.2,'#fffde1',null,0,-.55);disk(-13,-3,2,'#ffffd6');end()
}
const midX=i=>L+CW*(i+.5),midY=i=>T+CH*(i+.5);
// Leave room for a first-row crown above the lawn and the last health bar below.
function fieldY(){return tall?656:vertical?292:0}
function cellAt(x,y){if(x<L||y<T||x>=R||y>=B)return null;return {row:floor((y-T)/CH),col:floor((x-L)/CW)}}
function inBox(p,b){return p.x>=b[0]&&p.x<b[0]+b[2]&&p.y>=b[1]&&p.y<b[1]+b[3]}
function note(msg,d=1.9){tip=msg;tipLeft=d;document.getElementById('a11y').textContent=msg}
function shadow(x,y,rx,ry){oval(x,y,rx,ry,'#24562d42');oval(x,y-1,rx*.8,ry*.72,'#163c2836')}


function landscape(ctx) {
  const c=ctx,T=Math.PI*2;
  let seed=47932;
  function r(n=1){seed=seed*16807%2147483647;return n*seed/2147483647}
  function at(x,y,s,a,fn){
    c.save(); c.translate(x,y); c.scale(s,s); c.rotate(a); fn(); c.restore();
  }
  function grad(y,h,...cols){
    const g=c.createLinearGradient(0,y,0,y+h);
    cols.forEach((v,i)=>g.addColorStop(i/(cols.length-1),v));return g;
  }
  function ink(p,f,o,l){
    if(f){c.fillStyle=f;c.fill(p)}
    if(o){c.lineWidth=l||2;c.strokeStyle=o;c.stroke(p)}
  }
  function d(path,...args){ink(shape(path),...args)}
  function e(x,y,w,h,f,o,l,a=0){
    c.beginPath();c.ellipse(x,y,w,h,a,0,T);
    if(f){c.fillStyle=f;c.fill()}
    if(o){c.lineWidth=l||2;c.strokeStyle=o;c.stroke()}
  }
  function box(x,y,w,h,f){c.fillStyle=f;c.fillRect(x,y,w,h)}
  c.save(); c.lineJoin='round'; c.lineCap='round';
  box(-5500,-4200,12000,5600,grad(-64,180,'#3ac1fb','#82e1ff','#fffcce'));
  function cloud(x,y,s){
    at(x,y,s,0,()=>{
      d('M-90 0Q-108-20-64-22C-64-45-38-56-20-48C-10-92 69-78 58-31Q99-37 94-10Q147-6 115 2Q78 10-90 0',grad(-38,44,'#fffff4','#dcfaff'));
      e(-98,9,21,3,'#f4ffff');e(-23,14,29,2,'#ecffff');
    });
  }
  for(let x=-520;x<2010;x+=260)cloud(x,-175-r(130),.7+r(1.1));
  cloud(366,-704,1.6);cloud(1056,-615,1.2);cloud(1260,-892,2.1);cloud(94,-520,1.3);cloud(207,22,1.2);cloud(350,71,.74);cloud(616,21,.8);
  cloud(897,49,.68);cloud(1123,51,1.25);cloud(1395,56,.56);
  for(let x=-500;x<2000;x+=287){
    e(x,178,215,100+r(32),'#8adac8');e(x+47,168,173,80+r(19),'#67c7ac');
  }
  d('M-560 90 Q-80 10 165 94 T557 92Q740 43 885 88Q1060 16 1280 92T2000 60V230H-560Z',grad(64,85,'#c5ed69','#6bc251'));
  d('M-560 64 Q-60 137 340 87 Q409 60 486 85T820 96Q900 71 1021 104Q1420 45 2000 96V230H-560Z',grad(77,78,'#a4df55','#49ad55'));
  for(let i=0;i<86;i++){
    let x=r(2550)-560,y=99+r(18),h=8+r(30);
    e(x,y,7+h*.13,h,'#50af76');e(x+2,y-h*.28,5+h*.12,h*.68,'#73cf74');
  }
  at(1024,54,1,0,()=>{
    d('M-16 5H16L24 54L-24 54Z','#ffe4af','#92613d',2);
    d('M4 7H16L23 53H10Z','#efb782');
    d('M-24 12L-4-16Q0-21 4-16L25 12Q0 16-24 12','#f06036','#8e4431',3);
    d('M-17 8L0-12L-5 8Z','#ff9455');
    d('M-6 52V39C-6 29 6 29 6 39V52Z','#764331');
    for(let i=0;i<4;i++)at(0,6,1,.6+i*T/4,()=>{
      box(-1,-44,3,44,'#8a513a');
      d('M0-17L-11-19L-14-47H0Z','#fff8d5','#995934',2);
      box(-11,-42,10,4,'#ffae56');
    });
    e(0,6,6,6,'#ffbd50','#884426');
  });
  for(let x=-550;x<2010;x+=15){
    const y=117+r(12);
    e(x,y,22,14+r(12),'#449f41');
    e(x+6,y-4,17,12+r(9),'#92d533');
  }
  const lawn=grad(127,780,'#a1df3c','#64c240','#96d742','#57b33d');
  box(-5500,127,12000,5000,lawn);
  for(let i=0;i<2200;i++){
    const x=r(2560)-560,y=135+r(1228);
    if(x>240&&x<1440&&y>160&&y<770)continue;
    if(i%3)e(x,y,r(12)+4,r(4)+2,i%2?'#dcff6d44':'#246a2f25');
    else at(x,y,.4+r(.8),r(.8)-.4,()=>{
      d('M-6 2L-11-8Q-3-6-2-2Q-2-10 4-14L3-1L11-6L6 2Z',i%2?'#3d972d88':'#d7f75c99');
    });
  }
  // Sunlit gravel strip to either side of the raised garden bed.
  d('M206 167Q241 143 309 151H1447Q1481 164 1473 245Q1461 359 1474 437Q1496 524 1474 561L1481 702Q1479 769 1407 783L274 784Q205 778 211 703Z',
    grad(146,645,'#ce8f4e','#ffcf7d','#edb263','#f7c570','#dfa653'),'#7f8533',5);
  for(let i=0;i<315;i++){
    const x=(i%2?230:1357)+r(114),y=158+r(608);
    e(x,y,1+r(7),1+r(2),i%3?'#bb773e52':'#fff1ac99');
  }
  for(const x of [288,1403])for(let k=0;k<10;k++){
    at(x+r(17)-9,190+59*k,.83+r(.27),r(.38)-.19,()=>{
      d('M-35-7Q-31-22 5-20L26-15Q41-9 34 9Q29 21 2 20L-26 17Q-40 14-35-7Z','#be8244');
      d('M-35-10Q-31-25 5-23L26-18Q41-12 34 6Q29 18 2 17L-26 14Q-40 11-35-10Z',
        grad(-22,36,'#ffdb8f','#f3bf72'),'#db9b56');
      d('M-30-10Q-29-20 2-20L13-17Q-15-19-30-10','#ffebac');
    });
  }
  // Whitewashed fence with individually tilted boards and metal pins.
  for(const y of [116,143]){
    box(-560,y,2560,13,'#98673b');box(-560,y+2,2560,8,'#f3cea0');
  }
  for(let x=-543;x<2010;x+=36){
    at(x,159+r(6),1,r(.14)-.07,()=>{
      d('M-13 0V-44L-3-55Q0-58 4-55L13-45V0Z',grad(-55,52,'#fffff4','#fff1cc','#e6b380'),'#9d693b',2.5);
      d('M-11-43L-1-53L-6-42V-3H-11Z','#fffef0');box(8,-42,3,39,'#edca99');
      for(const y of [-38,-13]){e(1,y,2.7,2.7,'#986e4f');e(0,y-1,1,1,'#fffce3')}
    });
  }
  function bush(x,y,s,dark=false){
    at(x,y,s,0,()=>{
      const sh=dark?'#145939':'#32762b',mid=dark?'#198041':'#59ab28',hi=dark?'#45b642':'#94d532',lit=dark?'#83d637':'#d8ee4f';
      const pp='M-70 8Q-91-32-55-36Q-49-64-23-55C-10-78 25-70 29-52Q53-59 57-34C86-30 82 2 66 9Q0 34-70 8';
      d(pp,grad(-55,69,mid,sh),sh,4);
      d('M-74-16Q-73-33-52-33Q-49-58-21-51C-11-73 22-67 26-46Q53-57 55-27C38-12 23-25 19-33Q0-14-20-35Q-23-22-41-25Q-52-11-74-16',hi);
      d('M-19-50Q-1-73 19-51Q2-59-19-50M-46-39Q-41-55-23-46Z',lit);
      for(let i=0;i<8;i++)e(r(105)-52,r(25)-26,5,3,i%2?hi:mid,null,0,r(3));
    });
  }
  function flower(x,y,s,f){
    at(x,y,s,r(1),()=>{
      for(let i=0;i<5;i++){
        c.rotate(T/5);
        e(0,-7,5.6,7.4,f,'#94562d66',1.5);
      }
      e(0,0,6.4,6.4,'#ffae1e','#cb6b22',1.5);e(-1,-2,4,3,'#fff678');
    });
  }
  const colors=['#fffcea','#ff7974','#ffbb1f','#fffef5','#ff95c1'];
  for(let x=-560;x<2000;x+=45){
    const y=170+r(9);
    bush(x,y,.42+r(.32));flower(x+r(32),y-19,.36+r(.44),colors[Math.floor(r(5))]);
  }
  for(const side of [-1,1]){
    let x=side<0?-4:1502;
    for(let k=0;k<13;k++){
      bush(x+r(26)-13,175+49*k,.8+r(.45),k%3===0);
    }
    for(let i=0;i<4;i++){
      bush(x+side*(110+i*143),233,2.35,true);
      bush(x+side*(110+i*143),95,2.75);
      bush(x+side*i*152,-18,2.1,true);
      bush(x+side*i*152-70*side,-21,1.35);
    }
  }
  function leaf(x,y,s,a){
    at(x,y,s,a,()=>{
      d('M0 0Q-28-30 1-60Q31-29 0 0',grad(-62,60,'#c1ed36','#58c032','#138548'),'#246c30',2.6);
      d('M0-4L0-48L4-17Z','#a5e64f');
    });
  }
  function rock(x,y,s){
    at(x,y,s,0,()=>{
      e(0,0,36,9,'#2e6a3490');
      d('M-30-6L-21-22L0-30L19-24L30-4L8 2L-24 1Z','#9d9e89','#556d4d',3);
      d('M-27-7L-19-20L2-28L14-23L5-12Z','#e2dcba');
      d('M7-10L16-20L26-5L7-1Z','#7b806d');
    });
  }
  function mushroom(x,y,s,a){
    at(x,y,s,a,()=>{
      d('M-6-24Q-16-3-6-1Q11 3 9-7L6-24Z',grad(-20,19,'#efb265','#fffae1'),'#8c4e24',3);
      d('M-24-21C-17-53 16-56 26-22Q24-13 0-15Q-24-14-24-21Z',grad(-46,33,'#ffac44','#f64229','#af1c19'),'#8b3421',3);
      e(-9,-33,6,5,'#ffffde');e(9,-28,5,5,'#fff3d2');e(0,-41,4,2.5,'#fffad9');
    });
  }
  for(let x=-550;x<2050;x+=92){
    const gap=x>620&&x<1040;
    const y=(gap?947:884)+r(26);
    bush(x,y,.98+r(.59),true);
    if(gap)continue;
    if(r()<.5)rock(x+10,y-54,.6+r(.51));
    for(let i=-2;i<3;i++)leaf(x,y-8,.55+r(.9),i*.55);
    for(let j=0;j<4;j++)flower(x+r(84)-42,y-r(38)-25,.53+r(.68),colors[Math.floor(r(5))]);
  }
  for(const x of [74,392,1168,1370]){
    mushroom(x,842,1.08,-.27);mushroom(x+32,851,.69,.25);
    leaf(x+9,865,.66,.87);leaf(x+14,867,.61,-.97);
    flower(x-13,853,.91,'#fffde7');
  }
  c.restore();
}


// The illustration is painted only when the viewport changes.
function lawn(){
 const rand=seeded(1199);
 const w=R-L,h=B-T;
 box(L-12,T+1,w+24,h+23,24,'#67391655');
 box(L-9,T-5,w+18,h+23,18,grad(B-5,25,'#ac6a35','#814528'),'#644226',4);
 for(let i=0;i<77;i++)oval(L+rand()*w,B+10+rand()*6,2+rand()*6,1.2+rand()*1.4,i%2?'#7037178a':'#f6b36e9a');
 box(L-9,T-10,w+18,h+19,17,'#458829','#305e29',4);
 box(L-7,T-9,w+14,h+15,15,grad(T-10,h+15,'#daf572','#8aca38','#62a92a'));
 c.save();const p=new Path2D();p.roundRect(L,T,w,h,9);c.clip(p);
 for(let i=0;i<ROWS;i++)for(let j=0;j<COLS;j++){
   const dark=(i+j)%2,x=L+j*CW,y=T+i*CH;
   const {index,base,light}=game.level.map;
   const dusk=index===1;
   const grass=index>1?grad(y,CH,dark?base:light,dark?base:light,base):dusk?(dark?grad(y,CH,'#49b28a','#339f84','#328d80'):grad(y,CH,'#80d598','#6ecd93','#58b58d')):
    dark?grad(y,CH,'#80c943','#7ac33f','#72ba3b'):grad(y,CH,'#a6dc56','#99d74e','#8dce44');
   box(x-.5,y-.5,CW+1,CH+1,0,grass);
   if(index>1){
    box(x,y,CW,CH,0,dark?'#5494575a':'#83b55b38');
    if(rand()<.38){
     at(x+21+rand()*(CW-42),y+25+rand()*(CH-50),.75);fade(.62);
     if(index===2||index===4)for(let n=0;n<3;n++)path('M-14 0 Q-8 6 0 0 Q7 -6 14 0',null,'#fff9e2',2),c.translate(0,6);
     else if(index===3||index===7)path('M-16 8 L-3 -6 L15 8Z',light,base,2);
     else if(index===8)leaf(0,9,.56,.57,light,base);
     else star(0,0,10,'#fffbe5',rand());
     end();
    }
   }
   // Broad patches and little irregular clusters of grass.
   for(let k=0;k<16;k++){
     let u=x+rand()*CW,v=y+rand()*CH;
     oval(u,v,2+rand()*8,1+rand()*2.4,k%3?'#edff900f':'#3f91170d',null,0,rand()*.5-.25);
   }
   for(let k=0;k<3;k++){
     let u=x+13+rand()*(CW-26),v=y+13+rand()*(CH-26);
     at(u,v,.46+.53*rand(),rand()*.45-.22);
     path('M-10 1 Q-10 -3 -14 -8 Q-6 -7 -3 -2 Q-3 -9 1 -13 Q3 -10 3 -3 Q7 -8 11 -7 L7 1Z',k%2?'#4b9d2b70':'#e1fb778a');end()
   }
   if(rand()<.36){
    const u=x+14+rand()*(CW-30),v=y+12+rand()*(CH-26);
    for(let k=0;k<3;k++)oval(u+rand()*16,v+rand()*10,1.8,1.45,rand()<.6?'#fff78f':'#e9ffd0');
   }
 }
 for(let i=1;i<COLS;i++)for(let j=1;j<ROWS;j++){
   let x=L+CW*i,y=T+CH*j;disk(x,y,2,'#477d273b');disk(x,y+1,1.2,'#e2ff918a')
 }
 box(L,T,w,h,9,null,'#387c2852',4);c.restore();
 for(let i=0;i<120;i++){
   const side=i%2,u=L+10+rand()*(w-20),v=side?T-3:B+3;
   at(u,v,.35+rand()*.6,0,side?1:.72);
   path('M-8 2 L-12 -5 Q-7 -5 -4 -2 Q-3 -8 1 -11 L2 -3 Q6 -7 11 -6 L8 1',i%3?'#a5d940':'#c0ec59');end();
 }
 for(let j=0;j<2;j++)for(let i=0;i<34;i++){
   const x=j?R+3:L-4,y=T+12+rand()*(h-20);
   oval(x,y,2.4,3+rand()*6,i%2?'#9bd340':'#6cb833',null,0,.1+rand()*.7)
 }
 for(let [x,y] of [[L-5,T],[L+10,T-6],[R-9,T-5],[R+7,B-6],[L+3,B+3],[R-20,B+4]]){
  leaf(x,y,.43,-1);leaf(x,y,.4,.61);daisy(x,y-5,7);
 }
}
function cellFocus(row,col,good=true){
 const x=L+col*CW,y=T+row*CH;
 box(x+3,y+3,CW-6,CH-6,12,good?'#fffac052':'#ff6c4b52',good?'#fffbd6':'#ffcf92',3);
}
const gardenBounds=document.getElementById('garden-safe');
let gardenSize='',gardenReady=false,gardenSuspended=false,menuBackdropReady=false;
function sizeBitmap(canvas,width,height){
 // Assigning even an unchanged dimension clears the bitmap and context.
 if(canvas.width!==width)canvas.width=width;
 if(canvas.height!==height)canvas.height=height;
}
function resize(bounds=view.getBoundingClientRect()){
 const {width,height}=bounds,safe=gardenBounds.getBoundingClientRect();
 // During rotation the canvas, safe area and visible viewport can settle
 // separately. Clip all three in client coordinates before placing the HUD.
 // Preserve native magnification and panning when the player pinches to zoom.
 const v=window.visualViewport;
 let {left,top,right,bottom}=safe;
 if(v?.scale===1){
  left=max(left,v.offsetLeft);top=max(top,v.offsetTop);
  right=min(right,v.offsetLeft+v.width);bottom=min(bottom,v.offsetTop+v.height);
 }
 left=max(0,left-bounds.left);top=max(0,top-bounds.top);
 const w=min(width,right-bounds.left)-left,h=min(height,bottom-bounds.top)-top;
 // null means no usable projection. A false result still permits input
 // at the current scale when the backing bitmap is already up to date.
 // The lawn uses only part of the safe area. During rotation even a
 // 9 x 5 intersection can leave each cell and the wave strip subpixel.
 // Check the new projection before replacing the last usable one.
 const nextVertical=w/h<1.08,nextTall=w/h<.69;
 const W=nextVertical?1216:1440,H=nextTall?1940:nextVertical?1230:864;
 const natural=min(w/W,h/H),layout=nextTall?hudLayouts.tall:nextVertical?hudLayouts.square:hudLayouts.wide;
 // Both battle actions sit below the last tile. On short landscape screens
 // keep 44 CSS px plus a rounding margin below it without moving the centre.
 // Limit the adjustment during transient, very small rotation viewports.
 const fit=nextVertical?natural:max(natural*.9,min(natural,(h/2-45)/(B-H/2)));
 if(fit*min(CW,CH,layout.wave[3])<1){
  // A cancelled rotation can restore exactly the old size without sending
  // pointercancel. Don't bring the old tile highlight back with it.
  hover='';pointer={x:-1,y:-1};
  // Preserve the landscape and keyboard selection, but never charge
  // the player for a warning or attack while the entire board is hidden.
  gardenSuspended=true;priorTime=0;
  return null;
 }
 const restored=gardenSuspended;
 gardenSuspended=false;
 const dpr=min(2,window.devicePixelRatio||1,3150/max(width,height));
 const key=[width,height,left,top,w,h,dpr,game.level.map.index].join('/');
 if(key!==gardenSize){
  gardenSize=key;gardenReady=menuBackdropReady=false;
  vertical=nextVertical;tall=nextTall;ratio=dpr;
  scale=fit*ratio;
  ox=(left+w/2)*ratio-W*scale/2;
  oy=(top+h/2)*ratio-H*scale/2;
  sizeBitmap(view,Math.round(width*ratio),Math.round(height*ratio));
 }
 // Home has its own opaque illustration. Track the live projection there,
 // but defer the second landscape and lawn until they can be seen.
 if(panel==='home')return false;
 if(panel&&!inGarden){
  if(!menuBackdropReady)paintMenuBackdrop(width,height);
  menuBackdropReady=true;
  return false;
 }
 // Repaint before accepting a tap even if rotation restored the same size.
 if(gardenReady)return restored;
 sizeBitmap(base,view.width,view.height);
 c=bg;c.lineJoin=c.lineCap='round';c.setTransform(scale,0,0,scale,ox,oy);
 const sy=fieldY(),sx=vertical?-224:0;
 at(sx,sy);
 box(-2500,-3000,6500,6800,0,grad(-250,1700,'#7fdffd','#9ee472','#2b6c3f'));
 const night=[1,6,7,9].includes(game.level.map.index);
 const art=clayImage(night?'bg-garden-night':'bg-garden-day');
 if(art){
  // Include the full backing pixels. Restore world coordinates for the lawn.
  c.save();c.setTransform(1,0,0,1,0,0);
  coverArt(art,base.width,base.height);
  c.restore();
 }else landscape(c);
 if(game.level.map.index){
  const {base,light,index}=game.level.map;
  box(-2500,-3000,6500,6800,0,grad(-120,970,base+'49',base+'31',light+'42'));
  const r=seeded(6583);
  for(let i=0;i<210;i++){
   const x=r()*2000-300,y=r()*2290-1050;
   const a=2+5*r();disk(x,y,a*4,glow(x,y,a*4,'#fffd97a8','#c8f8ff00'));if(index===4||index===8)daisy(x,y,a*1.5,light);else star(x,y,a,'#fff6bf');
  }
 }
 lawn();end();
 if(tall){at(226,-7,1.94);logo();end()}else logo();
 portraitCache.clear();cardFaces.length=0;hudFaces.clear();parkedCart=plantBeds=null;gardenReady=true;
 c=screenCtx; c.lineJoin=c.lineCap='round';hover='';pointer={x:-1,y:-1};
 return true;
}
function worldPoint(p){return vertical?{x:p.x+224,y:p.y-fieldY()}:p}
function world(){at(vertical?-224:0,fieldY())}
function drawBase(backgroundReady=false){
 menuBackdropReady=false;
 c=screenCtx;c.setTransform(1,0,0,1,0,0);
 if(!backgroundReady)c.drawImage(base,0,0);
 if(typeof drawSkillTint==='function')drawSkillTint();
 c.setTransform(scale,0,0,scale,ox,oy); c.lineJoin=c.lineCap='round';
}


const brown='#603418',dk='#432614',cream='#fff4cf';
function wood(x,y,w,h,r=18,lit=false){
 box(x,y+5,w,h,r,'#321d1260');
 box(x,y,w,h,r,'#88401f',dk,4);
 box(x+2,y+1,w-4,h-7,r-2,grad(y,h,lit?'#ffd88a':'#ffca70',lit?'#f59a43':'#db833b','#b35d29'),'#9e5122',2);
 box(x+5,y+3,w-10,h-13,r-5,null,'#ffdf8f',2.6);
 line(x+r,y+5,x+w-r,y+5,'#ffe6a5',2.4);
}
function rivet(x,y){disk(x,y,4.5,'#854120');disk(x,y-1,3.2,'#ffc65b');disk(x-1,y-2,1.45,'#fff29e')}
function logo(){
 at(41,67,1,-.045);
 leaf(85,-23,1.02,-.83);leaf(86,-20,.84,.67);
 const name='萌芽保卫战';
 for(let k=0;k<5;k++)for(let i=0;i<name.length;i++){
  const x=29+i*60,y=(i===0?3:i===4?3:0)+3*sin(i*1.6);
  at(x,y,1,[ -.09,.05,-.06,.02,.09 ][i]);
  let shade=i<2?grad(-26,55,'#ffffbe','#ceff6f','#79d837'):grad(-27,57,'#fffde3','#fff4a5','#ffc742');
  if(k===0)label(name[i],0,5,59,null,'#693217a8',19);
  if(k===1)label(name[i],0,2,59,null,'#fff3bf',16);
  if(k===2)label(name[i],0,3,59,null,'#572c17',12);
  if(k===3)label(name[i],0,-1,59,null,'#583219',9);
  if(k===4)label(name[i],0,-1,59,shade,shade,1.8);
  end()
 }
 at(303,-9);leaf(0,4,.69,1);daisy(2,-4,11,'#fff9d5');end();
 star(-7,-26,10,'#fff9b7',.2);end();
}
function flag(x,y,z,red=true){
 at(x,y,z);line(-3,13,-3,-14,'#54301a',5);line(-3,11,-3,-15,'#fce598',2);
 path('M-2 -13 C6 -17 10 -8 20 -11 L17 -4 L21 2 C12 5 7 -3 -2 1Z',red?'#ff6443':'#ffe268',brown,2.5);
 path('M0 -11 Q5 -13 14 -9',null,'#fff0a8',1.6);disk(-3,-16,3.6,'#ffd651',brown,1.5);end()
}
function progress(){
 const n=game.wave||1,progress=game.ratio||0;
 // At small square projections reserve room for the whole caption.
 // Hold the right edge and the bottom of the plaque still. Keep the flag
 // and tick marks round, even when the usable track becomes shorter.
 const extra=vertical&&!tall?clamp(Math.ceil(11*ratio/scale)-22,0,20):0;
 const start=139+5.5*extra,width=438-start,cy=26+extra*.5;
 if(tall)at(25,1453,1.65);else if(vertical)at(432,40-extra);else at(641,17,.88);
 wood(0,0,470,57+extra,25);box(9,8,452,37+extra,18,'#713c20','#954d21',2);
 label('第 '+n+' / 4 波',70+extra*2.75,cy,22+extra,'#fff6c4','#4d281c',3);
 box(start-4,cy-12,width+8,24,12,'#452719','#f6b759',2);
 box(start,cy-9,width,18,9,'#63442e');
 if(progress>0){let w=max(9,width*progress);box(start,cy-9,w,18,9,grad(cy-9,18,'#e5ff8b','#9ae83c','#51ac29'));box(start+4,cy-7,w-8,4,2,'#eeffab')}
 for(let marker of game.markers){let x=start+width*marker/game.total;line(x,cy-7,x,cy+6,'#382415ad',3);disk(x,cy,3.5,'#ffde92',brown,1.5)}
 flag(437,cy-7,1.12);end()
}
const topIDs=['help','sound','speed','pause'];
function toolRect(i){return tall?[564+157*i,231,120,120]:[(vertical?925:1094)+i*(vertical?71:80),vertical?33:11,64,64]}
function atTool(i){
 const [x,y,w,h]=toolRect(i);
 at(x+w/2,y+h/2-(hover===topIDs[i]?2:0),w/64);
}
function toolFaces(){
 for(let i=0;i<4;i++){
  atTool(i);
  wood(-32,-32,64,64,16,hover===topIDs[i]);
  if(i===3){box(-14,-17,11,29,3,cream,brown,3);box(3,-17,11,29,3,cream,brown,3)}
  end();
 }
}
function topTools(){
 hudFace('tools',null,topIDs.includes(hover),toolFaces);
 atTool(0);label('?',0,-1,39,'#fff8d7','#703719',5);end();
 atTool(1);c.translate(0,-3);
 path('M-17 -6 L-10 -6 L2 -16 Q5 -17 5 -13 L5 13 Q5 17 2 16 L-10 6 L-17 6Z',cream,brown,3.2);
 const d=muted?'M10 -6 L21 6 M10 6 L21 -6':'M11 -7 Q18 0 11 7 M16 -13 Q29 0 16 13';
 path(d,null,brown,6);path(d,null,cream,3.1);end();
 atTool(2);label('×'+speed,0,-1,26,cream,brown,4);end();
}
