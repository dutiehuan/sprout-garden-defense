'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = ['roster','sprites','abilities','units'].map(n=>fs.readFileSync(path.join(__dirname, '../src/'+n+'.js'), 'utf8')).join('\n');

// Give the real combat code a fresh garden and clock for each test.
function garden(){
 const game={gold:500,phase:'play',deck:[0,1,2,3,4,5,6],pick:null,plants:[],shots:[],drops:[],fx:[],foes:[]};
 let stack=0;
 function noop(){}
 const api=vm.runInNewContext(`
  'use strict';
  const {sin,cos,PI,abs,min,max,hypot,floor}=Math,TAU=2*PI;
  const L=340,T=166,CW=112,CH=118,COLS=9,ROWS=5,R=L+CW*COLS,B=T+CH*ROWS;
  const midX=col=>L+(col+.5)*CW,midY=row=>T+(row+.5)*CH;
  const mix=(a,b,t)=>a+(b-a)*t,clamp=(x,l,h)=>min(h,max(l,x));
  function cellAt(x,y){return {row:floor((y-T)/CH),col:floor((x-L)/CW)}}
  const ambient=1, panel='', hover='', tall=false, vertical=false;
  let tipLeft=0;
  ${source}
  gardenInit();battleInit();
  ({game,seeds,foeStats,put,spawn,gardenInput,isValid,plantStep,battleStep,hurt,midX,midY,
    drawGarden,drawFoes,drawFX,drawPlant,skillStep,signatureCast,isEnraged,isDashing})
 `,{
  game,sound:noop,note:noop,finishGame:()=>{game.phase='lost'},
  at(){stack++},end(){assert.ok(stack>0);stack--},
  c:{rotate:noop},shadow:noop,fade:noop,disk:noop,oval:noop,path:noop,line:noop,
  leaf:noop,label:noop,grad:noop,box:noop,glow:noop,star:noop,sunIcon:noop,daisy:noop
 });
 api.depth=()=>stack;
 api.point=(row,col)=>({x:api.midX(col),y:api.midY(row)});
 api.frames=(n,live=true)=>{
  for(let i=0;i<n;i++){
   api.plantStep(1/60,live);
   if(live)api.battleStep(1/60);
  }
 };
 return api;
}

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
 assert.ok(isEnraged(boss));
 frames(40);
 assert.equal(shield.hp,1300-36-72);
 game.plants=[];
 const oldX=boss.x;
 frames(60);
 assert.ok(Math.abs(oldX-boss.x-27)<.001);
 hurt(boss,700);hurt(boss,900);
 assert.equal(game.kills,1);
});

test('常规弓手、寒冰及樱桃炸弹仍使用各自原有的攻击方式',()=>{
 const {game,put,spawn,frames,midX}=garden();
 game.plants=[];
 put(1,0,0);put(2,1,0);put(4,4,5);
 const first=spawn(0,0,568),behind=spawn(0,0,577),ice=spawn(1,0,580);
 const blast=spawn(3,2,midX(6)),safe=spawn(4,0,midX(7));
 frames(54);
 assert.equal(first.hp,100);
 assert.equal(behind.hp,120);
 assert.equal(ice.hp,102);
 assert.ok(ice.slow>1);
 assert.equal(blast.hp,0);
 assert.equal(safe.hp,120);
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
test('鼓点只加速同排，永夜号角全场生效，苔甲受减速时停止再生',()=>{
 const {game,spawn,frames,hurt}=garden();game.plants=[];
 const drum=spawn(1,5),near=spawn(1,0),far=spawn(2,6);hurt(far,80);
 frames(181);assert.ok(near.haste>0&&drum.haste>0);assert.equal(far.haste,0);
 assert.equal(far.hp,296);far.slow=5;frames(70);assert.equal(far.hp,296);
 const king=spawn(0,10);frames(241);assert.ok(king.haste>5&&far.haste>5&&near.haste>5);
 frames(361);assert.equal(far.haste,0);assert.equal(far.hp,344);
});
test('两种小首领分别减免弹丸伤害和减速，烬羽王仅半血瞬间灼烧每行最前排',()=>{
 const {game,put,spawn,frames,hurt}=garden();game.plants=[];
 put(1,0,0);const rock=spawn(0,7,600),cold=spawn(1,8,1000);cold.slow=5;
 frames(60);assert.equal(rock.hp,508);assert.ok(Math.abs(cold.x-(1000-24*.82))<.001);
 hurt(rock,250);frames(60);assert.equal(rock.hp,238);
 const front=put(3,3,7),back=put(0,3,0),other=put(8,4,4),king=spawn(2,9);
 hurt(king,899);assert.equal(front.hp,1300);hurt(king,1);hurt(king,10);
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
  game.ticket=1;p.roll=0;p.hp-=50;game.fx=[];
  skillStep(p,.02,()=>.8);assert.equal(game.fx.length,0);
  p.roll=0;skillStep(p,.02,()=>.05);assert.ok(game.fx.some(f=>f.kind==='text'),seeds[t].name);
  assert.equal(game.ticket,1);
 }
 assert.equal(names.size,58);
 const {game,signatureCast}=garden();game.ticket=1;
 assert.ok(!signatureCast(game.plants[0],true));assert.equal(game.ticket,1);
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
