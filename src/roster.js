// IDs are permanent. Saves, seed slots and the wave schedules refer to these indices.
const SLOT_COUNT=7, SHOVEL=-1;
// Additional seeds pair a basic attack or support role with a separate signature move.
const cultivars=[
 // name, silhouette, colour, cost, interval, direct damage, trait, magnitude, optional health
 ['蜜柚炮','fruit','#ffa72a',150,1.9,45,'splash',15],
 ['青竹镖','reed','#86c93e',125,.78,14,'pierce',2],
 ['雪绒花','bloom','#77d6fb',150,1.65,25,'slow',3],
 ['南瓜堡','gourd','#ff8329',125,0,0,'guard',14,1600],
 ['薄荷芽','herb','#3fd6ac',100,4,0,'mend',88,310],
 ['蓝莓星','berry','#788bff',175,1.2,30,'pierce',2],
 ['金盏菊','bloom','#ffd734',75,9,0,'sun',25,240],
 ['龙鳞果','fruit','#fc507e',200,1.7,46,'burn',9],
 ['白玉葱','bulb','#d1ea99',100,1.2,18,'push',9],
 ['熔岩菇','cap','#ff6842',175,1.9,39,'splash',29],
 ['棉花糖','berry','#f295ca',100,0,0,'guard',22,980],
 ['水晶梨','fruit','#62deda',150,1.35,26,'slow',2],
 ['琥珀松','pine','#dd9830',200,1.65,19,'fan',1],
 ['夜香藤','herb','#8264d8',150,1.95,32,'burn',14],
 ['赤焰葱','bulb','#f05b38',175,2,52,'pierce',2],
 ['芦苇笛','reed','#7bcaaa',125,1.1,15,'push',17],
 ['蜂蜜瓜','gourd','#ecc33e',125,11,0,'sun',50,400],
 ['彩虹菇','cap','#b36cfd',200,1.6,21,'fan',1],
 ['海棠绒','bloom','#ff708c',125,3.5,0,'mend',115,270],
 ['松针塔','pine','#42965a',150,.58,13,'burn',5],
 ['紫蒜头','bulb','#b07ae0',125,0,0,'thorns',42,1100],
 ['霹雳豆','berry','#f8ce37',225,1.3,38,'splash',22],
 ['翡翠瓜','gourd','#57c467',175,2.1,56,'push',34],
 ['雾凇松','pine','#86c6fa',200,2.25,56,'slow',4],
 ['铃铛果','fruit','#e44149',150,1.6,31,'pierce',4],
 ['蒲公英','bloom','#e4de81',175,1.15,11,'fan',1],
 ['月桂叶','herb','#c1cf40',125,2.8,0,'mend',72,420],
 ['山药棍','reed','#c69b79',100,0,0,'thorns',18,1580],
 ['碧波菇','cap','#31b5cb',150,1.8,29,'push',30],
 ['雷鸣竹','reed','#6877ed',225,1.6,41,'pierce',4],
 ['红珊果','berry','#ff746a',175,.95,21,'splash',11],
 ['朝露葱','bulb','#70c6ee',100,7,0,'sun',25,200],
 ['风暴梨','fruit','#9f7cec',200,1.45,18,'fan',1],
 ['太阳松','pine','#e8d34c',150,10,0,'sun',50,610],
 ['铁皮瓜','gourd','#779ba3',150,0,0,'guard',18,1900],
 ['极光蕨','herb','#40bdec',225,1.2,34,'slow',3.5],
 ['凤凰花','bloom','#ff7746',225,1.4,40,'burn',18],
 ['潮音贝','pearl','#43dbee',175,1.45,32,'push',26],
 ['沙漠星','cactus','#8bd454',150,0,0,'thorns',50,1360],
 ['樱羽姬','bloom','#ff99d6',175,2.8,0,'mend',132,380],
 ['霜鲸兰','pearl','#8cabff',225,1.5,44,'slow',4],
 ['幻晶竹','reed','#df87ee',225,1.27,36,'pierce',5],
 ['熔金果','fruit','#ff5424',225,1.5,50,'splash',25],
 ['长生木','pine','#4ac577',150,8,0,'sun',50,650],
 ['银河葵','bloom','#8471ed',250,1.2,22,'fan',1]
].map(([name,shape,color,cost,period,damage,trait,power,hp=200])=>{
 const [role,detail,tip]=({
  splash:['溅射','同排一格内其他敌人受 '+power+' 伤害','把敌人拦在一起，扩大爆炸收益。'],
  pierce:['穿透','最多贯穿 '+power+' 个敌人','瞄准密集的重甲队伍，后排也会受伤。'],
  slow:['减速','减速 '+power+' 秒','用于压制冲锋和再生。'],
  guard:['护甲','每口减免 '+power+' 伤害','挡在射手前方，配合治疗延长防线。'],
  mend:['疗愈','周围九格的植物恢复 '+power+' 生命','放在两行盾卫之间，同时照顾邻居。'],
  sun:['产光','产出 '+power+' 阳光','后排尽早种下，持续收获更多阳光。'],
  burn:['灼烧','点燃 3 秒，每秒 '+power+' 伤害','灼烧刷新持续时间，配合减速拖住强敌。'],
  push:['击退','击退 '+power+' 像素','利用推力把前排敌人送回火力范围。'],
  fan:['三路','同时发射到相邻两行','种在中间三行，覆盖更多路线。'],
  thorns:['反击','每口反弹 '+power+' 伤害','适合拦截留在前排啃咬的强敌。']
 })[trait];
 const skill=(period?'每 '+period+' 秒':'')+(damage?'造成 '+damage+' 伤害，':'')+detail;
 return {name,shape,color,cost,period,damage,shot:damage?period:0,trait,power,role,skill,tip,hp,cd:period?Math.round(cost/24):13,tint:color+'66'};
});
// Scope and effects are shared by random and quiz-triggered casts.
const signatures=[
 ['朝阳礼','self',{gold:50}],
 ['连珠破','first',{hit:165}],
 ['冰封箭','row',{hit:55,freeze:3}],
 ['硬壳术','self',{heal:460,shield:6}],
 ['绯红焰','near',{hit:450,burn:35}],
 ['星轨','row',{hit:130}],
 ['甘露泉','garden',{heal:120}],
 ['火龙卷','row',{hit:65,burn:24}],
 ['刺雨','near',{hit:135,push:70}],
 ['麦浪','self',{gold:75,refresh:2}],
 ['长风','band',{push:90,hit:45}],
 ['雷网','field',{hit:65,freeze:1}],
 ['月蚀','band',{slow:8,hit:64}],
 ['橘光弹','first',{hit:235,push:60}],
 ['竹影阵','row',{hit:95,mark:5}],
 ['雪幕','field',{slow:6,hit:30}],
 ['橙壁','near',{shield:6}],
 ['清心','near',{heal:210,refresh:3}],
 ['蓝星坠','strong',{hit:260}],
 ['金露','row',{gold:50,heal:100}],
 ['龙息','first',{hit:135,burn:55}],
 ['玉风','row',{push:165}],
 ['熔岩潮','band',{burn:38}],
 ['云朵墙','row',{shield:7}],
 ['水镜','first',{hit:150,freeze:6}],
 ['松脂雨','band',{slow:5,mark:5}],
 ['幽香','strong',{mark:12,hit:100}],
 ['赤练','row',{burn:40,hit:40}],
 ['回旋曲','band',{push:130,slow:3}],
 ['蜜汁','near',{gold:50,heal:180}],
 ['虹桥','garden',{shield:3,refresh:3}],
 ['春信','row',{heal:350,shield:3}],
 ['飞针','field',{hit:45,mark:3}],
 ['蒜雾','near',{slow:8,mark:8,hit:110}],
 ['霹雳链','band',{hit:90,freeze:1}],
 ['滚石','row',{hit:100,push:100}],
 ['凝冬','strong',{freeze:8,hit:175}],
 ['震铃','row',{freeze:4,mark:4}],
 ['飞絮','field',{push:74,slow:2}],
 ['月华','garden',{heal:85,gold:25}],
 ['地裂','near',{freeze:3,hit:200}],
 ['涌潮','band',{push:100,freeze:2}],
 ['惊雷','strong',{hit:330,push:46}],
 ['珊瑚焰','field',{burn:22}],
 ['露珠','self',{refresh:6,gold:25}],
 ['风眼','field',{push:100,hit:25}],
 ['日轮','garden',{gold:50,shield:2}],
 ['钢甲','self',{shield:10,heal:360,gold:25}],
 ['极昼','field',{freeze:2,mark:3}],
 ['凤舞','field',{hit:60,burn:15}],
 ['潮汐回响','band',{push:144,hit:65,slow:3}],
 ['金沙壁垒','near',{heal:230,shield:4,hit:90}],
 ['落樱回春','garden',{heal:165,refresh:3}],
 ['冰海长歌','field',{freeze:3,hit:55}],
 ['棱镜折光','row',{hit:185,mark:7}],
 ['火山喷涌','band',{hit:115,burn:25}],
 ['万木复苏','garden',{heal:115,shield:3,gold:50}],
 ['星河倾泻','field',{hit:120,slow:4}]
].map(([name,scope,fx],id)=>{
 const area={self:'自身',first:'同排最靠近家园的敌人',row:'同排',near:'周围九格',band:'本行及相邻行',strong:'全场生命最高的敌人',field:'全场敌人',garden:'全场植物'}[scope];
 const words={hit:'伤害',gold:'阳光 +',heal:'恢复生命',shield:'免伤',freeze:'冻结',slow:'减速',push:'击退',burn:'灼烧 3 秒，每秒伤害',refresh:'全卡冷却缩短',mark:'易伤 50% 持续'};
 const text=area+' · '+Object.entries(fx).map(([k,n])=>words[k]+n+(['shield','freeze','slow','refresh','mark'].includes(k)?' 秒':k==='push'?' 像素':'')).join('，');
 // The last part of a windup is the delivery itself. The impact deadline
 // stays at 800 ms for every move, regardless of combat speed.
 const flight=id===1?'burst':id===13?'arc':id===20?'straight':
  id===4||id===22||id===55?'fuse':scope==='first'||scope==='strong'?'seek':
  !fx.hit&&!fx.push&&!fx.slow&&!fx.mark&&!fx.burn&&!fx.freeze?'bloom':
  scope==='field'?'rain':scope==='row'?'pierce':scope==='band'?'scatter':'pulse';
 const duration={burst:.32,arc:.34,straight:.21,fuse:.34,seek:.3,bloom:.24,rain:.32,pierce:.25,scatter:.29,pulse:.24}[flight];
 return {name,scope,fx,text,flight,duration};
});
// These ids are also used by saved games. Basic flight and signature delivery
// are separate so a ranged plant can have a different move on a full charge.
function basicFlight(id,s){
 if(id===4)return 'fuse';
 if(id===12)return 'pulse';
 if(!s.shot)return null;
 if(id===10||s.trait==='fan')return 'scatter';
 if(id===5||s.trait==='pierce')return 'pierce';
 if(id===13||id===35||id===43)return 'arc';
 if(id===22||id===55)return 'fuse';
 if(id===32||id===49)return 'burst';
 if(id===24||id===26||id===36||id===48||id===53)return 'seek';
 return 'straight';
}
function describeSeed(s,id){
 const flight=basicFlight(id,s),signature=signatures[id];
 const opening=flight==='burst'?'分两发连射，合计':
  flight==='seek'?'追踪射击，原行清空可转向邻行，':
  flight==='arc'?'抛射至预判落点，':
  flight==='fuse'&&s.shot?'抛射落地 0.24 秒后引爆，':'';
 const skill=opening?s.skill.replace('造成',opening+'造成'):s.skill;
 return {...s,id,skill,flight,hidden:!!s.hidden||id>=50,signature,desc:s.name+' · '+skill,starter:id<5};
}
const seeds=[
 {name:'向日葵',role:'产光',cost:50,cd:4,hp:180,tint:'#ffecad',skill:'每 12 秒产出 25 阳光',tip:'种在后排。开战约 6 秒后就能收获第一颗阳光。'},
 {name:'豌豆弓手',role:'速射',cost:100,cd:4,hp:180,tint:'#d6f29e',skill:'每 1.18 秒发射一颗豌豆，造成 20 伤害',tip:'便宜又灵活，先给五行都配上弓手。',shot:1.18,damage:20},
 {name:'寒冰弓手',role:'减速',cost:150,cd:7,hp:180,tint:'#b5eeff',skill:'每 1.4 秒造成 18 伤害，减速 2.6 秒',tip:'能打断疾风僵灵的冲刺，也能阻止苔甲恢复。',shot:1.4,damage:18},
 {name:'坚果盾卫',role:'防御',cost:75,cd:11,hp:1300,tint:'#fbd4a0',skill:'用厚实的外壳挡住同排敌人',tip:'放在前排拖住强敌，身后种上铃露草能坚持更久。'},
 {name:'樱桃炸弹',role:'爆破',cost:150,cd:22,hp:999,tint:'#ffc5bf',skill:'0.68 秒后引爆周围九格，造成 900 伤害',tip:'一次性植物。等敌人聚在一起时种下，爆炸前不会被啃咬。'},
 {name:'星芒兰',role:'穿透',cost:175,cd:8,hp:180,tint:'#ead3ff',skill:'每 1.5 秒穿透同排最多 3 个目标，各造成 30 伤害',tip:'对付被重甲护在身后的鼓点僵灵特别有效。',shot:1.5,damage:30},
 {name:'铃露草',role:'治疗',cost:125,cd:12,hp:260,tint:'#b5f7e5',skill:'每 3 秒为周围九格内的植物恢复 60 生命',tip:'把它放在两排盾卫之间，自己也能得到治疗。'},
 {name:'火绒椒',role:'溅射',cost:175,cd:9,hp:210,tint:'#ffce9b',skill:'每 1.6 秒造成 32 伤害，同排一格内其他敌人受 18 伤害',tip:'让盾卫把敌人拦在一起，火球能同时烧到整群。',shot:1.6,damage:32},
 {name:'刺栗卫',role:'反击',cost:100,cd:13,hp:960,tint:'#e5eea1',skill:'每次受到啃咬，向攻击者反弹 28 伤害',tip:'用它堵住快车道。搭配治疗能触发更多次反击。'},
 {name:'双穗麦',role:'丰收',cost:100,cd:8,hp:220,tint:'#ffed95',skill:'每 10 秒产出两颗阳光，共 50 点',tip:'需要约 8 秒成熟，长关卡中能节省后排的位置。'},
 {name:'风铃蕨',role:'三路',cost:200,cd:10,hp:180,tint:'#b9f5ca',skill:'每 1.45 秒向前方三行各射出一片风刃，每片 16 伤害',tip:'放在中间三行，能同时掩护上下两条路。',shot:1.45,damage:16},
 {name:'雷光莲',role:'连锁',cost:225,cd:13,hp:200,tint:'#d6cbff',skill:'每 1.8 秒造成 48 伤害，再电击附近最多 2 个敌人，各 32 伤害',tip:'雷电能跨行跳跃，命中点两格内的敌人都可能被电到。',shot:1.8,damage:48,hidden:true},
 {name:'月霜菇',role:'霜环',cost:175,cd:11,hp:260,tint:'#c2ecff',skill:'每 2 秒用霜环攻击前方三行四格内的敌人，伤害 28，减速 2.6 秒',tip:'藏在前排盾卫后面，让霜环覆盖尽可能多的敌人。',pulse:true,hidden:true},
 ...cultivars
].map(describeSeed);
// Each expedition introduces local enemies, a captain and a ruler.
const expeditions=[
 ['#22ada3','潮贝兵','海藻医师','浪花骑手','珊瑚队长','深潮王'],
 ['#ffb34a','流沙客','仙掌卫','驼铃使','砂砾队长','日蚀王'],
 ['#cf68a2','樱吹雪','团扇兵','花灯使','纸鸢队长','绯樱王'],
 ['#529dd9','冰锥兵','雪橇手','极光使','雪豹队长','白夜王'],
 ['#8e78ef','晶簇兵','回音使','紫晶卫','棱镜队长','幻晶王'],
 ['#f06034','炭火兵','烟囱怪','熔铠卫','烈焰队长','熔芯王'],
 ['#70b952','孢子兵','苔原医师','藤甲卫','古树队长','森罗王'],
 ['#a075da','彗尾兵','星尘使','银河队长','星渊王']
];
const opponents=[
 ['shell',320,24,8],['mend',220,25,23],['jump',180,32,65],['rally',690,22,2],['wave',2450,17,48],
 ['jump',200,30,50],['thorn',350,23,8],['rally',250,24,2],['shell',750,21,12],['eclipse',2550,16,18],
 ['dash',210,32,2],['gust',270,25,1.4],['mend',265,24,32],['jump',680,23,88],['mend',2600,17,60],
 ['cold',340,26,92],['dash',230,34,2.2],['ward',280,24,2],['bite',780,23,63],['gust',2750,16,2.3],
 ['shell',450,23,10],['rally',290,26,3],['thorn',380,25,11],['ward',800,21,3],['ward',2850,17,3],
 ['bite',295,27,48],['gust',330,25,1.8],['shell',510,21,13],['wave',830,21,33],['wave',2950,16,77],
 ['mend',290,27,28],['mend',375,24,47],['thorn',440,23,14],['eclipse',850,21,13],['rally',3100,17,4],
 ['dash',285,35,2.4],['ward',390,23,2.8],['gust',920,22,2.1],['nova',3400,16,68]
];
const visitors=expeditions.flatMap(([color,...names],world)=>names.map((name,i)=>{
 const rank=i===names.length-1?'final':i===names.length-2?'mini':undefined;
 const [trait,hp,speed,power]=opponents[world*5+i];
 const zone=rank==='final'?'全场':'同排';
 const [role,skill,tip]=({
  shell:['甲壳','每次弹丸直击减伤 '+power+' 点，至少受到 1 点伤害。','高伤单发、灼烧和专属技能可以突破外壳。'],
  mend:['治疗','每 6 秒为'+zone+'友军恢复 '+power+' 生命。','减速能抑制施法，优先瞄准治疗者。'],
  jump:['跃进','每 6 秒向前跃进 '+power+' 像素，遇到植物停下。','前排盾卫可以拦下跳跃，减速可阻止起跳。'],
  rally:['鼓舞','每 8 秒使'+zone+'友军加速 40%，持续 '+power+' 秒。','用群体减速抵消鼓舞。'],
  wave:['冲击','每 10 秒对'+zone+'各路最前方植物造成 '+power+' 伤害。','前排布置盾卫，搭配群体恢复。'],
  eclipse:['食光','每 8 秒吸走至多 '+power+' 阳光。','及时花掉阳光，增加产光植物。'],
  thorn:['尖牙','啃咬时附加 '+power+' 伤害并恢复等量生命。','击退它，避免近战。'],
  dash:['突进','每 5 秒以 '+power+' 倍速度冲刺 1 秒。','减速或冻结可以中止冲刺。'],
  gust:['风压','每 7 秒使'+zone+'植物的下一次行动推迟 '+power+' 秒。','种植反伤植物，主动释放技能。'],
  ward:['屏障','每 9 秒让'+zone+'友军的弹丸直击伤害减半，持续 '+power+' 秒。','技能伤害不受屏障影响。'],
  bite:['重击','每口造成 '+power+' 伤害。','提前布置高生命盾卫。'],
  cold:['耐寒','减速时保留 '+power+'% 移速。','尝试冻结或击退。'],
  nova:['星爆','每 10 秒攻击五路前排，各造成 '+power+' 伤害，同时全军加速 3 秒。','用免伤挡住星爆，保留减速和必杀。']
 })[trait];
 return {name,color,world,shape:i,rank,role:rank==='final'?'最终首领':rank?'小首领':role,trait,power,hp,speed,skill,tip};
}));
const foeStats=[
 {name:'普通僵灵',role:'步兵',hp:120,speed:28,skill:'沿着一行前进，遇到植物便停下来啃咬。',tip:'同排一位弓手就能挡住落单的小家伙。'},
 {name:'路障僵灵',role:'轻甲',hp:280,speed:25,skill:'头顶的路障提供额外生命，生命降到 120 时脱落。',tip:'尽早在这一路布置第二位弓手。'},
 {name:'铁桶僵灵',role:'重甲',hp:540,speed:22,skill:'厚铁桶能吸收大量伤害，剩余 120 生命时铁桶脱落。',tip:'用坚果盾卫拖时间，或用爆炸快速击破。'},
 {name:'疾风僵灵',role:'冲刺',hp:160,speed:38,skill:'每 4 秒有 1.2 秒以 1.85 倍速度冲刺。',tip:'寒冰弓手和月霜菇的减速可以压制冲刺。'},
 {name:'荆冠领主',role:'精英',hp:1400,speed:18,skill:'半血后蓄力 0.5 秒再狂暴，移速提高一半，每口伤害升至 72。',tip:'保留一颗樱桃炸弹，在狂暴时快速收尾。'},
 {name:'鼓点僵灵',role:'鼓舞',hp:240,speed:26,skill:'登场 3 秒后敲鼓，此后每 7 秒令同排僵灵加速 40%，持续 3 秒。',tip:'用穿透攻击优先处理躲在重甲后面的鼓手。'},
 {name:'苔甲僵灵',role:'再生',hp:360,speed:23,skill:'每 2 秒恢复 16 生命，受减速时无法恢复。',tip:'寒冰弓手配合高伤害植物能阻止它再生。'},
 {name:'岩盔队长',role:'小首领',rank:'mini',hp:520,speed:21,skill:'生命高于一半时，受到的弹丸直接伤害降低 40%。',tip:'刺栗反伤、范围攻击和必杀都能绕过岩盔。'},
 {name:'霜角队长',role:'小首领',rank:'mini',hp:660,speed:24,skill:'有抗寒体质，受到减速时仍保留 82% 的移速。',tip:'拦住它的脚步比单靠冰冻更有效。'},
 {name:'烬羽王',role:'最终首领',rank:'final',hp:1800,speed:18,skill:'首次半血后蓄力 0.9 秒，烈焰对各排前方植物造成 100 伤害。',tip:'五路都放上盾卫挡火，冻结可延缓施法，击倒可打断。'},
 {name:'永夜王',role:'最终首领',rank:'final',hp:2400,speed:17,skill:'登场 4 秒后吹响号角，此后每 12 秒使全场僵灵加速 40%，持续 6 秒。',tip:'备好群攻，号角响起后用答题必杀减速，再集中火力对付它。'},
 ...visitors
].map((f,id)=>({...f,id}));
const canAttack=id=>!!(seeds[id]?.shot||seeds[id]?.pulse);
if(typeof module!=='undefined')module.exports={seeds,foeStats,SLOT_COUNT,SHOVEL,canAttack};
