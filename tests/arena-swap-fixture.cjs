'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const root=path.resolve(__dirname,'..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8').replaceAll('\r\n','\n');
const js=name=>read('src/'+name+'.js');
const source=['engine','canvas','roster','levels','abilities','units','battle','study','questions','profile',
 'hud','skill-panel','plant-pick','arena-swap-model'].map(js).join('\n');
// One lexical environment per match. Use the real campaign definitions and
// inject a seeded Math without replacing the process's random source.
const build=Function('window','document','Math','module','seed','sounds',"'use strict';\n"+source+`
 function sound(name){if(sounds)sounds.push(name)}
 function checkpoint(){game.versus.checkpoint()}
 Math.random=seeded(seed);
 reset(1,profile.deck);
 return {Swap:ArenaSwapModel,seeds,foeStats,profile,SHOVEL,midX,L,PlantPick,get game(){return game}};
`);
function createLab(seed=1,unlocked='all',sounds=null){
 const n=unlocked==='all'?50:unlocked==='early'?1:0;
 const memory=new Map([['sprout.garden.v2',JSON.stringify({edition:4,best:Array(n).fill(3),open:n+1})]]);
 const storage={getItem:k=>memory.get(k)??null,setItem:(k,v)=>memory.set(k,v)};
 const el={getContext:()=>({})};
 return Object.assign(build({localStorage:storage},{getElementById:()=>el,createElement:()=>el},
  Object.create(Math),undefined,seed,sounds),{memory});
}
const digest=s=>createHash('sha256').update(s).digest('hex');
function mount(inject){
 const base=fs.readFileSync(path.resolve(root,process.env.ARENA_SWAP_HTML||'萌芽保卫战.html'),'utf8');
 const modules=['const ArenaSwapModel=','function arenaSwapField(','function arenaSwapPick(',
  'const ArenaSwap=','dialog#sheet[data-panel=arena-swap-pick]','dialog#sheet[data-panel=arena-swap-live]'];
 const integrated=modules.some(symbol=>base.includes(symbol));
 if(integrated)for(const symbol of modules)assert.ok(base.includes(symbol),'成品缺少 '+symbol);
 let html=base;
 function swap(anchor,next){
  assert.equal(html.split(anchor).length,2,'接入锚点不唯一 '+anchor);
  html=html.replace(anchor,()=>next);
 }
 const marker='function applyAudioSettings()';
 if(!integrated){
  assert.notEqual(process.env.ARENA_SWAP_REQUIRE_INTEGRATED,'1','成品尚未接入攻防互换');
  const css=['pick','screen'].map(name=>read('src/arena-swap-'+name+'.css')).join('\n');
  swap('</style>\n</head>',css+'\n</style>\n</head>');
  swap(marker,['model','field','pick','screen'].map(name=>js('arena-swap-'+name)).join('\n')+'\n'+marker);
  swap("'双人擂台战',()=>PlantPickDuel.open(),'plant-duel','双人轮流守关'",
   "'双人擂台战',()=>ArenaSwap.open(),'plant-duel arena-swap','攻防互换'");
 }
 const fixture=digest(html);
 swap(marker,'('+inject.toString()+')();\n'+marker);
 return {html,meta:{integrated,source:digest(base),fixture,probe:digest(html)}};
}
// Share the entry path and browser cache. An integrated hub can override the
// default one-button path with a JSON array of selectors, in tap order.
async function enter(page){
 if(process.env.ARENA_SWAP_ENTRY){
  const steps=JSON.parse(process.env.ARENA_SWAP_ENTRY);
  assert.ok(Array.isArray(steps)&&steps.length);
  for(const step of steps)await page.locator(step).tap();
 }else await page.locator('.menu-item.arena-swap').or(page.getByText('双人擂台战·攻防互换',{exact:true})).first().tap();
 await page.locator('[data-panel=arena-swap-hall]').waitFor();
 assert.equal(await page.locator('#sheet h1').innerText(),'双人擂台战·攻防互换');
}
function ui(browserName){
 assert.ok(['chromium','webkit'].includes(browserName));
 const cache=path.join(root,'.build/webkit-check');
 if(fs.existsSync(path.join(cache,'browsers')))process.env.PLAYWRIGHT_BROWSERS_PATH||=path.join(cache,'browsers');
 const playwright=require(require.resolve('playwright',{paths:[cache,root]}));
 const out=path.join(output(),browserName);
 fs.mkdirSync(out,{recursive:true});
 return {out,launch:()=>playwright[browserName].launch(browserName==='chromium'?{channel:'msedge'}:{})};
}
function output(){
 return path.join(root,'.build/arena-swap',process.env.ARENA_SWAP_REQUIRE_INTEGRATED==='1'?'integrated':'');
}
module.exports={createLab,mount,root,ui,enter,output};
