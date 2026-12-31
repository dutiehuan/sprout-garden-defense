// Isolated four-player experiment, derived from the long-text HTML only.
// Reuse the same instrumentation and battle clock, with larger bottom insets.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url'),{createHash}=require('node:crypto');
const root=path.resolve(__dirname,'../..'),out=path.join(root,'.build/sprout-readability/turn');
const local=path.join(root,'.build/webkit-check');
process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.join(local,'browsers');
const pw=require(require.resolve('playwright',{paths:[local]}));
const base=path.join(out,'../arena/萌芽保卫战-长题试验.html');
const file=path.join(out,'萌芽保卫战-四席旋屏试验.html');
const sha=data=>createHash('sha256').update(data).digest('hex');
const hash=f=>sha(fs.readFileSync(f));
const read=f=>fs.readFileSync(f,'utf8').replaceAll('\r\n','\n');
const input=name=>read(path.join(root,name));
const names=['qa/arena-drag.cjs','qa/arena-layout.cjs','qa/arena-responsive.cjs','tests/people-ui.cjs',
  'src/people-screen.js','src/study.js',...['turn.cjs','arena.cjs','arena.css','inset.css','settle.css'].map(f=>'qa/readability/'+f)];
const inputs=Object.fromEntries(names.map(f=>[f,hash(path.join(root,f))]));
const portrait=b=>[320,601,47,b,0],small=portrait(52),large=[390,601,47,48,0];
const plan=[[601,320,0,15,34],[390,601,47,34,0],...[34,35,40,48,49,50,51,52,34].map(portrait)];
function build(){
  assert.equal(hash(base),'4ba85e9e1d72950169862cbbd40212ef8854b125148311a2a92d6f7302c75106');
  let html=read(base);
  const css=input(names[8]),ui=input(names[4]);
  assert.equal(html.split(css).length,2);
  assert.equal(html.split(ui).length,2);
  const add="  window.addEventListener('keydown',onKey);";
  const remove="    window.removeEventListener('keydown',onKey);";
  const patch=[
    '  let fitFrame=0;',
    '  function queueFit(){',
    '    if(fitFrame)return;',
    '    fitFrame=requestAnimationFrame(()=>{',
    '      fitFrame=0;',
    '      if(!closed&&!paused&&!ended)zones.forEach(fitPeopleText);',
    '    });',
    '  }',
    "  if(count===4)window.addEventListener('resize',queueFit);"
  ].join('\n');
  const changed=ui.replace(add,add+'\n'+patch).replace(remove,
    remove+"\n    window.removeEventListener('resize',queueFit);\n    if(fitFrame)cancelAnimationFrame(fitFrame);");
  assert.ok(changed.includes(patch)&&changed.includes('cancelAnimationFrame(fitFrame)'));
  html=html.replace(css,()=>[css,input(names[9]),input(names[10])].join('\n')).replace(ui,()=>changed);
  if(fs.existsSync(file))assert.equal(hash(file),sha(html));
  else fs.writeFileSync(file,html,{flag:'wx'});
}
function code(name,func){
  const found=input(name).match(new RegExp('^(?:async )?function '+func+'\\([^\\n]*\\{[\\s\\S]+?^\\}', 'm'));
  assert.ok(found,func);
  return found[0];
}
// Bind only named helpers from the pinned collector. Its main() is never evaluated.
assert.equal(inputs[names[7]],'85b4de5b55ad295d037050c800117f500b6d4d6347d261960c13fcdcadd18061');
const helpers=['open','live','resize','fields','bank','survey'].map(fn=>code(names[7],fn)).join('\n');
const {open,live,bank,survey}=new Function('code','pathToFileURL','small','large','assert','require',
  '"use strict";\n'+helpers+'\nreturn {open,live,bank,survey}')(code,pathToFileURL,small,large,assert,require);
async function collect(browser,engine){
  const edge=engine==='chromium',errors=[],images={},rows=[],pool=bank();
  const page=await open(browser,edge,file,errors);
  const record=async tag=>{
    const name=engine+'-settle-'+tag+'.png',data=await page.screenshot();
    fs.writeFileSync(path.join(out,name),data,{flag:'wx'});
    images[name]=sha(data);
  };
  const game=await live(page,edge,record);
  await page.close();
  const screen=await open(browser,edge,file,errors);
  await screen.evaluate('window.snapshot=takeLayout;window.stress='+code(names[3],'stress')+
    ';window.prepare='+code(names[6],'prepare'));
  await screen.evaluate(async spec=>{prepare(spec);await paint();await paint()},portrait(34));
  for(const size of plan){
    await screen.evaluate(s=>arm(s),size);
    const [width,height]=size;
    if(screen.viewportSize().width!==width||screen.viewportSize().height!==height)
      await screen.setViewportSize({width,height});
    await screen.waitForFunction(()=>window.done!==null);
    const row=await screen.evaluate(()=>window.done);
    rows.push(row);
    console.log(engine,size.join('/'),row.snapshots.map(x=>x.issues.length).join('/'),
      row.snapshots.at(-1).text.map(t=>t[0].font).join('/'));
    if(size[3]===52){
      await recordText('on',false);
      await recordText('off',true);
      await screen.evaluate(()=>zones.forEach(z=>z.querySelector('h2').style.visibility=''));
      assert.deepEqual(await screen.evaluate(()=>snapshot().seats),row.snapshots.at(-1).layout.seats);
    }
  }
  async function recordText(tag,hide){
    if(hide)await screen.evaluate(()=>zones.forEach(z=>z.querySelector('h2').style.visibility='hidden'));
    const name=engine+'-settle-'+tag+'.png',data=await screen.screenshot();
    fs.writeFileSync(path.join(out,name),data,{flag:'wx'});
    images[name]=sha(data);
  }
  const measurements=await survey(screen,small,pool);
  const layout=await screen.evaluate(()=>frame());
  await screen.close();
  assert.deepEqual(errors,[]);
  return {engine,kind:'settle',page:hash(file),script:hash(__filename),inputs,errors,version:browser.version(),
    rows,images,game,measurements,layout,bank:sha(JSON.stringify(pool))};
}
async function main(){
  build();
  for(const engine of ['chromium','webkit']){
    const dest=path.join(out,engine+'-settle.json');
    if(fs.existsSync(dest)){
      const data=JSON.parse(read(dest));
      assert.equal(data.page,hash(file));
      assert.equal(data.script,hash(__filename));
      assert.deepEqual(data.inputs,inputs);
      continue;
    }
    const browser=await pw[engine].launch(engine==='chromium'?{channel:'msedge'}:{});
    try{
      const data=await collect(browser,engine);
      fs.writeFileSync(dest,JSON.stringify(data)+'\n',{flag:'wx'});
    }finally{await browser.close()}
  }
}
main().catch(e=>{console.error(e.stack.slice(0,385));process.exitCode=1});
