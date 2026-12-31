// Check the archived measurements and tie them to the new trace by content.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const root=path.resolve(__dirname,'../../..');
const sha=data=>createHash('sha256').update(data).digest('hex');
const read=name=>fs.readFileSync(path.join(root,name));
const trace=require('./rc351-trace.json');
const files={};
function checked(name){
 const data=read(name);files[name]=sha(data);return JSON.parse(data);
}
const entry=read(trace.entry);
assert.equal(sha(entry),trace.sha256);
assert.equal(trace.version,'3.5.1');
assert.ok(trace.shared.routingMatches&&trace.shared.bindingMatches);
assert.equal(sha(read('src/vendor/pixi/pixi.min.js')),trace.pixiSha256);
const summary={sha256:trace.sha256,archiveSha256:files,renderer:{},perf:{},trial:{}};
for(const kind of ['chromium','webkit']){
 const dir='.build/rc351/close/check/engine-'+kind+'/';
 const proof=checked(dir+'renderer.json'),engine=checked(dir+'engine.json');
 assert.ok(engine.passed&&engine.kind===kind&&proof.kind===kind);
 assert.equal(engine.rendererSha256,files[dir+'renderer.json']);
 assert.equal(engine.sha256,trace.sha256);assert.equal(proof.sha256,trace.sha256);
 assert.equal(engine.pixiSha256,trace.pixiSha256);
 assert.equal(proof.version,trace.desktop[kind].version);
 assert.deepEqual(proof.runs.map(x=>x.mode),['normal','immediate','late']);
 const [n,...faults]=proof.runs;
 for(const r of proof.runs){
  assert.deepEqual(r.remote,[]);assert.deepEqual(r.errors,[]);
  assert.equal(r.init,1);assert.equal(r.version,'8.24.0');
  assert.equal(r.initialized,r.mode!=='immediate');
  assert.ok(r.strikes>0&&r.labels>0);
 }
 for(const r of faults){
  assert.deepEqual(r.frames,{});assert.deepEqual(r.effects,{});
  assert.equal(r.warnings.length,1);
 }
 assert.equal(n.ticker,false);assert.equal(n.released,2);assert.equal(n.warnings.length,0);
 for(const [scene,count] of Object.entries({home:1,garden:10,arena:2})){
  assert.ok(n.frames[scene]>0);
  for(let i=0;i<count;i++)assert.equal(n.calls[scene+'-'+i],n.frames[scene]);
 }
 assert.equal(n.lawn,n.frames.garden);assert.equal(n.lawnPixels.length,2);
 assert.ok(n.lawnPixels.every(r=>r.samples===r.identical&&r.samples>1000));
 for(const name of ['garden','arena']){
  const e=n.effects[name];
  assert.ok(e.peakParticles>0&&new Set(e.frames).size>1);
  assert.ok(e.changed.particles>0&&e.changed.animation>0);
 }
 summary.renderer[kind]={frames:n.frames,lawnPixels:n.lawnPixels,effects:n.effects,
  faults:faults.map(({mode,initialized,warnings,frames,labels})=>({mode,initialized,warnings,frames,labels}))};
 const perf=checked('.build/rc351/perf/'+(kind==='webkit'?'isolated':'dense')+'/'+kind+'.json');
 assert.ok(perf.passed&&perf.builds[1].sha256===trace.sha256);
 assert.deepEqual(perf.summary.map(r=>[r.version,r.draws,r.intervals]),[['3.4.0',240,236],['3.5.1',240,236]]);
 summary.perf[kind]=perf.summary;
}
const trial=checked('.build/rc340/engines/final/results.json');
assert.equal(trial.sizes.pixi.sha256,trace.pixiSha256);
assert.equal(trial.runs.length,36);
assert.ok(trial.runs.every(r=>r.ok));
assert.equal(trial.reference,sha(read('.build/rc330-close/release/萌芽保卫战.html')));
summary.trial={base:'3.3.0',rounds:trial.rounds,frames:trial.length,
 pixi:trial.sizes.pixi.version,phaser:trial.sizes.phaser.version,summary:trial.summary};
fs.writeFileSync(path.join(__dirname,'archive.json'),JSON.stringify(summary,null,2)+'\n');
console.log('PASS',Object.keys(files).length,'archived records,',trial.runs.length,'trial runs');
