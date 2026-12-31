// node qa/wave-dense.cjs .build/sprout-1727 [chromium|webkit]
// Replay six archived game states, without starting a new timing run.
'use strict';
const fs=require('node:fs'), path=require('node:path'), assert=require('node:assert/strict');
const {createHash}=require('node:crypto'), {pathToFileURL}=require('node:url');
const {probe, compareComposite, unobscured}=require('./turn-wave.cjs');
const root=path.resolve(__dirname,'..'), base=path.resolve(process.argv[2]);
assert.ok(base.startsWith(path.join(root,'.build')+path.sep));
const local=path.join(root,'.build/webkit-check');
process.env.PLAYWRIGHT_BROWSERS_PATH ??= path.join(local,'browsers');
const pw=require(require.resolve('playwright',{paths:[local,root]}));
const hash=x=>createHash('sha256').update(x).digest('hex');
const read=file=>fs.readFileSync(path.join(base,file),'utf8').replace(/^\ufeff/,'');
const build=JSON.parse(read('pair.json')).current;
assert.equal(hash(fs.readFileSync(path.join(root,'萌芽保卫战.html'))),build);
for(const g of ['input','mobile','perf','dense-chromium','dense-webkit']){
 assert.equal(read(g+'.done').trim().toLowerCase(),build);
}
const sampler=read('check/tests/battle-render.cjs');
assert.equal(sampler,fs.readFileSync(path.join(root,'tests/battle-render.cjs'),'utf8'));
const campaign=sampler.slice(sampler.indexOf('function campaign('),sampler.indexOf('window.fixedBattle=')).trim();
assert.ok(campaign.startsWith('function campaign(')&&campaign.endsWith('}'));
const out=path.join(base,'wave-dense');
fs.mkdirSync(out,{recursive:true});

function replay(campaign){
 scheduleGardenFrame=()=>{};
 window.replayDense=(frame)=>{
  closePanel();
  const advance=campaign(true);
  inGarden=true;resize();ambient=0;start();render();
  for(let n=0;n<frame;n++)advance(n);
  const g=game;
  const state=[g.time,g.plants.length,g.foes.length,g.shots.length,g.fx.length,g.drops.length,g.kills,
    g.wave,g.fx.filter(f=>f.kind==='spark').length,g.foes.some(e=>e.t>=48),g.gold,g.foes.reduce((s,e)=>s+e.hp,0)];
  gardenInput('card7');
  if(g.pick!==SHOVEL || g.phase!=='play')throw Error('no shovel in active game');
  render();
  return {state,plants:g.plants.map(p=>[p.row,p.col]),remaining:Math.ceil(g.times[3]-g.time),warning:g.warning};
 };
}
// [state index, viewport width, height, safe area set during pointerdown, row, column]
const cases=[
 [0,844,390,[47,0,0,21],4,0],
 [29,390,844,[0,47,0,34],0,0],
 [59,635,600,[12.5,15,29,35],2,0],
 [60,467,675,[16,25,20,25],1,1],
 [80,568,320,[0,0,24,18],4,1],
 [119,320,480,[0,24,0,24],0,0]
];
function project(width,height,[l,t,r,b],row,col){
 const w=width-l-r,h=height-t-b;
 const tall=100*w<69*h, v=100*w<108*h;
 const W=v?1216:1440,H=tall?1940:v?1230:864,k=Math.min(w/W,h/H);
 const x=l+w/2+((v?116:340)+112*(col+.5)-W/2)*k;
 const y=t+h/2+((tall?822:v?458:166)+118*(row+.5)-H/2)*k;
 return {safe:[l,t,w,h],layout:tall?'tall':v?'square':'wide',point:[Math.round(x),Math.round(y)]};
}
async function run(engine){
 assert.ok(['chromium','webkit'].includes(engine));
 const html=read(engine==='chromium'?'apk.html':'ipa.html'), marker='reset(profile.last,profile.deck);';
 const record=JSON.parse(read('release-'+engine+'/battle.json'));
 assert.equal(record.builds[1].sha256,build);
 assert.deepEqual([record.scenario,record.errors,record.starts],['crossing',[],[7171,9131]]);
 assert.equal(hash(html),build);assert.equal(html.split(marker).length,2);
 const instrument=html.replace(marker,()=>'('+probe.toString()+')();('+replay.toString()+')('+campaign+');'+marker);
 const entry=path.join(out,engine+'.html'), reportFile=path.join(out,engine+'.json');
 const script=hash(fs.readFileSync(__filename));
 if(fs.existsSync(reportFile)){
  const old=JSON.parse(fs.readFileSync(reportFile,'utf8'));
  if(old.complete&&old.build===build&&old.script===script&&old.page===hash(instrument)){
   console.log(engine,'retaining previously completed sample');return;
  }
  if(old.complete)throw Error('retain prior evidence in a different directory');
  fs.renameSync(reportFile,path.join(out,engine+'-incomplete-'+Date.now()+'.json'));
 }
 fs.writeFileSync(entry,instrument);
 const browser=await pw[engine].launch(engine==='chromium'?{channel:'msedge'}:{});
 const result={engine,version:browser.version(),build,script,page:hash(instrument),dpr:2,rows:[],errors:[],complete:false};
 try{
  assert.equal(result.version,record.version);
  const page=await browser.newPage({isMobile:true,hasTouch:true,deviceScaleFactor:2,viewport:{width:390,height:844}});
  await page.context().setOffline(true);
  page.on('pageerror',e=>result.errors.push(e.message));
  await page.goto(pathToFileURL(entry).href);
  for(const [index,width,height,insets,row,col] of cases){
   await page.evaluate(()=>{for(const edge of ['left','top','right','bottom'])
    document.documentElement.style.setProperty('--safe-'+edge,'0px')});
   await page.setViewportSize({width,height});
   const frame=record.starts[Math.floor(index/60)]+index%60;
   const before=await page.evaluate(n=>replayDense(n),frame);
   assert.deepEqual(before.state,record.states[index],'state '+index);
   const want=project(width,height,insets,row,col);
   const target=before.plants.findIndex(([r,c])=>r===row&&c===col);
   assert.notEqual(target,-1,'target plant '+row+','+col+' at '+index);
   await page.evaluate(a=>turnWave.arm(a),insets);
   await page.touchscreen.tap(...want.point);
   const data=await page.evaluate(()=>turnWave.immediate());
   const files=[];
   const item={index,width,height,insets,row,col,point:want.point,before,data,files};
   result.rows.push(item);
   assert.deepEqual(data.tap,{trusted:true,type:'touch',primary:true});
   assert.deepEqual([data.repaints,data.safe,data.actual,data.pick,data.panel],[1,want.safe,want.layout,null,'']);
   assert.deepEqual(data.cells,before.plants.filter((_,i)=>i!==target));
   const wave=before.state[7], kills=before.state[6];
   const caption=wave===4?'最后一波':(before.warning?'末波 ':'下一波 ')+
    String(Math.floor(before.remaining/60)).padStart(2,'0')+':'+String(before.remaining%60).padStart(2,'0');
   assert.deepEqual(data.labels.map(v=>v.value),['第 '+wave+' / 4 波','击退 '+kills+' / 97',caption]);
   assert.ok(data.labels.every(l=>l.covered===0&&l.painted>0&&l.gapCss>0));
   // Capture the exact four full screenshots used by compareComposite for offline rechecking.
   const recorder={
    evaluate:page.evaluate.bind(page),addStyleTag:page.addStyleTag.bind(page),
    async screenshot(options){
     const bytes=await page.screenshot(options);
     const name=engine+'-'+index+'-'+['on','off','reference-on','reference-off'][files.length]+'.png';
     fs.writeFileSync(path.join(out,name),bytes);
     files.push({name,sha256:hash(bytes)});
     return bytes;
    }
   };
   data.composite=await compareComposite(recorder,data.labels);
   assert.ok(unobscured(data.composite),JSON.stringify(data.composite));
   console.log(engine,frame,want.layout,kills,'kills,',before.state[4],'effects, removed',row,col);
  }
  assert.deepEqual(result.errors,[]);
  result.complete=true;
 }finally{
  fs.writeFileSync(reportFile,JSON.stringify(result,null,2)+'\n');
  await browser.close();
 }
}
(async()=>{for(const e of process.argv[3]?[process.argv[3]]:['chromium','webkit'])await run(e)})()
 .catch(e=>{console.error(e);process.exitCode=1});
