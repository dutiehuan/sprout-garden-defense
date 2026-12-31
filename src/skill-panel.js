// The skill tool stays on the lawn, even with no charge left.
function toggleSkill(){
 if(game.phase!=='play')return note(game.rules?'开始迎战后，点技能答题攒次数':'开始迎战后，点技能再点一株植物');
 if(cancelSkill())return;
 if(game.rules)return GameSettingsCampaign.open('skill');
 if(game.skillCd>0)return reject('技能冷却中，还需 '+Math.ceil(game.skillCd)+' 秒');
 if(!game.ticket)return reject('技能已用完 · 答对随机题可补充');
 game.pick=null;
 aimSkill();
}
function aimSkill(){
 game.aiming=true;
 note('点一株植物蓄力 · 点空地取消');
 sound('click');
}
function cancelSkill(){
 if(game.aiming){
  game.aiming=false;
  note('已取消选取，保留技能机会');
  return true;
 }
 const p=manualCaster();
 if(!p)return false;
 p.windup=null;
 note('已取消蓄力，保留技能机会');
 checkpoint();
 return true;
}
function chargeHint(p){return seeds[p.t].signature.name+' 蓄力中 · 再点技能取消'}
function targetSkill(point){
 const cell=cellAt(point.x,point.y),p=cell&&findPlant(cell);
 if(!p)return cancelSkill();
 game.aiming=false;
 // Manual targeting takes precedence over a random charge on this plant.
 // Never inherit its progress or bill the automatic cast to the player.
 p.windup={left:skillWindup,manual:true};
 // Announce once. The visible hint follows the live charge through speed
 // changes and checkpoint reloads, independently of the battle's tip timer.
 note(chargeHint(p),0);
 sound('plant:'+p.t+':charge');
}
// Draw above wandering enemies and falling sunlight, still in lawn space.
// Leave the bottom health strip clear. The ring also works without motion.
const skillReticle='M-46 -23V-34Q-46 -44 -36 -44H-24 M24 -44H36Q46 -44 46 -34V-23 M46 19V26Q46 36 36 36H24 M-24 36H-36Q-46 36 -46 26V19';
function drawSkillState(){
 if(panel||game.phase!=='play')return;
 const still=reducedGardenMotion.matches;
 let auto=0;
 for(const p of game.plants){
  if(game.aiming){
   at(p.x,p.y);
   path(skillReticle,null,'#164b49',9);
   path(skillReticle,null,'#ccff83',5);
   end();
  }
  const charge=p.windup;
  if(!charge)continue;
  const q=clamp(1-charge.left/skillWindup,0,1),manual=charge.manual;
  const color=manual?'#ffdd54':'#8cfff9',edge=-PI/2+TAU*q;
  // Leave space for the 8 px moving star at the bottom of the arc.
  const radius=40;
  at(p.x,p.y-8);
  disk(0,0,radius,manual?'#ffeb6740':'#86ffff32','#183a48',8);
  c.beginPath();c.arc(0,0,radius,-PI/2,edge);c.lineWidth=5;c.strokeStyle=color;c.stroke();
  if(manual||auto++<2){
   if(!still){
    disk(0,0,46,glow(0,0,46,'#fffffc00',color+'99'));
    const n=manual?9:5;
    for(let j=0;j<n;j++){
     const u=(q*1.7+j*.37)%1,a=j*TAU/n+u*.75,r=45-32*u;
     star(cos(a)*r,sin(a)*r,4+4*u,j%2?color:'#fffffa',a);
    }
   }
   star(cos(edge)*radius,sin(edge)*radius,8,'#fffffb',0);
  }
  if(manual)label('蓄力',0,23,21,'#fffcea','#563215',5);
  end();
 }
}

// Only shade the garden backdrop. The HUD, enemies and health bars keep
// their original contrast. No separate timers survive a pause or a replay.
function drawSkillTint(){
 if(panel||game.phase!=='play'||reducedGardenMotion.matches)return;
 const caster=manualCaster();
 let dim=caster?.windup?.left ? .27*(1-caster.windup.left/skillWindup) : 0;
 if(!caster)for(let i=game.fx.length-1;i>=0;i--){
  const f=game.fx[i];
  if(!f.impact?.manual)continue;
  dim=.27*(1-(f.dur-f.life)/.36);
  break;
 }
 if(dim>0){
  c.save();fade(dim);c.fillStyle='#172251';
  c.fillRect(0,0,view.width,view.height);
  c.restore();
 }
}

// The streaks are sampled analytically from the cast age. Their density
// cannot change the combat RNG or overflow the particle list.
function drawSkillLight(f,age,radius,slot){
 const {type,tier,manual,hits}=f.impact,color=skillColors[type];
 const power=1-age;
 c.save();c.globalCompositeOperation='lighter';
 if(!slot){
  const flare=radius*(manual?1.85:1.43);
  disk(0,0,flare,glow(0,0,flare,color+'b0',color+'00'));
 }
 if(age<.48&&manual){
  const t=age/.48;
  // Each affected lane gets its own beam, aligned with the original
  // contact point rather than the target's later knockback position.
  c.save();fade((1-t)**2);
  for(const h of hits){
   const x=h.x-f.x,y=midY(h.row)-f.y-25;
   if(abs(x)<42&&abs(y)<42)continue;
   if(type==='arc'){
    const bend=x*.55;
    for(const [paint,width] of [[color,15],['#fff',4]]){
     line(0,y,bend-16,y-19,paint,width);
     line(bend-16,y-19,bend+18,y+15,paint,width);
     line(bend+18,y+15,x,y,paint,width);
    }
   }else{
    line(0,y,x,y,color,21*power);
    line(0,y,x,y,'#fffbe6',7*power);
   }
  }
  c.restore();
 }
 const n=manual?18:4+tier*2;
 for(let i=0;i<n;i++){
  const a=i*TAU/n+age*(i%2?.5:-.35),dx=cos(a),dy=sin(a);
  const distance=radius*(.8+(i%5)*.29),tail=distance-(14+i%4*8)*power;
  const x=distance*dx,y=distance*dy;
  if(type==='shield'||type==='bloom'){
   const rise=age*50;
   star(x,y-rise,4+6*power,i%2?color:'#fff',a);
  }else{
   line(tail*dx,tail*dy,x,y,i%3?color:'#fffeea',2+power*3);
   if(i%3===0)star(x,y,6+power*6,'#fff',a);
  }
 }
 c.restore();
}
function drawSkillContact(type,color,u,manual){
 const n=manual?9:5;
 c.save();
 c.globalCompositeOperation='lighter';
 for(let i=0;i<n;i++){
  const a=i*TAU/n-.3,r=(15+Math.sqrt(u)*(38+i%3*12));
  const x=r*cos(a),y=r*sin(a)+(type==='fire'?-25*u:20*u*u);
  at(x,y,(1-u)*.68+.12,a+PI/2);
  if(type==='ice')path('M0 -22L6 2L0 12L-6 2Z',color,'#fff',3);
  else if(type==='fire'||type==='arc')path(impactGlyphs[type],color,'#fffbce',2);
  else star(0,0,15,color,a);
  end();
 }
 c.restore();
}
