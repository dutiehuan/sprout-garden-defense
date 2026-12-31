const Profile=(()=>{
 const key='sprout.garden.v2';
 // Stable rewards. The first three bosses grant both a regular and a hidden seed.
 const rewards=Campaign.levels.map(()=>[]);
 const seedStage=[],foeStage=[];
 const regular=seeds.filter(s=>!s.starter&&!s.hidden),hidden=seeds.filter(s=>s.hidden);
 for(const level of Campaign.levels){
  const id=level.id,boss=id===level.map.last;
  const grant=s=>{rewards[id-1].push(s.id);seedStage[s.id]=id};
  if(boss)grant(hidden[level.map.index]);
  if(!boss||id<=15)grant(regular.shift());
  for(const t of Campaign.preview(id))foeStage[t]??=id;
 }
 function load(storage){
  let raw,available=true;
  try{raw=JSON.parse(storage().getItem(key))}catch{available=false}
  const valid=(v,low,high,fallback)=>Number.isInteger(v)&&v>=low&&v<=high?v:fallback;
  const volume=(v,fallback)=>Number.isFinite(v)&&v>=0&&v<=1?v:fallback;
  const count=Campaign.levels.length;
  const best=Array.from({length:count},(_,i)=>valid(raw?.best?.[i],0,3,0));
  let open=1;
  while(open<count&&best[open-1]&&raw?.open>open)open++;
  best.fill(0,open);
  const previousLimit=raw?.edition===4?seeds.length:raw?.edition===3?50:13;
  const cards=seeds.filter(s=>!s.starter&&(best[seedStage[s.id]-1]||
    s.id<previousLimit&&Array.isArray(raw?.cards)&&raw.cards.includes(s.id))).map(s=>s.id);
  const discovered=id=>!!best[foeStage[id]-1];
  // A saved choice is a preference, never an independent unlock.
  const canDefendBoss=id=>Number.isInteger(id)&&!!foeStats[id]?.rank&&discovered(id);
  const arenaBoss=raw?.arenaBoss;
  const slot=raw?.slot||null;
  if(slot&&Array.isArray(slot.cd)&&slot.cd.length===50)slot.cd.push(...Array(seeds.length-50).fill(0));
  const owned=id=>Number.isInteger(id)&&(seeds[id]?.starter||cards.includes(id));
  const defaultDeck=()=>seeds.filter(s=>owned(s.id)).slice(0,SLOT_COUNT).map(s=>s.id);
  function cleanDeck(ids){
   const list=Array.isArray(ids)?[...new Set(ids.filter(owned))].slice(0,SLOT_COUNT):[];
   return list.some(canAttack)?list:defaultDeck();
  }
  const family=FamilyBank.restore(raw);
  Study.setBank(family.bank);
  const grade=valid(raw?.grade,1,6,valid(raw?.difficulty,1,3,1)*2-1);
  const profile={
   edition:4,...family,grade,prefer:raw?.prefer!==false,
   best,open,slot,started:raw?.started===true||open>1||!!best[0]||!!raw?.deck&&!Object.hasOwn(raw,'started'),
   speed:raw?.speed===2?2:1,last:valid(raw?.last,1,open,open),
   musicMuted:raw?.musicMuted===true, sfxMuted:raw?.sfxMuted===true,
   musicVolume:volume(raw?.musicVolume,.2),sfxVolume:volume(raw?.sfxVolume,.48),
   cards,deck:cleanDeck(raw?.deck),
   arenaBoss:canDefendBoss(arenaBoss)?arenaBoss:null,
   difficulty:Math.ceil(grade/2),
   subject:Object.hasOwn(Study.subjects,raw?.subject)?raw.subject:'mix',
   data:Study.restore(raw?.data),muted:raw?.muted===true,available
  };
  const rules=typeof GameSettingsRules==='undefined'?null:GameSettingsRules;
  if(rules)profile.nextGate=rules.gateFor(open,best,raw?.nextGate);
  function save(){
   try{
    storage().setItem(key,JSON.stringify({...profile,data:{log:profile.data.log}}));
    profile.available=true;
   }catch{profile.available=false}
   return profile.available;
  }
  function access(id){
   if(!Number.isInteger(id)||id<1||id>count)return 'locked';
   if(id<=profile.open)return 'open';
   if(id===profile.open+1&&profile.best[id-2])return 'quiz';
   return 'locked';
  }
  function reward(kind,id){
   if(kind==='level'&&access(id)==='quiz'){
    if(rules&&rules.gateLeft(profile,id)!==0)return false;
    profile.open=id;profile.nextGate=null;
   }
   else return false;
   save();return true;
  }
  function settleVictory(battle){
   if(battle.phase!=='won'||battle.settled||access(battle.level.id)!=='open')return;
   battle.settled=true;
   const i=battle.level.id-1;
   battle.stars=battle.revived?1:battle.used===0?3:battle.used<=2?2:1;
   battle.firstClear=!best[i];
   battle.prizes=battle.firstClear?rewards[i].filter(t=>!owned(t)):[];
   battle.entries=battle.firstClear?foeStage.flatMap((stage,t)=>stage===i+1?[t]:[]):[];
   best[i]=Math.max(battle.stars,best[i]);
   cards.push(...battle.prizes);
   rules?.onVictory(profile,battle);
   save();
  }
  return {profile,save,access,reward,settleVictory,owned,discovered,canDefendBoss,cleanDeck};
 }
 return {load,key,rewards,seedStage,foeStage};
})();
const {profile,save,access,reward,settleVictory,owned:hasPlant,discovered,canDefendBoss,cleanDeck}=Profile.load(()=>window.localStorage);
