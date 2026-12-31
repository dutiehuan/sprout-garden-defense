'use strict';
// Keep the actual release page read-only. Once integrated, exercise the
// shipped entry and routing directly, with only the observation API injected.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const root=path.resolve(__dirname,'..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
const base=read('萌芽保卫战.html'),marker='function applyAudioSettings()';
const digest=s=>createHash('sha256').update(s).digest('hex');
const js=['plant-pick','plant-pick-motion','plant-pick-panel','plant-pick-duel'];
const css=['plant-pick','plant-pick-duel'];
function mount(inject){
 let html=base;
 const integrated=base.includes('function pickVersusPlants(');
 function replace(anchor,text){
  assert.equal(html.split(anchor).length,2,'接入锚点不唯一或不存在 '+anchor);
  html=html.replace(anchor,()=>text);
 }
 if(!integrated){
  assert.notEqual(process.env.PLANT_PICK_REQUIRE_INTEGRATED,'1','Plant pick missing from built game');
  // These are all the shared entry points needed by the local duel host.
  const coop="'多人防御战',()=>peopleBossPicker(),'people wide','选择图鉴首领 · 2–4 人合作')}";
  replace(coop,"'多人防御战',()=>peopleBossPicker(),'people','2–4 人合作')}\n"+
   "  ${item('M4 4L20 20M20 4L4 20M3 14L10 21M21 14L14 21','双人擂台战',()=>PlantPickDuel.open(),'plant-duel','双人轮流守关')}");
  for(const [anchor,hook] of [
   ['function act(id,p=pointer){\nif(panel)return;','if(game.versus?.action(id))return;'],
   ['function pausePanel(){','if(game.versus)return game.versus.pause();'],
   ['function showResult(win){','if(game.versus)return game.versus.finish(win);'],
   ['function checkpoint(){','if(game.versus)return game.versus.checkpoint();']
  ])replace(anchor,anchor+'\n '+hook);
  const styleEnd='</style>\n</head>';
  replace(styleEnd,css.map(name=>read('src/'+name+'.css')).join('\n')+'\n'+styleEnd);
  replace(marker,js.map(name=>read('src/'+name+'.js')).join('\n')+'\n'+marker);
 }
 const fixture=digest(html);
 replace(marker,'('+inject.toString()+')();\n'+marker);
 return {html,meta:{integrated,source:digest(base),fixture,probe:digest(html)}};
}
const out=browser=>path.join(require('./integration-dir.cjs'),'plant-pick',browser);
module.exports={mount,out};
