// The same engine drives the campaign canvas, the title layers and the arena.
// Panels suspend the campaign clock but may still redraw its frozen backdrop.
async function loadGardenRenderer(canvas){
 try{
  // The game owns touch events, screen reader controls and the frame clock.
  // No second Pixi Application, audio manager or WebGL context is needed.
  PIXI.extensions.remove(PIXI.EventSystem,PIXI.AccessibilitySystem);
  PIXI.Ticker.system.autoStart=false;
  const renderer=new PIXI.CanvasRenderer();
  await renderer.init({canvas,width:canvas.width,height:canvas.height,resolution:1,
   clearBeforeRender:false,skipExtensionImports:true});
  return renderer;
 }catch(error){
  console.warn('PixiJS 初始化失败，使用原生 Canvas 绘制',error);
  return null;
 }
}
function createGardenEngine(renderer){
 const passes=new Map(),textures=new WeakMap();
 let current='',pending=null;
 function cancel(name,id=pending){
  if(name!==current||pending===null||id!==pending)return;
  cancelAnimationFrame(pending);
  pending=null;
 }
 function enter(name){
  if(current===name)return;
  cancel(current);
  current=name;
 }
 function next(name,fn){
  if(name!==current)return null;
  cancel(name);
  const id=requestAnimationFrame(stamp=>{
   if(current!==name||pending!==id)return;
   pending=null;
   fn(stamp);
  });
  return pending=id;
 }
 function define(name,...layers){
  passes.get(name)?.destroy?.();
  const pass={layers};
  if(renderer){
   const stage=new PIXI.Container({label:name});
   if(name==='garden'){
    const texture=new PIXI.Texture({source:new PIXI.CanvasSource({resource:base}),dynamic:true});
    pass.board=stage.addChild(new PIXI.Sprite({label:'lawn',texture}));
   }
   // Native paths, text and the arena's independent surfaces are custom
   // render nodes. Preserve their order around the garden's world transform.
   layers.forEach((draw,index)=>stage.addChild(new PIXI.RenderContainer({
    label:name+'-'+index,render:()=>draw(pass.state,!!pass.board&&index===0)
   })));
   pass.stage=stage;
   pass.destroy=()=>{
    stage.destroy({children:true});
    pass.target?.destroy(true);
    pass.board?.texture?.destroy(true);
   };
  }
  passes.set(name,pass);
  // A replay uses the same name but owns a different set of DOM anchors.
  return ()=>{
   if(passes.get(name)!==pass)return;
   pass.destroy?.();passes.delete(name);
  };
 }
 // Pixi uses a single renderer and no second ticker. Garden particles draw
 // between the actors and HUD. Arena particles target a transparent texture
 // backed by the visible lawn canvas, below all interactive controls.
 let atlas;
 function lightAtlas(){
  function texture(size,draw){
   const tile=document.createElement('canvas');
   tile.width=tile.height=size;tile.dataset.light='true';
   const ctx=tile.getContext('2d');
   ctx.translate(size/2,size/2);draw(ctx);
   return new PIXI.Texture({source:new PIXI.CanvasSource({resource:tile})});
  }
  const fleck=texture(32,ctx=>{
   ctx.fillStyle='white';ctx.beginPath();ctx.ellipse(0,0,15,10,0,0,Math.PI*2);ctx.fill();
  });
  const frames=Array.from({length:16},(_,i)=>texture(128,ctx=>{
   const t=i/16,r=10+48*Math.sqrt(t);
   ctx.globalAlpha=1-t;
   const halo=ctx.createRadialGradient(0,0,0,0,0,64);
   halo.addColorStop(0,'#fff');halo.addColorStop(.3,'#fff9');halo.addColorStop(1,'#fff0');
   ctx.fillStyle=halo;ctx.fillRect(-64,-64,128,128);
   ctx.lineWidth=4*(1-t);ctx.strokeStyle='#fff';ctx.beginPath();ctx.arc(0,0,r,0,Math.PI*2);ctx.stroke();
   ctx.rotate(t*.68);
   for(let j=0;j<8;j++){
    ctx.rotate(Math.PI/4);ctx.beginPath();
    ctx.moveTo(0,r*.43);ctx.lineTo(3,r*.89);ctx.lineTo(0,r+5);ctx.lineTo(-3,r*.89);
    ctx.fillStyle='white';ctx.fill();
   }
  }));
  return {fleck,frames};
 }
 function effects(name,canvas,prepare){
  const pass=passes.get(name);
  if(!renderer)return false;
  const {fleck,frames}=atlas??=lightAtlas();
  const layer=new PIXI.Container({label:name+'-lights'});
  const dust=layer.addChild(new PIXI.ParticleContainer({texture:fleck,label:'motes',
   dynamicProperties:{position:true,rotation:true,color:true,vertex:true}}));
  const motes=[],flashes=[];
  let count,used;
  function scatter(x,y,r,angle,color,alpha){
   const dot=motes[count]??=new PIXI.Particle({texture:fleck,anchorX:.5,anchorY:.5});
   dot.x=x;dot.y=y;dot.scaleX=dot.scaleY=r/15;dot.rotation=angle;
   dot.tint=color;dot.alpha=alpha;
   dust.particleChildren[count++]=dot;
  }
  function flash(x,y,r,color,t){
   if(t<0||t>=1)return;
   let a=flashes[used];
   if(!a){
    a=new PIXI.AnimatedSprite({textures:frames,autoUpdate:false});
    a.anchor.set(.5);a.label='impact';
    flashes[used]=layer.addChild(a);
   }
   used++;a.visible=true;a.position.set(x,y);a.scale.set(r/64);
   a.tint=color;a.gotoAndStop(Math.floor(t*frames.length));
  }
  const batch={scatter,flash,layer};
  if(canvas){
   pass.target=new PIXI.Texture({source:new PIXI.CanvasSource({resource:canvas}),dynamic:true});
   pass.stage.addChildAt(layer,0);
  }else{
   // End the world transform before the Pixi layer, then return to the HUD's
   // exact transform and alpha. Never resurrect a canvas save across frames.
   const before=pass.stage.getChildByLabel('garden-7'),after=pass.stage.getChildByLabel('garden-8');
   const endWorld=before.render,hud=after.render;
   before.render=(...args)=>{endWorld(...args);screenCtx.save()};
   after.render=(...args)=>{screenCtx.restore();hud(...args)};
   pass.stage.addChildAt(layer,pass.stage.getChildIndex(after));
  }
  pass.prepare=state=>{
   count=used=0;
   if(canvas){
    const source=pass.target.source;
    if(source.width!==canvas.width||source.height!==canvas.height)source.resize(canvas.width,canvas.height);
   }
   prepare(batch,state);
   dust.particleChildren.length=count;dust.update();
   for(let i=used;i<flashes.length;i++)flashes[i].visible=false;
   layer.visible=!!(count||used);
  };
  return true;
 }
 function paint(name,state){
  const pass=passes.get(name);
  if(pass.stage){
   const {width,height}=renderer.canvas;
   if(renderer.width!==width||renderer.height!==height)renderer.resize(width,height);
   if(pass.board){
    const source=pass.board.texture.source;
    if(source.width!==base.width||source.height!==base.height)source.resize(base.width,base.height);
   }
   PIXI.Ticker.system.update(performance.now());
   pass.state=state;
   try{
    pass.prepare?.(state);
    if(pass.target)renderer.render({container:pass.stage,target:pass.target,clear:true,clearColor:[0,0,0,0]});
    else renderer.render(pass.stage);
   }finally{pass.state=null}
  }else for(const draw of pass.layers)draw(state);
 }
 function advance(elapsed,remainder,speed,update){
  let time=remainder+Math.max(0,Math.min(.1,elapsed))*speed;
  while(time>=1/60){update(1/60);time-=1/60}
  return time;
 }
 // Freeze each transparent sprite at its native resolution before applying
 // card, portrait or battle transforms. Keep the original DOM image for SVG.
 function textureFor(image){
  let fit=textures.get(image);
  // Edge may discard a detached canvas while replacing a large atlas. A
  // restored 2D context is empty, even if isContextLost() is false again.
  if(!fit||fit.ctx?.isContextLost?.()){
   const iw=image.naturalWidth,ih=image.naturalHeight;
   let texture=image,ctx;
   if(image.dataset?.clay){
    texture=document.createElement('canvas');
    texture.width=iw;texture.height=ih;
    texture.dataset.clay=image.dataset.clay;
    ctx=texture.getContext('2d');
    if(!ctx||ctx.isContextLost?.())return {texture:image,iw,ih};
    ctx.drawImage(image,0,0);
    texture.addEventListener('contextlost',()=>{
     if(textures.get(image)===fit)textures.delete(image);
    },{once:true});
   }
   fit={texture,iw,ih,ctx};
   textures.set(image,fit);
  }
  return fit;
 }
 // Resample from the full asset once per size band. Canvas implementations
 // that resample every draw otherwise read a megapixel for a 60 px actor.
 // Both axes of the transform include DPR, rotation and portrait mirroring.
 function projectedTexture(image,ctx,extent,fit=textureFor(image)){
  if(!fit.ctx||!ctx.getTransform)return fit.texture;
  const m=ctx.getTransform();
  const pixels=extent*Math.max(Math.hypot(m.a,m.b),Math.hypot(m.c,m.d));
  const edge=pixels<=120?192:pixels<=240?384:0;
  const largest=Math.max(fit.iw,fit.ih);
  if(!edge||largest<=edge)return fit.texture;
  const levels=fit.levels??=new Map();
  const old=levels.get(edge);
  if(old&&!old.ctx.isContextLost?.())return old.tile;
  const tile=document.createElement('canvas');
  tile.width=Math.max(1,Math.round(fit.iw*edge/largest));
  tile.height=Math.max(1,Math.round(fit.ih*edge/largest));
  tile.dataset.clay=image.dataset.clay;
  const brush=tile.getContext('2d');
  if(!brush||brush.isContextLost?.())return fit.texture;
  brush.imageSmoothingQuality='high';
  brush.drawImage(image,0,0,tile.width,tile.height);
  tile.addEventListener('contextlost',()=>{
   if(levels.get(edge)?.tile===tile)levels.delete(edge);
  },{once:true});
  levels.set(edge,{tile,ctx:brush});
  return tile;
 }
 function sprite(ctx,image,w,h){
  const fit=textureFor(image);
  if(fit.w!==w||fit.h!==h){
   const k=Math.min(w/fit.iw,h/fit.ih);
   fit.w=w;fit.h=h;fit.width=k*fit.iw;fit.height=k*fit.ih;
  }
  const texture=projectedTexture(image,ctx,Math.max(fit.width,fit.height),fit);
  ctx.drawImage(texture,-fit.width/2,-fit.height,fit.width,fit.height);
 }
 // Compact in drawing order. Never swap in the last spark over an earlier hit.
 function stepParticles(items,dt,live){
  let write=0;
  for(let i=0;i<items.length;i++){
   const p=items[i];
   if(live){
    p.age+=dt;
    if(p.flash){
     if(p.age+1e-9>=p.duration)p.flash.cancel();
     else p.flash.currentTime=p.age*1000;
    }
    if(p.age+1e-9>=p.duration)continue;
   }else if((p.life-=dt)<=0)continue;
   items[write++]=p;
  }
  items.length=write;
 }
 function emit(items,particle){items.push(particle);return particle}
 function track(node,name){
  const anim=node.getAnimations?.().find(a=>a.animationName===name);
  anim?.pause();
  return anim;
 }
 function seek(anim,seconds){if(anim)anim.currentTime=Math.max(0,seconds)*1000}
 function animate(node,frames,options,elapsed=0){
  const animation=node.animate(frames,options);
  animation.pause();
  seek(animation,elapsed);
  return animation;
 }
 const audio={
  configure:options=>configureAudio(options),
  scene:(name,options)=>musicScene(name,options),
  play:name=>{if(!muted)sfx(name)}
 };
 return {enter,next,cancel,define,effects,paint,advance,sprite,textureFor,projectedTexture,stepParticles,emit,track,seek,animate,audio,
  get scene(){return current}};
}
// Headless logic tests load this module without a document or a renderer.
const engine=createGardenEngine(typeof gardenRenderer==='undefined'?null:gardenRenderer);
