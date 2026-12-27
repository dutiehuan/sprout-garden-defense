const sheet=document.getElementById('sheet');
const escapeHTML=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
const gradeName=n=>'一二三四五六'[n-1]+'年级';
const grades=['','一二年级','三四年级','五六年级'];
const subjectNames={mix:'三科轮换',...Study.subjects};
const sourceNames={skill:'植物技能',practice:'自主练习',ultimate:'答题必杀',revive:'答题复活',unlock:'答题解锁',review:'错题复习'};
const pct=r=>r.total?Math.round(100*r.correct/r.total)+'%':'—';
const metrics=rows=>`<div class="three">${rows.map(([name,n])=>`<div class="metric"><b>${n}</b><span>${name}</span></div>`).join('')}</div>`;
const foot=(...items)=>`<div class="foot">${items.join('')}</div>`;
const hint=text=>`<div class="hint">${text}</div>`;
let handlers=[],escapePanel;
function btn(label,fn,css='',extra=''){
 const id=handlers.push(fn)-1;
 return `<button type="button" class="${css}" data-do="${id}" ${!fn?'disabled':''} ${extra}>${label}</button>`;
}
sheet.addEventListener('click',e=>{
 const b=e.target.closest('button[data-do]');
 if(!b||b.disabled)return;
 unlockAudio();sound('click');handlers[+b.dataset.do]?.();
});
sheet.addEventListener('cancel',e=>{e.preventDefault();escapePanel?.()});
function closePanel(){
 sheet.close();panel='';handlers=[];escapePanel=null;priorTime=0;acc=0;pointer={x:-1,y:-1};view.focus();
}
function screen(kind,title,content,back=closePanel,plant=0,nav=null){
 panel=kind;handlers=[];escapePanel=back;sheet.dataset.panel=kind;
 sheet.innerHTML=`<div class="inside"><header><canvas width="150" height="150" aria-hidden="true"></canvas>
 <h1 id="panel-title">${title}</h1>${nav?nav():''}${back?btn('×',back,'close','aria-label="返回"'):''}</header>
 <section class="content" tabindex="-1">${profile.available?'':'<p class="warning">无法写入本机存档，关闭后本次进度可能丢失。</p>'}${content()}</section></div>`;
 const art=sheet.querySelector('canvas'),previous=c;
 c=art.getContext('2d');c.lineCap=c.lineJoin='round';
 drawPlant(plant,75,79,1.43,1.9);c=previous;
 paintUnits();
 if(!sheet.open)sheet.showModal();
 sheet.querySelector('.content').focus({preventScroll:true});
}
function enterLevel(id){
 if(access(id)!=='open')return;
 lineup(id,returnHome);
}
function chooseLevel(id,back){
 if(access(id)==='quiz'){
  quiz({source:'unlock',kind:'level',id,back});
 }else if(access(id)==='open'){
  if(inGarden&&(game.phase==='play'||(game.phase==='ready'&&game.dirty))){
   screen('pause','重新布置花园',()=>`<p>前往第 ${id} 关将结束目前这局，已保存的学习记录和通关成绩会保留。</p>
     ${foot(btn('返回',back),btn('进入第 '+id+' 关',()=>enterLevel(id),'primary'))}`,back);
  }else enterLevel(id);
 }
}
function showResult(win){
 profile.slot=null;
 if(win)settleVictory(game);else save();
 resultPanel();
}
function resultPanel(){
 const win=game.phase==='won',id=game.level.id;
 const retry=()=>enterLevel(id);
 const next=()=>chooseLevel(id+1,resultPanel);
 const map=()=>mapPanel(resultPanel);
 screen('result',win?(id===Campaign.levels.length?'五十关全胜！':'守卫成功！'):'花园失守',()=>{
  const stats=metrics([['击退僵灵',game.kills+' / '+game.total],['收集阳光',game.harvest],['守卫时间',clockText(game.time)]]);
  let main='';
  if(win&&id<Campaign.levels.length)main=btn(access(id+1)==='quiz'?'答题开启下一关':'下一关',next,'primary');
  if(!win&&!game.revived)main=btn('答题复活',()=>quiz({source:'revive',back:resultPanel}),'primary');
  return `<div class="center"><b>第 ${id} 关 · ${game.level.name}</b>
    ${win?`<div class="starline">${'★'.repeat(game.stars)}${'☆'.repeat(3-game.stars)}</div>`:''}
    <p>${win?id===Campaign.levels.length?'花园重归宁静，欢迎回到地图挑战三星！':'四波僵灵已全部击退！':game.revived?'本局复活机会已用完。':'答对 1 题可清除左侧三列敌人，补齐推车并获得 150 阳光。'}</p>
    ${win?prizeBlock():''}
    ${stats}
    ${game.answered?`<p>本局答对 ${game.right} / ${game.answered} 题</p>`:''}</div>
    ${foot(btn('冒险地图',map),btn('再试一次',retry,main?'':'primary'),main)}
    ${foot(btn('主菜单',returnHome),btn('花园图鉴',()=>atlas(resultPanel)),btn('学习园地',()=>school(resultPanel),'secondary'))}`;
 },null,win?0:3);
}
function pausePanel(){
 checkpoint();
 screen('pause','已暂停',()=>`
  <p class="center">第 ${game.level.id} 关 · ${game.level.name}　${game.phase==='ready'?'备战中':'第 '+game.wave+' 波'}</p>
  ${metrics([['守卫时间',clockText(game.time)],['剩余推车',game.carts.filter(a=>a.state==='parked').length],['已击退',game.kills]])}
  ${foot(btn('冒险地图',()=>mapPanel(pausePanel)),btn('学习园地',()=>school(pausePanel)),btn('花园指南',()=>helpPanel(pausePanel)))}
  ${foot(btn('主菜单',returnHome),btn('设置',()=>settings(pausePanel)))}
  ${foot(btn('花园图鉴',()=>atlas(pausePanel)),btn('重新开始',()=>enterLevel(game.level.id)),btn('继续游戏',closePanel,'primary'))}`,closePanel,3);
}
function helpPanel(back=closePanel){
 const guide=[
  ['收集与种植','点击阳光收集，每颗 +25。先选植物，再点击草坪。开战前可以慢慢布阵。'],
  ['守好五路','向日葵每 12 秒产光。每行配上弓手，坚果放前排。选铲除后，用跟随鼠标的铲尖点植物，返还半价。推车每行救场一次。'],
  ['植物技能','开战后点场上植物，或点“技能”选一株。答对 1 题可释放一次，暂时不用可保留到本局结束。每株每隔 8–12 秒有 25% 概率自动释放，樱桃在引爆前判定一次，也可在技能面板预约下次种植时释放。'],
  ['应急火力','寒冰减速，樱桃对九格造成 900 伤害。星芒兰可穿透同排 3 个敌人，铃露草每 3 秒为九格补 60 生命。'],
  ['出战与图鉴','每关带 1–7 种植物。初始草坪只保留已选种类。点敌人头像或图鉴卡片，查看技能和对策。'],
  ['首领预警','每关第 3 波会有小首领。每张地图末关的第 4 波还有最终首领，选卡时可查看出现行。'],
  ['收集植物','初始五株。首次守住每关获得指定植物，每张地图的首领关必得一株隐藏植物，共十株。重玩可提高星级。'],
  ['答题必杀','开战后答对 1 题，对全场造成 900 伤害并减速。每局 2 次，冷却 25 秒。答题中战斗暂停。'],
  ['复活与解锁','失守后可答题复活一次。通关后答对 1 题开启下一关。年级和科目在学习园地选择。']
 ];
 screen('help','花园指南',()=>`<div class="guide">${guide.map(([a,b])=>`<div class="entry"><b>${a}</b>${b}</div>`).join('')}</div>
 ${hint('1–7 选卡，8 铲除，A 收集，方向键定位，回车种植，Esc 取消，空格开始或暂停。I 图鉴，S 植物技能，Q 必杀，B 学习，L 选关，F 倍速，M 声音。在暂停或结算时按 R 重新开始。')}
 ${foot(btn('知道了',back,'primary'))}`,back,6);
}
