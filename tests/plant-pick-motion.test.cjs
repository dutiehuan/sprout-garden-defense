'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'..');
const source=['engine','canvas','roster','sprites','units','plant-pick-motion']
 .map(file=>fs.readFileSync(path.join(root,'src',file+'.js'),'utf8')).join('\n');
const el={getContext:()=>({})};
class Path2D{constructor(d){this.d=d}ellipse(){}addPath(){}}
const clay={},reducedGardenMotion={matches:false};
const api=vm.runInNewContext(source+'\n({PlantPickMotion,seeds,plantIllustrations,restored:()=>c===screenCtx})',
 {document:{getElementById:()=>el,createElement:()=>el},clayImage:key=>clay[key],reducedGardenMotion,Path2D});
function trace(id,time){
 let depth=0;
 const paths=[],ops=[],images=[];
 const pen={
  save(){depth++},restore(){assert.ok(depth>0);depth--},
  drawImage(_,...args){images.push(args)},
  fill(p){if(p?.d)paths.push(p.d)},
  createLinearGradient(){return {addColorStop(){}}}
 };
 const ctx=new Proxy(pen,{get:(obj,key)=>obj[key]??((...args)=>ops.push([key,...args]))});
 api.PlantPickMotion.paint({width:96,height:96,getContext:()=>ctx},id,time);
 assert.equal(depth,0);
 assert.ok(api.restored());
 assert.deepEqual(ops.slice(0,2),[['setTransform',1,0,0,1,0,0],['clearRect',0,0,96,96]]);
 return {paths,ops,images};
}
assert.equal(api.seeds.length,58);
for(const {id,name} of api.seeds)test('选卡动态 · '+id+' '+name,()=>{
 const a=trace(id,0),b=trace(id,.5);
 assert.ok(a.paths.length>0);
 assert.notDeepEqual(a.ops,b.ops);
 assert.deepEqual(trace(id,0),a);
 const asset=api.plantIllustrations[id];
 if(!asset)return;
 try{
  clay[asset]={naturalWidth:0,naturalHeight:0};
  assert.deepEqual(trace(id,0),a,'未解码的插画使用完整矢量造型');
  clay[asset]={naturalWidth:644,naturalHeight:782};
  const p=trace(id,0),q=trace(id,.5);
  assert.equal(p.images.length,2);
  assert.deepEqual(p.images,q.images,'脚底与头部使用不同的裁切区域');
  assert.ok(p.images[0][1]>0&&p.images[1][1]===0);
  assert.notDeepEqual(p.ops,q.ops);
  const blink=((Math.PI*.5-id*1.317*1.83+Math.PI*64)%(Math.PI*2))/1.83/(.91+.043*(id%5));
  const eyes=trace(id,blink).ops.filter(([name])=>name==='ellipse').length-2; // two floor shadows
  assert.equal(eyes,id===4?4:id===1||id===2?1:2);
 }finally{delete clay[asset]}
});
test('选卡动态图清除无效图像，绘制异常时仍恢复游戏画布',()=>{
 for(const id of ['0',null,-1,58]){
  const {ops,images,paths}=trace(id,NaN);
  assert.equal(ops.length,2);
  assert.equal(paths.length+images.length,0);
 }
 let restored=false;
 const canvas={width:44,height:44,getContext:()=>({
  save(){},restore(){restored=true},setTransform(){},clearRect(){throw Error('test')}
 })};
 assert.throws(()=>api.PlantPickMotion.paint(canvas,5,1),/test/);
 assert.ok(api.restored()&&restored);
});

// Optional offline pixel checks. Set PLANT_PICK_PIXELS=1 to run both desktop
// engines. Use the actual local sprites without rebuilding the game page.
if(process.env.PLANT_PICK_PIXELS==='1')for(const kind of ['chromium','webkit']){
 test(kind+' · 58 株选卡实时像素与边缘，含减动态和未解码回退',async t=>{
  const tools=path.join(root,'.build/webkit-check');
  process.env.PLAYWRIGHT_BROWSERS_PATH||=path.join(tools,'browsers');
  const pw=require(require.resolve('playwright',{paths:[tools,root]}));
  const browser=await pw[kind].launch(kind==='chromium'?{channel:'msedge'}:{});
  try{
   const page=await browser.newPage({offline:true});
   const assets=Object.values(api.plantIllustrations).map(k=>'<img id="'+k+'" data-clay="'+k+'" src="data:image/webp;base64,'+
    fs.readFileSync(path.join(root,'src/art',k+'.webp'),'base64')+'">');
   await page.setContent('<canvas id="game"></canvas>'+assets.join(''));
   await page.addScriptTag({content:"'use strict';\n"+source+'\n'+
    'let fallback=false;const reducedGardenMotion={matches:false};\n'+
    'function clayImage(k){return fallback?null:document.getElementById(k)}'});
   const rows=await page.evaluate(()=>{
    const rows=[],tile=document.createElement('canvas'),pen=tile.getContext('2d',{willReadFrequently:true});
    function frame(id,time){
     PlantPickMotion.paint(tile,id,time);
     if(c!==screenCtx)throw Error('预览污染主画布');
     return pen.getImageData(0,0,tile.width,tile.height).data;
    }
    for(const width of [44,128])for(const reduce of [false,true])for(const vector of [false,true]){
     tile.width=tile.height=width;
     reducedGardenMotion.matches=reduce;fallback=vector;
     for(const {id} of seeds){
      if(vector&&!plantIllustrations[id])continue;
      if(!vector&&plantIllustrations[id]&&!clayImage(plantIllustrations[id])?.naturalWidth)throw Error('插画加载失败 '+id);
      let border=0,ink=width**2,delta=0;
      const base=frame(id,0);
      for(let k=0;k<18;k++){
       const pixels=frame(id,k*.21);
       let area=0,changed=0;
       for(let i=0;i<pixels.length;i+=4){
        const a=pixels[i+3],j=i>>2;
        if(a>=160)area++;
        if(j<width||j>=width*(width-1)||j%width===0||j%width===width-1)border=max(border,a);
        if(max(a,base[i+3])>=160&&max(abs(base[i]-pixels[i]),abs(base[i+1]-pixels[i+1]),
          abs(base[i+2]-pixels[i+2]),abs(base[i+3]-a))>=45)changed++;
       }
       ink=min(ink,area);delta=max(delta,changed);
      }
      rows.push({id,width,reduce,vector,ink,delta,border});
     }
    }
    return rows;
   });
   assert.equal(rows.length,264);
   for(const width of [44,128]){
    const group=rows.filter(row=>row.width===width);
    t.diagnostic(JSON.stringify({width,cases:group.length,minInk:Math.min(...group.map(r=>r.ink)),
     minChange:Math.min(...group.map(r=>r.delta)),maxBorder:Math.max(...group.map(r=>r.border))}));
   }
   assert.deepEqual(rows.filter(r=>r.border>32||r.ink<r.width**2*.12||r.delta<r.width**2*.012),[]);
  }finally{await browser.close()}
 });
}
