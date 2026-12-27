function quiz(task){
 const {source,kind,id,back,round}=task;
 const grading=source==='practice'||source==='review';
 const length=task.ids?.length||5;
 const subject=task.subject||(profile.subject==='mix'?subjectKeys[profile.data.log.length%3]:profile.subject);
 const q=task.ids?Study.review(task.ids[round-1]):Study.drawFor(subject,profile.grade,recent,profile.prefer);
 recent.push(q.id);if(recent.length>24)recent.shift();
 const target=kind==='level'?`第 ${id} 关 · ${Campaign.levels[id-1].name}`:'';
 const intro=source==='skill'?'答对本题获得一次植物主动技能机会，答错可重试。':source==='ultimate'?'答对后全场造成 900 伤害，幸存僵灵减速 6 秒。答错不扣次数。':
  source==='revive'?'答对后补齐推车并清除左侧三列敌人，本局仅能复活一次。':
  source==='unlock'?`答对后永久开启${target}。`:'';
 let pick=-1,correct=false;
 function answer(i){
  if(pick!==-1)return;
  pick=i;
  correct=Study.record(profile.data,q,i,source);
  if(grading)task.score+=Number(correct);
  else{
   if(inGarden){game.answered++;game.right+=Number(correct)}
   if(correct&&source==='unlock')reward(kind,id);
   if(correct&&source==='skill'){game.ticket=1;checkpoint()}
  }
  save();sound(correct?'coin':'error');draw();
 }
 function finish(){
  if(grading){
   if(round<length)quiz({...task,round:round+1});
   else screen('summary',source==='review'?'复习完成':'练习完成',()=>`
    ${metrics([['已作答',length],['答对',task.score],['正确率',pct({total:length,correct:task.score})]])}
    <p class="center">${task.score===length?'全部答对，今天又进步了！':'错题已经收进错题本，记得回来重做。'}</p>
    ${foot(source==='practice'?btn(task.ids?'再练一次':'再练 5 题',()=>quiz({...task,round:1,score:0}),'primary'):'',btn(source==='review'?'返回错题本':task.ids?'返回题库':'返回学习园地',back))}`,back,0);
   return;
  }
  if(!correct){quiz(task);return}
  if(source==='skill')return task.afterSkill();
  if(source==='unlock'&&kind==='level'){chooseLevel(id,back);return}
  closePanel();
  if(source==='ultimate')cast();
  if(source==='revive')revive();

 }
 function draw(){
  const done=pick!==-1;
  const exit=done&&correct&&!grading?finish:back;
  const action=grading?(round===length?'查看结果':'下一题'):!correct?'再试一题':
     source==='skill'?'选择释放':source==='ultimate'?'释放必杀':source==='revive'?'回到战场':'前往新关卡';
  screen('quiz',sourceNames[source],()=>`
   <div class="split"><span class="tag greenish">${Study.subjects[q.subject]} · ${q.topic}</span><span class="dim">${q.grade?gradeName(q.grade):grades[q.difficulty]}　${grading?round+' / '+length:inGarden?'战斗暂停中':'冒险挑战'}</span></div>
   ${!done&&intro?hint(intro):''}
   <p class="prompt">${escapeHTML(q.prompt)}</p>
   <div class="choices">${q.choices.map((choice,i)=>{
    const good=done&&i===q.answer,bad=i===pick&&!correct;
    return btn(`<span>${'ABC'[i]}</span>${escapeHTML(choice)}${good?'<i>正确</i>':bad?'<i>你的选择</i>':''}`,
     done?null:()=>answer(i),'choice '+(good?'good':bad?'bad':''),'data-index="'+i+'"');
   }).join('')}</div>
   ${done?`<div class="explain" role="status"><h2>${correct?(source==='unlock'?target+' 已解锁！':'答对了！'):'再想一想 · 已记入错题本'}</h2>
     <p>正确答案是「${escapeHTML(q.choices[q.answer])}」。${escapeHTML(q.explanation)}</p></div>
    ${foot(!correct&&!grading?btn('返回',back):'',btn(action,finish,'primary','data-next'))}`:'<p class="dim center">点击答案，或按数字键 1、2、3 选择</p>'}`,
    exit,source==='ultimate'?5:source==='revive'?6:2);
  if(done)sheet.querySelector('[data-next]').focus({preventScroll:false});
 }
 draw();
}
function askUltimate(){
 if(game.phase!=='play')return note('开始迎战后，答对一题即可释放全场必杀',3);
 if(!game.casts)return reject('本局两次必杀已用完');
 if(game.charge>0)return reject('还需 '+Math.ceil(game.charge)+' 秒才能再次释放');
 if(!canCast())return note('等僵灵出现再释放必杀');
 quiz({source:'ultimate',back:closePanel});
}
