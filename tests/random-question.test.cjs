const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const source=['engine','canvas','roster','levels','abilities','units','battle','study','questions','profile','panels','school','quiz','menu']
 .map(n=>fs.readFileSync(path.join(__dirname,'../src',n+'.js'),'utf8')).join('\n');

function battle(){
 const el={getContext:()=>({}),addEventListener(){},focus(){},after(){},querySelector:()=>el,close(){}};
 const localStorage={getItem:()=>localStorage.saved??null,setItem:(_,value)=>{localStorage.saved=value}};
 return vm.runInNewContext(source+`
  Math.random=seeded(101);
  function sound(){}function musicScene(){}function scheduleGardenFrame(){}
  let prompts=0;
  screen=(kind,title,content,back)=>{
   if(kind==='quiz')prompts++;
   panel=kind;escapePanel=back;handlers=[];content();
  };
  showResult=()=>{panel='result'};
  reset(1);inGarden=true;
  ({get game(){return game},get panel(){return panel},get prompts(){return prompts},
    profile,Study,start:()=>{start();game.ticket=0},tick,spawn,ignite,foeStatuses,randomQuestionStep,randomQuestionDelay,checkpoint,restoreBattle,
    ask:source=>quiz({source,back:closePanel}),
    saved:()=>JSON.parse(window.localStorage.getItem(Profile.key)),
    pause:()=>{panel='pause'},close:()=>escapePanel(),closePanel,
    answer:i=>handlers[i](),next:()=>handlers.at(-1)()})
 `,{document:{getElementById:()=>el,createElement:()=>el},window:{localStorage,addEventListener(){}},
   ResizeObserver:class{observe(){}}});
}

test('旧档灼烧与多次新点燃共用原计时，读档后逐次取较高伤害且不叠加',()=>{
 const a=battle();a.start();
 a.game.foes=[];
 const target=a.spawn(1,10);
 Object.assign(target,{burn:55,burnTime:1,burnTick:.25});
 a.checkpoint();assert.ok(a.restoreBattle());
 const enemy=()=>a.game.foes[0];
 const damage=dt=>{
  const before=enemy().hp;
  a.foeStatuses(enemy(),dt);
  return before-enemy().hp;
 };
 a.ignite(enemy(),14);
 assert.equal(damage(.2),0);
 a.checkpoint();a.profile.slot=a.saved().slot;
 assert.ok(a.restoreBattle());
 assert.equal(damage(.05),55);
 a.ignite(enemy(),9);
 assert.equal(damage(1),14);
 a.ignite(enemy(),5);
 a.checkpoint();assert.ok(a.restoreBattle());
 assert.deepEqual([damage(1),damage(1),damage(1),damage(1)],[14,9,5,0]);
 a.ignite(enemy(),5);a.ignite(enemy(),38);
 assert.deepEqual([damage(1),damage(1),damage(1),damage(1)],[38,38,38,0]);
});

for(const source of ['ultimate','revive']){
 test((source==='ultimate'?'释放必杀':'答题复活')+'后立即读档，保留本次消耗和战斗结果',()=>{
  const a=battle(),g=a.game;
  a.start();g.time=42;g.foes=[];
  const far=a.spawn(1,10);
  far.hp=far.maxHp=2000;
  a.spawn(0,0,350);
  g.carts[0].state='gone';
  const gold=g.gold,reviving=source==='revive';
  if(reviving)g.phase='lost';
  let answer;
  const draw=a.Study.drawFor;
  a.Study.drawFor=(...args)=>{const q=draw(...args);answer=q.answer;return q};
  a.ask(source);a.answer(answer);
  assert.equal(a.saved().slot?.casts??2,2);
  a.next();
  // Read storage before a timer, visibilitychange or pagehide can mask stale state.
  const {slot,data}=a.saved();
  assert.equal(data.log.length,1);
  assert.equal(slot?.phase,'play',source);
  a.profile.slot=slot;
  assert.ok(a.restoreBattle());
  const restored=a.game;
  assert.equal(restored.time,42);
  assert.equal(restored.answered,1);assert.equal(restored.right,1);
  assert.equal(restored.revived,reviving);
  assert.equal(restored.casts,reviving?2:1);
  assert.equal(restored.charge,reviving?0:25);
  assert.equal(restored.gold,gold+(reviving?150:0));
  assert.equal(restored.carts[0].state,reviving?'parked':'gone');
  assert.equal(restored.foes.length,1);
  assert.equal(restored.foes[0].hp,reviving?2000:1100);
  assert.equal(restored.foes[0].slow,reviving?8:6);
 });
}

test('等待时间随机抽取，跳过后以新间隔再次触发',()=>{
 const a=battle(),g=a.game;
 assert.deepEqual([0,.1,.5,.9,1].map(v=>a.randomQuestionDelay(()=>v)),[16,18.2,27,35.8,38]);
 a.start();
 const first=g.questionWait;
 assert.ok(first>=16&&first<38);
 a.randomQuestionStep(first-.5);assert.equal(a.prompts,0);
 a.randomQuestionStep(.5);assert.equal(a.panel,'quiz');
 const second=g.questionWait;
 assert.ok(second>=16&&second<38);assert.notEqual(first,second);
 a.tick(.25);assert.equal(g.time,0);assert.equal(g.questionWait,second);
 a.close();assert.equal(g.answered,0);
 a.randomQuestionStep(second);assert.equal(a.prompts,2);
});

test('读档后随机题在最后一个有效战斗帧出现，保留不足一帧的实际余量',()=>{
 for(const seconds of [3,27,30]){
  for(const extra of [0,.008]){
   const a=battle();
   a.start();a.game.questionWait=seconds+extra;a.checkpoint();
   assert.ok(a.restoreBattle());
   for(let i=1;i<seconds*60;i++)a.randomQuestionStep(1/60);
   assert.equal(a.prompts,0);
   a.randomQuestionStep(1/60);
   assert.equal(a.prompts,extra?0:1,seconds+' 秒，余量 '+extra);
   if(extra){
    assert.ok(Math.abs(a.game.questionWait-extra)<1e-8);
    a.randomQuestionStep(1/60);
   }
   assert.equal(a.prompts,1);assert.equal(a.panel,'quiz');
   assert.equal(a.game.ticket,0);assert.equal(a.game.answered,0);
   assert.ok(a.game.questionWait>=16&&a.game.questionWait<38);
  }
 }
});

test('布阵、暂停、持有主动机会和空场不计时，波次之间不会积攒触发',()=>{
 const a=battle(),g=a.game;
 g.questionWait=.25;
 a.tick(.1);a.start();a.pause();a.tick(.1);a.closePanel();
 g.ticket=1;a.tick(.1);g.ticket=0;
 g.foes=[{hp:0}];a.randomQuestionStep(10);
 g.foes=[];a.randomQuestionStep(10);
 assert.equal(g.questionWait,.25);
 a.spawn(0,0);a.tick(.125);
 assert.equal(a.prompts,0);assert.equal(g.questionWait,.125);
 a.tick(.125);assert.equal(a.panel,'quiz');
});

test('与随机答题同帧的胜负先结算，不短暂打开题目',()=>{
 for(const win of [true,false]){
  const a=battle(),g=a.game;
  a.start();g.index=g.queue.length;g.foes=[];g.questionWait=.001;
  if(!win)g.carts[0].state='gone';
  a.spawn(0,0,320);a.tick(1/60);
  assert.equal(g.phase,win?'won':'lost');
  assert.equal(a.panel,'result');assert.equal(a.prompts,0);
 }
});

test('存档恢复保留剩余等待，旧档或无效等待自动补齐',()=>{
 const a=battle();
 a.start();a.game.questionWait=3.25;a.checkpoint();
 assert.ok(a.restoreBattle());assert.equal(a.game.questionWait,3.25);
 delete a.profile.slot.questionWait;
 for(const value of [undefined,0,-1,null,9999]){
  if(value!==undefined)a.profile.slot.questionWait=value;
  assert.ok(a.restoreBattle());
  assert.ok(a.game.questionWait>=16&&a.game.questionWait<38);
 }
});

test('随机题答错后即使未重试就关闭，也同步保存本局计数、下一次等待和错题',()=>{
 const a=battle();
 a.start();a.game.questionWait=.001;a.checkpoint();
 let correct;
 const draw=a.Study.drawFor;
 a.Study.drawFor=(...args)=>{const q=draw(...args);correct=q.answer;return q};
 a.tick(1/60);a.answer((correct+1)%3);
 const {slot,data}=a.saved();
 assert.equal(a.Study.mistakes(a.Study.restore(data)).length,1);
 assert.equal(slot.answered,1);
 assert.equal(slot.right,0);
 assert.equal(slot.ticket,0);
 assert.equal(slot.time,a.game.time);
 assert.equal(slot.questionWait,a.game.questionWait);
 a.profile.slot=slot;
 assert.ok(a.restoreBattle());
 a.tick(1/60);
 assert.equal(a.panel,'');
 assert.equal(a.game.questionWait,slot.questionWait-1/60);
});

test('随机题答错可重试，答对只给一次主动机会，错题和统计可恢复',()=>{
 const a=battle(),g=a.game;
 a.start();g.questionWait=.001;
 a.profile.subject='math';
 a.Study.setBank([{id:'family-math-1',grade:1,subject:'math',prompt:'1+1',correct:'2',wrong1:'1',wrong2:'0',explanation:''}]);
 let answer;
 const draw=a.Study.drawFor;
 a.Study.drawFor=(...args)=>{const q=draw(...args);answer=q.answer;return q};
 a.tick(1/60);
 a.answer((answer+1)%3);assert.equal(g.ticket,0);a.next();
 a.answer(answer);a.next();
 assert.equal(a.panel,'');assert.equal(g.ticket,1);
 assert.equal(g.answered,2);assert.equal(g.right,1);
 assert.equal(a.profile.slot.ticket,1);
 assert.equal(a.profile.slot.questionWait,g.questionWait);
 const saved=a.Study.restore(a.profile.data),stats=a.Study.report(saved).bySource;
 assert.equal(stats.random.total,2);assert.equal(stats.random.correct,1);
 assert.equal(stats.skill.total,0);assert.equal(a.Study.mistakes(saved)[0].id,'family-math-1');
});
