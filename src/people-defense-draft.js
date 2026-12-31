// One local preference, independent of adventure saves and the turn-based duel.
const PeopleDefenseDraft=(()=>{
 const key='sprout.people-defense.v1';
 const known=value=>['easy','normal','hard'].includes(value);
 const knownHealth=value=>['short','standard','long'].includes(value);
 const preferred=[[4,1,0],[2,3,1],[0,2,4],[1,0,3]];

 function create({count,catalog=seeds,owned=hasPlant,storage=()=>window.localStorage,difficulty,fallbackDifficulty,bossHealth,session}={}){
  if(!Number.isInteger(count)||count<2||count>4)throw RangeError('合作人数应为 2–4 人');
  const ids=new Set(catalog.map(s=>s.id));
  const available=id=>Number.isInteger(id)&&ids.has(id)&&owned(id);
  const pool=()=>[...ids].filter(available);
  const capacity=()=>Math.min(3,pool().length);
  const size=capacity();
  const seatOK=i=>Number.isInteger(i)&&i>=0&&i<count;
  let stored=true,closed=false,last;
  // A failed write must not restore an older lineup on replay or a seat change.
  // Keep the unsaved preference only for the lifetime of this arena session.
  if(session?.pendingDefense){
   last=session.pendingDefense;
   stored=false;
  }else try{
   const raw=storage().getItem(key);
   if(raw)try{last=JSON.parse(raw)}catch{} // Allow replacing a broken preference.
  }catch{stored=false}
  const memory=Array.isArray(last?.decks)?last.decks.slice(0,4):[];
  let level=[difficulty,last?.difficulty,fallbackDifficulty,'normal'].find(known);
  let health=[bossHealth,last?.bossHealth,'standard'].find(knownHealth);
  const decks=Array.from({length:count},(_,i)=>{
   const row=Array(size).fill(null),saved=memory[i];
   if(Array.isArray(saved)&&saved.length<=3){
    // Leave holes where unlocks changed without reordering the other slots.
    saved.forEach((id,j)=>{if(j<size&&available(id)&&!row.includes(id))row[j]=id});
   }
   return row;
  });
  const next=decks.map(row=>row.indexOf(null));
  const snapshot=()=>decks.map(row=>row.slice());
  function lineup(rows){
   const round={decks:rows,difficulty:level};
   // The original v1 shape represents standard health, including after a reset.
   if(health!=='standard')round.bossHealth=health;
   return round;
  }
  function valid(round){
   const rows=round?.decks;
   return size>0&&size===capacity()&&known(round?.difficulty)&&
    (!('bossHealth' in round)||knownHealth(round.bossHealth))&&Array.isArray(rows)&&
    rows.length===count&&Array.from(rows).every(row=>Array.isArray(row)&&row.length===size&&
     new Set(row).size===size&&Array.from(row).every(available));
  }
  function remove(i,j){
   if(closed||!seatOK(i)||!Number.isInteger(j)||j<0||j>=size)return false;
   decks[i][j]=null;
   next[i]=j;
   return true;
  }
  function toggle(i,id){
   if(closed||!seatOK(i)||!available(id))return false;
   const row=decks[i],j=row.indexOf(id);
   if(j!==-1)return remove(i,j);
   if(next[i]===-1)return false;
   row[next[i]]=id;
   next[i]=row.indexOf(null);
   return true;
  }
  function clear(i){
   if(closed||!seatOK(i))return false;
   decks[i].fill(null);
   next[i]=size?0:-1;
   return true;
  }
  function recommend(i){
   if(!size||size!==capacity()||!clear(i))return false;
   const order=preferred[count===2?1-i:i];
   for(const id of new Set([...order,...pool()])){
    if(next[i]===-1)break;
    toggle(i,id);
   }
   return true;
  }
  function setDifficulty(value){
   if(closed||!known(value))return false;
   level=value;
   return true;
  }
  function setBossHealth(value){
   if(closed||!knownHealth(value))return false;
   health=value;
   return true;
  }
  function cancel(){
   if(closed)return false;
   closed=true;
   return true;
  }
  function confirm(start){
   if(closed||!valid(lineup(decks)))return false;
   closed=true;
   let accepted=false;
   try{accepted=start(lineup(snapshot()))!==false}
   finally{if(!accepted)closed=false}
   if(!accepted)return false;
   // A single write commits all participants. Retain absent seats on smaller teams.
   const saved=lineup(snapshot().concat(memory.slice(count)));
   try{
    storage().setItem(key,JSON.stringify(saved));
    stored=true;
    if(session)delete session.pendingDefense;
   }catch{
    stored=false;
    if(session)session.pendingDefense=saved;
   }
   return true;
  }
  return {
   count,size,valid,toggle,remove,recommend,clear,setDifficulty,setBossHealth,confirm,cancel,
   get ids(){return snapshot()},get ready(){return !closed&&valid(lineup(decks))},
   get next(){return next.slice()},get stored(){return stored},get difficulty(){return level},
   get bossHealth(){return health}
  };
 }
 return {create};
})();
if(typeof module!=='undefined')module.exports=PeopleDefenseDraft;
