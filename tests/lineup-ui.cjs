// node tests/lineup-ui.cjs chromium|webkit output-directory [entry.html]
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url'),{createHash}=require('node:crypto');
const root=path.resolve(__dirname,'..'),engine=process.argv[2]||'chromium';
const out=path.resolve(process.argv[3]||path.join(root,'.build','lineup-'+engine));
assert.ok(['chromium','webkit'].includes(engine)&&out.startsWith(path.join(root,'.build')+path.sep));
fs.mkdirSync(out,{recursive:true});
const marker='reset(profile.last,profile.deck);',entry=path.join(out,'lineup.html');
const html=fs.readFileSync(process.argv[4]||path.join(root,'萌芽保卫战.html'),'utf8');
assert.equal(html.split(marker).length,2);
function fixture(){
 const plant=drawPlant,foe=foeArt;
 let paints=0;
 drawPlant=(...args)=>{paints++;return plant(...args)};
 foeArt=(...args)=>{paints++;return foe(...args)};
 window.lineupTest={
  state:()=>({panel,inGarden,phase:game.phase,time:game.time,deck:game.deck}),
  full(){
   profile.cards.splice(0,profile.cards.length,...Profile.rewards.flat());
   profile.best.fill(3);profile.open=50;profile.deck=[0,1,2,3,4,5,57];
   lineup(50,home);
  },
  measure(){
   const el=s=>sheet.querySelector(s),last=()=>el('[data-unit="57"]');
   const content=el('.content'),first=el('.packet canvas'),tray=el('.tray');
   const count=handlers.length;
   const times=[];
   content.scrollTop=content.scrollHeight;
   const top=content.scrollTop;
   paints=0;
   for(let i=0;i<12;i++){
    const button=last(),t=performance.now();
    button.click();
    times.push(performance.now()-t);
   }
   return {paints,times,top,after:el('.content').scrollTop,handlerDelta:handlers.length-count,
    stable:first===el('.packet canvas')&&tray===el('.tray')};
  },
  inspect(){
   const packet=id=>sheet.querySelector('.packet[data-unit="'+id+'"]');
   const picked=[...sheet.querySelectorAll('.packet.picked')];
   const cards=[...sheet.querySelectorAll('.tray canvas')];
   const deck=cards.map(c=>Number(c.dataset.id));
   return {deck,valid:picked.length===deck.length&&deck.every((id,i)=>{
    const button=packet(id),canvas=cards[i];
    return button.getAttribute('aria-pressed')==='true'&&button.querySelector('.order')?.textContent===String(i+1)
     &&canvas.parentNode.getAttribute('aria-label')==='移除'+seeds[id].name
     &&canvas.toDataURL()===button.querySelector('canvas').toDataURL();
   })&&[...sheet.querySelectorAll('.packet:not(.picked)')].every(b=>
    b.getAttribute('aria-pressed')==='false'&&!b.querySelector('.order')),
   status:sheet.querySelector('.deck-note')?.textContent||'',disabled:sheet.querySelector('[data-deploy]').disabled};
  }
 };
}
fs.writeFileSync(entry,html.replace(marker,()=>'('+fixture.toString()+')();'+marker));
async function run(){
 const browser=await require('playwright')[engine].launch(engine==='chromium'?{channel:'msedge'}:{});
 const report={engine,sha256:createHash('sha256').update(html).digest('hex'),views:[],errors:[]};
 try{
  for(const viewport of [{width:390,height:844},{width:844,height:390}]){
   const page=await browser.newPage({viewport,deviceScaleFactor:2,hasTouch:true});
   page.on('pageerror',e=>report.errors.push(e.message));
   await page.goto(pathToFileURL(entry).href);
   const tap=sel=>page.locator(sel).tap(),button=name=>page.getByRole('button',{name,exact:true}).tap();
   const key=k=>page.keyboard.press(k),state=()=>page.evaluate(()=>lineupTest.state());
   await button('设置');await button('花园指南');await key('h');
   const fromSettings=await state();
   await page.evaluate(()=>lineupTest.full());
   assert.equal(await page.locator('.packet').count(),58);
   const stats=await page.evaluate(()=>lineupTest.measure());
   const result={viewport,fromSettings,...stats};
   report.views.push(result);
   const check=async expected=>{
    const data=await page.evaluate(()=>lineupTest.inspect());
    assert.ok(data.valid);if(expected)assert.deepEqual(data.deck,expected);
    return data;
   };
   await check([0,1,2,3,4,5,57]);
   const pick=id=>tap('[data-unit="'+id+'"]');
   await pick(56);assert.match((await check()).status,/已满/);
   await page.locator('.tray-card').first().focus();
   await key('Enter');
   result.trayFocus=await page.evaluate(()=>document.activeElement.matches('.tray-card'));
   assert.match((await check([1,2,3,4,5,57])).status,/产光/);
   for(let i=0;i<6;i++)await page.locator('.tray-card').first().tap();
   const empty=await check([]);assert.ok(empty.disabled);assert.match(empty.status,/攻击/);
   await pick(0);assert.ok((await check([0])).disabled);
   await pick(1);assert.ok(!(await check([0,1])).disabled);
   await button('推荐阵容');const recommended=await check();
   assert.equal(recommended.deck.length,7);assert.equal(recommended.status,'');
   await tap('[data-deploy]');assert.deepEqual((await state()).deck,recommended.deck);
   await key('h');assert.equal((await state()).panel,'help');await key('h');
   assert.equal((await state()).panel,'');await key('Space');await key('p');
   const paused=await state();
   await button('花园指南');await key('h');
   await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
   result.fromPause=await state();
   result.frozen=paused.time===result.fromPause.time;
   await page.close();
  }
  assert.deepEqual(report.errors,[]);
  for(const v of report.views){
   assert.equal(v.fromSettings.panel,'settings','H must return to the settings that opened the guide');
   assert.equal(v.fromPause.panel,'pause');assert.ok(v.frozen);
   assert.equal(v.paints,0,'card toggles should reuse the painted roster');
   assert.ok(v.stable&&v.trayFocus&&v.top>0);
   assert.equal(v.handlerDelta,0);assert.equal(v.after,v.top);
  }
 }finally{
  fs.writeFileSync(path.join(out,'lineup.json'),JSON.stringify(report,null,2));
  await browser.close();
 }
}
run().catch(e=>{console.error(e);process.exitCode=1});
