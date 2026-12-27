function healPlant(p,n){
 const amount=min(n,seeds[p.t].hp-p.hp);
 if(amount>0){p.hp+=amount;effect('heal',p.x,p.y,.72,{amount})}
}
function damagePlant(p,n){
 if(p.shield>0||p.hp<=0)return;
 p.hp=max(0,p.hp-n);p.flash=.16;
}
function ignite(e,power){
 e.burn=power;e.burnTime=3;
 if(!(e.burnTick>0))e.burnTick=1;
}
function pushFoe(e,n){
 e.x=min(R+57,e.x+n);e.biting=false;
}
function signatureTargets(p){
 const scope=seeds[p.t].signature.scope;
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
 let foes=game.foes.filter(e=>e.hp>0&&covers(e));
 if(scope==='first')foes=foes.sort((a,b)=>a.x-b.x).slice(0,1);
 if(scope==='strong')foes=foes.sort((a,b)=>b.hp-a.hp).slice(0,1);
 return {foes,allies:game.plants.filter(o=>o.hp>0&&covers(o))};
}
function signatureReady(p){
 if(game.phase!=='play'||!p||p.hp<=0||!game.plants.includes(p))return false;
 const {fx}=seeds[p.t].signature;
 const {foes,allies}=signatureTargets(p);
 return !!(fx.gold||fx.shield||foes.length&&(fx.hit||fx.freeze||fx.push||fx.mark||fx.burn||fx.slow)||
   fx.heal&&allies.some(o=>o.hp<seeds[o.t].hp)||fx.refresh&&game.cd.some(t=>t>0));
}
function signatureCast(p,manual){
 if(manual&&game.ticket!==1||!signatureReady(p))return false;
 if(manual){game.ticket=0;game.armCherry=false}
 const {name,fx}=seeds[p.t].signature;
 const {foes,allies}=signatureTargets(p);
 if(fx.gold){game.gold+=fx.gold;game.harvest+=fx.gold}
 if(fx.refresh)game.cd=game.cd.map(v=>max(0,v-fx.refresh));
 for(const o of allies){
  if(fx.heal)healPlant(o,fx.heal);
  if(fx.shield)o.shield=max(o.shield||0,fx.shield);
 }
 if(fx.hit||fx.freeze||fx.push||fx.mark||fx.burn||fx.slow)for(const e of foes){
  if(fx.hit)hurt(e,fx.hit);
  if(fx.freeze)e.freeze=max(e.freeze||0,fx.freeze);
  if(fx.slow)e.slow=max(e.slow,fx.slow);
  if(fx.burn)ignite(e,fx.burn);
  if(fx.push)pushFoe(e,fx.push);
  if(fx.mark)e.mark=max(e.mark||0,fx.mark);
  effect(fx.burn?'flame':fx.slow||fx.freeze?'frost':'spark',e.x,midY(e.row),.42,{r:12,fill:'#fff897',vx:0,vy:-38});
 }
 p.kick=1;burst(p.x,p.y,'#ffe060',12);
 effect('text',p.x,p.y-25,1.22,{txt:(manual?'★ ':'✦ ')+name});
 if(manual)sound('coin');
 return true;
}
function skillStep(p,dt,random=Math.random){
 if(p.shield>0)p.shield=max(0,p.shield-dt);
 p.roll-=dt;
 if(p.roll>0)return;
 p.roll=p.t===4?999:8+random()*4;
 if(random()<.25)signatureCast(p,false);
}
function foeStatuses(e,dt){
 for(const key of ['freeze','mark','ward'])if(e[key]>0)e[key]=max(0,e[key]-dt);
 if(e.burnTime>0){
  e.burnTick-=dt;
  if(e.burnTick<1e-8){
   e.burnTime--;e.burnTick+=1;hurt(e,e.burn);
   effect('flame',e.x,midY(e.row),.33);
  }
 }
}
function visitorStep(e,dt){
 const {trait,power,rank}=foeStats[e.t];
 const cd={mend:6,jump:6,rally:8,wave:10,eclipse:8,gust:7,ward:9,nova:10}[trait];
 if(!cd)return;
 e.skillTime-=dt;if(e.skillTime>0)return;e.skillTime+=cd;
 const here=o=>o.hp>0&&(rank==='final'||o.row===e.row);
 if(trait==='jump'){
  if(e.slow>0||e.biting)return;
  const stops=game.plants.filter(p=>p.t!==4&&here(p)&&p.x+60<=e.x).map(p=>p.x+60);
  e.x=max(e.x-power,...stops);
 }
 if(trait==='mend'&&e.slow>0)return;
 for(const ally of game.foes.filter(here)){
  if(trait==='mend'){
   const amount=min(ally.maxHp-ally.hp,power);
   if(amount){ally.hp+=amount;effect('heal',ally.x,midY(ally.row),.6,{amount})}
  }
  if(trait==='rally'||trait==='nova')ally.haste=max(ally.haste,trait==='nova'?3:power);
  if(trait==='ward')ally.ward=max(ally.ward||0,power);
 }
 if(trait==='eclipse')game.gold=max(0,game.gold-power);
 const plants=game.plants.filter(p=>p.t!==4&&here(p));
 if(trait==='gust')for(const p of plants)p.timer+=power;
 if(trait==='wave'||trait==='nova')for(let row=0;row<ROWS;row++){
  const front=plants.filter(p=>p.row===row).sort((a,b)=>b.col-a.col)[0];
  if(front){damagePlant(front,power);effect('flame',front.x,front.y,.5)}
 }
 effect('text',e.x,midY(e.row)-16,.95,{txt:foeStats[e.t].name});
}
function bitePower(id){
 const {trait,power}=foeStats[id];
 return trait==='bite'?power:trait==='thorn'?36+power:36;
}

