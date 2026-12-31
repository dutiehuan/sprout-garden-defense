// From the repository root: node qa/parallel-multi/probe.cjs chromium reference [existing-page] [tag]
// Use an existing offline page. Only the two arena integration points are
// inserted in the temporary test copy. No package or shared entry is written.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process'),{createHash}=require('node:crypto');
const base=path.resolve(__dirname,'../..');
const [engine,suite='reference',input='.build/rc352/close/pre/pilot.html',tag='check']=process.argv.slice(2);
assert.ok(['chromium','webkit'].includes(engine));
assert.ok(['reference','questions','skill-rotation','ui'].includes(suite));
assert.match(tag,/^[a-z0-9_-]+$/);
const out=path.join(__dirname,tag,engine,suite);
const read=f=>fs.readFileSync(path.resolve(base,f),'utf8');
const sha=s=>createHash('sha256').update(s).digest('hex');
const source=f=>read('src/'+f).replaceAll('\r\n','\n');
const html=read(input),css=source('people-layout.css'),details=source('people-garden.js');
const call='peopleGardenFinish(c,{W,H,foot,platform,wide,duel,glow,oval,shape,grass,flower});';
function once(s,marker,addition){
  assert.equal(s.split(marker).length,2,'Missing or duplicate anchor '+marker);
  return s.replace(marker,()=>addition);
}
let preview=html;
assert.ok(html.includes(source('people-battle.css')),'Use a page with matching people-battle.css');
if(!html.includes('function peopleGardenFinish(')){
  assert.ok(html.includes(source('people-art.js')),'Use a page with matching people-art.js');
  preview=once(preview,'function peopleScenery(canvas){',details+'\nfunction peopleScenery(canvas){');
  const end='c.fillRect(0,413,W,87);';
  preview=once(preview,end,end+'\n    '+call);
}else{
  // The release bundler can strip single-line comments and leading spaces.
  const compact=s=>s.replace(/^[ \t]*(?:\/\/[^\n]*)?/gm,'').trim();
  assert.ok(html.includes(call)&&compact(html).includes(compact(details)));
}
if(!html.includes(css)){
  const marker=source('people-battle.css');
  preview=once(preview,marker,marker+'\n'+css);
}
fs.mkdirSync(out,{recursive:true});
const test='tests/people-'+suite+'.cjs',entry=path.join(out,'layout-preview.html');
const injected=path.join(out,suite==='ui'?engine+'-play.html':suite==='skill-rotation'?'clock.html':'probe.html');
assert.ok(!fs.existsSync(injected),'Choose a fresh tag for this run');
const metadata={input,version:html.match(/name="application-version" content="([^"]+)"/)[1],
 baseline:sha(html),preview:sha(preview),css:sha(css),garden:sha(details),test,testSHA256:sha(read(test)),engine};
fs.writeFileSync(entry,preview,{flag:'wx'});
try{
  // Run the upstream tests in memory. Retarget only the assertion on the
  // evidence directory. Keep all geometry, timing and input checks intact.
  let script=read(test);
  if(suite!=='ui')script=once(script,"path.resolve(__dirname,'../.build')","path.resolve(__dirname,'../qa/parallel-multi')");
  if(suite==='reference'){
    // Sample live geometry, including the vitals and answer key sizes.
    script=once(script,'row.clean=await snap(\'ready\');',String.raw`
   row.clean=await snap('ready');
   row.layout=await page.evaluate(()=>{
    const rect=el=>{const {x,y,width,height}=el.getBoundingClientRect();return {x,y,width,height}};
    const first=s=>document.querySelector(s);
    const parts=['.pd-title strong span','.pd-vitals','.pd-id','.pd-health','.pd-streak','.pd-score','.pd-skill','.people-choice b','.people-choice span'];
    const all=s=>[...document.querySelectorAll(s)];
    const hud=rect(first('.pd-hud')),field=rect(first('.people-boss-zone'));
    const stage=rect(first('.people-boss-stage')),meter=rect(first('.pd-vitals .pd-meter'));
    const controls=all('.people-choice').map(rect);
    const avatars=all('.pa-plant').map(el=>({plant:rect(el),tag:rect(el.querySelector('span'))}));
    const checks=[];
    const inside=(a,b)=>a.x>=b.x-1&&a.x+a.width<=b.x+b.width+1&&a.y>=b.y-1&&a.y+a.height<=b.y+b.height+1;
    if(Math.abs(meter.x+meter.width/2-innerWidth/2)>1)checks.push('meter off centre');
    for(const {tag} of avatars)if(!inside(tag,field))checks.push('plant tag clipped');
    for(const zone of all('.people-player-zone')){
      const boxes=[...zone.querySelectorAll('.pd-info>*')].map(rect);
      for(const [i,a] of boxes.entries()){
        if(!a.width||!a.height||!inside(a,rect(zone)))checks.push('status clipped '+i);
        for(const b of boxes.slice(i+1))if(Math.min(a.x+a.width,b.x+b.width)>Math.max(a.x,b.x)+1&&
          Math.min(a.y+a.height,b.y+b.height)>Math.max(a.y,b.y)+1)checks.push('status overlap '+i);
      }
    }
    return {field,hud,stage,meter,controls,avatars,checks,
     sampled:Object.fromEntries(parts.map(s=>[s,{...rect(first(s)),font:parseFloat(getComputedStyle(first(s)).fontSize)}]))};
   });
   row.issues.push(...row.layout.checks);
   `);
  }
  const proc=spawnSync(process.execPath,['-',engine,entry,out],{
    input:script,cwd:path.join(base,'tests'),encoding:'utf8',windowsHide:true,maxBuffer:1024*1024*4,
    env:{...process.env,ARENA_TEST_DIR:out,NODE_PATH:path.join(base,'.build/webkit-check/node_modules'),
      PLAYWRIGHT_BROWSERS_PATH:path.join(base,'.build/webkit-check/browsers')}
  });
  if(proc.error)throw proc.error;
  const log=proc.stdout+proc.stderr;
  fs.writeFileSync(path.join(out,'test.log'),log);
  metadata.exit=proc.status;
  fs.writeFileSync(path.join(out,'input.json'),JSON.stringify(metadata,null,2)+'\n');
  console.log(engine,suite,proc.status,log.slice(-1250));
  process.exitCode=proc.status??1;
}finally{
  // Test HTML contains embedded game assets, so do not keep it in QA.
  for(const target of [entry,injected])if(fs.existsSync(target))fs.unlinkSync(target);
}
