// Diagnostic only. Compare the same combat draws with and without visible
// canvas output. Retain both clocks and all 24 warm-up frames for each wave.
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {createHash}=require('node:crypto'),{pathToFileURL}=require('node:url');
const root=path.resolve(__dirname,'..'),rc=path.join(root,'.build/rc320-r2');
const dir=path.join(rc,'presentation');
const input=path.join(rc,'perf/webkit-current-first/battle.json');
const hash=value=>createHash('sha256').update(value).digest('hex');
const read=file=>fs.readFileSync(file,'utf8');
const control=JSON.parse(read(input)),sampler=read(path.join(root,'tests/battle-render.cjs'));
const files=[path.join(rc,'../rc320/before/萌芽保卫战.html'),path.join(rc,'release/萌芽保卫战.html')];
const conditions=['previous-visible','current-visible','previous-transparent','current-transparent'];
// Each condition occupies each chronological slot once, with balanced transitions.
const order=[[0,1,3,2],[1,2,0,3],[2,3,1,0],[3,0,2,1]].flat().map(i=>conditions[i]);
function build(){
 const fixture=sampler.slice(sampler.indexOf('function fixture(){'),sampler.indexOf('function instrument(')).trim()
  .replace('start();render();','start();render();const warmups=[];')
  .replace('if(i<0)continue;', 'if(i<0){warmups.push({frame,raf,begin,end});continue;}')
  .replace('const sample={raf,','const sample={begin,end,raf,')
  .replace('return {frames,states,','return {opacity:getComputedStyle(view).opacity,warmups,frames,states,');
 const marker='reset(profile.last,profile.deck);';
 return files.map((file,i)=>{
  const source=read(file);
  assert.equal(hash(source),control.builds[i].sha256);
  assert.equal(source.split(marker).length,2);
  return source.replace(marker,()=>'('+fixture+')();'+marker);
 });
}
function check(row,index){
 assert.equal(row.tag,order[index]);
 assert.equal(row.opacity,row.tag.endsWith('-visible')?'1':'0');
 assert.deepEqual(row.states,control.states);
 assert.deepEqual(row.size,control.sizes['844x390']);
 assert.equal(row.phase,'play');
 assert.equal(row.frames.length,120);
 assert.equal(row.warmups.length,48);
 for(const [i,f] of row.warmups.entries())assert.equal(f.frame,(i<24?7147:9107)+i%24);
 for(const f of row.frames)assert.ok(f.end>=f.begin&&f.ms===f.end-f.begin);
}
function summary(rows){
 const q=(values,p=.95)=>[...values].sort((a,b)=>a-b)[Math.ceil(values.length*p)-1];
 const result=[];
 for(const tag of conditions){
  const runs=rows.filter(r=>r.tag===tag),gaps=[];
  for(const run of runs){
   const frames=run.frames.slice(60);
   for(const [i,f] of frames.slice(0,-1).entries()){
    const next=frames[i+1];
    assert.ok(next.begin>=f.end&&next.raf>f.raf);
    gaps.push({raf:next.raf-f.raf,begin:next.begin-f.begin,after:next.begin-f.end,ms:f.ms});
   }
  }
  assert.equal(gaps.length,236);
  const long=gaps.filter(g=>g.raf>25);
  result.push({tag,firstDraw7147:runs.map(r=>r.warmups[0].end-r.warmups[0].begin),
   p95raf:q(gaps.map(g=>g.raf)),p95begin:q(gaps.map(g=>g.begin)),p95after:q(gaps.map(g=>g.after)),
   p95work:q(gaps.map(g=>g.ms)),over25:long.length,shortWork:long.filter(g=>g.ms<=2).length,
   over25AtEntry:gaps.filter(g=>g.begin>25).length,
   peak9168:runs.map(r=>r.frames[60+37].ms)});
 }
 return result;
}
async function main(){
 const pages=build();
 const scriptHash=hash(fs.readFileSync(__filename)),inputHash=hash(fs.readFileSync(input));
 const raw=path.join(dir,'records.json'),report=path.join(dir,'summary.json');
 if(process.argv[2]==='--sample'){
  fs.mkdirSync(dir);
  const browser=await require(path.join(root,'.build/webkit-check/node_modules/playwright')).webkit.launch();
  const errors=[],rows=[];
  try{
   assert.equal(browser.version(),control.version);
   pages.forEach((p,i)=>fs.writeFileSync(path.join(dir,i+'.html'),p));
   for(const [index,tag] of order.entries()){
    const page=await browser.newPage({viewport:{width:844,height:390},deviceScaleFactor:2});
    page.on('pageerror',e=>errors.push(e.message));
    try{
     await page.goto(pathToFileURL(path.join(dir,tag.startsWith('current')?'1.html':'0.html')).href);
     const row=await page.evaluate(async tag=>{
      document.getElementById('game').style.setProperty('opacity',tag.endsWith('-visible')?'1':'0','important');
      return {tag,...await window.fixedBattle({split:false,starts:[7171,9131],crossing:true})};
     },tag);
     check(row,index);rows.push(row);
    }finally{await page.close()}
    if(index%4===3)console.log(index+1,'of',order.length);
   }
   assert.deepEqual(errors,[]);
   fs.writeFileSync(raw,JSON.stringify({scriptHash,inputHash,version:browser.version(),rows,errors}));
   fs.writeFileSync(report,JSON.stringify({raw:hash(read(raw)),rows:summary(rows)},null,2));
  }finally{await browser.close()}
 }
 const data=JSON.parse(read(raw));
 assert.equal(data.scriptHash,scriptHash);assert.equal(data.inputHash,inputHash);
 assert.deepEqual(data.errors,[]);assert.equal(data.version,control.version);
 assert.equal(data.rows.length,order.length);
 data.rows.forEach(check);
 pages.forEach((p,i)=>assert.equal(hash(read(path.join(dir,i+'.html'))),hash(p)));
 const rows=summary(data.rows);
 assert.deepEqual(JSON.parse(read(report)),{raw:hash(read(raw)),rows});
 console.log(JSON.stringify(rows));
}
main().catch(error=>{console.error(error);process.exitCode=1});
