// Loaded with the garden's screen/btn helpers. Keep focus and the current
// page intact when an option changes or a storage write fails.
const GameSettingsPanel=(()=>{
 const fields=[
  ['difficulty','战斗难度','','M3 19h18L14 5l-4 8-2-3zM12 9l2 2 2-2'],
  ['frequency','技能自动弹题','','M12 3a9 9 0 1 1 0 18 9 9 0 1 1 0-18M12 7v5l4 2'],
  ['skillNeed','植物技能','每答对几题获得 1 次？','M4 20 15 9M7 17C2 7 15 6 20 4c-1 8-2 17-13 13Z'],
  ['ultimateNeed','必杀技','每答对几题获得 1 次？','M14 2 4 14h7l-1 8L20 9h-7Z'],
  ['gateNeed','下一关','通关后再答对几题解锁？','M5 21V4c5-4 9 4 15 0v10c-6 4-10-4-15 0']
 ];
 function label(field,value){
  if(field==='difficulty')return GameSettingsDifficulty.presets[value].label;
  if(field==='frequency')return value?value+' 秒':'仅手动';
  return value+' 题';
 }
 function entry(redraw){
  return btn('<strong>冒险难度与答题</strong><small>技能、必杀、过关题数和自动弹题</small><span aria-hidden="true">›</span>',
   ()=>open(redraw),'green gs-entry','data-gs-open');
 }
 function open(back){
  let {settings,available}=GameSettings.load();
  const update=values=>{
   ({settings,available}=GameSettings.save(values));
   paint(true);
  };
  const row=([field,title,note,path])=>{
   const buttons=GameSettings.options[field].map(value=>btn(label(field,value),
    ()=>update({...settings,[field]:value}),'gs-choice',
    `data-gs-field="${field}" data-gs-value="${value}"`)).join('');
   return `<div class="gs-row" role="group" aria-labelledby="gs-${field}">
    <div class="gs-label" id="gs-${field}">
     <svg aria-hidden="true" viewBox="0 0 24 24"><path d="${path}"/></svg>
     <b>${title}</b><span>${note}</span>
    </div>
    <div class="gs-options">${buttons}</div>
   </div>`;
  };
  const content=()=>`<div class="gs-board" data-current="play">
   <div class="gs-play">${fields.slice(0,2).map(row).join('')}
    <div class="gs-scope"><b>技能和必杀可累积，0 次也能点按钮答题</b>新开局生效，续局和待解锁关卡不变</div>
   </div>
   <div class="gs-quiz">${fields.slice(2).map(row).join('')}</div>
  </div>`;
  const nav=()=>['play','quiz'].map((page,i)=>btn(i?'答题数':'难度<span>与弹题</span>',()=>{
   dialog.querySelector('.gs-board').dataset.current=page;
   dialog.querySelector('.content').scrollTop=0;
   for(const tab of dialog.querySelectorAll('[data-gs-page]'))tab.setAttribute('aria-pressed',tab.dataset.gsPage===page);
  },'gs-tab',`data-gs-page="${page}" aria-pressed="${!i}" aria-label="${i?'答题数':'难度与弹题'}"`)).join('')+
   '<span class="gs-save" role="status"></span>'+
   btn('<span>恢复</span>默认',()=>update(GameSettings.defaults),'gs-reset','aria-label="恢复默认"');
  const dialog=screen('game-settings','冒险设置',content,back,0,nav);
  // Preserve the profile warning separately from the preferences write status.
  const warning=dialog.querySelector('.warning');
  if(warning)warning.remove();
  function paint(changed){
   for(const button of dialog.querySelectorAll('[data-gs-field]')){
    const {gsField,gsValue}=button.dataset;
    button.setAttribute('aria-pressed',String(settings[gsField])===gsValue);
   }
   dialog.querySelector('#gs-difficulty span').textContent=GameSettingsDifficulty.presets[settings.difficulty].description;
   dialog.querySelector('#gs-frequency span').textContent=settings.frequency?
    '有僵灵时，每 '+settings.frequency+' 秒出 1 题':'点技能或必杀主动答题';
   const status=dialog.querySelector('.gs-save');
   status.classList.toggle('gs-alert',!available||!!warning);
   status.textContent=!available?(warning?'仅本次有效':'设置未保存'):warning?'进度未保存':changed?'已保存':'自动保存';
  }
  paint(false);
 }
 return {entry,open};
})();
