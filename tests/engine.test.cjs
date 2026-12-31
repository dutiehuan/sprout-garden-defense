'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.resolve(__dirname,'../src/engine.js'),'utf8');
function runtime(overrides={}){
 return vm.runInNewContext(source+'\nengine',overrides);
}

test('切换场景时取消旧帧，迟到的回调和旧回合清理不能影响新回合',()=>{
 const callbacks=[],events=[];
 const e=runtime({
  requestAnimationFrame:fn=>callbacks.push(fn)-1,
  cancelAnimationFrame:id=>events.push(['cancel',id])
 });
 e.enter('garden');
 const zero=e.next('garden',()=>assert.fail('stale frame'));
 assert.equal(zero,0);
 e.enter('arena');
 const old=e.define('arena',()=>assert.fail('old actor'));
 e.define('arena',t=>events.push(['boss',t]),t=>events.push(['shot',t]));
 old();
 e.next('arena',()=>assert.fail('superseded frame'));
 e.next('arena',t=>e.paint('arena',t));
 assert.equal(e.next('garden',()=>{}),null);
 callbacks.forEach(fn=>fn(42));
 assert.deepEqual(events,[['cancel',0],['cancel',1],['boss',42],['shot',42]]);
});

test('战斗按固定步长累计，暂停后限制单帧追赶，粒子按原绘制顺序压紧',()=>{
 const e=runtime(),steps=[];
 const remain=e.advance(2,1/120,2,step=>steps.push(step));
 assert.deepEqual(steps,Array(12).fill(1/60));
 assert.ok(Math.abs(remain-1/120)<1e-9);
 const sparks=[.01,.2,.01,.3].map((life,id)=>({id,life}));
 e.stepParticles(sparks,.02,false);
 assert.deepEqual(sparks.map(p=>p.id),[1,3]);
 let canceled=0;
 const shots=[.01,.2].map(duration=>({age:0,duration,flash:{cancel(){canceled++}}}));
 e.stepParticles(shots,.02,true);
 assert.equal(canceled,1);
 assert.equal(shots.length,1);
 assert.equal(shots[0].flash.currentTime,20);
});

test('三张插图独立恢复，临时取不到上下文时用原图且下一次重试',()=>{
 const sprites=['sunflower','peashooter','snowpea'].map(clay=>({dataset:{clay},naturalWidth:30,naturalHeight:40}));
 let unavailable=false;
 const e=runtime({document:{createElement(){
  const tile=Object.assign(new EventTarget(),{dataset:{}});
  const ctx={lost:false,isContextLost(){return this.lost},drawImage(image){tile.source=image}};
  tile.getContext=()=>unavailable?null:ctx;
  return tile;
 }}});
 const old=sprites.map(e.textureFor);
 old[0].ctx.lost=true;
 old[1].texture.dispatchEvent(new Event('contextlost'));
 const now=sprites.map(e.textureFor);
 assert.notEqual(now[0],old[0]);
 assert.notEqual(now[1],old[1]);
 assert.equal(now[2],old[2]);
 old[0].texture.dispatchEvent(new Event('contextlost'));
 for(const [i,image] of sprites.entries()){
  assert.equal(e.textureFor(image),now[i]);
  assert.equal(now[i].texture.source,image);
 }
 now[2].ctx.lost=true;
 unavailable=true;
 const draws=[];
 const draw=()=>e.sprite({drawImage(...args){draws.push(args)}},sprites[2],60,100);
 draw();
 unavailable=false;
 draw();
 assert.deepEqual(draws[0],[sprites[2],-30,-80,60,80]);
 assert.notEqual(draws[1][0],sprites[2]);
 assert.equal(draws[1][0].source,sprites[2]);
});

test('战场贴图按设备像素复用，镜像旋转不降档，高清原图和丢失的缓存分别恢复',()=>{
 const actor={dataset:{clay:'test'},naturalWidth:720,naturalHeight:960};
 let unavailable=false;
 const e=runtime({document:{createElement(){
  const tile=Object.assign(new EventTarget(),{dataset:{}});
  const ctx={drawImage(source){tile.source=source},isContextLost(){return !!tile.lost}};
  tile.getContext=()=>unavailable?null:ctx;
  return tile;
 }}});
 const scene={getTransform:()=>({a:0,b:-2,c:-1.5,d:0})};
 const sample=n=>e.projectedTexture(actor,scene,n);
 const full=e.textureFor(actor).texture;
 unavailable=true;
 assert.equal(sample(60),full);
 unavailable=false;
 const small=sample(60),large=sample(61);
 assert.deepEqual([small.width,small.height,large.width,large.height],[144,192,288,384]);
 assert.equal(large.source,actor);
 assert.equal(small.dataset.clay,'test');
 assert.equal(sample(55),small);
 assert.equal(sample(120),large);
 assert.equal(sample(121),full);
 small.lost=true;
 const restored=sample(60);
 assert.notEqual(restored,small);
 small.dispatchEvent(new Event('contextlost'));
 assert.equal(sample(60),restored);
 large.dispatchEvent(new Event('contextlost'));
 assert.notEqual(sample(120),large);
 full.dispatchEvent(new Event('contextlost'));
 assert.notEqual(sample(60),restored);
});

test('音频设置、音乐场景与非静音音效经过引擎转发',()=>{
 const events=[];
 const env={muted:false,configureAudio:x=>events.push(x),musicScene:(...a)=>events.push(a),sfx:n=>events.push(n)};
 const e=runtime(env);
 e.audio.configure({musicVolume:.5});
 e.audio.scene('battle',{newRound:true});
 e.audio.play('shoot');
 env.muted=true;
 e.audio.play('shoot');
 assert.deepEqual(events,[{musicVolume:.5},['battle',{newRound:true}],'shoot']);
});
