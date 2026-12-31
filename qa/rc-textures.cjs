// Inject only the controls for the test. All painting and caching use the packaged code.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto'),{pathToFileURL}=require('node:url');
const root=path.resolve(__dirname,'..');
const playwright=require(path.join(root,'.build/webkit-check/node_modules/playwright'));
const hash=buf=>createHash('sha256').update(buf).digest('hex');
const marker='reset(profile.last,profile.deck);';

function install(){
 window.exerciseTextures=()=>{
  const plants=[0,1,2].map(i=>unitImage(plantIllustrations[i]));
  const textures=()=>plants.map(p=>engine.textureFor(p).texture);
  reset(1);game.phase='play';game.plants=[];
  for(let i=0;i<45;i++)put(i%3,Math.floor(i/COLS),i%COLS);
  const frames=[];
  let reference;
  function snapshot(stage){
   skillPanel(game.plants[0]);
   const icons=[...sheet.querySelectorAll('.skill-item canvas')];
   const bytes=icons.map(canvas=>canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data);
   reference??=bytes.slice(0,3);
   const filled=bytes.map(data=>{
    let count=0;
    for(let i=3;i<data.length;i+=4)if(data[i]>128)count++;
    return count;
   });
   frames.push({stage,cells:icons.length,minInk:Math.min(...filled),ink:filled.slice(0,3),
    distinct:new Set(icons.slice(0,3).map(c=>c.toDataURL())).size,
    matching:bytes.filter((data,i)=>icons[i].dataset.id===String(i%3)&&
     reference[i%3].length===data.length&&data.every((v,j)=>v===reference[i%3][j])).length});
  }
  snapshot('baseline');
  profile.best.fill(3);profile.open=50;
  profile.cards.splice(0,profile.cards.length,...Profile.rewards.flat());
  atlas(home,false);atlas(home,true);lineup(50,home);
  // Reproduce a discarded surface and a delayed loss notification separately.
  const old=textures();
  for(const tile of old){
   const ctx=tile.getContext('2d');
   ctx.clearRect(0,0,tile.width,tile.height);
   Object.defineProperty(ctx,'isContextLost',{value:()=>true,configurable:true});
  }
  snapshot('lost');
  const fresh=textures();
  for(const tile of old)tile.dispatchEvent(new Event('contextlost'));
  const steady=textures();
  snapshot('late-event');
  for(const tile of steady){
   tile.getContext('2d').clearRect(0,0,tile.width,tile.height);
   tile.dispatchEvent(new Event('contextlost'));
  }
  snapshot('event-only');
  const last=textures();
  const changes=(a,b)=>a.filter((tile,i)=>tile!==b[i]).length;
  return {names:plants.map(p=>p.dataset.clay),frames,
   changes:[changes(old,fresh),changes(fresh,steady),changes(steady,last)]};
 };
}

async function run(){
 const rc=path.join(root,'.build/rc320-r2');
 const out=path.join(rc,process.argv[2]||'textures');
 assert.match(path.basename(out),/^textures(-\d+)?$/);
 assert.equal(path.dirname(out),rc);
 const pin=fs.readFileSync(path.join(rc,'release/build.sha256'),'utf8').trim();
 const control=fs.readFileSync(path.join(root,'.build/rc320/release/萌芽保卫战.html'));
 const report={build:pin,script:hash(fs.readFileSync(__filename)),runs:[]};
 fs.mkdirSync(out);
 for(const name of ['chromium','webkit']){
  const browser=await playwright[name].launch(name==='chromium'?{channel:'msedge'}:{});
  try{
   const extract=fs.readFileSync(path.join(rc,'suite-main',name==='chromium'?'apk.html':'ipa.html'));
   assert.equal(hash(extract),pin);
   for(const [kind,html] of [['negative',control],['release',extract]]){
    const entry=path.join(out,name+'-'+kind+'.html');
    assert.equal(html.toString().split(marker).length,2);
    fs.writeFileSync(entry,html.toString().replace(marker,()=>'('+install.toString()+')();'+marker));
    const page=await browser.newPage({viewport:{width:844,height:390},hasTouch:true});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    try{
     await page.goto(pathToFileURL(entry).href);
     const row={name,kind,version:browser.version(),build:hash(html),fixture:hash(fs.readFileSync(entry)),errors,
      ...await page.evaluate(()=>window.exerciseTextures())};
     report.runs.push(row);
     fs.writeFileSync(path.join(out,'summary.json'),JSON.stringify(report,null,2)+'\n');
     console.log(name,kind,row.changes,row.frames.map(f=>[f.distinct,f.minInk,f.matching]));
     assert.deepEqual(errors,[]);
     assert.deepEqual(row.names,['plant-sunflower','plant-peashooter','plant-snowpea']);
     for(const f of row.frames){
      assert.equal(f.cells,45);
      if(kind==='negative'&&f.stage!=='baseline'){
       assert.deepEqual(f.ink,[0,0,0]);assert.equal(f.matching,0);assert.equal(f.distinct,1);
      }else{
       assert.ok(f.minInk>0);assert.equal(f.matching,45);assert.equal(f.distinct,3);
      }
     }
     assert.deepEqual(row.changes,kind==='negative'?[0,0,0]:[3,0,3]);
    }finally{await page.close()}
   }
  }finally{await browser.close()}
 }
}
module.exports={install};
if(require.main===module)run().catch(error=>{console.error(error);process.exitCode=1});
