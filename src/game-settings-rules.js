// Only serializable counters belong to the checkpoint. A quiz callback belongs
// to one live modal and must never be revived by loading a saved battle.
const GameSettingsRules=(()=>{
 const settings=typeof GameSettings!=='undefined'?GameSettings:require('./game-settings-core.js');
 const difficulty=typeof GameSettingsDifficulty!=='undefined'?GameSettingsDifficulty:require('./game-settings-difficulty.js');
 const maxStock=99,missDelay=5,earnDelay=2;
 const count=(v,limit)=>Number.isInteger(v)&&v>=0&&v<=limit?v:0;
 const active=b=>b?.rules&&!b.versus&&b.phase==='play';
 const pending=new WeakMap();
 function initial(config){
  return {config:settings.normalize(config),skillRight:0,ultimateRight:0,retry:0};
 }
 function start(battle,config){
  pending.delete(battle);
  const rules=battle.rules=initial(config);
  battle.ticket=battle.casts=0;
  battle.questionWait=rules.config.frequency;
  battle.gold=difficulty.startingGold(battle.level.gold,rules.config.difficulty);
 }
 function restore(battle,slot){
  pending.delete(battle);
  // A pre-settings ticket is usable. Old casts were only *limits* on quiz
  // attempts, never prepaid ultimates. Existing gold and living HP stay exact.
  // Read the snapshot before resetting fields, including on in-place restore.
  const {rules:saved,ticket,casts,questionWait:wait}=slot;
  const config=saved?.config;
  // An empty or unrelated object is not evidence that an old cast limit
  // represents earned charges. Keep valid fields in a damaged snapshot.
  const legacy=!config||typeof config!=='object'||Array.isArray(config)||
   !Object.keys(settings.options).some(k=>Object.hasOwn(config,k)&&settings.options[k].includes(config[k]));
  const rules=battle.rules=initial(legacy?null:config);
  const {frequency,skillNeed,ultimateNeed}=rules.config;
  battle.questionWait=frequency;
  battle.ticket=battle.casts=0;
  if(battle.phase!=='play')return;
  battle.ticket=count(ticket,legacy?1:maxStock);
  if(legacy)return;
  battle.casts=count(casts,maxStock);
  rules.skillRight=count(saved.skillRight,skillNeed-1);
  rules.ultimateRight=count(saved.ultimateRight,ultimateNeed-1);
  if(Number.isFinite(saved.retry)&&saved.retry>0&&saved.retry<=missDelay)rules.retry=saved.retry;
  if(Number.isFinite(wait)&&wait>=0&&wait<=frequency)battle.questionWait=wait;
 }
 function status(b,source){
  const ultimate=source==='ultimate';
  if(!ultimate&&source!=='random'&&source!=='skill')throw RangeError('未知答题来源');
  const right=ultimate?b.rules.ultimateRight:b.rules.skillRight;
  const need=ultimate?b.rules.config.ultimateNeed:b.rules.config.skillNeed;
  const stock=ultimate?b.casts:b.ticket;
  return {right,need,stock,left:need-right,retry:Math.ceil(b.rules.retry),full:stock>=maxStock};
 }
 function ask(b,source){
  if(!active(b)||pending.has(b)||b.rules.retry>0||status(b,source).full)return null;
  const rules=b.rules;
  const stock=source==='ultimate'?'casts':'ticket';
  const progress=source==='ultimate'?'ultimateRight':'skillRight';
  // The host checkpoints as soon as the quiz opens. If the app is killed
  // without a close event, the saved delay counts the unanswered quiz as a
  // skip. A real answer replaces this reservation before the next checkpoint.
  rules.retry=missDelay;
  function submit(correct){
   if(pending.get(b)!==submit)return null;
   pending.delete(b);
   if(!active(b)||rules!==b.rules)return null;
   const right=correct===true;
   if(right)rules[progress]++;
   const earned=right&&rules[progress]===status(b,source).need;
   if(earned){
    rules[progress]=0;
    b[stock]++;
   }
   rules.retry=earned?earnDelay:right?0:missDelay;
   return {...status(b,source),earned};
  }
  pending.set(b,submit);
  return submit;
 }
 function step(b,dt,speed=1,paused=false){
  if(!active(b)||paused||pending.has(b)||!Number.isFinite(dt)||dt<=0)return false;
  const r=b.rules;
  // Like skill recovery, retry counts active real seconds at either speed.
  if(r.retry>0){
   r.retry-=dt/(speed===2?2:1);
   // Avoid showing an extra second at 60 Hz boundaries, e.g. 4.000000000003.
   const rounded=Math.round(r.retry);
   if(r.retry<=0)r.retry=0;
   else if(Math.abs(rounded-r.retry)<1e-8)r.retry=rounded;
  }
  // The interval counts combat seconds with living enemies. Defer a due
  // prompt during targeting, cooldown and windup without piling up prompts.
  if(!r.config.frequency||b.ticket>=maxStock||!b.foes.some(e=>e.hp>0))return false;
  b.questionWait=Math.max(0,b.questionWait-dt);
  if(b.questionWait>=1e-8||r.retry||b.aiming||b.plants.some(p=>p.windup?.manual))return false;
  b.questionWait=r.config.frequency;
  return true;
 }

 // At most one new level can be pending. Tie its progress to the first
 // victory on the frontier so a replay or a settings change cannot lower it.
 function gateFor(open,best,saved,need=settings.defaults.gateNeed){
  if(!Number.isInteger(open)||open<1||open>=best.length||!best[open-1])return null;
  const id=open+1,valid=saved?.id===id&&settings.options.gateNeed.includes(saved.need);
  if(!valid)return {id,need:settings.normalize({gateNeed:need}).gateNeed,right:0};
  return {id,need:saved.need,right:count(saved.right,saved.need-1)};
 }
 function onVictory(profile,battle){
  if(battle.phase!=='won'||battle.versus||battle.level.id!==profile.open)return;
  pending.delete(profile);
  profile.nextGate=gateFor(profile.open,profile.best,profile.nextGate,battle.rules?.config.gateNeed);
 }
 function gateLeft(profile,id){
  const gate=profile.nextGate;
  if(!gate||gate.id!==id||id!==profile.open+1||!profile.best[id-2]||id>profile.best.length||
     !settings.options.gateNeed.includes(gate.need)||!Number.isInteger(gate.right)||gate.right<0||gate.right>gate.need)return null;
  return gate.need-gate.right;
 }
 function askGate(profile,id){
  const gate=profile.nextGate;
  const left=gateLeft(profile,id);
  if(!left||pending.has(profile))return null;
  function submit(correct){
   if(pending.get(profile)!==submit)return null;
   pending.delete(profile);
   if(gate!==profile.nextGate||gateLeft(profile,id)!==left)return null;
   if(correct===true)gate.right++;
   return {left:gate.need-gate.right,right:gate.right,need:gate.need};
  }
  pending.set(profile,submit);
  return submit;
 }
 return Object.freeze({maxStock,missDelay,earnDelay,start,restore,status,ask,step,
  gateFor,onVictory,gateLeft,askGate});
})();
if(typeof module!=='undefined')module.exports=GameSettingsRules;
