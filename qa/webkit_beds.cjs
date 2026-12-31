// node qa/webkit_beds.cjs verifies existing data without starting a browser.
// One exclusive capture into a fresh directory only. Never calls the R2 sampler.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const {root,dir,hash,read,control,plans,starts,order,inputs,pageFor,variant}=require('./bed_fixture.cjs');
const file=name=>path.join(dir,name);
const raw='records.json';
const html=(plan,pixels)=>plan+(pixels?'-pixels':'')+'.html';
const jobs=[...order.map(job=>({...job,pixels:false})),...plans.map(plan=>({pair:null,plan,pixels:true}))];
const write=(name,data)=>fs.writeFileSync(file(name),data,{flag:'wx'});
const now=()=>new Date().toISOString();

function build(){
 const manifest={...inputs,collector:hash(read(__filename)),variants:{},pages:{}};
 const pages={};
 for(const plan of plans){
  manifest.variants[plan]=hash(variant(plan));
  for(const pixels of [false,true]){
   const name=html(plan,pixels);
   pages[name]=pageFor(plan,pixels);
   manifest.pages[name]=hash(pages[name]);
  }
 }
 return {pages,manifest};
}
function checkRow(row,index){
 const {pair,plan,pixels}=jobs[index];
 assert.deepEqual(row.job,{pair,plan,pixels});
 assert.deepEqual(row.errors,[]);
 assert.equal(row.phase,'play');
 assert.equal(row.opacity,'1');
 assert.equal(row.visible,true);
 assert.deepEqual(row.size,control.sizes['844x390']);
 assert.deepEqual(row.balances,[50,100]);
 assert.deepEqual(row.states,control.states);
 const flips=[];
 for(const [i,state] of row.states.entries()){
  const before=i%60?row.states[i-1][10]:row.balances[i/60],after=state[10];
  const slots=row.costs.flatMap((price,n)=>(price>before)!==(price>after)?[n]:[]);
  if(slots.length)flips.push({i,before,after,slots});
 }
 assert.deepEqual(flips,control.crossings);
 assert.ok(Number.isFinite(row.initial)&&row.initial>=0);
 assert.equal(row.warmups.length,48);
 assert.equal(row.frames.length,120);
 const samples=[];
 for(const [i,start] of starts.entries()){
  const win=[...row.warmups.slice(i*24,i*24+24),...row.frames.slice(i*60,i*60+60)];
  for(const [k,f] of win.entries()){
   assert.equal(f.frame,start-24+k);
   assert.ok([f.begin,f.end,f.raf].every(Number.isFinite));
   assert.ok(f.ms>=0&&f.ms===f.end-f.begin);
   const last=samples.at(-1);
   if(last)assert.ok(f.begin>=last.end&&f.raf>last.raf,'bad clock order');
   samples.push(f);
  }
 }
 assert.equal(Boolean(row.pixels),pixels);
 if(pixels)assert.deepEqual(row.pixels.trace.map(t=>t.frame),samples.map(f=>f.frame));
}

async function capture({manifest,pages}){
 const local=path.join(root,'.build/webkit-check');
 process.env.PLAYWRIGHT_BROWSERS_PATH=path.join(local,'browsers');
 const {webkit}=require(path.join(local,'node_modules/playwright'));
 assert.ok(fs.existsSync(webkit.executablePath()),'missing local WebKit');
 fs.mkdirSync(dir);
 for(const [name,page] of Object.entries(pages))write(name,page);
 write('manifest.json',JSON.stringify(manifest,null,2));
 const browser=await webkit.launch();
 try{
  assert.equal(browser.version(),control.version);
  for(const [index,job] of jobs.entries()){
   const {plan,pixels}=job,errors=[],start=now();
   const page=await browser.newPage({viewport:{width:844,height:390},deviceScaleFactor:2});
   page.on('pageerror',e=>errors.push(e.message));
   let result;
   try{
    await page.goto(pathToFileURL(file(html(plan,pixels))).href);
    result=await page.evaluate(starts=>window.fixedBattle({split:false,starts,crossing:true}),starts);
   }finally{await page.close()}
   const row={job,start,end:now(),version:browser.version(),errors,...result};
   fs.appendFileSync(file('runs.jsonl'),JSON.stringify(row)+'\n',{flag:index?'a':'wx'});
   checkRow(row,index);
   console.log(index+1,'/',jobs.length,plan,pixels?'pixels':'timed');
  }
 }finally{await browser.close()}
 write(raw,JSON.stringify({manifest:hash(read(file('manifest.json'))),runs:hash(read(file('runs.jsonl')))},null,2));
}
function verify({manifest,pages}=build()){
 const record=JSON.parse(read(file(raw)));
 assert.deepEqual(JSON.parse(read(file('manifest.json'))),manifest);
 assert.equal(hash(read(file('manifest.json'))),record.manifest);
 for(const [name,page] of Object.entries(pages))assert.equal(hash(read(file(name))),hash(page));
 const lines=read(file('runs.jsonl'));
 assert.equal(hash(lines),record.runs);
 const rows=lines.trimEnd().split('\n').map(line=>JSON.parse(line));
 assert.equal(rows.length,jobs.length);
 let end=0;
 const clocks=new Set();
 for(const [index,row] of rows.entries()){
  assert.equal(row.version,control.version);
  assert.ok(Date.parse(row.start)>=end&&Date.parse(row.end)>Date.parse(row.start));
  end=Date.parse(row.end);
  checkRow(row,index);
  for(const i of [0,60]){
   const key=hash(JSON.stringify(row.frames.slice(i,i+60).map(f=>[f.raf,f.begin,f.end])));
   assert.ok(!clocks.has(key),'duplicate timing window');
   clocks.add(key);
  }
 }
 return {rows,record};
}
async function main(){
 const args=process.argv.slice(2);
 const built=build();
 if(args.length){
  assert.deepEqual(args,['--capture']);
  await capture(built);
 }
 const {rows,record}=verify(built);
 console.log(control.version,rows.length-2,'timed runs, 2 pixel replays, raw',record.runs);
}
module.exports={verify,checkRow};
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1});
