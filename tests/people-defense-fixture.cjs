'use strict';
// Mirror the integration hooks in memory. No package, source page, screenshot or
// user save is written by this fixture. Fail on a moved anchor or partial merge.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {wireBattle}=require('./people-defense-balance.cjs');
const root=path.resolve(__dirname,'..');
const read=file=>fs.readFileSync(path.resolve(root,file),'utf8').replaceAll('\r\n','\n');
const js=name=>read('src/'+name+'.js');
const marker='function applyAudioSettings()';
function mount({clock=false}={}){
 let html=read(process.env.PEOPLE_DEFENSE_HTML||'萌芽保卫战.html');
 function swap(before,after){
  assert.equal(html.split(before).length,2,'接线位置不唯一 '+before);
  html=html.replace(before,()=>after);
 }
 // Opt in only for this lane's pre-integration runs against the 3.8.0 page.
 // Never let a packaged-page check silently pick up local changes.
 const healthSource=process.env.PEOPLE_DEFENSE_BOSS_HP_SOURCE==='1';
 const integrated=html.includes('const PeopleDefenseRound=');
 if(healthSource){
  assert.notEqual(process.env.PEOPLE_DEFENSE_REQUIRE_INTEGRATED,'1','成品验证禁止补线');
  assert.ok(integrated,'需使用已包含合作选卡的 3.8.0 基线');
  function replaceSection(from,to,content){
   const start=html.indexOf(from),end=html.indexOf(to,start);
   assert.ok(start>=0&&end>start&&start===html.lastIndexOf(from)&&end===html.lastIndexOf(to),'基线区段变化 '+from);
   html=html.slice(0,start)+content+'\n'+html.slice(end);
  }
  replaceSection('const PeopleDefenseDifficulty=',marker,
   ['people-defense-difficulty','people-defense-draft','people-defense-round','people-defense-pick'].map(js).join('\n'));
  replaceSection('/* Inside the existing modal,','</style>\n</head>',read('src/people-defense-pick.css'));
  swap('PeopleDefenseDifficulty.options(base,lineup.difficulty)',
   'PeopleDefenseDifficulty.options(base,lineup.difficulty,lineup.bossHealth)');
 }
 if(!integrated){
  assert.notEqual(process.env.PEOPLE_DEFENSE_REQUIRE_INTEGRATED,'1','成品尚未接入多人选卡');
  html=wireBattle(html);
  swap('peopleDefensePanel(home,count);','peopleDefensePick({count,id:selected});');
  swap("start.disabled?'尚未解锁':'迎战 '+foeStats[selected].name","start.disabled?'尚未解锁':'下一步 · 选植物'");
  swap("count+' 人合作 · 首领生命 '","count+' 人合作 · 基础生命 '");
  swap('session={fullscreen:false},id=profile.arenaBoss){','session={fullscreen:false},id=profile.arenaBoss,lineup){');
  swap('const opponent=foeStats[id];',
   'if(!PeopleDefenseDraft.create({count}).valid(lineup))return peopleDefensePick({count,id,back,session});\n  const opponent=foeStats[id];');
  const base='{bossName:opponent.name,bossHp:peopleBossHP(opponent,count),playerHp:180,playerCount:count,questions}';
  swap('PeopleDefenseBattle.create('+base+')','PeopleDefenseBattle.create(PeopleDefenseDifficulty.options('+base+',lineup.difficulty))');
  swap('peoplePlantMotion(root,peopleEffects(root,zones))','PeopleDefenseRound.mount(root,lineup,peopleEffects(root,zones))');
  swap('function restart(n){dispose();peopleDefensePanel(back,n,session,id)}',
   "function restart(n){dispose();page.classList.remove('pd-active');peopleDefensePick({count:n,id,back,session,difficulty:lineup.difficulty})}");
  swap('const id=ids?.[i]??Number(button.dataset.seed','let id=ids?.[i]??Number(button.dataset.seed');
  const extent="const shape=seeds[id].shape;\nconst extent=shape==='herb'?184:shape==='pearl'?172:arenaLids[id]?137:154;";
  swap(extent,'');
  swap('function drawSeat(ctx,size,pose,fall){','function drawSeat(ctx,size,pose,fall){\n'+extent);
  swap("const down=button.classList.contains('pa-down');",
   "if(button.dataset.seed!==undefined){id=Number(button.dataset.seed);canvas.dataset.seed=id}\nconst down=button.classList.contains('pa-down');");
  swap("'plant:'+voices[plants[i].dataset.art]","'plant:'+(plants[i].dataset.seed??voices[plants[i].dataset.art])");
  const styles='</style>\n</head>';
  swap(styles,read('src/people-defense-pick.css')+'\n'+styles);
  const modules=['people-defense-difficulty','people-defense-draft','people-defense-round','people-defense-pick'];
  if(!html.includes('const GameSettings=')&&fs.existsSync(path.join(root,'src/game-settings-core.js')))
   modules.unshift('game-settings-core');
  swap(marker,modules.map(js).join('\n')+'\n'+marker);
 }
 for(const anchor of ['PeopleDefenseRound.mount(','peopleDefensePick({','[data-panel=people-defense-pick]','options.attackPeriod','options.scaleAttack'])
  assert.ok(html.includes(anchor),'接入不完整 '+anchor);
 // Observe the real clock, questions and dispatch path without replacing any rules.
 swap('const initial=battle.start();','const initial=battle.start();window.pdGame=battle;');
 swap(marker,'window.pdLab={profile,foeStats,seeds,canDefendBoss,hasPlant,get panel(){return panel}};\n'+marker);
 if(clock){
  // Drive only the arena frames. The picker, layout, input, model, FX, and
  // dispatch code run normally. No writes to live combat or campaign state.
  const frame="frameId=engine.next('arena',animate);";
  assert.equal(html.split(frame).length,4,'多人战斗时钟接线有变化');
  html=html.replaceAll(frame,'nextArenaFrame=animate;');
  // Optional deterministic RNG for reproducing a lethal boss volley. This
  // leaves the campaign, question generation and visual randomness alone.
  swap('const rng=options.random||Math.random;',
   'const rng=options.random||window.pdLab.random||Math.random;');
  swap('window.pdGame=battle;',`window.pdGame=battle;window.pdSounds.length=0;
    let arenaStamp=1000,nextArenaFrame;
    window.pdStep=ms=>{
     if(!Number.isFinite(ms)||ms<0)throw RangeError('invalid time');
     while(ms>0&&nextArenaFrame){
      const step=Math.min(100,ms),run=nextArenaFrame;
      nextArenaFrame=null;
      run(arenaStamp+=step);
      ms-=step;
     }
     return battle.getState();
    };`);
  swap('return battle;\n}', 'animate(arenaStamp);return battle;\n}');
  swap('function sound(name){','window.pdSounds=[];function sound(name){window.pdSounds.push(name);');
 }
 return {html,integrated:integrated&&!healthSource};
}

async function launch(name){
 assert.ok(['chromium','webkit'].includes(name));
 const cache=path.join(root,'.build/webkit-check');
 if(fs.existsSync(path.join(cache,'browsers')))process.env.PLAYWRIGHT_BROWSERS_PATH||=path.join(cache,'browsers');
 const playwright=require(require.resolve('playwright',{paths:[cache,root]}));
 return playwright[name].launch(name==='chromium'?{channel:'msedge'}:{});
}
const bound=new WeakMap(),fixtures=new Map();
async function openPicker(page,count,{full=false,level,progress,clock=false}={}){
 if(!bound.has(page)){
  bound.set(page,clock);
  if(!fixtures.has(clock))fixtures.set(clock,mount({clock}));
  const fixture=fixtures.get(clock);
  await page.route('**/*',route=>route.request().url()==='http://garden.test/'?
   route.fulfill({contentType:'text/html; charset=utf-8',body:fixture.html}):route.abort());
  await page.goto('http://garden.test/');
 }
 assert.equal(bound.get(page),clock,'切换测试时钟需使用新页面');
 await page.evaluate(({full,level,progress})=>{
  localStorage.clear();
  localStorage.setItem('sprout.garden.v2',JSON.stringify(progress??{edition:4,open:full?50:2,best:Array(full?50:1).fill(3)}));
  if(level)localStorage.setItem('sprout.garden.settings.v1',JSON.stringify({difficulty:level}));
 },{full,level,progress});
 await page.reload();
 await enter(page,count);
}
async function enter(page,count){
 await page.locator('.menu-item.people').tap();
 await page.locator('[data-seats="'+count+'"]').tap();
 await page.locator('[data-start-boss]').tap();
 await page.locator('#sheet[data-panel=people-defense-pick] [data-pd-card]').first().waitFor();
}
module.exports={launch,openPicker,mount,enter};
