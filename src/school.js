const subjectKeys=Object.keys(Study.subjects);
const recent=profile.data.log.slice(-24).map(r=>r[1]);
function settingOption(name,key,value,apply,redraw){
 const chosen=profile[key]===value;
 return btn(name,()=>{
  const available=profile.available;
  profile[key]=value;apply();
  // Rebuild only if the storage warning appears or disappears.
  if(save()!==available)return redraw();
  for(const button of sheet.querySelectorAll('[data-setting="'+key+'"]')){
   const selected=button.dataset.value===String(value);
   button.classList.toggle('chosen',selected);
   button.setAttribute('aria-pressed',selected);
  }
 },chosen?'chosen':'',`data-setting="${key}" data-value="${value}" aria-pressed="${chosen}"`);
}
function subjectCount(key){
 const n=profile.prefer&&Study.matching(key,profile.grade).length;
 return (n?'家长 '+n:'内置 '+Study.sizeFor(key,profile.grade))+' 题';
}
function studySettings(redraw){
 function update(){
  profile.difficulty=Math.ceil(profile.grade/2);
  sheet.querySelector('[data-ages]').textContent=gradeName(profile.grade);
  for(const label of sheet.querySelectorAll('[data-subject-count]'))label.textContent=subjectCount(label.dataset.subjectCount);
 }
 const option=(name,key,value)=>settingOption(name,key,value,update,redraw);
 return `<div class="sheet">
  <div class="filters"><b>练习年级</b>${[1,2,3,4,5,6].map(n=>option(gradeName(n),'grade',n)).join('')}</div>
  <div class="filters"><b>战斗出题</b>${Object.entries(subjectNames).map(([k,v])=>option(v,'subject',k)).join('')}</div>
  <div class="filters"><b>题目来源</b>${option('家长题优先','prefer',true)}${option('仅内置','prefer',false)}</div>
  <small>设置自动保存。家长题按单个年级匹配，没有匹配题时使用内置<span data-ages>${gradeName(profile.grade)}</span>题目。</small>
 </div>`;
}
function school(back=closePanel){
 const redraw=()=>school(back);
 const summary=Study.report(profile.data,1);
 const count=Study.mistakes(profile.data).length;
 screen('school','学习园地',()=>`
   <div class="split"><b>今天答对 ${summary.correct} / ${summary.total} 题</b>
   <span class="tag greenish">正确率 ${pct(summary)}</span></div>
   ${studySettings(redraw)}
   <h2>选一科，练 5 题</h2>
   <div class="subjects">${subjectKeys.map((key,i)=>btn(
    `<span class="symbol">${['字','＋','Aa'][i]}</span><span><strong>${Study.subjects[key]}</strong><small data-subject-count="${key}">${subjectCount(key)}</small></span>`,
    ()=>quiz({source:'practice',subject:key,back:redraw,round:1,score:0}))).join('')}</div>
   ${foot(btn(`错题本 · ${count}`,()=>book(redraw),'secondary'),btn('家长题库',()=>bankPanel(redraw)),btn('家长报告',()=>reportPanel(redraw),'green'),btn('返回',back))}
   <p class="dim center">学习记录和通关进度只保存在本机当前应用内。</p>`,back,6);
}
function book(back,subject='all',mastered=false,page=0){
 const list=Study.mistakes(profile.data,true).filter(m=>m.mastered===mastered&&(subject==='all'||m.q.subject===subject));
 const pageSize=6,pages=Math.max(1,Math.ceil(list.length/pageSize));
 page=Math.min(page,pages-1);
 const visible=list.slice(page*pageSize,(page+1)*pageSize);
 const batch=visible.slice(0,5);
 function practice(items){
  const pageNode=sheet.firstElementChild,content=pageNode.querySelector('.content'),actions=handlers;
  const origin=items===batch?content.querySelector('.primary'):
   content.querySelectorAll('.entry button')[visible.indexOf(items[0])];
  const {scrollTop,clientWidth,clientHeight}=content;
  const {available,data}=profile,count=data.log.length;
  function returnToBook(){
   // Even one answer can reorder the page or move a question to another tab.
   if(profile.data!==data||data.log.length!==count||profile.available!==available)
    return book(back,subject,mastered,page);
   sheet.dataset.panel=panel='book';handlers=actions;escapePanel=back;
   sheet.replaceChildren(pageNode);
   content.scrollTop=scrollTop;
   origin.focus({preventScroll:true});
   if(content.clientWidth!==clientWidth||content.clientHeight!==clientHeight)
    origin.scrollIntoView({block:'nearest'});
  }
  quiz({source:'review',ids:items.map(m=>m.q.id),round:1,score:0,back:returnToBook});
 }
 screen('book','错题本',()=>`
   <div class="filters">${['待复习','已掌握'].map((t,i)=>btn(t,()=>book(back,subject,!!i),mastered===!!i?'chosen':'')).join('')}
   <span class="tag">${list.length} 道</span></div>
   <div class="filters">${Object.entries({all:'全部',...Study.subjects}).map(([k,v])=>btn(v,()=>book(back,k,mastered),subject===k?'chosen':'')).join('')}</div>
   ${list.length?`<div class="split"><small>在这里重做答对后，题目会移到「已掌握」。</small>${btn('复习 '+batch.length+' 题',()=>practice(batch),'primary')}</div>`:
      hint(mastered?'在错题本里重做答对的题会收在这里。':'没有待复习的错题，继续保持！')}
   ${visible.map(m=>`<div class="entry">
    <div class="split"><span class="tag">${Study.subjects[m.q.subject]} · ${m.q.topic}</span><small>${m.q.grade?gradeName(m.q.grade):grades[m.q.difficulty]}　错 ${m.count} 次</small>${btn('重做',()=>practice([m]))}</div>
    <p><b>${escapeHTML(m.q.prompt)}</b></p>
    <details><summary>查看答案和解析</summary>
      <p>上次错选「${escapeHTML(m.q.choices[m.wrongIndex])}」　<b class="strong">正确答案「${escapeHTML(m.q.choices[m.q.answer])}」</b></p>${escapeHTML(m.q.explanation)}
    </details></div>`).join('')}
   ${foot(page?btn('上一页',()=>book(back,subject,mastered,page-1)):'',btn('返回',back),page+1<pages?btn('下一页',()=>book(back,subject,mastered,page+1)):'')}`,back,5);
}
function reportPanel(back,days=7){
 const r=Study.report(profile.data,days);
 const wrong=Study.mistakes(profile.data,true),pending=wrong.filter(m=>!m.mastered);
 const weak=r.topics.filter(t=>t.total>t.correct).slice(0,3);
 const history=Study.report(profile.data,7).daily;
 const peak=max(1,...history.map(d=>d.total));
 const recentDays=Array.from({length:7},(_,i)=>{
   const d=new Date();d.setDate(d.getDate()-6+i);
   const key=Study.day(d);return history.find(h=>h.date===key)||{date:key,total:0,correct:0};
 });
 const sourceStats=Object.entries(r.bySource).filter(([,s])=>s.total);
 const row=(name,stat)=>`<div class="statrow"><b>${name}</b><div class="track"><div style="width:${stat.total?pct(stat):'0%'}"></div></div><b>${stat.correct}/${stat.total}　${pct(stat)}</b></div>`;
 screen('report','家长报告',()=>`
  <div class="filters">${[[1,'今天'],[7,'近 7 天'],[30,'近 30 天'],[0,'全部']].map(([d,name])=>btn(name,()=>reportPanel(back,d),d===days?'chosen':'')).join('')}</div>
  ${metrics([['答题次数',r.total],['答对次数',r.correct],['正确率',pct(r)]])}
  <div class="sheet">
   <div class="split"><b>各科表现</b><small>答对 / 作答　正确率</small></div>
   ${subjectKeys.map(k=>row(Study.subjects[k],r.bySubject[k])).join('')}
   <p class="dim">${sourceStats.length?sourceStats.map(([s,t])=>sourceNames[s]+' '+t.correct+'/'+t.total).join('　'):'这段时间还没有答题记录。'}</p>
  </div>
  <h2>最近 7 天答题次数</h2>
  <div class="sheet chart">${recentDays.map(d=>`<div title="答对 ${d.correct} / ${d.total} 题"><b>${d.total}</b><i style="height:${max(2,50*d.total/peak)}px"></i>${d.date.slice(5).replace('-','/')}</div>`).join('')}</div>
  <h2>复习建议</h2>
  ${hint(weak.length?'可以先复习这些知识点，再到错题本重做。'+weak.map(t=>`<p><b>${Study.subjects[t.subject]} · ${t.topic}</b>　答对 ${t.correct} / ${t.total} 题</p>`).join(''):
    r.total?'这段时间的题目都答对了。可以尝试另一门学科，或提高练习年级。':'先在学习园地选一科练习，报告会根据作答结果生成。')}
  <p>累计通关 ${profile.best.filter(Boolean).length} / ${Campaign.levels.length}　待复习 ${pending.length} 题　已掌握 ${wrong.length-pending.length} 题</p>
  <p class="dim">按本地日期统计，含战斗答题和重复作答。错题数量按题目去重。${r.total>0&&r.total<10?'当前样本较少，建议结合后续练习观察。':''}</p>
  ${foot(btn('去错题本',()=>book(()=>reportPanel(back,days)),'green'),btn('返回',back))}`,back,0);
}
