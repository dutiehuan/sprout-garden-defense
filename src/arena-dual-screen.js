// Hosted entirely in a panel. The campaign stays on its menu checkpoint.
const ArenaDual=(()=>{
 const kind='arena-dual',title='双人擂台战·同屏双线';
 const rule='漏 3 只即失守，先失守者负。同一帧失守判平。';
 const button=(text,action,key,style='')=>()=>btn(text,action,style,'data-dual-'+key);
 function modal(heading,body,actions,back){
  screen(kind,title,()=>`<section class="ad-modal">
   <h2>${heading}</h2>${body}<div class="ad-actions">${actions.map(render=>render()).join('')}</div>
  </section>`,back);
  sheet.querySelector('.ad-actions button:last-child').focus({preventScroll:true});
 }
 function open(back=home){
  function intro(){
   modal(title,`<div class="ad-rules">
    <b>请找一位伙伴，同机同时守住两条线</b>
    <p>横屏左右分区，竖屏上下分区。选卡后点空地种植，再点场上植物放技能。</p>
    <p>每 3.5 秒自动获得 25 阳光，技能冷却 12 秒。四波后同步加压。</p>
    <strong>${rule}</strong></div>`,
    [button('返回',back,'exit'),button('两人选卡',choose,'pick','primary')],back);
  }
  function choose(){
   engine.audio.scene('menu');
   // Keep these preferences separate from the original alternating duel.
   const left=PlantPick.create({scope:'dual-p1'});
   function p1(){
    plantPickPanel({draft:left,title:'P1 选植物',back:intro,action:'下一位',next:p2});
   }
   function p2(){
    const right=PlantPick.create({scope:'dual-p2'});
    plantPickPanel({draft:right,title:'P2 选植物',back:p1,action:'同时开战',
     start:b=>left.confirm(a=>start([a,b]))});
   }
   p1();
  }
  function start(decks){
   if(!decks.every(d=>d.every(hasPlant))){choose();return false}
   const audio=arenaDualAudio();
   const match=ArenaDualModel.create(decks,audio.play);
   engine.audio.scene('battle',{newRound:true});
   let id,previous,remainder=0,release,observer,views;
   function dispose(){
    engine.cancel(kind,id);
    window.removeEventListener('sproutbackground',pause);
    observer?.disconnect();
    release?.();
    release=observer=views=null;
    audio.stop();
   }
   function exit(){engine.audio.scene('menu');back()}
   function restart(){start(decks)}
   function pause(){
    if(match.phase!=='play')return;
    match.pause();dispose();
    modal('双线暂停',`<div class="ad-rules"><b>第 ${match.wave} 波　·　${match.time.toFixed(1)} 秒</b>
     <p>点卡种植，点已种的植物放技能。铲除不返还阳光。</p>
     <strong>${rule}</strong></div>`,
     [button('返回',exit,'exit'),button('重开',restart,'restart'),button('换卡',choose,'repick'),
      button('继续',resume,'resume','primary')],resume);
   }
   function finish(){
    dispose();
    engine.audio.scene(null);
    const {scores,time,winner}=match.result,draw=winner===null;
    audio.play(winner??0,draw?'draw':'win');
    const heading=draw?'双方平手':'P'+(winner+1)+' 获胜';
    const why=draw?'双方同刻失守':'P'+(2-winner)+' 先失守';
    modal(heading,`<div class="ad-result">
     <strong>${why}　·　用时 ${time.toFixed(1)} 秒</strong>
     ${scores.map((s,i)=>`<div class="ad-score" data-side="${i}"><b>P${i+1}</b>
      <span>击杀 ${s.kills}</span><span>漏怪 ${s.leaks}</span><span>生命 ${s.hp}</span></div>`).join('')}
     <p>${rule}</p></div>`,
     [button('返回',exit,'exit'),button('换卡',choose,'repick'),button('再来一局',restart,'restart','primary')],exit);
   }
   function draw(){
    if(match.phase==='over'){finish();return}
    engine.paint(kind,match);
   }
   function frame(stamp){
    if(match.phase==='over')return finish();
    if(match.phase!=='play')return;
    if(document.hidden){pause();return}
    const elapsed=previous==null?0:(stamp-previous)/1000;
    previous=stamp;
    remainder=engine.advance(elapsed,remainder,1,match.tick);
    draw();
    if(match.phase==='play')id=engine.next(kind,frame);
   }
   function resume(){
    if(match.phase==='over')return;
    match.resume();
    previous=null;
    screen(kind,title,()=>'<div class="ad-board">'+match.lanes.map(laneHTML).join('')+'</div>',pause);
    views=[...sheet.querySelectorAll('.ad-lane')].map((root,i)=>{
     const view=arenaDualView(root,match.lanes[i]);
     // Resolve exactly once on contact. No shared pointer, drag state or
     // primary-only filter. A finger crossing the seam cannot plant twice.
     function input(e){
      const b=e.target.closest('button');
      if(!b||e.button!==0||match.phase!=='play')return;
      e.preventDefault();
      const data=b.dataset;
      if('pause' in data)return pause();
      if('cell' in data)match.cell(i,Number(data.cell));
      else match.select(i,'shovel' in data?-1:Number(data.card));
      view.sync(match);
     }
     root.addEventListener('pointerdown',input);
     root.addEventListener('click',e=>{if(e.detail===0)input(e)});
     root.addEventListener('contextmenu',e=>e.preventDefault());
     return view;
    });
    release=engine.define(kind,...views.map(v=>v.paint));
    function resize(){
     if(!views||match.phase!=='play')return;
     for(const view of views)view.resize();
     draw();
    }
    observer=new ResizeObserver(resize);
    for(const view of views)observer.observe(view.field);
    window.addEventListener('sproutbackground',pause);
    resize();
    id=engine.next(kind,frame);
   }
   resume();
   return true;
  }
  intro();
 }
 function laneHTML(l){
  const cards=l.deck.map((id,i)=>{
   const s=seeds[id];
   return `<button class="ad-card" data-card="${i}" aria-label="${s.name}，${s.cost} 阳光" style="--tint:${s.tint}">
    <canvas width="96" height="96" aria-hidden="true"></canvas>
    <span><b>${s.name}</b><em>${s.cost}</em></span><i></i></button>`;
  });
  const cells=l.plants.map((_,j)=>`<button data-cell="${j}" aria-label="种植位 ${j+1}"></button>`);
  return `<section class="ad-lane" data-side="${l.side}" aria-label="玩家 ${l.side+1}">
   <div class="ad-hud"><b>P${l.side+1}</b>
    <span class="ad-gold" aria-label="阳光"></span><span class="ad-life" aria-label="生命"></span>
    <span class="ad-clock"></span>
    <button data-pause aria-label="暂停"><i></i></button></div>
   <div class="ad-field"><canvas class="ad-live" aria-hidden="true"></canvas>
    <div class="ad-cells">${cells.join('')}</div></div>
   <div class="ad-tray">${cards.join('')}
    <button data-shovel aria-label="铲除植物">
     <svg viewBox="0 0 40 40" aria-hidden="true"><g transform="rotate(38 20 20)" stroke="#532e23" stroke-width="2">
     <path d="M18 11h4v17h-4z" fill="#ffc16a"/><path d="M14 3h12q0 9-6 9t-6-9Z" fill="#eb7436"/>
     <path d="M10 22q10-4 20 0v7l-10 9-10-9Z" fill="#d9f8fa"/><path d="M20 23v9"/></g></svg>
     <span>铲除</span></button>
   </div></section>`;
 }
 return {open};
})();
