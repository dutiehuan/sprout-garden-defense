// The arena owns the viewport. The campaign dialog and its click handlers stay closed.
function peopleDefenseQuestionPool(readable){
  const subjects=profile.subject==='mix'?Object.keys(Study.subjects):[profile.subject];
  const history=recent.slice(),pool=new Map(),tested=new Set();
  for(let i=0;i<36;i++){
    const subject=subjects[i%subjects.length];
    const q=Study.drawFor(subject,profile.grade,history,profile.prefer);
    history.push(q.id);
    if(tested.has(q.id))continue;
    tested.add(q.id);
    // A family exercise can contain 550 characters. Do not turn it into microprint.
    if(q.id.startsWith('family-')&&!readable(q))continue;
    pool.set(q.prompt,q);
  }
  // Top up a short deck without changing the user's bank, grade or subject.
  for(let i=0;pool.size<8&&i<36;i++){
    const q=Study.drawFor(subjects[i%subjects.length],profile.grade,history,false);
    history.push(q.id);
    if(!pool.has(q.prompt))pool.set(q.prompt,q);
  }
  return [...pool.values()];
}

function peopleIcon(name){
  if(name==='heart'||name==='star')return `<img alt="" src="${clayURL('icon-'+name)}">`;
  const shapes={
    back:'M15 4 7 12l8 8',mode:'M8 5v14M16 5v14',
    spark:'M14 1 3 14h7l-1 9 12-14h-8Z',
    crown:'M2 6 8 10 12 3 16 10 22 6 19 18H5ZM6 21H18'
  };
  const line=['mode','back','crown'].includes(name);
  return `<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${shapes[name]}" fill="${line?'none':'currentColor'}" stroke="currentColor" stroke-width="${line?2.6:.5}" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
}

function peopleBossHP(foe,count){
  return (foe.rank==='final'?1200:900)*count;
}
function peopleBossPicker(count=2){
  const bosses=foeStats.filter(f=>f.rank).sort((a,b)=>Profile.foeStage[a.id]-Profile.foeStage[b.id]);
  const available=bosses.filter(f=>canDefendBoss(f.id));
  let selected=canDefendBoss(profile.arenaBoss)?profile.arenaBoss:available[0]?.id;
  const perPage=4,pages=Math.ceil(bosses.length/perPage);
  let index=Math.max(0,Math.floor(bosses.findIndex(f=>f.id===selected)/perPage));
  function deploy(){
    if(!canDefendBoss(selected))return peopleBossPicker(count);
    if(profile.arenaBoss!==selected){profile.arenaBoss=selected;save()}
    peopleDefensePick({count,id:selected});
  }
  function sync(){
    for(const b of sheet.querySelectorAll('[data-boss]'))
      b.setAttribute('aria-pressed',String(Number(b.dataset.boss)===selected));
    for(const b of sheet.querySelectorAll('[data-seats]'))
      b.setAttribute('aria-pressed',String(Number(b.dataset.seats)===count));
    const start=sheet.querySelector('[data-start-boss]');
    start.disabled=!canDefendBoss(selected);
    start.textContent=start.disabled?'尚未解锁':'下一步 · 选植物';
    sheet.querySelector('.boss-hint').textContent=start.disabled?
      '通关第 1 关点亮首领图鉴':count+' 人合作 · 基础生命 '+peopleBossHP(foeStats[selected],count);
  }
  function card(f){
    const id=f.id,open=canDefendBoss(id);
    const title=open?f.name:'未点亮',detail=open?f.role:unlockLabel(true,id);
    return btn(artTag('foe',id,open?'':'silhouette')+
      (open?'':'<i class="boss-lock" aria-hidden="true"></i>')+
      '<b>'+title+'</b><small>'+detail+'</small>',
      open?()=>{if(canDefendBoss(id)){selected=id;sync()}}:null,
      'boss-card '+f.rank,'data-boss="'+id+'"');
  }
  function redraw(){
    const start=index*perPage;
    screen('boss-picker','多人防御战',()=>`
      <div class="boss-page">
        ${btn('‹',index?()=>{index--;redraw()}:null,'','aria-label="上一页首领"')}
        <b>选择首领　${index+1} / ${pages}</b>
        ${btn('›',index+1<pages?()=>{index++;redraw()}:null,'','aria-label="下一页首领"')}
      </div>
      <div class="boss-cards">${bosses.slice(start,start+perPage).map(card).join('')}</div>
      <div class="boss-hint" role="status"></div>
      <div class="boss-controls">
        ${[2,3,4].map(n=>btn(n+' 人',()=>{count=n;sync()},'','data-seats="'+n+'"')).join('')}
        ${btn('',deploy,'primary','data-start-boss')}
      </div>`,home,1,()=>btn('图鉴 '+available.length+'/'+bosses.length,()=>atlas(redraw,true),'secondary'));
    sync();
  }
  redraw();
}

// A pair of floating stone gauntlets frames the selected opponent. The
// crystal and the walking sprite keep their own, unscaled hit coordinates.
function peopleGauntlets(id){
  const foe=foeStats[id],gem=foe.color||({7:'#b9f249',8:'#72ecff',9:'#ff8945',10:'#b892ff'})[id];
  const fist=`<path d="M147 86Q98 46 63 85L38 138 108 157 141 128Z" fill="url(#pa-rock)" stroke="#122633" stroke-width="6"/>
    <path d="M77 86Q93 39 143 40L128 60 143 78 106 105Z" fill="url(#pa-stone)" stroke="#122633" stroke-width="5"/>
    <path d="M95 74L130 50 119 68 127 77 107 89Z" fill="#dcff933e"/>
    <path d="M41 159Q1 158 0 186L10 218 52 235 88 213 85 173Z" fill="url(#pa-rock)" stroke="#171e32" stroke-width="6"/>
    <path d="M14 192L13 211 32 221 30 195M37 198L39 226 58 221 60 195M64 193L67 217 81 208 78 184"
      fill="#283b36" stroke="#0c2021" stroke-width="3"/>
    <path d="M57 87L92 104 118 149 100 178 62 188 15 171 11 137Z" fill="url(#pa-stone)" stroke="#13232a" stroke-width="6" stroke-linejoin="round"/>
    <path d="M13 134L55 91 88 106 66 139 36 151Z" fill="#e1ffae" opacity=".28"/>
    <path d="M12 140L59 163 106 142 111 158 63 183 14 162Z" stroke="#492d2c" stroke-width="4" fill="url(#pa-brass)"/>
    <path d="M27 132L50 104 70 134 49 156Z" fill="#182c2f" stroke="#ffdf82" stroke-width="4"/>
    <path d="M36 132L50 114 61 133 49 147Z" fill="currentColor"/><path d="M36 132L50 114 48 134Z" fill="white" opacity=".9"/>
    <path d="M25 118Q1 100 2 70Q28 92 50 85L54 96Z" fill="url(#pa-brass)" stroke="#293039" stroke-width="4"/>
    <path d="M22 167L57 184M10 186L22 190M66 113L75 120" fill="none" stroke="#ffefae" stroke-width="4" stroke-linecap="round"/>
    <path d="M67 100L77 117 74 132 83 141M24 151L30 149 37 161" fill="none" stroke="#254542" stroke-width="3"/>
    <path d="M19 198L24 208M43 206L48 215M68 200L72 207" fill="none" stroke="#a3d879" stroke-width="4" stroke-linecap="round"/>`;
  return `<svg class="pa-guards" width="100%" height="100%" viewBox="0 0 360 300" aria-hidden="true" style="overflow:visible;color:${gem}">
    <defs>
      <linearGradient id="pa-rock" x2=".2" y2="1"><stop stop-color="#92c85b"/><stop offset=".52" stop-color="#498451"/><stop offset="1" stop-color="#174038"/></linearGradient>
      <linearGradient id="pa-stone" x2=".4" y2="1"><stop stop-color="#def577"/><stop offset=".33" stop-color="currentColor"/><stop offset=".65" stop-color="#468053"/><stop offset="1" stop-color="#213248"/></linearGradient>
      <linearGradient id="pa-brass" x2=".18" y2="1"><stop stop-color="#fffac4"/><stop offset=".43" stop-color="#ffca44"/><stop offset="1" stop-color="#8a3c29"/></linearGradient>
    </defs>
    <g class="pa-fist">${fist}</g><g transform="translate(360 0) scale(-1 1)"><g class="pa-fist">${fist}</g></g>
  </svg>`;
}

function peopleArena(count,id){
  const seats=Array.from({length:count},(_,i)=>PeopleDefenseBattle.plantFor(count,i));
  return `<section class="people-boss-zone" aria-label="Boss 状态">
    ${peopleArenaArt(id)}
    <div class="pa-line">
      ${seats.map((p,i)=>`<button class="pa-plant" data-plant="${i}" data-art="${p.art}" data-color="${p.color}"
        aria-label="P${i+1} ${p.name}" style="--accent:${p.color}" disabled>
        <img alt="" src="${clayURL('plant-'+p.art)}"><span>P${i+1}</span>
      </button>`).join('')}
    </div>
    <div class="pd-hud">
      <button data-action="home" aria-label="返回主菜单">${peopleIcon('back')}</button>
      <div class="pd-brand"><span>多人防御战</span><small>第 1 波</small></div>
      <div class="pd-vitals">
        <div class="pd-title"><strong>${peopleIcon('crown')}<span></span></strong><b></b></div>
        <div class="pd-meter"><i></i></div>
      </div>
      <div class="pd-clock"><small>防线 100%</small><time aria-label="已战斗时间">00:00</time></div>
      <button data-action="mode" aria-label="切换人数或暂停">${peopleIcon('mode')}${count}人</button>
    </div>
    <div class="pd-warning" role="status"></div>
  </section>
  <div class="people-answer-zones" aria-label="多人答题区">
   ${seats.map((p,i)=>`<section class="people-answer-zone people-player-zone" data-player-zone="${i}" aria-label="玩家 ${i+1}答题区" style="--accent:${p.color};--shade:${p.shade}">
    <div class="pd-info">
      <strong class="pd-id"><img src="${clayURL('plant-'+p.art)}" alt="">P${i+1}</strong>
      <div class="pd-health"><span>${peopleIcon('heart')}<b></b></span><div class="pd-meter"><i></i></div></div>
      <span class="pd-streak">${peopleIcon('spark')}<em>连对</em><b></b></span>
      <span class="pd-score">${peopleIcon('star')}<em>得分</em><b></b></span>
      <button class="pd-skill" aria-label="P${i+1} 技能" data-skill="${i}" aria-pressed="false">技能</button>
    </div>
    <h2></h2>
    <div class="people-choices"></div>
    <div class="pd-chain" aria-hidden="true"><span>答对发射${p.tone}色弹道</span><i></i><i></i><i></i><i></i><i></i></div>
   </section>`).join('')}
  </div>
  <canvas class="pd-effects" aria-hidden="true"></canvas>`;
}

function peopleRanking(result){
  const lead=Math.max(1,result.ranking[0].damage);
  return `<section class="pd-summary" aria-label="伤害排名" role="status">
   <h2>${result.won?'防御成功':'防线失守'}</h2>
   <div class="pd-board">
    <div class="people-rank-row"><span>排名</span><span>玩家</span><span>伤害</span><span>得分</span><span>正确率</span><span>最高连对</span></div>
    ${result.ranking.map(p=>`<div class="people-rank-row" style="--accent:${PeopleDefenseBattle.plantFor(result.ranking.length,p.index).color};--share:${100*p.damage/lead}%">
      <b>${p.rank}</b><strong>P${p.index+1}</strong><b>${p.damage}</b><span>${p.score}</span><span>${p.accuracy}%</span><span>${p.streak}</span>
    </div>`).join('')}
   </div>
   <div class="pd-actions"><button data-action="home">返回主菜单</button><button data-action="again">再战一局</button></div>
  </section>`;
}

// Measure actual glyph boxes again after a rotation. Only reduce type when the text needs it.
function fitPeopleText(zone){
  if(!zone.offsetWidth)return;
  const title=zone.querySelector('h2');
  const choices=zone.querySelector('.people-choices');
  const labels=[...choices.querySelectorAll('span')];
  const range=document.createRange();
  function fits(n){
    // A centered line may protrude above its box without increasing scrollHeight.
    range.selectNodeContents(n);
    const b=n.getBoundingClientRect(),r=range.getBoundingClientRect();
    return r.top>=b.top-1&&r.bottom<=b.bottom+1&&r.left>=b.left-1&&r.right<=b.right+1;
  }
  function fit(nodes){
    if(nodes.every(fits))return;
    let lo=1,hi=Math.ceil(parseFloat(getComputedStyle(nodes[0]).fontSize));
    while(hi-lo>1){
      const mid=Math.floor((hi+lo)/2);
      for(const n of nodes)n.style.fontSize=mid+'px';
      if(nodes.every(fits))lo=mid;else hi=mid;
    }
    for(const n of nodes)n.style.fontSize=lo+'px';
  }
  for(const n of [title,...labels])n.style.fontSize='';
  choices.classList.remove('pd-wide');
  // Reduce the badge and its gutters first. A/B/C always stay visible.
  const needsSpace=n=>!fits(n)||/[A-Za-z]{6}/.test(n.textContent)&&n.clientWidth<7*parseFloat(getComputedStyle(n).fontSize);
  if(labels.some(needsSpace))
    choices.classList.add('pd-wide');
  fit([title]);fit(labels);
}

function peopleDefensePanel(back=home,count=2,session={fullscreen:false},id=profile.arenaBoss,lineup){
  if(!canDefendBoss(id))return peopleBossPicker(count);
  if(!PeopleDefenseDraft.create({count}).valid(lineup))return peopleDefensePick({count,id,back,session});
  const opponent=foeStats[id];
  closePanel();
  panel='people-defense';
  engine.enter('arena');
  engine.audio.scene('battle',{newRound:true});
  const page=document.documentElement;
  page.classList.add('pd-active');
  view.tabIndex=-1;
  const root=document.createElement('main');
  root.className='people-defense-screen';
  root.setAttribute('aria-label','多人防御战');
  root.dataset.bossId=id;
  root.tabIndex=-1;
  root.dataset.players=count;
  root.dataset.phase='play';
  root.innerHTML=peopleArena(count,id);
  document.body.appendChild(root);
  root.focus({preventScroll:true});
  view.setAttribute('aria-hidden','true');
  const zones=[...root.querySelectorAll('.people-player-zone')];
  const visibleQuestions=[];
  const boss=root.querySelector('.people-boss-zone');
  boss.querySelector('.pa-avatar').insertAdjacentHTML('beforebegin',peopleGauntlets(id));
  const arms=[...boss.querySelectorAll('.pa-fist')];
  const still=matchMedia('(prefers-reduced-motion: reduce)');
  let liftAt=0,gesture='';
  function poseBoss(t){
    motion.move(t);
    const wind=Math.min(1,Math.max(0,(t-liftAt)/.85));
    for(let i=0;i<arms.length;i++){
      const lift=gesture==='meteor'?70:gesture==='frost'?34:gesture==='shadow'?52:i?25:48;
      const rise=gesture?wind*lift:0;
      const sway=still.matches?0:Math.sin(t*3.8+i*Math.PI)*5;
      const spread=gesture==='shadow'?18:gesture==='frost'?-14:0;
      arms[i].setAttribute('transform','translate('+(spread*wind)+' '+(sway-rise)+') rotate('+(-rise*.33)+' 68 150)');
    }
  }
  const first=zones[0],plants=[...root.querySelectorAll('.pa-plant')];
  const skills=zones.map(z=>z.querySelector('.pd-skill'));
  const clock=root.querySelector('.pd-clock time'),wave=root.querySelector('.pd-brand small');
  const defense=root.querySelector('.pd-clock small');
  let waveIndex=0;
  const questions=peopleDefenseQuestionPool(q=>{
    renderQuestion(0,q);
    const texts=first.querySelectorAll('h2,.people-choice span');
    return [...texts].every(n=>parseFloat(getComputedStyle(n).fontSize)>=(count===2?12:11));
  });
  const base={bossName:opponent.name,bossHp:peopleBossHP(opponent,count),playerHp:180,playerCount:count,questions};
  const battle=PeopleDefenseBattle.create(PeopleDefenseDifficulty.options(base,lineup.difficulty,lineup.bossHealth));
  const initial=battle.start();
  boss.querySelector('.pd-title strong span').textContent=initial.boss.name;
  const fx=PeopleDefenseRound.mount(root,lineup,peopleEffects(root,zones));
  const motion=peopleBossMotion(boss);
  const releaseLayers=engine.define('arena',poseBoss,fx.paint,...fx.nodes);
  engine.effects('arena',root.querySelector('.pa-lights'),fx.lights);
  let closed=false,paused=false,ended=false,frameId,last=0,now=0,settleAt=0,previousFocus;
  const unlock=zones.map(()=>0);
  // A native orientation event can precede the final visual viewport and
  // cutout values. Update the bitmap at resize time, then sample the settled
  // geometry before painting. ResizeObserver also covers inset-only changes.
  let fitFrame=0;
  function queueFit(){
    if(fitFrame||closed||root.classList.contains('pd-finished'))return;
    fitFrame=requestAnimationFrame(()=>{
      fitFrame=0;
      resize();
    });
  }
  function viewportChanged(){
    resize();
    queueFit();
  }
  function stopLayout(){
    observer.disconnect();
    window.removeEventListener('resize',viewportChanged);
    window.removeEventListener('orientationchange',viewportChanged);
    window.visualViewport?.removeEventListener('resize',viewportChanged);
    window.screen?.orientation?.removeEventListener?.('change',viewportChanged);
    if(fitFrame)cancelAnimationFrame(fitFrame);
  }
  function dispose(){
    closed=true;
    releaseLayers();
    engine.cancel('arena',frameId);
    stopLayout();
    window.removeEventListener('keydown',onKey);
    window.removeEventListener('sproutbackground',pauseOnLeave);
    document.removeEventListener('fullscreenchange',syncFullscreen);
    root.remove();
    panel='';view.tabIndex=0;view.removeAttribute('aria-hidden');
  }
  function releaseFullscreen(){
    if(session.fullscreen&&document.fullscreenElement===page)document.exitFullscreen().catch(()=>{});
  }
  function leave(){
    session.left=true;
    dispose();
    page.classList.remove('pd-active');
    releaseFullscreen();
    if(back!==home)refreshGardenView();
    back();
  }
  function restart(n){
    dispose();
    page.classList.remove('pd-active');
    peopleDefensePick({count:n,id,back,session,difficulty:lineup.difficulty});
  }
  function syncFullscreen(){
    queueFit();
    if(!document.fullscreenElement)session.fullscreen=false;
    const button=root.querySelector('[data-action=fullscreen]');
    if(button)button.textContent=document.fullscreenElement?'退出全屏':'全屏';
  }
  async function toggleFullscreen(button){
    try{
      if(document.fullscreenElement)await document.exitFullscreen();
      else{
        await page.requestFullscreen();
        session.fullscreen=true;
        // Entry may finish after returning home. Switching seats or replaying
        // closes this panel too, but keeps the same arena session alive.
        if(session.left)releaseFullscreen();
      }
    }catch{
      // Some embedded browsers advertise the API but decline the request.
      button.textContent='全屏不可用';
      button.disabled=true;
    }
  }
  function togglePause(){
    if(ended)return;
    if(!paused)previousFocus=document.activeElement;
    last=0;paused=!paused;
    root.classList.toggle('pd-paused',paused);
    // A pending skill keeps its target selection through pause. Remove the
    // plant buttons from keyboard navigation until the arena resumes too.
    stats(battle.getState());
    if(paused){
      engine.cancel('arena',frameId);
      root.insertAdjacentHTML('beforeend',`<section class="pd-intermission">
       <div class="pd-pause-title"><h2>战斗暂停</h2>
        ${document.fullscreenEnabled&&!window.Capacitor?.isNativePlatform?.()&&!navigator.userAgent.includes('Electron/')?'<button data-action="fullscreen"></button>':''}
       </div>
       <div class="pd-combos"><span>${peopleIcon('star')}3 连对 · 星爆连击</span><span>${peopleIcon('spark')}5 连对 · 雷光裁决</span></div>
       <div class="pd-actions">${[2,4,3].filter(n=>n!==count).map((n,i)=>
         `<button data-action="${i?'alternate':'switch'}" data-restart="${n}">${n} 人新局</button>`).join('')}
         <button data-action="resume">继续战斗</button></div>
      </section>`);
      syncFullscreen();
      root.querySelector('[data-action="resume"]').focus({preventScroll:true});
    }else{
      root.querySelector('.pd-intermission').remove();
      resize();
      const target=root.contains(previousFocus)?previousFocus:root;
      target.focus({preventScroll:true});
      frameId=engine.next('arena',animate);
    }
  }
  function pauseOnLeave(){last=0;if(!paused&&!ended)togglePause()}
  function onKey(e){
    // Holding Enter must not submit a replacement question or activate the replay button.
    if(e.repeat&&e.key==='Enter'&&root.contains(e.target))e.preventDefault();
    if(e.key==='Escape'&&!e.repeat){
      e.preventDefault();
      if(ended)leave();else togglePause();
    }
  }
  function vitals(node,p){
    const label=node.querySelector('b'),value=p.hp+' / '+p.maxHp;
    if(label.textContent===value)return;
    label.textContent=value;
    node.setAttribute('aria-label','生命 '+value);
    node.querySelector('.pd-meter i').style.width=(p.hp/p.maxHp*100)+'%';
  }
  let shownSecond=-1,readyUpdate=Infinity;
  const aiming=new Set();
  function stats(state){
    readyUpdate=Infinity;
    vitals(root.querySelector('.pd-vitals'),state.boss);
    const current=state.players.reduce((n,p)=>n+p.hp,0);
    const total=state.players.reduce((n,p)=>n+p.maxHp,0);
    const defenseText='防线 '+Math.ceil(100*current/total)+'%';
    if(defense.textContent!==defenseText)defense.textContent=defenseText;
    const selecting=state.players.some(p=>p.aiming);
    root.classList.toggle('pd-aim',selecting);
    for(const [i,p] of state.players.entries()){
      const zone=zones[i];
      if(p.aiming)aiming.add(i);else aiming.delete(i);
      const button=skills[i],plant=plants[i];
      const remaining=p.readyAt-state.time;
      const cooling=remaining>1e-9;
      const label=!p.hp?'倒下':p.channel?'蓄力':p.aiming?'取消':cooling?Math.ceil(remaining)+'s':p.energy?'技能':'充能';
      if(button.textContent!==label){
        button.textContent=label;
        button.setAttribute('aria-label','P'+(i+1)+' '+label+(p.aiming?'，请点场上植物':''));
      }
      if(cooling)readyUpdate=Math.min(readyUpdate,p.readyAt-Math.ceil(remaining)+1);
      button.disabled=!p.hp||!!p.channel||cooling||!p.energy||state.phase!=='play';
      button.setAttribute('aria-pressed',String(p.aiming));
      plant.disabled=paused||!p.hp||!selecting;
      plant.classList.toggle('pa-down',!p.hp);
      plant.classList.toggle('pa-own',p.aiming);
      zone.classList.toggle('pd-selecting',p.aiming);
      vitals(zone.querySelector('.pd-health'),p);
      const streak=zone.querySelector('.pd-streak b');
      if(streak.textContent!==String(p.streak)){
        streak.textContent=p.streak;
        const progress=p.streak?(p.streak-1)%5+1:0;
        zone.querySelectorAll('.pd-chain i').forEach((el,j)=>el.classList.toggle('lit',j<progress));
      }
      const score=zone.querySelector('.pd-score b');
      if(score.textContent!==String(p.score))score.textContent=p.score;
      if(!p.hp&&!zone.classList.contains('pd-down')){
        visibleQuestions[i]=null;
        sound('fall');
        zone.classList.add('pd-down');
        zone.querySelector('h2').textContent='已倒下';
        zone.querySelector('.people-choices').replaceChildren();
      }
    }
  }
  function renderQuestion(i,q){
    visibleQuestions[i]=q.id;
    const zone=zones[i];
    zone.querySelector('h2').textContent=q.prompt;
    const choices=zone.querySelector('.people-choices');
    const focus=choices.contains(document.activeElement)?Number(document.activeElement.dataset.choice):-1;
    choices.innerHTML=q.choices.map((label,j)=>`<button class="people-choice" data-player="${i}" data-choice="${j}"
      aria-label="玩家 ${i+1} 选项 ${'ABCD'[j]} ${escapeHTML(label)}"><b>${'ABCD'[j]}</b><span>${escapeHTML(label)}</span></button>`).join('');
    fitPeopleText(zone);
    if(focus>=0)(choices.children[focus]||choices.firstElementChild).focus({preventScroll:true});
  }
  function resize(){
    if(closed||!root.clientWidth||!root.clientHeight||root.classList.contains('pd-finished'))return;
    const hud=root.querySelector('.pd-hud');
    boss.style.setProperty('--hud-height',Math.ceil(hud.getBoundingClientRect().height)+'px');
    const avatar=boss.querySelector('.pa-avatar');
    const side=avatar.clientHeight*devicePixelRatio>392?784:392;
    if(avatar.width!==side){
      avatar.width=avatar.height=side;
      avatar.dispatchEvent(new Event('contextrestored'));
    }
    if(!paused)zones.forEach(fitPeopleText);
    fx.resize();
  }
  function choose(button){
    const i=Number(button.dataset.player);
    if(ended||paused||unlock[i]||!root.contains(button))return;
    const reply=battle.answer(Number(button.dataset.choice),i,visibleQuestions);
    if(reply.ignored)return;
    unlock[i]=now+(reply.correct ? .42 : .73);
    const options=zones[i].querySelectorAll('.people-choice');
    options[reply.answer].classList.add('pd-right');
    if(!reply.correct)button.classList.add('pd-wrong');
    for(const option of options)option.setAttribute('aria-disabled','true');
    stats(battle.getState());
    sound(reply.correct?'correct':'wrong');
    if(reply.shot)fx.fire(i,reply.shot,reply.heal);
  }
  function cast(button){
    if(closed||ended||paused||button.disabled)return;
    if(button.hasAttribute('data-skill')){
      battle.skill(Number(button.dataset.skill));
    }else{
      const plant=Number(button.dataset.plant);
      // Simultaneous players can each select their own plant. When targeting
      // an ally, give the first outstanding request priority.
      const caster=aiming.has(plant)?plant:aiming.values().next().value;
      if(!battle.target(caster,plant))return;
      fx.channel(caster,plant,PeopleDefenseBattle.channelTime);
    }
    stats(battle.getState());
  }
  // Pointer events include non-primary fingers. Ignore their subsequent compatibility clicks.
  root.addEventListener('pointerdown',e=>{
    // Pause by click without moving keyboard focus away from the selected choice.
    if(e.target.closest('[data-action=mode]')&&document.activeElement?.matches('.people-choice'))e.preventDefault();
    const b=e.target.closest('.people-choice,.pd-skill,.pa-plant');
    if(b&&e.button===0){
      e.preventDefault();
      // WebViews may deliver the first down before a pending resize frame.
      // Keep the target of that down through reflow. Only a new press can
      // submit the replacement question, even when contacts cross seats.
      if(fitFrame)resize();
      if(b.matches('.people-choice'))choose(b);else cast(b);
    }
  });
  root.addEventListener('click',e=>{
    const b=e.target.closest('button');
    if(!b||closed)return;
    if(b.matches('.people-choice')){if(e.detail===0)choose(b);return}
    if(b.matches('.pd-skill,.pa-plant')){if(e.detail===0)cast(b);return}
    switch(b.dataset.action){
      case 'home':leave();break;
      case 'again':restart(count);break;
      case 'fullscreen':toggleFullscreen(b);break;
      case 'switch':case 'alternate':restart(Number(b.dataset.restart));break;
      case 'mode':case 'resume':togglePause();break;
    }
  });
  function animate(stamp){
    if(closed||paused)return;
    const dt=last&&!document.hidden?Math.min(.1,(stamp-last)/1000):0;
    last=stamp;
    if(dt>0){
      now+=dt;
      if(Math.floor(now)!==shownSecond){
        shownSecond=Math.floor(now);
        clock.textContent=[Math.floor(now/60),shownSecond%60].map(n=>String(n).padStart(2,'0')).join(':');
      }
      const events=battle.tick(dt);
      fx.step(dt,events);
      for(const event of events){
        const charging=event.kind==='windup';
        if(charging||event.kind==='launch'){
          if(charging){
            boss.style.setProperty('--cast-color',event.skill.color);
            wave.textContent='第 '+(++waveIndex)+' 波';
          }
          boss.classList.toggle('pd-windup',charging);
          gesture=charging?event.skill.id:'';
          liftAt=event.at;
          motion.change(charging,event.at);
          boss.querySelector('.pd-warning').textContent=charging?event.skill.name:'';
          for(const [i,z] of zones.entries())z.classList.toggle('pd-target',charging&&event.targets.includes(i));
        }
        // A slow frame can cross the exact windup or launch by almost 100 ms.
        for(const i of event.interrupted||[])fx.interrupt(i);
        fx.react(event,Math.max(0,now-event.at));
      }
      const next=unlock.some(t=>t&&t<=now);
      if(events.length||next||now+1e-9>=readyUpdate){
        const s=battle.getState();
        stats(s);
        if(!ended&&s.phase!=='play'){
          ended=true;settleAt=s.time+.92;
          fx.cancelAttacks();
          engine.audio.scene(null);if(!s.boss.hp)sound('fall');
          boss.classList.remove('pd-windup');
          boss.querySelector('.pd-warning').textContent='';
          root.dataset.phase=s.phase;
          motion.finish(s.time,s.phase==='won');
          zones.forEach(z=>z.classList.remove('pd-target'));
        }
        for(const [i,t] of unlock.entries())if(t&&t<=now){
          unlock[i]=0;
          if(!ended&&s.players[i].hp)renderQuestion(i,s.players[i].question);
        }
      }
      engine.paint('arena',now);
      if(ended&&now+1e-9>=settleAt){
        const result=battle.result();
        releaseLayers();
        stopLayout();
        root.classList.add('pd-finished');
        root.querySelector('.people-answer-zones').remove();
        root.querySelector('.pd-hud').remove();
        root.querySelector('.people-boss-stage').remove();
        root.querySelector('.pa-line').remove();
        root.querySelector('.pd-effects').remove();
        root.insertAdjacentHTML('beforeend',peopleRanking(result));
        root.querySelector('[data-action="again"]').focus({preventScroll:true});
        sound(result.won?'win':'lose');
        return;
      }
    }
    frameId=engine.next('arena',animate);
  }
  stats(initial);
  initial.players.forEach((p,i)=>renderQuestion(i,p.question));
  const observer=new ResizeObserver(resize);
  zones.forEach(z=>observer.observe(z));
  // Safe-area padding can move the warning without changing the HUD content size.
  observer.observe(root.querySelector('.pd-hud'),{box:'border-box'});
  observer.observe(root);
  resize();
  window.addEventListener('resize',viewportChanged);
  window.addEventListener('orientationchange',viewportChanged);
  window.visualViewport?.addEventListener('resize',viewportChanged);
  window.screen?.orientation?.addEventListener?.('change',viewportChanged);
  window.addEventListener('keydown',onKey);
  window.addEventListener('sproutbackground',pauseOnLeave);
  document.addEventListener('fullscreenchange',syncFullscreen);
  frameId=engine.next('arena',animate);
  return battle;
}
