// All ten provinces share one coordinate system. Map buttons use the same landmarks as the trail.
const Cartography=(()=>{
 const W=2600,H=1120;
 const palette=[
  ['#c9e87a','#88c958','#367c44'],['#b0bbcc','#8788bc','#484d87'],
  ['#a1ebc4','#56c7ad','#197c78'],['#f6dc88','#ecb65e','#ae6e42'],
  ['#ffcfb5','#f2a3a4','#b45575'],['#e8fbfc','#abdeef','#6098bb'],
  ['#e3c0f5','#bc98de','#725792'],['#e6a469','#ce674a','#8a413d'],
  ['#9cd977','#4caa62','#216b4d'],['#9291e0','#685bae','#3c3875']
 ];
 const anchor=i=>({x:(i<5?i:9-i)*520,y:i<5?0:560});
 const offsets=[
  [[114,353],[202,261],[296,351],[364,256],[431,167]],
  [[81,198],[159,318],[264,242],[342,355],[432,291]],
  [[80,325],[160,228],[259,315],[350,227],[424,329]],
  [[82,370],[162,278],[248,177],[320,290],[437,208]],
  [[79,205],[194,191],[305,276],[398,362],[272,423]],
  [[274,134],[389,227],[309,346],[183,263],[82,347]],
  [[431,342],[337,232],[238,325],[162,213],[83,333]],
  [[434,272],[346,372],[234,288],[163,164],[78,262]],
  [[428,236],[343,341],[244,232],[140,325],[77,217]],
  [[428,198],[356,318],[270,222],[177,353],[106,253]]
 ];
 const points=offsets.flatMap((list,i)=>list.map(([dx,dy])=>{
  const {x,y}=anchor(i);return {x:x+dx,y:y+dy};
 }));
 function peak(x,y,z,stone,snow){
  at(x,y,z);
  oval(4,0,42,8,'#26463535');
  path('M-42 0L-27 -17L-8 -54Q0 -69 7 -54L20 -29L27 -23L31 -12L43 0Q23 6 0 2Q-20 8 -42 0Z',stone,'#38433e77',2.6);
  path('M-38 -1L-24 -17L-7 -53L1 -57L-6 -28L1 -24L-10 -13L-16 1Z','#ffdf9a99');
  path('M0 -56L16 -28L25 -21L38 -1L15 0L8 -18Z','#28304b44');
  path('M-22 -28L-6 -56Q0 -66 6 -55L21 -28L10 -33L5 -26L-4 -37L-12 -30L-14 -36Z',snow);
  end();
 }
 function tree(x,y,z,i,rand){
  at(x,y,z);
  oval(3,2,14,5,'#26393640');
  line(0,1,0,-18,'#704326',5);
  const dark=palette[i][2],top=['#88cb42','#959adb','#80d184','#eabe5c','#ffadc7','#deffff','#d49ff7','#ff9a33','#4ac779','#c5aeff'][i];
  if(i===3){
   path('M0 -3V-29M-1 -12Q-11 -10 -10 -19M2 -17Q12 -14 10 -24',null,'#599259',6);
  }else if(i===6||i===9){
   path('M-11 -8L-9 -23L0 -37L9 -19L8 -7L0 0Z',top,dark,2);path('M0 -34L0 -2L7 -9Z','#fef8ff');
  }else if(rand()<.42||i===4){
   disk(0,-17,15,dark);disk(-3,-21,13,top);disk(-9,-26,4,'#ffffbe82');
  }else{
   path('M-15 -5L-8 -17H-12L0 -40L12 -17H8L15 -5Z',dark,'#29453755',2);
   path('M-10 -19L0 -37L10 -19L0 -22L-4 -13L-7 -14Z',top);
  }
  end();
 }
 function fortress(x,y,i){
  at(x,y,.84);
  const trim=palette[i][2];
  oval(0,1,46,9,'#47562c67');
  box(-28,-47,56,46,4,'#ffeab4','#6a4e3c',3);
  for(const a of [-29,29,0]){
   const h=a?36:64;
   box(a-11,-h,22,h,3,grad(-h,h,'#fffee4','#deb17c'),'#66452e',2.5);
   path('M'+(a-17)+' '+(-h)+'l17 -27 17 27Z',a?trim:'#ee5938','#683b2e',2.5);
   box(a-3,8-h,6,12,3,'#724336');
  }
  box(-8,-21,16,21,7,'#68432b');line(0,-90,0,-111,'#67462d',3);
  path('M1 -112L25 -104L1 -98Z','#ffd846','#9d562c',2);
  end();
 }
 function bridge(x,y,angle){
  at(x,y,1,angle);
  for(let i=-3;i<=3;i++)box(i*7-3.5,-11,7,22,1,'#efb56c','#855236',1);
  for(const d of [-1,1]){line(-26,d*10,26,d*10,'#794934',3);for(const a of [-23,23])disk(a,d*10,4,'#f9d290','#7a472a',2)}
  end();
 }
 function clouds(i){
  const {x,y}=anchor(i),rand=seeded(891+i*29);
  at(x,y);
  box(0,0,520,560,0,grad(0,560,'#d3e6f1','#93b7cf','#7798b2'));
  for(let j=0;j<60;j++){
   const u=rand()*520,v=rand()*560;
   oval(u,v,62+rand()*54,34+rand()*38,grad(v-48,96,'#f7ffffa0','#c7e0efb0','#99bcd780'));
  }
  for(let x=0;x<=520;x+=30)for(const y of [0,560])disk(x,y,24+rand()*12,'#d2e6f4');
  for(let y=0;y<=560;y+=31)for(const x of [0,520])disk(x,y,23+rand()*14,'#d2e6f4');
  for(let j=0;j<7;j++){
   const v=90+rand()*390,u=80+rand()*360;
   oval(u,v,70,5,'#f2fcff66');oval(u-37,v+14,35,3,'#faffff8c');
  }
  end();
 }
 function paint(canvas,open){
  const previous=c;
  c=canvas.getContext('2d');
  try{
   c.scale(canvas.width/W,canvas.height/H);c.lineCap=c.lineJoin='round';
   const rand=seeded(91207);
   box(0,0,W,H,0,grad(0,H,'#58bfe4','#53caba','#328ac7'));
   for(let j=0;j<2600;j++)oval(rand()*W,rand()*H,3+rand()*18,1.5,'#efffff5c');
   const coast=new Path2D('M63 225 Q14 137 133 92 Q177 12 324 52 Q426 16 538 99 Q604 151 715 65 Q829 22 906 57 Q976 29 1097 92 Q1153 132 1275 64 Q1392 1 1461 83 Q1538 150 1627 78 Q1755 3 1932 70 L2059 85 Q2168 22 2277 54 Q2426 12 2499 149 Q2595 228 2519 349 Q2449 426 2540 492 Q2579 560 2505 641 Q2617 789 2529 887 Q2534 987 2414 1024 L2246 1077 Q2102 1093 1987 1009 Q1876 1112 1749 1067 Q1530 954 1413 1057 Q1283 1131 1144 1058 Q1033 949 992 1030 Q879 1111 713 1061 Q561 963 467 1035 Q420 1097 259 1050 Q102 1072 88 954 Q15 935 57 830 Q5 750 88 668 Q129 558 56 493 Q23 416 58 340 Q106 284 63 225Z');
   for(const [ink,width] of [['#cbffef55',44],['#d4ffffaa',24],['#6d694e',13],['#ffdf90',9]]){
    c.strokeStyle=ink;c.lineWidth=width;c.stroke(coast);
   }
   c.save();c.clip(coast);
   for(const m of Campaign.maps){
    // Regions unlock in order. Stop after the last visible landscape so the
    // seeded terrain stays identical wherever the opaque fog has lifted.
    if(m.first>open)break;
    const i=m.index,{x,y}=anchor(i),[top,low,ridge]=palette[i];
    at(x,y);
    box(-1,-1,522,562,0,grad(0,560,top,low));
    c.save();c.beginPath();c.rect(0,0,520,560);c.clip();
    for(let j=0;j<42;j++)oval(rand()*520,rand()*560,20+rand()*73,12+rand()*37,j%2?'#fffacb29':'#273c510d',null,0,rand()*.85-.42);
    for(let j=0;j<350;j++){
     const px=rand()*520,py=rand()*560;
     oval(px,py,rand()*5+1,1.8,j%3?'#fffce360':'#426d4252');
    }
    const river=i%2?'M208 -30 C85 105 406 180 292 290 S87 432 208 590':'M208 -30 C341 79 180 120 240 247 S460 363 208 590';
    for(const [color,width] of [['#39795980',35],['#fff3c2',28],['#238ab7',22],['#60d5ed',16],['#b0f7f3aa',4]])path(river,null,color,width);
    for(const [a,b] of [[46,148],[402,430]]){
     for(let n=0;n<6;n++)peak(a+n*24+rand()*9,b+sin(n)*19,.7+rand()*.56,i===0?'#809173':ridge,i===7?'#ffbc51':'#fffce8');
    }
    for(let j=0;j<18;j++){
     const tx=34+rand()*455,ty=70+rand()*422;
     if(offsets[i].some(([a,b])=>hypot(tx-a,ty-b)<55))continue;
     for(let k=0;k<5;k++)tree(tx+rand()*58-29,ty+k*9,.58+rand()*.52,i,rand);
    }
    for(const edge of [0,520])for(let k=0;k<15;k++)tree(edge+(edge?-1:1)*rand()*20,30+k*37,1.1,i,rand);
    c.restore();end();
   }
   for(let i=0;i<points.length-1;i++){
    const a=points[i],b=points[i+1],dx=b.x-a.x,dy=b.y-a.y;
    const d='M'+a.x+' '+a.y+' q'+(dx*.5+dy*.17)+' '+(dy*.5-dx*.17)+' '+dx+' '+dy;
    path(d,null,'#895b38ab',19);path(d,null,'#fbd681',14);
    c.setLineDash([5,10]);path(d,null,i+1<open?'#69942d':'#bc7b41',4);c.setLineDash([]);
   }
   for(const m of Campaign.maps){
    if(m.first>open)break;
    const i=m.index,{x,y}=anchor(i),boss=points[m.last-1];
    const a=points[m.first],b=points[m.first+1];
    if(i===0)bridge(x+263,y+291,.72);
    if(i===1)bridge(x+332,y+320,.9);
    if(i>1)bridge((a.x+b.x)/2+(b.y-a.y)*.085,(a.y+b.y)/2-(b.x-a.x)*.085,Math.atan2(b.y-a.y,b.x-a.x));
    fortress(boss.x,boss.y-17,i);
    for(let id=open+1;id<=m.last;id++){
     const p=points[id-1];
     disk(p.x,p.y,87,glow(p.x,p.y,87,'#eef6ffef','#d4e7fa00'));
    }
   }
   c.restore();
   // Opaque clouds cover the entire province including its landmarks and roads.
   for(const m of Campaign.maps)if(m.first>open)clouds(m.index);
  }finally{c=previous}
 }
 return {paint,anchor,W,H,points};
})();
function mapPanel(back=closePanel,index=Campaign.levels[profile.last-1].map.index){
 const {anchor,W,H,points}=Cartography;
 // Keep one map only while a child panel is open. Returning from an unlock
 // must rebuild the roads, fog and buttons using the new progress.
 function returnToMap(){
  const map=sheet.firstElementChild,actions=handlers,focus=document.activeElement;
  const {scrollLeft,scrollTop,clientWidth,clientHeight}=viewport;
  const {open,available}=profile,gateRight=profile.nextGate?.right;
  observer.disconnect();
  return ()=>{
   if(profile.open!==open||profile.available!==available||profile.nextGate?.right!==gateRight)return mapPanel(back,index);
   sheet.dataset.panel=panel='map';handlers=actions;escapePanel=back;
   sheet.replaceChildren(map);
   if(clientWidth===viewport.clientWidth&&clientHeight===viewport.clientHeight){
    viewport.scrollLeft=scrollLeft;viewport.scrollTop=scrollTop;
   }else position();
   (map.contains(focus)?focus:viewport).focus({preventScroll:true});
   observer.observe(viewport);
  };
 }
 const select=id=>chooseLevel(id,returnToMap());
 const place=(x,y)=>`style="left:${100*x/W}%;top:${100*y/H}%"`;
 const starCount=profile.best.reduce((a,b)=>a+b,0);
 const next=Campaign.levels[profile.open],gate=next&&access(next.id)==='quiz';
 const label=m=>access(m.first)==='open'?m.name:access(m.first)==='quiz'?GameSettingsCampaign.gateText(m.first):'迷雾笼罩';
 function province(m){
  const i=m.index,{x,y}=anchor(i),state=access(m.first),fog=state!=='open';
  const prompt=fog?'通过第 '+(m.first-1)+' 关后答题驱雾':m.name+' · 第 '+m.first+'–'+m.last+' 关';
  const action=state==='locked'?null:state==='quiz'?()=>select(m.first):()=>focusRegion(i);
  return btn(`${fog?'<span class="mist" aria-hidden="true"></span>':''}<span>${i+1} · ${label(m)}</span>`,
   action,'province '+state,`data-map="${i}" ${place(x+260,y+(fog?277:74))} title="${prompt}"`);
 }
 function node(l){
  const {x,y}=points[l.id-1],state=access(l.id),stars=profile.best[l.id-1];
  const status=stars?'★'.repeat(stars)+'☆'.repeat(3-stars):state==='quiz'?GameSettingsCampaign.gateText(l.id):state==='locked'?'未开启':l.id===profile.last?'当前关卡':'可挑战';
  const title='第 '+l.id+' 关 · '+l.name+' · '+status;
  const css='waypoint '+state+(l.id===profile.last?' current':'')+(stars?' done':'')+(l.id===l.map.last?' boss':'');
  return btn(`<b>${l.id}</b><span class="map-caption">${state==='locked'?'未开启':state==='quiz'?status:l.name}${stars?'<i>'+status+'</i>':''}</span>`,
    state==='locked'?null:()=>select(l.id),css,`data-level="${l.id}" title="${state==='locked'?'第 '+l.id+' 关未开启':title}" aria-label="${state==='locked'?'第 '+l.id+' 关未开启':title}" ${place(x,y)}`);
 }
 let viewport,board,overview=false,lastWidth,lastHeight;
 function position(){
  const width=viewport.clientWidth,height=viewport.clientHeight;
  lastWidth=width;lastHeight=height;
  const cw=overview?max(152,width/5):max(410,min(width*.69,max(455,height*1.62)));
  const ch=overview?max(180,height/2):max(348,height);
  board.style.width=cw*5+'px';board.style.height=ch*2+'px';
  const {x,y}=anchor(index);
  let left=(x/520+.5)*cw-width/2,top=(y/560+.5)*ch-height/2;
  // Center the province where possible, then reveal the selected marker and
  // its entire caption (including stars). The terrain is independently pannable.
  const region=Campaign.maps[index];
  const id=profile.last>=region.first&&profile.last<=region.last?profile.last:region.first;
  const node=board.querySelector('[data-level="'+id+'"]');
  if(node){
   const point=points[id-1],px=point.x/520*cw,py=point.y/560*ch;
   const caption=node.querySelector('.map-caption');
   const side=max(node.offsetWidth,caption.offsetWidth)/2+5;
   const above=overview?18:46,below=overview?18:node.offsetHeight/2+caption.offsetHeight+10;
   left=clamp(left,px+side-width,px-side);
   top=clamp(top,py+below-height,py-above);
  }
  viewport.scrollLeft=left;
  viewport.scrollTop=top;
 }
 function focusRegion(i,all=false){
  index=i;overview=all;
  const m=Campaign.maps[i];
  board.classList.toggle('overview',overview);
  sheet.querySelector('[data-zoom]').textContent=overview?'放大':'全图';
  sheet.querySelector('[data-area]').textContent=overview?'远征全图':m.name+' · '+m.first+'–'+m.last+' 关';
  sheet.querySelector('[data-prev]').disabled=overview||i===0;
  sheet.querySelector('[data-follow]').disabled=overview||i===9||access(m.last+1)!=='open';
  position();
 }
 screen('map','世界地图',()=>`
  <div class="map-tools">
   <div class="map-pager">${btn('',()=>focusRegion(index-1),'','data-prev aria-label="上一片区域"')}<b data-area></b>${btn('',()=>focusRegion(index+1),'','data-follow aria-label="下一片区域"')}</div>
   <div class="map-pager">${btn('定位',()=>focusRegion(Campaign.levels[profile.last-1].map.index))}${btn('全图',()=>focusRegion(index,!overview),'green','data-zoom')}</div>
  </div>
  <div class="terrain" tabindex="0" aria-label="可拖动探索的世界地图">
   <div class="atlas-land">
    <canvas class="geography" width="3380" height="1456" aria-hidden="true"></canvas>
    ${Campaign.maps.map(province).join('')}
    ${Campaign.levels.filter(l=>access(l.map.first)==='open').map(node).join('')}
   </div>
  </div>
  <div class="map-bottom">
   <div><b>已守住 ${profile.best.filter(Boolean).length} / 50　★ ${starCount}</b>
    <small>拖动探索 · 点圆形关卡出发</small></div>
   <div class="map-pager">${gate?btn(next.id===next.map.first?'驱雾 · '+GameSettingsCampaign.gateText(next.id):'答题开启第 '+next.id+' 关',()=>select(next.id),'primary'):btn('花园图鉴',()=>atlas(returnToMap()))}${btn('返回',back)}</div>
  </div>`,back,1);
 viewport=sheet.querySelector('.terrain');board=sheet.querySelector('.atlas-land');
 Cartography.paint(board.querySelector('canvas'),profile.open);
 focusRegion(index);
 const observer=new ResizeObserver(()=>{
  if(!viewport.isConnected)return observer.disconnect();
  if(viewport.clientWidth!==lastWidth||viewport.clientHeight!==lastHeight)position();
 });
 observer.observe(viewport);
 let drag=null,slid=false;
 viewport.addEventListener('pointerdown',e=>{
  slid=false;
  if(e.pointerType!=='mouse'||e.button!==0)return;
  drag={x:e.clientX,y:e.clientY,left:viewport.scrollLeft,top:viewport.scrollTop};
 });
 viewport.addEventListener('pointermove',e=>{
  if(!drag)return;
  if(!(e.buttons&1)){drag=null;return}
  const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
  if(!slid&&Math.hypot(dx,dy)<5)return;
  if(!slid)viewport.setPointerCapture(e.pointerId);
  slid=true;
  viewport.scrollLeft=drag.left-dx;viewport.scrollTop=drag.top-dy;
 });
 for(const event of ['pointerup','pointercancel','lostpointercapture'])viewport.addEventListener(event,()=>{drag=null});
 viewport.addEventListener('click',e=>{if(slid&&e.detail)e.stopPropagation();slid=false},true);
}
