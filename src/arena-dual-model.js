// Shared schedules, independent worlds. Positions are in planting cells.
// One call advances both sides exactly 1/60 s, even on the decisive tick.
const ArenaDualModel=(()=>{
 const dt=1/60,entry=4.8,slots=4,level=Campaign.levels[0],plan=Campaign.plan(1);
 const schedule=[
  ...plan.initial.map(({type},i)=>({frame:i*150,type,wave:1})),
  ...plan.queue.map(({time,type,wave})=>({frame:Math.round(time*60),type,wave}))
 ];
 const cool=v=>v>dt+1e-8?v-dt:0;
 function lane(deck,side){
  if(!Array.isArray(deck)||deck.length<1||deck.length>SLOT_COUNT||new Set(deck).size!==deck.length||
    !Array.from(deck).every(i=>Number.isInteger(i)&&seeds[i]?.id===i))throw RangeError('请检查出战阵容');
  return {side,deck:deck.slice(),gold:level.gold,hp:3,kills:0,leaks:0,cd:deck.map(()=>0),skillCd:0,
   plants:Array(slots).fill(null),foes:[],shots:[],fx:[],pick:null,notice:'',noticeLeft:0};
 }
 function message(l,text,length=1.2){
  l.notice=text;l.noticeLeft=length;
  return false;
 }
 function effect(l,x,color,kind='spark'){
  l.fx.push({x,color,kind,age:0});
 }
 function targets(l,p,scope){
  const all=l.foes.filter(e=>e.hp>0&&(scope!=='near'||Math.abs(p.x-e.x)<=1.5));
  if(scope==='first'||scope==='strong'){
   all.sort(scope==='first'?(a,b)=>a.x-b.x:(a,b)=>b.hp-a.hp);
   return all.slice(0,1);
  }
  return all;
 }
 function offensive(fx){
  return !!(fx.hit||fx.slow||fx.push||fx.freeze||fx.burn||fx.mark);
 }
 function heal(l,p,power){
  const before=p.hp;
  p.hp=Math.min(seeds[p.t].hp,p.hp+power);
  if(p.hp>before)effect(l,p.x,'#43ff9a','heal');
 }
 function push(e,n){e.x=Math.min(entry,e.x+n/112);e.biting=false}
 function burn(e,n){e.burn=n;e.flame=180}
 function create(decks,play=()=>{}){
  if(!Array.isArray(decks)||decks.length!==2)throw RangeError('需要两名玩家');
  const lanes=[lane(decks[0],0),lane(decks[1],1)];
  let frame=0,phase='play',result=null,index=0,wave=1,serial=0;
  function spawn(t,multiplier=1){
   const stats=foeStats[t],hp=Math.round(stats.hp*multiplier);
   for(const l of lanes)l.foes.push({t,row:0,x:entry,hp,maxHp:hp,speed:stats.speed,serial,
    bite:0,biting:false,stride:serial*1.7,seed:serial*.8,cycle:0,flash:0,freeze:0,mark:0,slow:0,flame:0});
   serial++;
  }
  function dispatch(){
   while(index<schedule.length&&schedule[index].frame<=frame){
    const event=schedule[index++];
    wave=event.wave;
    spawn(event.type);
   }
   // Both lines surviving the campaign enter the same escalating extra waves.
   const extra=frame-level.span*4*60;
   if(extra>=0&&extra%120===0){
    const n=extra/120;
    wave=5+Math.floor(n/8);
    spawn([3,1,0,2,3,1,0,7][n%8],1+(wave-5)*.5);
   }
  }
  function damage(l,e,n,color){
   if(e.hp<=0)return;
   e.hp=Math.max(0,e.hp-(e.mark>0?Math.round(n*1.5):n));
   e.flash=.105;
   if(!e.hp){l.kills++;effect(l,e.x,'#ffc254','burst')}
   else if(color)effect(l,e.x,color);
  }
  function basicHit(l,b,e){
   const s=seeds[b.t],power=s.power;
   const armour=e.t===7&&e.hp>e.maxHp/2;
   damage(l,e,Math.round(b.damage*(armour?.6:1)),b.color);
   if(b.t===2||s.trait==='slow')e.slow=Math.max(e.slow,power||2.6);
   if(s.trait==='burn')burn(e,power);
   if(b.t===7||s.trait==='splash'||b.t===11){
    let left=b.t===11?2:Infinity;
    for(const other of l.foes){
     if(other===e||other.hp<=0||Math.abs(other.x-e.x)>(b.t===11?2:1))continue;
     damage(l,other,b.t===11?32:power||18,b.color);
     if(!--left)break;
    }
   }
   if(s.trait==='push')push(e,power);
   play(l.side,'hit',b.t);
  }
  function shoot(l,p){
   const s=seeds[p.t],pierce=p.t===5?3:s.trait==='pierce'?s.power:1;
   const color=s.color||({2:'#67e9ff',5:'#c591ff',7:'#ff7835',11:'#f89dff'})[p.t]||'#b8ff3d';
   const burst=s.flight==='burst';
   for(let j=0;j<(burst?2:1);j++){
    l.shots.push({t:p.t,x:p.x,from:p.x,delay:j*6,age:0,damage:burst?(j?Math.floor:Math.ceil)(s.damage/2):s.damage,
     flight:s.flight,pierce,hits:[],color});
   }
   play(l.side,'shot',p.t);
  }
  function fly(l,b){
   if(b.delay>0){b.delay--;return true}
   b.age+=dt;
   const start=b.x;
   b.x+=5*dt;
   for(const e of l.foes){
    if(e.hp<=0||e.x<start-.17||e.x>b.x+.17||b.hits.includes(e))continue;
    basicHit(l,b,e);b.hits.push(e);
    if(b.hits.length>=b.pierce)return false;
   }
   return b.x<=entry;
  }
  function act(l,p){
   const s=seeds[p.t];
   if(s.shot){shoot(l,p);return}
   if(p.t===4||p.t===12){
    for(const e of l.foes){
     const d=e.x-p.x;
     if(p.t===4?Math.abs(d)>1.5:d<0||d>4)continue;
     damage(l,e,p.t===4?900:28,s.tint);
     if(p.t===12)e.slow=Math.max(e.slow,2.6);
    }
    const bomb=p.t===4;
    if(bomb)l.plants[p.col]=null;
    effect(l,p.x,bomb?'#ff8027':'#86edff','burst');
   }else if(s.trait==='mend'||p.t===6){
    for(const a of l.plants)if(a&&Math.abs(a.col-p.col)<=1)heal(l,a,s.power||60);
   }else{
    l.gold+=s.power||(p.t===9?50:25);
    effect(l,p.x,'#ffed62','sun');
   }
   play(l.side,'shot',p.t);
  }
  function cast(l,p){
   const {scope,fx,name}=seeds[p.t].signature;
   if(fx.gold)l.gold+=fx.gold;
   if(fx.refresh)l.cd=l.cd.map(cd=>Math.max(0,cd-fx.refresh));
   if(fx.heal||fx.shield)for(const a of l.plants){
    if(!a||scope==='self'&&a!==p||scope==='near'&&Math.abs(a.x-p.x)>1.5)continue;
    if(fx.heal)heal(l,a,fx.heal);
    if(fx.shield)a.shield=Math.max(a.shield,fx.shield);
   }
   if(offensive(fx))for(const e of targets(l,p,scope)){
    if(fx.hit)damage(l,e,fx.hit);
    if(fx.push)push(e,fx.push);
    if(fx.burn)burn(e,fx.burn);
    for(const key of ['mark','freeze','slow'])if(fx[key])e[key]=Math.max(e[key],fx[key]);
    effect(l,e.x,'#ffdc68','burst');
   }
   message(l,name+'！',.85);
   effect(l,p.x,'#ffdc68','burst');
  }
  function plantStep(l,p){
   p.track.step(dt);p.shield=cool(p.shield);
   p.timer=cool(p.timer);
   if(p.casting){
    const age=frame-p.casting.start;
    if(age===31){
     const {fx,scope}=seeds[p.t].signature;
     const to=offensive(fx)?targets(l,p,scope)[0]:null;
     p.casting.to=to?.x??p.x;
     play(l.side,'skill',p.t);
    }
    if(age===48){cast(l,p);p.casting=null}
    return;
   }
   if(p.launch){
    if(frame>=p.launch){p.launch=0;act(l,p)}
    return;
   }
   const s=seeds[p.t];
   if(p.timer>0||!p.period)return;
   if((s.shot||p.t===12)&&!l.foes.some(e=>e.hp>0&&e.x>=p.x&&(p.t!==12||e.x<=p.x+4)))return;
   const {windup}=p.track.fire(0,{duration:.38});
   p.launch=frame+Math.ceil(windup*60);
   p.timer=p.period;
  }
  function foeStep(l,e){
   e.flash=cool(e.flash);e.mark=cool(e.mark);e.slow=cool(e.slow);
   if(e.flame>0&&--e.flame%60===0)damage(l,e,e.burn,'#ff7733');
   if(e.hp<=0)return;
   if(e.freeze>0){e.freeze=cool(e.freeze);return}
   e.cycle=(e.cycle+dt)%4;
   const food=l.plants.find(p=>p&&p.t!==4&&p.x<=e.x&&e.x-p.x<=.52);
   if(!food){
    e.biting=false;
    const speed=e.speed*(e.slow>0?.54:e.t===3&&e.cycle>=2.8?1.85:1);
    e.x-=speed*dt/112;e.stride+=speed*dt*.13;
    if(e.x<=0){
     e.hp=0;
     if(l.hp>0){l.hp--;l.leaks++;play(l.side,'leak');effect(l,.26,'#ff6257','burst')}
    }
    return;
   }
   if(!e.biting)e.bite=Math.max(e.bite,.23);
   e.biting=true;e.bite-=dt;
   if(e.bite>0)return;
   e.bite+=.66;
   const s=seeds[food.t];
   if(food.shield<=0){
    const bite=36-(s.trait==='guard'?s.power:0);
    food.hp-=bite;
    food.track.react({kind:'hurt',player:0,damage:bite});
   }
   if(s.trait==='thorns'||food.t===8)damage(l,e,s.power||28,'#ffd072');
   play(l.side,'hit',food.t);
   if(food.hp<=0){
    effect(l,food.x,'#c4ec51','burst');
    l.plants[food.col]=null;
   }
  }
  function step(l){
   if(frame%210===0)l.gold+=25;
   l.skillCd=cool(l.skillCd);
   l.noticeLeft=cool(l.noticeLeft);
   for(let i=0;i<l.cd.length;i++)l.cd[i]=cool(l.cd[i]);
   l.fx=l.fx.filter(f=>(f.age+=dt)<.46);
   for(const p of l.plants)if(p)plantStep(l,p);
   l.shots=l.shots.filter(b=>fly(l,b));
   for(const e of l.foes)if(e.hp>0)foeStep(l,e);
   l.foes=l.foes.filter(e=>e.hp>0);
  }
  function tick(){
   if(phase!=='play')return;
   frame++;
   dispatch();
   for(const l of lanes)step(l);
   if(lanes.every(l=>l.hp>0))return;
   phase='over';
   const winner=lanes[0].hp?0:lanes[1].hp?1:null;
   result={winner,reason:winner===null?'同刻失守':'率先失守',time:Math.round(frame/6)/10,
    scores:lanes.map(({hp,kills,leaks})=>({hp,kills,leaks}))};
  }
  function select(side,slot){
   const l=Number.isInteger(side)&&lanes[side];
   if(phase!=='play'||!l||!Number.isInteger(slot)||slot< -1||slot>=l.deck.length)return false;
   if(l.pick===slot){l.pick=null;l.noticeLeft=0;return true}
   const s=seeds[l.deck[slot]];
   if(l.cd[slot]>0)return message(l,'冷却 '+Math.ceil(l.cd[slot])+' 秒');
   if(s&&s.cost>l.gold)return message(l,'还差 '+(s.cost-l.gold)+' 阳光');
   l.pick=slot;l.noticeLeft=0;
   return true;
  }
  function cell(side,col){
   const l=Number.isInteger(side)&&lanes[side];
   if(phase!=='play'||!l||!Number.isInteger(col)||col<0||col>=slots)return false;
   const p=l.plants[col],slot=l.pick;
   if(slot===-1){
    if(!p)return message(l,'点植物铲除');
    l.plants[col]=null;l.pick=null;l.noticeLeft=0;
    effect(l,p.x,'#de9953');play(side,'plant',p.t);
    return true;
   }
   if(slot===null){
    if(!p)return message(l,'先选下方植物');
    if(l.skillCd>0)return message(l,'技能还需 '+Math.ceil(l.skillCd)+' 秒');
    const {fx,scope,name}=seeds[p.t].signature;
    if(!fx.heal&&!fx.gold&&!fx.shield&&!fx.refresh&&!targets(l,p,scope).length)return message(l,'没有可用目标');
    p.launch=0;p.track.cancelAttacks();
    p.track.channel(0,0,.8);p.casting={start:frame,at:p.track.time};
    l.skillCd=12;message(l,name+' · 蓄力',.8);
    return true;
   }
   if(p)return message(l,'请选择空地');
   if(l.foes.some(e=>Math.abs(e.x-(col+.5))<.29))return message(l,'僵灵占据了这里');
   const t=l.deck[slot],s=seeds[t];
   if(!s||l.cd[slot]>0||s.cost>l.gold)return false;
   const period=s.shot||s.period||({0:12,4:.68,6:3,9:10,12:2})[t]||0;
   const timer=t===4?.56:t===0?6:t===9?8:s.shot||t===12?.07:period;
   l.plants[col]={t,col,x:col+.5,hp:s.hp,track:peoplePlantTrack(1),timer,period,shield:0,launch:0,casting:null};
   l.gold-=s.cost;l.cd[slot]=s.cd;l.pick=null;l.noticeLeft=0;
   play(side,'plant',t);
   return true;
  }
  dispatch();
  return {lanes,tick,select,cell,
   pause(){if(phase==='play')phase='paused'},
   resume(){if(phase==='paused')phase='play'},
   get phase(){return phase},get result(){return result},get time(){return frame/60},get wave(){return wave}};
 }
 return {create};
})();
