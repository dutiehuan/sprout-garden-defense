// Independent player decks and a shared combat clock. No timers or DOM in the simulation.
const PeopleDefenseBattle = (() => {
  'use strict';
  const DEFAULT_QUESTIONS = Object.freeze([
    {id:'pd-1', prompt:'春天，种子最需要什么来发芽？', choices:['阳光和水','冰雪','沙尘'], answer:0, explanation:'阳光、水和适宜的温度能帮助种子发芽。'},
    {id:'pd-2', prompt:'5 × 6 等于多少？', choices:['11','30','56'], answer:1, explanation:'5 个 6 相加是 30。'},
    {id:'pd-3', prompt:'“明亮”的反义词是什么？', choices:['昏暗','高大','热闹'], answer:0, explanation:'明亮和昏暗是一对反义词。'},
    {id:'pd-4', prompt:'Which one is a fruit?', choices:['apple','chair','river'], answer:0, explanation:'Apple 的意思是苹果。'}
  ]);

  const basic={id:'orb',name:'暗影弹',color:'#ff6897',damage:18};
  const bossSkills=[
    {id:'meteor',name:'陨星坠落',color:'#ff9956',damage:30},
    {id:'frost',name:'冰晶风暴',color:'#71e9ff',damage:24},
    {id:'shadow',name:'暗影冲击',color:'#e18aff',damage:27}
  ];
  const comboSkills=[
    {id:'nova',name:'星爆连击',color:'#ffda55',multiplier:2.1},
    {id:'thunder',name:'雷光裁决',color:'#89f5ff',multiplier:3.2}
  ];
  // Co-op channels use the shared battle clock. The caster owns the damage
  // and charge, the selected plant's seat receives the heal.
  const plantSkills=[
    {art:'cherrybomb',name:'樱桃炸弹',color:'#ff83a7',shade:'#ab3048',tone:'粉'},
    {art:'snowpea',name:'寒冰弓手',color:'#58cfff',shade:'#1069b8',tone:'蓝'},
    {art:'sunflower',name:'向日葵',color:'#ffcf52',shade:'#b36b12',tone:'黄'},
    {art:'peashooter',name:'豌豆弓手',color:'#93ec60',shade:'#348532',tone:'绿'}
  ];
  const plantFor=(count,i)=>plantSkills[count===2?1-i:i];
  const channelTime=.8, recovery=6;
  const flight=.38, windup=.85, descent=.55, defaultPeriod=5;
  const accuracy=p=>p.answered ? Math.round(100*p.correct/p.answered) : 0;
  const number=(v,d)=>Number.isFinite(+v)?Math.round(+v):d;
  const health=(value,fallback)=>Math.max(1,number(value,fallback));

  function normalize(q,i){
    const choices=q?.choices||q?.options;
    if(!q?.prompt || !Array.isArray(choices) || choices.length!==3)return null;
    const answer=q.answer??q.correctIndex??choices.indexOf(q.correct);
    if(!Number.isInteger(answer)||answer<0||answer>=choices.length)return null;
    return {id:String(q.id||'pd-custom-'+i),prompt:String(q.prompt),choices:choices.map(String),answer};
  }

  function create(options={}){
    const period=Number.isFinite(options.attackPeriod)&&options.attackPeriod>windup+descent?options.attackPeriod:defaultPeriod;
    const rng=options.random||Math.random;
    const pick=items=>items[Math.min(items.length-1,Math.floor(rng()*items.length))];
    const pool=(options.questions||DEFAULT_QUESTIONS).map(normalize).filter(Boolean);
    if(!pool.length)pool.push({id:'pd-empty',prompt:'1 + 1 = ？',choices:['2','3','4'],answer:0});
    const count=Math.min(4,Math.max(1,number(options.playerCount,options.players?.length||1)));
    const players=Array.from({length:count},(_,i)=>{
      const def=options.players?.[i]||{};
      const hp=health(def.hp,health(options.playerHp,120));
      return {id:def.id||'p'+(i+1),name:typeof def==='string'?def:def.name||'玩家 '+(i+1),
        index:i,hp,maxHp:Math.max(hp,health(def.maxHp,hp)),question:null,
        answered:0,correct:0,streak:0,bestStreak:0,damage:0,score:0,comboScore:0,
        energy:1,readyAt:0,aiming:false,channel:null};
    });
    const used=players.map(()=>new Set());
    const maxHp=health(options.bossHp,1200);
    const boss={name:options.bossName||'暗影侵袭者',hp:maxHp,maxHp};
    const state={phase:'ready',time:0,boss,players,casting:null,lastAttack:null};
    const queue=[];
    let volley=0;

    function draw(player,visible=[]){
      // A fast player can turn over their entire deck without changing a teammate's question.
      const seen=used[player.index];
      const free=pool.filter(q=>!players.some(p=>p.question?.id===q.id));
      // The next question is already reserved while the old answer is still highlighted.
      const hidden=free.filter(q=>!visible.includes(q.id));
      const candidates=hidden.length?hidden:free.length?free:pool.filter(q=>q.id!==player.question?.id);
      let fresh=candidates.filter(q=>!seen.has(q.id));
      if(!fresh.length){seen.clear();fresh=candidates.length?candidates:pool}
      player.question=pick(fresh);
      seen.add(player.question.id);
    }
    function getState(){
      return JSON.parse(JSON.stringify({...state,player:players[0],question:players[0].question,
        streak:players[0].streak,correct:sum('correct'),answered:sum('answered')}));
    }
    function sum(key){return players.reduce((a,p)=>a+p[key],0)}
    function schedule(after,event){
      queue.push({...event,at:state.time+after});
      queue.sort((a,b)=>a.at-b.at);
    }
    function start(){
      if(state.phase==='ready'){
        state.phase='play';
        players.forEach(p=>draw(p));
        schedule(period-windup-descent,{kind:'windup'});
      }
      return getState();
    }
    function healPlayer(index,amount){
      const p=players[index];
      if(!p?.hp||state.phase!=='play'||!(amount>0))return null;
      const capRaised=p.hp===p.maxHp,before=p.hp;
      if(capRaised)p.maxHp+=amount;
      p.hp=Math.min(p.maxHp,p.hp+amount);
      return {healed:p.hp-before,capRaised,player:index};
    }
    function score(p){p.score=p.damage+p.comboScore+5*accuracy(p)}
    function skill(index){
      const p=players[index];
      if(state.phase!=='play'||!p?.hp)return 'down';
      if(p.channel)return 'charging';
      if(p.readyAt>state.time+1e-9)return 'cooling';
      if(!p.energy)return 'empty';
      p.aiming=!p.aiming;
      return p.aiming?'aim':'cancel';
    }
    function cancelAim(index){
      let canceled=false;
      for(const p of players)if(p.aiming&&(index===undefined||index===p.index)){
        p.aiming=false;
        canceled=true;
      }
      return canceled;
    }
    function target(index,plant){
      const p=players[index];
      if(!p?.aiming||!Number.isInteger(plant)||!players[plant]?.hp)return false;
      p.aiming=false;
      p.channel={plant,at:state.time+channelTime};
      // A channel is locked once targeted. Recheck both seats on impact
      // before spending the charge or sharing a simultaneous last hit.
      schedule(channelTime,{kind:'hit',player:index,plant,damage:150,streak:0,
        skill:{id:'garden',color:plantFor(count,plant).color}});
      return true;
    }
    function answer(choice,index=0,visible=[]){
      if(state.phase==='ready')start();
      const p=players[index];
      if(state.phase!=='play'||!p?.hp||!Number.isInteger(choice)||choice<0||choice>=p.question.choices.length)
        return {ignored:true};
      const correct=choice===p.question.answer;
      const answer=p.question.answer;
      p.answered++;
      p.streak=correct?p.streak+1:0;
      p.bestStreak=Math.max(p.bestStreak,p.streak);
      let skill=null,heal=null,shot=null;
      if(correct){
        p.energy=1;
        p.correct++;
        if(p.streak%5===3)skill=comboSkills[0];
        if(p.streak%5===0)skill=comboSkills[1];
        const damage=Math.round((80+Math.min(100,p.streak*12))*(skill?.multiplier||1));
        heal=healPlayer(index,18+Math.min(24,p.streak*3));
        shot={kind:'hit',player:index,damage,skill,color:plantFor(count,index).color,streak:p.streak,duration:flight};
        schedule(flight,shot);
      }
      score(p);
      draw(p,visible);
      return {correct,answer,skill,heal,shot};
    }
    function resolveHits(first){
      const hits=[];
      let hit=first;
      do{
        if(hit.plant!==undefined){
          const p=players[hit.player];
          if(!p.channel||!p.hp||!players[hit.plant].hp)continue;
          p.channel=null;p.energy=0;p.readyAt=hit.at+recovery;
          hit.heal=healPlayer(hit.plant,30);
        }
        hits.push(hit);
      }while(queue[0]?.kind==='hit'&&queue[0].at===first.at&&(hit=queue.shift()));
      const total=hits.reduce((n,h)=>n+h.damage,0);
      if(total>boss.hp){
        // Share the last HP proportionally. Award leftover whole points by
        // largest remainder, breaking ties by seat instead of touch order.
        let left=boss.hp;
        const shares=hits.map(hit=>{
          const n=hit.damage*boss.hp;
          hit.damage=Math.floor(n/total);
          left-=hit.damage;
          return {hit,remainder:n%total};
        }).sort((a,b)=>b.remainder-a.remainder||a.hit.player-b.hit.player);
        for(let i=0;i<left;i++)shares[i].hit.damage++;
      }
      for(const hit of hits){
        if(!hit.damage)continue;
        const p=players[hit.player];
        boss.hp-=hit.damage;
        p.damage+=hit.damage;
        p.comboScore+=hit.skill?Math.round(hit.damage*.25):hit.streak*10;
        score(p);
      }
      if(!boss.hp)state.phase='won';
      return hits;
    }
    function resolve(event){
      const {kind,player}=event;
      if(kind==='windup'){
        const alive=players.filter(p=>p.hp>0);
        const special=++volley%2===0;
        const baseSkill=special?pick(bossSkills):basic;
        const attack={skill:options.scaleAttack?options.scaleAttack(baseSkill):baseSkill,
          targets:(special?alive:[pick(alive)]).map(p=>p.index)};
        state.casting=attack;
        Object.assign(event,attack,{duration:windup});
        schedule(windup,{kind:'launch',...attack,duration:descent});
        schedule(period,{kind:'windup'});
      }else if(kind==='launch'){
        state.casting=null;
        for(const i of event.targets)schedule(descent,{kind:'hurt',player:i,skill:event.skill});
      }else if(kind==='hurt'){
        const p=players[player];
        event.damage=Math.min(p.hp,event.skill.damage);
        p.hp-=event.damage;
        if(!p.hp){
          p.aiming=false;
          for(const caster of players){
            if(caster.channel&&(caster===p||caster.channel.plant===player)){
              caster.channel=null;
              (event.interrupted??=[]).push(caster.index);
            }
          }
        }
        state.lastAttack={id:event.skill.id,target:player,damage:event.damage};
        if(!players.some(p=>p.hp>0))state.phase='lost';
      }
    }
    function tick(dt){
      const events=[];
      if(state.phase!=='play'||!Number.isFinite(dt)||dt<=0)return events;
      const end=state.time+dt;
      while(queue.length&&queue[0].at<=end+1e-9){
        const event=queue.shift();
        state.time=event.at;
        if(event.kind==='hit')events.push(...resolveHits(event));
        else{resolve(event);events.push(event)}
        if(state.phase!=='play'){
          state.casting=null;
          for(const p of players){p.aiming=false;p.channel=null}
          queue.length=0;
          return events;
        }
      }
      state.time=end;
      return events;
    }
    function result(){
      const ranking=players.map(({question,...p})=>({...p,accuracy:accuracy(p),streak:p.bestStreak}))
        .sort((a,b)=>b.damage-a.damage||b.score-a.score||b.accuracy-a.accuracy||a.index-b.index)
        .map((p,i)=>({...p,rank:i+1}));
      const answered=sum('answered'),correct=sum('correct'),damage=sum('damage');
      return {phase:state.phase,won:state.phase==='won',ranking,players:ranking,damage,score:sum('score'),
        answered,correct,accuracy:accuracy({answered,correct}),bossHp:boss.hp,damageScore:damage,
        accuracyScore:ranking.reduce((a,p)=>a+p.accuracy*5,0),comboScore:sum('comboScore')};
    }
    return {getState,start,answer,answerPlayer:(i,choice)=>answer(choice,i),healPlayer,tick,result,
      skill,cancelAim,target};
  }
  return {create,bossSkills,comboSkills,plantSkills,plantFor,channelTime,defaultQuestions:DEFAULT_QUESTIONS};
})();

const createPeopleDefenseBattle=options=>PeopleDefenseBattle.create(options);

