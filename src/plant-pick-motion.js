// One pose per call. The picker owns visibility, frame timing and canvas size.
const PlantPickMotion=(()=>{
 // Coordinates in hundredths of the unmirrored illustration. The joint runs
 // through a stalk, or underneath the raised arms/cap on shorter plants.
 // Each lid follows its own eye on the moving head, including both cherries.
 const joints={
  0:[53,62,[[42.6,31.8,3.7,3.1,'#e5a15f'],[62.8,31.7,3.9,3.2,'#d67d44']]],
  1:[64,47,[[66.9,22.9,4.1,3.5,'#82a764']]],
  2:[58,63,[[63,25.6,7.2,5.7,'#519bc5']]],
  3:[51,65,[[34.9,30.2,6,4.5,'#c98d65'],[67.5,30.3,7.7,4.8,'#a8643d']]],
  4:[50,60,[[19.2,30.7,4.2,3.8,'#e4504b'],[34.6,26.5,4.6,3.7,'#c23534'],
            [67,26.2,4.2,3.6,'#c43733'],[81.7,30.3,4.4,3.7,'#d44038']]],
  8:[50,66,[[39,44.9,3.9,4.3,'#81bc60'],[62.5,45.2,4.5,5,'#62994a']]],
  12:[50,55,[[33.6,59.8,3.2,3.5,'#f2e1db'],[54.9,60.7,4.1,3.7,'#d5bdc1']]],
  14:[53,43,[[29.2,57.5,2.7,3.5,'#badb87'],[52.8,59.3,4.1,3.9,'#8db765']]]
 };
 function lids(eyes,above,joint,close){
  if(close<=0)return;
  for(const [x,y,rx,ry,color] of eyes){
   if((y<joint)!==above)continue;
   c.save();
   c.translate(x,y);c.scale(rx,ry);
   c.globalAlpha=close;
   oval(0,0,1,1,color);
   path('M-.77 -.04 Q0 .55 .77 -.04',null,'#422a25',.44);
   c.restore();
  }
 }
 function clay(image,id,phase,sway,breath){
  const [x,y,eyes]=joints[id],mirror=id===1||id===2||id===14;
  const aspect=image.naturalWidth/image.naturalHeight;
  const texture=engine.projectedTexture(image,c,100);
  const w=texture.naturalWidth||texture.width,h=texture.naturalHeight||texture.height;
  const close=clamp((sin(phase*1.83)-.984)*105,0,1);
  c.scale(mirror?-aspect:aspect,1);
  c.translate(-50,-100);
  // Feet stay planted. A cap, double stalk or wide trunk bends along its
  // entire base. A slender stem pivots about one point at the neck.
  const broad=id===4||id===8||id===12||id===14;
  const angle=(broad?.063:id===3?.05:.079)*sway;
  const joint=y-(broad?.55:1.15);
  c.drawImage(texture,0,h*joint/100,w,h*(100-joint)/100,0,joint,100,100-joint);
  lids(eyes,false,y,close);
  c.translate(x,y);
  if(broad)c.transform(1,0,-angle,1+.044*breath,0,0);
  else{c.rotate(angle);c.scale(1-.012*breath,1+.041*breath)}
  c.translate(-x,-y);
  c.drawImage(texture,0,0,w,h*y/100,0,0,100,y);
  lids(eyes,true,y,close);
 }
 function vector(id,phase,sway,breath,amplitude){
  // Match baseLeaves' palette and root anchors. The two leaf pairs respond
  // at different times and remain separate from the game's live face rig.
  if(id!==4){
   const flutter=amplitude*sin(phase*3.1);
   leaf(-2,39,.93,-1.38+.16*flutter);
   leaf(2,39,.93,1.34+.15*breath,'#a8e448','#4aad38');
   leaf(0,40,.71,-.84-.14*breath,'#bbef55','#54b836');
   leaf(0,40,.64,.92-.17*flutter);
  }
  c.translate(0,37);c.rotate(.058*sway);c.scale(1-.013*breath,1+.025*breath);c.translate(0,-37);
  drawPlant(id,0,0,1,phase,0,1,true,null);
 }
 function paint(canvas,id,timeSeconds){
  const pen=canvas.getContext('2d'),{width,height}=canvas;
  if(!pen||!width||!height)return;
  const previous=c;
  pen.save();
  try{
   c=pen;
   c.setTransform(1,0,0,1,0,0);
   c.clearRect(0,0,width,height);
   if(!Number.isInteger(id)||!seeds[id])return;
   c.lineCap=c.lineJoin='round';
   const reduce=typeof reducedGardenMotion!=='undefined'&&reducedGardenMotion.matches;
   const amplitude=reduce?.52:1;
   const phase=(Number.isFinite(timeSeconds)?timeSeconds:0)*(.91+.043*(id%5))*(reduce?.55:1)+id*1.317;
   const sway=amplitude*sin(phase*2.2),breath=amplitude*sin(phase*2.65+.87);
   const image=joints[id]&&unitImage(plantIllustrations[id]);
   const illustrated=image?.naturalWidth>0&&image.naturalHeight>0;
   // The leaf tips of a fully fanned herb extend beyond its face by 50
   // units on either side. Allow for them at both ends of the sway.
   const shape=seeds[id].shape;
   const extent=illustrated?118:shape==='herb'?162:shape==='pearl'?141:130;
   const size=min(width,height)/extent;
   c.translate(width/2,height/2+size*(illustrated?8:3));
   c.scale(size,size);
   shadow(0,42,34-2*breath,5.5);
   if(illustrated){
    c.translate(0,42);
    clay(image,id,phase,sway,breath);
   }else vector(id,phase,sway,breath,amplitude);
  }finally{c=previous;pen.restore()}
 }
 return {paint};
})();
