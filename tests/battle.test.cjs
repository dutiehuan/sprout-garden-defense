const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const source=['canvas','roster','levels','abilities','units','battle'].map(n=>fs.readFileSync(path.resolve(__dirname,'../src/'+n+'.js'),'utf8')).join('\n');
function sim(id=1){
 const el={getContext:()=>({})};
 const api=vm.runInNewContext(source+`
 Math.random=seeded(2701+${id});
 let results=0;function showResult(){results++}function sound(){}
 reset(${id});
 ({game,reset,start,tick,gardenInput,collect,midX,midY,revive,cast,canCast,
   resultCount:()=>results,setPanel:v=>{panel=v},spawn})
 `,{document:{getElementById:()=>el,createElement:()=>el}});
 return api;
}
test('备战与答题时冻结战局，必杀只有两次且有冷却',()=>{
 const a=sim(8),g=a.game;
 a.tick(.1);assert.equal(g.time,0);assert.equal(a.cast(),false);
 a.start();a.setPanel('quiz');a.tick(.2);assert.equal(g.time,0);
 a.setPanel('');assert.ok(a.cast());assert.equal(g.kills,3);assert.equal(g.casts,1);
 a.spawn(2,4);assert.equal(a.cast(),false);
 for(let i=0;i<1510;i++)a.tick(1/60);
 assert.ok(a.cast());assert.equal(g.casts,0);
 g.charge=0;a.spawn(1,1);assert.equal(a.canCast(),false);
});
test('突破最后防线可复活一次，保留已击退数量，复活不重复结算',()=>{
 const a=sim(),g=a.game;a.start();
 function breach(){g.carts[0].state='gone';a.spawn(0,0,320);a.tick(1/60)}
 breach();assert.equal(g.phase,'lost');
 assert.ok(a.revive());assert.ok(g.revived);assert.equal(g.phase,'play');
 assert.equal(g.gold,400);assert.equal(g.kills,1);
 assert.ok(g.carts.every(c=>c.state==='parked'));
 breach();assert.equal(a.revive(),false);
 a.tick(.1);assert.equal(a.resultCount(),2);
});
test('模拟玩家按实际花费、收集和冷却从第一关打到第五十关',()=>{
 for(let level=1;level<=50;level++){
  const a=sim(level),g=a.game;
  const todo=[[1,4,1],[1,1,1],[0,0,0],[0,2,0],[0,4,0],
    ...[0,4,1,3,2].map(r=>[2,r,3]),...[2,0,4,1,3].map(r=>[1,r,4]),
    ...[0,4,1,3,2].map(r=>[3,r,6]),...[1,2,3,0,4].map(r=>[1,r,5])];
  a.start();
  for(let i=0;i<60*360&&g.phase==='play';i++){
    if(i%30===0){
     for(const d of [...g.drops])a.collect(d);
     if(todo.length){
      const [t,r,c]=todo[0];
      if(!g.cd[t]){
       a.gardenInput('card'+t);
       if(g.pick===t){a.gardenInput('tile',{x:a.midX(c),y:a.midY(r)});todo.shift()}
      }
     }
     // Spend surplus sunlight to replant breached lanes and bomb close threats.
     if(!todo.length&&g.pick===null){
      const threat=g.foes.filter(e=>e.hp>0&&e.x<a.midX(6)).sort((a,b)=>a.x-b.x)[0];
      if(threat){
       const row=threat.row;
       const free=col=>!g.plants.some(p=>p.row===row&&p.col===col);
       const bomb=[6,5,4,3,2,1,0].find(c=>free(c)&&Math.abs(a.midX(c)-threat.x)<140);
       const reinforce=[1,2,3,4,5].find(c=>free(c)&&a.midX(c)<threat.x);
       const [t,col]=bomb!==undefined&&threat.hp>110&&!g.cd[4]?[4,bomb]:[1,reinforce];
       if(col!==undefined&&!g.cd[t]){
        a.gardenInput('card'+t);
        if(g.pick===t)a.gardenInput('tile',{x:a.midX(col),y:a.midY(row)});
       }
      }
     }
     if(g.foes.length>=6&&a.canCast())a.cast();
    }
    a.tick(1/60);
  }
 assert.equal(g.phase,'won','level '+level+' kills '+g.kills+'/'+g.total);
  assert.equal(g.kills,g.total);assert.equal(g.wave,4);assert.equal(a.resultCount(),1);
  console.log('第'+level+'关',g.kills+'只',Math.round(g.time)+'秒',g.used+'辆推车');
 }
});
