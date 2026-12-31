const sheet=document.getElementById('sheet');
const escapeHTML=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
const gradeName=n=>'一二三四五六'[n-1]+'年级';
const grades=['','一二年级','三四年级','五六年级'];
const subjectNames={mix:'三科轮换',...Study.subjects};
const sourceNames={skill:'植物技能',practice:'自主练习',ultimate:'答题必杀',revive:'答题复活',unlock:'答题解锁',review:'错题复习',random:'随机答题'};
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
 sound('click');handlers[+b.dataset.do]?.();
});
sheet.addEventListener('cancel',e=>{e.preventDefault();escapePanel?.()});
function closePanel(){
 engine.enter('garden');sheet.close();panel='';handlers=[];escapePanel=null;priorTime=0;acc=0;pointer={x:-1,y:-1};view.focus();
 scheduleGardenFrame();
}
function screen(kind,title,content,back=closePanel,plant=0,nav=null){
 // Removing an active slider can skip both change and blur in WebKit.
 if(panel==='settings')saveVolume();
 if(!panel&&inGarden&&gardenReady&&game.phase!=='ready')hideWaveStatus();
 engine.enter(kind);panel=kind;handlers=[];escapePanel=back;sheet.dataset.panel=kind;
 if(kind!=='home'&&!(inGarden?gardenReady:menuBackdropReady))refreshGardenView();
 sheet.innerHTML=`<div class="inside"><header><canvas width="150" height="150" aria-hidden="true"></canvas>
 <h1 id="panel-title">${title}</h1>${nav?nav():''}${back?btn('×',back,'close','aria-label="返回"'):''}</header>
 <section class="content" tabindex="-1">${profile.available?'':'<p class="warning">无法写入本机存档，关闭后本次进度可能丢失。</p>'}${content()}</section></div>`;
 const art=sheet.querySelector('canvas'),previous=c;
 c=art.getContext('2d');c.lineCap=c.lineJoin='round';
 drawPlant(plant,75,79,1.43,1.9);c=previous;
 paintUnits();
 if(!sheet.open)sheet.showModal();
 sheet.querySelector('.content').focus({preventScroll:true});
 return sheet;
}
function enterLevel(id){
 if(access(id)!=='open')return;
 engine.audio.scene('menu');
 lineup(id,returnHome);
}
function chooseLevel(id,back){
 if(access(id)==='quiz'){
  GameSettingsCampaign.unlock(id,back);
 }else if(access(id)==='open'){
  if(inGarden&&(game.phase==='play'||(game.phase==='ready'&&game.dirty))){
   screen('confirm','重新布置花园',()=>`<p>前往第 ${id} 关将结束目前这局，已保存的学习记录和通关成绩会保留。</p>
     ${foot(btn('返回',back),btn('进入第 '+id+' 关',()=>enterLevel(id),'primary'))}`,back);
  }else enterLevel(id);
 }
}
function showResult(win){
 if(game.versus)return game.versus.finish(win);
 profile.slot=null;
 if(win)settleVictory(game);else save();
 resultPanel();
}
function resultPanel(){
 engine.audio.scene(null);
 const win=game.phase==='won',id=game.level.id;
 const retry=()=>enterLevel(id);
 const next=()=>chooseLevel(id+1,resultPanel);
 const map=()=>{engine.audio.scene('menu');mapPanel(resultPanel)};
 screen('result',win?(id===Campaign.levels.length?'五十关全胜！':'守卫成功！'):'花园失守',()=>{
  const stats=metrics([['击退僵灵',game.kills+' / '+game.total],['收集阳光',game.harvest],['守卫时间',clockText(game.time)]]);
  let main='';
  if(win&&id<Campaign.levels.length)main=btn(access(id+1)==='quiz'?'答题开启下一关':'下一关',next,'primary');
  if(!win&&!game.revived)main=btn('答题复活',()=>quiz({source:'revive',back:resultPanel}),'primary');
  const message=win?(id===Campaign.levels.length?'花园重归宁静，来挑战三星吧！':access(id+1)==='quiz'?'开启下一关，'+GameSettingsCampaign.gateText(id+1)+'。':'四波僵灵已全部击退！'):
    game.revived?'本局复活机会已用完。':'答对 1 题可清除左侧三列敌人，补齐推车并获得 150 阳光。';
  const rewards=win?prizeBlock():'';
  return `<div class="result-summary">
    <div class="result-overview center"><b>第 ${id} 关 · ${game.level.name}</b>
     ${win?`<div class="starline">${'★'.repeat(game.stars)}${'☆'.repeat(3-game.stars)}</div>`:''}
     <p>${message}</p>
     ${stats}
     ${game.answered?`<p>本局答对 ${game.right} / ${game.answered} 题</p>`:''}
    </div>
    ${rewards?`<div class="result-rewards">${rewards}</div>`:''}
   </div>
    <div class="result-actions">
     ${foot(btn('冒险地图',map),btn('再试一次',retry,main?'':'primary'),main)}
     ${foot(btn('主菜单',returnHome),btn('花园图鉴',()=>atlas(resultPanel)),btn('学习园地',()=>school(resultPanel),'secondary'))}
    </div>`;
 },null,win?0:3);
}
function pausePanel(){
 if(game.versus)return game.versus.pause();
 checkpoint();
 screen('pause','已暂停',()=>`
  <p class="center">第 ${game.level.id} 关 · ${game.level.name}　${game.phase==='ready'?'备战中':'第 '+game.wave+' 波'}</p>
  ${metrics([['守卫时间',clockText(game.time)],['剩余推车',game.carts.filter(a=>a.state==='parked').length],['已击退',game.kills]])}
  <div class="pause-actions">
  ${foot(btn('冒险地图',()=>mapPanel(pausePanel)),btn('学习园地',()=>school(pausePanel)),btn('花园指南',()=>helpPanel(pausePanel)))}
  ${foot(btn('主菜单',returnHome),btn('设置',()=>settings(pausePanel)))}
  ${foot(btn('花园图鉴',()=>atlas(pausePanel)),btn('重新开始',()=>enterLevel(game.level.id)),btn('继续游戏',closePanel,'primary'))}</div>`,closePanel,3);
}
function helpPanel(back=closePanel){
 const guide=[
  ['收集与种植','点击阳光收集，每颗 +25。先选植物，再点击草坪。开战前可以慢慢布阵。'],
  ['守好五路','向日葵每 12 秒产光。每行配上弓手，坚果放前排。选铲除后，用跟随鼠标的铲尖点植物，返还半价。推车每行救场一次。'],
  ['植物技能','点技能或按 S，次数为零也能答题。可继续攒次数，或选择植物蓄力 0.8 秒。生效扣 1 次，冷却 2 秒。'],
  ['取消与中断','待选时点空地取消。再点技能、右键或 Esc 可取消待选或主动蓄力。植物倒下、被铲除或战斗结束会打断蓄力。取消、中断或落空不扣机会。'],
  ['自动技能','每株每隔 8–12 秒有 25% 概率自动蓄力，不扣机会。樱桃在引爆前判定一次，蓄力时延后爆炸。手动选中正在自动蓄力的植物会改为主动并重新计时。'],
  ['应急火力','寒冰减速，樱桃对九格造成 900 伤害。星芒兰可穿透同排 3 个敌人，铃露草每 3 秒为九格补 60 生命。'],
  ['出战与图鉴','每关带 1–7 种植物。初始草坪只保留已选种类。点敌人头像或图鉴卡片，查看技能和对策。'],
  ['首领预警','每关第 3 波会有小首领。每张地图末关的第 4 波还有最终首领，选卡时可查看出现行。'],
  ['双人擂台战','两人共用一台设备和本机图鉴。轮流守关各守一次第 1 关，依次比较守关结果、击退数、余车和时间。同屏双线各守一线，先漏 3 只就输。攻防互换每人各攻、守一局，比两局总分。三种玩法都保留冒险进度。'],
  ['多人防御战','通关第 1 关后，选已点亮的首领和难度，2–4 人各选最多 3 株植物。答对命中后换下一株。点自己区的技能再点场上植物，可治疗队友并打击首领。答对充能，连对 3 题触发星爆，5 题触发雷光。'],
  ['收集植物','初始五株。首次守住每关获得指定植物，每张地图的首领关必得一株隐藏植物，共十株。重玩可提高星级。'],
  ['技能自动弹题','可设置自动弹题间隔，也可仅手动答题。按有僵灵的战斗时间计时，答题时暂停。技能和必杀共用答题冷却，答错或跳过等 5 秒，领到次数等 2 秒。'],
  ['答题必杀','点必杀或按 Q 答题。攒够后手动释放，全场伤害 900，减速 6 秒，冷却 25 秒。技能与必杀分开累计，各最多 99 次。'],
  ['复活与解锁','失守后可答题复活一次。通关后答题开启下一关。技能、必杀和过关所需题数可在设置中分别选择。年级和科目在学习园地选择。']
 ];
 screen('help','花园指南',()=>`<div class="guide">${guide.map(([a,b])=>`<div class="entry"><b>${a}</b>${b}</div>`).join('')}</div>
 ${hint('1–7 选卡，8 铲除，A 收集，方向键定位，回车种植，Esc 取消，空格开始或暂停。I 图鉴，S 植物技能，Q 必杀，B 学习，L 选关，F 倍速，M 声音。在暂停或结算时按 R 重新开始。')}
 ${foot(btn('知道了',back,'primary'))}`,back,6);
}
