// One lawn per round. The host owns time and calls paint inside inBattle.
// Only the ground is cached. The six columns share the input projection,
// but each actor has its own isotropic transform around its contact point.
function arenaSwapField(canvas){
 const cols=ArenaSwapModel.rules.columns,right=L+(cols+1)*CW,gate=right-CW;
 const ctx=canvas.getContext('2d'),ground=document.createElement('canvas');
 const flash=document.createElement('canvas'),tracks=new WeakMap();
 let sx,sy,unit,closed=false;
 function actor(x,y,size=1){
  at(x,y,size*unit/sx,0,size*unit/sy);
 }
 function grass(){
  const random=seeded(4137);
  c.fillStyle=grad(T,B-T,'#7ac343','#5cad42','#499946');
  c.fillRect(L,T,gate-L,B-T);
  for(let row=0;row<ROWS;row++){
   const y=T+CH*row;
   const light=grad(y,CH,'#c6e966','#9ada50','#85c84c');
   const dark=grad(y,CH,'#aadc54','#89ce49','#73bb4b');
   for(let col=0;col<cols;col++){
    const x=L+CW*col;
    box(x+1,y+1,CW-2,CH-3,7,(row+col)%2?dark:light);
    line(x+8,y+3,x+CW-8,y+3,'#edfca365',2);
    for(let n=0;n<12;n++){
     const dx=x+8+random()*(CW-16),dy=y+9+random()*(CH-16);
     if(n%4)oval(dx,dy,2+random()*5,1+random()*2,n%2?'#ffffb845':'#438a342e');
     else{
      actor(dx,dy,.5+random()*.36);
      path('M-11 2L-15 -7L-5 -2Q-6 -9 -1 -14L1 -3L10 -9L6 2Z','#438f3870');
      path('M-7 2L-4 -5L0 1L5 -6L5 2Z','#d9fb6699');
      end();
     }
    }
    if((col+row*2)%4===1){
     actor(x+CW-16,y+17,.85);
     daisy(0,0,7,'#fffbd3',random()*PI);daisy(-13,6,4);
     end();
    }
   }
   // The amber trail leads to the attackers' controls. It never accepts seeds.
   box(gate,y,CW,CH,0,grad(y,CH,'#e7ae6d','#fbd18d','#d69b60'),'#a36b43',2);
   for(let i=0;i<8;i++){
    const x=gate+12+random()*(CW-24),v=y+8+random()*(CH-16);
    oval(x,v,3+random()*7,3,'#b3754259');
    oval(x,v-2,3+random()*6,2,'#ffeab4b0');
   }
   actor(midX(cols),midY(row));
   path('M-4 -20L-24 0L-4 20M19 -20L-1 0L19 20',null,'#a15a38a0',10);
   path('M-4 -22L-24 -2L-4 18M19 -22L-1 -2L19 18',null,'#ffefb8',6);
   end();
   for(const x of [L+3,gate]){
    line(x,y,x,y+CH,x===gate?'#825334':'#1d7957',7);
    line(x,y+9,x,y+CH-9,x===gate?'#ffdf82':'#d7fb94',3);
   }
  }
 }
 function resize(){
  const bounds=canvas.getBoundingClientRect(),dpr=min(3,window.devicePixelRatio||1);
  const w=Math.round(bounds.width*dpr),h=Math.round(bounds.height*dpr);
  if(!w||!h)return false;
  if(ground.width===w&&ground.height===h&&sx)return true;
  canvas.width=ground.width=w;canvas.height=ground.height=h;
  sx=w/(right-L);sy=h/(B-T);unit=min(sx,sy);
  flash.width=flash.height=Math.ceil(192*unit);
  c=ground.getContext('2d');c.lineJoin=c.lineCap='round';
  c.setTransform(sx,0,0,sy,-L*sx,-T*sy);
  grass();
  return true;
 }
 function markTiles(s){
  if(s.pick===null||s.aiming||s.pick===SHOVEL)return;
  const occupied=new Set(s.plants.map(p=>p.row*cols+p.col));
  for(let row=0;row<ROWS;row++)for(let col=0;col<cols;col++){
   if(occupied.has(row*cols+col))continue;
   box(L+CW*col+5,T+CH*row+5,CW-10,CH-10,11,'#fbffb938','#fffeca',3);
   actor(midX(col),midY(row));
   path('M-12 0H12M0 -12V12',null,'#377938b0',7);
   path('M-12 -1H12M0 -13V11',null,'#fbffcc',4);
   end();
  }
 }
 // Match the original plant clock, including the last part of a charge
 // *before* missile delivery. A removed plant can never lend a pose to a
 // replacement because tracks are keyed by the instance, not the cell.
 function pose(p,s){
  let entry=tracks.get(p);
  if(!entry){
   const track=peoplePlantTrack(1);
   track.step(p.anim+s.time);
   entry={track,time:s.time,kick:0,flash:0};
   tracks.set(p,entry);
  }
  const {track}=entry,dt=s.time-entry.time,w=p.windup,seed=seeds[p.t];
  track.step(dt);
  if(p.flash>entry.flash)track.react({kind:'hurt',damage:1,player:0},.16-p.flash);
  if(entry.windup!==w){
   if(entry.windup&&!entry.windup.launched)track.interrupt(0);
   if(w&&!w.missed)track.channel(0,0,max(0,w.left-seed.signature.duration)/.64);
   entry.windup=w;
  }
  if(w?.missed)track.interrupt(0);
  const spread=seed.flight==='scatter'?1:0;
  const ready=p.timer>0&&p.timer<=.11&&seed.shot&&
    s.foes.some(e=>e.hp>0&&abs(e.row-p.row)<=spread&&e.x>=p.x-10);
  if(ready){
   // Keep the initial lead. Re-arming every paint would keep the crown
   // pinned at the first frame instead of winding back towards release.
   if(!entry.ready)track.fire(0,{duration:p.timer/.3});
  }else if(p.kick>entry.kick){
   // A new target may enter an idle lane with a ready shot. React on this
   // frame instead of inventing a delay between the projectile and recoil.
   track.fire(0,{duration:0});
  }
  entry.ready=ready;entry.kick=p.kick;entry.flash=p.flash;entry.time=s.time;
  return track.pose(0,p.t,reducedGardenMotion.matches);
 }
 function plant(p,s){
  const seed=seeds[p.t],motion=pose(p,s),accent=seed.color||seed.tint;
  const scale=seed.shape==='herb'?.73:seed.shape==='pearl'?.79:.9;
  const growth=p.age<.28?.32+.68*sin(p.age/.28*PI/2)+.13*sin(p.age/.28*PI):1;
  actor(p.x,p.y);
  shadow(0,40,39*growth,9);
  if(p.t===4)disk(0,0,54,glow(0,0,54,'#ffed63','#ff301000'));
  at(0,42-39*scale*growth,scale*growth);
  if(motion.hit){
   // drawPeoplePlant uses source-atop for the hit tint. Isolate the hurt
   // silhouette so it cannot paint an opaque red square over the grass.
   const old=c;
   c=flash.getContext('2d');c.setTransform(1,0,0,1,0,0);
   c.clearRect(0,0,flash.width,flash.height);c.lineJoin=c.lineCap='round';
   c.setTransform(unit,0,0,unit,96*unit,96*unit);
   drawPeoplePlant(p.t,motion,accent,1);
   c=old;c.drawImage(flash,-96,-96,flash.width/unit,flash.height/unit);
  }else drawPeoplePlant(p.t,motion,accent,1);
  end();
  if(p.shield>0)disk(0,0,48,'#a0fffa38','#f7ffff',3);
  if(p.hp<seed.hp)bar(0,49,p.hp/seed.hp);
  end();
 }
 function reticle(p,s){
  if(!s.aiming&&s.pick!==SHOVEL&&!p.windup)return;
  actor(p.x,p.y);
  if(s.aiming||s.pick===SHOVEL){
   path(skillReticle,null,'#174341',10);
   path(skillReticle,null,s.aiming?'#ebff98':'#ff9c6c',5);
  }
  if(p.windup){
   const q=clamp(1-p.windup.left/skillWindup,0,1),edge=TAU*q-PI/2;
   disk(0,-3,45,null,'#233749',8);
   c.beginPath();c.arc(0,-3,45,-PI/2,edge);
   paintShape(null,p.windup.manual?'#ffdc54':'#7bffff',5);
   star(cos(edge)*45,sin(edge)*45-3,8,'#ffffee',edge);
  }
  end();
 }
 function foe(e,progress=1){
  const y=midY(e.row),boss=foeStats[e.t].rank==='final'||e.t===4;
  actor(e.x,y+9*unit/sy,(boss?.74:.82)*progress);
  c.translate(-e.x,-y);
  foeArt(e,ambient,progress<1);
  end();
 }
 function arrive(entry){
  const {row,t}=entry,q=clamp(1-entry.left/entry.duration,0,1);
  const x=midX(cols),y=midY(row),hp=foeStats[t].hp;
  box(gate+4,y-CH/2+4,CW-8,CH-8,10,'#9f33466e','#fff3b9',4);
  actor(x,y);
  const radius=48,angle=q*TAU-PI/2;
  disk(0,0,radius,'#59294ba0','#562843',8);
  c.beginPath();c.arc(0,0,radius,-PI/2,angle);
  paintShape(null,'#ffce47',5);
  star(cos(angle)*radius,sin(angle)*radius,10,'#fffdde',angle);
  end();
  const stride=reducedGardenMotion.matches?q*PI:q*TAU*1.5;
  const slide=reducedGardenMotion.matches?0:(1-q)**2*CW*.46;
  foe({t,row,x:x+slide,hp,maxHp:hp,stride,seed:t,slow:0,cycle:0},.54+.46*q);
 }
 function paint(state){
  if(closed)return;
  const previous=c,clock=ambient;
  try{
   if(!resize())return;
   c=ctx;ambient=state.time;
   c.setTransform(1,0,0,1,0,0);c.drawImage(ground,0,0);
   c.setTransform(sx,0,0,sy,-L*sx,-T*sy);
   c.lineCap=c.lineJoin='round';
   markTiles(state);
   for(const incoming of state.incoming)arrive(incoming);
   for(const p of state.plants)plant(p,state);
   for(const e of state.foes)if(e.hp>0)foe(e);
   foeSkillFX.warnings(state.foes);
   drawFX(null);
   for(const p of state.plants)reticle(p,state);
  }finally{ambient=clock;c=previous}
 }
 return {paint,destroy(){
  closed=true;
  ground.width=flash.width=0;
 }};
}
