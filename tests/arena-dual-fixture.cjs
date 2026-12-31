'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const hash=text=>require('node:crypto').createHash('sha256').update(text).digest('hex');
const root=path.resolve(__dirname,'..');
const file=process.env.ARENA_DUAL_PAGE||path.join(root,'萌芽保卫战.html');
const read=name=>fs.readFileSync(path.join(root,'src',name),'utf8').replaceAll('\r\n','\n');
const base=fs.readFileSync(file,'utf8');
const integrated=base.includes('const ArenaDual=');
const out=browser=>path.join(root,'.build','arena-dual',integrated?'integrated':'local',hash(base).slice(0,12),browser);
function probe(){
 const events=[],play=engine.audio.play,paint=engine.paint;
 engine.audio.play=name=>{if(panel==='arena-dual')events.push(name);play(name)};
 let battle,hold=false,measure=null,update=0;
 const create=ArenaDualModel.create;
 ArenaDualModel.create=(...args)=>{
  battle=create(...args);
  const tick=battle.tick;
  battle.tick=()=>{if(!hold)tick()};
  return battle;
 };
 const advance=engine.advance;
 engine.advance=(...args)=>{
  if(!measure||panel!=='arena-dual')return advance(...args);
  const start=performance.now(),value=advance(...args);
  update=performance.now()-start;
  return value;
 };
 engine.paint=(key,state)=>{
  const start=performance.now();
  paint(key,state);
  if(key!=='arena-dual'||!measure)return;
  const end=performance.now();
  measure({start,end,update,lanes:state.lanes});
 };
 function advanceFrames(n){
  const was=hold;
  hold=false;
  for(let i=0;i<n&&battle.phase==='play';i++)battle.tick();
  hold=was;
  if(battle.phase==='play')engine.paint('arena-dual',battle);
 }
 window.dualTest={
  unlock(){profile.cards.push(...seeds.filter(s=>!hasPlant(s.id)).map(s=>s.id))},
  open(){ArenaDual.open()},
  finish(){advanceFrames(60*360)},
  advance:advanceFrames,events,
  get match(){return battle},get panel(){return panel},
  get save(){return localStorage.getItem(Profile.key)},
  get slot(){return profile.slot},
  get muted(){return muted},
  mute(){profile.muted=true;applyAudioSettings()},
  saveAdventure(){
   inGarden=true;closePanel();reset(1,profile.deck);resize();
   act('card0');
   act('tile',{x:midX(3)-(vertical?224:0),y:midY(2)+fieldY()});
   start();
   for(let i=0;i<120;i++)tick(1/60);
   returnHome();
  },
  hold(value){hold=value},
  measure(fn){measure=fn},
  state(){
   return {panel,time:battle?.time,phase:battle?.phase,wave:battle?.wave,result:battle?.result,
    lanes:battle?.lanes.map(l=>({gold:l.gold,hp:l.hp,deck:l.deck,cd:l.cd,leaks:l.leaks,kills:l.kills,pick:l.pick,
     skillCd:l.skillCd,plants:l.plants.map(p=>p&&({id:p.t,hp:p.hp,pose:p.track.pose(0,p.t,false)})),
     foes:l.foes,shots:l.shots.length,fx:l.fx.length}))};
  }
 };
}
function mount(){
 let html=base;
 function replace(anchor,body){
  assert.equal(html.split(anchor).length,2,'入口缺失或重复 '+anchor);
  html=html.replace(anchor,()=>body);
 }
 const game='function applyAudioSettings()';
 if(!integrated){
  assert.notEqual(process.env.ARENA_DUAL_REQUIRE_INTEGRATED,'1','成品缺少双线模块，禁止回退到测试接线');
  const css='</style>\n</head>';
  replace(css,read('arena-dual-screen.css')+'\n'+css);
  replace(game,['model','audio','view','screen'].map(name=>read('arena-dual-'+name+'.js')).join('\n')+'\n'+game);
  replace('()=>PlantPickDuel.open()', '()=>ArenaDual.open()');
 }
 const fixture=hash(html);
 replace(game,'('+probe.toString()+')();\n'+game);
 return {html,meta:{source:hash(base),fixture,integrated,probe:hash(html)}};
}
module.exports={mount,out};

