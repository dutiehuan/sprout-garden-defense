'use strict';
// Exercise the release page byte for byte. Only the second isolated save
// starts with level 1 cleared. No injected handlers or synthetic menu calls.
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {readFileSync}=require('node:fs');
const path=require('node:path');
const {version,productName}=require('../package.json');
const engine=process.argv[2]||'chromium';
const bytes=readFileSync(path.resolve(__dirname,'..',productName+'.html'));
const hash=data=>createHash('sha256').update(data).digest('hex');
const arena='双人擂台战',coop='多人防御战',retired='对人'+'对战';
const modes=['轮流守关','同屏双线','攻防互换'];
const origin='https://arena-hub.test';
const report={engine,version,source:hash(bytes),runs:[],errors:[]};

async function exercise(browser,width,height,cleared){
 const localStorage=cleared?[{name:'sprout.garden.v2',value:JSON.stringify({edition:4,best:[3],open:2})}]:[];
 const page=await browser.newPage({hasTouch:true,deviceScaleFactor:2,viewport:{width,height},
  storageState:{cookies:[],origins:[{origin,localStorage}]}});
 page.on('pageerror',e=>report.errors.push(e.message));
 page.setDefaultTimeout(15000);
 await page.route('**/*',route=>route.request().url()===origin+'/'?
  route.fulfill({body:bytes,contentType:'text/html; charset=utf-8'}):route.abort());
 const response=await page.goto(origin+'/');
 const fixture=hash(await response.body());
 assert.equal(fixture,report.source,'浏览器加载的网页与制品不一致');
 assert.equal(await page.locator('meta[name=application-version]').getAttribute('content'),version);
 const sheet=page.locator('#sheet[open]');
 const tap=selector=>sheet.locator(selector).tap();
 const back=()=>tap('header .close');
 const snapshot=()=>page.evaluate(()=>Object.entries(window.localStorage).sort());
 const steps=[];
 async function panel(kind,title){
  await page.locator('#sheet[open][data-panel="'+kind+'"]').waitFor({state:'visible'});
  const heading=sheet.locator(kind==='arena-dual'?'.ad-modal h2':'#panel-title');
  assert.equal(await heading.textContent(),title);
  if(kind!=='home')assert.ok(await heading.isVisible(),kind+' 标题不可见');
  assert.ok(!(await sheet.textContent()).includes(retired),kind+' 含旧称');
  steps.push(kind);
 }
 async function home(){
  await panel('home',productName);
  for(const [type,name] of [['plant-duel',arena],['people',coop]]){
   const matching=sheet.locator('.menu-item').filter({hasText:name});
   assert.equal(await matching.count(),1,name+' 应有唯一入口');
   assert.ok(await matching.evaluate((el,type)=>el.classList.contains(type),type));
  }
 }
 async function hub(){
  await panel('arena-menu',arena);
  assert.deepEqual(await sheet.locator('.arena-mode b').allTextContents(),modes);
 }
 await home();
 const initial=await snapshot();
 await tap('.menu-item.plant-duel');
 await hub();
 await tap('[data-arena-turn]');
 await panel('plant-pick','P1 选植物');
 await tap('[data-pp-fill]');
 await tap('[data-pp-start]');
 await panel('plant-pick','P2 选植物');
 await back();
 await panel('plant-pick','P1 选植物');
 await back();
 await hub();
 await tap('[data-arena-dual]');
 await panel('arena-dual',arena+'·同屏双线');
 await tap('[data-dual-pick]');
 await panel('plant-pick','P1 选植物');
 await back();
 await panel('arena-dual',arena+'·同屏双线');
 await tap('[data-dual-exit]');
 await hub();
 await tap('[data-arena-swap]');
 await panel('arena-swap-hall',arena+'·攻防互换');
 if(cleared){
  await tap('[data-as-first="1"]');
  await panel('plant-pick','P2 守方');
  await back();
  await panel('arena-swap-hall',arena+'·攻防互换');
  await back();
 }else{
  assert.equal(await sheet.locator('[data-as-first],[data-as-draw]').count(),0);
  await tap('[data-as-locked]');
 }
 await hub();
 await back();
 await home();
 await tap('.menu-item.people');
 await panel('boss-picker',coop);
 assert.deepEqual(await sheet.locator('[data-seats]').allTextContents(),['2 人','3 人','4 人']);
 assert.equal(await sheet.locator('[data-start-boss]').isEnabled(),cleared);
 await back();
 await home();
 await sheet.getByRole('button',{name:'图鉴',exact:true}).tap();
 await panel('atlas','花园图鉴');
 assert.ok((await sheet.locator('.hint').innerText()).includes(arena+'和'+coop));
 await sheet.getByRole('button',{name:/^僵灵/}).tap();
 const hint=await sheet.locator('.hint').innerText();
 assert.ok(hint.includes(arena+'·攻防互换')&&hint.includes(coop));
 await back();
 await home();
 await sheet.getByRole('button',{name:'设置',exact:true}).tap();
 await panel('settings','游戏设置');
 await sheet.getByRole('button',{name:'花园指南',exact:true}).tap();
 await panel('help','花园指南');
 const guide=await sheet.locator('.guide .entry').filter({hasText:arena}).innerText();
 for(const name of modes)assert.ok(guide.includes(name),'指南缺少'+name);
 await back();
 await panel('settings','游戏设置');
 await back();
 await home();
 assert.deepEqual(await snapshot(),initial,'返回操作覆盖了存档或选卡记忆');
 await page.close();
 report.runs.push({width,height,cleared,fixture,steps,saveUnchanged:true});
}

async function main(){
 assert.ok(['chromium','webkit'].includes(engine));
 assert.ok(!bytes.includes(retired),'成品仍含旧称');
 const browser=await require('playwright')[engine].launch(engine==='chromium'?{channel:'msedge'}:{});
 report.browser=browser.version();
 try{
  await exercise(browser,390,844,false);
  await exercise(browser,844,390,true);
  assert.deepEqual(report.errors,[]);
  report.integrated=true;
  console.log(JSON.stringify(report));
 }finally{await browser.close()}
}
main().catch(error=>{console.error(error,report);process.exitCode=1});
