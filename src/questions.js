// Canonical order is correct answer first. Study.review shuffles a fresh copy at presentation.
const FamilyBank=(()=>{
 const limit=1000;
 const template='科目,年级,题目,正确答案,错误选项1,错误选项2,解析\n数学,3,24 ÷ 6 等于几？,4,3,5,6 × 4 = 24';
 const fields=['subject','grade','prompt','correct','wrong1','wrong2','explanation'];
 function normalize(input){
  if(!input||typeof input!=='object')throw Error('需要题目对象');
  const row=Array.isArray(input)?input:fields.map(k=>input[k]);
  if(row.length<6||row.length>7)throw Error('请提供科目、年级、题目、正确答案、两个错误选项和可选解析');
  const [subjectName,g,prompt,good,a,b,explanation='']=row.map(v=>{
   if(!['string','number'].includes(typeof v)&&v!=null)throw Error('单元格应为文字或数字');
   return String(v??'').trim();
  });
  const subject=Object.keys(Study.subjects).find(k=>k===subjectName||Study.subjects[k]===subjectName);
  if(!subject)throw Error('科目请选择语文、数学或英语');
  const grade=Number(g.replace(/年级$/,'').replace(/[一二三四五六]/,v=>'一二三四五六'.indexOf(v)+1));
  if(!Number.isInteger(grade)||grade<1||grade>6)throw Error('年级必须在 1–6 之间');
  if(!prompt||!good||!a||!b)throw Error('请填写题目和三个选项');
  if(new Set([good,a,b]).size!==3)throw Error('三个选项不能相同');
  if(prompt.length>250||[good,a,b].some(s=>s.length>100)||explanation.length>500)throw Error('题目最多 250 字，选项最多 100 字，解析最多 500 字');
  return {subject,grade,prompt,correct:good,wrong1:a,wrong2:b,explanation};
 }
 function parse(text){
  text=text.replace(/^\uFEFF/,'').trim();
  if(!text)throw Error('尚未填写题目');
  if(text.startsWith('[')){
   try{const data=JSON.parse(text);if(!Array.isArray(data))throw Error();return data}
   catch{throw Error('JSON 格式不正确，请使用题目数组')}
  }
  const delimiter=text.split(/\r?\n/)[0].includes('\t')?'\t':',';
  let cell='',row=[],quoted=false,closed=false;
  const rows=[];
  for(let i=0;i<=text.length;i++){
   const v=text[i]??'\n';
   if(quoted){
    if(v!=='"')cell+=v;
    else if(text[i+1]==='"'){cell+='"';i++}
    else{quoted=false;closed=true}
   }else if(v===delimiter||v==='\n'||v==='\r'){
    row.push(cell);cell='';closed=false;
    if(v!==delimiter){
     if(row.some(s=>s.trim()))rows.push(row);
     row=[];
    }
   }else if(closed)throw Error('引号后请使用分隔符');
   else if(v==='"'&&!cell)quoted=true;
   else cell+=v;
  }
  if(quoted)throw Error('双引号未闭合');
  if(['科目','subject'].includes(rows[0]?.[0].trim()))rows.shift();
  return rows;
 }
 function add(existing,rows,seq){
  if(!rows.length)throw Error('没有可导入的题目');
  if(existing.length+rows.length>limit)throw Error('自定义题库最多保存 '+limit+' 题');
  const key=q=>[q.subject,q.grade,q.prompt].join('|');
  const seen=new Set(existing.map(key));
  const questions=rows.map((input,i)=>{
   try{
    const q=normalize(input);
    if(seen.has(key(q)))throw Error('同科目和年级已有此题');
    seen.add(key(q));return {...q,id:'family-'+q.subject+'-'+(++seq)};
   }catch(err){throw Error('第 '+(i+1)+' 题 · '+err.message)}
  });
  return {bank:[...existing,...questions],seq};
 }
 function restore(raw){
  const bank=[],seen=new Set();
  let seq=Number.isSafeInteger(raw?.seq)&&raw.seq>=0?raw.seq:0;
  if(Array.isArray(raw?.bank))for(const row of raw.bank.slice(0,limit)){
   try{
    const q=normalize(row),id=row.id;
    if(typeof id!=='string'||!new RegExp('^family-'+q.subject+'-[1-9]\\d{0,12}$').test(id)||seen.has(id))continue;
    seq=Math.max(seq,Number(id.split('-')[2]));seen.add(id);bank.push({...q,id});
   }catch{ /* Keep valid rows when a local record is damaged. */ }
  }
  return {bank,seq};
 }
 return {template,normalize,parse,add,restore};
})();
