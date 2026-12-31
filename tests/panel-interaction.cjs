// node tests/panel-interaction.cjs chromium|webkit output-dir [entry.html]
'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict'),path=require('node:path');
const {pathToFileURL}=require('node:url'),{createHash}=require('node:crypto');
const root=path.resolve(__dirname,'..'),engine=process.argv[2]||'chromium';
const dir=path.resolve(process.argv[3]||path.join(root,'.build','panels-'+engine));
assert.ok(['chromium','webkit'].includes(engine)&&dir.startsWith(path.join(root,'.build')+path.sep));
fs.mkdirSync(dir,{recursive:true});
const html=fs.readFileSync(process.argv[4]||path.join(root,'萌芽保卫战.html'),'utf8');
const entry=path.join(dir,'panels.html'),marker='reset(profile.last,profile.deck);';
assert.equal(html.split(marker).length,2);
function fixture(){
 const set=Storage.prototype.setItem,plant=drawPlant,foe=foeArt;
 let writes=0,chars=0,art=0;
 Storage.prototype.setItem=function(k,v){
  if(k===Profile.key){writes++;chars+=v.length}
  return set.call(this,k,v);
 };
 drawPlant=(...args)=>{art++;return plant(...args)};
 foeArt=(...args)=>{art++;return foe(...args)};
 const el=s=>sheet.querySelector(s),stored=()=>JSON.parse(localStorage.getItem(Profile.key));
 window.panelTest={
  prepare(){
   const q=Study.drawFor('math',1,[],false);
   profile.data=Study.empty();
   for(let i=0;i<4096;i++)Study.record(profile.data,q,q.answer,'practice',Date.now()-i);
   settings(home);
  },
  volume(event){
   const range=el('[data-audio-volume="musicVolume"]');
   writes=chars=0;
   const start=performance.now();
   for(let i=0;i<60;i++){
    range.value=(i+{change:8,hidden:13,pointercancel:16,pagehide:18}[event])/100;
    range.dispatchEvent(new Event('input',{bubbles:true}));
   }
   const preview=[profile.musicVolume,range.nextElementSibling.value];
   if(event==='hidden'){
    Object.defineProperty(document,'hidden',{configurable:true,value:true});
    document.dispatchEvent(new Event('visibilitychange'));
    delete document.hidden;
    document.dispatchEvent(new Event('visibilitychange'));
   }else if(event==='pagehide'){
    window.dispatchEvent(new Event('pagehide'));window.dispatchEvent(new Event('pageshow'));
   }else range.dispatchEvent(new Event(event,{bubbles:true}));
   const elapsed=performance.now()-start;
   const saved=stored();
   return {event,writes,chars,preview,elapsed,value:saved?.musicVolume,rows:saved?.data.log.length};
  },
  option(text){
   const button=[...sheet.querySelectorAll('.filters button')].find(b=>b.textContent===text);
   const scroller=el('.content');
   button.focus();button.scrollIntoView({block:'center'});
   const top=scroller.scrollTop;
   art=writes=0;
   button.click();
   return {text,top,after:el('.content').scrollTop,focused:document.activeElement===button,
    chosen:button.classList.contains('chosen')&&button.getAttribute('aria-pressed')==='true',art,writes,grade:stored().grade,
    body:el('[data-ages]').textContent===gradeName(profile.grade),
    count:el('[data-subject-count="math"]')?.textContent==='内置 '+Study.sizeFor('math',profile.grade)+' 题'};
  },
  school:()=>school(home),
  startQuiz(source){
   reset(1);inGarden=true;game.phase='play';
   profile.data=Study.empty();
   quiz({source,round:1,score:0,back:home});
   const q=Study.review(recent.at(-1)),correct=q.choices[q.answer];
   return [...sheet.querySelectorAll('.choice')].findIndex(b=>b.textContent.slice(1)===correct);
  },
  quizResult(){
   return {feedback:sheet.open&&!!el('.explain'),focused:document.activeElement===el('[data-next]'),
    entries:stored().data.log.length,casts:game.casts,panel};
  },
  review(){
   const log=Array.from({length:8},(_,i)=>[100-i,'math1-sum-'+i,1,'practice']);
   // Include unversioned mistakes and an unrelated question outside the filter.
   log.unshift([200,Study.draw('en',1).id,2,'skill']);
   profile.data=Study.restore({log});
   book(home,'math');
   const button=text=>[...sheet.querySelectorAll('button')].find(b=>b.textContent===text);
   button('下一页').click();
   const visible=[...sheet.querySelectorAll('.entry > p > b')].map(e=>e.textContent);
   const batch=el('.split .primary'),label=batch.textContent;
   batch.click();
   const shown=[];
   while(panel==='quiz'&&shown.length<6){
    const id=recent.at(-1),q=Study.mistakes(profile.data).find(m=>m.id===id).q;
    const choices=[...sheet.querySelectorAll('.choice')];
    shown.push(el('.prompt').textContent);
    const correct=choices.find(b=>b.textContent.slice(1)===q.choices[q.answer]);
    correct.click();
    el('[data-next]').click();
   }
   button('返回错题本').click();
   const data=Study.restore(stored().data);
   return {label,visible,shown,entries:sheet.querySelectorAll('.entry').length,
    remaining:Study.mistakes(data).length,ids:data.log.slice(log.length).map(r=>r[1]),
    history:JSON.stringify(data.log.slice(0,log.length))===JSON.stringify(log)};
  },
  music:()=>({preview:profile.musicVolume,saved:stored()?.musicVolume,writes}),
  selected:()=>game.pick,
  visit(page){
   if(page==='lineup'){
    profile.best.fill(3);profile.open=50;profile.cards.splice(0,profile.cards.length,...Profile.rewards.flat());
    lineup(50,home);
   }else atlas(home,page==='enemy');
   const target=[...sheet.querySelectorAll(page==='lineup'?'.info':'.packet')].at(-1);
   const content=el('.content'),image=el('[data-art]');
   target.focus();content.scrollTop=content.scrollHeight;
   const before=content.scrollTop,n=handlers.length;
   target.click();
   const detail=panel;
   art=0;
   el('.close').click();
   return {page,detail,panel,art,before,after:el('.content').scrollTop,focused:document.activeElement===target,
    same:image===el('[data-art]'),handlers:handlers.length-n};
  },
  skills(){
   closePanel();reset(1);game.phase='play';game.plants=[];game.ticket=1;
   for(let i=0;i<45;i++)put(i%3,Math.floor(i/COLS),i%COLS);
   art=0;act('skill');
   return {art,cells:game.plants.length,aiming:game.aiming,dialog:sheet.open};
  }
 };
}
fs.writeFileSync(entry,html.replace(marker,()=>'('+fixture.toString()+')();'+marker));
async function run(){
 const browser=await require('playwright')[engine].launch(engine==='chromium'?{channel:'msedge'}:{});
 const report={engine,sha256:createHash('sha256').update(html).digest('hex'),views:[],errors:[]};
 try{
  for(const viewport of [{width:844,height:390},{width:375,height:667}]){
   const page=await browser.newPage({viewport,hasTouch:true});
   page.on('pageerror',e=>report.errors.push(e.message));
   await page.goto(pathToFileURL(entry).href);
   const probe=(k,v)=>page.evaluate(([key,value])=>panelTest[key](value),[k,v]);
   await probe('prepare');
   const data={viewport,volumes:[],options:[],visits:[]};
   report.views.push(data);
   const state=()=>page.locator('#sheet').evaluate(d=>[d.dataset.panel,d.open]);
   // Successive native dialog cancel requests can become non-cancelable.
   // A held key should return one level. Fresh presses stop at the main menu.
   await page.getByRole('button',{name:'花园指南',exact:true}).click();
   await page.keyboard.down('Escape');await page.keyboard.down('Escape');await page.keyboard.up('Escape');
   data.back=[await state()];
   for(let i=0;i<2;i++){
    await page.keyboard.press('Escape');
    data.back.push(await state());
   }
   assert.deepEqual(data.back,[['settings',true],['home',true],['home',true]]);
   await page.getByRole('button',{name:'设置',exact:true}).click();
   for(const event of ['change','hidden','pointercancel','pagehide'])data.volumes.push(await probe('volume',event));
   // WebKit may omit both change and blur if Esc removes a dragged slider.
   const range=page.locator('[data-audio-volume=musicVolume]');
   await range.scrollIntoViewIfNeeded();
   const box=await range.boundingBox(),y=box.y+box.height/2;
   const before=await probe('music');
   await page.mouse.move(box.x+box.width*.6,y);await page.mouse.down();
   await page.mouse.move(box.x+box.width*.33,y,{steps:5});
   await page.keyboard.press('Escape');await page.mouse.up();
   data.drag=await probe('music');
   assert.notEqual(data.drag.preview,before.preview);
   assert.equal(data.drag.preview,data.drag.saved);
   assert.equal(data.drag.writes-before.writes,1);
   await page.getByRole('button',{name:'设置',exact:true}).click();
   for(const name of ['六年级','仅内置','两倍速'])data.options.push(await probe('option',name));
   await probe('school');
   data.options.push(await probe('option','一年级'));
   data.review=await probe('review');
   // Leaving an unanswered retry should not send a reader back to the filters.
   // Keep the explanation open, then retry the same entry after rotating.
   const retry=page.locator('.entry button').last();
   const details=page.locator('.entry details').last();
   await details.locator('summary').click();
   const position=()=>retry.evaluate(button=>{
    const body=button.closest('.content'),box=button.getBoundingClientRect(),area=body.getBoundingClientRect();
    return {top:body.scrollTop,open:button.closest('.entry').querySelector('details').open,
     focused:document.activeElement===button,visible:box.top>=area.top-1&&box.bottom<=area.bottom+1};
   });
   await retry.focus();
   await retry.evaluate(b=>b.scrollIntoView({block:'center'}));
   const beforeRetry=await position();
   await page.keyboard.press('Enter');
   const prompt=await page.locator('.prompt').textContent();
   await page.keyboard.press('Escape');
   const back=await position();
   await retry.focus();await page.keyboard.press('Enter');
   assert.equal(await page.locator('.prompt').textContent(),prompt);
   await page.setViewportSize({width:viewport.height,height:viewport.width});
   await page.keyboard.press('Escape');
   data.retry={beforeRetry,back,turned:await position()};
   await page.setViewportSize(viewport);
   const batch=page.locator('[data-panel=book] .primary');
   await batch.click();await page.locator('[data-panel=quiz] .close').click();
   data.retry.batch=await batch.evaluate(b=>document.activeElement===b);
   assert.ok(await details.evaluate(d=>d.open));
   await page.keyboard.press('Escape');
   assert.deepEqual(await state(),['home',true]);
   for(const name of ['atlas','enemy','lineup'])data.visits.push(await probe('visit',name));
   // Real keyboard activation, a layout change while reading, and the original
   // button callback must all survive reopening the list.
   const info=page.locator('.info').nth(40);
   await info.focus();await page.keyboard.press('Enter');
   await page.locator('[data-panel=unit]').waitFor();
   await page.setViewportSize({width:viewport.height,height:viewport.width});
   await page.keyboard.press('Escape');
   await page.locator('[data-panel=lineup]').waitFor();
   data.rotated=await info.evaluate(b=>{
    const rect=b.getBoundingClientRect(),area=b.closest('.content').getBoundingClientRect();
    return document.activeElement===b&&rect.top>=area.top-1&&rect.bottom<=area.bottom+1;
   });
   await page.locator('[data-unit="40"]').click();
   assert.equal(await page.locator('[data-unit="40"]').getAttribute('aria-pressed'),'true');
   await page.keyboard.press('Escape');
   await page.locator('[data-panel=home]').waitFor();
   data.skills=await probe('skills');
   // Returning to the field must not apply that same key to the active tool.
   await page.keyboard.press('Escape');
   await page.keyboard.press('8');await page.keyboard.press('p');
   assert.deepEqual(await state(),['pause',true]);
   const selection=await probe('selected');
   assert.notEqual(selection,null);
   await page.keyboard.press('Escape');
   assert.equal((await state())[1],false);
   assert.equal(await probe('selected'),selection);
   await page.keyboard.press('Escape');
   assert.equal(await probe('selected'),null);
   // The answer moves focus to the action. A held Enter must not also
   // skip the explanation or immediately spend the player's ultimate.
   data.held=[];
   for(const source of ['practice','ultimate']){
    const index=await probe('startQuiz',source);
    assert.ok(index>=0);
    await page.locator('.choice').nth(index).focus();
    await page.keyboard.down('Enter');
    await page.keyboard.down('Enter');
    await page.keyboard.up('Enter');
    const held=await probe('quizResult');
    await page.keyboard.press('Enter');
    const confirmed=await probe('quizResult');
    data.held.push({source,held,confirmed});
   }
   await page.close();
  }
  assert.deepEqual(report.errors,[]);
  for(const v of report.views){
   for(const item of v.volumes){
    const expected={hidden:.72,change:.67,pointercancel:.75,pagehide:.77}[item.event];
    assert.equal(item.writes,1);assert.deepEqual(item.preview,[expected,expected*100+'%']);
    assert.equal(item.value,expected);assert.equal(item.rows,4096);
   }
   assert.ok(v.options.some(o=>o.top>0));
   for(const o of v.options){
    assert.ok(o.focused&&o.chosen&&o.body);assert.equal(o.after,o.top);
    assert.equal(o.writes,1);assert.equal(o.art,0);
    assert.equal(o.grade,o.text==='一年级'?1:6);
   }
   assert.ok(v.options.at(-1).count);
   const r=v.review;
   assert.deepEqual(r.shown,r.visible);
   assert.equal(r.label,'复习 2 题');
   assert.deepEqual(r.ids,['math1-sum-6','math1-sum-7']);
   assert.ok(r.history&&r.remaining===7&&r.entries===6);
   const {beforeRetry,back,turned}=v.retry;
   assert.ok(beforeRetry.top>0&&beforeRetry.open&&beforeRetry.focused&&beforeRetry.visible);
   assert.deepEqual(back,beforeRetry);
   assert.ok(turned.focused&&turned.visible&&turned.open);
   assert.ok(v.retry.batch);
   assert.ok(v.rotated,'after rotation the original detail button should be visible and focused');
   for(const item of v.visits){
    assert.equal(item.detail,'unit');assert.equal(item.panel,item.page==='enemy'?'atlas':item.page);
    assert.equal(item.art,0);assert.equal(item.handlers,0);
    assert.ok(item.before>0&&item.focused&&item.same);assert.equal(item.after,item.before);
   }
   assert.deepEqual(v.skills,{art:0,cells:45,aiming:true,dialog:false});
   for(const {source,held,confirmed} of v.held){
    assert.deepEqual(held,{feedback:true,focused:true,entries:1,casts:2,panel:'quiz'},source);
    assert.equal(confirmed.entries,1);
    assert.equal(confirmed.feedback,false);
    assert.equal(confirmed.casts,source==='ultimate'?1:2);
    assert.equal(confirmed.panel,source==='ultimate'?'':'quiz');
   }
  }
 }finally{
  fs.writeFileSync(path.join(dir,'panels.json'),JSON.stringify(report,null,2));
  await browser.close();
 }
}
run().catch(e=>{console.error(e);process.exitCode=1});
