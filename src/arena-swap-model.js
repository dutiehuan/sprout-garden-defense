// Attack and defence share the campaign's collision, plant, status and skill
// code. Only the synchronous call below borrows its current-battle bindings.
const ArenaSwapModel=(()=>{
 const rules=Object.freeze({seconds:90,life:3,gold:325,energy:48,cap:160,rate:6,skill:16,bossCd:22,columns:5});
 const fixed=[[18,3],[32,6],[58,10],[35,7],[110,30],[37,8],[49,10],[72,22],[77,22],[123,36],[134,38]];
 function cards(){
  return foeStats.map(f=>{
   const heavy=f.rank==='final',captain=f.rank==='mini',boss=!!f.rank||f.id===4;
   const cost=heavy?Math.min(160,95+Math.round(f.hp/52)):captain?52+Math.round(f.hp/30):
    13+Math.round(f.hp/12)+({dash:16,jump:9,rally:8,mend:6,shell:6,ward:7}[f.trait]||3);
   const [price,cd]=fixed[f.id]||[cost,heavy?40:captain?rules.bossCd:Math.ceil(cost/5)];
   return {...f,cost:price,cd:boss?Math.max(cd,rules.bossCd):cd,open:!!discovered(f.id),
    lead:boss?1.2:.7,shared:boss?rules.bossCd:0};
  });
 }
 const valid=(ids,pool,n)=>Array.isArray(ids)&&ids.length>0&&ids.length===Math.min(n,pool.length)&&
  new Set(ids).size===ids.length&&Array.from(ids).every(id=>pool.includes(id));
 function inBattle(state,fn){
  const saved=game,oldSpeed=speed,oldTip=tip,oldLeft=tipLeft;
  try{
   game=state;speed=1;tipLeft=0;
   return fn(state);
  }finally{
   game=saved;speed=oldSpeed;tip=oldTip;tipLeft=oldLeft;
  }
 }
 // All score calculations use tenths. Equal displayed totals always draw.
 function score(results){
  const totals=[0,0];
  for(const r of results){
   totals[r.attack-1]+=1000*r.leaks+(r.broken?rules.seconds*10-r.tenths:0);
   totals[r.defend-1]+=1000*r.life+r.kills*10;
  }
  return {totals:totals.map(v=>v/10),winner:totals[0]===totals[1]?0:totals[0]>totals[1]?1:2};
 }
 function create(first){
  if(first!==1&&first!==2)throw RangeError('请选择 P1 或 P2 先攻');
  let state=null,roster,frames=0,carry=0;
  const results=[];
  function start(deck,attackDeck){
   if(results.length>=2||state?.phase==='play')return false;
   roster=cards();
   if(!valid(deck,seeds.filter(s=>hasPlant(s.id)).map(s=>s.id),SLOT_COUNT)||
      !valid(attackDeck,roster.filter(f=>f.open).map(f=>f.id),5))return false;
   frames=carry=0;
   const attack=results.length?3-first:first;
   state={
    attack,defend:3-attack,round:1+results.length,deck:deck.slice(),attackDeck:attackDeck.slice(),
    phase:'play',paused:false,time:0,energy:rules.energy,gold:rules.gold,life:rules.life,leaks:0,kills:0,
    plants:[],foes:[],shots:[],drops:[],fx:[],incoming:[],carts:[],waveSerial:0,sky:3.8,harvest:0,
    cd:seeds.map(()=>0),attackCd:roster.map(()=>0),skillCd:0,ticket:1,armCherry:false,
    pick:null,aiming:false,attackPick:null,versus:{checkpoint(){}}
   };
   return true;
  }
  const live=()=>state?.phase==='play'&&!state.paused;
  const lane=row=>Number.isInteger(row)&&row>=0&&row<ROWS;
  const cell=(row,col)=>lane(row)&&Number.isInteger(col)&&col>=0&&col<rules.columns;
  function attackProblem(t){
   if(!live())return '对局未进行';
   if(!state.attackDeck.includes(t)||!discovered(t))return '请选已解锁的僵尸';
   if(state.attackCd[t]>0)return '冷却中，还需 '+Math.ceil(state.attackCd[t])+' 秒';
   if(state.energy+1e-8<roster[t].cost)return '进攻能量不足';
   return '';
  }
  function send(t,row){
   if(!lane(row))return '请选择第 1 至 5 行';
   const why=attackProblem(t);
   if(why)return why;
   if(state.incoming.some(e=>e.row===row))return '该行正在出场';
   const f=roster[t],duration=f.lead;
   state.energy=Math.max(0,state.energy-f.cost);
   if(f.shared)for(const id of state.attackDeck){
    if(roster[id].shared)state.attackCd[id]=Math.max(state.attackCd[id],f.shared);
   }
   state.attackCd[t]=f.cd;
   state.incoming.push({t,row,left:duration,duration});
   state.attackPick=null;
   sound('foe:'+t+':charge');
   return '';
  }
  function plantProblem(t){
   if(!live())return '对局未进行';
   if(t===SHOVEL)return '';
   if(!state.deck.includes(t)||!hasPlant(t))return '请先选植物';
   return inBattle(state,()=>cardProblem(t)||'');
  }
  function plant(t,row,col){
   if(!cell(row,col))return '只能种在左侧五列';
   const why=plantProblem(t);
   if(why)return why;
   return inBattle(state,()=>{
    const old=findPlant({row,col});
    if(old&&t!==SHOVEL)return '这里已经有植物了';
    if(!old&&t===SHOVEL)return '请选择要铲除的植物';
    game.pick=t;game.aiming=false;
    gardenInput('tile',{x:midX(col),y:midY(row)});
    return '';
   });
  }
  function cast(row,col){
   if(!live())return '对局未进行';
   if(!cell(row,col))return '请选择场上的植物';
   return inBattle(state,()=>{
    if(manualCaster())return '已有植物正在蓄力';
    if(!game.ticket||game.skillCd>0)return '技能冷却中';
    const p=findPlant({row,col});
    if(!p)return '请选择场上的植物';
    if(!signatureReady(p))return '暂无技能目标';
    game.pick=null;
    targetSkill({x:p.x,y:p.y});
    return '';
   });
  }
  function step(){
   const dt=1/60,s=state;
   s.time=++frames/60;
   s.energy=Math.min(rules.cap,s.energy+rules.rate*dt);
   for(const t of s.attackDeck)s.attackCd[t]=cooldownStep(s.attackCd[t],dt);
   if(s.skillCd>0)s.skillCd=cooldownStep(s.skillCd,dt);
   if(!s.skillCd)s.ticket=1;
   for(const f of s.incoming){
    f.left=cooldownStep(f.left,dt);
    if(f.left>0)continue;
    spawn(f.row,f.t,midX(rules.columns));
    sound('foe:'+f.t+':release');
   }
   s.incoming=s.incoming.filter(f=>f.left>0);
   const ticket=s.ticket;
   plantStep(dt,true);
   if(ticket&&!s.ticket)s.skillCd=rules.skill;
   // The campaign's lawn has nine columns. Keep all pickups and knockbacks
   // inside this smaller field. Drops are banked as soon as they land.
   for(const d of [...s.drops]){
    d.x=Math.min(d.x,L+rules.columns*CW-40);
    if(d.age>=d.duration)collect(d);
   }
   battleStep(dt);
   s.foes=s.foes.filter(e=>{
    e.x=Math.min(e.x,midX(rules.columns));
    // Stop charging leaks on the fatal crossing, even on a tied frame.
    if(e.x>L||!s.life)return true;
    s.life--;s.leaks++;
    burst(L+16,midY(e.row),'#ff774e',12);sound('warning');
    return false;
   });
   if(!s.life||frames>=rules.seconds*60){
    s.phase='done';
    const {attack,defend,life,kills,leaks}=s;
    results.push(Object.freeze({attack,defend,life,kills,leaks,broken:!life,tenths:Math.round(frames/6)}));
   }
  }
  function tick(seconds){
   if(!live()||!Number.isFinite(seconds)||seconds<=0)return;
   carry+=seconds*60;
   inBattle(state,()=>{
    while(carry>=1-1e-8&&live()){carry--;step()}
   });
  }
  return {start,plant,plantProblem,cast,send,attackProblem,tick,
   pause(value){if(state?.phase==='play')state.paused=!!value},
   paint(field){if(state)inBattle(state,s=>field.paint(s))},
   get state(){return state},get results(){return results.slice()}};
 }
 return {rules,cards,score,create,draw:(random=Math.random)=>random()<.5?1:2};
})();
