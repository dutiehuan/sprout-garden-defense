// The model keeps the established scoring / co-op skills. Seats keep their tint
// even when two teammates choose identical plants. Only a landed answer cycles
// the firing plant. A skill cannot change its plant or voice in mid-flight.
const PeopleDefenseRound=(()=>{
 function mount(root,{decks,difficulty},effects){
  const plants=[...root.querySelectorAll('.pa-plant')];
  const zones=[...root.querySelectorAll('.people-player-zone')];
  const channels=new Map();
  const seats=decks.map((row,i)=>{
   const button=plants[i],badge=zones[i].querySelector('.pd-id');
   button.querySelector('img')?.remove();
   const tray=document.createElement('span');
   tray.className='pdr-deck';
   tray.setAttribute('role','group');
   tray.setAttribute('aria-label','P'+(i+1)+' 出战顺序');
   const cards=row.map((id,j)=>{
    const icon=document.createElement('canvas');
    icon.width=icon.height=84;
    icon.dataset.seed=id;
    icon.dataset.pdSlot=j;
    icon.setAttribute('role','img');
    icon.setAttribute('aria-label',(j+1)+' '+seeds[id].name);
    tray.appendChild(icon);
    return icon;
   });
   badge.querySelector('img')?.remove();
   badge.appendChild(tray);
   let current=-1;
   function show(index){
    if(current===index)return;
    current=index;
    const id=row[current];
    const name='P'+(i+1)+' '+seeds[id].name;
    button.dataset.seed=id;
    button.dataset.art=plantIllustrations[id]?.slice(6)??'seed-'+id;
    button.setAttribute('aria-label',name);
    for(const [j,card] of cards.entries())card.setAttribute('aria-current',String(j===current));
   }
   show(0);
   return {show,cards,turn:0,firing:0};
  });
  root.dataset.difficulty=difficulty;
  const mode=PeopleDefenseDifficulty.presets[difficulty].label;
  root.querySelector('.pd-brand span').textContent=mode+' · 合作';
  root.querySelector('[data-action=mode]').setAttribute('aria-label',mode+'难度，切换人数或暂停');
  const motion=peoplePlantMotion(root,effects);
  let last=-Infinity;
  function paintDecks(now){
   if(now-last<.065)return;
   for(const {cards} of seats)for(const icon of cards)
    PlantPickMotion.paint(icon,Number(icon.dataset.seed),now);
   last=now;
  }
  // The host applies fallen-seat classes after dispatching the whole batch.
  // Reconcile once before drawing so a fatal interruption never replaces
  // the fallen plant and all concurrent channels retain the original voice.
  let dirty=false;
  function sync(){
   if(!dirty)return;
   dirty=false;
   const held=new Set(channels.values());
   for(const [i,s] of seats.entries()){
    if(!s.firing&&!held.has(i)&&!plants[i].classList.contains('pa-down'))
     s.show(s.turn%s.cards.length);
   }
  }
  return {...motion,nodes:[sync,...motion.nodes,paintDecks],
   fire(i,shot,heal){
    seats[i].firing++;
    motion.fire(i,shot,heal);
   },
   channel(i,plant,duration){
    channels.set(i,plant);
    motion.channel(i,plant,duration);
   },
   interrupt(i){
    if(channels.delete(i))dirty=true;
    motion.interrupt(i);
   },
   react(event,elapsed){
    motion.react(event,elapsed);
    for(const caster of event.interrupted||[])if(channels.delete(caster))dirty=true;
    if(event.kind==='hit'){
     dirty=true;
     if(event.plant!==undefined)channels.delete(event.player);
     else{
      const seat=seats[event.player];
      seat.firing--;
      seat.turn++;
     }
    }
   }
  };
 }
 return {mount};
})();
