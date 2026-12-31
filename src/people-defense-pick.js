// Each panel owns its page, cursor and hit targets. Selection uses the live
// collection and the shared illustration/rig painter, including on locked cards.
function peopleDefensePick({count,id,back=home,session={fullscreen:false},difficulty,bossHealth}){
 const kind='people-defense-pick';
 if(!canDefendBoss(id))return peopleBossPicker(count);
 const draft=PeopleDefenseDraft.create({count,difficulty,bossHealth,session,
  fallbackDifficulty:typeof GameSettings==='undefined'?'normal':GameSettings.load().settings.difficulty});
 const levels=PeopleDefenseDifficulty.presets;
 const health=PeopleDefenseDifficulty.healthPresets;
 const base={bossHp:peopleBossHP(foeStats[id],count)};
 const catalog=[...seeds.filter(s=>hasPlant(s.id)),...seeds.filter(s=>!hasPlant(s.id))
  .sort((a,b)=>Profile.seedStage[a.id]-Profile.seedStage[b.id])];
 const art=(id,n=124)=>`<canvas width="${n}" height="${n}" data-pd-art="${id}" aria-hidden="true"></canvas>`;
 const button=(attr,text,label)=>`<button type="button" ${attr} aria-label="${label}">${text}</button>`;
 let closed=false,frameId,last=-Infinity;
 function stop(){
  closed=true;
  observer.disconnect();
  engine.cancel(kind,frameId);
 }
 function exit(){
  if(closed)return;
  draft.cancel();
  stop();
  session.left=true;
  if(session.fullscreen&&document.fullscreenElement===document.documentElement)document.exitFullscreen().catch(()=>{});
  if(back===home)peopleBossPicker(count);
  else back();
 }
 function deploy(){
  if(closed)return;
  if(!canDefendBoss(id))return exit();
  const accepted=draft.confirm(lineup=>!!peopleDefensePanel(back,count,session,id,lineup));
  stop();
  // A host that redirected to a fresh picker already owns the new frame.
  if(accepted||!root.isConnected||panel!==kind)return;
  // The collection may have been replaced while the prompt was open.
  peopleDefensePick({count,id,back,session,difficulty:draft.difficulty,bossHealth:draft.bossHealth});
 }
 function seat(row,i){
  const team=PeopleDefenseBattle.plantFor(count,i),p='P'+(i+1);
  return `<section data-pd-seat="${i}" aria-label="${p} 选植物" style="--seat:${team.color};--deep:${team.shade}">
   <div class="pdp-head"><strong>${p}</strong><b aria-live="polite"></b>
    ${button('data-pd-clear','清空',p+' 清空阵容')}
    ${button('data-pd-fill','推荐',p+' 推荐阵容')}
   </div>
   <div class="pdp-grid" role="group" aria-label="${p} 植物图鉴"></div>
   <div class="pdp-pages">
    ${button('data-pd-prev','‹',p+' 上一页')}<span class="pdp-page"></span>${button('data-pd-next','›',p+' 下一页')}
   </div>
   <div class="pdp-tray" style="--slots:${draft.size||1}" role="group" aria-label="${p} 出战顺序">
    ${row.map((_,j)=>button('data-pd-slot="'+j+'"',j+1,p+' 空位 '+(j+1))).join('')}
   </div>
  </section>`;
 }
 screen(kind,'合作选卡',()=>`
  <div class="pdp-boss"><strong>${foeStats[id].name}</strong><span aria-live="polite"></span></div>
  <div class="pdp-team" data-count="${count}">${draft.ids.map(seat).join('')}</div>
  <div class="pdp-foot">
   <div class="pdp-health" role="group" aria-label="首领血量">
    <strong>首领血量</strong>
    ${Object.entries(health).map(([key,p])=>button('data-pd-health="'+key+'"',
     '<span>'+p.label+'</span><small>'+p.percent+'%</small>','首领血量'+p.label+'，'+p.percent+'%')).join('')}
   </div>
   <div role="status"></div>${button('data-pd-start','出战','全员出战')}
  </div>`,
  exit,0,()=>`<div class="pdp-levels" role="group" aria-label="战斗难度">
   ${Object.entries(levels).map(([key,p])=>button('data-pd-level="'+key+'"',p.label,p.label+'难度')).join('')}
  </div>`);
 const root=sheet.querySelector('.inside');
 const find=s=>root.querySelector(s),start=find('[data-pd-start]');
 const panels=[...root.querySelectorAll('[data-pd-seat]')].map(el=>({
  el,grid:el.querySelector('.pdp-grid'),offset:0,size:0,slots:[...el.querySelectorAll('[data-pd-slot]')]
 }));
 function summary(notice=''){
  const hp=PeopleDefenseDifficulty.options(base,draft.difficulty,draft.bossHealth).bossHp;
  const level=levels[draft.difficulty];
  for(const b of root.querySelectorAll('[data-pd-level]'))
   b.setAttribute('aria-pressed',String(b.dataset.pdLevel===draft.difficulty));
  for(const b of root.querySelectorAll('[data-pd-health]'))
   b.setAttribute('aria-pressed',String(b.dataset.pdHealth===draft.bossHealth));
  find('.pdp-boss span').textContent='生命 '+hp+' · 攻击 '+level.attackPercent+'% · '+level.attackPeriod+' 秒一次';
  start.disabled=!draft.ready;
  const ready=draft.ids.filter(row=>row.length&&row.every(id=>id!==null)).length;
  start.textContent=start.disabled?'就绪 '+ready+'/'+count:'全员出战';
  find('[role=status]').textContent=notice||(!draft.size?'请先解锁植物':!draft.stored||!profile.available?
   '暂不存档 · 答对轮换':'每人选 '+draft.size+' 株 · 答对后轮换');
 }
 function sync(i){
  const {el,slots,grid}=panels[i],row=draft.ids[i],next=draft.next[i];
  const n=row.filter(id=>id!==null).length;
  const mark=el.querySelector('.pdp-head b');
  mark.textContent=n+'/'+draft.size;
  el.dataset.ready=String(n>0&&n===draft.size);
  el.querySelector('[data-pd-clear]').disabled=!n;
  el.querySelector('[data-pd-fill]').disabled=!draft.size;
  for(const b of grid.children){
   const j=row.indexOf(Number(b.dataset.pdCard));
   b.setAttribute('aria-pressed',String(j>=0));
   if(j>=0)b.dataset.order=j+1;
   else delete b.dataset.order;
  }
  for(const [j,b] of slots.entries()){
   const id=row[j];
   b.classList.toggle('pdp-next',j===next);
   if(b.dataset.seed===String(id))continue;
   const label='P'+(i+1)+' 第 '+(j+1)+' 位';
   if(id===null){
    delete b.dataset.seed;
    b.textContent=j+1;
    b.setAttribute('aria-label',label+'，空位');
   }else{
    b.dataset.seed=id;
    b.innerHTML=art(id,96);
    b.setAttribute('aria-label',label+'，移除'+seeds[id].name);
   }
  }
 }
 function drawPage(i){
  const {el,grid,offset,size}=panels[i];
  el.querySelector('.pdp-page').textContent=(1+offset/size)+'/'+Math.ceil(catalog.length/size);
  grid.innerHTML=catalog.slice(offset,offset+size).map(s=>{
   const open=hasPlant(s.id);
   const label=open?s.name:'第 '+Profile.seedStage[s.id]+' 关';
   return `<button type="button" data-pd-card="${s.id}" style="--tint:${s.tint}" ${open?'':'disabled'}
     aria-label="P${i+1} ${open?s.name:'未解锁，'+unlockLabel(false,s.id)}">
     ${art(s.id)}<span>${label}</span></button>`;
  }).join('');
  sync(i);
 }
 function arrange(){
  if(closed)return;
  for(const [i,p] of panels.entries()){
   const w=p.grid.clientWidth,h=p.grid.clientHeight;
   if(!w||!h)continue;
   // Short landscape viewports leave only one row. Put its art beside the
   // label so the larger health targets never squeeze the plants out.
   p.grid.classList.toggle('pdp-compact',h<46);
   const cols=Math.min(6,Math.max(1,Math.floor((w+4)/(h<46?88:w<190?60:w<360?72:88))));
   const rows=Math.min(Math.floor(12/cols),Math.max(1,Math.floor((h+4)/(h<170?58:82))));
   p.grid.style.setProperty('--cols',cols);
   p.grid.style.setProperty('--rows',rows);
   p.grid.style.setProperty('--card-font',Math.min(16,Math.max(11,Math.floor((w/cols-11)/4)))+'px');
   if(p.size===cols*rows)continue;
   const active=p.grid.querySelector(':focus')?.dataset.pdCard;
   if(active!==undefined)p.offset=catalog.findIndex(s=>s.id===Number(active));
   p.size=cols*rows;
   p.offset=Math.floor(p.offset/p.size)*p.size;
   drawPage(i);
   if(active!==undefined)p.grid.querySelector('[data-pd-card="'+active+'"]')?.focus({preventScroll:true});
  }
  paint(performance.now());
 }
 function activate(b){
  if(closed||b.disabled||!root.contains(b))return;
  const d=b.dataset;
  if('pdLevel' in d){draft.setDifficulty(d.pdLevel);summary();return}
  if('pdHealth' in d){draft.setBossHealth(d.pdHealth);summary();return}
  const seat=b.closest('[data-pd-seat]');
  if(!seat)return;
  const i=Number(seat.dataset.pdSeat),p=panels[i];
  let notice='';
  if('pdNext' in d||'pdPrev' in d){
   if(!p.size)return;
   const length=Math.ceil(catalog.length/p.size)*p.size;
   p.offset=(p.offset+('pdNext' in d?p.size:-p.size)+length)%length;
   drawPage(i);
  }else{
   if('pdSlot' in d)draft.remove(i,Number(d.pdSlot));
   else if('pdFill' in d)draft.recommend(i);
   else if('pdClear' in d)draft.clear(i);
   else if('pdCard' in d&&!draft.toggle(i,Number(d.pdCard)))
    notice='P'+(i+1)+' 请先点卡槽移除';
   sync(i);
  }
  summary(notice);
  paint(performance.now(),seat);
 }
 // Resolve every contact at press time. Fingers may cross during rotation.
 // A compatibility click, pointerup or move must never toggle a second card.
 const action=e=>e.target.closest('button:not(.close):not([data-pd-start])');
 root.addEventListener('pointerdown',e=>{
  const b=action(e);
  if(!b||e.button!==0||b.disabled)return;
  e.preventDefault();
  activate(b);
 });
 root.addEventListener('keydown',e=>{
  if(e.repeat&&(e.key==='Enter'||e.key===' '))e.preventDefault();
 });
 root.addEventListener('click',e=>{
  const b=action(e);
  if(b&&e.detail===0&&!e.pointerType)activate(b);
 });
 start.addEventListener('click',deploy);
 function paint(stamp,scope=root){
  for(const canvas of scope.querySelectorAll('canvas[data-pd-art]'))
   PlantPickMotion.paint(canvas,Number(canvas.dataset.pdArt),stamp/1000);
  if(scope===root)last=stamp;
 }
 function frame(stamp){
  if(closed||panel!==kind||!root.isConnected){observer.disconnect();return}
  if(!document.hidden&&stamp-last>=(reducedGardenMotion.matches?100:42))paint(stamp);
  frameId=engine.next(kind,frame);
 }
 const observer=new ResizeObserver(arrange);
 for(const p of panels)observer.observe(p.grid);
 summary();
 arrange();
 frameId=engine.next(kind,frame);
}
