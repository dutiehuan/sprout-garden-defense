'use strict';
// Offline, isolated wave-label experiment. Only the progress() body changes.
// The packaged game and the previous candidate are never written here.
const fs=require('node:fs'), path=require('node:path'), assert=require('node:assert/strict');
const {createHash}=require('node:crypto'), {pathToFileURL}=require('node:url');
const {compareComposite,unobscured}=require('../turn-wave.cjs');
const root=path.resolve(__dirname,'../..'), base=path.join(root,'.build/sprout-1855/wave-dense');
const out=path.join(root,'.build/sprout-readability/wave');
const read=file=>fs.readFileSync(file,'utf8');
const digest=x=>createHash('sha256').update(x).digest('hex');
const write=(name,data)=>{
  const f=path.join(out,name);
  if(fs.existsSync(f))assert.ok(fs.readFileSync(f).equals(Buffer.from(data)),'saved evidence differs: '+name);
  else fs.writeFileSync(f,data,{flag:'wx'});
  return digest(data);
};
const change=`function progress(){
 const n=game.wave||1,progress=game.ratio||0;
 // At small square projections reserve room for the whole caption.
 // Hold the right edge and the bottom of the plaque still. Keep the flag
 // and tick marks round, even when the usable track becomes shorter.
 const extra=vertical&&!tall?clamp(Math.ceil(11*ratio/scale)-22,0,20):0;
 const start=139+5.5*extra,width=438-start,cy=26+extra*.5;
 if(tall)at(25,1453,1.65);else if(vertical)at(432,40-extra);else at(641,17,.88);
 wood(0,0,470,57+extra,25);box(9,8,452,37+extra,18,'#713c20','#954d21',2);
 label('第 '+n+' / 4 波',70+extra*2.75,cy,22+extra,'#fff6c4','#4d281c',3);
 box(start-4,cy-12,width+8,24,12,'#452719','#f6b759',2);
 box(start,cy-9,width,18,9,'#63442e');
 if(progress>0){let w=max(9,width*progress);box(start,cy-9,w,18,9,grad(cy-9,18,'#e5ff8b','#9ae83c','#51ac29'));box(start+4,cy-7,w-8,4,2,'#eeffab')}
 for(let marker of game.markers){let x=start+width*marker/game.total;line(x,cy-7,x,cy+6,'#382415ad',3);disk(x,cy,3.5,'#ffde92',brown,1.5)}
 flag(437,cy-7,1.12);end()
}
`;
const release=read(path.join(root,'萌芽保卫战.html'));
assert.equal(digest(release),'6840f43ff8fb6d9c74ecc465864ccc68a16e237d723936a1a2fad1c9ec9507f8');
const original=release.slice(release.indexOf('function progress(){'),release.indexOf('const topIDs='));
assert.ok(original&&release.split(original).length===2);
const candidate=release.replace(original,()=>change);
const archiveProbe=read(path.join(base,'chromium.html'));
assert.equal(digest(archiveProbe),'3a53cc43b15b3448694e2b1fc713841c8578f89919043d68572de6d5a0ee13c1');
assert.equal(archiveProbe,read(path.join(base,'webkit.html')));
const probe=archiveProbe.replace(original,()=>change);
const marker='reset(profile.last,profile.deck);';
assert.ok(probe.startsWith(candidate.slice(0,candidate.indexOf(marker))) && probe.endsWith(candidate.slice(candidate.indexOf(marker))));
const pw=require(require.resolve('playwright',{paths:[path.join(root,'.build/webkit-check')]}));
const frames=[1200,3200,7180,7560,9190];
async function capture(engine){
  const file=engine+'.json', archive=read(path.join(base,file));
  const info={engine,release:digest(release),page:digest(candidate),probe:digest(probe),
    script:digest(fs.readFileSync(__filename)),helper:digest(fs.readFileSync(path.join(__dirname,'../turn-wave.cjs'))),
    baseline:digest(archive),dpr:2,viewport:[320,480]};
  if(fs.existsSync(path.join(out,file))){
    const saved=JSON.parse(read(path.join(out,file)));
    assert.deepEqual(saved.info,info);
    return console.log(engine,'retained');
  }
  const browser=await pw[engine].launch(engine==='chromium'?{channel:'msedge'}:{});
  const rows=[],errors=[];
  try {
    assert.equal(browser.version(),JSON.parse(archive).version);
    const page=await browser.newPage({offline:true,isMobile:true,hasTouch:true,
      deviceScaleFactor:2,viewport:{width:320,height:480}});
    page.on('pageerror',e=>errors.push(e.name));
    page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push('network')});
    await page.goto(pathToFileURL(path.join(out,'probe.html')).href);
    for(const frame of frames){
      const before=await page.evaluate(n=>{
        for(const name of ['top','bottom'])document.documentElement.style.setProperty('--safe-'+name,'0px');
        return replayDense(n);
      },frame);
      assert.ok(before.plants.some(([r,c])=>!r&&!c),'no plant at 0,0');
      await page.evaluate(()=>turnWave.arm([0,24,0,24]));
      await page.touchscreen.tap(45,214);
      const data=await page.evaluate(()=>turnWave.immediate());
      assert.deepEqual(data.tap,{trusted:true,type:'touch',primary:true});
      assert.deepEqual(data.cells,before.plants.filter(([r,c])=>r||c));
      assert.deepEqual([data.repaints,data.previous,data.actual,data.safe],[1,'tall','square',[0,24,320,432]]);
      const images={};
      const recorder={evaluate:page.evaluate.bind(page),addStyleTag:page.addStyleTag.bind(page),
        async screenshot(options){
          const buf=await page.screenshot(options);
          const key=['on','off','reference-on','reference-off'][Object.keys(images).length];
          images[key]=write(engine+'-'+frame+'-'+key+'.png',buf);
          return buf;
        }};
      data.composite=await compareComposite(recorder,data.labels);
      assert.ok(unobscured(data.composite));
      const [l,t,r,b]=data.labels[0].bounds;
      console.log(engine,frame,data.labels.map(v=>v.value).join(' '),'height',b-t+.5,'edges',l,r);
      rows.push({frame,before,data,images});
    }
    assert.deepEqual(errors,[]);
    write(file,JSON.stringify({info,version:browser.version(),rows,errors},null,2)+'\n');
  } finally {await browser.close()}
}
async function main(){
  fs.mkdirSync(out,{recursive:true});
  console.log('candidate',write('波数试验.html',candidate));
  write('probe.html',probe);
  for(const engine of ['chromium','webkit'])await capture(engine);
}
main().catch(e=>{console.error(e.message.slice(0,300),e.stack.split('\n').slice(-2));process.exitCode=1});
