function eyes(x,y,z,blink,angry=false){
 at(x,y,z);
 for(const d of [-1,1]){
   if(blink)line(9*d-3,0,9*d+3,0,'#39241e',2.8);
   else{
    oval(9*d,0,3.6,5.4,'#372126');disk(9*d-1,-2.3,1.52,'#fff');
    if(angry)line(5*d,-3,12*d,-7,'#372126',2.7)
   }
   oval(15*d,5,4.3,2.4,'#ff826695')
 }
 end()
}
function starOrchid(tm,bob,blink,kick){
 const ink='#462661';
 at(-kick*5,0,1,-kick*.09);
 path('M-3 35 Q-21 15 -4 -10',null,'#204f35',11);
 path('M-3 35 Q-21 15 -4 -10',null,'#86d548',5);
 leaf(-5,34,.9,-1.1,'#b3f06f','#3ca64b');leaf(1,34,.77,.7);
 at(-7,-12+bob*2,1,bob*.07);
 // The petal seams lead into the golden centre of the flower.
 for(let i=0;i<5;i++){
  at(0,0,1,i*TAU/5);
  path('M-8 -7 Q-27 -27 -1 -42 Q22 -34 14 -15 L5 -7Z',grad(-42,35,'#ffcdf6','#bd7afa','#7040b5'),ink,3);
  path('M-9 -26 Q-7 -34 -1 -36',null,'#fff4ff',3);
  path('M-5 -14 L2 -30 L5 -12Z','#ffe3fd98');end()
 }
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
function drawPlant(t,x,y,z=1,tm=0,kick=0,life=1){
 const bob=sin(tm*2.65),blink=tm>0&&sin(tm*1.8)>.995;
 at(x,y,z);
 if(t!==4){
  leaf(-2,39,.93,-1.38);leaf(2,39,.93,1.34,'#a8e448','#4aad38');
  leaf(0,40,.71,-.84,'#bbef55','#54b836');leaf(0,40,.64,.92)
 }
 if(t===0){
  path('M1 34 Q-7 9 2 -1',null,'#315325',12);path('M1 34 Q-7 9 2 -1',null,'#86d235',6);
  leaf(0,31,.91,.99);leaf(-2,32,.77,-1.02,'#9eda32','#57a838');
  at(bob*2,-9+bob*2.4,1,.085*bob);
  for(let i=0;i<10;i++){at(0,0,1,i*TAU/10);
   path('M-8 -14 Q-19 -31 -1 -43 Q17 -34 9 -14Z',grad(-43,31,'#fff683','#ffbf0d','#f27a0b'),'#a95512',2.6);
   path('M-7 -28 Q-7 -34 -2 -37',null,'#fffaca',2.5);end()
  }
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
function drawCard(i,b,slot){
 let s=seeds[i],sel=game.pick===i,hot=hover==='card'+slot,cd=game.cd[i],poor=game.gold<s.cost;
 let [x,y,w,h]=b;at(x+(sel&&!vertical?6:0),y-(hot?2:0));
 if(sel||hot)box(-3,-3,w+6,h+6,15,sel?'#fdf54a':'#fff5b1',sel?'#753b18':'#965d29',2.8);
 box(0,1,w,h,12,'#bd7836','#5a2e16',3);
 box(1,0,w-2,h-5,11,grad(0,h,sel?'#ffffca':'#fff8e1',sel?'#ffeb7e':'#ffe6ad'),'#f2b859',2.6);
 box(4,3,w-8,h-11,9,null,'#fffde0',2);
 const cx=vertical?w/2:39,cy=tall?77:vertical?37:h/2-2;
 const radius=tall?62:vertical?31:27;
 disk(cx,cy,radius,s.tint,'#d5a063',1.5);
 shadow(cx,cy+radius*.8,radius*.78,radius*.16);
 portrait(i,cx,cy+2,radius/45,hot);
 const tx=vertical?cx:126;
 label(s.name,tx,tall?166:vertical?83:cy-12,tall?32:vertical?23:20,'#4f2c18');
 at(tx,tall?226:vertical?111:cy+14,tall?1.52:1);
 box(-38,-12,76,25,12,'#84431121');
 sunIcon(-22,0,13);label(s.cost,11,1,20,poor?'#bb301d':'#613518');
 end();
 if(poor&&!cd)box(1,1,w-2,h-5,11,'#52331d23');
 if(cd>0){
   c.save();const p=new Path2D();p.roundRect(0,0,w,h-3,12);c.clip(p);
   const depth=(h-3)*cd/s.cd;
   box(0,h-3-depth,w,depth,0,'#3529249c');c.restore();
   disk(cx,cy,tall?44:22,'#4b2b1ae6','#ffd778',2.7);label(Math.ceil(cd),cx,cy+1,tall?44:23,'#fff8d6')
 }
 end()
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
function isValid(pos){return game.pick===SHOVEL?!!findPlant(pos):!findPlant(pos)}
function dropAt(m){return game.drops.slice().reverse().find(d=>hypot(m.x-d.x,m.y-d.y)<41)}
function addDrop(x,y,sky,offset=46){
 const tx=sky?x:clamp(x+offset,L+22,R-20),ty=sky?y:y-32;
 game.drops.push({fromX:x,fromY:sky?T+14:y,x,y:sky?T+14:y,dx:tx,toY:ty,age:0,seed:Math.random()*7,sky,duration:sky?(ty-T-14)/107+.4:.66})
}
function effect(kind,x,y,dur,props={}){game.fx.push({kind,x,y,life:dur,dur,...props})}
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
   if(i!==SHOVEL){
    if(game.cd[i]>0)return reject('冷却中，还需 '+Math.ceil(game.cd[i])+' 秒');
    if(game.gold<seeds[i].cost)return reject('还差 '+(seeds[i].cost-game.gold)+' 阳光');
   }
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
   burst(old.x,old.y+18,'#96552c');sound('dig')
 }else{
   let s=seeds[t];
   if(old)return reject('这里已经有植物了');
   if(game.cd[t]>0||game.gold<s.cost)return;
   game.gold-=s.cost;game.cd[t]=s.cd;
   const p=put(t,m.row,m.col);burst(p.x,p.y+22,'#c9ef47');sound('plant')
 }
 game.pick=null;tipLeft=0
}
function healNearby(p){
 for(const ally of game.plants){
  if(ally.hp<=0||abs(ally.row-p.row)>1||abs(ally.col-p.col)>1)continue;
  const amount=min(60,seeds[ally.t].hp-ally.hp);
  if(amount<=0)continue;
  ally.hp+=amount;p.kick=1;
  effect('heal',ally.x,ally.y,.72,{amount})
 }
}
function plantStep(dt,live){
 for(let i=0;i<seeds.length;i++)game.cd[i]=max(0,game.cd[i]-dt);
 for(let f of game.fx)f.life-=dt;
 game.fx=game.fx.filter(f=>f.life>0);
 for(const p of game.plants){
  if(p.hp<=0)continue;
  p.age+=dt;p.kick=max(0,p.kick-dt*5);p.flash=max(0,p.flash-dt);
  if(!live)continue;
  skillStep(p,dt);
  if(p.hp<=0)continue;
  p.timer=max(0,p.timer-dt);
  const stats=seeds[p.t];
  if(!p.timer&&stats.period&&!stats.shot){
   p.timer=stats.period;p.kick=1;
   if(stats.trait==='mend')for(const o of game.plants.filter(o=>o.hp>0&&abs(o.col-p.col)<=1&&abs(o.row-p.row)<=1))healPlant(o,stats.power);
   if(stats.trait==='sun')for(let j=0;j<stats.power/25;j++)addDrop(p.x,p.y,false,j?-46:46);
  }
  if(!p.timer&&p.t===0){p.timer=12;addDrop(p.x,p.y,false);p.kick=1}
  if(!p.timer&&p.t===4){
    blast(p);
    p.hp=0;
  }
  if(!p.timer&&p.t===6){p.timer=3;healNearby(p)}
  if(!p.timer&&p.t===9){
   p.timer=10;p.kick=1;addDrop(p.x,p.y,false,-46);addDrop(p.x,p.y,false);
  }
  if(!p.timer&&p.t===12){
   const targets=game.foes.filter(e=>e.hp>0&&abs(e.row-p.row)<=1&&e.x>=p.x-10&&e.x<=p.x+4*CW);
   if(targets.length){
    p.timer=2;p.kick=1;sound('frost');
    for(const e of targets){hurt(e,28);e.slow=max(e.slow,2.6);effect('frost',e.x,midY(e.row),.53)}
   }
  }
  if(!p.timer&&seeds[p.t].shot){
   const spread=p.t===10||stats.trait==='fan'?1:0;
   if(!game.foes.some(e=>e.hp>0&&abs(e.row-p.row)<=spread&&e.x>=p.x-10&&e.x<=R+62))continue;
   p.timer=seeds[p.t].shot;p.kick=1;
   for(let row=max(0,p.row-spread);row<=min(ROWS-1,p.row+spread);row++){
    game.shots.push({t:p.t,x:p.x+24,y:midY(row)-2,row,ice:p.t===2||stats.trait==='slow',age:0,hits:p.t===5||stats.trait==='pierce'?[]:null});
   }
   sound(p.t===2?'frost':'shoot')
  }
 }
 game.plants=game.plants.filter(p=>p.hp>0);
 if(!live)return;
 game.sky-=dt;if(game.sky<=0){game.sky=5.3;addDrop(L+42+Math.random()*(R-L-84),T+56+Math.random()*(B-T-93),true)}
 for(const d of game.drops){
   d.age+=dt;let q=min(d.age/d.duration,1);
   d.x=mix(d.fromX,d.dx,q)+(d.sky?sin(q*PI)*22:0);
   d.y=mix(d.fromY,d.toY,q)-(d.sky?0:sin(PI*q)*45)
 }
 game.drops=game.drops.filter(d=>d.age<d.duration+12);
}
function drawGarden(loc){
 for(let p of game.plants){
   let sz=p.age<.3?.18+.82*sin(min(p.age/.26,1)*PI/2)+.14*sin(p.age/.3*PI):1;
   const wiggle=p.flash*28*sin(ambient*80);
   shadow(p.x,p.y+36,40,10);
   if(p.t===4&&game.phase==='play'){disk(p.x,p.y,55,glow(p.x,p.y,55,'#ffed63','#ff301000'));sz+=.15*(1-p.timer/.68)}
   drawPlant(p.t,p.x+wiggle,p.y,sz,ambient+p.anim,p.kick,p.hp/seeds[p.t].hp);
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
function drawFX(){
 for(let b of game.shots){
   if(b.t>=13){
    const color=seeds[b.t].color;
    oval(b.x-11,b.y,23,6,color+'95');
    disk(b.x,b.y,11,color,'#573044',2);star(b.x,b.y,9,'#fffad6',b.age*7);continue;
   }
   if(b.t===7||b.t===10||b.t===11){
    at(b.x,b.y);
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
   const x=b.x,y=b.y,col=b.ice?'#82efff':'#bbff58',ink=b.ice?'#175f9c':'#306719';
   oval(x-14,y,22,6,b.ice?'#baf9ff88':'#eaff8180');
   disk(x,y,10,grad(y-10,20,'#fbffe4',col,b.ice?'#238ce9':'#59bd24'),ink,2.5);disk(x-3,y-3.5,3,'#fff');
   if(b.ice)star(x-10,y-5,5,'#fff',ambient*6)
 }
 for(let f of game.fx){
   let q=1-f.life/f.dur,dt=q*f.dur;at(f.x,f.y);fade(min(1,(1-q)*2.5));
   if(f.kind==='flame'||f.kind==='frost'){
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
   if(f.kind==='spark'){at(f.vx*dt,f.vy*dt+175*dt*dt,1,dt*9);oval(0,0,f.r,f.r*.66,f.fill);end()}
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
    const a=q*q;sunIcon(((tall?335:vertical?290:74)-f.x)*a,((tall?-327:vertical?104:189)-f.y)*a-sin(q*PI)*65,29-q*15,q)
   }
   if(f.kind==='boom'){
    let rad=32+135*Math.sqrt(q);
    disk(0,0,rad,glow(0,0,rad,'#fff9c1','#ff481b55'),'#fff5aa',7*(1-q));
    for(let i=0;i<10;i++){let a=i*TAU/10;disk(cos(a)*rad*.66,sin(a)*rad*.65,rad*.35*(1-q*.55),grad(-rad,rad*2,'#fff5ab','#ffca27','#ff5228'),'#f96b1c',3)}
    star(0,0,rad*.89,'#fffed8',q*2)
   }
   end()
 }
 for(const d of game.drops){
   let t=ambient+d.seed,x=d.x,y=d.y+sin(t*3)*4;
   at(x,y);if(d.age>d.duration+9&&game.phase==='play')fade(.69+sin(ambient*13)*.29);
   const r=52+sin(t*4)*4;disk(0,0,r,glow(0,0,r,'#ffff8d','#fffa3b00'));
   sunIcon(0,0,(hover==='collect'&&d===dropAt(worldPoint(pointer))?36:31)+sin(t*3)*1.6,t*.28);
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
// Shadow imps wear scavenged armour. Each has a separate walk and bite cycle.
function foeArt(e,tm,preview=false){
 let x=e.x,y=midY(e.row),ch=e.biting;
 const walk=e.stride,step=ch?0:sin(walk),wave=abs(step),
   chew=ch?.5+.5*cos(e.bite*9.52):0,blink=cos(tm*2+e.seed)>.993;
 const type=e.t,armour=e.hp>120?type:0,boss=type===4||foeStats[type].rank==='final',rage=isEnraged(e),dashing=isDashing(e)&&!ch;
 const ink='#291d3a',cold=e.slow>0||e.freeze>0,
   dark=cold?'#1b5f99':boss?'#551837':'#37234e',
   mid=cold?'#4099d6':boss?'#8c315b':'#584186',
   hi=cold?'#8af0ff':boss?'#ea6b7b':'#9069be';
 shadow(x,y+40,boss?49:40,10);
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
 at(x,y+3,boss?1.13:type===3?.92:1,dashing?-.14:0);
 if(boss){
  path('M-22 1 Q-43 6 -45 33 Q-17 42 4 33 Q37 42 51 28 Q31 19 28 1Z',type===10?grad(0,40,'#735aff','#452cab','#311976'):grad(0,40,'#f63d43','#921931','#551b41'),ink,3);
  path('M-41 31 L-27 33 M23 32 L39 29',null,'#ffb63b',3.8)
 }
 for(let d of [-1,1]){
  at(d*(15+step*6),28-d*step*6,1,-.26+d*step*.3);
  oval(0,2,13,9,dark,ink,3.5);oval(-5,0,4,2,'#c4b2d555');end()
 }
 at(-chew*7+(e.flash>0?3:0),-wave*5+sin(tm*3+e.seed)*2,1,-.02+step*.08-chew*.1,1+wave*.05);
 path('M15 4 Q36 20 43 -1 Q48 22 25 29Z',mid,ink,3);
 path('M-24 -4 Q-41 17 -25 30 Q-18 35 -9 29 Q-3 40 9 32 Q24 37 30 24 Q33 11 21 1Z',grad(2,31,mid,dark),ink,3.5);
 const scarf=['#da5578','#ff8748','#36c3ba','#6df5ff','#f4a02e','#ffc44d','#98e440','#d89d67','#7be3ff','#ff7639','#9e94ff'][type];
 path('M18 7 L42 11 L36 17 L42 24 Q20 23 15 17Z',scarf,ink,2.8);
 path('M-28 5 L26 4 L25 17 Q3 25 -28 16Z',scarf,ink,3);
 line(-19,15,2,17,'#fff6c473',2.3);
 if(boss){star(0,21,12,ink);star(0,21,9,'#ffd572');star(0,21,5,'#fff')}
 for(const d of [-1,1]){
   at(d*19-8,18+d*step*2,1,d*.2+step*.2+chew*.85);
   oval(-7,0,13,8,mid,ink,3);line(-13,-1,-10,-4,hi,2);end()
 }
 if(type===5){
  at(-26,22,1,step*.2);box(-14,-7,29,17,5,'#d65134',ink,2.5);
  path('M-10 -6 L-5 8 L1 -6 L7 8 L11 -6',null,'#ffe27a',2.5);
  oval(0,-7,15,5,'#fff2b3',ink,2);end();
 }
 at(-3,-7);
 // Tapered horns, ears and a stitched patch.
 for(let d of [-1,1]){
   at(d*29,-14,d,0,1);
   path('M-6 5 Q5 4 11 -15 Q20 -4 8 11Z',grad(-14,26,'#fff0af','#feaf51','#bf6437'),ink,3);
   path('M-9 -8 Q-25 -17 -18 -30 Q-12 -20 -3 -20Z',mid,ink,2.8);end()
 }
 path('M-34 3 C-46 -23 -21 -40 1 -39 Q36 -41 37 -6 Q39 19 2 21 Q-27 22 -34 3Z',grad(-38,60,hi,mid,dark),ink,3.5);
 path('M-26 -22 Q-15 -35 1 -32',null,'#d2b8f17e',4);
 path('M18 -16 L27 -5 M20 -9 L26 -14 M24 -4 L30 -9',null,ink,2.3);
 oval(-6,-2,28,17,cold?'#123964':'#271a39');
 for(const d of [-1,1]){
  at(-6+d*12,-5,1,-d*.31);
  if(blink)line(-5,0,5,0,'#ffea81',3);
  else{
    oval(0,0,6.7,8,cold?'#bcffff':rage?'#ff653a':'#ffdb59');
    oval(-2,-2,3.4,4.6,'#fffee3');
    line(-6,-7,5,-6,'#271a39',3)
  }
  end()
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
 if(e.flash>0){at(x,y);fade(e.flash*3.5);disk(0,0,42,glow(0,0,42,'#fff','#fff9ce00'));end()}
 if(cold){
  at(x+32,y+16,.85,tm*.48);
  for(let i=0;i<3;i++){c.rotate(PI/3);line(-11,0,11,0,'#1973b4',5)}
  for(let i=0;i<3;i++){c.rotate(PI/3);line(-11,0,11,0,'#e4ffff',3)}
  end()
 }
 if(e.ward>0||e.freeze>0)disk(x,y,48,'#b4edf839',e.freeze>0?'#c5fcff':'#ffcf68',3);
 if(e.mark>0)star(x-30,y-25,13,'#ff4266',tm);
 if(!preview&&(e.hp<e.maxHp||foeStats[type].rank))bar(x,y+49,e.hp/e.maxHp,true)
}
function drawFoes(){for(const e of game.foes)if(e.hp>0)foeArt(e,ambient)}
function drawCarts(){
 for(const a of game.carts)if(a.state!=='gone'){
  let y=midY(a.row)+9;
  shadow(a.x,y+30,37,8);
  cartArt(a.x,y,a.state==='moving',ambient+a.row)
 }
}

function isDashing(e){return e.slow<=0&&(e.t===3&&e.cycle>=2.8||foeStats[e.t].trait==='dash'&&e.cycle>=4)}
function isEnraged(e){return e.t===4&&e.hp<=e.maxHp/2}
function spawn(row,t,x=R+57){
 const {hp,speed}=foeStats[t];
 let e={t,row,x,hp,maxHp:hp,speed,slow:0,haste:0,skillTime:t===5?3:t===6?2:4,flash:0,bite:0,biting:false,cycle:0,seed:Math.random()*6,stride:Math.random()*TAU};
 game.foes.push(e);return e
}
function battleInit(){
 game.kills=0;game.used=0;
 game.carts=Array.from({length:5},(_,row)=>({row,x:L-52,state:'parked'}));
}
function hurt(e,n){
 if(e.hp<=0)return;
 const wasEnraged=isEnraged(e),wasHigh=e.hp>e.maxHp/2;
 e.hp=max(0,e.hp-(e.mark>0?Math.round(n*1.5):n));e.flash=.105;
 if(e.t===9&&e.hp&&wasHigh&&e.hp<=e.maxHp/2){
   note('烬羽王释放烈焰！每行前排受伤',2.5);
   for(let row=0;row<ROWS;row++){
     const front=game.plants.filter(p=>p.row===row&&p.hp>0&&p.t!==4).sort((a,b)=>b.col-a.col)[0];
     if(front){
      damagePlant(front,100);
      effect('flame',front.x,front.y,.6);burst(front.x,front.y,'#ff6930');
     }
   }
 }
 if(e.hp&&!wasEnraged&&isEnraged(e)){
   burst(e.x,midY(e.row),'#ff7336',17,1.5);
   effect('text',e.x,midY(e.row)-20,.84,{txt:'狂暴！'})
 }
 if(!e.hp){
   game.kills++;burst(e.x,midY(e.row),'#875ea9',13,1.4);effect('spark',e.x,midY(e.row),.5,{vx:-12,vy:-70,r:11,fill:'#e9b3ff'})
 }
}
function blast(p){
 sound('blast');effect('boom',p.x,p.y,.53);burst(p.x,p.y,'#ff6d25',24,2.6);
 for(const e of game.foes)if(abs(e.row-p.row)<=1&&abs(e.x-p.x)<=CW*1.5)hurt(e,900)
}
function hitShot(b,target){
 const armour=target.t===7&&target.hp>target.maxHp/2;
 const {trait,power,damage}=seeds[b.t],enemy=foeStats[target.t];
 const resist=enemy.trait==='shell'?enemy.power:0;
 hurt(target,max(1,Math.round((damage-resist)*(armour?.6:1)*(target.ward>0?.5:1))));
 if(b.ice)target.slow=max(target.slow,power||2.6);
 if(trait==='push')pushFoe(target,power);
 if(trait==='burn')ignite(target,power);
 if(trait==='splash')for(const e of game.foes)if(e!==target&&e.row===b.row&&abs(e.x-target.x)<=CW)hurt(e,power);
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
function foeSkill(e,dt){
 if(e.t>=11)return visitorStep(e,dt);
 if(![5,6,10].includes(e.t))return;
 e.skillTime-=dt;
 if(e.skillTime>0)return;
 if(e.t===6){
  e.skillTime+=2;
  const amount=min(16,e.maxHp-e.hp);
  if(e.slow<=0&&amount>0){e.hp+=amount;effect('heal',e.x,midY(e.row),.65,{amount})}
  return;
 }
 const king=e.t===10;
 e.skillTime+=king?12:7;
 for(const ally of game.foes)if(ally.hp>0&&(king||ally.row===e.row)){
  ally.haste=max(ally.haste,king?6:3);
 }
 effect('text',e.x,midY(e.row)-16,.95,{txt:king?'永夜号角！':'鼓舞！'});
 if(king)note('永夜号角！全场僵灵加速 6 秒',2.5);
}
function battleStep(dt){
 for(const b of game.shots){
   const nx=b.x+465*dt;
   // Process overlapping targets from left to right, once per projectile.
   do{
    let target=null;
    for(const e of game.foes){
     if(e.row!==b.row||e.hp<=0||e.x+34<b.x||e.x-34>nx||b.hits?.includes(e))continue;
     if(!target||e.x<target.x)target=e;
    }
    if(!target)break;
    hitShot(b,target);
    sound('hit');burst(b.x,b.y,b.hits?'#cb8dff':b.ice?'#80eeff':'#b5ff53',5,.7);
    b.dead=!b.hits||b.hits.push(target)>=(seeds[b.t].power||3)
   }
   while(!b.dead);
   b.x=nx;b.age+=dt;
 }
 game.shots=game.shots.filter(b=>!b.dead&&b.x<R+96);
 for(const e of game.foes){
   if(e.hp<=0)continue;
   foeStatuses(e,dt);e.slow=max(0,e.slow-dt);e.haste=max(0,e.haste-dt);e.flash=max(0,e.flash-dt);
 }
 for(const e of game.foes)if(e.hp>0&&!(e.freeze>0))foeSkill(e,dt);
 for(const e of game.foes){
   if(e.hp<=0)continue;
   if(e.freeze>0)continue;
   const enemy=foeStats[e.t];
   if(enemy.trait==='dash')e.cycle=(e.cycle+dt)%5;
   if(e.t===3)e.cycle=(e.cycle+dt)%4;
   let food=null;
   for(let p of game.plants)if(p.hp>0&&p.t!==4&&p.row===e.row&&e.x>=p.x-10&&e.x-p.x<=60&&(!food||p.x>food.x))food=p;
   if(food){
    if(!e.biting)e.bite=.23;
    e.biting=true;e.bite-=dt;
    if(e.bite<=0){
     e.bite+=.66;const stats=seeds[food.t];
     damagePlant(food,(isEnraged(e)?72:bitePower(e.t))-(stats.trait==='guard'?stats.power:0));
     if(enemy.trait==='thorn')e.hp=min(e.maxHp,e.hp+enemy.power);
     if(stats.trait==='thorns')hurt(e,stats.power);sound('chomp');
     if(food.t===8)hurt(e,28);
     burst(food.x+14,food.y,food.t===3?'#f6c852':'#80cc27',food.hp?3:12,food.hp?.45:1)
    }
   }else{
    e.biting=false;
    const v=(e.slow>0?(e.t===8?.82:enemy.trait==='cold'?enemy.power/100:.54):1)*(e.haste>0?1.4:1)*(isDashing(e)?(enemy.power||1.85):isEnraged(e)?1.5:1);
    e.stride+=5.9*dt*v;e.x-=e.speed*dt*v;
   }
 }
 game.plants=game.plants.filter(p=>p.hp>0);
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

