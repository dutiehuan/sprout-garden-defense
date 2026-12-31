// node qa/rc-wave.cjs history .build/rc320/wave-history
// node qa/rc-wave.cjs candidate .build/rc320/wave-release <built.html>
// History is a causal experiment only. Candidate never reads a previous run.
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {createHash}=require('node:crypto'),{pathToFileURL}=require('node:url');
const {probe,compareComposite,unobscured}=require('./turn-wave.cjs');
const root=path.resolve(__dirname,'..'),local=path.join(root,'.build/webkit-check');
const pw=require(require.resolve('playwright',{paths:[local,root]}));
const [mode,destination,built]=process.argv.slice(2),out=path.resolve(destination);
const history=mode==='history';
assert.ok(history||mode==='candidate');
assert.ok(out.startsWith(path.join(root,'.build')+path.sep)&&!fs.existsSync(out));
const hash=b=>createHash('sha256').update(b).digest('hex');
const info={mode,dpr:2,inputs:{},scripts:{},versions:{},cases:[]};
function input(file,kind='inputs'){
 const b=fs.readFileSync(path.resolve(root,file));
 info[kind][path.relative(root,path.resolve(root,file)).replaceAll('\\','/')]=hash(b);
 return b.toString('utf8');
}
function write(filename,data){
 fs.writeFileSync(path.join(out,filename),data,{flag:'wx'});
 return hash(data);
}
function extract(name,left,right){
 const body=input(name,'scripts'),a=body.indexOf(left),b=body.indexOf(right,a);
 assert.ok(a>=0&&b>a);
 return body.slice(a,b).trim();
}
input(__filename,'scripts');
input('qa/turn-wave.cjs','scripts');
fs.mkdirSync(out,{recursive:true});
function sources(){
 if(history){
  const baseline=input('.build/sprout-1855/wave-dense/chromium.html');
  const enlarged=input('.build/sprout-readability/wave/probe.html');
  assert.equal(hash(baseline),'3a53cc43b15b3448694e2b1fc713841c8578f89919043d68572de6d5a0ee13c1');
  assert.equal(hash(enlarged),'5b1a488355d6683381c3b2645f1f4867da3a89233baa3bfd33586479a414941b');
  const strip=html=>html.replace(/function progress\(\)\{[\s\S]+?(?=const topIDs=)/,'');
  assert.equal(hash(strip(baseline)),hash(strip(enlarged)));
  // Change only the source of the old unitSprite drawImage. Keep target
  // transform, sprite rectangle and game logic intact.
  const direct='c.drawImage(image,-width/2,-height,width,height);';
  assert.equal(baseline.split(direct).length,2);
  const frozen=baseline.replace(direct,`
   if(!image.nativeTexture){
    const tile=document.createElement('canvas');
    tile.width=image.naturalWidth;tile.height=image.naturalHeight;
    tile.getContext('2d').drawImage(image,0,0);
    image.nativeTexture=tile;
   }
   c.drawImage(image.nativeTexture,-width/2,-height,width,height);`);
  return {baseline,enlarged,frozen};
 }
 const html=input(path.resolve(built)),marker='reset(profile.last,profile.deck);';
 info.build=hash(html);
 assert.equal(html.split(marker).length,2);
 const replay=extract('qa/wave-dense.cjs','function replay(campaign)','// [state index');
 const campaign=extract('tests/battle-render.cjs','function campaign(','window.fixedBattle=');
 const injection='('+probe.toString()+')();('+replay+')('+campaign+');';
 info.injection=hash(injection);
 return {candidate:html.replace(marker,()=>injection+marker)};
}
const rotated=[
 [7171,844,390,[47,0,0,21],[307,298],[4,0]],
 [7200,390,844,[0,47,0,34],[55,400],[0,0]],
 [7230,635,600,[12.5,15,29,35],[114,352],[2,0]],
 [9131,467,675,[16,25,20,25],[127,347],[1,1]],
 [9151,568,320,[0,0,24,18],[198,244],[4,1]],
 [9190,320,480,[0,24,0,24],[45,214],[0,0]]
];
const fixed=[1200,3200,7180,7560,9190].map(n=>[n,...rotated.at(-1).slice(1)]);
const routes={rotated,fixed,solo:[rotated.at(-1)]};
// Prime an unrelated, detached context before a *single* fixed-size replay.
// These are controlled intervention sizes, not a report of engine internals.
const prime={'plant-sunflower':.75,'plant-peashooter':.75,'plant-snowpea':.75,
 'plant-wallnut':.75,'plant-cherrybomb':.375,'zombie-normal':.375,'zombie-dancer':.375};
function primeSprites(scales){
 const scratch=document.createElement('canvas'),ctx=scratch.getContext('2d');
 scratch.width=scratch.height=512;
 for(const [name,scale] of Object.entries(scales)){
  const image=document.querySelector('img[data-clay="'+name+'"]');
  if(!image?.naturalWidth)throw Error('missing sprite '+name);
  ctx.drawImage(image,0,0,image.naturalWidth*scale,image.naturalHeight*scale);
 }
 // Flush only the scratch canvas. It is never attached or copied to the game.
 ctx.getImageData(0,0,512,512);
}
async function replayCase(browser,engine,variant,route,treatment='',scales={}){
 const key=[engine,variant,route,treatment].filter(Boolean).join('-');
 const viewport=route==='rotated'?{width:390,height:844}:{width:320,height:480};
 const page=await browser.newPage({offline:true,hasTouch:true,isMobile:true,deviceScaleFactor:2,viewport});
 const rows=[],errors=[];
 page.on('pageerror',e=>errors.push(e.name));
 page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push('network')});
 try{
  await page.goto(pathToFileURL(path.join(out,variant+'.html')).href);
  if(route==='solo')await page.evaluate(primeSprites,scales);
  for(const [frame,width,height,insets,point,cell] of routes[route]){
   await page.evaluate(()=>{for(const edge of ['left','top','right','bottom'])
    document.documentElement.style.setProperty('--safe-'+edge,'0px')});
   if(route==='rotated')await page.setViewportSize({width,height});
   const before=await page.evaluate(n=>replayDense(n),frame);
   const target=before.plants.findIndex(([r,c])=>r===cell[0]&&c===cell[1]);
   assert.notEqual(target,-1);
   await page.evaluate(a=>turnWave.arm(a),insets);
   await page.touchscreen.tap(...point);
   const data=await page.evaluate(()=>turnWave.immediate());
   assert.deepEqual(data.tap,{trusted:true,type:'touch',primary:true});
   assert.deepEqual([data.repaints,data.panel,data.pick],[1,'',null]);
   assert.deepEqual(data.cells,before.plants.filter((_,i)=>i!==target));
   const images={},prefix=key+'-'+frame;
   if(route==='solo'){
    images.on=write(prefix+'-on.png',await page.screenshot());
   }else{
    const recorder={evaluate:page.evaluate.bind(page),addStyleTag:page.addStyleTag.bind(page),
     async screenshot(options){
      const bytes=await page.screenshot(options);
      if(!history||frame===9190){
       const suffix=['on','off','reference-on','reference-off'][Object.keys(images).length];
       images[suffix]=write(prefix+'-'+suffix+'.png',bytes);
      }
      return bytes;
     }};
    data.composite=await compareComposite(recorder,data.labels);
    assert.ok(unobscured(data.composite));
   }
   rows.push({frame,width,height,insets,point,cell,before,data,images});
  }
  assert.deepEqual(errors,[]);
  info.cases.push({key,engine,variant,route,treatment,scales,errors,rows});
  console.log(key,rows.length);
 }finally{await page.close()}
}
async function main(){
 const pages=sources();
 info.pages=Object.fromEntries(Object.entries(pages).map(([name,html])=>[name,write(name+'.html',html)]));
 for(const engine of history?['chromium']:['chromium','webkit']){
  const browser=await pw[engine].launch(engine==='chromium'?{channel:'msedge'}:{});
  info.versions[engine]=browser.version();
  try{
   for(const variant of Object.keys(pages)){
    for(const route of ['rotated','fixed'])await replayCase(browser,engine,variant,route);
   }
   if(history){
    const solo=(name,scales)=>replayCase(browser,engine,'baseline','solo',name,scales);
    await solo('empty',{});
    await solo('small',Object.fromEntries(Object.keys(prime).map(name=>[name,.125])));
    for(const [name,scale] of Object.entries(prime))await solo(name,{[name]:scale});
    await solo('combined',prime);
   }
  }finally{await browser.close()}
 }
 write('capture.json',JSON.stringify(info,null,2)+'\n');
}
main().catch(e=>{console.error(e.stack.slice(0,450));process.exitCode=1});
