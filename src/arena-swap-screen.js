// One screen owns the frame clock and all listeners for a single round.
// Campaign state, checkpointing and input stay dormant behind the dialog.
const ArenaSwap=(()=>{
 const model=ArenaSwapModel,r=model.rules;
 const title='双人擂台战·攻防互换';
 const memo=seat=>'sprout.arena-swap.foes.p'+seat;
 function recalled(seat){
  try{
   const ids=JSON.parse(window.localStorage.getItem(memo(seat)));
   return Array.isArray(ids)?ids:[];
  }catch{return []}
 }
 const scoring='攻方每越线一只得 100 分，攻破再加剩余秒数。守方每点余命得 100 分，每击杀加 1 分。两局相加，同分平手。';
 const how=`每局 ${r.seconds} 秒，僵尸越过左边界扣 1 命。${r.life} 命归零即攻破，时间到还有命就守住。换边后双方重新选卡。`;
 const actions=(...buttons)=>'<div class="as-actions">'+buttons.join('')+'</div>';
 function open(back=home){
  const available=model.cards().some(f=>f.open);
  screen('arena-swap-hall',title,()=>`
   <div class="as-duo">
    <div><canvas width="160" height="160"></canvas><strong>守方 · 种植物</strong></div>
    <i>VS</i>
    <div><canvas width="196" height="196"></canvas><strong>攻方 · 放僵尸</strong></div>
   </div>
   <p>${how}</p><p>${scoring}</p>
   ${available?actions(
     btn('P1 先攻',()=>choose(1),'','data-as-first="1"'),
     btn('抽签',()=>choose(model.draw()),'primary','data-as-draw'),
     btn('P2 先攻',()=>choose(2),'','data-as-first="2"')):
     actions(btn('先通过冒险第 1 关点亮僵尸图鉴',back,'primary','data-as-locked'))}`,back);
  const [defender,attacker]=sheet.querySelectorAll('.as-duo canvas');
  function preview(now){
   if(panel!=='arena-swap-hall'||!defender.isConnected)return;
   if(!document.hidden){
    PlantPickMotion.paint(defender,1,now/1000);
    portrait(attacker,0,now/1000);
   }
   engine.next('arena-swap-hall',preview);
  }
  preview(performance.now());
  function choose(first){
   const match=model.create(first);
   // A cancelled match must not replace even this mode's last complete
   // decks. Keep the 3.7 picker contract, staging its writes until round 2.
   const preferences=new Map();
   const storage=()=>({
    getItem:key=>window.localStorage.getItem(key),
    setItem:(key,value)=>preferences.set(key,value)
   });
   function select(){
    const round=match.results.length+1,attack=round===1?first:3-first,defend=3-attack;
    const draft=PlantPick.create({scope:'arena-swap-p'+defend,storage});
    function plants(){
     plantPickPanel({draft,title:'P'+defend+' 守方',action:'选僵尸',next:foes,
      back:round===1?()=>open(back):summary});
    }
    function foes(){
     const cards=model.cards();
     arenaSwapPick({round,seat:attack,cards,initial:recalled(attack),back:plants,
      economy:`能量 ${r.energy}/${r.cap}　每秒 +${r.rate}　首领共享冷却 ${r.bossCd} 秒`,
      start:ids=>draft.confirm(deck=>{
       if(!match.start(deck,ids))return false;
       preferences.set(memo(attack),JSON.stringify(ids));
       battle(match,cards,summary,()=>open(back),back);
       return true;
      })});
    }
    plants();
   }
   function summary(){
    const results=match.results,done=results.length===2,{totals,winner}=model.score(results);
    if(done){
     try{
      for(const [key,value] of preferences)window.localStorage.setItem(key,value);
     }catch{} // A quota error must never suppress the result.
    }
    const verdict=done?winner?'P'+winner+' 获胜':'双方平手':'换边 · P'+(3-first)+' 进攻';
    function line(s,i){
     const {totals:points}=model.score([s]);
     return `<div data-as-result>
      <b>第 ${i+1} 局　P${s.attack} 攻 · P${s.defend} 守</b>
      <strong>${s.broken?'攻破':'守满'} ${(s.tenths/10).toFixed(1)} 秒</strong>
      <span>余命 ${s.life}　击杀 ${s.kills}　越线 ${s.leaks}</span>
      <b data-as-points>攻 ${points[s.attack-1].toFixed(1)}　守 ${points[s.defend-1].toFixed(1)}</b>
     </div>`;
    }
    screen('arena-swap-hall',verdict,()=>`
     <div class="as-total">P1　${totals[0].toFixed(1)} <span>${done?'总分':'首局'}</span> ${totals[1].toFixed(1)}　P2</div>
     <div class="as-results">${results.map(line).join('')}</div>
     <p class="as-recap">${done?'总分为两局攻守得分之和，同分平手。':'交换攻守，重新选卡。双方资源和冷却重置。'}</p>
     ${actions(btn('返回',back,'','data-as-exit'),
      done?btn('再来两局',()=>open(back),'primary','data-as-replay'):
      btn('换边选卡',select,'primary','data-as-next'))}`,null);
   }
   select();
  }
 }
 function portrait(canvas,id,time){
  const previous=c;
  try{
   c=canvas.getContext('2d');
   c.setTransform(canvas.width/196,0,0,canvas.height/196,0,0);
   c.clearRect(0,0,196,196);
   c.lineCap=c.lineJoin='round';
   paintFoePortrait(id,time*(reducedGardenMotion.matches?1:4)+id*.7);
  }finally{c=previous}
 }
 function battle(match,cards,summary,restart,back){
  const s=match.state,kind='arena-swap-live';
  const rowButtons=Array.from({length:5},(_,i)=>`<button data-lane="${i}" aria-label="进攻第 ${i+1} 行"><span>◂ ${i+1}</span><small hidden></small></button>`).join('');
  const cells=Array.from({length:25},(_,i)=>`<button data-cell="${i}" aria-label="守方第 ${1+floor(i/5)} 行第 ${i%5+1} 列"></button>`).join('');
  function hand(ids,attack){
   return ids.map(id=>{
    const f=attack?cards[id]:seeds[id];
    return `<button data-${attack?'foe':'plant'}="${id}" aria-label="${f.name}，费用 ${f.cost}，冷却 ${f.cd} 秒">
     <canvas width="120" height="120"></canvas><strong>${f.name}</strong><b>${f.cost}</b><i hidden></i></button>`;
   }).join('');
  }
  screen(kind,title,()=>`<section class="as-play" inert>
   <div class="as-bar">
    <b class="as-def">P${s.defend} 守 <span data-sun></span></b>
    <span class="as-round">第 ${s.round} 局</span>
    <span data-life></span><b data-time></b>
    <button data-pause>暂停</button>
    <b class="as-atk">P${s.attack} 攻 <span data-energy></span></b>
   </div>
   <div class="as-green">
    <div class="as-cards" style="--count:${s.deck.length}">${hand(s.deck,false)}</div>
    <div class="as-tools"><button data-skill>技能</button><button data-dig>铲除</button></div>
   </div>
   <div class="as-board">
    <canvas class="as-field" aria-hidden="true"></canvas>
    <div class="as-tiles">${cells}</div>
   </div>
   <div class="as-lanes">${rowButtons}</div>
   <div class="as-red as-cards" style="--count:${s.attackDeck.length}">${hand(s.attackDeck,true)}</div>
   <div class="as-tips" role="status"><span data-guard></span><span data-raid></span></div>
  </section>
  <div class="as-curtain">
   <section><h2></h2>
    <p>P${s.defend} 守 · 选植物再点左侧五列，阳光自动收取。点技能再点植物，成功后 ${r.skill} 秒恢复。</p>
    <p>P${s.attack} 攻 · 选僵尸再点右侧行号，进攻能量每秒 +${r.rate}。同一行等前一只出场再放。</p>
    <p>${how}</p>
    ${actions(btn('返回',()=>leave(back),'','data-as-exit'),btn('重开两局',()=>leave(restart),'','data-as-restart'),
     btn('开战',resume,'primary','data-as-resume'))}
   </section>
  </div>`,toggle);
  const find=q=>sheet.querySelector(q);
  const play=find('.as-play'),curtain=find('.as-curtain'),board=find('.as-field');
  const field=arenaSwapField(board),skill=find('[data-skill]'),dig=find('[data-dig]');
  const sun=find('[data-sun]'),energy=find('[data-energy]'),time=find('[data-time]'),life=find('[data-life]');
  const guard=find('[data-guard]'),raid=find('[data-raid]');
  const lanes=[...play.querySelectorAll('[data-lane]')];
  const buttons=[...play.querySelectorAll('.as-cards button')].map(el=>{
   const attack=el.hasAttribute('data-foe'),id=Number(attack?el.dataset.foe:el.dataset.plant);
   return {el,id,attack,canvas:el.querySelector('canvas'),counter:el.querySelector('i')};
  });
  let disposed=false,last=null,lastCard=-1,frame,guardUntil=0,raidUntil=0;
  const putText=(el,value)=>{if(el.textContent!==value)el.textContent=value};
  function hintSide(attack,error){
   if(!error)return;
   if(attack)raidUntil=s.time+1.5;
   else guardUntil=s.time+1.5;
   putText(attack?raid:guard,error);
   sound('error');
  }
  function refresh(){
   putText(sun,'☀ '+s.gold);
   putText(energy,'ϟ '+floor(s.energy+1e-8));
   putText(time,(Math.ceil((r.seconds-s.time)*10-1e-8)/10).toFixed(1)+'s');
   putText(life,'♥'.repeat(s.life)+'♡'.repeat(r.life-s.life));
   play.classList.toggle('as-targeting',s.attackPick!==null);
   for(const [row,b] of lanes.entries()){
    const pending=s.incoming.find(entry=>entry.row===row),label=b.lastElementChild;
    if(b.disabled!==!!pending){
     b.disabled=!!pending;
     label.hidden=!pending;
    }
    if(pending)putText(label,(Math.ceil(pending.left*10-1e-8)/10).toFixed(1)+'s');
   }
   if(guardUntil<=s.time)putText(guard,s.aiming?'点植物释放技能':s.pick===SHOVEL?'点植物铲除':
    s.pick===null?'选植物 → 点草坪':seeds[s.pick].name+' → 点草坪');
   if(raidUntil<=s.time)putText(raid,s.attackPick===null?'选僵尸 → 点行号':cards[s.attackPick].name+' → 点行号');
   const charging=s.plants.some(p=>p.windup?.manual);
   putText(skill,charging?'蓄力':s.skillCd>0?Math.ceil(s.skillCd)+'s':'技能');
   skill.disabled=s.skillCd>0||charging;
   pressed(skill,s.aiming);pressed(dig,s.pick===SHOVEL);
   const repaint=s.time-lastCard>=(reducedGardenMotion.matches?.16:.08);
   for(const {el,id,attack,canvas,counter} of buttons){
    const cd=attack?s.attackCd[id]:s.cd[id];
    const poor=attack?s.energy+1e-8<cards[id].cost:s.gold<seeds[id].cost;
    pressed(el,id===(attack?s.attackPick:s.pick));
    // Keep insufficient-resource cards tappable to explain the shortfall.
    el.classList.toggle('as-poor',poor);
    if(el.disabled!==(cd>0)){el.disabled=cd>0;counter.hidden=!cd}
    if(cd)putText(counter,Math.ceil(cd)+'s');
    if(repaint){
     if(attack)portrait(canvas,id,s.time);
     else PlantPickMotion.paint(canvas,id,s.time);
    }
   }
   if(repaint)lastCard=s.time;
  }
  function pressed(b,v){
   if(b.getAttribute('aria-pressed')!==String(v))b.setAttribute('aria-pressed',String(v));
  }
  function input(event){
   if(disposed||s.paused||s.phase!=='play')return;
   const b=event.target.closest('button');
   if(!b||b.disabled||!play.contains(b))return;
   // The action is committed at the original contact. A drag across zones
   // or a synthesized click on release must not place a second unit.
   if(event.type==='pointerdown'){
    if(event.button!==0)return;
    event.preventDefault();
   }else if(event.detail!==0)return;
   const d=b.dataset;
   if('pause' in d)return toggle();
   const attack='foe' in d||'lane' in d;
   if(attack)raidUntil=0;
   else guardUntil=0;
   let error='';
   if('foe' in d){
    const id=Number(d.foe);
    error=match.attackProblem(id);
    if(!error)s.attackPick=id===s.attackPick?null:id;
   }else if('lane' in d){
    error=s.attackPick===null?'请先选僵尸':match.send(s.attackPick,Number(d.lane));
   }else if('cell' in d){
    const n=Number(d.cell),row=floor(n/5),col=n%5;
    error=s.aiming?match.cast(row,col):match.plant(s.pick,row,col);
   }else if('skill' in d){
    s.pick=null;s.aiming=!s.aiming;
   }else{
    const id='dig' in d?SHOVEL:Number(d.plant);
    error=match.plantProblem(id);
    if(!error){s.pick=id===s.pick?null:id;s.aiming=false}
   }
   if(error)hintSide(attack,error);
   else if(!('cell' in d||'lane' in d))sound('click');
   refresh();
  }
  function draw(){if(!disposed){match.paint(field);refresh()}}
  function advance(stamp){
   if(disposed||s.paused)return;
   if(document.hidden)return pause();
   if(last!==null)match.tick(Math.max(0,Math.min(.25,(stamp-last)/1000)));
   last=stamp;
   if(s.phase==='done'){
    sound(s.life?'win':'lose');
    return leave(summary);
   }
   draw();
   frame=engine.next(kind,advance);
  }
  function pause(intro=false){
   if(disposed||s.paused)return;
   match.pause(true);engine.cancel(kind,frame);
   play.inert=true;curtain.hidden=false;
   find('.as-curtain h2').textContent=`第 ${s.round} 局 · ${intro?'双方就位':'已暂停'}`;
   const resumeButton=find('[data-as-resume]');
   resumeButton.textContent=intro?'开战':'继续';
   resumeButton.focus({preventScroll:true});
   engine.audio.scene('menu');
  }
  function resume(){
   if(disposed||!s.paused||document.hidden)return;
   curtain.hidden=true;play.inert=false;
   match.pause(false);last=null;
   engine.audio.scene('battle');sound('start');
   frame=engine.next(kind,advance);
  }
  function toggle(){if(s.paused)resume();else pause()}
  function hide(){pause()}
  function visibility(){if(document.hidden)hide()}
  function leave(next){
   if(disposed)return;
   disposed=true;
   engine.cancel(kind,frame);watch.disconnect();
   window.removeEventListener('sproutbackground',hide);
   window.removeEventListener('pagehide',hide);
   document.removeEventListener('visibilitychange',visibility);
   play.removeEventListener('pointerdown',input);
   play.removeEventListener('click',input);
   field.destroy();
   engine.audio.scene('menu');
   next();
  }
  play.addEventListener('pointerdown',input);
  play.addEventListener('click',input);
  window.addEventListener('sproutbackground',hide);
  window.addEventListener('pagehide',hide);
  document.addEventListener('visibilitychange',visibility);
  const watch=new ResizeObserver(draw);
  watch.observe(board);
  pause(true);
  draw();
 }
 return {open};
})();
