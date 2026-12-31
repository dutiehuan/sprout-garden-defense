// Each five positions cycle through a route. The third and fourth waves add bosses.
const Campaign = (() => {
  const maps=[
   ['晨风花圃',9,'#79c845','#ffee98'],
   ['暮星山谷',10,'#6358a9','#79dbb1'],
   ['潮汐群岛',15,'#1498b7','#93e2cf','贝壳浅滩 蓝鲸湾口 珍珠沙洲 海螺小径 深潮灯塔','小心跃进的浪花骑手，用盾卫封住道路。'],
   ['琥珀沙海',20,'#d68a30','#ffe298','仙掌绿洲 鸣沙古道 驼铃商队 黄金沙丘 日蚀神殿','流沙客跳跃突进，尽早布置五路防线。'],
   ['绯樱庭院',25,'#cc6196','#ffbfb3','花雨石阶 纸伞街角 风筝长堤 灯火回廊 绯樱天阁','花灯使为同排恢复生命，用寒冰限制治疗。'],
   ['极光雪原',30,'#418acd','#c4f6f4','霜花溪谷 蓝冰栈桥 雪人营地 极光山脊 白夜冰宫','冰锥兵不怕减速，尝试击退或集中火力。'],
   ['水晶洞窟',35,'#7252b7','#dfa5fc','萤石小径 水晶石林 回声矿道 紫晶穹顶 幻晶迷宫','晶簇兵可以抵消弹丸伤害，试试高伤单发。'],
   ['熔火山脉',40,'#b84436','#ffad50','余烬平原 熔岩矿车 红岩断崖 火山裂谷 熔芯王座','熔铠卫护甲很厚，技能和反伤可以穿透护甲。'],
   ['森灵秘境',45,'#257854','#bef080','苔藓石门 雨露长廊 蘑菇树屋 古藤栈道 森罗古树','再生队伍密集，群体减速配合穿透更有效。'],
   ['星河天穹',49,'#40347f','#bb9afb','月牙码头 流星长桥 星空花田 银河之门 星渊之巅','星尘使能开启屏障，保留主动技能和必杀。']
  ].map(([name,boss,base,light,names,hint],i)=>({index:i,name,boss,base,light,names,hint,first:i*5+1,last:i*5+5}));
  const routes=['02413','31204','14032','40123','23140'];
  // The map hint may describe an enemy introduced later in the expedition.
  const openingHints={
    11:'潮贝兵能减免弹丸伤害，用樱桃炸弹对付它。',
    12:'海藻医师会治疗同排敌人，用寒冰弓手打断治疗。',
    21:'樱吹雪会冲刺，用寒冰弓手让它慢下来。',
    22:'团扇兵会推迟同排植物行动，试试刺栗卫的反伤。',
    36:'炭火兵啃咬伤害高，用坚果盾卫护住后排。',
    37:'烟囱怪会推迟同排植物行动，留好主动技能。',
    46:'彗尾兵会快速突进，用减速和盾卫拦住它。'
  };
  function expedition(map){
    const {index,boss,names,hint}=map;
    const locals=Array.from({length:boss-(index*5+1)-1},(_,j)=>index*5+1+j);
    return names.split(' ').map((name,stage)=>{
      const id=map.first+stage,span=30+index+stage;
      const total=57+(id-10)-4-Number(stage===4);
      const basic=[0,1,0,3,1,2,0,6,0,1,5,0,2,3,1];
      const counts=[Math.floor(total*.18),Math.floor(total*.23),Math.floor(total*.27)];
      counts.push(total-counts.reduce((a,b)=>a+b));
      const groups=counts.map((count,w)=>Array.from({length:count},(_,j)=>{
       if(w===3&&j===count-3)return 4;
       if((j+w)%3===0)return locals[(Math.floor(j/3)+w+stage)%Math.min(stage+1,locals.length)];
       return basic[(j*7+w*3+id)%basic.length];
      }));
      return [name,275+25*Math.floor(index/3),span,routes[(index+stage)%5],stage%2?'120':'013',groups,openingHints[id]||hint];
    });
  }
  const levels = [
    ['晨光苗圃',250,17,'02413','000',['00','0000','00100','00010'],'给每一行都种上弓手，留意最后两波的路障。'],
    ['风车小径',225,19,'43102','010',['000','01001','100010','0110100'],'路障僵灵增多了，给弓手增添一列火力。'],
    ['疾风坡地',225,20,'14203','103',['0000','030010','3010100','01303010'],'疾风僵灵会冲刺，寒冰弓手能压制它。'],
    ['铁桶花圃',225,22,'31240','012',['00110','002501','10102010','201115200'],'留意鼓点僵灵，它能让整行敌人加速。'],
    ['荆冠前哨',250,24,'23041','130',['10003','0103501','201003110','0410012030'],'烬羽王半血时会烧伤每行最前方的植物，记得布置盾卫。'],
    ['银杏长廊',225,24,'40132','321',['031001','20301603','1100231030','10321500316'],'苔甲僵灵会恢复生命，寒冰弓手能阻止它恢复。'],
    ['星芒峡谷',225,25,'02431','231',['0123510','123011021','20161301030','231313211502'],'同排敌人密集，试试星芒兰的穿透攻击。'],
    ['流萤湿地',225,27,'34012','132',['30300101','3011253310','202311631120','3104231012633'],'冲刺和重甲交替出现，用铃露草守护前排。'],
    ['落日要塞',225,28,'12043','232',['203102101','22135130211','3122112031261','240132130412215'],'两位领主从不同路进攻，分散布置火力。'],
    ['花园之心',250,30,'20314','323',['2310102351','122031403021','32123012631231','2413213214302123'],'永夜王的号角能让全场敌人加速，留一次必杀应对。'],
    ...maps.slice(2).flatMap(expedition)
  ].map(([name,gold,span,route,first,groups,hint],i)=>{
    const id=i+1,map=maps.find(m=>id<=m.last);
    const waves=groups.map(group=>[...group].map(Number));
    waves[2].splice(1,0,id>10?map.boss-1:id%2?7:8);
    if(id===map.last)waves[3].splice(2,0,map.boss);
    return {id,map,name,gold,span,route,first,groups:waves,hint};
  });
  function plan(id){
    const level=levels[id-1];
    if(!level) throw RangeError('关卡不存在');
    const {first,groups,span,route}=level;
    const initial=[...first].map((n,i)=>({row:i*2,type:+n}));
    const times=[0,span,span*2,span*3], queue=[], markers=[];
    groups.forEach((group,w)=>{
      if(w)markers.push(initial.length+queue.length);
      const offset=w===0?7:0;
      const gap=(span-offset-3)/(group.length-1);
      [...group].forEach((t,j)=>{
        let rowIndex=(j+w*2)%5;
        // Late waves arrive in small packs to reward piercing shots.
        if(id===7&&w>=2)rowIndex=(Math.floor(j/2)+w)%5;
        queue.push({wave:w+1,time:times[w]+offset+j*gap,type:+t,row:+route[rowIndex]});
      });
    });
    return {initial,queue,times,markers,total:initial.length+queue.length};
  }
  function preview(id){
    const {initial,queue}=plan(id);
    return [...new Set([...initial,...queue].map(e=>e.type))];
  }
  return {levels,plan,maps,preview};
})();
if(typeof module!=='undefined')module.exports=Campaign;
