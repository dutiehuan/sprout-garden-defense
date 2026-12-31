// Adventure enemy skills only. The mixer owns all nodes, cancellation,
// focus, throttling and the seeded noise buffer. No timer predicts a hit.
// Each material combines a pitched body and a second contact/resonance.
// Values are frequency ratios to the creature's register and durations
// in ms. For noise the two ratios control the low-pass cutoff.
const foeSkillMaterials={
 //          body      from    to   ms    contact     from    to   ms
 wave:     ['triangle',2.66, .52, 205, 'noise',       6.6,  1.3,243],
 steam:    ['sine',    1.65,2.85, 133, 'noise',       5.6, 14.1,149],
 latch:    ['triangle',3.27,1.35,  84, 'sine',       4.11, 3.49, 87],
 wood:     ['triangle',1.54, .69, 117, 'noise',       9.1,  2.6, 56],
 scrape:   ['triangle', .79,1.42, 146, 'noise',       3.3, 14.5, 91],
 crunch:   ['sine',    1.66, .42, 153, 'noise',      17.6,  2.2,118],
 rattle:   ['triangle',1.21, .85, 104, 'triangle',   3.42, 1.79, 71],
 knock:    ['sine',    1.35, .64, 129, 'triangle',   2.09,  .54, 66],
 metal:    ['triangle',1.69,1.19, 192, 'sine',       4.16, 3.97,137],
 clamp:    ['triangle',2.11, .78, 114, 'noise',      14.6,  5.1, 48],
 gust:     ['sine',     .82,1.71, 169, 'noise',       1.9, 10.7,158],
 rush:     ['triangle',2.17, .68, 125, 'noise',      11.3,  2.4,115],
 whip:     ['sine',    2.05, .36, 106, 'noise',      14.1,  3.7, 58],
 growl:    ['triangle', .77, .56, 243, 'triangle',    .83,  .51,205],
 thorn:    ['triangle',1.07,2.31, 119, 'noise',       7.3, 16.3, 69],
 roar:     ['triangle',1.79, .59, 267, 'noise',       7.2,  1.4,211],
 drum:     ['sine',    1.37, .48, 226, 'triangle',   2.26,  .77, 88],
 sprout:   ['sine',     .67,1.49, 192, 'triangle',    .94, 2.83, 94],
 drop:     ['sine',     .75,2.12, 121, 'sine',       1.78, 3.29, 82],
 mist:     ['sine',    1.06, .94, 231, 'noise',       9.2,  2.7,197],
 crack:    ['triangle',2.06,1.09, 112, 'sine',       4.57, 1.81, 73],
 crystal:  ['sine',    1.63,1.56, 248, 'sine',       3.17, 3.49,151],
 spark:    ['triangle',1.34,2.07, 107, 'sine',       3.91, 1.64, 61],
 cinder:   ['triangle',1.76, .78, 138, 'noise',      14.2,  7.1, 91],
 flame:    ['triangle', .71,1.29, 213, 'noise',       3.1, 13.9,193],
 blast:    ['sine',    1.82, .31, 281, 'noise',      16.6,  1.1,192],
 horn:     ['triangle', .73,1.39, 262, 'triangle',    .76, 1.33,221],
 shell:    ['sine',    1.27, .91, 208, 'sine',       1.95, 1.47,167],
 spring:   ['triangle', .76,2.08, 138, 'sine',       1.17, 2.69,102],
 tide:     ['sine',     .62,1.11, 252, 'noise',       1.7, 10.9,239],
 hollow:   ['sine',     .98, .49, 237, 'triangle',    .71,  .36,154],
 drain:    ['triangle',1.42, .37, 184, 'sine',       2.49,  .62,162],
 flutter:  ['sine',    1.19,1.89, 141, 'noise',       6.3, 12.1, 94],
 echo:     ['triangle', .89, .94, 248, 'sine',       1.58, 1.52,184],
 pulse:    ['sine',    1.71, .69, 217, 'triangle',   1.06,  .51,145]
};

// Indexed like foeStats. Charge, release, confirmed impact, spacing of
// the two charge taps and the impact rebound (ms). Each phase is a
// separate request, including passive defences with little warning.
const foeSkillTextures=[
 ['wood',    'scrape', 'crunch',  43, 29], // 普通僵灵 · 木齿轻碰 → 刮擦 → 咬合脆响
 ['rattle',  'clamp',  'knock',   51, 34], // 路障僵灵 · 塑壳摇颤 → 卡紧 → 空壳闷磕
 ['scrape',  'latch',  'metal',   67, 53], // 铁桶僵灵 · 桶沿摩擦 → 扣锁 → 铁壁长颤
 ['gust',    'whip',   'rush',    76, 22], // 疾风僵灵 · 吸风 → 破空短鞭 → 风尾下扫
 ['growl',   'thorn',  'roar',   108, 74], // 荆冠领主 · 压喉低颤 → 棘刺绷紧 → 粗哑怒吼
 ['wood',    'knock',  'drum',   123, 86], // 鼓点僵灵 · 双槌碰木 → 鼓沿敲击 → 鼓皮低震
 ['sprout',  'drop',   'mist',    87, 68], // 苔甲僵灵 · 芽茎舒展 → 水珠弹起 → 湿雾轻散
 ['scrape',  'rattle', 'crunch',  58, 47], // 岩盔队长 · 砂岩相磨 → 石片颤动 → 碎岩钝撞
 ['crystal', 'crack',  'mist',    73, 57], // 霜角队长 · 霜角共鸣 → 冰纹裂响 → 冷雾散开
 ['flame',   'cinder', 'blast',  167, 92], // 烬羽王 · 焰流聚起 → 炸开火星 → 重焰轰落
 ['hollow',  'horn',   'echo',   186,111], // 永夜王 · 深腔回吸 → 号角起振 → 暗夜长回声
 ['shell',   'clamp',  'knock',   39, 61], // 潮贝兵 · 贝腔嗡鸣 → 双壳闭合 → 壳面闷敲
 ['tide',    'drop',   'sprout', 102, 72], // 海藻医师 · 水流上涌 → 水珠冒出 → 藻叶舒开
 ['drop',    'spring', 'crunch',  95, 41], // 浪花骑手 · 浪泡弹起 → 蹬浪跃起 → 碎浪着地
 ['shell',   'horn',   'pulse',  138, 83], // 珊瑚队长 · 海螺共鸣 → 螺号上扬 → 水压脉冲
 ['tide',    'rush',   'wave',   157,119], // 深潮王 · 潮腔蓄水 → 急流破堤 → 深潮重拍
 ['scrape',  'gust',   'crunch',  84, 37], // 流沙客 · 砂砾摩挲 → 卷沙起跳 → 砂地碎响
 ['thorn',   'whip',   'wood',    35, 25], // 仙掌卫 · 尖刺紧绷 → 针尖抽出 → 木刺扎入
 ['metal',   'rattle', 'shell',   93, 79], // 驼铃使 · 铜铃轻颤 → 铃舌摇击 → 铃腔回荡
 ['knock',   'scrape', 'drum',    69, 45], // 砂砾队长 · 砂块相磕 → 砾层摩擦 → 甲面低震
 ['hollow',  'drain',  'growl',  174, 97], // 日蚀王 · 空腔低鸣 → 抽光下滑 → 低频吞咽
 ['flutter', 'whip',   'mist',    78, 49], // 樱吹雪 · 花瓣飘动 → 划风 → 花雨轻落
 ['scrape',  'flutter','rush',   127, 55], // 团扇兵 · 扇骨展开 → 扇页扑动 → 压风下扫
 ['spark',   'sprout', 'crystal',118, 81], // 花灯使 · 灯芯点亮 → 花灯升起 → 透亮余振
 ['thorn',   'gust',   'wood',   144, 58], // 纸鸢队长 · 牵线绷紧 → 借风起跃 → 鸢骨着地
 ['flutter', 'crystal','sprout', 176,107], // 绯樱王 · 花雨汇聚 → 花瓣共振 → 群芽舒展
 ['mist',    'spark',  'crack',   56, 38], // 冰锥兵 · 寒气凝结 → 锥尖闪响 → 冰壳碎裂
 ['scrape',  'rush',   'crack',   99, 32], // 雪橇手 · 橇底刮雪 → 滑行风啸 → 冰面裂响
 ['echo',    'spark',  'crystal',132, 85], // 极光使 · 光带轻颤 → 弧光闪动 → 晶幕成形
 ['growl',   'whip',   'crunch',  48, 31], // 雪豹队长 · 喉音压低 → 扑咬破风 → 重牙咬合
 ['mist',    'gust',   'roar',   191,116], // 白夜王 · 寒雾铺开 → 风压攀升 → 暴雪怒啸
 ['spark',   'crack',  'crystal', 62, 64], // 晶簇兵 · 晶尖相碰 → 晶棱脆裂 → 晶簇长振
 ['knock',   'pulse',  'echo',    88, 91], // 回音使 · 空洞轻敲 → 回声脉冲 → 洞腔复响
 ['crack',   'thorn',  'clamp',   46, 21], // 紫晶卫 · 晶牙轻碰 → 锐刺上扬 → 晶牙闭合
 ['crystal', 'spark',  'shell',  143, 76], // 棱镜队长 · 棱面嗡鸣 → 折光闪响 → 光盾回震
 ['echo',    'crystal','pulse',  183,109], // 幻晶王 · 镜腔共振 → 晶面展开 → 穹顶低震
 ['cinder',  'clamp',  'crunch',  37, 26], // 炭火兵 · 炭火噼啪 → 齿尖扣合 → 碎炭迸裂
 ['hollow',  'steam',  'rush',   112, 54], // 烟囱怪 · 烟道低鸣 → 气流蓄压 → 烟气喷出
 ['metal',   'cinder', 'knock',   64, 43], // 熔铠卫 · 热甲铮鸣 → 火屑飞散 → 甲板钝敲
 ['cinder',  'flame',  'drum',   158, 69], // 烈焰队长 · 火屑炸响 → 焰浪卷起 → 火锤砸地
 ['growl',   'flame',  'blast',  201,119], // 熔芯王 · 地底震鸣 → 熔流沸腾 → 熔岩爆破
 ['drop',    'flutter','sprout',  89, 65], // 孢子兵 · 菌泡弹开 → 孢子扑动 → 细芽钻出
 ['sprout',  'tide',   'drop',   136, 90], // 苔原医师 · 叶脉舒张 → 水流汇聚 → 露珠回弹
 ['wood',    'thorn',  'clamp',   53, 28], // 藤甲卫 · 藤节相碰 → 纤维绷紧 → 藤牙收紧
 ['wood',    'drain',  'hollow', 147, 98], // 古树队长 · 树干空敲 → 根须汲取 → 树洞低鸣
 ['drum',    'horn',   'roar',   162,113], // 森罗王 · 树根鼓动 → 林间号令 → 林海震响
 ['spark',   'rush',   'whip',   120, 33], // 彗尾兵 · 星火激发 → 彗尾呼啸 → 破空短爆
 ['mist',    'crystal','echo',   152, 99], // 星尘使 · 星尘聚拢 → 星盾清鸣 → 光幕余颤
 ['pulse',   'drain',  'rush',   166, 77], // 银河队长 · 引力脉动 → 气流内吸 → 星风扫出
 ['echo',    'spark',  'blast',  217,124]  // 星渊王 · 深空共振 → 星核闪爆 → 星渊重轰
];

function foeSkillSound(id,phase,tone,now,last,load,patch,rate=1){
 const score=foeSkillTextures[id];
 const index=phase==='charge'?0:phase==='release'?1:phase==='hit'?2:-1;
 if(!Array.isArray(score)||index<0||load>=48)return false;
 const [,root,rise,fall,accent]=patch;
 const [body,start,end,ms,skin,from,to,skinMs]=foeSkillMaterials[score[index]];
 // Only split simultaneous onsets. A fixed 60 ms delay on separate ticks
 // puts the sound behind the contact frame on double speed and quick bites.
 const delay=index===2&&last['foe:'+id+':release']===now?.06:0;
 // Compress the spacing of the two preparatory taps on fast clocks, not
 // their register or the weight of the confirmed impact.
 const tempo=index!==2&&rate>1?Math.min(rate,2):1;
 const gap=index===0?score[3]:index===1?score[3]*.21:score[4];
 const shape=Math.sqrt(index===0?rise:index===1?fall:accent);
 const power=(index===0?.91:index===1?.97:1.06)/Math.sqrt(1+load/16);
 function layer(kind,a,b,length,level,wait){
  const hz=k=>Math.max(55,Math.min(kind==='noise'?3650:2350,root*k));
  const gain=level*power*(kind==='triangle'?1.15:1);
  tone(kind,hz(a),hz(b),length/(1000*Math.sqrt(tempo)),gain,delay+wait/(1000*tempo));
 }
 // Compensate for the smaller energy of a short pluck. A full crowd can
 // lose the rebound, then the surface texture, but never the first onset.
 layer(body,start,end*shape,ms,.116*Math.sqrt(175/ms),0);
 if(load<47)layer(skin,from*shape,to,skinMs,skin==='noise'?.103:.059,Math.min(18,gap*.24));
 if(load<32)layer(body,accent*start,end/shape,ms*.7,.078,gap);
 return true;
}
