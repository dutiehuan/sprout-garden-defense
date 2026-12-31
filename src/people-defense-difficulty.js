// Select once per round. The school grade, adventure economy and player skills
// are independent of co-op difficulty. Percentages match GameSettingsDifficulty.
const PeopleDefenseDifficulty=(()=>{
  'use strict';
  function preset(label,hpPercent,attackPercent,attackPeriod){
    const description='生命 '+hpPercent+'% · 攻击 '+attackPercent+'% · 每 '+attackPeriod+' 秒出击';
    return Object.freeze({label,hpPercent,hpMultiplier:hpPercent/100,
      attackPercent,attackMultiplier:attackPercent/100,attackPeriod,description});
  }
  const presets=Object.freeze({
    easy:preset('简单',80,80,6),
    normal:preset('普通',100,100,5),
    hard:preset('困难',115,120,4.5)
  });
  // A team can shorten or extend a round without changing incoming attacks.
  const healthPresets=Object.freeze({
    short:Object.freeze({label:'较少',percent:85}),
    standard:Object.freeze({label:'标准',percent:100}),
    long:Object.freeze({label:'较多',percent:120})
  });
  const normalize=key=>typeof key==='string'&&Object.hasOwn(presets,key)?key:'normal';
  const normalizeHealth=key=>typeof key==='string'&&Object.hasOwn(healthPresets,key)?key:'standard';
  const scaled=(base,percent)=>Math.max(1,Math.round(base*percent/100));

  function options(base,key,health){
    const difficulty=normalize(key);
    const bossHealth=normalizeHealth(health);
    const {hpPercent,attackPercent,attackPeriod}=presets[difficulty];
    // peopleBossHP has already counted each seat. Apply both percentages
    // before rounding, always starting from that same unscaled team total.
    const baseBossHp=base.baseBossHp??base.bossHp??1200;
    if(!Number.isFinite(baseBossHp)||baseBossHp<=0)throw RangeError('首领生命无效');
    const bossHp=Math.max(1,Math.round(baseBossHp*hpPercent*healthPresets[bossHealth].percent/10000));
    if(!Number.isSafeInteger(bossHp))throw RangeError('首领生命超出范围');
    return {...base,difficulty,bossHealth,baseBossHp,bossHp,attackPeriod,
      // Windup, launch and hurt must share a single copy, never mutate the
      // singleton basic attack or boss skill table used by the next round.
      scaleAttack(skill){
        return {...skill,damage:skill.damage>0?scaled(skill.damage,attackPercent):0};
      }};
  }

  // Future non-boss spawns use the settings route's scaleFoe(foe,key) contract.
  // The current co-op arena contains a zombie boss only. Its attack interval
  // changes in options(), so higher enemy pressure is active in every round.
  function scaleFoe(foe,key){
    const difficulty=normalize(key);
    if(typeof GameSettingsDifficulty!=='undefined')return GameSettingsDifficulty.scaleFoe(foe,difficulty);
    const {hpPercent}=presets[difficulty];
    if(hpPercent===100||foe.scaledFor)return foe;
    const {hp,maxHp}=foe;
    if(!Number.isFinite(maxHp)||maxHp<=0||!Number.isFinite(hp))throw RangeError('僵灵生命无效');
    foe.maxHp=scaled(maxHp,hpPercent);
    foe.hp=hp<=0?0:Math.max(1,Math.round(Math.min(hp/maxHp,1)*foe.maxHp));
    foe.scaledFor=difficulty;
    return foe;
  }
  return Object.freeze({presets,healthPresets,normalize,normalizeHealth,options,scaleFoe});
})();
if(typeof module!=='undefined')module.exports=PeopleDefenseDifficulty;
