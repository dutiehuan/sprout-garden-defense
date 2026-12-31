// One static meadow and one live canvas per lane. Hit targets occupy the same
// measured columns as the rendered plants, including on very narrow devices.
function arenaDualView(root,l){
 const field=root.querySelector('.ad-field'),land=document.createElement('canvas'),live=field.querySelector('.ad-live');
 const cells=[...root.querySelectorAll('[data-cell]')],tray=root.querySelectorAll('.ad-tray button');
 const cards=[...root.querySelectorAll('[data-card]')].map(b=>({cd:b.querySelector('i'),art:b.querySelector('canvas')}));
 const gold=root.querySelector('.ad-gold'),life=root.querySelector('.ad-life'),timer=root.querySelector('.ad-clock');
 const tiles=field.querySelector('.ad-cells'),pen=live.getContext('2d',{alpha:false});
 let w=0,h=0,x0,unit,y,size,dpr,lastArt=-1;
 const reduced=reducedGardenMotion;
 function xAt(x){
  const base=x0+unit*Math.min(4,x);
  return base+Math.max(0,x-4)*Math.min(unit,(w-base)*.75);
 }
 function resize(){
  const bounds=field.getBoundingClientRect(),strip=tiles.getBoundingClientRect();
  w=bounds.width;h=bounds.height;
  if(!w||!h)return;
  unit=strip.width/4;x0=strip.left-bounds.left;
  dpr=Math.min(1.35,window.devicePixelRatio||1,1000/w);
  size=Math.min(unit*.96,h*.68);
  y=h<75?h*.54:h*.59;
  const previous=c;
  try{
   for(const canvas of [land,live]){
    canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
    c=canvas.getContext('2d');c.setTransform(canvas.width/w,0,0,canvas.height/h,0,0);
    c.lineJoin=c.lineCap='round';
   }
   c=land.getContext('2d');
   meadow();
  }finally{c=previous}
 }
 function meadow(){
  const rand=seeded(353+l.side),base=y+size*.35;
  box(0,0,w,h,0,grad(0,h,l.side?'#ffcd87':'#80d8f3','#fff3be','#85bf3c'));
  disk(w*.84,h*.2,h*.125,'#fffde2');
  for(let j=0;j<14;j++){
   const x=(j+.3)*w/13;
   oval(x,h*.55,w*.135,h*(.22+.18*rand()),j%2?'#74bf8b':'#64b5a3');
  }
  for(let j=0;j<24;j++){
   const x=j*w/22;
   disk(x,h*.5,w*.048*(1+rand()*.55),j%2?'#459657':'#569f4f');
  }
  box(0,h*.45,w,h*.55,0,grad(h*.45,h*.55,'#d6ec6d','#8ccb43','#73b338'));
  for(let j=0;j<4;j++){
   const x=xAt(j),top=Math.max(h*.42,base-size*.52);
   box(x+1,top+3,unit-2,h*.91-top,unit*.09,'#51832d');
   box(x+1,top,unit-2,h*.91-top,unit*.09,j%2?'#a6d84d':'#b9e864','#d9f680',1);
   const cx=x+unit*.5;
   oval(cx,base,unit*.36,size*.095,'#679c3890');
   line(cx-5,base,cx+5,base,'#f2ffa4',2.2);
   line(cx,base-5,cx,base+5,'#f2ffa4',2.2);
  }
  for(let j=0;j<14;j++)daisy(rand()*w,h*(.94+rand()*.055),Math.min(4,size*.044),j%3?'#fff7b8':'#ffcf6b',j);
  // Entry chevrons point back toward the home side.
  for(let i=0;i<2;i++){
   at(w-9-8*i,base,.78);
   path('M3 -6L-3 0L3 6',null,'#fffcd6',3);
   end();
  }
 }
 function paintPlant(p){
  const pose=p.track.pose(0,p.t,reduced.matches);
  const x=xAt(p.x),s=seeds[p.t],scale=size/(s.shape==='herb'?147:s.shape==='pearl'?135:110);
  const accent=s.color||['#ffca38','#9fee38','#47cfff','#ffb940','#ff6554'][p.t]||'#fff078';
  shadow(x,y+size*.35,size*.36,size*.073);
  if(p.shield>0)disk(x,y,size*.49,'#fff9ab66','#fff5a5',2);
  // The shared rig's red source-atop wash assumes a transparent canvas per
  // plant. Preserve recoil and leaf motion, localize the flash on this lawn.
  const hit=pose.hit;
  pose.hit=0;
  at(x,y,scale);
  drawPeoplePlant(p.t,pose,accent,1);
  if(hit>0){
   fade(hit);
   disk(0,-4,46,'#ff51455e','#ffe797',3);
   star(-29,-25,14,'#fff5cd',.38);
  }
  end();
  if(p.hp<s.hp){at(x,Math.min(h-4,y+size*.48),size/88);bar(0,0,p.hp/s.hp);end()}
  if(p.casting?.to!==undefined){
   const q=clamp((p.track.time-p.casting.at-.512)/.288,0,1);
   const tx=xAt(p.casting.to);
   const py=y-sin(PI*q)*size*.36;
   line(x,y,mix(x,tx,q),py,'#ffd678',3);
   star(mix(x,tx,q),py,Math.max(6,size*.17),'#fffba1',q*TAU);
  }
 }
 function paintFoe(e,tm){
  const k=size/107;
  const x=clamp(xAt(e.x),size*.23,w-size*.36);
  const shift=(e.serial%3-1)*Math.min(size*.09,h*.036);
  at(x,y+shift,k);
  c.translate(-e.x,-midY(0));
  foeArt(e,tm,true);
  end();
  if(e.hp<e.maxHp||foeStats[e.t].rank){
   at(x,Math.max(4,y+shift-size*.61),k);
   bar(0,0,e.hp/e.maxHp,true);end();
  }
 }
 function paintFx(tm){
  for(const b of l.shots){
   if(b.delay)continue;
   const x=xAt(b.x),arc=b.flight==='arc'||b.flight==='fuse';
   const r=Math.max(3.5,size*.086),py=y-size*.05-(arc?size*.34*sin(Math.min(PI,b.age*4)):0);
   line(x-size*.2,py,x,py,b.color+'99',r*1.45);
   disk(x,py,r,b.color,'#694126',1.3);
   disk(x-r*.27,py-r*.3,r*.36,'#fff');
  }
  for(const f of l.fx){
   const q=f.age/.46,x=xAt(f.x);
   at(x,y);
   fade(1-q);
   if(f.kind==='sun')sunIcon(0,-q*size*.44,size*.27,tm);
   else if(f.kind==='heal'){
    const top=-size*q*.53;
    line(-6,top,6,top,'#eaffdb',5);line(0,top-6,0,top+6,'#eaffdb',5);
   }else{
    const reach=(f.kind==='burst'?.9:.38)*size*(reduced.matches?.5:1);
    disk(0,0,reach*q,'#ffffd522',f.color,2.5);
    for(let i=0;i<6;i++){
     c.rotate(TAU/6);star(0,-reach*(.24+.76*q),3+size*.047,i%2?f.color:'#fffbdc',q);
    }
   }
   end();
  }
 }
 function paintHint(){
  if(h<84)return;
  const pick=l.pick;
  const msg=l.noticeLeft>0?l.notice:pick===-1?'点植物铲除':pick!==null?
   seeds[l.deck[pick]].name+' · 点空地':l.skillCd>0?'技能 '+Math.ceil(l.skillCd)+' 秒':'点植物放技能';
  const fs=clamp(Math.floor(h*.113),11,19),height=fs+5;
  const width=Math.min(w-4,fs*msg.length+16);
  box(3,2,width,height,height/2,l.side?'#683421ed':'#155454ed');
  label(msg,3+width/2,2+height/2,fs,'#fffde2');
 }
 function sync(match){
  function write(el,v){if(el.textContent!==v)el.textContent=v}
  write(gold,String(l.gold));write(life,String(l.hp));
  const small=h<84,brief=small&&(l.noticeLeft>0||l.pick!==null);
  const hint=l.noticeLeft>0?l.notice:l.pick===-1?'铲除':seeds[l.deck[l.pick]]?.name;
  write(timer,brief?hint:'第 '+match.wave+' 波\n'+(small&&l.skillCd>0?'技能 '+Math.ceil(l.skillCd)+'s':clockText(match.time)));
  if(field.hasAttribute('data-select')!==(l.pick!==null))field.toggleAttribute('data-select',l.pick!==null);
  for(const [i,b] of cells.entries()){
   const p=l.plants[i];
   if(b.dataset.plant===String(p?.t??-1))continue;
   b.dataset.plant=p?.t??-1;
   b.toggleAttribute('data-empty',!p);
   b.setAttribute('aria-label',p?seeds[p.t].name+'，点按施放技能':'种植位 '+(i+1));
  }
  for(let i=0;i<tray.length;i++){
   const b=tray[i],selected=String(l.pick===(i===cards.length?-1:i));
   if(b.getAttribute('aria-pressed')!==selected)b.setAttribute('aria-pressed',selected);
   if(i===cards.length)break;
   const seconds=Math.ceil(l.cd[i]),poor=seeds[l.deck[i]].cost>l.gold;
   if(b.hasAttribute('data-poor')!==poor)b.toggleAttribute('data-poor',poor);
   if(b.hasAttribute('data-cd')!==!!seconds)b.toggleAttribute('data-cd',!!seconds);
   write(cards[i].cd,seconds?String(seconds):'');
  }
 }
 function paint(match){
  if(!w||!h)return;
  const previous=c,tm=match.time;
  try{
   c=pen;
   c.drawImage(land,0,0,w,h);
   for(const p of l.plants)if(p)paintPlant(p);
   for(const e of l.foes)paintFoe(e,tm);
   paintFx(tm);
   paintHint();
   // Update the changing HUD only on a visible value change. Animate the
   // portraits independently from the full-rate combat silhouettes.
   if(tm-lastArt>=(reduced.matches?.2:.08)){
    for(let i=0;i<cards.length;i++)PlantPickMotion.paint(cards[i].art,l.deck[i],tm);
    lastArt=tm;
   }
   sync(match);
  }finally{c=previous}
 }
 return {field,paint,resize,sync};
}
