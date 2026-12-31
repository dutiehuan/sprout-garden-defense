'use strict';
// Read-only integration rehearsal. The same replacements drive the live-source
// browser fixture and the integration plan. Never write a host or HTML file.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
const read=name=>fs.readFileSync(path.join(root,name),'utf8').replaceAll('\r\n','\n');
const js=['core','difficulty','rules','panel','campaign'];
const css=['panel','campaign'];
const scripts=js.map(n=>'game-settings-'+n),styles=css.map(n=>'game-settings-'+n+'.css');
const buildHooks=[
 ["'questions','profile'",["questions",...scripts,"profile"].map(n=>"'"+n+"'").join(',')],
 ["src('people-defense-pick.css')",
  ['people-defense-pick.css',...styles].map(n=>"src('"+n+"')").join("+'\\n'+")]
];
const hooks={
 menu:[
  ['<div class="sheet audio-settings">','${GameSettingsPanel.entry(redraw)}\n <div class="sheet audio-settings">'],
  ['![0,1].includes(s.ticket)','(!s.rules&&![0,1].includes(s.ticket))'],
  ['let manualAllowed=game.ticket===1&&!game.skillCd;',
   "if(typeof GameSettingsRules!=='undefined')GameSettingsRules.restore(game,s);\n  let manualAllowed=game.ticket>0&&!game.skillCd;"]
 ],
 profile:[
  ['function save(){',"const rules=typeof GameSettingsRules==='undefined'?null:GameSettingsRules;\n  if(rules)profile.nextGate=rules.gateFor(open,best,raw?.nextGate);\n  function save(){"],
  ["if(kind==='level'&&access(id)==='quiz')profile.open=id;",
   "if(kind==='level'&&access(id)==='quiz'){\n    if(rules&&rules.gateLeft(profile,id)!==0)return false;\n    profile.open=id;profile.nextGate=null;\n   }"],
  ['cards.push(...battle.prizes);','cards.push(...battle.prizes);\n   rules?.onVictory(profile,battle);']
 ],
 collection:[
  ['function lineup(id,back=null,editing=false){','function lineup(id,back=null,editing=false){\n const config=GameSettingsCampaign.lineupConfig(editing);'],
  ['初始阳光 ${level.gold}','初始阳光 ${GameSettingsDifficulty.startingGold(level.gold,config.difficulty)}'],
  ['可随机触发。点技能再点植物，0.8 秒后生效。','可随机触发。主动释放时点技能，答题攒次数，再选择植物蓄力 0.8 秒。'],
  ['reset(id,deck);','reset(id,deck);GameSettingsCampaign.prepare(config);']
 ],
 battle:[
  ['game.pick=null;game.ticket=1;tipLeft=0;','game.pick=null;tipLeft=0;\n if(game.rules)checkpoint();else game.ticket=1;'],
  ['spawn(n.row,n.type);','if(game.rules)GameSettingsCampaign.spawnFoe(n.row,n.type);else spawn(n.row,n.type);'],
  ['function randomQuestionStep(dt){','function randomQuestionStep(dt){\n if(game.rules)return GameSettingsCampaign.step(dt);'],
  ['if(ticket&&!game.ticket&&','if(ticket>game.ticket&&']
 ],
 abilities:[
  ['manual&&game.ticket!==1','manual&&!(game.ticket>0)'],
  ['if(manual){game.ticket=0;','if(manual){game.ticket--;']
 ],
 'skill-panel':[
  ["note('开始迎战后，点技能再点一株植物')","note(game.rules?'开始迎战后，点技能答题攒次数':'开始迎战后，点技能再点一株植物')"],
  ['if(cancelSkill())return;', "if(cancelSkill())return;\n if(game.rules)return GameSettingsCampaign.open('skill');"]
 ],
 quiz:[
  // Keep grading, mistakes, logging and save ordering in the host. The
  // adventure rule owns only rewards, feedback, and what follows the answer.
  ['const {source,kind,id,back,round}=task;','const {source,kind,id,back,round,rule}=task;'],
  ["screen('quiz',sourceNames[source]", "screen('quiz',rule&&source==='random'?'技能答题':sourceNames[source]"],
  ['<div class="quiz-stage">','<div class="quiz-stage"${rule?\' data-gs-quiz\':\'\'}>'],
  ["if(inGarden){game.answered++;","if(inGarden&&source!=='unlock'){game.answered++;"],
  ["if(correct&&source==='unlock')reward(kind,id);\n   if(correct&&source==='random')game.ticket=1;",
   "if(rule)rule.answer(correct);\n   else if(correct&&source==='unlock')reward(kind,id);\n   else if(correct&&source==='random')game.ticket=1;"],
  ['function finish(){','function finish(){\n  if(rule)return rule.finish();'],
  ['const info=source===','const info=rule?rule.info:source==='],
  ['const exit=done&&','const exit=!rule&&done&&'],
  ['const action=grading?', 'const action=rule?rule.action:grading?'],
  ["correct?(source==='unlock'?", "correct?(rule?rule.heading:source==='unlock'?"],
  ["foot(!correct&&!grading?btn('返回',back):'',btn(action,finish", "foot(rule?(rule.leave?btn(rule.leave,rule.alternate||back):''):!correct&&!grading?btn('返回',back):'',btn(action,finish"],
  ['function askUltimate(){', "function askUltimate(){\n if(game.rules)return game.phase==='play'?GameSettingsCampaign.open('ultimate'):note('开战后点必杀，答题攒次数');"]
 ],
 panels:[
  ["quiz({source:'unlock',kind:'level',id,back});",'GameSettingsCampaign.unlock(id,back);'],
  ["'四波僵灵已全部击退！'", "access(id+1)==='quiz'?'开启下一关，'+GameSettingsCampaign.gateText(id+1)+'。':'四波僵灵已全部击退！'"],
  ["['随机答题',","['技能自动弹题',"],
  ['开战时有 1 次机会。先点“技能”或按 S，再点一株植物，蓄力 0.8 秒后释放。生效后冷却 2 秒，答对随机题可补充 1 次机会。',
   '点技能或按 S，次数为零也能答题。可继续攒次数，或选择植物蓄力 0.8 秒。生效扣 1 次，冷却 2 秒。'],
  ['战斗中会在不同时间随机出现题目。答对可获得一次植物主动技能机会，答题时战斗暂停。',
   '可设置自动弹题间隔，也可仅手动答题。按有僵灵的战斗时间计时，答题时暂停。技能和必杀共用答题冷却，答错或跳过等 5 秒，领到次数等 2 秒。'],
  ['开战后答对 1 题，对全场造成 900 伤害并减速。每局 2 次，冷却 25 秒。答题中战斗暂停。',
   '点必杀或按 Q 答题。攒够后手动释放，全场伤害 900，减速 6 秒，冷却 25 秒。技能与必杀分开累计，各最多 99 次。'],
  ['通关后答对 1 题开启下一关。','通关后答题开启下一关。技能、必杀和过关所需题数可在设置中分别选择。']
 ],
 world:[
  ["access(m.first)==='quiz'?'答题驱雾'", "access(m.first)==='quiz'?GameSettingsCampaign.gateText(m.first)"],
  ["next.id===next.map.first?'答题驱雾':'答题开启第 '+next.id+' 关'", "next.id===next.map.first?'驱雾 · '+GameSettingsCampaign.gateText(next.id):'答题开启第 '+next.id+' 关'"],
  ['const {open,available}=profile;','const {open,available}=profile,gateRight=profile.nextGate?.right;'],
  ['profile.open!==open||profile.available!==available','profile.open!==open||profile.available!==available||profile.nextGate?.right!==gateRight'],
  ["state==='quiz'?'答题解锁':state==='locked'", "state==='quiz'?GameSettingsCampaign.gateText(l.id):state==='locked'"],
  ["state==='quiz'?'答题解锁':l.name", "state==='quiz'?status:l.name"]
 ],
 hud:[
  ["game.skillCd>0?'冷却 '", "game.rules?GameSettingsCampaign.hudText('skill'):game.skillCd>0?'冷却 '"],
  ["const waiting=!map&&!school&&(!game.casts||game.charge>0);",
   "const waiting=!map&&!school&&(game.rules?game.phase!=='play'||(!game.casts&&game.rules.retry>0):!game.casts||game.charge>0);"],
  ["!game.casts?'必杀已用完'", "game.rules?(game.phase==='play'?GameSettingsCampaign.hudText('ultimate'):'必杀'):!game.casts?'必杀已用完'"]
 ],
 game:[
  ["view.addEventListener('pointerdown',e=>{",
   "view.addEventListener('touchstart',GameSettingsCampaign.guardTouch,{passive:false});\nview.addEventListener('pointerdown',e=>{"],
  ["if(game.aiming||game.pick===SHOVEL&&cellAt(m.x,m.y))return 'tile';",
   "if(game.rules&&!drop&&!cellAt(m.x,m.y)){\n  const hit=GameSettingsCampaign.touch(p);if(hit)return hit;\n }\n if(game.aiming||game.pick===SHOVEL&&cellAt(m.x,m.y))return 'tile';"]
 ]
};

function once(code,before,after,where){
 const i=code.indexOf(before);
 assert.ok(i>=0&&code.indexOf(before,i+1)<0,where+' 接点缺失或不唯一 '+before.slice(0,50));
 return code.slice(0,i)+after+code.slice(i+before.length);
}
function preview(name,code){
 for(const [before,after] of name==='build'?buildHooks:hooks[name])code=once(code,before,after,name);
 return code;
}
function integrationPlan(){
 // Fail before returning any edits if a route has moved, was already applied,
 // or is ambiguous. Keep original line endings for the integration session.
 return [...Object.keys(hooks),'build'].map(name=>{
  const file=name==='build'?'scripts/build.cjs':'src/'+name+'.js';
  const before=fs.readFileSync(path.join(root,file),'utf8');
  assert.ok(!before.includes('GameSettingsCampaign.')&&!before.includes('GameSettingsRules.')&&
   !before.includes("'game-settings-core'")&&!before.includes('GameSettingsPanel.entry('),file+' 已接入或部分接入');
  const after=preview(name,before.replaceAll('\r\n','\n'));
  return {file,before,after:before.includes('\r\n')?after.replaceAll('\n','\r\n'):after};
 });
}
function sources(integrated){
 const plan=integrated?[]:integrationPlan();
 const changes=new Map(plan.map(({file,after})=>[file,after.replaceAll('\r\n','\n')]));
 const file=name=>changes.get(name)??read(name);
 // Only read the production lists. Do not execute the builder, emit an
 // artifact or depend on stale question-bank code in the 3.8.0 release.
 const build=file('scripts/build.cjs');
 const list=build.match(/const js=\[([\s\S]+?)\]\.map\(bundleModule\)/);
 assert.ok(list,'构建脚本顺序标记缺失');
 const order=[...list[1].matchAll(/'([\w-]+)'/g)].map(m=>m[1]);
 const sheets=[...build.matchAll(/src\('([\w-]+\.css)'\)/g)].map(m=>m[1]);
 for(const name of [...Object.keys(hooks),...scripts])assert.equal(order.filter(x=>x===name).length,1,name);
 for(const name of styles)assert.equal(sheets.filter(x=>x===name).length,1,name);
 const sequence=['questions',...scripts,'profile'];
 for(let i=1;i<sequence.length;i++)assert.ok(order.indexOf(sequence[i-1])<order.indexOf(sequence[i]),sequence[i]);
 return {order,sheets,modules:order.map(n=>file('src/'+n+'.js')),css:sheets.map(n=>file('src/'+n)).join('\n')};
}
function mount(probe){
 let html=read('萌芽保卫战.html');
 const integrated=html.includes('const GameSettingsCampaign=');
 if(!integrated)assert.notEqual(process.env.GAME_SETTINGS_REQUIRE_INTEGRATED,'1','发布页尚未接入冒险设置');
 const tree=sources(integrated);
 if(integrated){
  // A stale build must not mask missing source updates after integration.
  for(const name of [...Object.keys(hooks),...scripts]){
   const code=tree.modules[tree.order.indexOf(name)];
   const compact=code.replace(/^[ \t]*(?:\/\/[^\n]*)?/gm,'');
   assert.ok(html.includes(code)||html.includes(compact),'发布页脚本落后于源码 '+name);
  }
  assert.ok(html.includes(tree.css),'发布页样式落后于源码');
 }else{
  const start="const gardenRenderer=await loadGardenRenderer(document.getElementById('game'));";
  const i=html.indexOf(start)+start.length,j=html.indexOf('},{once:true});\n</script>',i);
  const a=html.indexOf('<style>')+7,b=html.indexOf('</style>\n</head>',a);
  assert.ok(a>6&&a<b&&b<i&&i<j&&i>=start.length,'页面外壳标记缺失');
  html=html.slice(0,a)+tree.css+html.slice(b,i)+'\n'+tree.modules.join('\n')+'\n'+html.slice(j);
 }
 const boot='reset(profile.last,profile.deck);';
 html=once(html,boot,'('+probe.toString()+')();\n'+boot,'probe');
 return {html,integrated};
}
module.exports={mount,preview,hooks,buildHooks,integrationPlan,sources};
