function artTag(kind,id,css=''){
 return `<canvas width="196" height="196" class="unit-art ${css}" data-art="${kind}" data-id="${id}" aria-hidden="true"></canvas>`;
}
function paintUnits(){
 const previous=c;
 try{
  for(const canvas of sheet.querySelectorAll('canvas[data-art]')){
   c=canvas.getContext('2d');c.lineCap=c.lineJoin='round';
   const t=Number(canvas.dataset.id);
   if(canvas.dataset.art==='foe'){
    const hp=foeStats[t].hp;
    at(98,116,foeStats[t].rank==='final'||t===4?1.26:1.42);
    c.translate(0,-midY(0));
    foeArt({x:0,row:0,t,hp,maxHp:hp,stride:.4,seed:1,slow:0,cycle:0},1.5,true);
    end();
   }else drawPlant(t,98,106,1.67,1.9);
  }
 }finally{c=previous}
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
 const index=options.deck?.indexOf(id)??-1;
 const title=locked?(hidden?'隐藏植物':enemy?'未知僵灵':'未知植物'):name;
 const status=locked?unlockLabel(enemy,id):enemy?role:`<i class="solar"></i>${s.cost} · ${role}`;
 const css=`packet ${enemy?'enemy '+(!locked&&rank||''):hidden?'rare':''} ${index>=0?'picked':''} ${locked?'unowned':''}`;
 const toggle=options.deck&&!locked;
 const info=toggle?btn('i',open,'info',`aria-label="查看${name}资料"`):'';
 return `<div class="packet-wrap">
 ${btn(`<span class="artwell" style="--tint:${locked?'#bcae93':s.tint||'#dcd1ff'}">${artTag(enemy?'foe':'plant',id,secret?'silhouette':'')}${secret?'<em>?</em>':''}</span>
  <b>${title}</b><small>${status}</small>${index>=0?`<span class="order">${index+1}</span>`:''}`,
  toggle?()=>options.toggle(id):open,css,`data-unit="${id}" ${toggle?`aria-pressed="${index>=0}"`:''}`)}
 ${info}</div>`;
}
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
  <div class="specimen ${enemy?'foe-sample':s.hidden?'rare-sample':''}">
   <div class="sample-art">${artTag(kind,id)}</div>
   <div><span class="tag">${s.role}</span><p>${s.skill}</p><small>${status}</small></div>
  </div>
  ${metrics(enemy?[['生命',s.hp],['移速（像素/秒）',s.speed],['每口伤害',id===4?'36 / 72':bitePower(id)]]:
    [['需要阳光',s.cost],['生命',s.hp],['冷却',s.cd+' 秒']])}
  ${enemy?'':hint('<b>专属技能 · '+s.signature.name+'</b>　'+s.signature.text+'。战斗中随机触发，也可点植物答题，答对一次可主动释放一次。')}
  ${hint(`<b>${enemy?'应对方法':'种植建议'}</b>　${s.tip}`)}
  ${foot(btn('返回',back,'primary'))}
  `,back,enemy?1:id);
}
function atlas(back=closePanel,enemy=false){
 const redraw=()=>atlas(back,enemy);
 const entries=enemy?foeStats:seeds;
 function open(id){
  const top=sheet.querySelector('.content').scrollTop;
  unitInfo(enemy?'foe':'plant',id,()=>{redraw();sheet.querySelector('.content').scrollTop=top});
 }
 screen('atlas','花园图鉴',()=>`
  <div class="split">
   <div class="filters">
    ${btn('植物 · '+seeds.filter(s=>hasPlant(s.id)).length+'/'+seeds.length,()=>atlas(back,false),!enemy?'chosen':'')}
    ${btn('僵灵 · '+foeStats.filter(f=>discovered(f.id)).length+'/'+foeStats.length,()=>atlas(back,true),enemy?'chosen':'')}
   </div>
   <small>点卡片查看${enemy?'技能与应对方法':'能力与获得方式'}</small>
  </div>
  <div class="packets">${entries.map(s=>packet(s,()=>open(s.id),{enemy})).join('')}</div>
  ${hint(enemy?'守住首次遇到它的关卡，点亮对应的僵灵图鉴。':rareHint())}
  ${foot(btn('返回',back,'primary'))}`,back,enemy?3:0);
}
function recommendDeck(id){
 const extra=id<=10?[]:id%5===0?[49,42,36,47,31]:[30,38,34,48,14];
 const pool=[0,1,2,3,4,...extra,...(id%5===0?[11,8,6,7,5,10]:[10,5,11,7,6,9]),...profile.cards];
 return cleanDeck(pool);
}
function lineup(id,back=null,editing=false){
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
   closePanel();reset(id,deck);speed=profile.speed;checkpoint();resize();render();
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
  const focus=sheet.querySelector(`[data-unit="${i}"]`)?.matches(':focus-visible');
  redraw();
  if(focus)sheet.querySelector(`[data-unit="${i}"]`)?.focus({preventScroll:true});
 }
 function detail(i){unitInfo('plant',i,redraw)}
 function redraw(){
  const message=notice||(!deck.some(canAttack)?'至少选一种能持续攻击的植物':
   !deck.some(t=>t===0||t===9||seeds[t].trait==='sun')?'没有产光植物，阳光会比较紧张':'点卡片选入或移除，点 i 查看资料');
  screen('lineup',`第 ${id} 关 · ${level.name}`,()=>`
   <div class="scout ${id>5?'night':''}">
    <div class="brief"><b>${level.map.name}</b>　<span>初始阳光 ${level.gold}</span>
     <p>${bosses.map(n=>`第 ${n.wave} 波 · ${discovered(n.type)?foeStats[n.type].name:foeStats[n.type].role+' · ？'}（第 ${n.row+1} 行）`).join('<br>')}</p>
    </div>
    <div class="scout-list">${enemyIds.map(t=>btn(artTag('foe',t,discovered(t)?'':'silhouette')+(discovered(t)?'':'<em>?</em>'),()=>unitInfo('foe',t,redraw),
       'scout-foe '+(foeStats[t].rank||''),discovered(t)?`title="${foeStats[t].name}" aria-label="查看${foeStats[t].name}"`:'aria-label="未解锁僵灵"')).join('')}</div>
   </div>
   <div class="split pick-title"><b>选择出战植物</b><small>点卡片选入或移除，点 i 查看资料</small></div>
   <div class="packets">${seeds.filter(s=>hasPlant(s.id)).map(s=>packet(s,()=>detail(s.id),{deck,toggle})).join('')}</div>
   <div class="deploy">
    ${notice||!deck.some(canAttack)||(!deck.some(t=>t===0||t===9||seeds[t].trait==='sun'))?`<small class="deck-note" role="status">${message}</small>`:''}
    <div class="selection"><b>已选 ${deck.length} / ${SLOT_COUNT}</b>
     <div class="tray">${Array.from({length:SLOT_COUNT},(_,i)=>deck[i]===undefined?`<span>${i+1}</span>`:
       btn(artTag('plant',deck[i]),()=>toggle(deck[i]),'tray-card',`aria-label="移除${seeds[deck[i]].name}"`)).join('')}</div>
    </div>
    <div class="deploy-actions">${btn('推荐阵容',()=>{deck=recommendDeck(id);notice='';redraw()},'secondary')}
    ${btn(editing&&unchanged()?'回到草坪':'开始布阵',deck.some(canAttack)?confirm:null,'primary','data-deploy')}</div>
   </div>`,back,1,()=>`<div class="quick-nav">${btn('地图',()=>mapPanel(redraw))}${btn('图鉴',()=>atlas(redraw))}${btn('学习',()=>school(redraw))}</div>`);
  const body=sheet.querySelector('.content');
  body.after(body.querySelector('.deploy'));
  body.scrollTop=top;body.addEventListener('scroll',()=>{if(body.isConnected)top=body.scrollTop});
 }
 redraw();
}
function prizeBlock(){
 if(!game.firstClear)return hint('本关首通奖励已领，重玩可提升星级。');
 const entries=game.entries.map(t=>foeStats[t].name);
 return game.prizes.map(id=>{
  const s=seeds[id];
  return btn(`${artTag('plant',id)}<span><small>${s.hidden?'★ 隐藏植物':'首通新植物'}</small><b>${s.name} · ${s.role}</b></span><strong>查看资料 ›</strong>`,
   ()=>unitInfo('plant',id,resultPanel),'prize '+(s.hidden?'rare':''));
 }).join('')+(entries.length?hint('新点亮的僵灵图鉴　'+entries.join('、')):'');
}
