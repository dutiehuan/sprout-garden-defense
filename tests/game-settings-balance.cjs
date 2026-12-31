'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const Difficulty=require('../src/game-settings-difficulty.js');
const {preview}=require('./game-settings-fixture.cjs');

// Run the same classic scripts as the campaign, isolated from the DOM and audio.
// Use the real lineup adapter and wave hook. An all-spawn monkey patch could
// hide a missing hook or a double scale between the initial and later waves.
function laboratory(){
 const code=['engine','canvas','roster','levels','game-settings-core','game-settings-difficulty',
  'game-settings-rules','game-settings-campaign','abilities','units','battle'].map(name=>{
   const src=fs.readFileSync(path.resolve(__dirname,'../src/'+name+'.js'),'utf8').replaceAll('\r\n','\n');
   return name==='battle'&&!src.includes('GameSettingsCampaign.spawnFoe')?preview(name,src):src;
  }).join('\n');
 const el={getContext:()=>({})};
 const create=vm.compileFunction(`'use strict';
${code}
 function showResult(){} function sound(){} function musicScene(){} function checkpoint(){}
 function begin(id,mode,seed){
  Math.random=seeded(seed);
  reset(id);
  GameSettingsCampaign.prepare({difficulty:mode,frequency:0});
  start();
  return game;
 }
 return {begin,Campaign,foeStats,seeds,midX,midY,collect,gardenInput,tick,cast,canCast,
  waveStep,hurt,ask:GameSettingsRules.ask};
 `,['document','Math','module']);
 return create({getElementById:()=>el,createElement:()=>el},Object.create(Math));
}

// A fixed opening covers unguarded lanes, then develops economy, ice and
// front-line defences. Use starter cards only, paying all costs and cooldowns.
const opening=[
 [1,4,1],[1,1,1],[0,0,0],[0,2,0],[0,4,0],
 // The starting shield already occupies column 4 in row 2.
 ...[0,4,1,3,2].map(r=>[2,r,3]),...[2,0,4,1,3].map(r=>[1,r,r===2?2:4]),
 ...[0,4,1,3,2].map(r=>[3,r,6]),...[1,2,3,0,4].map(r=>[1,r,5])
];
function play(api,id,mode,allowUltimate,seed=2701+id){
 const g=api.begin(id,mode,seed);
 let next=0,spent=0,earned=0;
 function plant(t,row,col){
  if(col===undefined||g.cd[t]>0||g.gold<api.seeds[t].cost)return false;
  const before=g.gold;
  api.gardenInput('card'+t);
  api.gardenInput('tile',{x:api.midX(col),y:api.midY(row)});
  assert.equal(g.gold,before-api.seeds[t].cost);
  return true;
 }
 function defend(){
  for(const drop of [...g.drops])api.collect(drop);
  if(next<opening.length){
   if(plant(...opening[next]))next++;
  }else{
   const threat=g.foes.filter(e=>e.x<api.midX(6)).sort((a,b)=>a.x-b.x)[0];
   if(threat){
    const row=threat.row;
    const free=c=>!g.plants.some(p=>p.row===row&&p.col===c);
    const bomb=[6,5,4,3,2,1,0].find(c=>free(c)&&Math.abs(api.midX(c)-threat.x)<140);
    const cover=[1,2,3,4,5].find(c=>free(c)&&api.midX(c)<threat.x);
    if(!(threat.hp>110&&plant(4,row,bomb)))plant(1,row,cover);
   }
  }
  // Assume perfect manual quizzes at 30 and 60 s, with the normal earn and
  // cast cooldowns. As in the game, answering takes no simulation time.
  if(allowUltimate&&earned<2&&g.time>=30*(earned+1)){
   for(let i=1;i<=g.rules.config.ultimateNeed;i++){
    const answer=api.ask(g,'ultimate');
    assert.ok(answer);
    assert.equal(answer(true).earned,i===g.rules.config.ultimateNeed);
   }
   earned++;
  }
  if(g.foes.length>=6&&api.canCast()&&api.cast())spent++;
 }
 for(let frame=0;frame<360*60&&g.phase==='play';frame++){
  if(frame%30===0)defend();
  api.tick(1/60);
 }
 assert.ok(g.phase==='won'||g.phase==='lost','战斗超时 '+id+' / '+mode);
 if(g.phase==='won')assert.equal(g.kills,g.total);
 assert.equal(g.casts,earned-spent);
 return {id,win:g.phase==='won',carts:g.used,spent,seconds:g.time};
}

function simulate(seeds=[2701,8173,61001]){
 const api=laboratory(),reports=[];
 for(const allowUltimate of [false,true]){
  for(const mode of Object.keys(Difficulty.presets)){
   const trials=seeds.map(seed=>api.Campaign.levels.map(({id})=>play(api,id,mode,allowUltimate,seed+id)));
   const runs=trials.flat();
   const lost=runs.filter(r=>!r.win);
   const result={mode,allowUltimate,total:runs.length,wins:runs.length-lost.length,
    openingWins:runs.filter(r=>r.win&&r.id<=5).length,
    winsBySeed:trials.map(test=>test.filter(r=>r.win).length),
    neverWon:api.Campaign.levels.map(l=>l.id).filter(id=>!runs.some(r=>r.id===id&&r.win)),
    perfect:runs.filter(r=>r.win&&!r.carts).length,
    carts:runs.reduce((sum,r)=>sum+r.carts,0),casts:runs.reduce((sum,r)=>sum+r.spent,0)};
   reports.push(result);
   if(require.main===module)console.log(JSON.stringify(result));
  }
 }
 return reports;
}
if(require.main===module)simulate();
module.exports={laboratory,play,simulate};
