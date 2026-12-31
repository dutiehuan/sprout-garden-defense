// Adventure only. Read the combat clock and the actual targets, never advance
// a timer, create a particle or play a sound from a paint pass.
const foeSkillFX=(()=>{
 const ink='#321e3e',light='#fff7d7',frost='#abeaff';
 // Silhouette, engraved detail and individual pose. All contours are local
 // to a 26-unit medallion. The large shape must read without its colour.
 const art=[
  // 花圃、山谷
  ['#ffb879','M-12 -7Q0 -11 12 -7L8 10L3 1H-3L-8 10Z','M-8 -4H8',-.24], // 普通僵灵 · 双牙
  ['#ffa044','M-11 7L-2 -12H2L11 7H13V11H-13V7Z','M-5 -2H5M-9 5H9',.32], // 路障僵灵 · 条纹锥
  ['#a5e0fa','M-9 -9Q0 -13 9 -9L11 6H13V10H-13V6H-11Z','M-6 -6L-7 2M-9 6H9',-.17], // 铁桶僵灵 · 铆边桶
  ['#7ce4ff','M-13 2L6 -12L2 -3H13L-7 12L-3 2Z','M-11 -6H-6M6 7H11',.18], // 疾风僵灵 · 闪电
  ['#ff7360','M-13 -8L-5 -3L0 -13L5 -3L13 -8L9 9H-9Z','M-8 5H8M0 -3V1',-.29], // 荆冠领主 · 荆冠
  ['#ffcb5b','M-11 -4Q0 -10 11 -4V7Q0 13 -11 7Z','M-10 -3Q0 2 10 -3M-7 2L-3 7L1 2L6 7M-8 -11L1 -5',.36], // 鼓点僵灵 · 皮鼓
  ['#94ee85','M-5 11V5H-11V-2H-4Q-11 -2 -10 -11Q-1 -11 0 -4Q2 -12 11 -11Q11 -3 4 -2H11V5H5V11Z','M0 0V7M-4 3H4',-.18], // 苔甲僵灵 · 芽十字
  ['#ffc57c','M-13 3L-9 -7L0 -12L10 -7L13 3H8V10L0 6L-8 10V3Z','M-9 1H9M0 -9V-3',.22], // 岩盔队长 · 裂岩盔
  ['#83f4fc','M-12 -9Q-5 -7 -5 -2L0 -11L5 -2Q5 -7 12 -9L9 3L0 12L-9 3Z','M0 -4V7M-6 0L0 4L6 0',-.25], // 霜角队长 · 冰角
  ['#ff8654','M-3 -13Q7 -8 5 0L11 -6Q15 9 0 12Q-14 10 -11 -5L-6 0Q-2 -4 -3 -13Z','M-3 7L0 1L3 7',.31], // 烬羽王 · 羽焰
  ['#d6a6ff','M-13 5L-8 -2H0L10 -11V10L0 4H-5L-9 10Z','M5 -5V5M-4 -7L-6 -11',-.38], // 永夜王 · 弯号
  // 群岛
  ['#5eebd7','M-5 10L-13 -2Q-12 -9 -6 -8Q0 -15 6 -8Q12 -9 13 -2L5 10Z','M-8 -3L-3 6M0 -7V6M8 -3L3 6',.27], // 潮贝兵 · 扇贝
  ['#8af3aa','M-5 12Q-14 4 -9 -6L-4 2Q-6 -7 2 -12Q7 -8 3 1L11 -6Q13 5 5 12Z','M0 1V9M-4 5H4',-.36], // 海藻医师 · 海草
  ['#55e2ff','M-13 5Q-9 -12 6 -9L12 -12L10 0L1 -5Q-4 -4 -4 1Q2 8 11 4Q5 16 -13 5Z','M-9 4Q-4 9 3 8',.42], // 浪花骑手 · 飞浪
  ['#ffac9a','M-3 11V4L-11 0V-9H-6V-3L-3 -1V-12H3V1L7 -2V-7H12V1L3 6V11Z','M-7 11H7',-.21], // 珊瑚队长 · 珊瑚杖
  ['#69c7ff','M-13 8Q-9 -13 6 -10L12 -4L7 2Q4 -4 0 0Q-2 5 12 7L8 11Z','M-8 6Q-6 -2 -1 -5',.48], // 深潮王 · 卷潮
  // 沙海
  ['#ffdd81','M-12 -11H12L5 -2V2L12 11H-12L-5 2V-2Z','M-6 -7H6L0 -2ZM-4 8L0 5L4 8',-.55], // 流沙客 · 沙漏
  ['#bfe57c','M-4 11V4L-12 1V-7L-7 -9V-3L-4 -2V-10L0 -13L4 -10V1L7 -1V-6L12 -5V3L4 6V11Z','M0 -8V7',.18], // 仙掌卫 · 掌刺
  ['#ffe491','M-11 5L-8 0Q-9 -9 -3 -9V-12H3V-9Q9 -9 8 0L11 5Q0 16 -11 5Z','M-8 5Q0 2 8 5M0 5V9',-.46], // 驼铃使 · 铜铃
  ['#ffc285','M-12 -5L-4 -11L6 -10L12 -3L9 7L0 12L-11 6Z','M-10 -4L-1 0L6 -9M-1 0L0 9',.34], // 砂砾队长 · 砂岩
  ['#ffae59','M5 -12Q-7 -4 1 5Q6 10 13 2Q8 15 -4 11Q-16 6 -11 -5Q-7 -13 5 -12Z','M6 -8V0M2 -4H10',-.53], // 日蚀王 · 蚀日
  // 樱庭
  ['#ffafdb','M-11 8Q-11 -8 2 -11L5 -6L11 -8Q14 8 -5 10Z','M-8 7L4 -3',.57], // 樱吹雪 · 飘瓣
  ['#ffb5c2','M-2 5Q-16 2 -10 -8Q0 -15 10 -8Q16 2 2 5V12H-2Z','M-6 -4L0 3L6 -4M0 -7V2',-.51], // 团扇兵 · 团扇
  ['#ffdf87','M-6 -11H6V-8Q16 0 6 8H-6Q-16 0 -6 -8Z','M-5 0H5M0 -5V5M0 9V12',.27], // 花灯使 · 花灯
  ['#ff95bb','M-12 -4L0 -12L12 -4L0 9Z','M0 -10V6M-10 -4H10M0 9L-5 12',-.58], // 纸鸢队长 · 纸鸢
  ['#ffadd8','M0 -8Q9 -16 8 -5Q17 -4 8 3Q11 14 1 8Q-5 16 -7 6Q-17 4 -9 -3Q-10 -13 0 -8Z','M-4 0H4M0 -4V4',.39], // 绯樱王 · 五瓣樱
  // 雪原
  ['#91edff','M-11 -7L-4 -10L0 -5L5 -12L11 -6L5 11L0 2L-5 12Z','M-6 -5L-5 4M6 -6L5 1',-.22], // 冰锥兵 · 双冰锥
  ['#a6deff','M-11 -7H8L12 1H-7Z','M-12 4Q-10 9 -5 9H12M-3 0V7M7 0V7',.21], // 雪橇手 · 雪橇
  ['#89ffdc','M-11 -7L-4 -11L3 -5L11 -10V3L0 12L-11 3Z','M-7 -4L-2 3L6 -3M0 4V8',-.41], // 极光使 · 光幕盾
  ['#ffd599','M-11 -10L-4 -6L0 -12L4 -6L11 -10L9 5L4 12L0 6L-4 12L-9 5Z','M-8 -2L-4 1M8 -2L4 1',.31], // 雪豹队长 · 豹牙
  ['#abecff','M-3 -12H3V-5L9 -8L12 -3L6 0L12 3L9 8L3 5V12H-3V5L-9 8L-12 3L-6 0L-12 -3L-9 -8L-3 -5Z','M-3 0L0 -3L3 0L0 3Z',-.5], // 白夜王 · 六棱雪
  // 洞窟
  ['#d8baff','M-9 10L-13 -4L-5 0L-3 -9L1 -13L5 -8V0L12 -6L9 10Z','M0 -7V7M-7 2L-4 7M8 1L5 7',.32], // 晶簇兵 · 晶簇
  ['#d6b6ff','M-12 -4H-7L0 -11V11L-7 4H-12Z','M4 -5Q9 0 4 5M8 -9Q16 0 8 9',-.33], // 回音使 · 声纹
  ['#deaeff','M-12 -8L-3 -4L0 11L-10 4ZM2 -5L12 -11L9 4L4 9Z','M-7 -3L-4 3M8 -5L6 2',.24], // 紫晶卫 · 晶牙
  ['#b3bcff','M0 -12L13 9H-13Z','M-8 5L0 -1L9 3M0 -1V7',-.4], // 棱镜队长 · 三棱镜
  ['#e3baff','M-12 -4L-6 -11H6L12 -4L0 12Z','M-10 -4H10M-4 -4L0 8L4 -4L0 -9Z',.48], // 幻晶王 · 钻石
  // 山脉
  ['#ffac6f','M-12 -6L-5 -11L2 -8L8 -11L12 0L5 10L-5 10L-12 2Z','M-7 3L-2 -4L1 2L6 -2',-.28], // 炭火兵 · 炽炭
  ['#ffc394','M-10 11V0H-4V-4H5V0H10V11Z','M-8 -4Q-15 -11 -5 -10Q0 -7 3 -11Q12 -14 10 -6M-7 5H7',.42], // 烟囱怪 · 烟囱
  ['#ff9465','M-11 -10L-3 -7L0 -11L3 -7L11 -10L10 3L0 12L-10 3Z','M-7 -5L0 0L7 -5M-6 2L0 6L6 2',-.26], // 熔铠卫 · 熔纹甲
  ['#ff9956','M-11 8L-6 -12L0 -4L6 -9L12 5L1 11Z','M-6 5L-3 -3L1 4L5 0',.38], // 烈焰队长 · 火山
  ['#ffb349','M0 -13L5 -6L12 -7L9 2L12 8L4 8L0 13L-5 7L-12 6L-8 0L-10 -8L-4 -6Z','M-5 1L0 -6L5 1L0 7Z',-.45], // 熔芯王 · 熔核
  // 森林
  ['#d8ec83','M-12 2Q-12 -12 0 -12Q12 -12 12 2H4L6 11H-6L-4 2Z','M-7 -2L-5 -5M3 -7L6 -4M-6 2H6',.31], // 孢子兵 · 菌伞
  ['#8ff2a2','M-9 8Q-14 -9 0 -9L11 -12Q14 7 1 10Z','M-11 11L6 -6M-4 -5V4H5',-.28], // 苔原医师 · 叶脉
  ['#b9ef72','M-11 -9Q-5 -4 1 -7L10 -12L7 -4L12 -1L4 2L6 10L0 6L-6 12L-6 3L-12 1Z','M-7 -4Q6 -4 0 6',.36], // 藤甲卫 · 刺藤
  ['#ffe38c','M-9 11L-4 2Q-13 5 -12 -4Q-11 -8 -6 -7Q-1 -15 4 -9Q13 -10 11 -1L5 2L9 11Z','M-7 -3L0 3L6 -4M0 3V9',-.37], // 古树队长 · 古树
  ['#bdf79c','M-11 0L-12 -10L-4 -5L0 -12L5 -5L12 -10L10 0L3 5L0 12L-3 5Z','M-7 -3L0 1L7 -3M0 1V6',.47], // 森罗王 · 叶冠
  // 天穹
  ['#c8baff','M-11 0L-7 -5L10 -12L4 -5L13 -6L0 8L-7 11L-12 6Z','M-7 2L-3 0L0 4L-5 7Z',-.53], // 彗尾兵 · 彗星
  ['#f4c5ff','M0 -13L4 -4L12 0L4 4L0 13L-4 4L-12 0L-4 -4Z','M-2 0L0 -3L2 0L0 3Z',.44], // 星尘使 · 星芒盾
  ['#c2b0ff','M-9 1Q-9 -12 3 -11Q16 -7 8 5Q2 11 -4 5Q-8 -2 1 -3Q-1 3 4 0Q6 -7 -1 -6Q-10 -3 -3 11Z','M-12 6L-9 9M7 9L11 6',-.59], // 银河队长 · 旋臂
  ['#ffd284','M0 -13L4 -6L11 -9L9 -2L13 3L6 5L6 12L0 8L-7 12L-6 5L-13 3L-8 -2L-11 -9L-4 -6Z','M0 -6L4 0L0 5L-4 0Z',.52] // 星渊王 · 星爆
 ];
 const quiet=()=>typeof reducedGardenMotion!=='undefined'&&reducedGardenMotion.matches;
 function stamp(t,x,y,z=1,turn=0){
  const [color,body,seam]=art[t];
  at(x,y,z,turn);
  path(body,color,ink,3);
  path(seam,null,ink,2.1);
  end();
 }
 // Damage, ally support and mitigation have different rims. The small notch
 // follows the *actual* remaining charge, even in reduced motion mode.
 function badge(e,x,y,q,u){
  const {kind,passive}=foeSigns[e.t];
  const frozen=e.freeze>0,ready=e.tell.released;
  const rim=frozen?frost:ready?light:passive?'#73dfff':kind==='mend'?'#99fa9f':
   ['ward','horn','drum','rally'].includes(kind)?'#ceb1ff':'#ff7b52';
  const angle=q*TAU-PI/2;
  at(x,y);
  disk(0,0,19,ink,'#291629',2);
  disk(0,0,16.5,null,'#79536d',2.5);
  if(q>0){
   c.beginPath();c.arc(0,0,16.5,-PI/2,angle);
   c.lineWidth=3.5;c.strokeStyle=rim;c.stroke();
  }
  if(frozen){
   box(-6,12,12,8,2,ink);
   line(-2,14,-2,18,frost,2);line(2,14,2,18,frost,2);
  }else if(ready){
   path('M-7 19L0 25L7 19Z',light,ink,1.8);
  }else disk(16.5*cos(angle),16.5*sin(angle),2.4,light);
  stamp(e.t,0,0,.9+.14*u,art[e.t][3]*(1-u));
  end();
 }
 function trace(d,col,width=3){
  path(d,null,ink,width+3);
  path(d,null,col,width);
 }
 // Leave the plant centre open for the player-controlled charge ring.
 function target(p,col,u){
  at(p.x,p.y+26);
  oval(0,0,38,9,null,ink,5);
  oval(0,0,38,9,null,col,2.6);
  const d=49-9*u;
  at(-d,-14);
  trace('M-3 -6L3 0L-3 6',light);
  end();
  at(d,-14);
  trace('M3 -6L-3 0L3 6',light);
  end();end();
 }
 function route(e,col,u,jump){
  const y=midY(e.row);
  let stop;
  if(jump)stop=jumpLanding(e);
  else{
   // Preview the unimpeded sprint, shortened by a wall or expiring haste.
   const seconds=e.t===3?1.2:1;
   const before=max(0,(e.t===3?2.8:4)-e.cycle);
   const boosted=clamp(e.haste-before,0,seconds);
   stop=e.x-e.speed*(foeStats[e.t].power||1.85)*(seconds+.4*boosted);
   for(const p of game.plants)if(blocksLane(p,e))stop=max(stop,min(e.x,p.x+biteReach));
  }
  stop=max(L+9,stop);
  if(e.x-stop<=6)return;
  if(jump){
   // Dotted parabola terminates at the first blocking plant, not beyond it.
   for(let i=1;i<=4;i++){
    const k=i/5;
    disk(mix(e.x,stop,k),y+28-78*k*(1-k),k<=u?3.5:2.5,k<=u?light:col,ink,1.7);
   }
   oval(stop,y+30,8,4,null,ink,5);
   oval(stop,y+30,8,4,null,col,2.5);
  }else{
   line(e.x,y+30,stop,y+30,ink,6);
   line(e.x,y+30,stop,y+30,col,3);
   at(stop,y+30);
   path('M-7 0L5 -7V7Z',light,ink,2);end();
  }
 }
 // Show the jaw on the contact side of the same rightmost wall as battleStep.
 // A regular bite can be in progress alongside the caster's main skill.
 function jaws(e,u){
  let food;
  for(const p of game.plants)if(blocksLane(p,e)&&e.x-p.x<=biteReach&&(!food||p.x>food.x))food=p;
  if(!food)return;
  const gap=5+8*(1-u);
  at(food.x+29,food.y+9-gap);
  path('M-10 -4H10L6 4L1 -1H-1L-6 4Z',light,ink,2);
  end();
  at(food.x+29,food.y+9+gap);
  trace('M-8 -2L-4 2H4L8 -2',art[e.t][0]);end();
 }
 // A single recipient can be affected by several simultaneous casters.
 // Merge repeated marks, but keep a heal distinct from a speed boost.
 const marked=new Map();
 function fresh(o,bit){
  const old=marked.get(o)||0;
  if(old&bit)return false;
  marked.set(o,old|bit);
  return true;
 }
 function scope(e,u){
  const {kind,passive,melee}=foeSigns[e.t],wide=foeStats[e.t].rank==='final';
  const col=e.freeze>0?frost:e.tell.released?light:art[e.t][0];
  const y=midY(e.row);
  if(melee){jaws(e,u);return}
  if(passive){
   at(e.x-33+8*u,y+(e.mark>0?12:6));
   trace('M4 -19Q-12 -2 4 18',col);
   end();return;
  }
  if(kind==='dash'||kind==='jump'){route(e,col,u,kind==='jump');return}
  if(kind==='fire'||kind==='wave'||kind==='nova'){
   for(const p of foeFronts(e))if(p&&fresh(p,1))target(p,col,u);
   if(kind!=='nova')return;
  }
  if(kind==='gust'){
   for(const p of game.plants)if(p.t!==4&&p.hp>0&&(wide||p.row===e.row)&&fresh(p,2)){
    at(p.x-28,p.y+26);
    trace('M-4 -5V5M3 -5V5',col,3.5);end();
   }
   return;
  }
  if(kind==='eclipse'){
   // The sun being swallowed is local to the caster, never on the HUD.
   at(e.x-28,y+17);
   disk(0,0,10,'#ffcf4d',ink,2);
   disk(-13+12*u,-2,9,ink);
   end();return;
  }
  if(kind==='rage'){
   at(e.x,y+13);
   trace('M-33 5L-26 -3L-19 5M19 5L26 -3L33 5',col,4);end();return;
  }
  const heal=kind==='mend',ward=kind==='ward',bit=heal?4:ward?8:16;
  for(const ally of game.foes){
   if(ally.hp<=0||!wide&&ally.row!==e.row||heal&&(ally.hp>=ally.maxHp||e.t===6&&ally!==e)||!fresh(ally,bit))continue;
   at(ally.x+(heal?-23:ward?0:23),midY(ally.row)+31-5*u);
   if(heal)trace('M-5 0H5M0 -5V5','#a4ff97',3.5);
   else if(ward)trace('M-7 -4V1L0 6L7 1V-4','#94efff');
   else trace('M-1 -5L-6 0L-1 5M7 -5L2 0L7 5','#ffe49c');
   end();
  }
 }
 // Draw only in the playable part of each row. The bottom 18 units are
 // reserved for health bars, even when a neighbouring row is empty.
 function clipLawn(){
  c.save();c.beginPath();
  // All tell shapes fit between y - 54 and y + 40 in their own row.
  // One axis-aligned scissor avoids a complex mask per path on mobile.
  c.rect(L,T,R-L,B-T);
  c.clip();
  c.lineCap=c.lineJoin='round';
 }
 const pending=[],taken=Array.from({length:ROWS},()=>[]);
 function priority(e){
  const {kind,passive}=foeSigns[e.t];
  const rank=foeStats[e.t].rank;
  const tier=rank==='final'?4:rank==='mini'||kind==='rage'?3:passive?0:foeSigns[e.t].melee?1:2;
  return tier*3+(e.tell.released?1:0)+e.tell.q;
 }
 function free(row,x){
  for(const other of row)if(abs(x-other)<42)return false;
  return true;
 }
 function paintWarnings(foes){
  for(const e of foes)if(e.hp>0&&(e.tell||e.snap&&e.biting))pending.push(e);
  if(!pending.length)return;
  clipLawn();
  if(pending.length>1)pending.sort((a,b)=>(b.tell?priority(b):-1)-(a.tell?priority(a):-1));
  const still=quiet();
  for(const e of pending){
   if(e.snap&&e.biting)jaws(e,still?.5:clamp(1-e.bite/.18,0,1));
   if(!e.tell)continue;
   const q=clamp(e.tell.q,0,1);
   scope(e,still?.5:q);
  }
  // Mark stars live at (-30,-25), directly under the default badge.
  // Reserve those slots even for neighbours that aren't casting. Keep a
  // clear gap above a player's active channel as well as its health bar.
  for(const e of foes)if(e.hp>0&&e.mark>0)taken[e.row].push(e.x-30);
  for(const p of game.plants)if(p.hp>0&&p.windup){
   taken[p.row].push(p.x-22,p.x+22);
  }
  // Pack on either shoulder. When backed against a mark at the lawn edge,
  // use one outer slot rather than drawing over the mark or losing the boss.
  for(const e of pending)if(e.tell){
   const row=taken[e.row],y=midY(e.row)-34;
   let x=clamp(e.x-42,L+21,R-21);
   if(!free(row,x)){
    x=clamp(e.x+42,L+21,R-21);
    if(!free(row,x)){
     if(!e.mark&&!foeStats[e.t].rank)continue;
     x=clamp(e.x-76,L+21,R-21);
     if(!free(row,x))continue;
    }
   }
   row.push(x);
   const q=clamp(e.tell.q,0,1);
   badge(e,x,y,q,still?.5:q);
  }
  c.restore();
  pending.length=0;
  marked.clear();
  for(const row of taken)row.length=0;
 }
 function tell(e){paintWarnings([e])}
 function bite(t,col,u){
  const {kind}=foeSigns[t];
  if(kind==='thorn'){
   // Recoil of the barbs towards the life-stealing attacker.
   for(let i=-1;i<=1;i++){
    at(6+u*21,11*i-6*u,.82,.2*i);
    path('M-13 0L6 -5L2 0L6 5Z',col,ink,2);
    end();
   }
  }else if(kind==='bite'){
   const gap=3+15*u;
   at(0,0,1,art[t][3]);
   at(0,-gap);trace('M-13 2L-6 -3L1 2L11 -3',col,4);end();
   at(0,gap);trace('M-12 -2L-3 3L5 -2L12 3',light,4);end();
   end();
  }else{
   const d=6+10*u;
   at(0,0,1,art[t][3]);
   at(-d,0);trace('M4 -9L-2 0L4 9',col);end();
   at(d,0);trace('M-4 -9L2 0L-4 9',col);end();
   end();
  }
 }
 function ground(t,col,u){
  const r=16+29*u;
  oval(0,24,r,r*.24,null,ink,5);
  oval(0,24,r,r*.24,null,col,2.5);
  if(t===49){
   for(let j=0;j<6;j++){
    const a=j*PI/3;
    at(r*cos(a),r*.65*sin(a),1,a);
    path('M-9 0L0 -4L10 0L0 4Z',light,ink,2);end();
   }
  }else if(t===15){
   for(let i=0;i<3;i++){
    at((i-1)*25-8*u,16-i*7-16*u,1-.25*u);
    trace('M-12 0Q-8 -22 10 -12Q-2 -11 4 0Z',col,3);
    end();
   }
  }else{
   for(let i=-1;i<=1;i++){
    const h=1-u*.62;
    at(i*(15+10*u),22,1,i*.28, (i?.75:1)*h);
    path(t===40?'M-10 0L-7 -31L3 -58L10 -23L7 0Z':
     t===39?'M-11 0L-10 -29L-2 -20L2 -53L12 -14L8 0Z':
     'M-9 0Q-16 -17 -6 -27L-4 -18Q8 -36 4 -58Q20 -26 8 0Z',col,ink,2.7);
    path('M-4 -4L2 -26L5 -4Z',light);end();
   }
  }
 }
 function shield(t,kind,col,u){
  if(kind==='ward'){
   const facets=t===35?5:3;
   for(let j=0;j<facets;j++){
    const a=(j-(facets-1)/2)*.68,d=27+12*u;
    at(d*sin(a),-d*cos(a)*.86,1,a);
    path('M-10 4L0 -8L10 4L0 0Z',col,ink,2.4);end();
   }
  }else if(kind==='cold'){
   for(let j=0;j<3;j++){
    at(-25-10*u,20*(j-1),1,(j-1)*-.6);
    trace('M-7 0H9M-3 -5L2 0L-3 5',col);
    end();
   }
  }else{
   at(-26-9*u,0,1,0,.72+.28*u);
   const d=kind==='cone'?'M5 -29L-6 4H4L-1 22':kind==='steel'?'M6 -28H-7V23H6':
    t===11?'M6 -25Q-18 -3 6 24':'M5 -28L-8 -11L-6 12L6 25';
   trace(d,col,5);
   for(let j=-1;j<=1;j+=2){
    line(-11,j*9,-16-8*u,j*18,light,3);
   }
   end();
  }
 }
 function cast(t,col,u){
  const {kind,passive,melee}=foeSigns[t];
  const turn=art[t][3],rise=1-(1-u)*(1-u);
  if(passive||kind==='ward')shield(t,kind,col,rise);
  else if(melee){
   at(-12,4,1,turn);
   trace('M-25 -14L-12 -6L-17 2M-25 17L-11 10L-14 6',col,4);end();
   if(kind==='thorn')star(12,14-22*u,9,'#c9ff99');
  }else if(kind==='dash'){
   for(let i=-1;i<=1;i++){
    at(28-55*rise+abs(i)*11,i*13,1,turn*.35);
    trace(t===27?'M-9 0H20':'M-12 0L-4 -4L1 0H24',col);
    if(t===21||t===46)stamp(t,22,0,.53,i+u);
    end();
   }
  }else if(kind==='jump'){
   for(let i=-1;i<=1;i+=2){
    at(i*(17+17*rise),26-11*sin(PI*u),i,0,1);
    trace('M-7 1Q0 -9 10 -9M0 5L12 3',col);end();
   }
  }else if(kind==='gust'){
   for(let i=-1;i<=1;i++){
    at(27-55*rise+8*i,i*16,1,turn*u);
    trace(t===30?'M-21 0H18M-9 -6L-3 0L-9 6':'M16 0H-13C-27 0 -23 -14 -12 -8',col);
    end();
   }
  }else if(kind==='mend'){
   // The real +HP label has already been painted at (0,-24) and rises.
   // Split the shoots round it and keep the seal on the right shoulder.
   for(let j=0;j<3;j++){
    const k=(u+j*.33)%1;
    at(j===1?0:(j-1)*(34+4*sin(k*PI)),30-(j===1?25:58)*k);
    trace('M-6 0H6M0 -6V6',j===1?light:'#aaff85',3.5);end();
   }
   stamp(t,37,-5-8*rise,1-.18*u,-turn*(1-u));
   return;
  }else if(kind==='eclipse'){
   for(let j=0;j<5;j++){
    const a=j*TAU/5+u*1.7,r=43-34*rise;
    disk(r*cos(a),r*.7*sin(a),5-2*u,'#ffdd52',ink,2);
   }
   disk(0,0,9+6*u,ink,col,3);
  }else if(kind==='rage'||kind==='fire'||kind==='wave'||kind==='nova'){
   for(let j=-2;j<=2;j++){
    const a=j*.65+turn*(1-u),r=25+14*rise;
    at(r*sin(a),-r*.87*cos(a),1,a);
    path(kind==='rage'?'M-6 5L0 -16L6 5Z':kind==='wave'?'M-8 3Q0 -15 8 3L0 0Z':
     kind==='fire'?'M-5 5Q-8 -4 5 -13Q0 -7 5 4Z':'M0 -12L5 0L0 9L-5 0Z',col,ink,2);end();
   }
  }else{
   // Drums radiate from the floor. Horns and standards project to the left.
   for(let j=0;j<2;j++){
    const d=11+j*14+16*u;
    if(kind==='drum')oval(0,17,d,d*.37,null,j?col:light,3);
    else{
     at(-d,1,1,turn*.35);
     trace(kind==='horn'||t===18?'M5 -21Q-14 0 5 21':'M6 -16L-5 0L6 16',j?col:light);
     end();
    }
   }
  }
  stamp(t,passive?-20:-23,-13-13*rise,1.32-.37*u,-turn*(1-u));
 }
 // drawFX supplies the local origin and tail opacity. Clip in that same
 // coordinate system so camera movement and rotated canvases still agree.
 function strike(f,q){
  const u=quiet()?.42:clamp(q,0,1),col=art[f.t][0];
  c.save();
  c.lineJoin=c.lineCap='round';
  c.beginPath();
  c.rect(L-f.x,T+floor((f.y-T)/CH)*CH+2-f.y,R-L,CH-20);
  c.clip();
  if(f.bite)bite(f.t,col,u);
  else if(f.ground)ground(f.t,col,u);
  else if(f.distance){
   for(let i=1;i<=4;i++){
    const a=(i+u)/5;
    stamp(f.t,-f.distance*a,-96*a*(1-a),.32+.17*a,art[f.t][3]*(1-a));
   }
  }else cast(f.t,col,u);
  c.restore();
 }
 return {warnings:paintWarnings,tell,strike};
})();
