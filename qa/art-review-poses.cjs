// Repeatable pose sampling from the two unpacked pages. Never change the installation or a player profile.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const hash = bytes => require('node:crypto').createHash('sha256').update(bytes).digest('hex');
const root = path.resolve(__dirname, '..');
const playwright = require(require.resolve('playwright', {paths:[path.join(root, '.build/webkit-check'), root]}));

function poseProbe() {
  scheduleGardenFrame = () => {};
  muted = true;
  let selected, hidden, rect;
  const draw = CanvasRenderingContext2D.prototype.drawImage;
  CanvasRenderingContext2D.prototype.drawImage = function(image, ...args) {
    if (selected && this.canvas === view && image.dataset?.clay === selected) {
      if (rect) throw Error('multiple projections of ' + selected);
      const [x,y,w,h] = args.slice(-4), m = this.getTransform();
      const corners = [[x,y],[x+w,y],[x,y+h],[x+w,y+h]].map(([x,y]) => m.transformPoint({x,y}));
      const xs = corners.map(p=>p.x), ys = corners.map(p=>p.y);
      rect = [min(...xs),min(...ys),max(...xs),max(...ys)].map(Math.round);
      if (hidden) return;
    }
    return draw.call(this,image,...args);
  };
  window.prepare = () => Promise.all(Object.values(clayArt).map(image => image.decode()));
  window.samplePoses = ({key,col,level}) => {
    if (panel) closePanel();
    inGarden = true;
    reset(level,[0,1,2,3,4,8,12]);
    game.phase = 'play';
    game.plants = [];
    game.foes = [];
    game.wave = 2;
    ambient = 2.7;
    Math.random = seeded(2751);
    const giant = key === 'zombie-giant';
    const actor = giant ? spawn(2,7,midX(col)) : put(key==='plant-peashooter'?1:2,2,col,false);
    resize();
    if (ratio !== 2 || game.level.map.index !== (level===1?0:1)) throw Error('scene mismatch');
    const tile = document.createElement('canvas'), ctx = tile.getContext('2d');
    function capture(off) {
      hidden = off;
      rect = null;
      render();
      const [x,y,r,b] = rect;
      if (x<0 || y<0 || r>view.width || b>view.height) throw Error('clipped projection');
      tile.width = r-x;
      tile.height = b-y;
      ctx.putImageData(screenCtx.getImageData(x,y,r-x,b-y),0,0);
      return tile.toDataURL().split(',')[1];
    }
    selected = key;
    const result = [];
    for (let i=0;i<8;i++) {
      if (giant) {
        actor.stride = i*Math.PI/4;
        actor.biting = i>=5;
        actor.bite = (i-5)*.165;
      } else {
        actor.anim = i*Math.PI/4/2.65-ambient;
        actor.kick = [0,0,0,0,0,0.5,0,1][i];
      }
      const on = capture(false), bounds = rect;
      const off = capture(true);
      if (String(bounds)!==String(rect) || on!==capture(false) || String(bounds)!==String(rect))
        throw Error('projection or restored image drifted');
      result.push({i,bounds,on,off});
    }
    selected = null;
    return result;
  };
}

async function capture(engine,source,out) {
  const marker = 'reset(profile.last,profile.deck);';
  assert.equal(source.split(marker).length,2);
  const browser = await playwright[engine].launch(engine==='chromium'?{channel:'msedge'}:{});
  const rows = [], errors = [];
  try {
    const page = await browser.newPage({offline:true,isMobile:true,hasTouch:true,deviceScaleFactor:2});
    page.on('pageerror',e=>errors.push(e.message));
    const url = 'https://pose.invalid/';
    await page.route('**/*',route=>route.request().url()===url
      ? route.fulfill({contentType:'text/html; charset=utf-8',body:source.replace(marker,()=> '('+poseProbe+')();'+marker)})
      : route.abort());
    await page.goto(url);
    await page.evaluate(()=>prepare());
    for (const [width,height] of [[390,844],[844,390]]) {
      await page.setViewportSize({width,height});
      await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
      for (const key of ['plant-peashooter','plant-snowpea','zombie-giant']) {
        for (const col of [3,4]) for (const level of [1,6]) {
          const poses = await page.evaluate(x=>samplePoses(x),{key,col,level});
          for (const {i,bounds,on,off} of poses) {
            const name = [engine,width,key,col,level,i].join('-');
            const hashes = {};
            for (const [tag,raw] of Object.entries({on,off})) {
              const bytes = Buffer.from(raw,'base64');
              fs.writeFileSync(path.join(out,name+'-'+tag+'.png'),bytes);
              hashes[tag] = hash(bytes);
            }
            rows.push({engine,width,key,col,level,i,bounds,hashes});
          }
        }
      }
    }
    assert.deepEqual(errors,[]);
    console.log(engine,browser.version(),rows.length,'restored poses');
    return {rows,version:browser.version()};
  } finally { await browser.close(); }
}

(async()=>{
  assert.equal(process.argv.length,4,'node qa/art-review-poses.cjs RELEASE OUTPUT');
  const [release,out] = process.argv.slice(2).map(p=>path.resolve(p));
  const build = JSON.parse(fs.readFileSync(path.join(release,'pair.json'))).current;
  const pages = ['apk','ipa'].map(name=>fs.readFileSync(path.join(release,name+'.html'),'utf8'));
  for (const page of pages) assert.equal(hash(page),build);
  fs.mkdirSync(out,{recursive:true});
  const shots = path.join(out,'poses');
  fs.mkdirSync(shots); // Don't mix partial runs, overwrite earlier evidence or reuse an old hash.
  const rows = [], engines = {};
  for (const [index,engine] of ['chromium','webkit'].entries()) {
    const result = await capture(engine,pages[index],shots);
    rows.push(...result.rows);
    engines[engine] = result.version;
  }
  fs.writeFileSync(path.join(out,'poses.json'),JSON.stringify({build,engines,rows},null,2));
})().catch(e=>{console.error(e);process.exitCode=1;});
