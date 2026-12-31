function artTag(kind,id,css=''){
 return `<canvas width="196" height="196" class="unit-art ${css}" data-art="${kind}" data-id="${id}" aria-hidden="true"></canvas>`;
}
function paintUnits(){
 const previous=c,painted=new Map();
 try{
  for(const canvas of sheet.querySelectorAll('canvas[data-art]')){
   c=canvas.getContext('2d');c.lineCap=c.lineJoin='round';
   const t=Number(canvas.dataset.id),key=canvas.dataset.art+t;
   // Identical specimens share one drawing only for this panel render.
   if(painted.has(key)){c.drawImage(painted.get(key),0,0);continue}
   painted.set(key,canvas);
   if(canvas.dataset.art==='foe')paintFoePortrait(t);
   else drawPlant(t,98,106,1.67,1.9);
  }
 }finally{c=previous}
}
function foePortraitScale(t){return foeStats[t].rank==='final'||t===4?1.26:1.42}
function paintFoePortrait(t,stride=.4){
 const hp=foeStats[t].hp;
 at(98,116,foePortraitScale(t));
 c.translate(0,-midY(0));
 foeArt({x:0,row:0,t,hp,maxHp:hp,stride,seed:1,slow:0,cycle:0},1.5,true);
 end();
}
function rareHint(){
 const total=seeds.filter(s=>s.hidden);
 return '隐藏植物 '+total.filter(s=>hasPlant(s.id)).length+' / '+total.length+' · 每张地图首领首次通关可得一株';
}
function unlockLabel(enemy,id){
 const stage=(enemy?Profile.foeStage:Profile.seedStage)[id];
 return '通过第 '+stage+' 关';
}
function packet(s,open,options={}){
 const {id,name,role,rank,hidden}=s,enemy=options.enemy;
 const locked=enemy?!discovered(id):!hasPlant(id),secret=locked;
 const title=locked?(hidden?'隐藏植物':enemy?'未知僵灵':'未知植物'):name;
 const status=locked?unlockLabel(enemy,id):enemy?role:`<i class="solar"></i>${s.cost} · ${role}`;
 const css=`packet ${enemy?'enemy '+(!locked&&rank||''):hidden?'rare':''} ${locked?'unowned':''}`;
 const toggle=!locked&&options.toggle;
 const info=toggle?btn('i',open,'info',`aria-label="查看${name}资料"`):'';
 return `<div class="packet-wrap">
 ${btn(`<span class="artwell" style="--tint:${locked?'#bcae93':s.tint||'#dcd1ff'}">${artTag(enemy?'foe':'plant',id,secret?'silhouette':'')}${secret?'<em>?</em>':''}</span>
  <b>${title}</b><small>${status}</small>`,
  toggle?()=>toggle(id):open,css,`data-unit="${id}" ${toggle?'aria-pressed="false"':''}`)}
 ${info}</div>`;
}
const deliveryNames={
 straight:'直射',burst:'三连发',arc:'定点抛射',seek:'追踪',pierce:'贯穿整行',
 scatter:'三路散射',fuse:'延时引爆',rain:'落点轰击',pulse:'范围冲击',bloom:'增益'
};
function unitInfo(kind,id,back){
 const enemy=kind==='foe',s=(enemy?foeStats:seeds)[id];
 if(enemy?!discovered(id):!hasPlant(id)){
  const label=unlockLabel(enemy,id);
  return screen('unit','尚未解锁',()=>`
   <div class="locked-art">${artTag(kind,id,'silhouette')}<em>?</em></div>
   <p class="center"><b>${label}</b> 后点亮这页图鉴</p>
   ${foot(btn('返回',back,'primary'))}`,back,0);
 }
 const first=enemy?Campaign.levels[Profile.foeStage[id]-1]:null;
 const status=enemy?`第 ${first.id} 关 · ${first.name} 首次登场`:
   s.starter?'初始植物':s.hidden?'已收集 · 隐藏植物':'已收集';
 screen('unit',s.name,()=>`
  <div class="unit-detail">
   <div class="unit-facts">
    <div class="specimen ${enemy?'foe-sample':s.hidden?'rare-sample':''}">
     <div class="sample-art">${artTag(kind,id)}</div>
     <div><span class="tag">${s.role}</span> <small>${status}</small><p>${s.skill}</p></div>
    </div>
    ${metrics(enemy?[['生命',s.hp],['移速（像素/秒）',s.speed],['每口伤害',id===4?'36 / 72':bitePower(id)]]:
      [['需要阳光',s.cost],['生命',s.hp],['冷却',s.cd+' 秒']])}
   </div>
   <div class="unit-guidance">
    ${enemy?'':hint(`<b>专属技能 · ${s.signature.name}</b>　${deliveryNames[s.signature.flight]} · ${s.signature.text}。<br>可随机触发。主动释放时点技能，答题攒次数，再选择植物蓄力 0.8 秒。`)}
    ${hint(`<b>${enemy?'应对方法':'种植建议'}</b>　${s.tip}`)}
    ${foot(btn('返回',back,'primary'))}
   </div>
  </div>
  `,back,enemy?1:id);
}
// A read-only detail cannot change the roster. Keep its calling list until
// the player returns, including the card that had keyboard focus.
function inspectUnit(kind,id){
 const list=sheet.firstElementChild,content=list.querySelector('.content');
 const previous=panel,actions=handlers,back=escapePanel,focus=document.activeElement;
 const top=content.scrollTop,width=content.clientWidth,height=content.clientHeight;
 const origin=list.querySelector('canvas[data-art="'+kind+'"][data-id="'+id+'"]').closest('button');
 unitInfo(kind,id,()=>{
  sheet.dataset.panel=panel=previous;handlers=actions;escapePanel=back;
  sheet.replaceChildren(list);
  content.scrollTop=top;
  const target=list.contains(focus)?focus:content;
  target.focus({preventScroll:true});
  if(content.clientWidth!==width||content.clientHeight!==height)
   origin.scrollIntoView({block:'nearest',inline:'nearest'});
 });
}
function atlas(back=closePanel,enemy=false){
 const entries=enemy?foeStats:seeds;
 const open=id=>inspectUnit(enemy?'foe':'plant',id);
 screen('atlas','花园图鉴',()=>`
  <div class="split">
   <div class="filters">
    ${btn('植物 · '+seeds.filter(s=>hasPlant(s.id)).length+'/'+seeds.length,()=>atlas(back,false),!enemy?'chosen':'')}
    ${btn('僵灵 · '+foeStats.filter(f=>discovered(f.id)).length+'/'+foeStats.length,()=>atlas(back,true),enemy?'chosen':'')}
   </div>
   <small>点卡片查看${enemy?'技能与应对方法':'能力与获得方式'}</small>
  </div>
  <div class="packets">${entries.map(s=>packet(s,()=>open(s.id),{enemy})).join('')}</div>
  ${hint(enemy?'通关点亮的僵灵可在双人擂台战·攻防互换中出战，首领还可用于多人防御战。':rareHint()+'。已解锁植物可参加双人擂台战和多人防御战。')}
  ${foot(btn('返回',back,'primary'))}`,back,enemy?3:0);
}
function recommendDeck(id){
 const extra=id<=10?[]:id%5===0?[49,42,36,47,31]:[30,38,34,48,14];
 const pool=[0,1,2,3,4,...extra,...(id%5===0?[11,8,6,7,5,10]:[10,5,11,7,6,9]),...profile.cards];
 return cleanDeck(pool);
}
function lineup(id,back=null,editing=false){
 const config=GameSettingsCampaign.lineupConfig(editing);
 const level=Campaign.levels[id-1];
 let deck=(editing?game.deck:profile.deck).slice(),notice='',top=0;
 const plan=Campaign.plan(id),bosses=plan.queue.filter(n=>foeStats[n.type].rank);
 const enemyIds=Campaign.preview(id);
 const unchanged=()=>deck.join(',')===game.deck.join(',');
 function apply(){
  if(!deck.some(canAttack))return;
  if(editing&&unchanged())return closePanel();
  function deploy(){
   profile.last=id;profile.deck=deck.slice();profile.started=true;inGarden=true;
   engine.audio.scene('menu');closePanel();reset(id,deck);GameSettingsCampaign.prepare(config);speed=profile.speed;checkpoint();resize();render();
  }
  if(!inGarden&&profile.slot&&(profile.slot.phase==='play'||profile.slot.dirty)){
   screen('confirm','开始新的布阵',()=>'<p>新的布阵会覆盖上次未完成的对局，已解锁的关卡和学习记录将保留。</p>'+foot(btn('返回',redraw),btn('确认布阵',deploy,'primary')),redraw);
  }else deploy();
 }
 function confirm(){
  if(editing&&game.dirty&&!unchanged()){
   screen('confirm','重新布阵',()=>`<p>更换植物后，本关的阳光和草坪会恢复到开局状态。</p>
   ${foot(btn('保留原阵容',closePanel),btn('重新布阵',apply,'primary'))}`,redraw);
  }else apply();
 }
 function toggle(i){
  if(!hasPlant(i))return;
  notice='';
  if(deck.includes(i))deck=deck.filter(x=>x!==i);
  else if(deck.length<SLOT_COUNT)deck.push(i);
  else notice='卡位已满，先点一张已选卡移除';
  updateDeck();
 }
 // Keep the scroll container, focused controls and already painted art in place.
 function updateDeck(){
  const deploy=sheet.querySelector('[data-deploy]'),attack=deck.some(canAttack);
  deploy.disabled=!attack;
  deploy.textContent=editing&&unchanged()?'回到草坪':'开始布阵';
  sheet.querySelector('.selection b').textContent=`已选 ${deck.length} / ${SLOT_COUNT}`;
  sheet.querySelector('.deck-note').textContent=notice||(!attack?'至少选一种能持续攻击的植物':
   !deck.some(t=>t===0||t===9||seeds[t].trait==='sun')?'没有产光植物，阳光会比较紧张':'');
  for(const card of sheet.querySelectorAll('.packet.picked')){
   if(deck.includes(Number(card.dataset.unit)))continue;
   card.classList.remove('picked');
   card.setAttribute('aria-pressed','false');
   card.querySelector('.order').remove();
  }
  const slots=sheet.querySelectorAll('.tray-card');
  slots.forEach((slot,i)=>{
   const t=deck[i];
   if(t===undefined){
    if(document.activeElement===slot)(slots[i-1]||sheet.querySelector('.deploy-actions button')).focus({preventScroll:true});
    slot.disabled=true;
    slot.removeAttribute('aria-label');
    slot.textContent=i+1;
    return;
   }
   if(slot.firstElementChild?.dataset.id===String(t))return;
   const card=sheet.querySelector(`.packet[data-unit="${t}"]`);
   card.classList.add('picked');
   card.setAttribute('aria-pressed','true');
   let order=card.querySelector('.order');
   if(!order){
    order=document.createElement('span');order.className='order';card.append(order);
   }
   order.textContent=i+1;
   slot.disabled=false;
   slot.setAttribute('aria-label','移除'+seeds[t].name);
   const art=card.querySelector('canvas'),copy=art.cloneNode(false);
   copy.getContext('2d').drawImage(art,0,0);
   slot.replaceChildren(copy);
  });
 }
 function detail(i){inspectUnit('plant',i)}
 function redraw(){
  screen('lineup',`第 ${id} 关 · ${level.name}`,()=>`
   <div class="scout ${id>5?'night':''}">
    <div class="brief"><b>${level.map.name}</b>　<span>初始阳光 ${GameSettingsDifficulty.startingGold(level.gold,config.difficulty)}</span>
     <p>${bosses.map(n=>`第 ${n.wave} 波 · ${discovered(n.type)?foeStats[n.type].name:foeStats[n.type].role+' · ？'}（第 ${n.row+1} 行）`).join('<br>')}</p>
    </div>
    <div class="scout-list">${enemyIds.map(t=>btn(artTag('foe',t,discovered(t)?'':'silhouette')+(discovered(t)?'':'<em>?</em>'),()=>inspectUnit('foe',t),
       'scout-foe '+(foeStats[t].rank||''),discovered(t)?`title="${foeStats[t].name}" aria-label="查看${foeStats[t].name}"`:'aria-label="未解锁僵灵"')).join('')}</div>
   </div>
   <div class="split pick-title"><b>选择出战植物</b><small>点卡片选入或移除，点 i 查看资料</small></div>
   <div class="packets">${seeds.filter(s=>hasPlant(s.id)).map(s=>packet(s,()=>detail(s.id),{toggle})).join('')}</div>
   <div class="deploy">
    <small class="deck-note" role="status"></small>
    <div class="selection"><b></b>
     <div class="tray">${Array.from({length:SLOT_COUNT},(_,i)=>btn('',()=>toggle(deck[i]),'tray-card')).join('')}</div>
    </div>
    <div class="deploy-actions">${btn('推荐阵容',()=>{deck=recommendDeck(id);notice='';updateDeck()},'secondary')}
    ${btn('',confirm,'primary','data-deploy')}</div>
   </div>`,back,1,()=>`<div class="quick-nav">${btn('地图',()=>mapPanel(redraw))}${btn('图鉴',()=>atlas(redraw))}${btn('学习',()=>school(redraw))}</div>`);
  const body=sheet.querySelector('.content');
  body.after(body.querySelector('.deploy'));
  updateDeck();
  body.scrollTop=top;body.addEventListener('scroll',()=>{if(body.isConnected)top=body.scrollTop});
 }
 redraw();
}
function prizeBlock(){
 if(!game.firstClear)return hint('本关首通奖励已领，重玩可提升星级。');
 const entries=game.entries.map(t=>foeStats[t].name);
 return game.prizes.map(id=>{
  const s=seeds[id];
  return btn(`${artTag('plant',id)}<span><small><img class="prize-medal" alt="" src="${clayURL('icon-coin')}">${s.hidden?'★ 隐藏植物':'首通新植物'}</small><b>${s.name} · ${s.role}</b></span><strong>查看资料 ›</strong>`,
   ()=>unitInfo('plant',id,resultPanel),'prize '+(s.hidden?'rare':''));
 }).join('')+(entries.length?hint('<b>新僵灵图鉴</b>　'+entries.join('、')):'');
}
