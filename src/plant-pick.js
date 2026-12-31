// A preference only. Ownership always comes from the live collection, including
// after a save was imported or a card disappeared between choosing and starting.
const PlantPick=(()=>{
 function create({slots=SLOT_COUNT,scope='versus',preferred=[0,1,2,3,4,10,5],
   storage=()=>window.localStorage}={}){
  if(!Number.isInteger(slots)||slots<1||slots>SLOT_COUNT)throw RangeError('出战位数量无效');
  const key='sprout.plant-pick.v1.'+scope+'.'+slots;
  const owned=id=>Number.isInteger(id)&&seeds[id]?.id===id&&hasPlant(id);
  const pool=()=>seeds.filter(s=>owned(s.id)).map(s=>s.id);
  const capacity=()=>Math.min(slots,pool().length);
  const size=capacity();
  const valid=ids=>size>0&&size===capacity()&&Array.isArray(ids)&&ids.length===size&&
   new Set(ids).size===size&&Array.from(ids).every(owned);
  let picks=Array(size).fill(null),next=0,closed=false,stored=true;
  try{
   const raw=storage().getItem(key);
   if(raw){
    let last;
    try{last=JSON.parse(raw)}catch{} // A malformed preference can still be replaced.
    if(valid(last))picks=last;
    else if(Array.isArray(last)&&last.length<size&&new Set(last).size===last.length&&last.every(owned)){
     // A new unlock may have opened one more slot since the previous round.
     picks.splice(0,last.length,...last);
     next=last.length;
    }
   }
  }catch{stored=false}

  function remove(index){
   if(closed||!Number.isInteger(index)||index<0||index>=size)return false;
   // Keep other players in their original positions when changing one slot.
   picks[index]=null;
   next=index;
   return true;
  }
  function toggle(id){
   if(closed||!owned(id))return false;
   const at=picks.indexOf(id);
   if(at!==-1)return remove(at);
   if(picks[next]!==null)return false;
   picks[next]=id;
   next=picks.indexOf(null);
   return true;
  }
  function clear(){
   if(closed)return;
   picks.fill(null);
   next=0;
  }
  function recommend(){
   if(closed)return;
   clear();
   for(const id of new Set([...preferred,...pool()])){
    if(next===-1)break;
    if(owned(id))toggle(id);
   }
  }
  function confirm(start){
   if(closed||!valid(picks))return false;
   // Reject double taps and save only after the host accepts the round.
   closed=true;
   let accepted=false;
   try{accepted=start(picks.slice())!==false}
   finally{if(!accepted)closed=false}
   if(!accepted)return false;
   try{storage().setItem(key,JSON.stringify(picks));stored=true}catch{stored=false}
   return true;
  }
  return {
   size,slots,remove,toggle,clear,recommend,confirm,cancel(){closed=true},
   get ids(){return picks.slice()},get ready(){return !closed&&valid(picks)},
   get next(){return picks[next]===null?next:-1},get stored(){return stored}
  };
 }
 return {create};
})();
