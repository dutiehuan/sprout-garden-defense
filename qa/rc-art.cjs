// node qa/rc-art.cjs .build/rc320/release/萌芽保卫战.html .build/rc320/art
// Optional --captures <previous-output> resumes a failed audit for the same page.
// Browser captures use disposable profiles.
'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const {pathToFileURL} = require('node:url');
const {spawnSync} = require('node:child_process');
const root = path.resolve(__dirname, '..'), local = path.join(root,'.build/webkit-check');
const [pageFile,out] = process.argv.slice(2,4).map(p => path.resolve(p));
const captures = process.argv[4] === '--captures' ? path.resolve(process.argv[5]) : null;
assert.equal(process.argv.length, captures ? 6 : 4);
assert.ok(out.startsWith(path.join(root,'.build')+path.sep) && !fs.existsSync(out));
const sha = file => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const load = file => JSON.parse(fs.readFileSync(path.join(out,file),'utf8'));
const build = sha(pageFile);
process.env.NODE_PATH = path.join(local,'node_modules');
process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.join(local,'browsers');
const pw = require(require.resolve('playwright',{paths:[local,root]}));
const engines = ['chromium','webkit'];
const timings=[];

function run(name,cmd,args){
  const start = Date.now();
  const r = spawnSync(cmd,args,{cwd:root,encoding:'utf8',windowsHide:true});
  timings.push({name,started:new Date(start).toISOString(),elapsedMs:Date.now()-start,exitCode:r.status});
  fs.writeFileSync(path.join(out,'timings.json'),JSON.stringify(timings,null,2)+'\n');
  fs.writeFileSync(path.join(out,name+'.log'), r.stdout+r.stderr, {flag:'wx'});
  if(r.error)throw r.error;
  if(r.status!==0)throw Error('See '+name+'.log');
  assert.equal(sha(pageFile),build);
  console.log(r.stdout.trim());
}

async function verify(engine,audit){
  const browser = await pw[engine].launch(engine === 'chromium'?{channel:'msedge'}:{});
  const errors=[], views=[];
  try{
    const page=await browser.newPage({offline:true,viewport:{width:320,height:600}});
    page.on('pageerror',e=>errors.push(e.name));
    page.on('requestfailed',r=>errors.push(r.failure()?.errorText));
    await page.goto(pathToFileURL(path.join(out,'review.html')).href);
    assert.equal(await page.evaluate(()=>localStorage.length),0);
    const expected = audit.cards.map(c=>({name:c.key,verdict:'',note:''}));
    for(const [width,height] of [[320,600],[844,390],[1280,720]]){
      await page.setViewportSize({width,height});
      const result=await page.evaluate(async()=>{
        const images=[...document.images];
        await Promise.all(images.map(img=>img.decode()));
        const overflow=[document.documentElement,...document.querySelectorAll('article,figure,header')].filter(n=>n.scrollWidth>n.clientWidth+1);
        return {count:images.length,cards:document.querySelectorAll('article').length,overflow:overflow.length};
      });
      assert.deepEqual(result,{count:128,cards:24,overflow:0});
      views.push({width,height,...result});
    }
    const [file]=await Promise.all([page.waitForEvent('download'),page.click('#export')]);
    const exported=JSON.parse(fs.readFileSync(await file.path(),'utf8'));
    assert.deepEqual(exported,{build,rows:expected});
    assert.equal(await page.evaluate(()=>localStorage.length),0);
    assert.deepEqual(errors,[]);
    return {engine,browser:browser.version(),views,blankExport:expected.length,errors};
  }finally{await browser.close()}
}

async function main(){
  fs.mkdirSync(out,{recursive:true});
  if(captures){
    const previous = JSON.parse(fs.readFileSync(path.join(captures,'timings.json'),'utf8'));
    assert.deepEqual(previous.map(t=>t.name),['verify-art',...engines,'audit']);
    assert.notEqual(previous.at(-1).exitCode,0);
    for(const t of previous.slice(0,-1)){
      assert.equal(t.exitCode,0);
      if(engines.includes(t.name)){
        const folder=path.join(captures,t.name);
        const record=JSON.parse(fs.readFileSync(path.join(folder,'art.json'),'utf8'));
        assert.equal(record.sha256,build);
        assert.equal(record.engine,t.name);
        assert.deepEqual(record.errors,[]);
        fs.cpSync(folder,path.join(out,t.name),{recursive:true});
      }
      fs.copyFileSync(path.join(captures,t.name+'.log'),path.join(out,t.name+'.log'));
      timings.push({...t,reusedFrom:path.relative(root,captures)});
      console.log('REUSE',t.name,build);
    }
  }else{
    run('verify-art','python',['-B','-X','utf8','tests/verify-art.py']);
    for(const engine of engines){
      run(engine,process.execPath,['tests/art-integration.cjs',engine,pageFile,path.join(out,engine)]);
    }
  }
  run('audit','python',['-B','-X','utf8','qa/rc-art.py',pageFile,out]);
  const audit=load('audit.json');
  assert.equal(audit.build,build);
  const validation={build,engines:[],files:{}};
  for(const engine of engines)validation.engines.push(await verify(engine,audit));
  assert.equal(sha(pageFile),build);
  for(const file of fs.readdirSync(out,{recursive:true})){
    const f=path.join(out,file);
    if(fs.statSync(f).isFile())validation.files[file.split(path.sep).join('/')]=sha(f);
  }
  fs.writeFileSync(path.join(out,'validation.json'),JSON.stringify(validation,null,2)+'\n',{flag:'wx'});
  console.log(build,'2 offline browsers, 3 sizes each, 24 blank decisions per export');
}
main().catch(e=>{console.error(e);process.exitCode=1});
