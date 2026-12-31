// A separate CSS experiment. Only the named helper functions are read from
// prior collectors. Their entry points and output directories are never used.
'use strict';
const fs = require('node:fs'), path = require('node:path');
const {createHash} = require('node:crypto');
const assert = require('node:assert/strict');
const {pathToFileURL} = require('node:url');
const root = path.resolve(__dirname, '../..');
const dir = path.join(root,'.build/sprout-readability/arena');
const archive = path.join(root,'.build/sprout-1855');
const previous = path.join(archive,'arena-responsive/9d6fc4353e8d/萌芽保卫战-四人战场.html');
const trial = path.join(dir,'萌芽保卫战-长题试验.html');
const sources = ['qa/arena-drag.cjs','qa/arena-layout.cjs','qa/arena-responsive.cjs',
  'qa/arena-responsive.css','tests/people-ui.cjs','src/people-screen.js','src/study.js',
  'src/people-battle.css','qa/readability/arena.cjs','qa/readability/arena.css'];
const read = file => fs.readFileSync(file,'utf8').replaceAll('\r\n','\n');
const sha = data => createHash('sha256').update(data).digest('hex');
const hash = file => sha(fs.readFileSync(file));
const input = file => read(path.join(root,file));
const manifest = () => Object.fromEntries(sources.map(f=>[f,hash(path.join(root,f))]));
const original = path.join(root,'萌芽保卫战.html');
const ref = '9159b0cc235e815000ba20e79e6c85f5565d9d96e8983c563e522b452673b8c9';
const labels = ['cn2-read-6','en3-tense-5','cn2-read-0','math2-area-13'];
const small = [320,601,47,34,0], large = [390,601,47,34,0];
const extra = [[321,602,59,34,0],[360,623,24,24,0],[375,680,44,34,0],[375,681,44,34,0]];
const code = (file,name) => input(file).match(new RegExp('^function '+name+'\\([^\\n]*\\{[\\s\\S]+?^\\}', 'm'))[0];
function build(){
  assert.equal(hash(original),'6840f43ff8fb6d9c74ecc465864ccc68a16e237d723936a1a2fad1c9ec9507f8');
  assert.equal(hash(previous),ref);
  const css = input('src/people-battle.css'), responsive = css+'\n'+input('qa/arena-responsive.css');
  assert.equal(read(original).split(css).length,2);
  assert.equal(sha(read(original).replace(css,()=>responsive)),ref);
  const html = read(previous).replace(responsive,()=>responsive+'\n'+input('qa/readability/arena.css'));
  assert.notEqual(sha(html),ref);
  return html;
}
function bank(){
  const study = require('../../src/study.js'), random = Math.random;
  // Draw through the same exclusion list as the shipped game. No family data.
  const all = [];
  try{
    Math.random=()=>.41;
    for(const subject of Object.keys(study.subjects))for(let n=1;n<=3;n++){
      const ids=[];
      for(let i=0;i<study.size(subject,n);i++){
        const {id,prompt,choices} = study.draw(subject,n,ids);
        ids.push(id);
        all.push({id,prompt,choices});
      }
    }
  }finally{Math.random=random}
  assert.equal(new Set(all.map(q=>q.id)).size,696);
  return all.sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
}
function fields(){
  const rect = b=>[b.left,b.top,b.right,b.bottom];
  window.show=(zone,q)=>{
    const nodes=[...zone.querySelectorAll('h2,.people-choice span')];
    [q.prompt,...q.choices].forEach((s,i)=>nodes[i].textContent=s);
    fitText(zone);
    const range=document.createRange();
    const readings=nodes.map(n=>{
      range.selectNodeContents(n);
      return {font:parseFloat(getComputedStyle(n).fontSize),box:rect(n.getBoundingClientRect()),
        lines:[...range.getClientRects()].map(rect),text:n.textContent};
    });
    return {id:q.id,seat:+zone.dataset.playerZone,readings};
  };
  window.zones=[...document.querySelectorAll('.people-player-zone')];
  window.nextPaint=()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
}
async function open(browser,edge,file,errors){
  const page=await browser.newPage({isMobile:true,hasTouch:true,offline:true,deviceScaleFactor:2,
    viewport:{width:small[0],height:small[1]}});
  page.setDefaultTimeout(8000);
  page.on('pageerror',e=>errors.push(e.name));
  page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push('network')});
  await page.addInitScript('('+code('qa/arena-drag.cjs','install')+')()');
  await page.goto(pathToFileURL(file).href);
  for(const sel of ['.menu-item.people','[data-action=mode]'])await page.locator(sel).tap();
  if(edge){
    await page.locator('[data-action=fullscreen]').tap();
    await page.waitForFunction(()=>document.fullscreenElement===document.documentElement);
  }
  await page.locator('[data-action=switch]').tap();
  for(const [alias,file,name] of [['takeLayout','qa/arena-layout.cjs','snapshot'],
      ['checkLayout','tests/people-ui.cjs','check'],['fitText','src/people-screen.js','fitPeopleText']])
    await page.evaluate('window.'+alias+'='+code(file,name));
  await page.evaluate('('+code('qa/arena-responsive.cjs','observe')+')()');
  await page.evaluate(fields);
  await page.evaluate(()=>{stepBattle(0);return document.fonts.ready.then(()=>true)});
  return page;
}
async function resize(page,size){
  const [width,height]=size;
  if(page.viewportSize().width!==width||page.viewportSize().height!==height)
    await page.setViewportSize({width,height});
  await page.waitForFunction(([w,h])=>innerWidth===w&&innerHeight===h,size);
  return page.evaluate(async size=>{
    const main=document.querySelector('main');
    ['top','bottom','x'].forEach((k,i)=>main.style.setProperty('--safe-'+k,size[2+i]+'px'));
    const sync=frame();
    await nextPaint();
    const replay=sync.seats.flatMap(s=>s.buttons.flatMap(b=>b.hits.map(([x,y])=>{
      const button=document.elementFromPoint(x,y)?.closest('.people-choice');
      return button?[+button.dataset.player,+button.dataset.choice]:null;
    })));
    return {size,sync,settled:frame(),replay,issues:checkLayout()};
  },size);
}
async function survey(page,size,pool){
  await resize(page,size);
  return page.evaluate(({pool,size})=>{
    for(const z of zones){
      z.querySelector('.pd-streak b').textContent='12';
      z.querySelector('.pd-score b').textContent='4988';
      z.querySelector('.pd-health b').textContent='324 / 420';
    }
    const rows=pool.map((q,i)=>show(zones[i%4],q));
    return {size,rows};
  },{pool,size});
}
async function sample(page,spec,questions,shot){
  await resize(page,spec);
  const record=await page.evaluate(qs=>{
    const rows=zones.map((z,i)=>show(z,qs[i]));
    return {rows,issues:checkLayout(),layout:frame()};
  },questions);
  if(shot){
    // Mask the title glyphs alone, without disturbing flex or grid sizing.
    await shot('on');
    await page.evaluate(()=>zones.forEach(z=>z.querySelector('h2').style.visibility='hidden'));
    await shot('off');
    await page.evaluate(()=>zones.forEach(z=>z.querySelector('h2').style.visibility=''));
    assert.deepEqual(await page.evaluate(()=>frame().seats),record.layout.seats);
  }
  return {size:spec,...record};
}
async function live(page,edge,shot){
  // Unlike the text survey this leg uses the unmodified live questions.
  const step=ms=>page.evaluate(async n=>{stepBattle(n);await Promise.resolve();return frame()},ms);
  await resize(page,small);
  const start=await step(0),patrol=await step(1440),left=await step(2850);
  await step(4410);
  const rows=[await resize(page,[320,601,59,34,0]),await resize(page,small)];
  const charge=await step(382);
  await shot('spell');
  const session=edge?await page.context().newCDPSession(page):null;
  async function press(from,k){
    const touchPoints=from.seats.map((s,i)=>{
      const [x,y]=s.buttons[1].hits[k];
      return {x,y,id:i+1};
    });
    if(edge)await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints});
    else for(const {x,y} of touchPoints)await page.touchscreen.tap(x,y);
    return page.evaluate(()=>frame());
  }
  async function lift(){
    if(edge)await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  }
  const down=await press(charge,0),landscape=await resize(page,[601,320,0,15,34]);
  await lift();
  await step(200);
  const portrait=await resize(page,large),hit=await step(180),impact=await step(568);
  const short=await resize(page,[601,390,0,18,32]),returned=await resize(page,small);
  const fresh=await press(returned.sync,3);
  await lift();
  const final=await step(850),events=await page.evaluate(()=>window.events);
  return {start,patrol,left,rows,charge,down,landscape,portrait,hit,impact,small:short,returned,fresh,final,events};
}
async function run(browser,engine,kind,pool,probe){
  const base=kind==='prior',file=base?previous:trial,edge=engine==='chromium',errors=[],shots={};
  const test=labels.map(id=>pool.find(q=>q.id===id));
  let page=await open(browser,edge,file,errors);
  const shot=async key=>{
    const name=engine+'-'+kind+'-'+key+'.png';
    const bytes=await page.screenshot();
    shots[name]=sha(bytes);
    fs.writeFileSync(path.join(dir,name),bytes,{flag:'wx'});
  };
  const data={engine,kind,version:browser.version(),page:hash(file),sources:manifest(),errors,shots,
    bank:sha(JSON.stringify(pool)),samples:[],surveys:[]};
  if(!probe&&!base){
    data.live=await live(page,edge,shot);
    await page.close();
    page=await open(browser,edge,file,errors);
  }
  await page.evaluate(()=>stepBattle(4340));
  for(const size of [small,large,...(base?[]:extra)]){
    if(!probe&&[small,large].includes(size)){
      const result=await survey(page,size,pool);
      data.surveys.push(result);
      const min=i=>Math.min(...result.rows.map(r=>r.readings[i].font));
      console.log(engine,kind,size[0],'bank min',[0,1,2,3].map(min));
    }
    const record=await sample(page,size,test,!probe&&size[1]===601?key=>shot(size[0]+'-'+key):null);
    data.samples.push(record);
    console.log(engine,kind,size.slice(0,2),record.rows.map(r=>r.readings[0].font),
      record.layout.seats[0].question,record.issues.slice(0,2));
  }
  await page.close();
  assert.deepEqual(errors,[]);
  if(!probe)fs.writeFileSync(path.join(dir,engine+'-'+kind+'.json'),JSON.stringify(data)+'\n',{flag:'wx'});
}
async function main(){
  const mode=process.argv[2],pool=bank();
  if(mode==='--bank')return process.stdout.write(JSON.stringify(pool));
  assert.ok(['--probe','--capture'].includes(mode),'choose --probe, --capture or --bank');
  const probe=mode==='--probe',html=build();
  fs.mkdirSync(dir,{recursive:true});
  if(fs.existsSync(trial))assert.equal(hash(trial),sha(html));
  else fs.writeFileSync(trial,html,{flag:'wx'});
  console.log('trial',hash(trial));
  const local=path.join(root,'.build/webkit-check');
  process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.join(local,'browsers');
  const api=require(require.resolve('playwright',{paths:[local]}));
  for(const engine of ['chromium','webkit']){
    const browser=await api[engine].launch(engine==='chromium'?{channel:'msedge'}:{});
    try{
      for(const kind of (probe?['trial']:['prior','trial'])){
        const file=path.join(dir,engine+'-'+kind+'.json');
        if(fs.existsSync(file)){
          const existing=JSON.parse(read(file));
          assert.deepEqual(existing.sources,manifest());
          assert.equal(existing.page,hash(kind==='trial'?trial:previous));
          console.log('reused',engine,kind);
        }else await run(browser,engine,kind,pool,probe);
      }
    }finally{await browser.close()}
  }
}
main().catch(error=>{console.error(error.stack.slice(0,500));process.exitCode=1});
