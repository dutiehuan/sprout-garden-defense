// node qa/rc-arena.cjs <built.html> <new-output-directory>
// Append --verify to audit saved data without launching browsers.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto'),{pathToFileURL}=require('node:url');
const {createRequire}=require('node:module');
const root=path.resolve(__dirname,'..'),file=path.resolve(process.argv[2]),out=path.resolve(process.argv[3]);
const local=path.join(root,'.build/webkit-check');
process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.join(local,'browsers');
const pw=require(require.resolve('playwright',{paths:[local,root]}));
const sha=b=>createHash('sha256').update(b).digest('hex');
const hash=f=>sha(fs.readFileSync(f));
const pageHash=hash(file),inputs={};
const arena='qa/readability/arena.cjs';
// Pause the actual engine callback only while a live arena owns the frame.
// Keep the production cancellation checks and the native layout frame queue.
const html=fs.readFileSync(file,'utf8');
const engineStep=html.match(/const id=requestAnimationFrame\((stamp=>\{\s*if\(current!==name\|\|pending!==id\)return;\s*pending=null;\s*fn\(stamp\);\s*\})\);/);
assert.ok(engineStep,'Inspect the engine frame scheduler before advancing battle time');
function source(name,fn){
  const full=path.join(root,name);
  inputs[name]=hash(full);
  const body=fs.readFileSync(full,'utf8').replaceAll('\r\n','\n');
  const found=body.match(new RegExp('^(?:async )?function '+fn+'\\([^\\n]*\\{[\\s\\S]+?^\\}', 'm'));
  assert.ok(found,fn);
  if(name==='qa/arena-drag.cjs'&&fn==='install'){
    const marker="fn.name !== 'animate'";
    assert.equal(found[0].split(marker).length,2);
    return found[0].replace(marker,()=>"!document.querySelector('.people-defense-screen') || "+
      "Function.prototype.toString.call(fn)!=="+JSON.stringify(engineStep[1]));
  }
  return found[0];
}
const small=[320,601,59,52,0],large=[320,610,47,52,0];
const helpers=['open','live','resize','fields','bank','survey'].map(fn=>source(arena,fn)).join('\n');
const {open,live,bank,survey}=new Function('code','pathToFileURL','small','large','assert','require',
  '"use strict";\n'+helpers+'\nreturn {open,live,bank,survey}')(source,pathToFileURL,small,large,assert,
    createRequire(path.join(root,arena)));
const deck=bank();
inputs['src/study.js']=hash(path.join(root,'src/study.js'));
assert.ok(fs.readFileSync(file,'utf8').includes(source('src/people-screen.js','fitPeopleText')),
  'Text probe must match the built page');
const plan=[...[35,34,0,21,33,34.34375,34.5,34.75,35,40,47,48,49,50,51,52,34].map(b=>[320,601,47,b,0]),
  large,[320,611,47,52,0],[320,610,47,52,0],[320,601,47,52,0]];
function checkTouch(row){
  const expected=Array.from({length:60},(_,i)=>[Math.floor(i/15),Math.floor(i/5)%3]);
  assert.deepEqual(row.replay,expected,JSON.stringify(row.size));
  for(const layout of row.sync?[row.sync,row.settled]:row.snapshots.map(s=>s.layout)){
    const hits=layout.seats.flatMap(s=>s.buttons.flatMap(b=>b.hits.map(point=>point.slice(2))));
    assert.deepEqual(hits,expected,JSON.stringify(layout.size));
  }
}
function checkDeck(rows){
  assert.equal(rows.length,4*deck.length);
  let title=Infinity,answer=Infinity;
  for(const [i,row] of rows.entries()){
    const q=deck[Math.floor(i/4)];
    assert.equal(row.seat,i%4);
    assert.equal(row.id,q.id);
    assert.deepEqual(row.readings.map(t=>t.text),[q.prompt,...q.choices]);
    for(const [k,t] of row.readings.entries()){
      const [x,y,r,b]=t.box;
      for(const other of row.readings.slice(0,k)){
        const [l,u,v,w]=other.box;
        assert.ok(Math.min(v,r)-Math.max(x,l)<=1||Math.min(b,w)-Math.max(y,u)<=1,
          'overlap '+q.id+' seat '+row.seat);
      }
      assert.ok(t.lines.length && t.lines.every(([l,u,v,w])=>l>=x-1&&u>=y-1&&v<=r+1&&w<=b+1),
        'clipped text '+q.id+' seat '+row.seat);
      if(k)answer=Math.min(answer,t.font);else title=Math.min(title,t.font);
    }
  }
  assert.ok(title>=11 && answer>=11);
  return {questions:deck.length,seats:rows.length,title,answer};
}
function checkGame(game,edge){
  const frames=[...game.rows,game.landscape,game.portrait,game.small,game.returned];
  let syncCanvasLag=0,shift=0;
  for(const row of frames){
    checkTouch(row);
    assert.deepEqual(row.issues,[]);
    const {size:[w,h],sync,settled}=row;
    assert.deepEqual(settled.canvas,[2*w,2*h]);
    assert.equal(settled.full,edge);
    if(sync.canvas.some((v,i)=>settled.canvas[i]!==v))syncCanvasLag++;
    shift=Math.max(shift,Math.abs(sync.avatar[1]-settled.avatar[1]));
  }
  const hp=[game.start,game.hit,game.final].map(s=>s.boss);
  const damage=game.hit.seats.map((s,i)=>s.hp-game.impact.seats[i].hp);
  assert.deepEqual(hp,[3600,3232,2816]);
  assert.deepEqual(damage,[24,24,24,24]);
  assert.deepEqual(game.final.swaps,[2,2,2,2]);
  assert.equal(game.charge.warning,'冰晶风暴');
  assert.equal(game.events.length,16);
  assert.ok(game.events.every(e=>e[2]==='touch'&&e[3]===true));
  assert.deepEqual(game.events.filter(e=>e[0]==='pointerdown').map(e=>e[4]),[0,1,2,3,0,1,2,3]);
  for(const offset of [0,8]){
    const block=game.events.slice(offset,offset+8);
    assert.deepEqual(block.map(e=>e[0]),edge?[...Array(4).fill('pointerdown'),...Array(4).fill('pointerup')]:
      Array(4).fill(['pointerdown','pointerup']).flat());
    if(edge)assert.equal(new Set(block.slice(0,4).map(e=>e[1])).size,4);
  }
  assert.deepEqual(game.charge.seats.map(s=>s.targeted),[true,true,true,true]);
  assert.deepEqual(game.final.streaks,[2,2,2,2]);
  const centers=[game.start,game.patrol,game.left].map(s=>(s.avatar[0]+s.avatar[2])/2);
  assert.ok(centers[1]>centers[0]&&centers[0]>centers[2]);
  return {hp,damage,travel:centers[1]-centers[2],events:game.events.length,simultaneous:edge,
    fullscreen:edge,turns:frames.length,syncCanvasLag,shift};
}
function checkTurns(rows,engine){
  assert.deepEqual(rows.map(row=>row.size),plan);
  let minButton=Infinity,minGap=Infinity;
  for(const row of rows){
    checkTouch(row);
    assert.deepEqual(row.snapshots.map(s=>s.phase).sort(),['before','frame1','frame2','frame3','observer','sync']);
    for(const s of row.snapshots){
      assert.deepEqual(s.issues,[],engine+' '+row.size+' '+s.phase+' '+s.issues.join(','));
      for(const seat of s.layout.seats){
        minGap=Math.min(minGap,seat.question[1]-s.layout.size[1]/2);
        minButton=Math.min(minButton,...seat.buttons.map(b=>b.rect[3]-b.rect[1]));
      }
    }
  }
  assert.ok(minGap>=0&&minButton>=21.99,JSON.stringify({minGap,minButton}));
  return {minButton,minGap};
}
async function collect(browser,engine){
  const edge=engine==='chromium',errors=[],images={};
  const gamePage=await open(browser,edge,file,errors);
  const shot=async(page,tag)=>{
    const name=engine+'-'+tag+'.png';
    const bytes=await page.screenshot();
    fs.writeFileSync(path.join(out,name),bytes,{flag:'wx'});
    images[name]=sha(bytes);
  };
  const game=await live(gamePage,edge,tag=>shot(gamePage,tag));
  await gamePage.close();
  const battle=checkGame(game,edge);
  const page=await open(browser,edge,file,errors);
  await page.evaluate('window.snapshot=takeLayout;window.stress='+source('tests/people-ui.cjs','stress')+
    ';window.prepare='+source('qa/readability/turn.cjs','prepare'));
  await page.evaluate(async()=>{prepare([320,601,47,34,0]);await paint();await paint()});
  const rows=[];
  for(const size of plan){
    await page.evaluate(spec=>arm(spec),size);
    const [width,height]=size;
    if(page.viewportSize().height!==height)await page.setViewportSize({width,height});
    await page.waitForFunction(()=>window.done!==null);
    const row=await page.evaluate(()=>window.done);
    rows.push(row);
  }
  const {minButton,minGap}=checkTurns(rows,engine);
  await shot(page,'answers');
  const measurements=await survey(page,small,deck.flatMap(q=>Array(4).fill(q)));
  const bank=checkDeck(measurements.rows);
  await page.close();
  assert.deepEqual(errors,[]);
  assert.equal(hash(file),pageHash);
  const summary={engine,version:browser.version(),pageHash,bank,battle,turns:rows.length,
    replay:60*(rows.length+battle.turns),minButton,minGap,images,errors,deviceReview:false};
  const raw={summary,script:hash(__filename),inputs,game,rows,measurements};
  fs.writeFileSync(path.join(out,engine+'.json'),JSON.stringify(raw)+'\n',{flag:'wx'});
  return summary;
}
async function main(){
  if(process.argv[4]==='--verify'){
    const read=name=>JSON.parse(fs.readFileSync(path.join(out,name+'.json'),'utf8'));
    const list=read('summary');
    assert.deepEqual(list.map(s=>s.engine),['chromium','webkit']);
    for(const s of list){
      const raw=read(s.engine);
      assert.deepEqual(s,raw.summary);
      assert.equal(raw.script,hash(__filename));
      assert.equal(s.pageHash,pageHash);
      for(const [f,h] of Object.entries(raw.inputs))assert.equal(hash(path.join(root,f)),h);
      assert.deepEqual(Object.keys(s.images).sort(),['answers','spell'].map(t=>s.engine+'-'+t+'.png'));
      for(const [f,h] of Object.entries(s.images))assert.equal(hash(path.join(out,f)),h);
      assert.deepEqual(raw.measurements.size,small);
      assert.deepEqual(s.bank,checkDeck(raw.measurements.rows));
      assert.deepEqual(s.battle,checkGame(raw.game,s.engine==='chromium'));
      assert.deepEqual(checkTurns(raw.rows,s.engine),{minButton:s.minButton,minGap:s.minGap});
      assert.equal(s.turns,plan.length);
      assert.equal(s.replay,60*(s.turns+s.battle.turns));
      assert.deepEqual(s.errors,[]);
      assert.equal(s.deviceReview,false);
      console.log('verified',s.engine,s.bank.seats,s.replay,s.pageHash);
    }
    return;
  }
  fs.mkdirSync(out);
  const summaries=[];
  for(const engine of ['chromium','webkit']){
    const browser=await pw[engine].launch(engine==='chromium'?{channel:'msedge'}:{});
    try{
      const result=await collect(browser,engine);
      console.log(JSON.stringify(result));
      summaries.push(result);
    }finally{await browser.close()}
  }
  fs.writeFileSync(path.join(out,'summary.json'),JSON.stringify(summaries,null,2)+'\n',{flag:'wx'});
}
main().catch(e=>{console.error(e.stack.slice(0,650));process.exitCode=1});
