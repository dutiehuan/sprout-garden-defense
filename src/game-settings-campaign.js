// Adapter for the campaign's existing quiz, map, HUD and skill controls.
// No global handlers are installed. The host explicitly opts adventure runs in.
const GameSettingsCampaign=(()=>{
 const rules=GameSettingsRules;
 // The duel also calls reset() before attaching its versus object. Opt in
 // only from the adventure lineup and keep the preview and the run in sync.
 function lineupConfig(editing){
  return editing&&game.rules?game.rules.config:GameSettings.load().settings;
 }
 function prepare(config){
  if(game.versus||game.phase!=='ready'||game.rules)return;
  rules.start(game,config);
  for(const foe of game.foes)GameSettingsDifficulty.scaleFoe(foe,game.rules.config.difficulty);
 }
 function spawnFoe(...args){
  const foe=spawn(...args);
  if(game.rules&&!game.versus)GameSettingsDifficulty.scaleFoe(foe,game.rules.config.difficulty);
  return foe;
 }
 function step(dt){
  if(rules.step(game,dt,speed,!!panel))question('random');
 }
 function gateText(id){
  const n=rules.gateLeft(profile,id);
  return n>0?'还差 '+n+' 题':access(id)==='open'?'已解锁':'尚未解锁';
 }
 function unlock(id,back){
  if(access(id)!=='quiz')return;
  const submit=rules.askGate(profile,id);
  if(!submit)return;
  const label='第 '+id+' 关';
  let result;
  const rule={
   info:'解锁'+label+'，'+gateText(id)+'。答错保留进度。',
   action:'继续答题',heading:'答对了！',leave:'稍后再答',
   answer(correct){
    result=submit(correct);
    if(!result)return;
    if(result.left){
     rule.info=label+' · 已答对 '+result.right+' / '+result.need+' 题，'+gateText(id)+'。';
     rule.action=correct?'继续答题':'再试一题';
    }else if(reward('level',id)){
     rule.info=label+'已永久开启。';
     rule.heading=label+'已解锁！';
     rule.action='前往新关卡';
     rule.leave='';
    }
   },
   finish(){
    if(!result)return;
    if(access(id)==='open')chooseLevel(id,back);
    else unlock(id,back);
   }
  };
  quiz({source:'unlock',kind:'level',id,rule,back(){
   if(!result)submit();
   back();
  }});
 }
 // A newly earned charge can be used straight from the feedback screen.
 // The primary action always banks it, including Enter or closing the quiz.
 // Answer recovery limits earning, never spending an existing charge.
 function useDelay(ultimate){
  const remaining=Math.ceil(ultimate?game.charge:game.skillCd);
  if(remaining)return '冷却 '+remaining+' 秒';
  if(ultimate)return canCast()?'':'等待僵灵';
  return game.aiming||manualCaster()?'正在蓄力':'';
 }
 function spend(battle,ultimate){
  if(game!==battle||game.phase!=='play'||game.versus||!game.rules)return;
  if(!(ultimate?game.casts:game.ticket)||useDelay(ultimate))return;
  closePanel();
  if(ultimate){
   if(cast())checkpoint();
  }else{
   game.pick=null;
   aimSkill();
  }
 }
 function question(source){
  const battle=game;
  const submit=rules.ask(battle,source);
  if(!submit)return;
  // A WebView can be killed while the question is on screen. Persist the
  // provisional skip penalty now, then replace it when grading the answer.
  checkpoint();
  const {stock,left}=rules.status(battle,source);
  const ultimate=source==='ultimate',name=ultimate?'必杀':'技能';
  let result;
  const rule={
   info:name+'可用 '+stock+' 次 · 再答对 '+left+' 题得 1 次。答错或跳过冷却 '+rules.missDelay+' 秒。',
   heading:'答对了！',action:'回到战场',leave:'',
   answer(correct){
    if(game!==battle||result)return;
    result=submit(correct);
    if(!result)return;
    if(result.earned){
     rule.heading=name+' +1，已攒 '+result.stock+' 次！';
     const wait=useDelay(ultimate);
     rule.info=(wait?name+wait+'，次数已保留。':'可立即使用，也可留到稍后。')+
      (result.full?'次数已满。':result.retry+' 秒后可再答题。');
     if(!wait){
      rule.leave=ultimate?'释放必杀':'选择植物';
      rule.alternate=()=>spend(battle,ultimate);
     }
    }else{
     rule.info=name+' ×'+result.stock+' · 已答对 '+result.right+' / '+result.need+'，还差 '+result.left+' 题得 1 次。';
     if(correct){
      rule.action='继续答题';
      rule.leave='回到战场';
     }else rule.info+='进度保留，冷却 '+result.retry+' 秒。';
    }
   },
   finish(){
    if(game!==battle||!result)return;
    if(result.retry)closePanel();
    else question(source==='random'?'skill':source);
   }
  };
  quiz({source,rule,back(){
   if(game!==battle)return;
   if(!result&&submit())note('已跳过 · '+rules.missDelay+' 秒后可再答题');
   closePanel();
  }});
 }
 // The narrow landscape skill button fits four Chinese characters. Keep
 // the stock visible during cast recovery. Opening it shows both cooldowns.
 function hudText(source){
  const ultimate=source==='ultimate',name=ultimate?'必杀':'技能';
  const stock=ultimate?game.casts:game.ticket;
  if(stock)return name+'×'+stock;
  const retry=Math.ceil(game.rules.retry);
  return name+(retry?retry+'秒':'答题');
 }
 // Called after direct HUD hits, before lawn input. Grow into empty space
 // only, so a tap on a card, a tool, a drop or a playable tile wins.
 function touch(p){
  if(game.phase!=='play'||game.versus||!game.rules)return '';
  const size=44*ratio/scale;
  for(const id of ['change','ultimate']){
   const skill=id==='change',[x,y,w,h]=navRect(id);
   const width=Math.max(w,size),height=Math.max(h,size);
   let left=x+(w-width)/2;
   if(!vertical&&skill)left=Math.min(left,navRect('ultimate')[0]-width);
   if(p.x<left||p.x>=left+width)continue;
   // Landscape has little spare space beneath the buttons. Grow towards
   // the lawn first, then use the free space below the painted button.
   const top=Math.max(B+fieldY(),vertical?y+(h-height)/2:y+h-height);
   if(p.y>=top&&p.y<top+height)return skill?'skill':'ultimate';
  }
  return '';
 }
 // Safari may retarget the synthetic mouse click to the newly opened
 // dialog. Cancel only the canvas touch that has just opened this panel.
 // Subsequent touches originate on real buttons and never pass the canvas.
 function guardTouch(event){
  if(event.cancelable&&game?.rules&&(panel==='quiz'||panel==='game-stock'))event.preventDefault();
 }
 function open(source){
  if(panel||!game.rules||game.versus||game.phase!=='play')return;
  const battle=game,ultimate=source==='ultimate',name=ultimate?'必杀':'技能';
  const {stock,need,right,left,retry,full}=rules.status(game,source);
  const delay=retry?'答题冷却 '+retry+' 秒':'';
  if(!stock)return delay?reject(delay):question(source);
  const wait=useDelay(ultimate);
  const desc=ultimate?'全场伤害 900 · 减速 6 秒':'点选植物蓄力，生效后扣 1 次';
  const meter=Array.from({length:need},(_,i)=>'<i class="'+(i<right?'filled':'')+'"></i>').join('');
  screen('game-stock',ultimate?'星光必杀':'植物技能',()=>
   '<div class="gs-stock '+(ultimate?'gs-ultimate':'')+'">'+
   '<div class="gs-counter"><b>可用 '+stock+' 次</b><span>'+desc+'</span></div>'+
   '<div class="gs-progress" role="status">'+
   (full?'已存满，请先使用':('再答对 '+left+' 题得 1 次 · '+right+' / '+need))+
   '<div aria-hidden="true">'+meter+'</div></div>'+
   '<div class="gs-actions">'+
   btn(full?'已存满':delay||'答题攒'+name,full||retry?null:()=>question(source),'green','data-gs-earn')+
   btn(wait||(ultimate?'释放必杀':'选择植物'),wait?null:()=>spend(battle,ultimate),'primary','data-gs-use')+
   '</div></div>',closePanel,ultimate?5:2);
 }
 return Object.freeze({lineupConfig,prepare,spawnFoe,step,gateText,unlock,open,hudText,touch,guardTouch});
})();
