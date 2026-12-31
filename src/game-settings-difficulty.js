// Keep campaign difficulty separate from the study grade and from the arena.
const GameSettingsDifficulty=(()=>{
 function preset(label,hpPercent,goldDelta){
  const delta=goldDelta<0?'−'+Math.abs(goldDelta):'+'+goldDelta;
  const description='僵灵生命 '+hpPercent+'% · 初始阳光 '+delta;
  return Object.freeze({label,hpMultiplier:hpPercent/100,hpPercent,goldDelta,description});
 }
 const presets=Object.freeze({
  easy:preset('简单',80,50),
  normal:preset('普通',100,0),
  hard:preset('困难',115,-25)
 });
 function lookup(difficulty){
  return typeof difficulty==='string'&&Object.hasOwn(presets,difficulty)?presets[difficulty]:presets.normal;
 }
 function startingGold(base,difficulty){
  if(!Number.isSafeInteger(base)||base<0)throw RangeError('初始阳光必须是非负整数');
  return Math.min(Number.MAX_SAFE_INTEGER,Math.max(0,base+lookup(difficulty).goldDelta));
 }
 // Apply at spawn only. Never mutate the roster or reapply on restore. A
 // serializable marker also protects scaled enemies after a checkpoint copy.
 function scaleFoe(foe,difficulty){
  const {hpPercent}=lookup(difficulty);
  if(hpPercent===100||foe.scaledFor)return foe;
  const {hp,maxHp}=foe;
  if(!Number.isFinite(maxHp)||maxHp<=0||!Number.isFinite(hp))throw RangeError('僵灵生命无效');
  // Multiply before dividing so e.g. 690 × 115% rounds to 794, not 793.
  foe.maxHp=Math.max(1,Math.round(maxHp*hpPercent/100));
  foe.hp=hp<=0?0:Math.max(1,Math.round(Math.min(hp/maxHp,1)*foe.maxHp));
  foe.scaledFor=difficulty;
  return foe;
 }
 return Object.freeze({presets,startingGold,scaleFoe});
})();
if(typeof module!=='undefined')module.exports=GameSettingsDifficulty;
