// node tests/skill-impact-render.cjs chromium|webkit .build/out entry.html
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url'),{createHash}=require('node:crypto');
const [kind,dir,input]=process.argv.slice(2),out=path.resolve(dir);
assert.ok(['chromium','webkit'].includes(kind)&&out.startsWith(path.resolve(__dirname,'../.build')+path.sep));
const source=fs.readFileSync(input,'utf8'),marker='reset(profile.last,profile.deck);';
assert.equal(source.split(marker).length,2);
function fixture(){
 scheduleGardenFrame=()=>{};
 window.impactProbe=()=>{
  closePanel();Math.random=seeded(755);reset(50);inGarden=true;resize();
  game.phase='play';game.drops=[];game.shots=[];
  const checks=[],chargeFrames=[],samples=[],original=c;
  const tile=document.createElement('canvas');
  tile.width=1440;tile.height=864;
  c=tile.getContext('2d',{willReadFrequently:true});
  c.lineCap=c.lineJoin='round';
  // Sweep through the moving edge star, including its lowest point
  // directly above a damaged plant's health bar, and both lawn edges.
  game.plants=[];
  const casters=[put(0,0,0,false),put(1,4,8,false)];
  for(let i=-1;i<48;i++){
   game.aiming=i<0;
   for(const [j,p] of casters.entries()){
    p.windup=i<0?null:{manual:j===0,left:(48-i)/60};
   }
   c.clearRect(0,0,tile.width,tile.height);
   drawSkillState();
   for(const p of casters){
    const pixels=c.getImageData(p.x-61,p.y-64,122,128).data;
    let lit=0,leak=0;
    for(let k=3;k<pixels.length;k+=4)if(pixels[k]>5){
     const x=p.x-61+floor(k/4)%122,y=floor(k/(4*122))-64;
     lit++;
     if(x<L||x>=R||y>=42||y< -58)leak++;
    }
    chargeFrames.push({frame:i,plant:p.t,lit,leak});
   }
  }
  game.aiming=false;
  for(const seed of seeds)for(const manual of [false,true]){
   game.plants=[];game.foes=[];game.fx=[];game.ticket=1;
   const row=manual?0:4,p=put(seed.id,row,manual?8:0,false);
   p.hp-=60;spawn(row,10,p.x+30);
   if(!signatureCast(p,manual))throw Error(seed.name);
   const title=game.fx.length-1,cast=game.fx[title];
   engine.stepParticles(game.fx,.08,false);
   const state={};
   prepareWorld(state);const m=c.getTransform();end();
   c.clearRect(0,0,tile.width,tile.height);
   drawSkillImpacts(title);
   const data=c.getImageData(0,midY(row)-92,tile.width,184).data;
   let lit=0,leak=0;
   for(let i=3;i<data.length;i+=4)if(data[i]>5){
    const y=floor(i/(4*tile.width))-92,x=floor(i/4)%tile.width;
    lit++;
    if(x<L||x>=R||(y>=42&&y<=57))leak++;
   }
   checks.push({seed:seed.id,type:cast.impact.type,tier:cast.impact.tier,manual,lit,leak,
    recoil:Math.hypot(m.e,m.f),shake:cast.impact.shake});
   if(manual&&seed.id===57){
    c=original;render();samples.push(view.toDataURL().split(',')[1]);
    c=tile.getContext('2d');
   }
  }
  c=original;
  return {checks,chargeFrames,samples};
 };
}
async function main(){
 fs.mkdirSync(out,{recursive:true});
 const file=path.join(out,'impact.html'),errors=[];
 fs.writeFileSync(file,source.replace(marker,()=>'('+fixture.toString()+')();'+marker));
 const browser=await require('playwright')[kind].launch(kind==='chromium'?{channel:'msedge'}:{});
 try{
  for(const reducedMotion of ['reduce','no-preference']){
   const page=await browser.newPage({viewport:{width:844,height:390},deviceScaleFactor:2,reducedMotion});
   page.on('pageerror',e=>errors.push(e.message));
   await page.goto(pathToFileURL(file).href);
   await page.waitForFunction(()=>typeof window.impactProbe==='function');
   const {checks,chargeFrames,samples}=await page.evaluate(()=>impactProbe());
   await page.close();
   const sha256=createHash('sha256').update(source).digest('hex');
   fs.writeFileSync(path.join(out,reducedMotion+'.png'),Buffer.from(samples[0],'base64'));
   fs.writeFileSync(path.join(out,reducedMotion+'.json'),JSON.stringify({kind,sha256,reducedMotion,checks,chargeFrames,errors},null,2));
   assert.deepEqual(errors,[]);assert.equal(checks.length,116);
   assert.equal(chargeFrames.length,98);
   for(const row of chargeFrames)assert.ok(row.lit>500&&row.leak===0,JSON.stringify(row));
   for(const row of checks){
    assert.ok(row.lit>1500&&row.leak===0,JSON.stringify(row));
    assert.equal(row.recoil>0,row.shake&&reducedMotion!=='reduce',JSON.stringify(row));
    assert.ok(row.recoil<4);
   }
   console.log(kind,reducedMotion,sha256,'116 casts, min pixels',Math.min(...checks.map(r=>r.lit)),'max recoil',Math.max(...checks.map(r=>r.recoil)));
  }
 }finally{await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1});
