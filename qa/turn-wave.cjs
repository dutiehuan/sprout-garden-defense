// node qa/turn-wave.cjs [chromium|webkit] with WAVE_PACKAGES and WAVE_OUTPUT.
// Verify the wave number, progress and countdown on the canvas and in the browser composite.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { pathToFileURL } = require('node:url');
const root = path.resolve(__dirname, '..');
const localBrowsers = path.join(root, '.build/webkit-check/browsers');
if (fs.existsSync(localBrowsers)) process.env.PLAYWRIGHT_BROWSERS_PATH ??= localBrowsers;
const playwright = require(require.resolve('playwright', { paths: [path.join(root, '.build/webkit-check'), root] }));
const packages = path.resolve(root, process.env.WAVE_PACKAGES || '.build/zinnia');
const out = path.resolve(root, process.env.WAVE_OUTPUT || '.build/aster/turn-wave');
const digest = data => createHash('sha256').update(data).digest('hex');
const sha256 = digest(fs.readFileSync(path.join(root, '萌芽保卫战.html')));

function probe() {
  // Drive the real wave clock at 60 Hz, independently of browser scheduling.
  let tap, draws = 0, patches, savedImage, blocker;
  const paint = render;
  render = () => { draws++; paint() };
  view.addEventListener('pointerdown', e => {
    tap = { trusted:e.isTrusted, type:e.pointerType, primary:e.isPrimary };
  });
  function startText() {
    const saved = label, labels = [];
    label = function(value, x, y, size, ...args) {
      if (!/^(第 \d \/ 4 波|击退 |下一波 |末波 |最后一波|第 \d 波来袭)/.test(value))
        return saved(value, x, y, size, ...args);
      const m = c.getTransform();
      const px = m.a*x + m.e, py = m.d*y + m.f;
      const half = Math.ceil(m.a * size * value.length * .55 + 4);
      const height = Math.ceil(m.d * size * .75 + 4);
      const box = [Math.floor(px)-half, Math.floor(py)-height, 2*half, 2*height];
      const before = screenCtx.getImageData(...box).data;
      saved(value, x, y, size, ...args);
      labels.push({value, box, before, after:screenCtx.getImageData(...box).data});
    };
    return () => { label = saved; return labels };
  }
  function visibleText(cover) {
    const finish = startText();
    let labels;
    try { render() } finally { labels = finish() }
    return inspectText(labels, cover);
  }
  function inspectText(labels, cover) {
    // A deliberate last-layer mask proves that the check detects an obscured
    // caption even when the game has issued both fillText calls correctly.
    if (cover) {
      screenCtx.save(); screenCtx.resetTransform(); screenCtx.fillStyle = '#000';
      screenCtx.fillRect(...labels.at(-1).box); screenCtx.restore();
    }
    const rect = view.getBoundingClientRect(), safe = gardenBounds.getBoundingClientRect();
    const delta = (a,b,i) => Math.max(...[0,1,2].map(k => Math.abs(a[i+k]-b[i+k])));
    patches = [];
    return labels.map(({value,box,before,after}) => {
      const final = screenCtx.getImageData(...box).data;
      let painted = 0, covered = 0, gap = Infinity;
      let l=Infinity,t=Infinity,r=-Infinity,b=-Infinity;
      const ink=[];
      for (let i=0; i<final.length; i+=4) {
        if (delta(before,after,i) <= 24) continue;
        painted++;
        if (delta(final,after,i) > 4) covered++;
        const x = rect.left + (box[0] + i/4 % box[2] + .5) * rect.width / view.width;
        const y = rect.top + (box[1] + Math.floor(i/4/box[2]) + .5) * rect.height / view.height;
        gap = Math.min(gap,x-safe.left,safe.right-x,y-safe.top,safe.bottom-y);
        l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);
        ink.push(i);
      }
      patches.push({box,ink,before});
      return {value,painted,covered,gapCss:+gap.toFixed(2),bounds:[l,t,r,b]};
    });
  }
  let immediate;
  window.turnWave = {
    // Move the safe area during event capture. The normal game listener must
    // reproject and paint before any subsequent frame or observer notification.
    arm(insets) {
      immediate = null;
      window.addEventListener('pointerdown', () => {
        const before = draws;
        const layout = () => tall ? 'tall' : vertical ? 'square' : 'wide';
        const previous = layout(), finish = startText();
        ['left','top','right','bottom'].forEach((key, i) =>
          document.documentElement.style.setProperty('--safe-'+key, insets[i]+'px'));
        view.addEventListener('pointerdown', () => {
          const labels = finish(), s = gardenBounds.getBoundingClientRect();
          immediate = {previous, actual:layout(), repaints:draws-before, safe:[s.left,s.top,s.width,s.height],
            labels:inspectText(labels, false), wave:game.wave, warning:game.warning, index:game.index,
            ...window.turnWave.result()};
        }, {once:true});
      }, {capture:true, once:true});
    },
    immediate: () => immediate,
    // Remove only glyph pixels. Compare browser screenshots, so even a
    // pointer-transparent layer above an otherwise perfect canvas is caught.
    erase() {
      savedImage=screenCtx.getImageData(0,0,view.width,view.height);
      for(const {box,ink,before} of patches){
        const image=screenCtx.getImageData(...box);
        for (const i of ink) image.data.set(before.subarray(i,i+4),i);
        screenCtx.putImageData(image,box[0],box[1]);
      }
    },
    restore() { screenCtx.putImageData(savedImage,0,0); savedImage=null },
    block(bounds) {
      if(!bounds){blocker.remove();return}
      blocker=document.createElement('div');
      blocker.style.cssText='position:fixed;inset:0;z-index:9999;background:#123;pointer-events:none';
      if(Array.isArray(bounds)){
        const [l,t,r,b]=bounds;
        Object.assign(blocker.style,{left:(l-1)+'px',top:(t-1)+'px',
          width:((r-l)/2+1)+'px',height:(b-t+2)+'px'});
      }
      document.body.append(blocker);
    },
    setup() {
      scheduleGardenFrame = () => {};
      closePanel(); inGarden = true; muted = true;
      Math.random = seeded(2751);
      reset(50); start(); resize();
      // Jump to just before the warning. All wave transitions after this
      // point go through tick, including the real first spawn of wave four.
      Object.assign(game, { wave:3, time:game.times[3]-4.1, questionWait:30,
        index:game.queue.findIndex(e=>e.wave===4), plants:[], foes:[], drops:[] });
      render();
      const control = visibleText(true);
      render();
      return control;
    },
    async turn([left,top,right,bottom], frames) {
      for (const [key,value] of Object.entries({left,top,right,bottom}))
        document.documentElement.style.setProperty('--safe-'+key,value+'px');
      for (let i=0; i<3; i++) await new Promise(requestAnimationFrame);
      for (let i=0; i<frames; i++) tick(1/60);
      const s = gardenBounds.getBoundingClientRect();
      game.plants = []; game.drops = []; game.cd[0] = 0; game.pick = 0;
      game.gold = 250; tap = null;
      note('第 1、2、3、4、5 行缺少火力，记得补防！', 3);
      effect('boom',midX(3),midY(4),.53); game.fx.at(-1).life = .08;
      return {safe:[s.left,s.top,s.width,s.height], actual:tall?'tall':vertical?'square':'wide',
        until:game.times[3]-game.time, wave:game.wave, warning:game.warning, index:game.index,
        draws, labels:visibleText(false)};
    },
    result() {
      return {tap, cells:game.plants.map(p=>[p.row,p.col]), panel, pick:game.pick};
    }
  };
}

// Rotate through both layout breakpoints, return to portrait, and move the
// cutout without a resize event. Coordinates come from the independent safe
// rectangle, never from the game's inverse projection or cached pointer.
const turns = [
  [390,844,[0,47,0,34],0,0,0],
  [844,390,[47,0,0,21],6,4,8],
  [844,390,[0,0,47,21],1,0,8],
  [635,600,[12,15,29,35],59,4,0],
  [635,600,[12.5,15,29,35],60,2,4],
  [467,675,[15.5,25,20,25],60,4,8],
  [467,675,[16,25,20,25],59,0,0],
  [320,480,[0,24,0,24],1,4,0],
  [568,320,[0,0,24,18],1,1,7],
  [390,844,[0,47,0,34],60,3,8]
];
async function compareComposite(page,labels) {
  const shot = async () => (await page.screenshot({type:'png'})).toString('base64');
  const pair = async () => {
    const on=await shot();
    await page.evaluate(()=>turnWave.erase());
    try { return [on,await shot()] } finally { await page.evaluate(()=>turnWave.restore()) }
  };
  const actual=await pair();
  // Hide DOM siblings without removing them from the layout. This reference
  // goes through the same browser compositor, including fractional DPR scaling.
  const style=await page.addStyleTag({content:'body > :not(#game){opacity:0!important}'});
  let reference;
  try { reference=await pair() } finally { await style.evaluate(el=>el.remove()) }
  return page.evaluate(async ([shots,labels])=>{
    async function decode(png){
      const image=new Image();
      image.src='data:image/png;base64,'+png;
      await image.decode();
      const canvas=document.createElement('canvas');
      canvas.width=image.naturalWidth; canvas.height=image.naturalHeight;
      const ctx=canvas.getContext('2d');
      ctx.drawImage(image,0,0);
      return ctx;
    }
    const contexts=await Promise.all(shots.map(decode)),a=contexts[0];
    if(contexts.some(c=>c.canvas.width!==a.canvas.width || c.canvas.height!==a.canvas.height))
      throw Error('viewport changed during composite check');
    const sx=a.canvas.width/innerWidth,sy=a.canvas.height/innerHeight;
    return labels.map(({bounds:[l,t,r,bottom]})=>{
      const box=[Math.floor(l*sx)-1,Math.floor(t*sy)-1,Math.ceil((r-l)*sx)+3,Math.ceil((bottom-t)*sy)+3];
      const [x,y,u,v]=contexts.map(c=>c.getImageData(...box).data);
      let visible=0,expected=0,missing=0;
      for(let i=0;i<x.length;i+=4) {
        let ink=0,shown=0,error=0;
        for(let j=i;j<i+3;j++){
          ink=Math.max(ink,Math.abs(u[j]-v[j]));
          shown=Math.max(shown,Math.abs(x[j]-y[j]));
          error=Math.max(error,Math.abs((x[j]-y[j])-(u[j]-v[j])));
        }
        if(ink<=24)continue;
        expected++;
        if(shown>24)visible++;
        if(error>4)missing++;
      }
      return {visible,expected,missing};
    });
  },[[...actual,...reference],labels]);
}
const unobscured = rows => rows.length===3 && rows.every(r=>r.expected>0 && r.missing===0);
async function run(engine,dpr) {
  const file = path.join(packages,engine==='chromium'?'apk.html':'ipa.html');
  const html = fs.readFileSync(file,'utf8'), marker = 'reset(profile.last,profile.deck);';
  assert.equal(digest(html),sha256,'package page differs from root');
  assert.equal(html.split(marker).length,2);
  const entry = path.join(out,engine+'.html');
  fs.writeFileSync(entry,html.replace(marker,()=>'('+probe.toString()+')();'+marker));
  const browser = await playwright[engine].launch(engine==='chromium'?{channel:'msedge'}:{});
  const report = {engine,sha256,dpr,rows:[],errors:[],complete:false};
  try {
    const page = await browser.newPage({isMobile:true,hasTouch:true,deviceScaleFactor:dpr,viewport:{width:390,height:844}});
    page.on('pageerror',err=>report.errors.push(err.message));
    await page.context().setOffline(true);
    await page.goto(pathToFileURL(entry).href);
    report.control = await page.evaluate(()=>turnWave.setup());
    assert.ok(report.control.at(-1).covered>0,'negative control missed the black mask');
    let ticks = 0;
    for (const [width,height,insets,frames,row,col] of turns) {
      await page.setViewportSize({width,height});
      const item = await page.evaluate(([a,n])=>turnWave.turn(a,n),[insets,frames]);
      if (!report.rows.length) {
        await page.evaluate(()=>turnWave.block(true));
        const full=await compareComposite(page,item.labels);
        report.domControl=full.map(r=>r.visible);
        await page.evaluate(()=>turnWave.block(false));
        assert.deepEqual(report.domControl,[0,0,0],'overlay should conceal all captions');
        assert.ok(full.every(r=>r.expected>0 && r.missing===r.expected));
        await page.evaluate(bounds=>turnWave.block(bounds),item.labels[0].bounds);
        report.partialControl=await compareComposite(page,item.labels);
        await page.evaluate(()=>turnWave.block(false));
        assert.ok(report.partialControl.every(r=>r.visible>0),'partial mask must leave readable pixels');
        assert.ok(report.partialControl[0].missing>0 && !unobscured(report.partialControl),
          'half-covered wave number escaped detection');
      }
      item.composite=await compareComposite(page,item.labels);
      item.visiblePixels=item.composite.map(r=>r.visible);
      assert.ok(unobscured(item.composite), 'obscured glyphs '+JSON.stringify(item.composite));
      ticks += frames;
      const [l,t,w,h] = item.safe, vertical = w/h<1.08, tall = w/h<.69;
      const W = vertical?1216:1440, H = tall?1940:vertical?1230:864, fit = Math.min(w/W,h/H);
      const x = l+w/2+(340+112*(col+.5)-(vertical?224:0)-W/2)*fit;
      const y = t+h/2+(166+118*(row+.5)+(tall?656:vertical?292:0)-H/2)*fit;
      await page.touchscreen.tap(Math.round(x),Math.round(y));
      const result = await page.evaluate(()=>turnWave.result());
      report.rows.push({width,height,insets,ticks,row,col,...item,...result});
      const wave = ticks>=246?4:3, warning = ticks>=6;
      const count = String(Math.ceil((246-ticks)/60)).padStart(2,'0');
      const caption = wave===4?'最后一波':(warning?'末波 ':'下一波 ')+'00:'+count;
      assert.equal(item.actual,tall?'tall':vertical?'square':'wide');
      assert.deepEqual([item.wave,item.warning],[wave,warning]);
      assert.deepEqual(item.labels.map(r=>r.value),['第 '+wave+' / 4 波','击退 0 / 97',caption]);
      for (const r of item.labels) assert.ok(r.painted>0 && r.covered===0 && r.gapCss>0,JSON.stringify(r));
      assert.deepEqual(result,{tap:{trusted:true,type:'touch',primary:true},cells:[[row,col]],panel:'',pick:null});
    }
    assert.deepEqual(report.errors,[]);
    report.complete = true;
    console.log(engine,dpr,report.rows.length,'native browser taps, min glyph clearance',
      Math.min(...report.rows.flatMap(r=>r.labels.map(v=>v.gapCss))),'CSS px');
  } finally {
    fs.writeFileSync(path.join(out,engine+'-'+dpr+'.json'),JSON.stringify(report,null,2));
    await browser.close();
  }
}
module.exports = {probe, compareComposite, unobscured};
if (require.main === module) (async()=>{
  fs.mkdirSync(out,{recursive:true});
  for (const engine of process.argv[2]?[process.argv[2]]:['chromium','webkit']) {
    assert.ok(['chromium','webkit'].includes(engine));
    for (const dpr of [1.25,3]) await run(engine,dpr);
  }
})().catch(e=>{console.error(e);process.exitCode=1});
