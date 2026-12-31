'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = ['engine','roster','sprites','abilities','units','foe-skill-fx','foe-skill-performance'].map(n=>fs.readFileSync(path.join(__dirname, '../src/'+n+'.js'), 'utf8')).join('\n');

// Give the real combat code a fresh garden and clock for each test.
function garden(clayImage,drawImage,drawHooks={}){
 const game={gold:500,phase:'play',deck:[0,1,2,3,4,5,6],pick:null,plants:[],shots:[],drops:[],fx:[],foes:[]};
 const sounds=[],notes=[];
 const petals=[];
 let stack=0;
 function noop(){}
 const api=vm.runInNewContext(`
  'use strict';
  const {sin,cos,PI,abs,min,max,hypot,floor}=Math,TAU=2*PI;
  const L=340,T=166,CW=112,CH=118,COLS=9,ROWS=5,R=L+CW*COLS,B=T+CH*ROWS;
  const midX=col=>L+(col+.5)*CW,midY=row=>T+(row+.5)*CH;
  const mix=(a,b,t)=>a+(b-a)*t,clamp=(x,l,h)=>min(h,max(l,x));
  function cellAt(x,y){return {row:floor((y-T)/CH),col:floor((x-L)/CW)}}
  const ambient=1, panel='', hover='', tall=false, vertical=false, speed=1;
  let tipLeft=0;
  ${source}
  gardenInit();battleInit();
  ({game,seeds,foeStats,addDrop,put,spawn,gardenInput,isValid,plantStep,battleStep,hurt,midX,midY,
    drawGarden,drawFoes,drawFX,drawPlant,skillStep,signatureReady,signatureCast,isEnraged,isDashing,
    strideLength,walkPhase,foeSigns,fireSeed,flySeed,drawSkillFlights,drawFoeTell,drawFoeStrike})
 `,{
  game,clayImage,sound:name=>sounds.push(name),note:message=>notes.push(message),finishGame:()=>{game.phase='lost'},
  at(){stack++},end(){assert.ok(stack>0);stack--},
  c:{arc:noop,scale:noop,rotate:noop,translate:noop,beginPath:noop,ellipse:noop,rect:noop,clip:noop,
     fill(p){petals.push(['fill',p])},stroke(p){petals.push(['stroke',p])},save(){stack++},restore(){assert.ok(stack>0);stack--},resetTransform:noop,
     getTransform:()=>({e:0,f:0}),drawImage:drawImage||noop},scale:1,
  document:{createElement:()=>Object.assign(new EventTarget(),{getContext:()=>({setTransform:noop})})},
  Path2D:class{ellipse(){}addPath(){}moveTo(){}lineTo(){}},shape:d=>({d}),fillstroke:noop,starOutline:'',
  shadow:noop,fade:noop,disk:noop,oval:noop,path:noop,line:noop,
  leaf:noop,label:noop,grad:noop,box:noop,glow:noop,star:noop,sunIcon:noop,daisy:noop,
  ...drawHooks
 });
 api.depth=()=>stack;
 api.petals=petals;
 api.sounds=sounds;
 api.notes=notes;
 api.point=(row,col)=>({x:api.midX(col),y:api.midY(row)});
 api.frames=(n,live=true)=>{
  for(let i=0;i<n;i++){
   api.plantStep(1/60,live);
   if(live)api.battleStep(1/60);
  }
 };
 return api;
}

test('透明角色按图鉴编号绘制，路障与铁桶在最后 120 生命时脱落，未配图角色保留原画',()=>{
 const images=[];
 const {drawPlant,drawFoes,spawn,depth,game}=garden(
  name=>({name,naturalWidth:180,naturalHeight:240}),
  (im,...args)=>{
   images.push(im.name);
   const [x,y,w,h]=args.slice(-4);
   if(im.name.startsWith('zombie-')){
    const [sx,sy,sw,sh]=args;
    assert.deepEqual([sx,sy,sw],[0,0,180]);
    assert.ok(sh>0&&sh<240,'replace static legs below the waist');
    assert.ok(Math.abs(w/h-sw/sh)<1e-8);
   }else assert.equal(w/h,.75);
   assert.equal(x,-w/2);assert.equal(y,-h);
  }
 );
 for(const t of [0,1,2,3,4,5,8,12,14])drawPlant(t,70,90,1,.8,.65,.5);
 assert.deepEqual(images.splice(0),['sunflower','peashooter','snowpea','wallnut','cherrybomb','cactus','mushroom','repeater'].map(k=>'plant-'+k));
 for(const t of [0,1,2,3,4,5,7,9,14])spawn(0,t);
 drawFoes();
 assert.deepEqual(images.splice(0),['normal','cone','bucket','runner','dancer','giant','boss','flag'].map(k=>'zombie-'+k));
 game.foes=game.foes.filter(e=>e.t===1||e.t===2);
 for(const hp of [121,120,1]){
  for(const e of game.foes)e.hp=hp;
  drawFoes();
  assert.deepEqual(images.splice(0),hp===121?['zombie-cone','zombie-bucket']:['zombie-normal','zombie-normal']);
 }
 assert.equal(depth(),0);
});

test('50 种敌人步幅由位移驱动，减速、加速、冲刺、冻结、啃咬与重新起步同步',()=>{
 const {game,foeStats,spawn,frames,put,walkPhase,strideLength}=garden();
 for(const {id,name,speed} of foeStats){
  game.foes=[];game.plants=[];
  const e=spawn(2,id,900);
  e.stride=0;
  const advance=()=>{
   const {x,stride}=e;
   frames(5);
   const moved=x-e.x;
   assert.ok(moved>0,name);
   assert.ok(Math.abs(moved-(e.stride-stride)*strideLength/(2*Math.PI))<1e-8,name);
   return moved;
  };
  const normal=advance();
  assert.ok(Math.abs(normal-speed/12)<1e-8,name);
  e.slow=2;assert.ok(advance()<normal,name);
  e.slow=0;e.haste=2;assert.ok(advance()>normal,name);
  e.haste=0;e.cycle=id===3?3:4.1;
  if(id===3||foeStats[id].trait==='dash')assert.ok(advance()>normal,name);
  e.freeze=.5;
  const stopped=[e.x,e.stride];
  frames(15);assert.deepEqual([e.x,e.stride],stopped,name);
  e.freeze=0;
  const wall=put(3,2,4);
  e.x=wall.x+50;
  frames(10);assert.ok(e.biting,name);
  assert.deepEqual([e.x,e.stride],[wall.x+50,stopped[1]],name);
  game.plants=[];advance();assert.ok(!e.biting,name);
 }
 for(let i=0;i<=32;i++){
  const phase=walkPhase(i*2*Math.PI/32),foot=i<=16?1:-1;
  assert.ok(Math.abs(foot*phase*strideLength/4-i-(i<=16?-8:-24))<1e-8,'planted foot cannot slide');
 }
});

test('满阵透明植物复用固定格阴影与图片尺寸，偏离格心、换图时跟随实时位置和比例',()=>{
 let reads=0,paths=0;
 let image={get naturalWidth(){reads++;return 180},get naturalHeight(){reads++;return 240}};
 const painted=[],moved=[],sizes=[];
 const {game,put,drawGarden,depth}=garden(()=>image,
  (im,x,y,w,h)=>sizes.push([w,h]),{
   Path2D:class{ellipse(...args){paths++;this.bounds=args.slice(0,4)}},
   fillstroke:(p,f)=>painted.push([p.bounds,f]),
   shadow:(...args)=>moved.push(args)
  });
 game.plants=[];
 for(let row=0;row<5;row++)for(let col=0;col<9;col++)put(1,row,col,false);
 const p=game.plants[0];
 drawGarden(null);
 assert.deepEqual(painted.slice(0,2),[[[p.x,p.y+36,40,10],'#24562d42'],[[p.x,p.y+35,32,10*.72],'#163c2836']]);
 assert.equal(paths,90);assert.equal(reads,2);
 assert.deepEqual(sizes[0],[70.5,94]);
 p.kick=.8;p.flash=.2;
 drawGarden(null);
 assert.equal(paths,90);assert.equal(reads,2);
 assert.equal(painted.length,180);assert.equal(sizes.length,90);
 assert.deepEqual(moved,[]);
 p.x+=.25;image={naturalWidth:240,naturalHeight:120};
 drawGarden(null);
 assert.deepEqual(moved,[[p.x,p.y+36,40,10]]);
 assert.deepEqual(sizes.at(-1),[92,46]);
 assert.equal(paths,90);assert.equal(depth(),0);
});

test('关卡控制敌人，各植物的种植与铲除操作相互独立',()=>{
 const {game,seeds,foeStats,gardenInput,isValid,point,frames}=garden();
 assert.equal(game.foes.length,0);
 assert.equal(game.carts.length,5);
 assert.equal(game.plants.length,6);
 assert.equal(seeds.length,58);
 assert.equal(foeStats.length,50);
 for(const i of [5,6]){
  const initial=game.gold;
  gardenInput('card'+i);
  assert.equal(game.pick,i);
  assert.ok(isValid({row:4,col:2}));
  gardenInput('tile',point(4,2));
  assert.equal(game.plants.at(-1).t,i);
  assert.equal(game.gold,initial-seeds[i].cost);
  assert.equal(game.cd[i],seeds[i].cd);
  gardenInput('card'+i);
  assert.equal(game.pick,null);
  gardenInput('card7');
  assert.ok(isValid({row:4,col:2}));
  gardenInput('tile',point(4,2));
  assert.equal(game.gold,initial-Math.ceil(seeds[i].cost/2));
  assert.equal(game.plants.length,6);
  frames(800,false);
  assert.equal(game.cd[i],0);
 }
});

test('食光发生在选卡和落子之间时提示缺口，补齐阳光可以原地再种',()=>{
 for(const {id,power} of garden().foeStats.filter(f=>f.trait==='eclipse')){
  const {game,gardenInput,isValid,spawn,point,frames,sounds,notes}=garden();
  game.gold=100;
  const loc={row:4,col:1},tile=point(4,1);
  gardenInput('card1');
  assert.ok(isValid(loc));
  spawn(2,id).skillTime=0;frames(1);
  assert.equal(game.gold,100-power);
  assert.equal(isValid(loc),false);
  const count=game.plants.length;
  gardenInput('tile',tile);
  assert.equal(notes.at(-1),'还差 '+power+' 阳光');
  assert.equal(sounds.at(-1),'error');
  assert.deepEqual([game.plants.length,game.gold,game.cd[1],game.pick],[count,100-power,0,1]);
  gardenInput('collect',game.drops[0]);
  assert.ok(isValid(loc));
  gardenInput('tile',tile);
  assert.deepEqual([game.plants.length,game.gold,game.cd[1],game.pick],[count+1,25-power,4,null]);
 }
});

test('全部植物卡逐秒倒计时准确，在冷却的最后一帧解锁',()=>{
 const {game,seeds,frames}=garden();
 game.cd=seeds.map(s=>s.cd);
 for(let second=1;second<=Math.max(...game.cd);second++){
  frames(59,false);
  for(const s of seeds)if(s.cd===second)assert.ok(game.cd[s.id]>0);
  frames(1,false);
  for(const s of seeds)assert.equal(Math.ceil(game.cd[s.id]),Math.max(0,s.cd-second),s.name+' '+second+'s');
 }
});

test('首排阳光完整收取范围避开竖屏工具栏，其他行和天降保持原轨迹',()=>{
 const {game,addDrop,midX,midY,plantStep}=garden();
 game.plants=[];game.drops=[];
 for(let row=0;row<5;row++)addDrop(midX(2),midY(row),false);
 addDrop(midX(2),midY(0),true);
 // Resume an existing set of drops without any new fields.
 game.drops=JSON.parse(JSON.stringify(game.drops));
 for(let i=1;i<=60;i++){
  plantStep(1/60,true);
  for(const [j,d] of game.drops.entries()){
   const q=Math.min(1,i/60/d.duration);
   if(j===0)assert.ok(d.y-41+656>780,'工具栏截获阳光');
   if(j!==0||q===1){
    const arc=d.sky?0:45*Math.sin(q*Math.PI);
    assert.ok(Math.abs(d.y-(d.fromY+q*(d.toY-d.fromY)-arc))<1e-8);
   }
  }
 }
});
test('自然阳光按 3.8 秒首落、5.3 秒间隔补给，200 秒内可收齐 38 颗',()=>{
 const {game,frames,gardenInput}=garden();
 game.plants=[];game.drops=[];
 const initial=game.gold;
 frames(300,false);
 assert.equal(game.sky,3.8);
 for(let i=1;i<=38;i++){
  frames((i===1?228:318)-1);
  assert.equal(game.drops.length,0);
  frames(1);
  assert.equal(game.drops.length,1,'第 '+i+' 颗阳光');
  const drop=game.drops[0];
  assert.ok(drop.sky);
  gardenInput('collect',drop);
  assert.equal(game.gold,initial+i*25);
  assert.equal(game.harvest,i*25);
 }
 frames(6);
 assert.equal(game.drops.length,0);
});
test('旧档自然阳光保留真实的不足一帧余量，不提前掉落',()=>{
 const {game,frames}=garden();
 game.plants=[];game.drops=[];game.sky=1/60+.008;
 frames(1);
 assert.equal(game.drops.length,0);
 assert.ok(Math.abs(game.sky-.008)<1e-8);
 frames(1);
 assert.equal(game.drops.length,1);
 assert.ok(Math.abs(game.sky-(5.3+.008-1/60))<1e-8);
 frames(317);
 assert.equal(game.drops.length,1);
 frames(1);
 assert.equal(game.drops.length,2);
});

test('持续射击按图鉴间隔结算，闲置时间不会换来提前连射',()=>{
 for(const t of [5,32]){
  const {game,put,spawn,frames,sounds,seeds}=garden();
  game.plants=[];
  const p=put(t,2,0);p.roll=999;
  frames(120);
  const enemy=spawn(2,49);enemy.freeze=100;
  const count=()=>sounds.filter(s=>s==='shoot').length;
  frames(1);assert.equal(count(),1);
  const interval=seeds[t].shot*60;
  for(let i=1;i<=50;i++){
   frames(Math.ceil(i*interval-1e-8)-Math.ceil((i-1)*interval-1e-8)-1);
   const rounds=i*(seeds[t].flight==='burst'?2:1);
   assert.equal(count(),rounds);
   frames(1);assert.equal(count(),rounds+1,seeds[t].name+' 第 '+(i+1)+' 轮');
  }
 }
});

test('星芒兰每发只穿透同排最近三只敌人，重叠敌人也只伤一次',()=>{
 const {game,put,spawn,frames}=garden();
 game.plants=[];
 put(5,3,0);
 const other=spawn(2,0,546);
 const foes=[632,581,554,553].map(x=>spawn(3,0,x));
 frames(60);
 assert.equal(other.hp,120);
 assert.deepEqual(foes.map(e=>e.hp),[120,90,90,90]);
 assert.equal(game.shots.length,0);
 frames(70);
 assert.deepEqual(foes.map(e=>e.hp),[120,60,60,60]);
});

test('铃露草只恢复九格内存活的植物，生命不会溢出',()=>{
 const {game,put,frames}=garden();
 game.plants=[];
 const bell=put(6,0,0),shield=put(3,1,1),far=put(0,2,1),dead=put(2,1,0);
 bell.hp-=10;shield.hp-=180;far.hp-=70;dead.hp=0;
 frames(190,false);
 assert.equal(shield.hp,1120);
 frames(179);
 assert.equal(shield.hp,1120);
 frames(3);
 assert.equal(bell.hp,260);
 assert.equal(shield.hp,1180);
 assert.equal(far.hp,110);
 assert.equal(dead.hp,0);
 assert.equal(game.fx.filter(e=>e.kind==='heal').length,2);
 frames(182);
 assert.equal(shield.hp,1240);
});

test('疾风僵灵周期性冲刺，寒冰会压制冲刺',()=>{
 const {game,spawn,frames,isDashing}=garden();
 game.plants=[];
 const fast=spawn(0,3),cold=spawn(4,3);
 cold.slow=8;
 frames(160);
 assert.ok(!isDashing(fast));
 frames(20);
 assert.ok(isDashing(fast));
 assert.ok(!isDashing(cold));
 const fastX=fast.x,coldX=cold.x;
 frames(30);
 assert.ok(Math.abs(fastX-fast.x-38*1.85/2)<.001);
 assert.ok(Math.abs(coldX-cold.x-38*.54/2)<.001);
 frames(40);
 assert.ok(!isDashing(fast));
});

test('荆冠领主半血狂暴后移速和啃咬伤害提高，击倒只计一次',()=>{
 const {game,put,spawn,frames,hurt,isEnraged}=garden();
 game.plants=[];
 const boss=spawn(1,4),x=boss.x;
 frames(60);
 assert.ok(Math.abs(x-boss.x-18)<.001);
 const shield=put(3,1,4);
 boss.x=shield.x+48;
 frames(16);
 assert.equal(shield.hp,1300-36);
 hurt(boss,700);
 frames(29);assert.equal(isEnraged(boss),false);
 frames(1);
 assert.ok(isEnraged(boss));
 frames(10);
 assert.equal(shield.hp,1300-36-72);
 game.plants=[];
 const oldX=boss.x;
 frames(60);
 assert.ok(Math.abs(oldX-boss.x-27)<.001);
 hurt(boss,700);hurt(boss,900);
 assert.equal(game.kills,1);
});

for(const roll of [.25,.249])test('弓手与寒冰普攻正常，樱桃'+(roll<.25?'蓄力后引爆':'按原引线引爆'),()=>{
 const math=Object.assign(Object.create(Math),{random:()=>roll});
 const {game,put,spawn,frames,midX,sounds}=garden(null,null,{Math:math});
 game.plants=[];
 put(1,0,0);put(2,1,0);
 const cherry=put(4,4,5);
 const first=spawn(0,0,568),behind=spawn(0,0,577),ice=spawn(1,0,580);
 const blast=spawn(3,2,midX(6)),safe=spawn(4,0,midX(7));
 frames(40);
 assert.equal(blast.hp,blast.maxHp);
 assert.equal(!!cherry.windup,roll<.25);
 frames(1);
 assert.equal(blast.hp,roll<.25?blast.maxHp:0);
 frames(13);
 assert.equal(first.hp,100);
 assert.equal(behind.hp,120);
 assert.equal(ice.hp,102);
 assert.ok(ice.slow>1);
 if(roll<.25){
  // Frame 8 starts the 48-frame charge. The expired fuse waits for release.
  frames(1);
  assert.equal(blast.hp,blast.maxHp);
  assert.equal(sounds.includes('blast'),false);
  frames(1);
 }
 assert.equal(blast.hp,0);
 assert.equal(cherry.hp,0);
 assert.equal(safe.hp,120);
 // Distinguish the signature from the ordinary explosion.
 assert.equal(game.fx.filter(f=>f.kind==='boom').length,1);
});

test('蒲公英在一次旋转中复用花瓣轮廓，九次先填充再描边',()=>{
 const {drawPlant,petals,depth}=garden();
 drawPlant(38,0,0,1,.75,.2,1,true);
 assert.equal(depth(),0);
 assert.equal(petals.length,18);
 const outline=petals[0][1];
 assert.match(outline.d,/^M0 1 Q/);
 for(const [i,[op,p]] of petals.entries()){
  assert.equal(op,i%2?'stroke':'fill');
  assert.equal(p,outline);
 }
});

test('底座首次绘制前预建全部 45 格，旧纹理的迟到事件不能清空新图集',()=>{
 const sheets=[],draws=[];
 function createElement(tag){
  assert.equal(tag,'canvas');
  const tile=new EventTarget();
  const ctx={slots:0,lost:false,setTransform(){this.slots++},isContextLost(){return this.lost}};
  tile.getContext=()=>ctx;
  sheets.push(tile);
  return tile;
 }
 const {game,put,drawGarden,depth}=garden(undefined,tile=>{
  assert.equal(tile.getContext().slots,45);
  draws.push(sheets.indexOf(tile));
 },{document:{createElement}});
 game.plants=[];
 put(5,0,0,false).age=1;
 drawGarden(null);
 put(5,4,8,false).age=1;
 drawGarden(null);
 sheets[0].getContext().lost=true;
 drawGarden(null);
 sheets[0].dispatchEvent(new Event('contextlost'));
 drawGarden(null);
 sheets[1].dispatchEvent(new Event('contextlost'));
 drawGarden(null);
 assert.deepEqual(draws,[0,0,0,1,1,1,1,2,2]);
 assert.equal(depth(),0);
});

test('所有新增角色的预览、战斗及特效绘制都能正确恢复画布状态',()=>{
 const {game,put,spawn,hurt,frames,drawPlant,drawGarden,drawFX,drawFoes,depth}=garden();
 game.plants=[];
 for(let t=0;t<58;t++){
  drawPlant(t,0,0,1,1,1,.25);
  assert.equal(depth(),0);
 }
 put(5,0,0);
 const ally=put(3,2,1);ally.hp-=100;
 const bell=put(6,1,0);bell.timer=.2;
 spawn(0,3,810).cycle=2.7;
 const boss=spawn(1,4);hurt(boss,735);boss.slow=3;
 frames(18);
 for(let t=5;t<50;t++)spawn(t%5,t,960);
 for(const pick of [5,6,7,8,9,10,11,12]){
  game.pick=pick;
  drawGarden({row:4,col:8});drawFX();drawFoes();
  assert.equal(depth(),0);
 }
});

test('卡位与植物编号分离，第八快捷键始终铲除，高编号卡可换位出战',()=>{
 const {game,point,gardenInput}=garden();
 game.deck=[7,12,8,9,10,11,5];
 for(const slot of [0,1,2,3,4,5,6]){
  game.gold=500;gardenInput('card'+slot);assert.equal(game.pick,game.deck[slot]);
  gardenInput('tile',point(4,2));assert.equal(game.plants.at(-1).t,game.deck[slot]);
  gardenInput('card7');gardenInput('tile',point(4,2));
  assert.equal(game.plants.length,6);
 }
 game.deck=[1];gardenInput('card1');assert.equal(game.pick,null);
});
test('火绒椒只溅射同排一格，雷光莲跨行选最近两个目标',()=>{
 for(const t of [7,11]){
  const {game,put,spawn,frames}=garden();game.plants=[];put(t,2,0);
  const list=[[2,600],[2,680],[3,610],[2,763],[2,892]].map(([r,x])=>spawn(r,0,x));
  frames(32);
  assert.deepEqual(list.map(e=>e.hp),t===7?[88,102,120,120,120]:[72,88,88,120,120]);
 }
});
test('刺栗只反伤啃咬者，双穗麦开战后才产生两颗可收集的阳光',()=>{
 const {game,put,spawn,frames}=garden();game.plants=[];game.drops=[];
 const wall=put(8,1,2),foe=spawn(1,1,wall.x+45);put(9,4,0);game.sky=30;
 frames(600,false);assert.equal(game.drops.length,0);assert.equal(foe.hp,280);
 frames(16);assert.equal(foe.hp,252);assert.equal(wall.hp,924);
 frames(470);assert.equal(game.drops.length,2);assert.notEqual(game.drops[0].dx,game.drops[1].dx);
});
test('风铃蕨覆盖相邻行且不越界，月霜菇限制横纵范围并减速',()=>{
 const {game,put,spawn,frames}=garden();game.plants=[];
 put(10,0,0);const a=spawn(0,0,600),b=spawn(1,0,600),c=spawn(2,0,600);
 frames(12);assert.equal(game.shots.length,2);frames(20);
 assert.deepEqual([a.hp,b.hp,c.hp],[104,104,120]);
 game.plants=[];game.foes=[];put(12,2,2);
 const targets=[[2,600],[1,900],[3,700],[0,800],[2,1100]].map(([r,x])=>spawn(r,0,x));
 frames(16);assert.deepEqual(targets.map(e=>e.hp),[120,92,92,120,120]);
 assert.deepEqual(targets.map(e=>e.slow>0),[false,true,true,false,false]);
});
test('冻结完整覆盖最后一帧，首领不会提前施法或移动',()=>{
 for(const seconds of [1,2,3,4,6,8]){
  const {game,put,spawn,frames,foeStats}=garden();game.plants=[];
  const wall=put(3,0,2),hp=wall.hp;
  wall.roll=99;
  const boss=spawn(0,49),x=boss.x;
  boss.skillTime=1/60;boss.freeze=seconds;
  frames(seconds*60);
  assert.equal(wall.hp,hp,seconds+' 秒冻结结束前受到了星爆');
  assert.equal(boss.x,x);
  assert.equal(boss.freeze,0);
  frames(1);
  assert.equal(wall.hp,hp-foeStats[boss.t].power);
  assert.ok(boss.x<x);
 }
});
test('护盾在最后一帧仍能挡住啃咬，下一口正常扣血',()=>{
 for(const seconds of [10,3,6,7]){
  const {game,put,spawn,frames}=garden();game.plants=[];
  const wall=put(3,0,2),hp=wall.hp;
  wall.roll=99;wall.shield=seconds;
  const foe=spawn(0,0,wall.x+40);
  frames(seconds*60-1);
  foe.bite=.01;
  frames(1);
  assert.equal(wall.hp,hp);
  assert.equal(wall.shield,0);
  frames(40);
  assert.equal(wall.hp,hp-36);
 }
});
test('最后一帧的减速抑制治疗，易伤仍对当帧灼烧生效，随后恢复正常',()=>{
 const {game,spawn,frames}=garden();game.plants=[];
 const e=spawn(2,6,1000);
 Object.assign(e,{hp:200,slow:1,mark:1,skillTime:.999,burn:20,burnTime:2,burnTick:1});
 frames(60);
 assert.equal(e.hp,170);
 assert.equal(e.mark,0);assert.equal(e.slow,0);
 assert.ok(Math.abs(e.x-(1000-e.speed*.54))<1e-8);
 e.skillTime=.01;frames(60);
 assert.equal(e.hp,166);
 assert.ok(Math.abs(e.x-(1000-e.speed*1.54))<1e-8);
});
test('敌方技能恰好在减速或免伤末帧到期时，不会拖到下一帧绕过保护',()=>{
 for(const id of [6,12,13,15,49]){
  const {game,spawn,put,signatureCast,frames,foeStats}=garden();
  game.plants=[];game.ticket=1;
  const blocked=id===15||id===49;
  // 飞絮、星河倾泻、金沙壁垒分别提供 2 秒减速、4 秒减速、4 秒免伤。
  const plant=put(blocked?51:id===6?38:57,0,0);
  plant.timer=99;plant.roll=99;
  const e=spawn(0,id);
  e.hp-=45;
  assert.ok(signatureCast(plant,true));
  const hp=plant.hp,enemyHp=e.hp;
  frames((id===6?2:4)*60-1);
  assert.ok(blocked?plant.shield>0:e.slow>0);
  const x=e.x;
  frames(2);
  const name=foeStats[id].name;
  assert.equal(blocked?plant.shield:e.slow,0,name);
  assert.equal(plant.hp,hp,name);
  assert.equal(e.hp,enemyHp,name);
  assert.ok(x-e.x<2,name);
 }
});
test('敌方技能按首次与循环间隔准点触发，冻结暂停，小数余量跨周期保留',()=>{
 for(const [id,first,period] of [[5,3,7],[6,2,2],[10,4,12],[12,4,6],[20,4,8],[22,4,7],[28,4,9],[49,4,10]]){
  const {game,spawn,frames,foeStats}=garden();
  game.plants=[];
  const e=spawn(0,id),name=foeStats[id].name;
  e.freeze=.5;
  frames(30);assert.equal(e.skillTime,first,name);
  for(const seconds of [first,period]){
   frames(seconds*60-1);
   assert.ok(Math.abs(e.skillTime-1/60)<1e-8,name);
   frames(1);assert.equal(e.skillTime,period,name);
  }
  e.skillTime=.025;
  frames(1);assert.ok(Math.abs(e.skillTime-(.025-1/60))<1e-8,name);
  frames(1);assert.ok(Math.abs(e.skillTime-(period+.025-2/60))<1e-8,name);
 }
});
test('鼓点只加速同排，永夜号角全场生效，苔甲受减速时停止再生',()=>{
 const {game,spawn,frames,hurt}=garden();game.plants=[];
 const drum=spawn(1,5),near=spawn(1,0),far=spawn(2,6);hurt(far,80);
 frames(181);assert.ok(near.haste>0&&drum.haste>0);assert.equal(far.haste,0);
 assert.equal(far.hp,296);far.slow=5;frames(70);assert.equal(far.hp,296);
 const king=spawn(0,10);frames(241);assert.ok(king.haste>5&&far.haste>5&&near.haste>5);
 frames(361);assert.equal(far.haste,0);assert.equal(far.hp,344);
});
test('烬羽王半血时击中一至五行只响一次，空场、樱桃和后续伤害不触发爆破',()=>{
 for(const n of [0,1,5]){
  const {game,put,spawn,hurt,sounds,battleStep}=garden();
  game.plants=[];
  const walls=Array.from({length:n},(_,i)=>put(3,i,4));
  put(4,0,6);
  const boss=spawn(1,9);
  hurt(boss,boss.maxHp/2);
  for(let i=0;i<53;i++)battleStep(1/60);
  assert.ok(walls.every(p=>p.hp===1300));
  assert.deepEqual(sounds,['foe:9:charge','foe:9:release']);
  battleStep(1/60);
  assert.equal(sounds.filter(s=>s==='foe:9:hit').length,n?1:0);
  sounds.length=0;
  hurt(boss,1);
  assert.deepEqual(sounds,[]);
  assert.ok(walls.every(p=>p.hp===1200));
 }
});
test('击退不能提前下一口，离开啃咬范围时仍会消耗冷却，远退后正常起咬',()=>{
 function run(gap,t){
  const {game,put,spawn,frames,sounds}=garden();
  game.plants=[];
  const wall=put(3,2,6);
  spawn(2,2,wall.x+gap);
  if(t)put(t,2,0);
  const bites=[],hits=[];
  for(let i=1;i<=300;i++){
   sounds.length=0;frames(1);
   if(sounds.includes('bite:2:hit'))bites.push(i);
   if(sounds.includes('hit'))hits.push(i);
  }
  return {bites,hits,hp:wall.hp};
 }
 const base=run(30);
 assert.deepEqual(base.bites,[14,54,93,133,173,212,252,291]);
 // 白玉葱第一发在第三口后一帧命中，第二发打断将要出口的啃咬。
 const near=run(30,21);
 assert.deepEqual(near.hits,[94,167,240]);
 assert.deepEqual(near.bites,[14,54,93,133,180,220,259,299]);
 assert.equal(near.hp,base.hp);
 // 短暂退到范围外，再次接触仍要等上次啃咬的 0.66 秒间隔。
 const brief=run(55,21);
 assert.deepEqual(brief.bites.slice(0,4),base.bites.slice(0,4));
 // 翡翠瓜改为抛射，跨 708 像素用 76 帧。第 86 帧提前打断第三口，
 // 击退后 93 帧回到攻击范围，重新起咬 14 帧，第二发再次打断。
 const far=run(60,35);
 assert.deepEqual(far.hits,[86,214]);
 assert.deepEqual(far.bites,[14,54,192]);
 assert.equal(far.hp,1300-3*36);
});
test('跃进同帧种下或刚进入啃咬范围的盾卫能挡住敌人，其他行和樱桃不挡',()=>{
 const jumpers=garden().foeStats.filter(f=>f.trait==='jump');
 assert.ok(jumpers.length);
 for(const {id,power} of jumpers){
  for(const [gap,delay] of [[-10,1],[21,1],[59.9,1],[60,1],[60.1,2],[75,1]]){
   const {game,spawn,put,battleStep,midX}=garden();
   game.plants=[];
   const e=spawn(2,id,midX(3)+gap);
   e.skillTime=delay/60;
   const wall=put(3,2,3);
   for(let i=0;i<delay;i++)battleStep(1/60);
   assert.ok(e.biting&&e.x>=wall.x+Math.min(gap,59),id+' gap='+gap);
   for(let i=0;i<15;i++)battleStep(1/60);
   assert.ok(wall.hp<1300);
  }
  const {game,spawn,put,battleStep,midX}=garden();
  game.plants=[];
  put(3,3,3);put(4,2,3);
  const start=midX(3)+21,e=spawn(2,id,start);
  e.skillTime=0;battleStep(1/60);
  assert.ok(!e.biting&&e.x<=start-power);
 }
});
test('跃进前一帧吃掉或铲除目标时按当前防线起跳，减速和新种的盾卫仍能拦截',()=>{
 for(const {id,name,speed,power} of garden().foeStats.filter(f=>f.trait==='jump')){
  for(const mode of ['eaten','shovel','slow','replace','next']){
   const {game,spawn,put,frames,gardenInput,point,midX}=garden();
   game.plants=[];
   // The fifth bite lands on frame 239, just before the first jump at 4 s.
   const e=spawn(2,id,midX(5)-5+66*speed/60);
   frames(66);
   const food=put(mode==='shovel'?3:0,2,5);
   const next=mode==='next'&&put(3,2,4);
   frames(173);
   if(mode==='shovel'){
    gardenInput('card7');gardenInput('tile',point(2,5));
   }else assert.equal(food.hp,0);
   assert.ok(!game.plants.includes(food)&&e.biting);
   if(mode==='slow')e.slow=1/60;
   if(mode==='replace')put(3,2,5);
   const x=e.x;
   frames(1);
   const expected=next?next.x+60:mode==='replace'?x:mode==='slow'?x-speed*.54/60:x-power-speed/60;
   assert.ok(Math.abs(e.x-expected)<1e-8,name+' '+mode+' '+e.x+' != '+expected);
   assert.equal(e.biting,mode==='next'||mode==='replace');
   assert.equal(e.skillTime,6);
  }
 }
});
test('两种小首领分别减免弹丸伤害和减速，烬羽王半血蓄力完成后灼烧每行最前排',()=>{
 const {game,put,spawn,frames,hurt}=garden();game.plants=[];
 put(1,0,0);const rock=spawn(0,7,600),cold=spawn(1,8,1000);cold.slow=5;
 frames(60);assert.equal(rock.hp,508);assert.ok(Math.abs(cold.x-(1000-24*.82))<.001);
 hurt(rock,250);frames(60);assert.equal(rock.hp,238);
 const front=put(3,3,7),back=put(0,3,0),other=put(8,4,4),king=spawn(2,9);
 hurt(king,899);assert.equal(front.hp,1300);hurt(king,1);hurt(king,10);
 frames(53);assert.deepEqual([front.hp,back.hp,other.hp],[1300,180,960]);
 frames(1);
 assert.deepEqual([front.hp,back.hp,other.hp],[1200,180,860]);
});
test('58 种植物均可随机、主动施放独立技能，单次机会不能复用，失去目标不扣机会',()=>{
 const names=new Set();
 for(let t=0;t<58;t++){
  const {game,seeds,put,spawn,skillStep,signatureCast}=garden();
  game.plants=[];const p=put(t,2,4),foe=spawn(2,10,p.x+60);p.hp-=90;
  names.add(seeds[t].signature.name);game.ticket=0;
  assert.equal(signatureCast(p,true),false);
  game.ticket=1;
  const state=()=>[game.gold,p.hp,p.shield,foe.hp,foe.freeze,foe.mark,foe.slow,foe.burn,foe.x];
  const before=state();
  assert.ok(signatureCast(p,true),seeds[t].name);
  assert.notDeepEqual(state(),before,seeds[t].name);
  assert.equal(game.ticket,0);assert.equal(signatureCast(p,true),false);
  // Give the automatic roll fresh targets too. Reapplying a full-length
  // shield or burn on the same frame as a manual cast has no effect.
  game.plants=[];game.foes=[];game.fx=[];game.ticket=1;
  const next=put(t,2,4);
  spawn(2,10,next.x+60);
  next.roll=0;next.hp-=50;
  skillStep(next,.02,()=>.8);assert.equal(game.fx.length,0);
  next.roll=0;skillStep(next,.02,()=>.05);
  assert.equal(next.windup.manual,false);
  for(let i=0;i<47;i++)skillStep(next,1/60);
  assert.equal(game.fx.length,0,seeds[t].name);
  skillStep(next,1/60);
  assert.ok(game.fx.some(f=>f.kind==='text'),seeds[t].name);
  assert.equal(game.ticket,1);
 }
 assert.equal(names.size,58);
 const {game,signatureCast}=garden();game.ticket=1;
 assert.ok(!signatureCast(game.plants[0],true));assert.equal(game.ticket,1);
});
test('普通植物的自动技能准点判定，旧档小数余量跨周期保留',()=>{
 const {put,skillStep}=garden();
 for(const first of [8,9,10,.025]){
  const p=put(1,0,0);p.roll=first;
  let frame=0,reads=0;
  // 10.008 秒的周期不是整帧，不能每次都上取整。
  const random=()=>++reads%2?.502:.9;
  for(let i=0;i<20;i++){
   const due=Math.ceil((first+i*10.008)*60-1e-8);
   while(frame<due-1){skillStep(p,1/60,random);frame++}
   assert.equal(reads,i*2);
   skillStep(p,1/60,random);frame++;
   assert.equal(reads,(i+1)*2,first+' 秒起第 '+(i+1)+' 次判定');
   assert.ok(Math.abs(p.roll-(first+(i+1)*10.008-frame/60))<1e-8);
  }
 }
});
test('樱桃在第八帧只判定一次，自动技能不消耗主动机会',()=>{
 for(const chance of [.249,.25]){
  const {game,put,spawn,skillStep}=garden();
  game.plants=[];game.ticket=1;
  const p=put(4,2,4),foe=spawn(2,10,p.x+50),hp=foe.hp;
  let reads=0;
  const step=()=>skillStep(p,1/60,()=>{reads++;return chance});
  for(let i=0;i<7;i++)step();
  assert.equal(reads,0);
  step();
  assert.equal(reads,1);
  assert.equal(p.roll,999);
  for(let i=8;i<55;i++)step();
  assert.equal(foe.hp,hp);
  step();
  assert.equal(reads,1);
  assert.equal(foe.hp<hp,chance<.25);
  assert.equal(game.ticket,1);
 }
});
test('敌人已被推回入口时玉风保留机会和预约，部分敌人仍可击退时照常释放',()=>{
 const {game,put,spawn,signatureReady,signatureCast,sounds}=garden();
 game.plants=[];game.ticket=1;game.armCherry=true;
 const onion=put(21,2,0),foe=spawn(2,0),edge=foe.x;
 foe.x-=100;
 assert.ok(signatureCast(onion,false));assert.equal(foe.x,edge);
 spawn(1,0,700);
 game.fx=[];sounds.length=0;
 assert.equal(signatureReady(onion),false);
 assert.equal(signatureCast(onion,true),false);
 assert.equal(signatureCast(onion,false),false);
 assert.deepEqual([game.ticket,game.armCherry,game.fx.length,sounds.length],[1,true,0,0]);
 const near=spawn(2,0,700);
 assert.ok(signatureReady(onion)&&signatureCast(onion,true));
 assert.deepEqual([game.ticket,game.armCherry,foe.x,near.x],[0,false,edge,865]);
});
test('更长免伤覆盖全队时保留机会，仍能治疗、刷新冷却或保护新植物则可施放',()=>{
 const {game,put,signatureReady,signatureCast}=garden();
 game.plants=[];
 const cotton=put(23,1,0),healer=put(31,1,1),rainbow=put(30,1,2);
 assert.ok(signatureCast(cotton,false));
 game.ticket=1;
 assert.equal(signatureReady(healer),false);
 assert.equal(signatureCast(rainbow,true),false);
 assert.equal(game.ticket,1);
 healer.hp-=100;
 assert.ok(signatureCast(healer,true));assert.equal(healer.hp,270);
 assert.equal(healer.shield,7);
 game.cd[1]=5;
 assert.ok(signatureCast(rainbow,false));assert.equal(game.cd[1],2);
 game.cd[1]=0;
 const newcomer=put(1,2,0);
 assert.ok(signatureCast(rainbow,false));assert.equal(newcomer.shield,3);
 assert.equal(signatureReady(rainbow),false);
});
test('樱桃炸弹无需免伤，其他植物已受保护时保留主动机会和绯红焰预约',()=>{
 const {game,put,spawn,signatureReady,signatureCast,sounds}=garden();
 game.plants=[];game.ticket=1;
 const cotton=put(23,2,1),healer=put(31,2,2),pumpkin=put(16,2,3);
 assert.ok(signatureCast(cotton,false));
 const cherry=put(4,2,4);
 game.armCherry=true;game.fx=[];sounds.length=0;
 for(const caster of [cotton,healer,pumpkin]){
  assert.equal(signatureReady(caster),false);
  assert.equal(signatureCast(caster,false),false);
  assert.equal(signatureCast(caster,true),false);
 }
 assert.deepEqual([game.ticket,game.armCherry,game.fx.length,sounds.length],[1,true,0,0]);
 const enemy=spawn(2,10,cherry.x+50);
 assert.ok(signatureCast(cherry,true));
 assert.deepEqual([game.ticket,game.armCherry,enemy.hp,enemy.burn],[0,false,1950,35]);
});
test('忽略樱桃后，仍可为受伤植物治疗、为新植物套盾或缩短卡片冷却',()=>{
 const {game,put,signatureReady,signatureCast}=garden();
 game.plants=[];
 const cotton=put(23,1,0),healer=put(31,1,1),rainbow=put(30,1,2);
 assert.ok(signatureCast(cotton,false));
 const cherry=put(4,1,3);
 game.ticket=1;game.cd[4]=22;
 assert.ok(signatureCast(rainbow,true));
 assert.equal(game.cd[4],19);
 assert.equal(signatureReady(healer),false);
 cotton.hp-=50;
 assert.ok(signatureCast(healer,false));assert.equal(cotton.hp,980);
 const newcomer=put(3,1,4);
 assert.ok(signatureCast(healer,false));assert.equal(newcomer.shield,3);
 assert.equal(cherry.shield,undefined);
});
test('冻结和易伤都被更长效果覆盖时不会浪费主动机会，任一项可延长即可释放',()=>{
 const {game,put,spawn,signatureReady,signatureCast}=garden();
 game.plants=[];game.ticket=1;
 const bell=put(37,1,1),fern=put(48,2,1),e=spawn(1,1);
 assert.ok(signatureCast(bell,false));
 assert.equal(signatureReady(fern),false);assert.equal(signatureCast(fern,true),false);
 assert.deepEqual([game.ticket,e.freeze,e.mark],[1,4,4]);
 e.mark=2;
 assert.ok(signatureCast(fern,true));
 assert.deepEqual([game.ticket,e.freeze,e.mark],[0,4,3]);
});
test('三次灼烧均更强时保留机会，只要末次灼烧能增强就可释放，兼容旧档',()=>{
 const {game,put,spawn,signatureReady,signatureCast,frames}=garden();
 game.plants=[];game.ticket=1;
 const fruit=put(20,2,0),coral=put(43,1,0),foe=spawn(2,10);
 assert.ok(signatureCast(fruit,false));
 assert.equal(signatureReady(coral),false);
 delete foe.burnNext;delete foe.burnLast;
 assert.equal(signatureCast(coral,true),false);assert.equal(game.ticket,1);
 frames(60);
 assert.ok(signatureCast(coral,true));assert.equal(game.ticket,0);
 assert.deepEqual([foe.burn,foe.burnNext,foe.burnLast],[55,55,22]);
 const lava=put(22,3,0);
 assert.ok(signatureCast(lava,false));
 assert.deepEqual([foe.burn,foe.burnNext,foe.burnLast],[55,55,38]);
});
test('龙鳞果普攻不覆盖龙息，三次强灼烧到期后按普通威力结算',()=>{
 const {game,put,spawn,frames,signatureCast}=garden();
 game.plants=[];game.ticket=1;
 const fruit=put(20,2,0),target=spawn(2,10,600);
 assert.ok(signatureCast(fruit,true));
 const burns=[];
 for(let second=1;second<=5;second++){
  frames(59);
  const before=target.hp;
  frames(1);burns.push(before-target.hp);
 }
 assert.deepEqual(burns,[55,55,55,9,9]);
});
test('新增普通攻击、防御、持续灼烧和僵灵技能参与战斗',()=>{
 const {game,put,spawn,frames,midX}=garden();
 game.plants=[];const p=put(20,0,0);const enemy=spawn(0,2,600);
 const g=put(16,1,2);spawn(1,0,g.x+46);
 const patient=spawn(3,0,900);patient.hp=50;spawn(3,12,960);
 frames(60);assert.equal(enemy.hp,494);assert.equal(g.hp,1600-2*22);
 p.hp=0;frames(189);assert.equal(enemy.hp,467);assert.equal(patient.hp,73);
 const jumper=spawn(2,13,midX(6)),wall=put(3,2,5);jumper.skillTime=0;
 frames(2);assert.ok(jumper.x>=wall.x+59);assert.ok(jumper.biting);
});

test('50 种僵灵分别产生可见的威胁预警、释放和实际命中，冻结中前摇暂停',()=>{
 const {game,put,spawn,hurt,fireSeed,battleStep,drawFoes,drawFX,depth,sounds,foeStats,foeSigns}=garden();
 const visuals=new Set();
 assert.equal(foeStats.length,50);
 for(const {id,name,trait} of foeStats){
  const sign=foeSigns[id];
  if(trait)assert.equal(sign.kind,trait,name);
  visuals.add([sign.glyph,sign.crest,sign.color,sign.lead].join('|'));
  game.plants=[];game.foes=[];game.shots=[];game.fx=[];
  const wall=put(3,2,2),e=spawn(2,id,wall.x+(sign.melee?50:430));
  if(sign.passive)fireSeed(put(2,2,0));
  if(sign.kind==='fire'||sign.kind==='rage')hurt(e,Math.ceil(e.maxHp/2));
  if(sign.kind==='mend')hurt(e,100);
  const cue=phase=>'foe:'+id+':'+phase;
  const phases=[],timing=[];
  let ticks=0;
  for(let f=1;f<=300;f++){
   sounds.length=0;
   battleStep(1/60);
   if(e.tell){
    if(!ticks)drawFoes();
    assert.ok(e.tell.q>=0&&e.tell.q<=1,name);
    ticks++;
   }
   for(const s of sounds)if(s.startsWith('foe:')){phases.push(s);timing.push(f)}
   if(sounds.includes(cue('hit')))break;
  }
  assert.ok(ticks>=8,name);
  assert.deepEqual(phases,['charge','release','hit'].map(cue),name);
  assert.ok(timing[0]<timing[1]&&timing[1]<timing[2],name);
  assert.ok(!e.tell&&game.fx.some(f=>f.kind==='foeStrike'&&f.t===id),name);
  drawFX();assert.equal(depth(),0,name);
 }
 assert.equal(visuals.size,50);
 game.foes=[];game.plants=[];game.fx=[];
 const boss=spawn(2,9),front=put(3,2,2);
 hurt(boss,900);battleStep(1/60);
 const left=boss.fury,q=boss.tell.q;
 boss.freeze=.5;
 for(let i=0;i<30;i++)battleStep(1/60);
 assert.equal(boss.fury,left);assert.equal(boss.tell.q,q);
 hurt(boss,900);
 for(let i=0;i<60;i++)battleStep(1/60);
 assert.equal(front.hp,1300);
});

test('前排拦截普通弹时后排不误报防御，穿透预警只到剩余命中次数',()=>{
 for(const [t,blockers,expected] of [[1,1,false],[5,2,true],[5,3,false]]){
  const {game,put,spawn,fireSeed,battleStep,sounds}=garden();
  game.plants=[];
  const p=put(t,2,0);
  for(let i=0;i<blockers;i++)spawn(2,0,780+12*i);
  const back=spawn(2,2,825);
  fireSeed(p);
  for(let n=0;n<70;n++)battleStep(1/60);
  assert.equal(back.hp,expected?510:540);
  assert.deepEqual(sounds.filter(s=>s.startsWith('foe:2:')),
   expected?['foe:2:charge','foe:2:release','foe:2:hit']:[]);
 }
});

test('抛射和延迟爆破只有预计直击的护甲目标举盾，溅射目标正常受伤',()=>{
 for(const t of [13,22]){
  const {game,put,spawn,fireSeed,battleStep,sounds,seeds}=garden();
  game.plants=[];
  const p=put(t,2,0),front=spawn(2,1,800),back=spawn(2,2,825);
  fireSeed(p);
  for(let n=0;n<80;n++)battleStep(1/60);
  assert.equal(front.hp,front.maxHp-seeds[t].damage);
  assert.equal(back.hp,back.maxHp-seeds[t].power);
  assert.deepEqual(sounds.filter(s=>s.startsWith('foe:')),
   ['foe:1:charge','foe:1:release','foe:1:hit']);
 }
});

test('抛物线越过途中敌人，按预判落点直击或溅射，延迟引信不会提前爆炸',()=>{
 for(const t of [13,22,35,43,55]){
  const {game,put,spawn,fireSeed,flySeed,drawFX,depth,seeds}=garden();
  game.plants=[];
  const p=put(t,2,0),e=spawn(2,0,1050);
  fireSeed(p);
  const b=game.shots[0],moved=spawn(2,0,720);
  assert.ok(b.aim<e.x);
  e.x=b.aim+80;
  flySeed(b,b.landing/2);
  assert.ok(b.y<p.y-80);
  assert.equal(moved.hp,120);
  drawFX();assert.equal(depth(),0);
  const arrival=spawn(2,0,b.aim+8),outside=spawn(2,0,b.aim-113);
  flySeed(b,b.landing/2);
  if(seeds[t].flight==='fuse'){
   assert.equal(b.wait,.24);
   flySeed(b,.239);drawFX();
   assert.ok(!b.dead);assert.equal(arrival.hp,120);assert.equal(e.hp,120);
   flySeed(b,.001);
  }
  assert.equal(b.dead,true);
  assert.equal(arrival.hp,120-seeds[t].damage);
  assert.equal(e.hp,seeds[t].trait==='splash'?120-seeds[t].power:120);
  assert.equal(outside.hp,120);
 }
});

test('散射从同一发射点斜向前进，追踪弹在本行目标死亡后转向邻行',()=>{
 for(const t of [10,24]){
  const {game,put,spawn,fireSeed,flySeed,drawFX,depth,seeds}=garden();
  game.plants=[];
  const p=put(t,2,0),e=spawn(2,0,950),next=spawn(3,0,850);
  fireSeed(p);
  assert.equal(game.shots.length,t===10?3:1);
  const b=game.shots.at(-1);
  assert.equal(b.y,p.y-2);
  e.hp=0;
  for(let i=0;i<14;i++)flySeed(b,1/60);
  assert.ok(b.y>p.y&&b.y<p.y+116);
  assert.equal(next.hp,120);
  drawFX();assert.equal(depth(),0);
  for(let i=0;i<90&&!b.dead;i++)flySeed(b,1/60);
  assert.equal(next.hp,120-seeds[t].damage);
  assert.ok(Math.hypot(b.x-next.x,b.y-(p.y+116))<=34.001);
 }
});

test('连发分两次造成伤害，第二发隔 100 毫秒，合计等于图鉴伤害',()=>{
 for(const t of [32,49]){
  const {game,put,spawn,plantStep,flySeed,seeds}=garden();
  game.plants=[];
  const p=put(t,2,0),e=spawn(2,0,750);
  p.timer=0;
  for(let i=0;i<6;i++)plantStep(1/60,true);
  assert.equal(game.shots.length,1);
  plantStep(1/60,true);
  assert.equal(game.shots.length,2);
  flySeed(game.shots[0],1);
  assert.equal(e.hp,120-Math.ceil(seeds[t].damage/2));
  flySeed(game.shots[1],1);
  assert.equal(e.hp,120-seeds[t].damage);
 }
});

test('连珠破逐支瞄准，星雨、直射和抛射锁定落点，追踪可转向，空发不扣机会',()=>{
 for(const t of [1,11,13,18,20]){
  const {game,put,spawn,skillStep,drawSkillFlights,depth,sounds}=garden();
  game.plants=[];game.ticket=1;
  const p=put(t,2,0),e=spawn(2,10,960);
  p.windup={left:.8,manual:true};
  for(let f=1;f<=47;f++){
   skillStep(p,1/60);
   // Move just after this move's actual release. Dragon Breath launches
   // on frame 36, five frames later than the old fixed test trigger.
   if(sounds.at(-1)==='plant:'+t+':release'&&e.x===960)e.x-=180;
   if(f===42){drawSkillFlights();assert.equal(depth(),0)}
  }
  assert.equal(game.ticket,1);assert.equal(e.hp,2400);
  skillStep(p,1/60);
  const damage=t===1?110:t===18?260:0;
  assert.equal(e.hp,2400-damage,'plant '+t);
  assert.equal(game.ticket,damage?0:1);
  assert.equal(sounds.includes('plant:'+t+':hit'),!!damage);
 }
 const {game,put,spawn,skillStep,sounds}=garden();
 game.plants=[];game.ticket=1;
 const p=put(1,2,0);
 p.windup={left:.8,manual:true};
 for(let i=0;i<47;i++)skillStep(p,1/60);
 const late=spawn(2,10,960);
 skillStep(p,1/60);
 assert.equal(late.hp,2400);assert.equal(game.ticket,1);
 assert.deepEqual(sounds,[]);
});

test('龙息发射前修正瞄准位置，锁定后不会追踪',()=>{
 const {game,put,spawn,skillStep,sounds}=garden();
 game.plants=[];game.ticket=1;
 const p=put(20,2,0),e=spawn(2,10,960);
 p.windup={manual:true,left:.8};
 for(let i=0;i<35;i++)skillStep(p,1/60);
 assert.equal(sounds.length,0);
 e.x-=180;
 skillStep(p,1/60);
 assert.deepEqual(sounds,['plant:20:release']);
 assert.ok(Math.abs(e.x-p.windup.aim.x)<4);
 for(let i=0;i<12;i++)skillStep(p,1/60);
 assert.equal(e.hp,2265);
 assert.equal(game.ticket,0);
});

test('抛射和直射锁定后仍命中落点的僵灵，前排换位不使在途弹失效',()=>{
 for(const [t,damage] of [[13,235],[20,135]]){
  const {game,put,spawn,skillStep,sounds}=garden();
  game.plants=[];game.ticket=1;
  const p=put(t,2,0),first=spawn(2,10,930),second=spawn(2,10,980);
  p.windup={left:.8,manual:true};
  for(let f=1;f<=48;f++){
   skillStep(p,1/60);
   if(f===38)second.x=860;
  }
  assert.equal(first.hp,2400-damage);
  assert.equal(second.hp,2400);
  assert.equal(game.ticket,0);
  assert.deepEqual(sounds,['plant:'+t+':release','plant:'+t+':hit']);
 }
});

test('连珠破按三枚箭各自落点结算，重叠目标不会让伤害翻倍',()=>{
 const {game,put,spawn,skillStep,sounds}=garden();
 game.plants=[];game.ticket=1;
 const p=put(1,2,0),one=spawn(2,10,930),two=spawn(2,10,980),three=spawn(2,10,980);
 p.windup={left:.8,manual:true};
 for(let f=1;f<=48;f++){
  skillStep(p,1/60);
  if(f===30)two.x=three.x=870;
  if(f===42)p.windup=JSON.parse(JSON.stringify(p.windup));
 }
 assert.deepEqual([one.hp,two.hp,three.hp],[2345,2290,2400]);
 assert.equal(game.ticket,0);
 assert.deepEqual(sounds,['plant:1:release','plant:1:hit']);
});

test('穿透和三路散射只标记射线实际经过的目标，恢复存档不会让后来的敌人继承标记',()=>{
 for(const [t,row,damage] of [[5,2,130],[10,1,45],[10,3,45]]){
  const {game,put,spawn,skillStep,drawSkillFlights,depth}=garden();
  game.plants=[];game.ticket=1;
  const p=put(t,2,3),near=spawn(row,10,p.x+66),gone=spawn(row,10,p.x-80);
  const ahead=spawn(row,10,p.x+595),outside=spawn(0,10,p.x+50);
  p.windup={left:.8,manual:true};
  for(let i=0;i<43;i++)skillStep(p,1/60);
  assert.ok(near.waveId&&gone.waveId);
  assert.equal(ahead.waveId,undefined);
  assert.equal(near.hp,2400);
  drawSkillFlights();assert.equal(depth(),0);
  gone.hp=0;
  const replacement=spawn(row,10,gone.x);
  p.windup=JSON.parse(JSON.stringify(p.windup));
  for(let i=0;i<5;i++)skillStep(p,1/60);
  assert.equal(near.hp,2400-damage);
  assert.equal(ahead.hp,2400-damage);
  assert.equal(replacement.hp,2400);
  assert.equal(outside.hp,2400);
  assert.equal(game.ticket,0);
 }
});
