// Only the fixed-title page, with the large-inset input sequence and a
// separate per-seat stress deck. No record from any other page is copied.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url'),{createHash}=require('node:crypto');
const root=path.resolve(__dirname,'../..'),out=path.join(root,'.build/sprout-readability/turn');
const local=path.join(root,'.build/webkit-check');
process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.join(local,'browsers');
const pw=require(require.resolve('playwright',{paths:[local]}));
const file=path.join(out,'萌芽保卫战-题框定高试验.html');
const sha=data=>createHash('sha256').update(data).digest('hex');
const hash=f=>sha(fs.readFileSync(f));
const read=f=>fs.readFileSync(f,'utf8').replaceAll('\r\n','\n');
const names=['qa/arena-drag.cjs','qa/arena-layout.cjs','qa/arena-responsive.cjs','tests/people-ui.cjs',
  'src/people-screen.js','src/study.js','qa/readability/arena.cjs'];
const inputs=Object.fromEntries(names.map(f=>[f,hash(path.join(root,f))]));
const small=[320,601,59,52,0],large=[320,610,47,52,0];
function code(name,func){
  const found=read(path.join(root,name)).match(new RegExp('^(?:async )?function '+func+'\\([^\\n]*\\{[\\s\\S]+?^\\}', 'm'));
  assert.ok(found,func);
  return found[0];
}
assert.equal(hash(file),'8b9c9469c6a8287cec94e95c97cc386a79d4565edd053b08c5a6caa3b19ba073');
assert.equal(inputs[names[6]],'85b4de5b55ad295d037050c800117f500b6d4d6347d261960c13fcdcadd18061');
const helpers=['open','live','resize','fields','bank','survey'].map(fn=>code(names[6],fn)).join('\n');
const {open,live,bank,survey}=new Function('code','pathToFileURL','small','large','assert','require',
  '"use strict";\n'+helpers+'\nreturn {open,live,bank,survey}')(code,pathToFileURL,small,large,assert,require);
async function collect(browser,engine){
  const edge=engine==='chromium',errors=[],images={},pool=bank();
  const deck=pool.filter(q=>[...q.prompt].length>=26||q.choices.some(s=>[...s].length>=11));
  const page=await open(browser,edge,file,errors);
  const game=await live(page,edge,async tag=>{
    images[engine+'-cross-'+tag+'.png']=await page.screenshot();
  });
  await page.close();
  const screen=await open(browser,edge,file,errors);
  await screen.evaluate(()=>stepBattle(9282));
  const measurements=await survey(screen,small,deck.flatMap(q=>Array(4).fill(q)));
  const layout=await screen.evaluate(()=>frame());
  await screen.close();
  assert.deepEqual(errors,[]);
  console.log(engine,'targeted',deck.length,'seats',measurements.rows.length,
    'min',Math.min(...measurements.rows.map(q=>q.readings[0].font)),'events',game.events.length);
  const digests={};
  for(const [name,bytes] of Object.entries(images)){
    fs.writeFileSync(path.join(out,name),bytes,{flag:'wx'});
    digests[name]=sha(bytes);
  }
  return {engine,kind:'cross',page:hash(file),script:hash(__filename),inputs,errors,version:browser.version(),
    images:digests,game,measurements,layout,bank:sha(JSON.stringify(pool))};
}
async function main(){
  for(const engine of ['chromium','webkit']){
    const dest=path.join(out,engine+'-cross.json');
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
