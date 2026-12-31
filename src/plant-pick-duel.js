// Local duel in the campaign garden. Both seats use the same wave plan.
// Battle state lives only on the active game, never in the campaign save.
const PlantPickDuel=(()=>{
 const rules='轮流守同一关。先比是否守住，再比击退数、剩余推车。同分时守住用时短或失守坚持久的一方胜。';
 const row=r=>`<div class="pp-score"><b>P${r.seat} · ${r.won?'守住':'失守'}</b>
  <span>击退 ${r.kills}</span><span>余车 ${r.carts}</span><span>${r.seconds.toFixed(1)} 秒</span></div>`;
 function compare(a,b){
  return Number(a.won)-Number(b.won)||a.kills-b.kills||a.carts-b.carts||
   (a.won?b.seconds-a.seconds:a.seconds-b.seconds);
 }
 function open(back=home){
  pickVersusPlants({localPlayers:2,back,action:'P1 布阵',start:(first,second)=>{
   const decks=[first,second],results=[];
   function leave(){
    inGarden=false;
    // Restore the campaign defaults without loading or replacing its saved battle.
    const {last,deck,speed:campaignSpeed}=profile;
    reset(last,deck);
    speed=campaignSpeed;
    home();
   }
   function play(seat){
    const deck=decks[seat-1];
    // A selection is never an unlock, even across the handover screen.
    if(!deck.every(hasPlant))return open(leave);
    engine.audio.scene('menu');
    inGarden=true;
    closePanel();
    reset(1,deck);
    speed=profile.speed;
    lastCheckpoint=0;
    game.level={...game.level,name:'P'+seat+' 擂台'};
    let savedAnswers=0;
    function recordStudy(){
     lastCheckpoint=game.time;
     // Keep the normal study log without replacing an adventure in progress.
     if(game.answered!==savedAnswers&&save())savedAnswers=game.answered;
    }
    function pause(){
     screen('plant-duel','P'+seat+' · 双人擂台战暂停',()=>
      `<p>${rules}</p><div class="pp-duel-actions">`+
      btn('主菜单',leave)+btn('重开选卡',()=>open(pause),'green','data-duel-repick')+
      btn('继续游戏',closePanel,'primary','data-duel-resume')+'</div>',closePanel);
    }
    function action(id){
     if(id==='map'||id==='change'){pause();return true}
     if(/^card[0-6]$/.test(id)&&cardType(Number(id.slice(4)))===undefined){
      if(game.phase==='ready')pause();
      else note('尚未解锁更多植物');
      return true;
     }
     return false;
    }
    function finish(win){
     if(results.length!==seat-1)return;
     results.push({seat,won:win,kills:game.kills,carts:ROWS-game.used,seconds:Math.round(game.time*10)/10});
     const diff=seat===2?compare(...results):0;
     const title=seat===1?'请交给 P2':diff===0?'双方平手':(diff>0?'P1':'P2')+' 获胜';
     const summary=()=>screen('plant-duel',title,()=>
      results.map(row).join('')+`<p>${rules}</p><div class="pp-duel-actions">`+
      btn('主菜单',leave,'','data-duel-exit')+
      (seat===1?btn('P2 布阵',()=>play(2),'primary','data-duel-next'):
       btn('再来一局',()=>open(summary),'primary','data-duel-replay'))+'</div>',null);
     summary();
    }
    game.versus={seat,action,pause,finish,checkpoint:recordStudy};
    note('轮到 P'+seat+' 布阵 · 点擂台牌查看规则',5);
    resize();render();
    return true;
   }
   return play(1);
  }});
 }
 return {open,compare};
})();
