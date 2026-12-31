// Save the old font, post-inset geometry and ResizeObserver result separately.
// Neither observers nor animation frames are proof of screen presentation.
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'), path=require('node:path');
const {createHash}=require('node:crypto');
const {pathToFileURL}=require('node:url');
const root=path.resolve(__dirname,'../..'), out=path.join(root,'.build/sprout-readability/turn');
const local=path.join(root,'.build/webkit-check');
process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.join(local,'browsers');
const pw=require(require.resolve('playwright',{paths:[local]}));
const read=file=>fs.readFileSync(file,'utf8').replaceAll('\r\n','\n');
const hash=file=>createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const primary=path.join(out,'../arena/萌芽保卫战-长题试验.html');
const ref='4ba85e9e1d72950169862cbbd40212ef8854b125148311a2a92d6f7302c75106';
assert.equal(hash(primary),ref);
const view=[320,601,47,34,0];
const plan=[[601,320,0,15,34],[390,601,47,34,0],view,...[35,40,48,34].map(b=>[320,601,47,b,0])];
const helpers=['qa/arena-drag.cjs','qa/arena-layout.cjs','tests/people-ui.cjs','src/people-screen.js'];
const inputs=Object.fromEntries(helpers.map(key=>[key,hash(path.join(root,key))]));
const get=(i,name)=>read(path.join(root,helpers[i])).match(new RegExp('^function '+name+'\\([^\\n]*\\{[\\s\\S]+?^\\}', 'm'))[0];

function prepare(start){
  const root=document.querySelector('main');
  const zones=[...document.querySelectorAll('.people-player-zone')];
  window.insets=spec=>['top','bottom','x'].forEach((name,i)=>root.style.setProperty('--safe-'+name,spec[i+2]+'px'));
  window.paint=()=>new Promise(done=>requestAnimationFrame(done));
  window.record=phase=>{
    const rect=b=>[b.left,b.top,b.right,b.bottom];
    const layout=snapshot();
    const text=zones.map(zone=>[...zone.querySelectorAll('h2,.people-choice span')].map(node=>{
      const r=document.createRange();
      r.selectNodeContents(node);
      return {text:node.textContent,font:parseFloat(getComputedStyle(node).fontSize),
        box:rect(node.getBoundingClientRect()),lines:[...r.getClientRects()].map(rect)};
    }));
    return {phase,layout,text,issues:checkLayout(),side:parseFloat(root.style.getPropertyValue('--safe-x'))};
  };
  window.arm=size=>{
    const previous=record('before');
    window.done=null;
    function change(){
      if(innerWidth!==size[0]||innerHeight!==size[1])return;
      removeEventListener('resize',change);
      const snapshots=[previous];
      const ob=new ResizeObserver(()=>{
        snapshots.push(record('observer'));
        ob.disconnect();
      });
      ob.observe(zones[0]);
      insets(size);
      snapshots.push(record('sync'));
      (async()=>{
        for(let i=1;i<=3;i++){await paint();snapshots.push(record('frame'+i))}
        const replay=snapshots[1].layout.seats.flatMap(s=>s.buttons.flatMap(b=>b.hits.map(([x,y])=>{
          const hit=document.elementFromPoint(x,y)?.closest('.people-choice');
          return hit?[+hit.dataset.player,+hit.dataset.choice]:null;
        })));
        window.done={size,snapshots,replay};
      })();
    }
    if(innerWidth===size[0]&&innerHeight===size[1])change();
    else addEventListener('resize',change);
  };
  insets(start);
  stepBattle(0);stepBattle(9282);
  stress(false);
}
async function measure(browser,engine,kind,file){
  const edge=engine==='chromium', errors=[];
  const page=await browser.newPage({offline:true,isMobile:true,hasTouch:true,deviceScaleFactor:2,
    viewport:{width:320,height:601}});
  page.setDefaultTimeout(8000);
  page.on('pageerror',e=>errors.push(e.name));
  page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push('network')});
  await page.addInitScript('('+get(0,'install')+')()');
  await page.goto(pathToFileURL(file).href);
  for(const sel of ['.menu-item.people','[data-action=mode]'])await page.locator(sel).tap();
  if(edge){
    await page.locator('[data-action=fullscreen]').tap();
    await page.waitForFunction(()=>document.fullscreenElement===document.documentElement);
  }
  await page.locator('[data-action=switch]').tap();
  await page.evaluate('window.snapshot='+get(1,'snapshot')+';window.checkLayout='+get(2,'check')+
    ';window.fitText='+get(3,'fitPeopleText')+';window.stress='+get(2,'stress'));
  await page.evaluate(prepare,view);
  await page.evaluate(async()=>{await paint();await paint()});
  const rows=[];
  for(const size of plan){
    await page.evaluate(s=>arm(s),size);
    const [width,height]=size;
    if(page.viewportSize().width!==width||page.viewportSize().height!==height)
      await page.setViewportSize({width,height});
    await page.waitForFunction(()=>window.done!==null);
    const row=await page.evaluate(()=>window.done);
    rows.push(row);
    const last=row.snapshots.at(-1);
    console.log(engine,kind,size.slice(0,4),row.snapshots.map(s=>s.phase+'='+s.issues.length).join(' '),
      last.text.map(t=>t[0].font),last.layout.seats[0].question[1]-size[1]/2);
  }
  await page.close();
  assert.deepEqual(errors,[]);
  return {engine,kind,version:browser.version(),page:hash(file),script:hash(__filename),inputs,errors,rows};
}
async function main(){
  const kind=process.argv[2];
  assert.ok(['base','guard'].includes(kind));
  fs.mkdirSync(out,{recursive:true});
  let file=primary;
  if(kind==='guard'){
    const anchor=read(path.join(__dirname,'arena.css')), css=read(path.join(__dirname,'guard.css'));
    assert.equal(read(primary).split(anchor).length,2);
    const html=read(primary).replace(anchor,()=>anchor+'\n'+css);
    file=path.join(out,'萌芽保卫战-安全区试验.html');
    if(fs.existsSync(file))assert.equal(read(file),html);
    else fs.writeFileSync(file,html,{flag:'wx'});
  }
  for(const engine of ['chromium','webkit']){
    const dest=path.join(out,engine+'-'+kind+'.json');
    if(fs.existsSync(dest)){
      const saved=JSON.parse(read(dest));
      assert.equal(saved.page,hash(file));
      assert.equal(saved.script,hash(__filename));
      assert.deepEqual(saved.inputs,inputs);
      console.log('retained',engine,kind);
      continue;
    }
    const browser=await pw[engine].launch(engine==='chromium'?{channel:'msedge'}:{});
    try{
      const data=await measure(browser,engine,kind,file);
      fs.writeFileSync(dest,JSON.stringify(data)+'\n',{flag:'wx'});
    }finally{await browser.close()}
  }
}
main().catch(err=>{console.error(err.stack.slice(0,450));process.exitCode=1});
