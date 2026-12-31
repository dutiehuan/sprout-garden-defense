// The host owns discovery and memory. Keep this draft local until both sides
// have confirmed. A change to the live collection can still veto start().
function arenaSwapPick({seat,round,cards,initial=[],economy='',start,back}){
 const kind='arena-swap-pick',title='P'+seat+' 选僵尸';
 const open=cards.filter(card=>card.open);
 const catalog=[...open,...cards.filter(card=>!card.open).sort((a,b)=>Profile.foeStage[a.id]-Profile.foeStage[b.id])];
 const size=Math.min(5,open.length),deck=Array(size).fill(null);
 const valid=id=>Number.isInteger(id)&&cards[id]?.open;
 const remembered=[...new Set(initial.filter(valid))].slice(0,size);
 deck.splice(0,remembered.length,...remembered);
 let focus=deck[0]??open[0]?.id,target=deck.indexOf(null);
 let offset=0,capacity=0,reading=false,closed=false,frame,lastPaint=-Infinity;
 const get=selector=>sheet.querySelector(selector);
 const art=(id,side=168)=>`<canvas width="${side}" height="${side}" data-asp-art="${id}" aria-hidden="true"></canvas>`;
 const timing=card=>`出场 ${card.lead} 秒`+(card.shared?` · 首领共享冷却 ${card.shared} 秒`:'');
 const details=id=>`${cards[id].name}，进攻能量 ${cards[id].cost}，冷却 ${cards[id].cd} 秒，${timing(cards[id])}，${cards[id].skill}`;

 function stop(){
  closed=true;
  observer.disconnect();
  engine.cancel(kind,frame);
 }
 function exit(){
  if(reading)return detail(false);
  stop();
  back();
 }
 function deploy(){
  if(closed||!size||!deck.every(valid))return;
  if(start(deck.slice())===false)sync('图鉴已变更，请返回重选');
  else stop();
 }
 function recommend(){
  // Balance cheap units, armour, a runner, regeneration and a captain.
  const ids=new Set([0,1,3,6,7,...open.map(card=>card.id)]);
  deck.splice(0,size,...[...ids].filter(valid).slice(0,size));
  target=-1;
  focus=deck[0];
  offset=0;
  page();
 }
 function remove(i){
  if(deck[i]!==null)focus=deck[i];
  deck[i]=null;
  target=i;
  sync();
 }
 function toggle(id){
  if(!valid(id))return;
  focus=id;
  const i=deck.indexOf(id);
  if(i>=0)return remove(i);
  if(target<0)return sync('已选满，点下方卡位移除后再换');
  deck[target]=id;
  target=deck.indexOf(null);
  sync();
 }
 screen(kind,title,()=>`
   <section class="asp-main">
    <div class="asp-grid" aria-label="僵尸图鉴"></div>
    <div class="asp-caption"></div>
    <div class="asp-status">
     <span data-asp-note role="status"></span>
     <span class="asp-economy">${escapeHTML(economy)}</span>
    </div>
    <div class="asp-deck" aria-label="出战顺序" style="--slots:${Math.max(size,1)}">
     ${deck.map((_,i)=>btn('',()=>remove(i),'asp-slot','data-asp-slot="'+i+'"')).join('')}
    </div>
    <div class="asp-actions">
     ${btn('特性',()=>detail(true),'','data-asp-info')}
     ${btn('清空',()=>{deck.fill(null);target=0;sync()},'','data-asp-clear')}
     ${btn('推荐阵容',recommend,'green','data-asp-fill')}
     ${btn('出战',deploy,'primary','data-asp-start')}
    </div>
   </section>
   <section class="asp-detail" hidden>
    <div class="asp-profile"></div>
    <div class="asp-actions">
     ${btn('返回选卡',()=>detail(false),'','data-asp-return')}
     ${btn('',()=>toggle(focus),'primary','data-asp-toggle')}
    </div>
   </section>`,exit,0,()=>`
    <div class="asp-pages">
     ${btn('‹',()=>move(-1),'','data-asp-prev')}
     <b aria-live="polite"></b>
     ${btn('›',()=>move(1),'','data-asp-next')}
    </div>`);
 const main=get('.asp-main'),grid=get('.asp-grid'),profileBox=get('.asp-profile');
 const slots=[...sheet.querySelectorAll('[data-asp-slot]')],counter=get('.asp-pages b');
 const observer=new ResizeObserver(arrange);
 observer.observe(grid);
 grid.addEventListener('click',event=>{
  const card=event.target.closest('[data-asp-card]');
  if(!card||card.disabled||!grid.contains(card))return;
  sound('click');
  toggle(Number(card.dataset.aspCard));
 });

 function move(step){
  if(reading){
   const i=open.findIndex(card=>card.id===focus);
   focus=open[(i+step+open.length)%open.length].id;
   showProfile();
  }else if(capacity){
   const count=Math.ceil(catalog.length/capacity);
   offset=((offset/capacity+step+count)%count)*capacity;
   if(catalog[offset].open)focus=catalog[offset].id;
   page();
  }
 }
 function detail(show){
  if(show&&!valid(focus))return;
  reading=show;
  main.hidden=show;
  get('.asp-detail').hidden=!show;
  get('h1').textContent=show?'僵尸特性':title;
  get('[data-asp-prev]').setAttribute('aria-label',show?'上一种僵尸':'上一页僵尸');
  get('[data-asp-next]').setAttribute('aria-label',show?'下一种僵尸':'下一页僵尸');
  if(show)showProfile();
  else{
   profileBox.replaceChildren();
   offset=catalog.findIndex(card=>card.id===focus);
   capacity=0;
   arrange();
  }
  get(show?'[data-asp-return]':'[data-asp-info]').focus({preventScroll:true});
 }
 function showProfile(){
  const card=cards[focus];
  counter.textContent=(open.indexOf(card)+1)+' / '+open.length;
  profileBox.innerHTML=`
   <div>${art(focus,280)}<strong>${card.name} · ${card.role}</strong></div>
   <div><b>进攻能量 ${card.cost}　冷却 ${card.cd} 秒</b>
    <div>生命 ${card.hp}　移速 ${card.speed}</div>
    <div>${timing(card)}</div>
    <p>${card.skill}</p>
   </div>`;
  sync();
 }
 function arrange(){
  if(reading||closed||!grid.isConnected||!grid.clientHeight||!grid.clientWidth)return;
  const style=getComputedStyle(grid),gap=parseFloat(style.gap);
  const horizontal=style.getPropertyValue('--asp-wide').trim()==='1';
  const w=grid.clientWidth,h=grid.clientHeight;
  const columns=Math.max(1,Math.min(7,Math.floor((w+gap)/((horizontal?130:w<410?96:106)+gap))));
  const rows=Math.max(1,Math.min(4,Math.floor((h+gap)/((h<228?91:112)+gap))));
  grid.style.setProperty('--asp-cols',columns);
  grid.style.setProperty('--asp-rows',rows);
  if(capacity===columns*rows)return;
  const active=grid.querySelector(':focus')?.dataset.aspCard;
  if(active!==undefined)offset=catalog.findIndex(card=>card.id===Number(active));
  capacity=columns*rows;
  offset=Math.floor(offset/capacity)*capacity;
  page();
  if(active!==undefined)get('[data-asp-card="'+active+'"]')?.focus({preventScroll:true});
 }
 function page(){
  counter.textContent=(1+offset/capacity)+' / '+Math.ceil(catalog.length/capacity);
  grid.innerHTML=catalog.slice(offset,offset+capacity).map(({id,name,cost,cd,open})=>{
   const unlock=open?'':unlockLabel(true,id);
   return `<button type="button" data-asp-card="${id}" aria-label="${open?details(id):'未解锁，'+unlock}" ${open?'':'disabled'}>
    <span class="asp-portrait">${art(id)}</span>
    <strong>${open?name:'未解锁'}</strong>
    <span class="asp-price">${open?`${cost}能量 · ${cd}秒`:unlock}</span>
   </button>`;
  }).join('');
  sync();
 }
 function sync(notice=''){
  const used=deck.filter(valid).length;
  const card=cards[focus];
  const toggleButton=get('[data-asp-toggle]');
  toggleButton.textContent=deck.includes(focus)?'移出卡组':target<0?'卡组已满':'加入卡组';
  toggleButton.disabled=!deck.includes(focus)&&target<0;
  get('[data-asp-start]').disabled=!size||used!==size;
  get('[data-asp-fill]').disabled=!size;
  get('[data-asp-clear]').disabled=!used;
  get('[data-asp-info]').disabled=!card;
  get('[data-asp-info]').setAttribute('aria-label',card?'查看'+card.name+'特性':'特性');
  get('.asp-status').classList.toggle('asp-alert',!size||!!notice);
  get('[data-asp-note]').textContent=!size?'通关第 1 关点亮僵尸图鉴':
   notice||`第 ${round} 局 · 已选 ${used} / ${size}`+(profile.available?'':' · 暂不存档');
  get('.asp-caption').innerHTML=card?`<b>${card.name} · ${card.role}　生命 ${card.hp}</b><span>${card.skill}</span>`:'';
  for(const b of grid.querySelectorAll('button:enabled')){
   const id=Number(b.dataset.aspCard),i=deck.indexOf(id);
   b.setAttribute('aria-pressed',String(i>=0));
   b.classList.toggle('asp-focus',id===focus);
   if(i>=0)b.dataset.order=String(i+1);
   else delete b.dataset.order;
  }
  for(const [i,b] of slots.entries()){
   const id=deck[i];
   b.classList.toggle('asp-target',i===target);
   if(b.dataset.value===String(id))continue;
   b.dataset.value=String(id);
   b.setAttribute('aria-label',id===null?'选择空位 '+(i+1):'移除 '+(i+1)+' '+cards[id].name);
   b.innerHTML=id===null?String(i+1):art(id,112)+'<span>'+(i+1)+'</span>';
  }
  paint(performance.now());
 }
 function paint(now){
  // Reuse the atlas painter's articulated gait and texture fallback. Only
  // animate the visible page, using the host engine's single frame owner.
  const previous=c,clock=now*(reducedGardenMotion.matches ? .001 : .0038);
  try{
   for(const canvas of (reading?profileBox:main).querySelectorAll('[data-asp-art]')){
    const id=Number(canvas.dataset.aspArt),scale=canvas.width/196;
    c=canvas.getContext('2d');
    c.setTransform(scale,0,0,scale,0,0);
    c.clearRect(0,0,196,196);
    c.lineCap=c.lineJoin='round';
    paintFoePortrait(id,clock+id*.7);
   }
  }finally{c=previous}
  lastPaint=now;
 }
 function animate(now){
  if(closed||panel!==kind||!main.isConnected)return stop();
  if(!document.hidden&&now-lastPaint>=(reducedGardenMotion.matches?100:50))paint(now);
  frame=engine.next(kind,animate);
 }
 get('[data-asp-prev]').setAttribute('aria-label','上一页僵尸');
 get('[data-asp-next]').setAttribute('aria-label','下一页僵尸');
 arrange();
 frame=engine.next(kind,animate);
}
