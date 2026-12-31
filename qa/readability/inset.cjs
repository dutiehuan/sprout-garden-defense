// New page and missing subpixel probes only. Never run the old collectors.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {pathToFileURL}=require('node:url');
const root=path.resolve(__dirname,'../..'),out=path.join(root,'.build/sprout-readability/turn');
const local=path.join(root,'.build/webkit-check');
process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.join(local,'browsers');
const pw=require(require.resolve('playwright',{paths:[local]}));
const read=f=>fs.readFileSync(f,'utf8').replaceAll('\r\n','\n');
const sha=data=>createHash('sha256').update(data).digest('hex');
const hash=f=>sha(fs.readFileSync(f));
const base=path.join(out,'../arena/萌芽保卫战-长题试验.html');
const inset=path.join(out,'萌芽保卫战-旋屏修订试验.html');
const sources=['qa/arena-drag.cjs','qa/arena-layout.cjs','tests/people-ui.cjs','src/people-screen.js',
  'qa/readability/turn.cjs','qa/readability/arena.css','qa/readability/inset.css'];
const inputs=Object.fromEntries(sources.map(f=>[f,hash(path.join(root,f))]));
const source=i=>read(path.join(root,sources[i]));
const get=(i,name)=>source(i).match(new RegExp('^function '+name+'\\([^\\n]*\\{[\\s\\S]+?^\\}', 'm'))[0];
const portrait=b=>[320,601,47,b,0],start=portrait(34);
const finer=[34.3125,34.34375,34.375].map(portrait);
const series=[[601,320,0,15,34],[390,601,47,34,0],start,...[35,40,48,34].map(portrait),
  ...finer,...[36,47,49,50,52].map(portrait),[390,601,59,48,0],[320,602,47,48,0],[375,680,44,48,0]];
function build(){
  assert.equal(hash(base),'4ba85e9e1d72950169862cbbd40212ef8854b125148311a2a92d6f7302c75106');
  let html=read(base);
  function replace(old,value){
    assert.equal(html.split(old).length,2,'expected exactly one anchor');
    html=html.replace(old,()=>value);
  }
  replace(source(5),source(5)+'\n'+source(6));
  // Refit on the window event as well as on later element-only changes.
  // The observer remains responsible for final safe area and canvas sizes.
  const add="  window.addEventListener('keydown',onKey);";
  const remove="    window.removeEventListener('keydown',onKey);";
  const ui=source(3);
  assert.ok(ui.includes(add)&&ui.includes(remove));
  replace(ui,ui.replace(add,add+"\n  if(count===4)window.addEventListener('resize',resize);")
               .replace(remove,remove+"\n    window.removeEventListener('resize',resize);"));
  if(fs.existsSync(inset))assert.equal(hash(inset),sha(html));
  else fs.writeFileSync(inset,html,{flag:'wx'});
}
async function capture(browser,engine,kind,file,plan){
  const errors=[];
  const page=await browser.newPage({offline:true,isMobile:true,hasTouch:true,deviceScaleFactor:2,
    viewport:{width:320,height:601}});
  page.setDefaultTimeout(8000);
  page.on('pageerror',e=>errors.push(e.name));
  page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push('network')});
  await page.addInitScript('('+get(0,'install')+')()');
  await page.goto(pathToFileURL(file).href);
  for(const s of ['.menu-item.people','[data-action=mode]'])await page.locator(s).tap();
  if(engine==='chromium'){
    await page.locator('[data-action=fullscreen]').tap();
    await page.waitForFunction(()=>document.fullscreenElement===document.documentElement);
  }
  await page.locator('[data-action=switch]').tap();
  await page.evaluate('window.snapshot='+get(1,'snapshot')+';window.checkLayout='+get(2,'check')+
    ';window.fitText='+get(3,'fitPeopleText')+';window.stress='+get(2,'stress')+
    ';window.prepare='+get(4,'prepare'));
  await page.evaluate(async size=>{await document.fonts.ready;prepare(size);await paint();await paint()},start);
  const rows=[],shots={};
  for(const size of plan){
    await page.evaluate(s=>arm(s),size);
    const [width,height]=size;
    if(page.viewportSize().width!==width||page.viewportSize().height!==height)
      await page.setViewportSize({width,height});
    await page.waitForFunction(()=>window.done!==null);
    const row=await page.evaluate(()=>window.done);
    rows.push(row);
    const last=row.snapshots.at(-1);
    console.log(engine,kind,size.join('/'),row.snapshots.map(x=>x.issues.length).join('/'),
      last.text.map(t=>t[0].font).join('/'),last.layout.seats[0].question[1]-height/2);
    if(kind==='inset'&&width===320&&height===601&&size[3]===48){
      for(const tag of ['on','off']){
        if(tag==='off')await page.evaluate(()=>document.querySelectorAll('main h2').forEach(el=>el.style.visibility='hidden'));
        const bytes=await page.screenshot();
        shots[engine+'-48-'+tag+'.png']=bytes;
      }
      await page.evaluate(()=>document.querySelectorAll('main h2').forEach(el=>el.style.visibility=''));
      assert.deepEqual(await page.evaluate(()=>snapshot().seats),last.layout.seats);
    }
  }
  await page.close();
  assert.deepEqual(errors,[]);
  const images={};
  for(const [name,bytes] of Object.entries(shots)){
    fs.writeFileSync(path.join(out,name),bytes,{flag:'wx'});
    images[name]=sha(bytes);
  }
  return {engine,kind,page:hash(file),script:hash(__filename),inputs,errors,version:browser.version(),images,rows};
}
async function main(){
  build();
  for(const engine of ['chromium','webkit']){
    for(const [kind,file,plan] of [['fine',base,finer],['inset',inset,series]]){
      const dest=path.join(out,engine+'-'+kind+'.json');
      if(fs.existsSync(dest)){
        const d=JSON.parse(read(dest));
        assert.equal(d.script,hash(__filename));
        assert.equal(d.page,hash(file));
        assert.deepEqual(d.inputs,inputs);
        console.log('retained',engine,kind);
        continue;
      }
      const browser=await pw[engine].launch(engine==='chromium'?{channel:'msedge'}:{});
      try{
        const data=await capture(browser,engine,kind,file,plan);
        fs.writeFileSync(dest,JSON.stringify(data)+'\n',{flag:'wx'});
      }finally{await browser.close()}
    }
  }
}
main().catch(e=>{console.error(e.stack.slice(0,360));process.exitCode=1});
