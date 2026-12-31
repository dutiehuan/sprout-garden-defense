'use strict';
// Exercise the real dialog, event delegation, settings store and stock UI.
// Battle data, backdrop, plant art and audio are stubs. No build required.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),tools=path.join(root,'.build','webkit-check');
process.env.PLAYWRIGHT_BROWSERS_PATH ||=path.join(tools,'browsers');
const pw=require(require.resolve('playwright',{paths:[tools,root]}));
const src=name=>fs.readFileSync(path.join(root,'src',name),'utf8');
const html=`<!doctype html><html lang="zh-CN"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<style>${src('theme.css')}${src('adventure.css')}${src('game-settings-panel.css')}${src('game-settings-campaign.css')}</style>
<body><div id="garden-safe"></div><dialog id="sheet" aria-labelledby="panel-title"></dialog>
<script>
const profile={available:true},Study={subjects:{}},engine={enter(){}},inGarden=false,menuBackdropReady=true;
let panel='',c;
function sound(){} function drawPlant(){} function paintUnits(){}
${['panels','game-settings-core','game-settings-difficulty','game-settings-panel','game-settings-rules','game-settings-campaign'].map(n=>src(n+'.js')).join('\n')}
function start(){GameSettingsPanel.open(()=>sheet.close())}
const game={level:{gold:200},phase:'play',charge:0,skillCd:0};
function canCast(){return true}
function manualCaster(){return game.caster}
function stock(source,full,busy=false){
 panel='';
 GameSettingsRules.start(game,{skillNeed:5,ultimateNeed:5});
 game.ticket=game.casts=full?GameSettingsRules.maxStock:23;
 game.rules.skillRight=game.rules.ultimateRight=full?0:4;
 game.rules.retry=busy?5:0;
 game.caster=busy?{}:null;
 game.charge=busy?25:0;
 GameSettingsCampaign.open(source);
}
start();
</script></body></html>`;
// Width, height and optional left/top/bottom/right cutouts.
const sizes=[
 [390,844,0,47,34],[844,390,47,0,21],[844,390,0,0,21,59],[844,390,59,0,21,0],
 [320,480,0,59,52],[480,280,30,24,34],[480,320],[568,320,44,24,21],
 [320,568],[360,640,0,24,24],[568,320],[667,375],[740,360],[430,932,0,59,34],
 [768,1024],[1024,768],[1280,720],[360,740,0,38,18],[600,600,0,24,20],
 [740,412,25,0,21,0],[375,667,0,20,22],[932,430,59,0,21],[524,292],[524,320],
 [320,466],[360,480],[320,520],[360,540],[320,640],[280,640],[320,640,10,20,45],
 [455,490],[542,490],[714,490],[714,610],[544,292],[654,616],[764,616],[543,476],
 [320,280],[390,288],[280,380],[280,300],[700,250],[300,475],[460,225],
 [320,480,14,22,10],[360,305],[580,310],[496,256],[768,480],[640,490],[376,290],
 [440,526],[460,536],[543,536],[544,536],[394,222],[393,280],
 [360,222],[380,255],[393,270],[420,300,30,15,34]
];
function measure(){
 const rect=el=>el.getBoundingClientRect(),safe=rect(document.querySelector('#garden-safe'));
 const inside=(a,b)=>a.left>=b.left-1&&a.top>=b.top-1&&a.bottom<=b.bottom+1&&a.right<=b.right+1;
 const errors=[],boxes=[],labels=[],fields=new Set();
 const panel=document.querySelector('#sheet');
 if(!inside(rect(panel),safe))errors.push('unsafe');
 for(const el of [panel,...panel.querySelectorAll('*')]){
  if(!el.getClientRects().length)continue;
  const b=rect(el),name=el.className||el.tagName;
  if(el.clientWidth&&el.clientHeight&&(el.scrollWidth>el.clientWidth+1||el.scrollHeight>el.clientHeight+1)){
   errors.push([name,'overflow',el.scrollWidth-el.clientWidth,el.scrollHeight-el.clientHeight]);
  }
  if(el.matches('button')){
   if(!inside(b,rect(panel))||Math.min(b.width,b.height)<43.99)errors.push(['button',el.innerText,b.width,b.height]);
   for(const [x,y] of [[.5,.5],[.15,.5],[.85,.5],[.5,.15],[.5,.85]]){
    const hit=document.elementFromPoint(b.left+b.width*x,b.top+b.height*y);
    if(!el.contains(hit))errors.push([el.innerText,'covered by',hit?.className]);
   }
   if(el.dataset.gsField)fields.add(el.dataset.gsField);
   boxes.push([b,el.innerText]);
  }
  if(el.closest('button,h1'))continue;
  for(const node of el.childNodes){
   if(node.nodeType!==3||!node.textContent.trim())continue;
   const range=document.createRange();
   range.selectNodeContents(node);
   const text=range.getBoundingClientRect();
   if(!inside(text,rect(panel)))errors.push([node.textContent,'text clipped']);
   labels.push([text,node.textContent]);
  }
 }
 const all=[...boxes,...labels];
 for(const [i,[a,first]] of all.entries())for(const [b,second] of all.slice(i+1)){
  if(Math.min(a.right,b.right)-Math.max(a.left,b.left)>1&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>1)
   errors.push([first,second,'overlap']);
 }
 return {errors,fields:[...fields],count:boxes.length,min:Math.min(...boxes.map(([b])=>Math.min(b.width,b.height)))};
}
async function run(kind){
 assert.ok(['chromium','webkit'].includes(kind));
 const browser=await pw[kind].launch(kind==='chromium'?{channel:'msedge'}:{});
 try{
  const page=await browser.newPage({hasTouch:true,deviceScaleFactor:2});
  const errors=[],failures=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(3000);
  await page.route('**/*',route=>route.fulfill({contentType:'text/html; charset=utf-8',body:html}));
  await page.goto('http://settings-layout.test/');
  assert.deepEqual(errors,[]);
  const tap=selector=>page.locator(selector).tap();
  const status=page.locator('.gs-save');
  let controls=0,layouts=0,min=Infinity;
  async function check(size){
   const result=await page.evaluate(measure);
   layouts++;
   controls+=result.count;min=Math.min(min,result.min);
   if(result.errors.length)failures.push([size,[...result.fields],result.errors.slice(0,5)]);
   return result.fields;
  }
  async function resize([width,height,left=0,top=0,bottom=0,right=left]){
   await page.setViewportSize({width,height});
   await page.evaluate(insets=>{
    for(const [side,n] of Object.entries(insets))document.documentElement.style.setProperty('--safe-'+side,n+'px');
    return new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done())));
   },{left,right,top,bottom});
  }
  // Start in a short landscape, edit both pages with touch events,
  // rotate without closing the dialog, then reopen from local storage.
  const field=(name,value)=>`[data-gs-field="${name}"][data-gs-value="${value}"]`;
  await resize([480,280,30,24,34]);
  await tap(field('frequency',0));
  assert.match(await page.locator('#gs-frequency').innerText(),/主动答题/);
  await tap('[data-gs-page=quiz]');
  await tap(field('ultimateNeed',5));
  await resize([390,844,0,47,34]);
  assert.equal(await page.locator('.gs-choice[aria-pressed=true]:visible').count(),5);
  assert.equal(await page.locator(field('ultimateNeed',5)).getAttribute('aria-pressed'),'true');
  await resize([480,280,30,24,34]);
  assert.equal(await page.locator('[data-gs-page=quiz]').getAttribute('aria-pressed'),'true');
  await resize(sizes[0]);
  await page.reload();
  for(const selector of [field('frequency',0),field('ultimateNeed',5)]){
   assert.equal(await page.locator(selector).getAttribute('aria-pressed'),'true');
  }
  const options=await page.evaluate(()=>GameSettings.options);
  for(const [name,choices] of Object.entries(options)){
   for(const choice of choices){
    const selector=field(name,choice);
    await tap(selector);
    assert.equal(await page.locator(selector).getAttribute('aria-pressed'),'true');
    assert.equal(await page.locator('.gs-choice[aria-pressed=true]').count(),5);
    assert.equal(await page.evaluate(n=>JSON.parse(localStorage.getItem(GameSettings.key))[n],name),choice);
    if(name==='frequency'&&choice)assert.ok((await page.locator('#gs-frequency').innerText()).includes(choice+' 秒'));
   }
  }
  // A fresh JS context must read all five choices from the same save.
  await page.reload();
  for(const [name,choices] of Object.entries(options)){
   assert.equal(await page.locator(field(name,choices.at(-1))).getAttribute('aria-pressed'),'true');
  }
  // Preferences can run out of room while the campaign save is intact.
  // Reopening the dialog keeps the unsaved choices and allows a retry.
  await page.evaluate(()=>{
   const setItem=Storage.prototype.setItem;
   Storage.prototype.setItem=function(key,value){
    if(key===GameSettings.key)throw new Error('mock quota');
    return setItem.call(this,key,value);
   };
   window.allowSave=()=>{Storage.prototype.setItem=setItem};
  });
  await tap(field('frequency',15));
  assert.equal(await status.innerText(),'设置未保存');
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem(GameSettings.key)).frequency),60);
  await tap('button.close');
  await page.evaluate(()=>start());
  assert.equal(await status.innerText(),'设置未保存');
  assert.equal(await page.locator(field('frequency',15)).getAttribute('aria-pressed'),'true');
  await page.evaluate(()=>allowSave());
  await tap(field('ultimateNeed',2));
  assert.equal(await status.innerText(),'已保存');
  await page.reload();
  for(const selector of [field('frequency',15),field('ultimateNeed',2)]){
   assert.equal(await page.locator(selector).getAttribute('aria-pressed'),'true');
  }
  // In a small split view the last row scrolls into view. The sticky header
  // and navigation must remain reachable after a tap at the lower boundary.
  for(const size of [[320,240],[660,200],[240,400]]){
   await resize(size);
   await tap('[data-gs-page=quiz]');
   await tap(field('gateNeed',4));
   assert.equal(await page.locator(field('gateNeed',4)).getAttribute('aria-pressed'),'true');
   assert.ok(await page.locator('.content').evaluate(el=>el.scrollTop>0&&el.scrollWidth===el.clientWidth));
   await tap('[data-gs-page=play]');
   assert.equal(await page.locator('.content').evaluate(el=>el.scrollTop),0);
   await tap('.gs-reset');
   assert.deepEqual(await page.evaluate(()=>GameSettings.load().settings),await page.evaluate(()=>GameSettings.defaults));
  }
  await resize(sizes[0]);
  await tap('.gs-reset');
  for(const blocked of [false,true]){
   if(blocked){
    await page.evaluate(()=>{
     profile.available=false;
     Storage.prototype.setItem=()=>{throw new Error('mock quota')};
     start();
    });
    assert.equal(await status.innerText(),'进度未保存');
    await tap('[data-gs-field=difficulty][data-gs-value=hard]');
    assert.equal(await status.innerText(),'仅本次有效');
   }
   for(const size of sizes){
    await resize(size);
    const fields=await check(size);
    const [w,h,l=0,t=0,b=0,r=l]=size;
    if((w-l-r>=544&&h-t-b>=292)||h-t-b>=476)assert.equal(fields.length,5,'unnecessary tabs at '+size);
    if(fields.length<5){
     await tap('[data-gs-page=quiz]');
     fields.push(...await check(size));
     await tap('[data-gs-page=play]');
    }
    assert.equal(new Set(fields).size,5,'missing field at '+size);
   }
   await resize(sizes[0]);
   if(!blocked){
    await tap('[data-gs-field=difficulty][data-gs-value=easy]');
    assert.equal(await status.innerText(),'已保存');
    assert.match(await page.locator('#gs-difficulty').innerText(),/僵灵生命.*阳光/);
    await tap('.gs-reset');
    assert.equal(await page.locator('[data-gs-value=normal]').getAttribute('aria-pressed'),'true');
   }
  }
  await tap('button.close');
  assert.equal(await page.locator('dialog').isVisible(),false);
  for(const source of ['skill','ultimate']){
   for(const full of [false,true]){
    await page.evaluate(args=>{
     profile.available=args.full;
     stock(args.source,args.full);
    },{source,full});
    assert.equal(await page.locator('[data-gs-earn]').isDisabled(),full);
    assert.equal(await page.locator('[data-gs-use]').isEnabled(),true);
    assert.equal(await page.locator('.gs-progress .filled').count(),full?0:4);
    assert.match(await page.locator('.gs-counter').innerText(),full?/可用 99 次/:/可用 23 次/);
    for(const size of sizes){
     await resize(size);
     await check([source,full,...size]);
    }
   }
   await page.evaluate(source=>stock(source,false,true),source);
   for(const [action,copy] of [['earn','答题冷却 5 秒'],['use',source==='skill'?'正在蓄力':'冷却 25 秒']]){
    const control=page.locator('[data-gs-'+action+']');
    assert.equal(await control.isDisabled(),true);
    assert.equal(await control.innerText(),copy);
   }
   for(const size of [[280,300],[360,222],[844,390,59,0,21,0],[390,844,0,47,34]]){
    await resize(size);
    await check([source,'busy',...size]);
   }
  }
  assert.deepEqual(errors,[]);
  if(failures.length)throw new Error(JSON.stringify(failures.slice(0,15)));
  console.log(kind,browser.version(),{sizes:sizes.length,layouts,controls,min});
 }finally{await browser.close()}
}
run(process.argv[2]||'chromium').catch(e=>{console.error(e);process.exitCode=1});
