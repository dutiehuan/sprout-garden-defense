'use strict';

// Compatibility check for the existing seven-card garden engine. No menu,
// campaign save, or simulated multiplayer opponent is needed for this boundary.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=['engine','canvas','roster','levels','abilities','units','battle',
 'study','questions','profile','hud','skill-panel','plant-pick']
 .map(name=>fs.readFileSync(path.join(__dirname,'../src/'+name+'.js'),'utf8')).join('\n');

function garden(progress){
 const memory=new Map([['sprout.garden.v2',JSON.stringify(progress)]]);
 const storage={getItem:key=>memory.get(key)??null,setItem:(key,value)=>memory.set(key,value)};
 const element={getContext:()=>({})};
 const api=vm.runInNewContext(source+`
  function sound(){} function musicScene(){}
  Math.random=seeded(360);
  reset(1,profile.deck);
  ({get game(){return game},profile,seeds,SLOT_COUNT,Campaign,cardType,gardenInput,
    spawn,midX,midY,start,toggleSkill,targetSkill,skillStep,skillRecovery,plantStep,
    draft:()=>PlantPick.create({storage:()=>window.localStorage}),
    deploy:deck=>{reset(1,deck);return true}})
 `,{document:{getElementById:()=>element,createElement:()=>element},window:{localStorage:storage}});
 api.memory=memory;
 return api;
}

test('选卡与草坪兼容 · 新档只带初始五株，缺位、锁卡和取消不重置战局或写档',()=>{
 const a=garden({}),game=a.game,before=JSON.stringify(game);
 const draft=a.draft();
 assert.equal(draft.size,5);
 draft.clear();
 for(const id of [4,1,3,2])assert.ok(draft.toggle(id));
 assert.equal(draft.toggle(57),false);
 assert.equal(draft.confirm(a.deploy),false);
 assert.ok(draft.toggle(0));
 draft.cancel();
 assert.equal(draft.confirm(a.deploy),false);
 assert.equal(a.game,game);
 assert.equal(JSON.stringify(a.game),before);
 assert.deepEqual([...a.memory],[['sprout.garden.v2','{}']]);

 const fresh=a.draft();
 fresh.clear();
 for(const id of [3,4,2,0,1])fresh.toggle(id);
 assert.ok(fresh.confirm(a.deploy));
 assert.deepEqual([...a.game.deck],[3,4,2,0,1]);
 for(const slot of [5,6]){
  assert.equal(a.cardType(slot),undefined);
  a.gardenInput('card'+slot);
  assert.equal(a.game.pick,null);
 }
 assert.equal(a.memory.get('sprout.garden.v2'),'{}');
});

test('选卡与草坪兼容 · 58 株按所选顺序进槽，实种、阳光、冷却与主动技能对应图鉴',()=>{
 const progress={edition:4,open:50,best:Array(50).fill(3),deck:[1,0]};
 const a=garden(progress),n=a.seeds.length;
 assert.equal(n,58);
 assert.equal(a.SLOT_COUNT,7);
 const ids=Array.from(a.seeds,s=>s.id).reverse();
 const plan=a.Campaign.plan(1);
 for(let i=0;i<n;i++){
  const offset=i-i%a.SLOT_COUNT,slot=i-offset;
  const deck=Array.from({length:a.SLOT_COUNT},(_,j)=>ids[(offset+j)%n]);
  const seed=a.seeds[ids[i]],label=seed.name+' / '+seed.id;
  const draft=a.draft();
  draft.clear();
  for(const id of deck)assert.ok(draft.toggle(id),label);
  assert.ok(draft.confirm(a.deploy),label);
  const g=a.game;
  assert.deepEqual([...g.deck],deck,label);
  assert.deepEqual(deck.map((_,j)=>a.cardType(j)),deck,label);
  assert.ok(g.plants.every(p=>deck.includes(p.t)),label);
  assert.deepEqual(g.queue,plan.queue,label);
  assert.deepEqual(g.initial,plan.initial,label);
  for(const invalid of ['card-1','card8','card0.5']){
   a.gardenInput(invalid);
   assert.equal(g.pick,null,label);
  }
  const gold=g.gold,cell={x:a.midX(3),y:a.midY(2)};
  g.gold=seed.cost-1;
  a.gardenInput('card'+slot);
  assert.equal(g.pick,null,label);
  assert.equal(g.gold,seed.cost-1,label);
  g.gold=gold;
  a.gardenInput('card'+slot);
  assert.equal(g.pick,seed.id,label);
  a.gardenInput('tile',cell);
  const p=g.plants.at(-1);
  assert.equal(p.t,seed.id,label);
  assert.equal(p.hp,seed.hp,label);
  assert.equal(g.gold,gold-seed.cost,label);
  assert.equal(g.cd[p.t],seed.cd,label);
  g.gold=gold; // Enough sun again so only the cooldown blocks a second use.
  a.gardenInput('card'+slot);
  assert.equal(g.pick,null,label);

  // Isolate the newly planted caster with a target for each type of skill.
  a.start();
  g.foes.length=0;
  const target=a.spawn(2,10,a.midX(4));
  p.hp-=60;
  a.toggleSkill();
  a.targetSkill(cell);
  assert.equal(p.windup.manual,true,label);
  for(let frame=0;frame<48;frame++)a.skillStep(p,1/60);
  assert.equal(g.ticket,0,label);
  assert.equal(g.skillCd,a.skillRecovery,label);
  const {name,fx}=seed.signature;
  assert.ok(g.fx.some(f=>f.impact?.manual&&f.txt.includes(name)),label);
  if(fx.hit)assert.equal(target.maxHp-target.hp,fx.hit,label);
  if(fx.heal)assert.equal(p.hp,Math.min(seed.hp,seed.hp-60+fx.heal),label);
  if(fx.gold)assert.equal(g.gold,gold+fx.gold,label);
  if(fx.refresh)assert.equal(g.cd[p.t],Math.max(0,seed.cd-fx.refresh),label);
  for(const key of ['slow','freeze','burn','mark'])if(fx[key])assert.equal(target[key],fx[key],label);
  if(fx.shield)assert.equal(p.shield,fx.shield,label);
  if(fx.push)assert.equal(target.x,a.midX(4)+fx.push,label);
  // Advance only the card clock so attacks and random skills cannot alter it.
  const delay=Math.max(0,seed.cd-(fx.refresh||0));
  if(delay){
   for(let frame=1;frame<delay*60;frame++)a.plantStep(1/60,false);
   a.gardenInput('card'+slot);
   assert.equal(g.pick,null,label);
   a.plantStep(1/60,false);
  }
  assert.equal(g.cd[seed.id],0,label);
  a.gardenInput('card'+slot);
  assert.equal(g.pick,seed.id,label);
 }
 assert.deepEqual([...a.profile.deck],progress.deck);
 assert.equal(a.memory.get('sprout.garden.v2'),JSON.stringify(progress));
});
