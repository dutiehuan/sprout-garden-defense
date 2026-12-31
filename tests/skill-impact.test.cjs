'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const source=['engine','canvas','roster','levels','abilities','units','battle']
 .map(n=>fs.readFileSync(path.join(__dirname,'../src/'+n+'.js'),'utf8')).join('\n');
function garden(){
 const element={getContext:()=>({})};
 return vm.runInNewContext(source+`
  function sound(){}
  Math.random=seeded(400);
  reset(1);
  game.phase='play';game.plants=[];game.foes=[];game.drops=[];
  const labels=[];
  let depth=0,bursts=0,gradients=0;
  const noop=()=>{};
  c={globalAlpha:1,save(){depth++},restore(){depth--},translate:noop,rotate:noop,scale:noop,
     rect:noop,beginPath:noop,ellipse:noop,fill:noop,stroke:noop,clip:noop};
  path=noop;
  glow=()=>{gradients++};
  label=(text,x,y)=>labels.push({text,x,y});
  const draw=drawSkillImpact;
  drawSkillImpact=(...args)=>{bursts++;draw(...args)};
  ({game,put,spawn,seeds,midX,midY,signatureCast,
    step:dt=>engine.stepParticles(game.fx,dt,false),
    draw:()=>{labels.length=bursts=gradients=0;drawFX();return {depth,labels,bursts,gradients}}})
 `,{document:{getElementById:()=>element,createElement:()=>element}});
}
test('58 种专属技能分级显示七类图案，主动攻击才有轻震，粒子按模拟时钟释放',()=>{
 const {game,put,spawn,seeds,midX,signatureCast,step,draw}=garden();
 const types=new Set(),tiers=new Set();
 for(const seed of seeds)for(const manual of [false,true]){
  game.plants=[];game.foes=[];game.ticket=1;
  const p=put(seed.id,0,0);
  p.hp-=60;spawn(0,10,midX(1));
  assert.ok(signatureCast(p,manual),seed.name);
  const {impact}=game.fx.at(-1);
  types.add(impact.type);tiers.add(impact.tier);
  if(manual)assert.equal(impact.tier,3);
  assert.equal(impact.shake,manual&&!!seed.signature.fx.hit);
  assert.ok(game.fx.filter(f=>f.kind==='spark').length>=12);
  for(const dt of [0,.17,.4,.49]){
   step(dt);
   const {depth,labels,bursts}=draw();
   assert.equal(depth,0);
   assert.equal(bursts,1);
   assert.ok(labels.some(l=>l.text.includes(seed.signature.name)),seed.name);
  }
  step(.17);assert.equal(game.fx.length,0);
 }
 assert.equal(seeds.length,58);
 assert.deepEqual([...types].sort(),['arc','bloom','fire','force','ice','shield','sun']);
 assert.deepEqual([...tiers].sort(),[1,2,3]);
});
test('同排伤害使用击退前位置与实际扣血，浮字避开技能名和血条',()=>{
 const {game,put,spawn,midX,midY,signatureCast,draw}=garden();
 const p=put(13,4,8),e=spawn(4,10,midX(8));
 e.hp=350;e.mark=1;game.ticket=1;
 assert.ok(signatureCast(p,true));
 const [hit]=game.fx.at(-1).impact.hits;
 assert.equal(hit.damage,350);assert.equal(hit.x,midX(8));assert.ok(e.x>hit.x);
 const {labels}=draw();
 assert.equal(labels.length,2);assert.equal(labels[1].text,'−350');
 assert.ok(labels[1].y-labels[0].y>=40&&labels[1].y<midY(4)+23);
});
test('群攻同帧命中 45 个目标时优先保留主动技能，最多三个光环、每排一个伤害数字',()=>{
 const {game,put,spawn,midX,signatureCast,draw}=garden();
 for(let i=0;i<45;i++)spawn(i%5,10,midX(Math.floor(i/5)));
 game.ticket=1;
 assert.ok(signatureCast(put(11,0,0),true));
 for(let i=0;i<10;i++)assert.ok(signatureCast(put(57,i%5,1+Math.floor(i/5)),false));
 const {labels,bursts,gradients,depth}=draw();
 assert.equal(gradients,0);assert.equal(depth,0);assert.equal(bursts,3);
 assert.equal(labels.filter(l=>l.text.startsWith('−')).length,5);
 assert.ok(labels.some(l=>l.text==='★ 雷网'));assert.equal(labels.length,8);
 assert.ok(game.foes.every(e=>e.hp===2400-65-10*120));
});
