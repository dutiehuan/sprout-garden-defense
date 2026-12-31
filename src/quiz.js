function quiz(task){
 const {source,kind,id,back,round,rule}=task;
 const grading=source==='practice'||source==='review';
 const length=task.ids?.length||5;
 const subject=task.subject||(profile.subject==='mix'?subjectKeys[profile.data.log.length%3]:profile.subject);
 // Study and level unlocks can open over a paused battle. Only combat uses its rules.
 const battleDifficulty=inGarden&&!grading&&source!=='unlock'&&game?.rules?.config.difficulty;
 const opts=task.ids?null:{data:profile.data,source,difficulty:battleDifficulty||
   (typeof GameSettings==='undefined'?'normal':GameSettings.load().settings.difficulty)};
 let q=task.ids?Study.review(task.ids[round-1],source==='review'?profile.data:null):Study.drawFor(subject,profile.grade,recent,profile.prefer,opts);
 const target=kind==='level'?`第 ${id} 关 · ${Campaign.levels[id-1].name}`:'';
 const intro=source==='random'?'答对本题获得一次植物主动技能机会，答错可重试。':source==='ultimate'?'答对后全场造成 900 伤害，幸存僵灵减速 6 秒。答错不扣次数。':
  source==='revive'?'答对后补齐推车并清除左侧三列敌人，本局仅能复活一次。':
  source==='unlock'?`答对后永久开启${target}。`:'';
 let pick=-1,correct=false;
 function answer(i){
  if(pick!==-1)return;
  pick=i;
  correct=Study.record(profile.data,q,i,source);
  if(grading)task.score+=Number(correct);
  else{
   if(inGarden&&source!=='unlock'){game.answered++;game.right+=Number(correct)}
   if(rule)rule.answer(correct);
   else if(correct&&source==='unlock')reward(kind,id);
   else if(correct&&source==='random')game.ticket=1;
  }
  // Persist the answer log and the battle counters in the same write, even on a miss.
  if(!grading&&inGarden&&game.phase==='play')checkpoint();
  else save();
  sound(correct?'correct':'wrong');draw();
 }
 function finish(){
  if(rule)return rule.finish();
  if(grading){
   if(round<length)quiz({...task,round:round+1});
   else screen('summary',source==='review'?'复习完成':'练习完成',()=>`
    ${metrics([['已作答',length],['答对',task.score],['正确率',pct({total:length,correct:task.score})]])}
    <p class="center">${task.score===length?'全部答对，今天又进步了！':'错题已经收进错题本，记得回来重做。'}</p>
    ${foot(source==='practice'?btn(task.ids?'再练一次':'再练 5 题',()=>quiz({...task,round:1,score:0}),'primary'):'',btn(source==='review'?'返回错题本':task.ids?'返回题库':'返回学习园地',back))}`,back,0);
   return;
  }
  if(!correct){quiz(task);return}
  if(source==='unlock'&&kind==='level'){chooseLevel(id,back);return}
  closePanel();
  // The answer was saved before the player confirmed the action.
  if(source==='ultimate'&&cast())checkpoint();
  if(source==='revive'&&revive())checkpoint();
 }
 function draw(preview=false){
  const done=pick!==-1||preview;
  const info=rule?rule.info:source==='random'&&correct?'技能机会 +1。回到战场后，先点技能，再点植物。':intro;
  const exit=!rule&&done&&correct&&!grading?finish:back;
  const action=rule?rule.action:grading?(round===length?'查看结果':'下一题'):!correct?'再试一题':
     source==='ultimate'?'释放必杀':source==='unlock'?'前往新关卡':'回到战场';
  const dialog=screen('quiz',rule&&source==='random'?'技能答题':sourceNames[source],()=>`
   <div class="quiz-stage"${rule?' data-gs-quiz':''}>
    <div class="quiz-question">
     <p class="prompt">${escapeHTML(q.prompt)}</p>
     ${info?hint(info):''}
     ${!done?'<p class="dim">点击答案，或按数字键 1、2、3 选择</p>':''}
    </div>
   <div class="choices">${q.choices.map((choice,i)=>{
    const good=done&&i===q.answer,bad=preview?!good:i===pick&&!correct;
    return btn(`<span>${'ABC'[i]}</span>${escapeHTML(choice)}${good?'<i>正确</i>':bad?'<i>你的选择</i>':''}`,
     done?null:()=>answer(i),'choice '+(good?'good':bad?'bad':''),'data-index="'+i+'"');
   }).join('')}</div></div>
   ${done?`<div class="quiz-feedback"><div class="explain" role="status"><h2>${correct?(rule?rule.heading:source==='unlock'?target+' 已解锁！':'答对了！'):'再想一想 · 已记入错题本'}</h2>
     <p>正确答案是「${escapeHTML(q.choices[q.answer])}」。${escapeHTML(q.explanation)}</p></div>
    ${foot(rule?(rule.leave?btn(rule.leave,rule.alternate||back):''):!correct&&!grading?btn('返回',back):'',btn(action,finish,'primary','data-next'))}</div>`:''}`,
    exit,source==='ultimate'?5:source==='revive'?6:2,
    ()=>`<div class="quiz-meta"><span class="tag greenish">${Study.subjects[q.subject]} · ${q.topic}</span><span class="dim">${q.grade?gradeName(q.grade):grades[q.difficulty]}　${grading?round+' / '+length:inGarden?'战斗暂停中':'冒险挑战'}</span></div>`);
  if(preview){
   const body=dialog.querySelector('.content');
   body.style.setProperty('--quiz-type','11px');
   return body.scrollHeight<=body.clientHeight&&body.scrollWidth<=body.clientWidth;
  }
  if(dialog?.querySelector)layoutQuiz(dialog);
 }
 // Check the largest feedback state before the first paint. A family question
 // can have 1,050 characters. Never change a question in progress on rotation.
 if(!grading&&!task.ids&&q.id.startsWith('family-')&&window.matchMedia?.('(orientation:landscape)').matches&&!draw(true))
  q=Study.drawFor(subject,profile.grade,recent,false,opts);
 recent.push(q.id);if(recent.length>24)recent.shift();
 draw();
}
function layoutQuiz(dialog){
 const body=dialog.querySelector('.content'),next=body.querySelector('[data-next]');
 const feedback=body.querySelector('.quiz-feedback'),foot=next?.parentElement;
 const landscape=matchMedia('(orientation:landscape)');
 const observer=new ResizeObserver(fit);
 function fit(){
  if(!body.isConnected)return observer.disconnect();
  body.style.removeProperty('--quiz-type');
  if(!landscape.matches){
   if(foot&&body.contains(foot))moveAction(()=>body.after(foot));
   if(next&&document.activeElement===next)feedback.scrollIntoView({block:'start'});
   return;
  }
  if(foot&&!body.contains(foot))moveAction(()=>feedback.append(foot));
  body.scrollTop=0;
  // Measure wrapped text against the actual safe area, including custom
  // questions and the optional storage warning. Leave touch targets intact.
  if(body.scrollHeight<=body.clientHeight)return;
  let lo=1,hi=Math.ceil(parseFloat(getComputedStyle(body).fontSize));
  while(hi-lo>1){
   const size=Math.floor((lo+hi)/2);
   body.style.setProperty('--quiz-type',size+'px');
   if(body.scrollHeight<=body.clientHeight)lo=size;else hi=size;
  }
  body.style.setProperty('--quiz-type',lo+'px');
 }
 function moveAction(move){
  const focused=document.activeElement;
  move();
  if(foot.contains(focused))focused.focus({preventScroll:true});
 }
 fit();next?.focus({preventScroll:true});
 observer.observe(body);
}
function askUltimate(){
 if(game.rules)return game.phase==='play'?GameSettingsCampaign.open('ultimate'):note('开战后点必杀，答题攒次数');
 if(game.phase!=='play')return note('开始迎战后，答对一题即可释放全场必杀',3);
 if(!game.casts)return reject('本局两次必杀已用完');
 if(game.charge>0)return reject('还需 '+Math.ceil(game.charge)+' 秒才能再次释放');
 if(!canCast())return note('等僵灵出现再释放必杀');
 quiz({source:'ultimate',back:closePanel});
}
