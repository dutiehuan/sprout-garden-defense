// Isolate the title-track change. No call to older collectors' main().
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url'),{createHash}=require('node:crypto');
const root=path.resolve(__dirname,'../..'),out=path.join(root,'.build/sprout-readability/turn');
const local=path.join(root,'.build/webkit-check');
process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.join(local,'browsers');
const pw=require(require.resolve('playwright',{paths:[local]}));
const base=path.join(out,'萌芽保卫战-四席旋屏试验.html'),file=path.join(out,'萌芽保卫战-题框定高试验.html');
const sha=data=>createHash('sha256').update(data).digest('hex');
const hash=f=>sha(fs.readFileSync(f));
const read=f=>fs.readFileSync(f,'utf8').replaceAll('\r\n','\n');
const sources=['qa/arena-drag.cjs','qa/arena-layout.cjs','tests/people-ui.cjs','src/people-screen.js',
  'qa/readability/turn.cjs','qa/readability/settle.css','qa/readability/threshold.css','qa/readability/inset.cjs'];
const inputs=Object.fromEntries(sources.map(f=>[f,hash(path.join(root,f))]));
const source=i=>read(path.join(root,sources[i]));
const get=(i,name)=>source(i).match(new RegExp('^(?:async )?function '+name+'\\([^\\n]*\\{[\\s\\S]+?^\\}', 'm'))[0];
const portrait=b=>[320,601,47,b,0],start=portrait(34);
const plan=[...[35,34,0,21,33,34.34375,34.5,34.75,35,40,47,48,49,50,51,52,34].map(portrait),
  [320,610,47,52,0],[320,611,47,52,0]];
assert.equal(inputs[sources[7]],'cd747d5aa413be50f54377ce1fb2810d54a123f7e8b6a02ca88257fbd2821633');
const capture=new Function('get','start','pathToFileURL','assert','hash','__filename','inputs',
  '"use strict";return '+get(7,'capture'))(get,start,pathToFileURL,assert,hash,__filename,inputs);
async function main(){
  assert.equal(hash(base),'361495a0a65a091e595ed80fc64af53e6682c947c5770649f4e049898186140f');
  const html=read(base),anchor=source(5);
  assert.equal(html.split(anchor).length,2);
  const trial=html.replace(anchor,()=>anchor+'\n'+source(6));
  if(fs.existsSync(file))assert.equal(hash(file),sha(trial));
  else fs.writeFileSync(file,trial,{flag:'wx'});
  for(const engine of ['chromium','webkit']){
    const dest=path.join(out,engine+'-threshold.json');
    if(fs.existsSync(dest)){
      const d=JSON.parse(read(dest));
      assert.equal(d.page,hash(file));
      assert.equal(d.script,hash(__filename));
      assert.deepEqual(d.inputs,inputs);
      continue;
    }
    const browser=await pw[engine].launch(engine==='chromium'?{channel:'msedge'}:{});
    try{
      const data=await capture(browser,engine,'threshold',file,plan);
      fs.writeFileSync(dest,JSON.stringify(data)+'\n',{flag:'wx'});
    }finally{await browser.close()}
  }
}
main().catch(e=>{console.error(e.stack.slice(0,350));process.exitCode=1});
