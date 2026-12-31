// Only capture new layouts. The release page and previous previews are read-only.
'use strict';
const fs = require('node:fs'), path = require('node:path');
const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const {pathToFileURL} = require('node:url');
const root = path.resolve(__dirname,'..');
const base = path.resolve(process.argv[2]);
const local = path.join(root,'.build/webkit-check');
process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.join(local,'browsers');
const playwright = require(require.resolve('playwright',{paths:[local]}));
const read = f => fs.readFileSync(f,'utf8').replaceAll('\r\n','\n');
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const hash = file => digest(fs.readFileSync(file));
const src = path.join(base,'check/src/people-battle.css');
const style = path.join(__dirname,'arena-responsive.css');
const previous = path.join(base,'arena-responsive','0d83843410c9','萌芽保卫战-四人战场.html');
const release = path.join(root,'萌芽保卫战.html');
const sha = JSON.parse(read(path.join(base,'pair.json'))).current;
const imports = {
  install:'qa/arena-drag.cjs',snapshot:'qa/arena-layout.cjs',
  check:'tests/people-ui.cjs', stress:'tests/people-ui.cjs', fitPeopleText:'src/people-screen.js'
};
function source(name) {
  const code = read(path.join(root,imports[name]));
  return code.match(new RegExp('^function '+name+'\\([^\\n]*\\{[\\s\\S]+?^\\}', 'm'))[0];
}
const sources = Object.fromEntries(Object.values(imports).map(f=>[f,hash(path.join(root,f))]));
const control = [320,550,0,0,0], compact = [321,400,59,34,0];
const wide = [844,390,0,21,47], tall = [390,844,47,34,0];
const tablet = [768,1024,24,20,0], narrow = [568,320,0,21,44];
// Include both sides of every changed rule and repeat the failing transition.
const sizes = [
  [440,400],[321,399,59,34],[321,400],[321,400,59],[321,400,0,34],compact,
  [320,600,47,34],[320,601,47,34],[390,601,47,34],[390,601,0,34],[360,640,24,24],
  [480,320,0,18,34],narrow,tablet,[1024,768,24,20],wide,tall,narrow,tablet,compact
].map(([w,h,t=0,b=0,x=0])=>[w,h,t,b,x]);
const out = path.join(base,'arena-responsive',hash(style).slice(0,12));
const candidate = path.join(out,'萌芽保卫战-四人战场.html');
function build(){
  assert.ok(base.startsWith(path.join(root,'.build')+path.sep));
  assert.equal(hash(release),sha);
  assert.equal(hash(src),hash(path.join(root,'src/people-battle.css')));
  const page = read(release), original = read(src);
  assert.equal(page.split(original).length,2);
  return page.replace(original,()=>original+'\n'+read(style));
}

// Capture the very first layout in the same task as the inset write, before
// observer delivery. Keep the full hit grid, including off-centre points.
function observe(){
  const one = s=>document.querySelector(s);
  window.events = [];
  window.swaps = [0,0,0,0];
  for (const type of ['pointerdown','pointerup','pointercancel']){
    document.addEventListener(type,e=>{
      const b=e.target.closest('.people-choice');
      if(!b)return;
      events.push([type,e.pointerId,e.pointerType,e.isTrusted,+b.dataset.player,+b.dataset.choice,e.clientX,e.clientY]);
    },true);
  }
  document.querySelectorAll('.people-choices').forEach((el,i)=>{
    new MutationObserver(records=>swaps[i]+=records.filter(r=>r.addedNodes.length).length).observe(el,{childList:true});
  });
  window.frame=()=>{
    const r=takeLayout(), c=one('.pa-pulse').getBoundingClientRect(), canvas=one('.pd-effects');
    const x=c.left+c.width/2,y=c.top+c.height/2;
    return {...r,side:parseFloat(one('main').style.getPropertyValue('--safe-x')),
      crystal:[x,y],eventCount:events.length,canvas:[canvas.width,canvas.height], swaps:[...swaps],
      streaks:[...document.querySelectorAll('.pd-streak b')].map(e=>+e.textContent),
      locked:[...document.querySelectorAll('.people-choice[aria-disabled]')].map(b=>+b.dataset.player),
      prompts:[...document.querySelectorAll('main h2')].map(e=>e.textContent)};
  };
}
async function setup(browser,edge,file,errors){
  const page=await browser.newPage({isMobile:true,hasTouch:true,offline:true,
    deviceScaleFactor:2,viewport:{width:320,height:550}});
  page.setDefaultTimeout(6500);
  page.on('pageerror', e=>errors.push(e.name));
  page.on('request', r=>{if(/^https?:/.test(r.url())) errors.push('network')});
  await page.addInitScript('('+source('install')+')()');
  await page.goto(pathToFileURL(file).href);
  for(const s of ['.menu-item.people','[data-action=mode]']) await page.locator(s).tap();
  if(edge){
    await page.locator('[data-action=fullscreen]').tap();
    await page.waitForFunction(()=>document.fullscreenElement===document.documentElement);
  }
  await page.locator('[data-action=switch]').tap();
  await page.evaluate('window.takeLayout='+source('snapshot')+';window.checkLayout='+source('check')+
    ';window.fitText='+source('fitPeopleText')+';window.stressLayout='+source('stress'));
  await page.evaluate(observe);
  await page.evaluate(()=>stepBattle(0));
  return page;
}
async function view(page,size){
  const [width,height]=size;
  if(page.viewportSize().width!==width||page.viewportSize().height!==height)
    await page.setViewportSize({width,height});
  await page.waitForFunction(([w,h])=>innerWidth===w&&innerHeight===h,size);
  return page.evaluate(async ([w,h,t,b,x])=>{
    const main=document.querySelector('.people-defense-screen');
    for (const [name,n] of Object.entries({top:t,bottom:b,x}))
      main.style.setProperty('--safe-'+name,n+'px');
    const sync=frame();
    await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
    const replay=sync.seats.flatMap(s=>s.buttons.flatMap(b=>b.hits.map(([x,y])=>{
      const hit=document.elementFromPoint(x,y)?.closest('.people-choice');
      return hit?[+hit.dataset.player,+hit.dataset.choice]:null;
    })));
    return {size:[w,h,t,b,x],sync,settled:frame(),replay,issues:checkLayout()};
  },size);
}
async function run(engine){
  const edge=engine==='chromium', browser=await playwright[engine].launch(edge?{channel:'msedge'}:{});
  const errors=[],shots={};
  const shot=async(page,name)=>{
    const png=await page.screenshot(), file=engine+'-'+name+'.png';
    fs.writeFileSync(path.join(out,file),png,{flag:'wx'});
    shots[file]=digest(png);
  };
  try{
    const page=await setup(browser,edge,candidate,errors);
    await view(page,control);
    const step=ms=>page.evaluate(async n=>{stepBattle(n);await Promise.resolve();return frame()},ms);
    const start=await step(0), patrol=await step(1500), left=await step(2840);
    await shot(page,'left');
    await step(4360);
    const rows=[];
    for(const spec of sizes) rows.push(await view(page,spec));
    const charge=await step(382);
    await shot(page,'charge');
    // Hold Chromium contacts across the first rotation, release before
    // the projectile lands. WebKit supplies sequential touch taps only.
    const session=edge?await page.context().newCDPSession(page):null;
    const input=async (record,point=0)=>{
      const points=record.seats.map(({buttons},i)=>{
        const [x,y]=buttons[1].hits[point];
        return {x,y,id:i+1};
      });
      if(edge)await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:points});
      else for(const p of points)await page.touchscreen.tap(p.x,p.y);
      return page.evaluate(()=>window.frame());
    };
    const releaseFingers=async()=>{
      if(edge)await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    };
    const down=await input(charge);
    const landscape=await view(page,wide);
    await releaseFingers();
    await step(200);
    const portrait=await view(page,tall);
    await shot(page,'portrait');
    const hit=await step(180);
    const impact=await step(568);
    const small=await view(page,narrow);
    const returned=await view(page,tablet);
    await shot(page,'tablet');
    // Use the first synchronous coordinates, with no correction after reflow.
    const fresh=await input(returned.sync,3);
    await releaseFingers();
    const final=await step(850);
    const events=await page.evaluate(()=>window.events);
    const stress=[];
    for(const spec of sizes){
      await view(page,spec);
      stress.push(await page.evaluate(()=>({font:stressLayout(false),issues:checkLayout()})));
    }
    const data={sha,engine,version:browser.version(),page:hash(candidate),previous:hash(previous),
      css:hash(style),script:hash(__filename),sources,start,patrol,left,rows,charge,down,landscape,
      portrait,hit,impact,small,returned,fresh,final,events,stress,shots,errors};
    for(const [i,r] of [...rows,landscape,portrait,small,returned].entries()){
      const wrong=r.replay.filter((v,n)=>!v||v[0]!==Math.floor(n/15)||v[1]!==Math.floor(n/5)%3);
      const questions=r.sync.seats.map(s=>s.question[1]-r.size[1]/2);
      if(wrong.length||Math.min(...questions)<0||JSON.stringify(r.sync.seats)!==JSON.stringify(r.settled.seats))
        console.log('review',i,r.size,wrong.length,Math.min(...questions));
    }
    fs.writeFileSync(path.join(out,engine+'.json'),JSON.stringify(data)+'\n',{flag:'wx'});
    console.log(engine,'events',events.map(e=>e[0]),'boss',hit.boss,final.boss,'hp',impact.seats.map(s=>s.hp),
      'issues',rows.concat([landscape,portrait,small,returned],stress).filter(r=>r.issues.length).map(r=>r.issues[0]),errors);
  }finally{await browser.close()}
}
async function main(){
  const html=build();
  fs.mkdirSync(out,{recursive:true});
  if(fs.existsSync(candidate))assert.equal(hash(candidate),digest(html));
  else fs.writeFileSync(candidate,html,{flag:'wx'});
  console.log(path.basename(out),digest(html));
  for(const engine of ['chromium','webkit']){
    if(fs.existsSync(path.join(out,engine+'.json'))){
      const saved=JSON.parse(read(path.join(out,engine+'.json')));
      assert.equal(saved.script,hash(__filename));
      assert.equal(saved.page,digest(html));
      console.log('reusing',engine);
      continue;
    }
    await run(engine);
  }
  assert.equal(hash(release),sha);
}
main().catch(e=>{console.error(e.message.slice(0,240));process.exitCode=1});
