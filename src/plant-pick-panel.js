// The host supplies the entry, return path and game creation. Opening this
// screen never initializes a battle or changes a campaign checkpoint.
function plantPickPanel({draft,title='选择植物',start,back=home,next,action='出战'}){
 const kind='plant-pick';
 const owned=seeds.filter(s=>hasPlant(s.id));
 const catalog=[...owned,...seeds.filter(s=>!hasPlant(s.id)).sort((a,b)=>Profile.seedStage[a.id]-Profile.seedStage[b.id])];
 let focus=draft.ids.find(id=>id!==null)??owned[0]?.id;
 let offset=0,perPage=0,reading=false,notice='',closed=false,lastPaint=-Infinity,frameId;
 const art=(id,size=180)=>`<canvas aria-hidden="true" width="${size}" height="${size}" data-preview="${id}"></canvas>`;
 const find=selector=>sheet.querySelector(selector);
 function exit(){
  if(reading)return detail(false);
  draft.cancel();stop();back();
 }
 function stop(){
  closed=true;
  observer.disconnect();
  engine.cancel(kind,frameId);
 }
 function deploy(){
  if(!draft.ready)return;
  if(next){stop();next();return}
  if(draft.confirm(start))stop();
  else if(panel===kind){notice='出战条件已变，请重新选择';sync()}
  else stop();
 }
 function move(step){
  if(reading){
   const i=owned.findIndex(s=>s.id===focus);
   focus=owned[(i+step+owned.length)%owned.length].id;
   showProfile();
   return;
  }
  if(!perPage)return;
  const pages=Math.ceil(catalog.length/perPage);
  offset=((Math.floor(offset/perPage)+step+pages)%pages)*perPage;
  if(hasPlant(catalog[offset].id))focus=catalog[offset].id;
  drawPage();
 }
 screen(kind,title,()=>`
  <div class="pp-main">
   <div class="pp-grid" aria-label="植物图鉴"></div>
   <div class="pp-caption"></div>
   <div class="pp-note" role="status"></div>
   <div class="pp-tray" aria-label="出战顺序" data-count="${draft.size}" style="--pp-count:${Math.max(1,draft.size)}">
   ${draft.ids.map((_,i)=>btn('',()=>editSlot(i),
     'pp-slot','data-slot="'+i+'"')).join('')}
   </div>
   <div class="pp-actions">
    ${btn('技能',()=>detail(true),'','data-pp-info')}
    ${btn('清空',()=>{draft.clear();notice='';sync()},'','data-pp-clear')}
    ${btn('推荐阵容',()=>{draft.recommend();focus=draft.ids[0]??focus;notice='';sync()},'green','data-pp-fill')}
    ${btn(action,deploy,'primary','data-pp-start')}
   </div>
  </div>
  <section class="pp-detail" hidden>
   <div class="pp-profile"></div>
   ${btn('返回选卡',()=>detail(false),'primary','data-pp-return')}
  </section>`,exit,0,()=>`<div class="pp-pages">
   ${btn('‹',()=>move(-1),'','aria-label="上一页植物"')}
   <b aria-live="polite"></b>
   ${btn('›',()=>move(1),'','aria-label="下一页植物"')}
  </div>`);
 const main=find('.pp-main'),grid=find('.pp-grid'),info=find('[data-pp-info]'),pages=find('.pp-pages');
 const note=find('.pp-note'),caption=find('.pp-caption'),tray=[...sheet.querySelectorAll('.pp-slot')];
 // The modal already reserves its space for a compact storage indicator.
 const warning=find('.content>.warning');
 if(warning)warning.hidden=true;
 const observer=new ResizeObserver(arrange);
 observer.observe(grid);
 function editSlot(index){
  const id=draft.ids[index];
  if(id!==null)focus=id;
  draft.remove(index);notice='';sync();
 }
 grid.addEventListener('click',event=>{
  const card=event.target.closest('[data-seed]');
  if(!card||card.disabled||!grid.contains(card))return;
  const id=Number(card.dataset.seed);
  if(!hasPlant(id))return;
  sound('click');
  focus=id;
  notice=draft.toggle(id)?'':'已选满，点下方卡位移除后再换';
  sync();
 });
 function detail(open){
  if(open&&(!hasPlant(focus)||reading))return;
  reading=open;
  main.hidden=open;
  find('.pp-detail').hidden=!open;
  find('h1').textContent=open?'植物资料':title;
  for(const [i,button] of [...pages.querySelectorAll('button')].entries())
   button.setAttribute('aria-label',(i?'下':'上')+(open?'一株植物':'一页植物'));
  if(open)showProfile();
  else{
   find('.pp-profile').replaceChildren();
   offset=catalog.findIndex(s=>s.id===focus);
   perPage=0;
   arrange();
  }
  (open?find('[data-pp-return]'):info).focus({preventScroll:true});
 }
 function showProfile(){
  const s=seeds[focus];
  pages.querySelector('b').textContent=(owned.indexOf(s)+1)+' / '+owned.length;
  find('.pp-profile').innerHTML=`
   <div>${art(focus,260)}<strong>${s.name} · ${s.role}</strong></div>
   <div><b>阳光 ${s.cost}　冷却 ${s.cd} 秒　生命 ${s.hp}</b>
    <p>${s.skill}</p><b>专属技能 · ${s.signature.name}</b><p>${s.signature.text}</p></div>`;
  paint(performance.now());
 }
 function arrange(){
  if(reading||closed||!grid.isConnected||!grid.clientWidth||!grid.clientHeight)return;
  const w=grid.clientWidth,h=grid.clientHeight;
  const horizontal=getComputedStyle(grid).getPropertyValue('--pp-horizontal').trim()==='1';
  const columns=Math.min(7,Math.max(1,Math.floor((w+6)/(horizontal?128:w<350?92:w<600?98:114))));
  const rows=Math.min(4,Math.max(1,Math.floor((h+6)/(h<220?91:114))));
  grid.style.setProperty('--pp-cols',columns);
  grid.style.setProperty('--pp-rows',rows);
  if(columns*rows===perPage)return;
  const active=grid.querySelector(':focus')?.dataset.seed;
  if(active!==undefined)offset=catalog.findIndex(s=>s.id===Number(active));
  perPage=columns*rows;
  offset=Math.floor(offset/perPage)*perPage;
  drawPage();
  if(active!==undefined)find('[data-seed="'+active+'"]')?.focus({preventScroll:true});
 }
 function drawPage(){
  pages.querySelector('b').textContent=(1+offset/perPage)+' / '+Math.ceil(catalog.length/perPage);
  grid.innerHTML=catalog.slice(offset,offset+perPage).map(s=>{
   const open=hasPlant(s.id),unlock=open?'':unlockLabel(false,s.id);
   const name=open?s.name:s.hidden?'隐藏植物':'未解锁';
   const description=open?`${name}，${s.role}，${s.cost} 阳光，冷却 ${s.cd} 秒，${s.signature.name}，${s.signature.text}`:name+'，'+unlock;
   return `<button type="button" data-seed="${s.id}" class="pp-card" style="--tint:${s.tint}"
    aria-label="${description}" ${open?'':'disabled'}>
    <span class="pp-portrait">${art(s.id)}</span>
    <strong>${name}</strong>
    <span class="pp-price">${open?'<i></i>'+s.cost+' · '+s.role:unlock}</span>
   </button>`;
  }).join('');
  sync();
 }
 function sync(){
  const ids=draft.ids,n=ids.filter(id=>id!==null).length,ready=draft.ready;
  const small=draft.size<draft.slots;
  const remaining=draft.size-n;
  const advice=!draft.size?'请先解锁植物':notice||(small?'仅解锁 '+draft.size+' 株，全部可出战':
   remaining?'还差 '+remaining+' 株，点卡片选入':'点下方卡位移除或换选');
  note.textContent=`${n} / ${draft.size}　${advice}`;
  for(const b of grid.querySelectorAll('button:enabled')){
   const id=Number(b.dataset.seed),i=ids.indexOf(id);
   b.setAttribute('aria-pressed',String(i!==-1));
   b.classList.toggle('pp-view',id===focus);
   if(i===-1)delete b.dataset.order;
   else b.dataset.order=String(i+1);
  }
  for(const [i,b] of tray.entries()){
   const id=ids[i];
   b.classList.toggle('pp-next',i===draft.next);
   b.setAttribute('aria-label',id===null?'选择空位 '+(i+1):'移除 '+(i+1)+' '+seeds[id].name);
   if(b.dataset.value===String(id))continue;
   b.dataset.value=String(id);
   b.innerHTML=id===null?String(i+1):art(id,112)+'<span>'+(i+1)+'</span>';
  }
  const s=seeds[focus];
  caption.innerHTML=s?`<strong>${s.name} · ${s.signature.name}</strong><span>${s.signature.text}</span>`:'';
  info.disabled=!s;
  info.setAttribute('aria-label',s?'查看'+s.name+'技能':'技能');
  find('[data-pp-clear]').disabled=n===0;
  find('[data-pp-fill]').disabled=!draft.size;
  find('[data-pp-start]').disabled=!ready;
  if(!draft.stored||warning)note.textContent+=' · 暂不存档';
  paint(performance.now());
 }
 function paint(now){
  const surface=reading?find('.pp-profile'):main;
  for(const el of surface.querySelectorAll('canvas[data-preview]'))
   PlantPickMotion.paint(el,Number(el.dataset.preview),now/1000);
  lastPaint=now;
 }
 function frame(now){
  if(closed||panel!==kind||!main.isConnected){observer.disconnect();return}
  if(!document.hidden&&now-lastPaint>=(reducedGardenMotion.matches?100:40))paint(now);
  frameId=engine.next(kind,frame);
 }
 arrange();
 frameId=engine.next(kind,frame);
}

// One local player against a host-managed opponent, or two players sharing
// this device's collection. In both cases only the host creates the match.
function pickVersusPlants({start,back=home,localPlayers=1,slots=SLOT_COUNT,action='出战'}){
 if(typeof start!=='function'||![1,2].includes(localPlayers))throw TypeError('请提供对局入口和本机玩家数');
 const first=PlantPick.create({scope:'versus-p1',slots});
 function playerOne(){
  if(localPlayers===1)return plantPickPanel({draft:first,title:'双人擂台战选卡',back,start,action});
  plantPickPanel({draft:first,title:'P1 选植物',back,action:'下一位',next:playerTwo});
 }
 function playerTwo(){
  const second=PlantPick.create({scope:'versus-p2',slots});
  // P1 is still just a draft while P2 is choosing. Cancel/previous must not
  // write either player's preferences or spend resources. Revalidate both.
  plantPickPanel({draft:second,title:'P2 选植物',back:playerOne,action,
   start:right=>first.confirm(left=>start(left,right))});
 }
 playerOne();
}
