function saveBank(next){
 const {bank,seq}=profile;
 Object.assign(profile,next);
 if(!save()){
  Object.assign(profile,{bank,seq});
  throw Error('本机存储空间不足或已禁用，未修改题库。');
 }
 Study.setBank(profile.bank);
 profile.data=Study.restore(profile.data);
}
function bankPanel(back,subject='',grade=0,page=0,notice=''){
 const rows=profile.bank.filter(q=>(!subject||q.subject===subject)&&(!grade||q.grade===grade)).reverse();
 page=clamp(page,0,max(0,Math.ceil(rows.length/5)-1));
 const redraw=()=>bankPanel(back,subject,grade,page);
 const show=msg=>bankPanel(back,subject,grade,page,msg);
 const success=(msg,q)=>bankPanel(back,q?.subject||'',q?.grade||0,0,msg);
 function remove(q){
  screen('remove','删除题目',()=>`<p>${escapeHTML(q.prompt)}</p>
   ${hint('删除后这道题会从题库和错题本移除，过往答题次数会保留。')}
   ${foot(btn('取消',redraw),btn('确认删除',()=>{
    try{saveBank({bank:profile.bank.filter(r=>r.id!==q.id)});show('已删除题目')}catch(e){show(e.message)}
   },'primary'))}`,redraw);
 }
 screen('bank','家长题库',()=>`
   <div class="split"><b>自定义 ${profile.bank.length} / 1000 题</b><div class="row">
    ${btn('新增题目',()=>editQuestion(redraw,success,subject,grade),'green')}
    ${btn('批量导入',()=>importQuestions(redraw,success),'primary')}</div></div>
   ${notice?'<p role="status" class="hint">'+escapeHTML(notice)+'</p>':''}
   <div class="sheet">
    <div class="filters">${Object.entries({'':'全部科目',...Study.subjects}).map(([k,v])=>btn(v,()=>bankPanel(back,k,grade),subject===k?'chosen':'')).join('')}</div>
    <div class="filters">${[0,1,2,3,4,5,6].map(n=>btn(n?gradeName(n):'全部年级',()=>bankPanel(back,subject,n),grade===n?'chosen':'')).join('')}</div>
    <small>筛选结果 ${rows.length} 题 · 当前出题为${gradeName(profile.grade)} · ${subjectNames[profile.subject]} · ${profile.prefer?'家长题优先':'仅内置'}</small>
   </div>
   ${!rows.length?hint('可录入单题或导入表格。筛选仅用于浏览，战斗出题请在“设置”中选择年级和科目。'):''}
   ${rows.slice(page*5,page*5+5).map(q=>`<div class="entry">
    <div class="split"><span class="tag">${Study.subjects[q.subject]} · ${gradeName(q.grade)}</span>
    <div class="row">${btn('试答',()=>quiz({source:'practice',ids:[q.id],round:1,score:0,back:redraw}))}
    ${btn('编辑',()=>editQuestion(redraw,success,q.subject,q.grade,q))}${btn('删除',()=>remove(q))}</div></div>
    <p><b>${escapeHTML(q.prompt)}</b></p>
    <details><summary>查看答案与解析</summary><p>正确答案　${escapeHTML(q.correct)}<br>干扰项　${escapeHTML(q.wrong1)}、${escapeHTML(q.wrong2)}</p>${escapeHTML(q.explanation)}</details>
   </div>`).join('')}
   ${foot(page?btn('上一页',()=>bankPanel(back,subject,grade,page-1)):'',btn('设置',()=>settings(redraw)),btn('学习园地',()=>school(redraw)),btn('返回',back,'primary'),(page+1)*5<rows.length?btn('下一页',()=>bankPanel(back,subject,grade,page+1)):'')}`,back,6);
}
function bankForm(title,inputs,action,submit,back){
 screen('editor',title,()=>`<form class="bank-form">${typeof inputs==='function'?inputs():inputs}
 <p role="alert"></p>${foot(btn('取消',back),btn(action,()=>sheet.querySelector('form').requestSubmit(),'primary'))}</form>`,back);
 const form=sheet.querySelector('form');
 const fail=msg=>{const el=form.querySelector('[role=alert]');el.textContent=msg;el.scrollIntoView({block:'nearest'})};
 form.onsubmit=e=>{
  e.preventDefault();
  try{submit(Object.fromEntries(new FormData(form)))}catch(error){fail(error.message)}
 };
 return {form,fail};
}
function editQuestion(back,success,subject,grade,q){
 const select=(key,title,entries,value)=>`<label>${title}<select name="${key}">${entries.map(([k,v])=>`<option value="${k}" ${value===k?'selected':''}>${v}</option>`).join('')}</select></label>`;
 const field=(name,label,max=100)=>`<label>${label}<input required name="${name}" maxlength="${max}" value="${escapeHTML(q?.[name]||'')}"></label>`;
 bankForm(q?'编辑题目':'新增题目',`<div class="row">${select('subject','科目',Object.entries(Study.subjects),subject||profile.subject)}
  ${select('grade','年级',[1,2,3,4,5,6].map(n=>[n,gradeName(n)]),grade||profile.grade)}</div>
  ${field('prompt','题目',250)}${field('correct','正确答案')}
  <div class="row">${field('wrong1','错误选项 1')}${field('wrong2','错误选项 2')}</div>
  <label>解析（选填）<textarea name="explanation" maxlength="500" rows="2">${escapeHTML(q?.explanation||'')}</textarea></label>
  ${q?'<small>保存后按新题出题，原题的错题条目会移除，答题次数保留。</small>':''}`,'保存题目',row=>{
   const next=FamilyBank.add(profile.bank.filter(item=>item.id!==q?.id),[row],profile.seq);
   saveBank(next);success('已保存题目',next.bank.at(-1));
  },back);
}
function importQuestions(back,success){
 const {form,fail}=bankForm('批量导入',()=>`
  <p>选择 UTF-8 文件或从表格复制粘贴。支持 CSV、TSV 和 JSON 数组，首行可用下方表头。重复或有误时整批不写入。</p>
  <label>本机文件（最多 2 MB）<input type="file" accept=".csv,.tsv,.json,.txt"></label>
  <label>题目内容<textarea rows="7" name="text" required placeholder="${escapeHTML(FamilyBank.template)}"></textarea></label>
  <small>科目、年级、题目、正确答案、错误选项 1、错误选项 2、解析（选填）</small>
  ${btn('填入示例',()=>{form.elements.text.value=FamilyBank.template})}`,'确认导入',({text})=>{
   const rows=FamilyBank.parse(text);
   saveBank(FamilyBank.add(profile.bank,rows,profile.seq));success('已导入 '+rows.length+' 题');
  },back);
 const file=form.querySelector('[type=file]');
 file.onchange=async()=>{
  const f=file.files[0];if(!f)return;
  form.elements.text.value='';
  if(f.size>2097152)return fail('请选择不超过 2 MB 的文件');
  try{
   const content=new TextDecoder('utf-8',{fatal:true}).decode(await f.arrayBuffer());
   if(form.isConnected&&file.files[0]===f){form.elements.text.value=content;fail('')}
  }catch{if(form.isConnected)fail('读取失败，请检查文件是否为 UTF-8 文本。')}
 };
}
