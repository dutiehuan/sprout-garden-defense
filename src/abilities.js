function healPlant(p,n){
 const amount=min(n,seeds[p.t].hp-p.hp);
 if(amount>0){p.hp+=amount;effect('heal',p.x,p.y,.72,{amount})}
}
function damagePlant(p,n){
 if(p.shield>0||p.hp<=0)return;
 p.hp=max(0,p.hp-n);p.flash=.16;
 if(!p.hp)sound('fall');
}
function burnPowers(e){
 // A hit refreshes three ticks on the existing clock. Compare each tick
 // separately so a weak shot can neither erase nor extend a stronger burn.
 // Old checkpoints have one power for all remaining ticks.
 const current=e.burnTime>0?e.burn:0;
 const next=e.burnTime>1?e.burnNext??current:0;
 const last=e.burnTime>2?e.burnLast??current:0;
 return [current,next,last];
}
function ignite(e,power){
 const [current,next,last]=burnPowers(e);
 e.burn=max(current,power);
 e.burnNext=max(next,power);
 e.burnLast=max(last,power);
 e.burnTime=3;
 if(!(e.burnTick>0))e.burnTick=1;
}
const foeEntryX=R+57;
function pushFoe(e,n){
 e.x=min(foeEntryX,e.x+n);e.biting=false;
}
// Seekers and burst rounds reacquire in flight. Keep the first body in
// spawn order on ties without allocating and sorting a crowd every tick.
function skillLock(p,scope){
 let best;
 for(const e of game.foes){
  if(e.hp<=0)continue;
  if(scope==='first'){
   if(e.row===p.row&&(!best||e.x<best.x))best=e;
  }else if(!best||e.hp>best.hp)best=e;
 }
 return best;
}
function signatureTargets(p,delivery){
 if(game.phase!=='play'||!p||p.hp<=0||!game.plants.includes(p))return null;
 const {scope,fx,flight}=seeds[p.t].signature;
 function covers(o){
  const d=abs(o.row-p.row);
  switch(scope){
   case 'self':return o===p;
   case 'first':case 'row':return !d;
   case 'band':return d<=1;
   case 'near':return d<=1&&abs(o.x-p.x)<=CW*1.5;
   default:return true;
  }
 }
 const landing=scope==='first'&&delivery?.aim&&flight!=='seek';
 if(!landing&&(scope==='first'||scope==='strong')){
  const e=skillLock(p,scope);
  return e?{foes:[e],allies:[]}:null;
 }
 let foes=game.foes.filter(e=>e.hp>0&&covers(e)&&
  (!delivery?.crossings||delivery.crossings.includes(e.waveId))&&
  (!delivery?.rain||delivery.rain[e.row].some(col=>abs(e.x-midX(col))<=CW*.65)));
 let contacts;
 if(landing){
  // "First" selects a destination at launch. Resolve each arrow against
  // the body nearest its landing point, even after a leap changes the lead.
  contacts=new Map();
  for(const x of delivery.volley||[delivery.aim.x]){
   if(x===null)continue;
   let target,nearest=Infinity;
   for(const e of foes){
    const d=abs(e.x-x);
    if(d<=34&&d<nearest){target=e;nearest=d}
   }
   if(target)contacts.set(target,(contacts.get(target)||0)+1);
  }
  foes=[...contacts.keys()];
 }
 // Cherries cannot be bitten or struck. They can cast, but cannot benefit
 // from a heal or shield while waiting to explode.
 const allies=game.plants.filter(o=>o.hp>0&&o.t!==4&&covers(o));
 // A target in range may already be fully protected or at the push limit.
 // Keep the ticket unless at least one part of this cast changes the battle.
 if(fx.gold||fx.refresh&&game.cd.some(t=>t>0)||
    allies.some(o=>fx.heal&&o.hp<seeds[o.t].hp||fx.shield>(o.shield||0))||
    foes.some(e=>fx.hit||fx.push&&e.x<foeEntryX||fx.slow>e.slow||
     fx.freeze>(e.freeze||0)||fx.mark>(e.mark||0)||fx.burn&&burnPowers(e).some(n=>n<fx.burn))){
  return {foes,allies,contacts};
 }
 return null;
}
function signatureReady(p){
 return !!signatureTargets(p);
}
// Cast visuals share the name tag's lifetime and the simulation clock.
// Keep the combat RNG and the number of particles independent of draw quality.
function skillImpact(fx,scope,manual){
 const type=fx.burn?'fire':fx.freeze||fx.slow?'ice':fx.mark?'arc':
  fx.hit||fx.push?'force':fx.shield?'shield':fx.heal?'bloom':'sun';
 const tier=manual||scope==='field'||scope==='garden'?3:scope==='row'||scope==='band'||scope==='near'?2:1;
 return {type,tier,manual,scope,hits:[],shake:manual&&!!fx.hit,heal:!!fx.heal};
}
function recordSkillHit(impact,e,before){
 // One readout per lane, at the contact position before any knockback.
 if(impact.hits.some(h=>h.row===e.row))return;
 impact.hits.push({x:e.x,row:e.row,damage:before-e.hp});
}
// The side rays spend the opening fifth of their flight separating from
// the centre. Each then sweeps both sides of its own lane. Drawing and
// collision use the same front; the luminous trail is not a hit box.
function rayProgress(q,side){
 return side?clamp((q-.2)/.8,0,1):q;
}
function sweepSkill(p,w,flight,q){
 const span=flight==='scatter'?1:0;
 const last=w.swept??0;
 w.crossings??=[];
 for(const e of game.foes){
  const side=abs(e.row-p.row);
  if(e.hp<=0||side>span||side&&q<.2||e.waveId&&w.crossings.includes(e.waveId))continue;
  const extent=e.x<p.x?p.x-L:foeEntryX-p.x,d=abs(e.x-p.x);
  if(d+34<extent*rayProgress(last,side)||d-34>extent*rayProgress(q,side))continue;
  // An id survives JSON save/restore. A replacement at the same coordinate
  // must not inherit the mark of an enemy killed before the pulse resolves.
  e.waveId??=++game.waveSerial;
  w.crossings.push(e.waveId);
 }
 w.swept=q;
}
// Aim is checkpoint-safe: no captured enemies or timers. A pitched round
// can miss a jump. A seeker adjusts its course each tick and still has to
// reach the selected body before it can apply the hit.
function guideSkill(p,w,dt){
 const {flight,duration,scope}=seeds[p.t].signature;
 if(w.left>duration+1e-8)return;
 // Lock a destination at release. A late arrival cannot summon a new
 // projectile at the instant of impact, even after a checkpoint reload.
 if(w.missed)return;
 const tracking=flight==='seek';
 const predict=e=>e.x-(e.biting||e.freeze>0?0:e.speed*w.left*speed);
 if(!w.launched){
  const targets=signatureTargets(p);
  if(!targets){w.missed=true;return}
  w.launched=true;
  if(flight==='arc'||flight==='burst'||flight==='straight'||tracking){
   const e=targets.foes[0];
   w.aim=tracking?{x:p.x,y:p.y}:{x:predict(e),y:midY(e.row)};
   if(flight==='burst')w.volley=[w.aim.x];
  }else if(flight==='rain'){
   // Fixed landing zones, one per occupied cell. Store only coordinates
   // so that an interrupted game never restores a stale enemy reference.
   w.rain=Array.from({length:ROWS},()=>[]);
   for(const e of targets.foes){
    const x=predict(e),slot=floor((x-L)/CW);
    if(!w.rain[e.row].includes(slot))w.rain[e.row].push(slot);
   }
  }
  sound('plant:'+p.t+':release');
 }
 if(flight==='pierce'||flight==='scatter')sweepSkill(p,w,flight,clamp(1-w.left/duration,0,1));
 if(w.volley&&w.volley.length<3&&1-w.left/duration>=w.volley.length*.19){
  const e=skillLock(p,scope);
  w.volley.push(e?predict(e):null);
 }
 if(tracking&&w.aim){
  const e=skillLock(p,scope);
  if(!e)return;
  const dx=e.x-w.aim.x,dy=midY(e.row)-w.aim.y;
  const part=min(1,dt/(w.left+dt),dt*4500/max(1,hypot(dx,dy)));
  w.aim.x+=part*dx;w.aim.y+=part*dy;
 }
}
function signatureCast(p,manual,delivery){
 if(manual&&!(game.ticket>0)||delivery?.missed)return false;
 const targets=signatureTargets(p,delivery);
 if(!targets)return false;
 const {flight,name,fx,scope}=seeds[p.t].signature;
 if(delivery&&flight==='seek'){
  const aim=delivery.aim,e=targets.foes[0];
  if(!aim||!e||hypot(e.x-aim.x,midY(e.row)-aim.y)>34)return false;
 }
 if(manual){game.ticket--;game.armCherry=false}
 const impact=skillImpact(fx,scope,manual);
 impact.row=p.row;
 const {foes,allies}=targets;
 if(fx.gold){game.gold+=fx.gold;game.harvest+=fx.gold}
 if(fx.refresh)game.cd=game.cd.map(v=>max(0,v-fx.refresh));
 for(const o of allies){
  if(fx.heal)healPlant(o,fx.heal);
  if(fx.shield)o.shield=max(o.shield||0,fx.shield);
 }
 const attacking=foes.length&&(fx.hit||fx.freeze||fx.push||fx.mark||fx.burn||fx.slow);
 if(attacking)for(const e of foes){
  const before=e.hp,damage=delivery?.volley?fx.hit*targets.contacts.get(e)/3:fx.hit;
  if(damage)hurt(e,damage);
  recordSkillHit(impact,e,before);
  if(fx.freeze)e.freeze=max(e.freeze||0,fx.freeze);
  if(fx.slow)e.slow=max(e.slow,fx.slow);
  if(fx.burn)ignite(e,fx.burn);
  if(fx.push)pushFoe(e,fx.push);
  if(fx.mark)e.mark=max(e.mark||0,fx.mark);
  effect(fx.burn?'flame':fx.slow||fx.freeze?'frost':'spark',e.x,midY(e.row),.42,
   {r:12,fill:'#fff897',vx:0,vy:-38,contactColor:skillColors[impact.type]});
 }
 p.kick=1;burst(p.x,p.y,skillColors[impact.type],12);
 effect('text',p.x,p.y-25,1.22,{txt:(manual?'★ ':'✦ ')+name,impact});
 sound('plant:'+p.t+':hit');
 return true;
}
const skillColors={fire:'#ff693c',ice:'#48deff',arc:'#d48cff',force:'#ffbc39',shield:'#59adff',bloom:'#58f7ac',sun:'#ffe060'};
const impactGlyphs={
 fire:'M0 -19 Q-2 -7 8 -2 L11 -10 Q23 9 0 15 Q-22 10 -9 -9 L-7 -2Z',
 ice:'M0 -15V15 M-13 -7.5L13 7.5 M-13 7.5L13 -7.5',
 arc:'M4 -18L-12 3H-2L-5 17L12 -5H3Z',
 force:'M0 -16L4 -4L16 0L4 4L0 16L-4 4L-16 0L-4 -4Z',
 shield:'M0 -15L14 -9L12 5L0 17L-12 5L-14 -9Z',
 bloom:'M-4 -13H4V-4H13V4H4V13H-4V4H-13V-4H-4Z',
 sun:'M0 -15L5 -6L14 -5L9 2L10 12L0 8L-10 12L-9 2L-14 -5L-5 -6Z'
};
// The same windup that drives collision also drives the flight. There is
// no independent animation queue that can outlive a cancel, pause or dig.
function drawSkillFlights(){
 let visible=0;
 for(const p of game.plants){
  const w=p.windup;
  if(!w?.launched)continue;
  // Keep every live trajectory. In a crowd trim the extra tails, never
  // the projectile heads or the area a player needs to see.
  const compact=!w.manual&&visible>=3;
  if(!visible){
   c.save();c.beginPath();
   for(let row=0;row<ROWS;row++)c.rect(L,midY(row)-58,R-L,99);
   c.clip();
  }
  visible++;
  const {flight,duration,scope,fx}=seeds[p.t].signature;
  const q=clamp(1-w.left/duration,0,1),color=seeds[p.t].color||skillColors[skillImpact(fx,scope,w.manual).type];
  const still=typeof reducedGardenMotion!=='undefined'&&reducedGardenMotion.matches;
  const {x,y}=p;
  function dart(X,Y,angle,size=1){
   at(X,Y,size,angle);
   if(!still&&!compact)path('M-55 0Q-23 -4 -15 -9L13 0L-15 9Q-23 4 -55 0Z',color+'ac');
   disk(0,0,14,'#26395d');
   disk(0,0,10,color,'#fff6d0',2.5);
   if(!compact)star(-1,-2,9,'#fff',q*PI);
   end();
  }
  if(w.aim){
   const dx=w.aim.x-x,dy=w.aim.y-y;
   if(flight==='seek')dart(w.aim.x,w.aim.y,Math.atan2(dy,dx));
   else if(flight==='arc'){
    const lift=min(y-T-14,57+abs(dx)*.13);
    oval(w.aim.x,w.aim.y+18,24,8,null,color,3);
    dart(x+dx*q,y-lift*4*q*(1-q),Math.atan2(4*lift*(2*q-1),dx),1.4);
   }else{
    const n=flight==='burst'?3:1;
    for(let i=0;i<n;i++){
     const u=(q-i*.19)/(1-i*.19);
     const to=w.volley?w.volley[i]:w.aim.x;
     if(u>=0&&to!=null)dart(mix(x,to,u),y+(i===1?-1:i===2?1:0)*20*sin(u*PI),to<x?PI:0,n===3?.88:1.35);
    }
   }
  }else if(flight==='rain'){
   // One falling star per occupied tile at most, even in a crowd.
   for(let row=0;row<ROWS;row++)for(const col of w.rain[row]){
    const X=midX(col),Y=midY(row);
    oval(X,Y+13,CW*.65,10,null,color,2);
    // A foe just entering the garden can occupy the next tile. Preserve
    // the actual impact radius and point outwards from the clipped edge.
    if(X<L||X>R){
     const right=X>R;
     dart(right?R-14:L+14,Y+8-48*(1-q),right?0:PI,.82);
    }else dart(X+42*(1-q),Y-min(95,Y-T-14)*(1-q),1.99,.82);
   }
  }else if(flight==='scatter'||flight==='pierce'){
   const span=flight==='scatter'?1:0;
   for(let row=max(0,p.row-span);row<=min(ROWS-1,p.row+span);row++){
    const dy=midY(row)-y;
    const u=rayProgress(q,dy),Y=y+dy*min(1,q*5);
    if(dy){
     line(x,y,x,Y,color+'86',8);line(x,y,x,Y,'#ffffe9',2);
     if(q<.2){dart(x,Y,Math.sign(dy)*PI/2);continue}
    }
    for(const edge of [L,foeEntryX]){
     const X=mix(x,edge,u);
     line(x,Y,X,Y,color+'86',8);line(x,Y,X,Y,'#ffffe9',2);
     dart(X,Y,edge<x?PI:0);
    }
   }
   for(const e of game.foes)if(e.hp>0&&e.waveId&&w.crossings?.includes(e.waveId))
    star(e.x,midY(e.row)-18,13,color,q*PI);
  }else if(flight==='bloom'){
   for(const a of game.plants){
    if(a.hp<=0||scope==='self'&&a!==p||scope==='row'&&a.row!==p.row||
       scope==='near'&&(abs(a.row-p.row)>1||abs(a.col-p.col)>1))continue;
    oval(a.x,a.y+29,15+22*q,7+5*q,null,'#283d56',7);
    oval(a.x,a.y+29,15+22*q,7+5*q,null,color,4);
    star(a.x+23,a.y+25-q*44,15,'#283d56',q);
    star(a.x+23,a.y+25-q*44,11,color,q);
   }
  }else{
   const band=scope==='band',radius=band?R-L:CW*1.5;
   for(let row=max(0,p.row-1);row<=min(ROWS-1,p.row+1);row++){
    const cy=midY(row)+14;
    const wide=flight==='fuse'?1:q;
    const lo=max(L,x-radius*wide),hi=min(R,x+radius*wide);
    oval((lo+hi)/2,cy,(hi-lo)/2,17,null,'#283d56',7);
    oval((lo+hi)/2,cy,(hi-lo)/2,17,color+'32',color,4);
    if(flight==='fuse')for(let j=0;j<3;j++){
     const X=mix(lo,hi,(j+.5)/3);
     dart(X,cy-53*max(0,1-q*1.9),PI/2,.8);
     if(q>.53)disk(X,cy,10+31*(1-q),null,'#ffffbb',3);
    }
   }
  }
 }
 if(visible)c.restore();
}
// Reserve the large effects for the newest manual cast and two automatic
// casts. Other casters still signal the release and each affected lane.
// A crowded volley gets one name and one damage number per lane. Keep the
// same particles and combat RNG even when the extra labels are suppressed.
function drawSkillImpacts(first){
 const casts=[];
 let manual;
 for(let i=game.fx.length-1;i>=first;i--){
  const f=game.fx[i];
  if(!f.impact)continue;
  if(f.impact.manual)manual??=f;
  else if(casts.length<3&&!casts.some(o=>o.impact.row===f.impact.row))casts.push(f);
 }
 if(manual)casts.unshift(manual);
 const names=[],readouts=[];
 c.save();c.beginPath();
 // Leave the health strip at the foot of each lane unobscured.
 for(let row=0;row<ROWS;row++)c.rect(L,midY(row)-58,R-L,99);
 c.clip();
 let auto=0,slot=0;
 for(const f of casts){
  const {row}=f.impact;
  if(names[row])continue;
  if(!f.impact.manual&&++auto>2)break;
  names[row]=f;
  const q=1-f.life/f.dur;
  at(f.x,f.y);fade(min(1,(1-q)*2.5));
  drawSkillImpact(f,q,readouts,slot++);
  end();
 }
 for(let i=first;i<game.fx.length;i++){
  const f=game.fx[i];
  if(!f.impact||names[f.impact.row]===f)continue;
  const t=f.dur-f.life;
  if(t>=.42)continue;
  const color=skillColors[f.impact.type];
  c.save();fade(min(1,(.42-t)*6));
  disk(f.x,f.y+25,26,null,'#283d56',7);
  disk(f.x,f.y+25,26,null,color,4);
  for(const hit of f.impact.hits){
   const x=clamp(hit.x,L+20,R-20),y=midY(hit.row);
   star(x,y,20,color);star(x,y,13,'#fff');
  }
  c.restore();
 }
 for(const f of names)if(f){
  const w=(f.txt.length+1)*14;
  const y=f.y+25+(f.impact.heal?19:-25)-10*(1-f.life/f.dur);
  c.save();fade(min(1,f.life*2));
  label(f.txt,clamp(f.x,L+w,R-w),y,f.impact.manual?29:25,'#fffde6','#492343',6);
  c.restore();
 }
 for(const hit of readouts)if(hit?.damage){
  const {row,damage,manual,t}=hit;
  const caster=names[row];
  let x=clamp(hit.x,L+54,R-54);
  // A combined heal and hit can place both numbers over the caster.
  if(caster?.impact.heal&&abs(x-caster.x)<96)x=caster.x+(caster.x<midX(4)?110:-110);
  const below=caster&&!caster.impact.heal&&abs(x-caster.x)<210;
  const rise=Math.sqrt(t/.78);
  c.save();fade(min(1,(.78-t)*4));
  label('−'+damage,x,midY(row)+(below?20-11*rise:-14-21*rise),manual?31:25,'#fffdeb','#4d2046',5);
  c.restore();
 }
 c.restore();
}
function drawSkillImpact(f,q,readouts,slot){
 const {type,tier,hits,manual}=f.impact,color=skillColors[type];
 const t=q*f.dur,age=min(1,t/.64);
 const still=typeof reducedGardenMotion!=='undefined'&&reducedGardenMotion.matches;
 if(age<1){
  const radius=still?36:27+(26+tier*16)*Math.sqrt(age);
  at(0,25);fade(1-age*age);
  if(!still&&typeof drawSkillLight==='function')drawSkillLight(f,age,radius,slot);
  disk(0,0,radius,color+'25',color,7-4*age);
  disk(0,0,radius-5,null,'#ffffde',2.5);
  if(tier>1&&!still)oval(0,8,radius*1.27,radius*.46,null,color,4,-.21);
  const n=2+tier*2;
  for(let j=0;j<n;j++){
   const a=j*TAU/n+(still?0:age*.85);
   at(cos(a)*radius,sin(a)*radius,.49+.24*(1-age),a+PI/2);
   path(impactGlyphs[type],type==='ice'?null:color,'#fffde1',type==='ice'?5:2.5);
   end();
  }
  end();
 }
 if(t<.78)for(const hit of hits){
  if(readouts[hit.row])continue;
  readouts[hit.row]={...hit,t,manual};
  if(t>=.32)continue;
  const x=clamp(hit.x,L+42,R-42)-f.x,y=midY(hit.row)-f.y;
  at(x,y);
  const u=still?.48:t/.32;
  fade(1-(t/.32)**2);
  if(!still&&typeof drawSkillContact==='function')drawSkillContact(type,color,u,manual);
  disk(0,0,15+33*u,null,color,6-4*u);
  star(0,0,(1-u)*51,color,u*.7);
  star(0,0,(1-u)*39,'#fff',u*.7+PI/4);
  end();
 }
}
function skillStep(p,dt,random=Math.random){
 // The battle clock runs twice as fast at 2×. A player still gets 0.8 s
 // to see the charge and cancel it, even when the speed changes mid-cast.
 const pending=p.windup;
 if(pending){
  pending.left=cooldownStep(pending.left,dt/speed);
  guideSkill(p,pending,dt/speed);
  if(!pending.left){
   p.windup=null;
   // Recompute targets on release. A shot, a heal or a push may have
   // invalidated the entire cast while the plant was charging.
   const fired=signatureCast(p,pending.manual,pending);
   if(pending.manual){
    if(fired)game.skillCd=skillRecovery;
    else note('没有有效目标，保留技能机会');
   }
  }
 }
 // Carry the fraction of this frame after the roll into the next cycle.
 // A roll already due on entry has no overdue time to bank.
 const left=p.roll>0?p.roll-dt:0;
 if(left>=1e-8){p.roll=left;return}
 p.roll=p.t===4?999:8+random()*4+(left<=-1e-8?left:0);
 if(random()<.25&&!pending&&signatureReady(p)){
  p.windup={manual:false,left:skillWindup};
  sound('plant:'+p.t+':charge');
 }
}
const skillWindup=.8,skillRecovery=2;
function manualCaster(){return game.plants.find(p=>p.windup?.manual)}
function foeStatuses(e,dt){
 // Projectiles have already landed. A barrier cast later in this step
 // starts protecting against shots on the next frame.
 if(e.ward>0)e.ward=cooldownStep(e.ward,dt);
 if(e.burnTime>0){
  e.burnTick-=dt;
  if(e.burnTick<1e-8){
   e.burnTime--;e.burnTick+=1;hurt(e,e.burn);
   e.burn=e.burnNext??e.burn;
   e.burnNext=e.burnLast;
   effect('flame',e.x,midY(e.row),.33);
  }
 }
}
// A jump is resolved before this frame's bite, including newly planted walls.
function blocksLane(p,e){
 return p.hp>0&&p.t!==4&&p.row===e.row&&e.x>=p.x-10;
}
const biteReach=60;
function foeFronts(e){
 const fronts=new Array(ROWS);
 for(const p of game.plants){
  if(p.hp<=0||p.t===4||(foeStats[e.t].rank!=='final'&&p.row!==e.row))continue;
  if(!fronts[p.row]||p.col>fronts[p.row].col)fronts[p.row]=p;
 }
 return fronts;
}
function strikeFronts(e,power){
 let struck=false;
 for(const p of foeFronts(e))if(p){
  struck=true;
  damagePlant(p,power);
  effect('foeStrike',p.x,p.y,.46,{t:e.t,ground:true,color:foeSigns[e.t].color});
 }
 return struck;
}
// Resolve a skill on the same frame as the last tick of slow or protection.
// Keep genuine fractional overshoot from a saved timer for the next cycle.
function foeSkillDue(e,dt,period){
 e.skillTime-=dt;
 if(abs(e.skillTime)<1e-8)e.skillTime=0;
 if(e.skillTime>0)return false;
 e.skillTime+=period;
 return true;
}
const visitorPeriods={mend:6,jump:6,rally:8,wave:10,eclipse:8,gust:7,ward:9,nova:10};
function jumpLanding(e){
 let landing=e.x-foeStats[e.t].power;
 for(const p of game.plants)if(blocksLane(p,e)){
  if(e.x-p.x<=biteReach)return e.x;
  landing=max(landing,p.x+biteReach);
 }
 return landing;
}
function visitorStep(e,dt){
 const {trait,power,rank}=foeStats[e.t];
 const cd=visitorPeriods[trait];
 if(!cd||!foeSkillDue(e,dt,cd))return;
 const here=o=>o.hp>0&&(rank==='final'||o.row===e.row);
 let struck=false;
 if(trait==='jump'){
  // Last frame's bite target may have died or been dug up.
  if(e.slow>0){e.tell=null;return}
  const landing=jumpLanding(e);
  if(landing===e.x){e.tell=null;return}
  effect('foeStrike',e.x,midY(e.row),.32,{t:e.t,distance:e.x-landing,color:foeSigns[e.t].color});
  e.x=landing;e.biting=false;struck=true;
 }
 if(trait==='mend'&&e.slow>0){e.tell=null;return}
 for(const ally of game.foes.filter(here)){
  if(trait==='mend'){
   const amount=min(ally.maxHp-ally.hp,power);
   if(amount){struck=true;ally.hp+=amount;effect('heal',ally.x,midY(ally.row),.6,{amount})}
  }
  if(trait==='rally'||trait==='nova'){struck=true;ally.haste=max(ally.haste,trait==='nova'?3:power)}
  if(trait==='ward'){struck=true;ally.ward=max(ally.ward||0,power)}
 }
 if(trait==='eclipse'){struck=game.gold>0;game.gold=max(0,game.gold-power)}
 if(trait==='gust')for(const p of game.plants)if(p.t!==4&&here(p)){struck=true;p.timer+=power}
 if(trait==='wave'||trait==='nova')struck=strikeFronts(e,power)||struck;
 if(struck)foeResolve(e);
 else e.tell=null;
}
function bitePower(id){
 const {trait,power}=foeStats[id];
 return trait==='bite'?power:trait==='thorn'?36+power:36;
}

