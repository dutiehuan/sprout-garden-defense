// Adventure skill performance. The two poses are applied to the jacket at
// its existing pivot, after drawing the feet. Angles in degrees (positive
// leans back), vertical compression in percent, and a held or pulsed take.
// Keep silhouettes, contact points, aim, status rings and HP in world space.
const foeSkillPerformance=(()=>{
 const poses=[
  // set, dip, throw, dip, beats
  [ 5,  3, -6,  1,1], // 普通僵灵 · 仰头探咬
  [-4,  6, -7,  8,1], // 路障僵灵 · 斜顶压低
  [ 2,  4, -5,  7,2], // 铁桶僵灵 · 两拍扣桶
  [ 4,  8, -9,  3,1], // 疾风僵灵 · 蹲伏抢跑
  [ 7,  5, -6, -1,2], // 荆冠领主 · 振肩挺冠
  [ 6, -1, -7,  6,3], // 鼓点僵灵 · 三拍擂鼓
  [-3,  6,  3, -2,1], // 苔甲僵灵 · 蜷身舒芽
  [-3,  4, -6,  8,1], // 岩盔队长 · 沉肩架盔
  [ 4,  2, -4,  4,2], // 霜角队长 · 抖角迎击
  [ 8, -1, -8,  5,1], // 烬羽王 · 引焰下压
  [-3,  4,  8, -2,2], // 永夜王 · 换气扬号
  [ 3,  4, -4,  9,1], // 潮贝兵 · 双壳闭合
  [ 5,  5, -3, -2,2], // 海藻医师 · 摇藻上浮
  [-5,  9, -7, -1,1], // 浪花骑手 · 踩浪起跳
  [-4,  3,  7,  0,2], // 珊瑚队长 · 挺身挥杖
  [ 8,  6, -7,  6,2], // 深潮王 · 回潮重拍
  [ 4,  7, -6,  1,2], // 流沙客 · 踏沙蹬地
  [ 3,  5, -8,  2,1], // 仙掌卫 · 收刺前扎
  [ 7,  1, -5,  3,2], // 驼铃使 · 双摆摇铃
  [-2,  5, -5,  9,2], // 砂砾队长 · 叠甲沉身
  [-6,  2,  8,  4,1], // 日蚀王 · 探身吞光
  [ 6,  3, -7,  1,2], // 樱吹雪 · 回旋踏风
  [ 7, -1, -8,  4,2], // 团扇兵 · 开扇下扇
  [-4,  5,  5, -1,1], // 花灯使 · 躬身举灯
  [ 8,  8, -8,  0,2], // 纸鸢队长 · 拉线借风
  [ 5,  6, -4, -2,3], // 绯樱王 · 三重花开
  [-4,  1, -6,  6,1], // 冰锥兵 · 冰棱架起
  [ 3,  8, -8,  6,2], // 雪橇手 · 俯身蹬橇
  [-3,  3,  6, -1,2], // 极光使 · 托起光幕
  [ 6,  6, -9,  2,1], // 雪豹队长 · 蓄颈扑咬
  [ 8,  3, -8,  3,3], // 白夜王 · 三阵风压
  [ 3,  3, -6,  4,2], // 晶簇兵 · 晶棱抵挡
  [ 5,  2, -5,  4,3], // 回音使 · 三拍回声
  [ 4,  4, -7,  3,1], // 紫晶卫 · 偏头咬合
  [-5,  4,  4,  1,2], // 棱镜队长 · 侧身架镜
  [-6,  5,  6, -1,3], // 幻晶王 · 层叠撑盾
  [ 5,  2, -8,  5,1], // 炭火兵 · 重牙下磕
  [-4,  7,  6, -1,2], // 烟囱怪 · 压气喷烟
  [-3,  6, -6,  7,2], // 熔铠卫 · 热甲锁合
  [ 7,  2, -8,  7,1], // 烈焰队长 · 举锤砸落
  [ 8,  8, -8,  4,3], // 熔芯王 · 蓄压迸发
  [ 3,  8, -3, -1,2], // 孢子兵 · 菌伞弹开
  [-5,  5,  4, -1,1], // 苔原医师 · 展叶引露
  [ 4,  6, -7,  4,1], // 藤甲卫 · 收藤前噬
  [-7,  3,  5,  6,2], // 古树队长 · 扎根回吸
  [ 6,  4, -6, -1,3], // 森罗王 · 三拍号令
  [ 7,  6, -9,  1,1], // 彗尾兵 · 后引疾冲
  [-4,  6,  6, -2,2], // 星尘使 · 星屑上托
  [ 7,  3, -7,  5,3], // 银河队长 · 旋臂扫出
  [-6,  8,  7, -2,3]  // 星渊王 · 星核坍缩后张开
 ];
 const ease=t=>t*t*(3-2*t);
 // pose() runs inside the body's existing save/restore. Do not use the
 // ambient clock, even for the small preparatory beats. A frozen tell
 // remains in precisely the same pose until the combat clock advances.
 function pose(e,pivot=0){
  if(!e.tell||e.hp<=0||!poses[e.t]||
    (typeof reducedGardenMotion!=='undefined'&&reducedGardenMotion.matches))return;
  const [set,dip,cast,press,beats]=poses[e.t];
  const lead=foeSigns[e.t].lead,q=clamp(e.tell.q,0,1);
  const end=1-min(.14/lead,.34);
  const t=min(q/end,1),release=max(0,(q-end)/(1-end));
  const pulse=beats===1?1:.8-.2*cos(t*TAU*(beats-1)+PI);
  const wind=ease(min(1,t*1.9))*pulse;
  const snap=ease(min(1,release*1.65));
  // Return to the stride as the impact takes over. No extra animation
  // state can leak into a dig, death, cancelled brace or resumed game.
  const tail=1-ease(max(0,(release-.64)/.36));
  const turn=mix(set*wind,cast,snap)*tail;
  const tuck=mix(dip*wind,press,snap)*tail;
  if(pivot)c.translate(0,pivot);
  c.rotate(turn*PI/180);
  c.scale(1+tuck*.004,1-tuck*.01);
  if(pivot)c.translate(0,-pivot);
 }
 return {pose};
})();
