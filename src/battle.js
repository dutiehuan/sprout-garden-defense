function clockText(t) {
 return String(floor(t/60)).padStart(2,'0')+':'+String(floor(t)%60).padStart(2,'0');
}
function reset(levelId=game?.level.id||1,deck=[0,1,2,3,4]){
 const level=Campaign.levels[levelId-1], plan=Campaign.plan(levelId);
 game={level,...plan,deck:deck.slice(),phase:'ready',time:0,gold:level.gold,wave:1,ratio:0,pick:null,
   plants:[],foes:[],shots:[],drops:[],fx:[],carts:[],index:0,banner:0,warning:false,
   ticket:0,armCherry:false,casts:2,charge:0,revived:false,answered:0,right:0};
 gardenInit();battleInit();
 for(const e of plan.initial)spawn(e.row,e.type,midX(e.row===2?8:7)+(e.row===4?-28:0));
 panel='';tipLeft=0;speed=1;acc=0;hover='';keycell=null;
}
function start(){
 if(game.phase!=='ready')return;
 game.phase='play';game.pick=null;tipLeft=0;
 const gaps=[];
 for(let r=0;r<ROWS;r++)if(!game.plants.some(p=>p.row===r&&canAttack(p.t)))gaps.push(r+1);
 if(gaps.length)note('第 '+gaps.join('、')+' 行缺少火力，记得补防！',4);
 sound('start');
}
function waveStep(dt){
 game.banner=max(0,game.banner-dt);
 game.charge=max(0,game.charge-dt);
 if(!game.warning&&game.time>=game.times[3]-4){
  game.warning=true;game.banner=3.6;sound('warning');
 }
 while(game.index<game.queue.length&&game.queue[game.index].time<=game.time){
  const n=game.queue[game.index++];
  if(n.wave!==game.wave){
    game.wave=n.wave;
    if(n.wave!==4){game.banner=2;sound('start')}
  }
  spawn(n.row,n.type);
  const foe=foeStats[n.type];
  if(foe.rank){
    note(foe.role+' · '+foe.name+' 出现在第 '+(n.row+1)+' 行！',3.2);
    sound('warning');
  }
 }
}
function finishGame(win){
 if(game.phase!=='play')return;
 game.phase=win?'won':'lost';game.pick=null;tipLeft=0;
 sound(win?'win':'lose');
 showResult(win);
}
function waveEnd(){
 game.ratio=game.kills/game.total;
 if(game.phase==='play'&&game.index===game.queue.length&&!game.foes.some(e=>e.hp>0))finishGame(true);
}
function canCast(){
 return game.phase==='play'&&game.casts>0&&game.charge<=0&&game.foes.some(e=>e.hp>0);
}
function cast(){
 if(!canCast())return false;
 game.casts--;game.charge=25;game.pick=null;
 for(const e of game.foes){
  hurt(e,900);
  if(e.hp>0)e.slow=6;
 }
 for(let j=0;j<ROWS;j++)effect('boom',midX(1+j%3*3),midY(j),.55);
 effect('flare',0,0,.72);
 sound('blast');note('星光必杀！全场伤害 900',2);
 game.foes=game.foes.filter(e=>e.hp>0);
 waveEnd();return true;
}
function revive(){
 if(game.phase!=='lost'||game.revived)return false;
 game.revived=true;game.phase='play';game.gold+=150;
 for(const e of game.foes){
  if(e.x<L+CW*3)hurt(e,9999);
  else e.slow=max(e.slow,8);
 }
 game.foes=game.foes.filter(e=>e.hp>0);
 game.used=0;
 for(const a of game.carts){a.x=L-52;a.state='parked'}
 effect('flare',0,0,.7);sound('win');note('花园复苏！推车已补齐，阳光 +150',3);
 waveEnd();return true;
}
function tick(dt){
 if(panel||game.phase==='won'||game.phase==='lost')return;
 ambient+=dt;tipLeft=max(0,tipLeft-dt);
 const live=game.phase==='play';
 if(live){game.time+=dt;waveStep(dt)}
 plantStep(dt,live);
 if(live)battleStep(dt);
 if(live)waveEnd();
}
