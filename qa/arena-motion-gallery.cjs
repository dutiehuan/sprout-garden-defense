// node qa/arena-motion-gallery.cjs [--check]
// Read both completed runs. The offline viewer uses their original PNGs in place.
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const {createHash}=require('node:crypto');
const {seeds}=require('../src/roster.js');
const {candidateHtml}=require('../tests/arena-motion-fixture.cjs');
const root=path.resolve(__dirname,'..'),base=require('../tests/arena-motion-fixture.cjs').outputDir;
const out=path.join(base,'gallery'),entry=path.join(out,'index.html');
const engines=['chromium','webkit'];
const fixed={2:[2,4],3:[4,2,0],4:[4,2,0,1]};
const layouts=Object.keys(fixed).flatMap(n=>[n+'-wide',n+'-tall']);
const phases=['待机 A','待机 B','攻击前摇','普攻发射','受击','技能蓄力','技能发射','恢复'];

function readRun(kind,hash){
  const folder=path.join(base,kind);
  const {cases,roster,sourceHash}=JSON.parse(fs.readFileSync(path.join(folder,'frames.json'),'utf8'));
  assert.equal(sourceHash,hash,kind+' frames do not match the current candidate');
  function image(file){
    assert.match(file,/^(?:[a-z0-9_-]+\/)*[a-z0-9_-]+\.png$/i);
    const buf=fs.readFileSync(path.join(folder,file));
    assert.equal(buf.toString('hex',0,8),'89504e470d0a1a0a',file);
    const w=buf.readUInt32BE(16),h=buf.readUInt32BE(20);
    assert.ok(w>0&&h>0,file);
    return {w,h};
  }
  function plant({id,name,strip,minDiff,idleDiff,frames,edge,jointDiff,poses}){
    assert.ok(Number.isInteger(id)&&seeds[id]&&seeds[id].name===name,kind+' '+id+' '+name);
    const {w,h}=image(strip);
    assert.equal(h,edge,strip);
    assert.equal(w,phases.length*h,strip);
    assert.equal(idleDiff.length,6);
    assert.equal(frames.length,7);
    assert.ok([...idleDiff,...frames].every(n=>Number.isInteger(n)&&n>0&&n<=h*h),strip+' frame differences');
    assert.equal(minDiff,Math.min(...idleDiff));
    assert.equal(frames[0],idleDiff.at(-1));
    assert.ok(Number.isInteger(jointDiff)&&jointDiff>0&&jointDiff<=h*h);
    assert.ok(poses.some(p=>p.wind>0)&&poses.some(p=>p.fire>0)&&poses.some(p=>p.hit>0)&&
      poses.some(p=>p.focus>0)&&poses.some(p=>p.cast>0));
    return {id,name,strip,minDiff,pairDiff:frames[0],jointDiff};
  }
  const scenes={};
  for(const {count,layout,screen,seats} of cases){
    const key=count+'-'+layout,{w,h}=image(screen);
    assert.ok(layouts.includes(key)&&!scenes[key],kind+' '+key);
    assert.equal(layout,w>h?'wide':'tall',screen);
    assert.deepEqual(seats.map(s=>s.id),fixed[count],key+' fixed seats');
    scenes[key]={screen,seats:seats.map(plant)};
  }
  assert.equal(Object.keys(scenes).length,layouts.length,kind);
  const rows=roster.map(plant).sort((a,b)=>a.id-b.id);
  assert.equal(rows.length,58);
  assert.deepEqual(rows.map(p=>p.id),seeds.map(s=>s.id),kind);
  return {scenes,rows};
}

function renderPage(runs){
  const data=JSON.stringify({runs,phases,layouts}).replaceAll('<','\\u003c');
  return `<!doctype html>
<html lang="zh-CN">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>植物动作回看 · 萌芽保卫战</title>
<style>
*{box-sizing:border-box}
body{margin:auto;padding:clamp(12px,3vw,38px);max-width:1440px;background:#f5f6ee;color:#133f34;font:16px/1.55 system-ui,"Microsoft YaHei",sans-serif}
h1,h2,h3,p,figure{margin:0}
h1{font-size:clamp(24px,4vw,36px)}
h2{font-size:clamp(18px,2.2vw,24px)}
h3{font-size:17px}
small,p,footer{font-size:14px;color:#43645b}
header,nav,.row,.buttons,footer{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px}
.buttons{justify-content:start;gap:5px}
nav{margin:18px 0;padding:13px 0;border-block:1px solid #c5d5c8}
a{color:#17614e;text-underline-offset:4px}
button,select{font:inherit;font-size:15px;font-weight:600;color:inherit;background:white;border:1px solid #a8beae;border-radius:10px;min-height:44px;padding:0 13px;cursor:pointer}
button[aria-pressed=true],button:hover{background:#16584d;color:white;border-color:#16584d}
:focus-visible{outline:3px solid #bc5717;outline-offset:2px}
#board{margin:16px 0;display:grid;grid-template-columns:minmax(0,1fr) minmax(235px,26%);gap:18px;align-items:start}
#board.solo{grid-template-columns:minmax(0,1fr)}
#seats{display:grid;gap:14px}
article,aside,dialog{padding:15px;border-radius:14px;background:white;border:1px solid #ceddd3;color:inherit}
aside{position:sticky;top:12px}
aside img{width:100%;max-height:65vh;object-fit:contain;display:block;margin-top:10px}
.frames{display:grid;grid-template-columns:repeat(8,minmax(0,1fr));gap:6px;margin:12px 0 0}
.solo .frames{grid-template-columns:repeat(4,minmax(0,1fr))}
.frames button{border:0;padding:0;overflow:hidden;background:#ecf3ee;color:#153e35;font-weight:500;font-size:14px;line-height:2}
.frames button:hover{background:#cde4d6}
.tile{display:block;overflow:hidden;aspect-ratio:1;background:#152942}
.tile img{display:block;width:800%;max-width:none;transform:translateX(var(--offset))}
dialog{width:min(93vw,720px);max-height:94dvh;margin:auto}
dialog::backdrop{background:#10241ecc}
.pair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin:12px 0;text-align:center}
figcaption{padding-top:6px}
footer{border-top:1px solid #c5d5c8;padding:14px 0}
[hidden]{display:none!important}
@media(max-width:1050px){.frames{grid-template-columns:repeat(4,minmax(0,1fr))}}
@media(max-width:730px){
 #board{grid-template-columns:minmax(0,1fr)}
 aside{position:static}
 nav .buttons,header .buttons{width:100%}
 button,select{padding:0 7px;flex:auto;font-size:14px}
 #pick{width:100%}
 #pick select{min-width:0;max-width:50%}
 article,aside,dialog{padding:10px}
 .frames{gap:4px}.frames button{font-size:13px}
}
@media(max-width:340px){.frames,.solo .frames{grid-template-columns:repeat(2,minmax(0,1fr))}}
</style>
<header>
 <div><small>萌芽保卫战　/　多人防御战</small><h1>植物动作回看</h1></div>
 <div class="buttons" role="group" aria-label="桌面浏览器图源">
  <button id="chromium">Edge</button><button id="webkit">WebKit</button>
 </div>
</header>
<nav aria-label="切换测试场景">
 <div class="buttons"><button id="fixed">默认席位 · 六种布局</button><button id="all">58 株模拟选入</button></div>
 <select id="layout" aria-label="人数与方向"></select>
 <div id="pick" class="buttons" hidden>
  <button id="prev">上一株</button><select id="seed" aria-label="按永久 ID 选择植物"></select><button id="next">下一株</button>
 </div>
</nav>
<main>
 <h2 id="title" aria-live="polite"></h2>
 <p id="method"></p>
 <p>待机 A 与 B 相隔约 16.67 毫秒。答对后 110 毫秒发射，380 毫秒命中。技能锁定后 512 毫秒发射，800 毫秒命中。点选任一格可放大对照。</p>
 <details><summary>如何统计变化像素</summary>
  <p>从植物画布连续采集 7 帧待机画面，比较相邻 6 对，图中 A、B 为最后一对。两帧同位置至少一个像素的不透明度达到 40/255，且任一 RGBA 通道差值达到 8/255 时计入。弹道、飘字和战场粒子使用独立画布。</p>
  <p>叶片对照保留第 7 帧的身体姿势、朝向和时间，只将叶柄角度还原到第 1 帧，统计两张图的像素差。这样能单独检查叶片是否在动。</p>
 </details>
 <div id="board">
  <div id="seats"></div>
  <aside><div class="row"><h3>战场全景</h3><a id="full">查看原图</a></div><a id="screen"></a></aside>
 </div>
</main>
<footer><span>桌面浏览器运行测试副本。手机实机效果仍待验收。</span><a id="raw">本端原始记录</a></footer>
<dialog aria-labelledby="subject">
 <div class="row"><h2 id="subject"></h2><button id="close">关闭</button></div>
 <div class="pair"></div>
 <a id="strip">打开八格原图</a>
</dialog>
<script>
'use strict';
const {runs,phases,layouts}=${data};
const $=s=>document.querySelector(s);
const label=k=>k[0]+' 人 · '+(k.endsWith('wide')?'横屏':'竖屏');
const engine={chromium:'Edge',webkit:'WebKit'};
const pick=$('#seed'),layout=$('#layout'),dialog=$('dialog');
let kind='chromium',solo=false;
for(const k of layouts)layout.add(new Option(label(k),k));
for(const p of runs.chromium.rows)pick.add(new Option(p.id+'　'+p.name,p.id));
function tile(src,i){
 const crop=document.createElement('span'),img=new Image();
 crop.className='tile';
 crop.style.setProperty('--offset',(-100*i/phases.length)+'%');
 img.alt='';img.src=src;crop.append(img);
 return crop;
}
function enlarge(name,src,index){
 const pair=$('.pair');
 pair.replaceChildren();
 $('#subject').textContent=name+' · '+engine[kind];
 $('#strip').href=src;
 const first=Math.max(0,index-1);
 for(const i of [first,first+1]){
  const f=document.createElement('figure'),caption=document.createElement('figcaption');
  caption.textContent=phases[i];
  f.append(tile(src,i),caption);pair.append(f);
 }
 dialog.showModal();
}
function show(){
 const run=runs[kind],base='../'+kind+'/',scene=run.scenes[layout.value];
 for(const key of Object.keys(engine))$('#'+key).setAttribute('aria-pressed',String(kind===key));
 $('#fixed').setAttribute('aria-pressed',String(!solo));
 $('#all').setAttribute('aria-pressed',String(solo));
 layout.hidden=$('aside').hidden=solo;
 $('#pick').hidden=!solo;
 $('#title').textContent=engine[kind]+'　'+(solo?'逐株验证 · '+(+pick.value+1)+' / 58':label(layout.value));
 $('#method').textContent=solo?'在多人测试副本中按永久 ID 注入植物，验证各株动作。双人擂台战选卡与合作席位相互独立。':'使用推荐阵容进入多人防御战。下方按玩家顺序列出各株动作。';
 $('#raw').href=base+'frames.json';
 $('#board').classList.toggle('solo',solo);
 $('#screen').replaceChildren();
 if(!solo){
  const img=new Image();
  img.alt=label(layout.value)+'战场全景';
  img.src=$('#screen').href=$('#full').href=base+scene.screen;
  $('#screen').append(img);
 }
 const cards=$('#seats');
 cards.replaceChildren();
 (solo?[run.rows[pick.value]]:scene.seats).forEach((plant,i)=>{
  const card=document.createElement('article'),src=base+plant.strip;
  const name=(solo?'':'P'+(i+1)+'　')+plant.name+'　#'+plant.id;
  card.innerHTML='<div class="row"><h3></h3><a>八格原图</a></div><p></p><div class="frames"></div>';
  card.querySelector('h3').textContent=name;
  card.querySelector('a').href=src;
  card.querySelector('p').textContent='待机 A → B 变化 '+plant.pairDiff+' 个像素，6 对相邻帧最少变化 '+plant.minDiff+' 个像素，叶片对照相差 '+plant.jointDiff+' 个像素';
  phases.forEach((phase,j)=>{
   const b=document.createElement('button');
   b.append(tile(src,j),phase);
   b.setAttribute('aria-label',name+'，放大对照'+phase);
   b.onclick=()=>enlarge(name,src,j);
   card.querySelector('.frames').append(b);
  });
  cards.append(card);
 });
}
for(const key of Object.keys(engine))$('#'+key).onclick=()=>{kind=key;show()};
$('#fixed').onclick=()=>{solo=false;show()};
$('#all').onclick=()=>{solo=true;show()};
$('#prev').onclick=()=>{pick.selectedIndex=(pick.selectedIndex+pick.length-1)%pick.length;show()};
$('#next').onclick=()=>{pick.selectedIndex=(pick.selectedIndex+1)%pick.length;show()};
pick.onchange=layout.onchange=show;
$('#close').onclick=()=>dialog.close();
dialog.onclose=()=>$('.pair').replaceChildren();
show();
</script>
</html>
`;
}

async function inspect({layouts,runs,phases}){
  const $=s=>document.querySelector(s),all=s=>[...document.querySelectorAll(s)];
  const expect=(ok,label)=>{if(!ok)throw Error(label)};
  const pick=(s,v)=>{$(s).value=String(v);$(s).dispatchEvent(new Event('change'))};
  let states=0,tiles=0;
  for(const [engine,run] of Object.entries(runs)){
    $('#'+engine).click();
    expect($('#'+engine).getAttribute('aria-pressed')==='true','source');
    const base='../'+engine+'/';
    expect($('#raw').getAttribute('href')===base+'frames.json','record');
    async function checkCards(plants){
      const cards=all('article');
      expect(cards.length===plants.length,'card count');
      await Promise.all(all('main img').map(img=>img.decode()));
      for(const [i,card] of cards.entries()){
        const p=plants[i],src=base+p.strip;
        expect(card.querySelector('h3').textContent.endsWith(p.name+'　#'+p.id),'name');
        expect(card.querySelector('a').getAttribute('href')===src,'link');
        expect(card.querySelector('p').textContent.includes(' '+p.minDiff+' '),'difference');
        expect(card.querySelector('p').textContent.endsWith(' '+p.jointDiff+' 个像素'),'leaf difference');
        const images=card.querySelectorAll('.tile img');
        expect(images.length===phases.length,'tiles');
        for(const [j,img] of images.entries()){
          const box=img.getBoundingClientRect(),clip=img.parentNode.getBoundingClientRect();
          expect(img.getAttribute('src')===src&&img.naturalWidth===img.naturalHeight*8,'strip');
          expect(clip.width>=58&&Math.abs(clip.height-clip.width)<1&&
            Math.abs(box.width-8*clip.width)<1&&Math.abs(box.left+j*clip.width-clip.left)<1,'crop '+p.id+' '+j);
          expect(img.closest('button').textContent===phases[j],'phase');
          tiles++;
        }
      }
      expect(document.documentElement.scrollWidth<=innerWidth,'overflow');
      states++;
    }
    $('#fixed').click();
    for(const key of layouts){
      pick('#layout',key);
      const scene=run.scenes[key];
      expect($('#screen img').getAttribute('src')===base+scene.screen,'screen');
      expect($('#full').getAttribute('href')===base+scene.screen,'screen link');
      await checkCards(scene.seats);
    }
    $('#all').click();
    for(const p of run.rows){
      pick('#seed',p.id);
      await checkCards([p]);
    }
    $('#next').click();expect($('#seed').value==='0','wrap forward');
    $('#prev').click();expect($('#seed').value==='57','wrap back');
    const dialog=$('dialog');
    for(const [j,b] of all('.frames button').entries()){
      b.click();
      const a=Math.max(0,j-1);
      expect(dialog.open&&dialog.scrollWidth<=dialog.clientWidth,'dialog');
      expect(all('figcaption').map(c=>c.textContent).join()===phases.slice(a,a+2).join(),'pair');
      await Promise.all(all('dialog img').map(img=>img.decode()));
      const closing=new Promise(resolve=>dialog.addEventListener('close',resolve,{once:true}));
      $('#close').click();
      await closing;
    }
  }
  return {width:innerWidth,height:innerHeight,states,tiles};
}

async function checkPage(runs){
  process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.join(root,'.build/webkit-check/browsers');
  const pw=require(require.resolve('playwright',{paths:[path.join(root,'.build/webkit-check'),root]}));
  const report={};
  for(const kind of engines){
    const browser=await pw[kind].launch(kind==='chromium'?{channel:'msedge'}:{});
    try{
      const errors=[],page=await browser.newPage({offline:true});
      page.on('pageerror',e=>errors.push(e.message));
      page.on('requestfailed',r=>errors.push(r.url()));
      await page.goto(pathToFileURL(entry).href);
      report[kind]={version:browser.version(),checks:[]};
      for(const [width,height] of [[320,568],[390,844],[1440,900]]){
        await page.setViewportSize({width,height});
        const sample=await page.evaluate(inspect,{layouts,runs,phases});
        assert.equal(sample.states,128);
        assert.equal(sample.tiles,1216);
        report[kind].checks.push(sample);
      }
      assert.deepEqual(errors,[]);
    }finally{await browser.close()}
  }
  fs.writeFileSync(path.join(out,'review.json'),JSON.stringify(report,null,2)+'\n');
  console.log('PASS offline gallery in Edge and WebKit, 3 widths, 768 states, 7296 tiles');
}

async function main(){
  const hash=createHash('sha256').update(candidateHtml()).digest('hex');
  const runs=Object.fromEntries(engines.map(kind=>[kind,readRun(kind,hash)]));
  const html=renderPage(runs);
  if(process.argv.includes('--check')){
    assert.ok(fs.readFileSync(entry,'utf8')===html,'Regenerate the gallery first');
    return checkPage(runs);
  }
  fs.mkdirSync(out,{recursive:true});
  fs.writeFileSync(entry,html);
  console.log('PASS 2 runs, 6 layouts and 58 plants per run');
}

main().catch(error=>{console.error(error);process.exitCode=1});
