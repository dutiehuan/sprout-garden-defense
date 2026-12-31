// node qa/rc-audio.cjs <RC entry.html> <new directory under .build>
// Reuse the original render sequence. The new signal contract applies only to
// a visible suspended clock. A hidden page or revoked system focus still cuts hard.
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {createHash}=require('node:crypto');
const root=path.resolve(__dirname,'..');
const {chromium}=require(require.resolve('playwright',{paths:[path.join(root,'.build/webkit-check')]}));
const digest=data=>createHash('sha256').update(data).digest('hex');
const pageBytes=fs.readFileSync(process.argv[2]);
const out=path.resolve(process.argv[3]);
assert.ok(out.startsWith(path.join(root,'.build')+path.sep)&&!fs.existsSync(out));
const source=fs.readFileSync(path.join(root,'src/audio.js'),'utf8').replaceAll('\r\n','\n');
assert.equal(pageBytes.toString().split(source).length,2);
const fixture=fs.readFileSync(path.join(__dirname,'audio-focus.cjs'),'utf8');
// The original clock only implemented resume(). Closing a visible test page
// now delivers pagehide and visibilitychange, both of which may suspend it.
const mockPoint="async resume() { this.state = 'running'; resumes++; }";
const original=fixture.slice(fixture.indexOf('async function render('),fixture.indexOf('async function main()'));
assert.equal(original.split(mockPoint).length,2);
const render=original.replace(mockPoint,mockPoint+", async suspend() { this.state = 'suspended'; }");
const audit={build:digest(pageBytes),module:digest(source),fixture:digest(fixture),render:digest(render),script:digest(fs.readFileSync(__filename)),rows:[]};
async function run(){
 const browser=await chromium.launch({channel:'msedge',args:['--mute-audio']});
 audit.browser=browser.version();
 fs.mkdirSync(out,{recursive:true});
 try{
  for(const rate of [44100,48000,96000]){
   let reference;
   for(const mode of ['clean','notice','combat','gesture']){
    const page=await browser.newPage({offline:true});
    const errors=[];
    page.on('pageerror',e=>errors.push({mode,rate,error:e.stack?.slice(0,420)||e.name}));
    await page.addScriptTag({content:"'use strict';\n"+source+'\n'+render});
    const {channels,...row}=await page.evaluate(args=>render(args),{rate,mode});
    await page.close();
    assert.deepEqual(errors,[]);
    const bytes=Buffer.concat(channels.map(c=>Buffer.from(c,'base64')));
    const file=rate+'-'+mode+'.f32';
    fs.writeFileSync(path.join(out,file),bytes,{flag:'wx'});
    const [master,effects,music]=channels.map(c=>new Float32Array(Uint8Array.from(Buffer.from(c,'base64')).buffer));
    const [start,stop,fresh]=row.frames;
    assert.ok(row.cleared&&row.fresh&&row.visible&&row.sameTrack&&row.running);
    assert.deepEqual(row.counts,[mode==='clean'?0:5,0,3]);
    assert.equal(fresh-stop,128);
    assert.equal(row.delayed,mode==='clean'?0:1);
    assert.equal(row.resumes,mode==='gesture'?1:0);
    reference??=[master,effects,music];
    let step=0,pre=0,post=0,tail=0,peak=0;
    for(let i=0;i<master.length;i++){
     assert.ok(Number.isFinite(master[i]+effects[i]+music[i]));
     assert.ok(Math.abs(master[i]-effects[i]-music[i])<1e-6);
     assert.equal(music[i],reference[2][i]);
     if(i>=start&&i<stop)pre=Math.max(pre,Math.abs(master[i]-master[i-1]));
     if(i>=stop&&i<fresh){
      if(effects[i])tail=i-stop+1;
      step=Math.max(step,Math.abs(master[i]-master[i-1]));
     }
     if(i>=fresh){
      post=Math.max(post,Math.abs(master[i]-reference[0][i]),Math.abs(effects[i]-reference[1][i]));
      peak=Math.max(peak,Math.abs(effects[i]));
     }
     if(i<start||i>=fresh+Math.floor(rate/4))assert.equal(effects[i],0);
    }
    assert.ok(post<1e-6&&peak>.01);
    const cut=Math.abs(music[stop]-master[stop-1]);
    const actual=Math.abs(master[stop]-master[stop-1]);
    console.log(rate,mode,{cut,actual,pre,step,tail,post});
    if(mode!=='clean')assert.ok(tail>0&&tail<=Math.ceil(rate/1000)+1&&step<pre&&actual<cut);
    audit.rows.push({...row,file,sha256:digest(bytes),cut,actual,pre,step,tail,post,peak});
   }
  }
 }finally{await browser.close()}
 fs.writeFileSync(path.join(out,'audit.json'),JSON.stringify(audit,null,2)+'\n');
}
run().catch(e=>{console.error(e);process.exitCode=1});
