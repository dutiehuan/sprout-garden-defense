// Run after tests/skill-voices.cjs. Keep the mixer's PCM and its relative
// levels intact, including the silence between pulses. No second synthesis.
// node qa/rc350_listen.cjs [skill-voices-directory] [output-directory] [verified-game.html]
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const {seeds, foeStats} = require('../src/roster.js');
const root = path.resolve(__dirname,'..');
const dir = path.resolve(process.argv[2] || path.join(root,'.build/rc350/close/check/skill-voices-chromium'));
const output = path.resolve(process.argv[3] || path.join(root,'.build/rc350/listen'));
assert.ok(output.startsWith(path.join(root,'.build')+path.sep));
const game = fs.readFileSync(process.argv[4] || path.join(root,'萌芽保卫战.html'));
const version = game.toString('utf8').match(/<meta name="application-version" content="(\d+\.\d+\.\d+)"/)?.[1];
assert.ok(version,'missing application-version');
const sha = data => createHash('sha256').update(data).digest('hex');
const report = JSON.parse(fs.readFileSync(path.join(dir,'voices.json'),'utf8'));
assert.ok(report.passed);
assert.equal(report.entry,sha(game),'stale game');
assert.equal(report.audio,sha(['foe-skill-sound','audio'].map(n=>fs.readFileSync(path.join(root,'src',n+'.js'),'utf8').replaceAll('\r\n','\n')).join('\n')),'stale sound bank');

const audio = {};
const banks = {};
const picks = [];
const names = {full:'整招',charge:'蓄力',release:'释放',hit:'命中'};
const spells = {orb:'暗影弹',meteor:'陨星坠落',frost:'冰晶风暴',shadow:'暗影冲击'};
function load(id){
  const full = id.endsWith(':full');
  const record = full ? report.complete[id.slice(0,-5)] : report.cues[id];
  assert.ok(record && !audio[id],id);
  const wav = fs.readFileSync(path.join(dir,id.replaceAll(':','-')+'.wav'));
  assert.equal(wav.toString('ascii',0,4),'RIFF');
  assert.equal(wav.toString('ascii',8,16),'WAVEfmt ');
  assert.equal(wav.readUInt16LE(20),1);
  assert.equal(wav.readUInt16LE(22),1);
  assert.equal(wav.readUInt32LE(24),report.rate);
  assert.equal(wav.readUInt16LE(34),16);
  assert.equal(wav.readUInt32LE(40),wav.length-44);
  assert.equal(wav.length-44,report.rate*(full ? 1.6 : .8)*2);
  assert.equal(sha(wav.subarray(44)),record.sha256,id);
  audio[id] = wav.toString('base64');
}
function bank(key,title,items,phases,resolve,closest){
  const voices = items.map(([id,label])=>{
    const files = {};
    for(const phase of phases){
      const cue = resolve(id,phase);
      load(cue);
      files[phase] = cue;
    }
    return {id:String(id),label,files};
  });
  banks[key] = {title,voices,phases};
  if(closest){
    const [a,b,p] = closest.phasePair;
    picks.push([key,...closest.pair,phases[0],title+' · 分段均值']);
    picks.push([key,a,b,p,title+' · '+names[p]]);
  }
}
const triple = ['charge','release','hit'];
const foes = foeStats.map(f=>[f.id,f.name]);
const bosses = foeStats.filter(f=>f.rank).map(f=>[f.id,f.name]);
bank('plant','植物',seeds.map(s=>[s.id,s.name+' · '+s.signature.name]),['full',...triple],
  (i,p)=>'plant:'+i+':'+p,report.groups.plant.closest);
bank('foe','僵灵',foes,triple,(i,p)=>'foe:'+i+':'+p,report.groups.foe.closest);
bank('bite','啃咬',foes,['charge','hit'],(i,p)=>'bite:'+i+':'+p,report.groups.bite.closest);
for(const [spell,label] of Object.entries(spells)){
  bank(spell,'首领 · '+label,bosses,triple,(i,p)=>'boss:'+spell+':'+p+':'+i,report.groups.boss.bySpell[spell]);
}
bank('base','首领 · 通用底音',Object.entries(spells),triple,(i,p)=>'boss:'+i+':'+p);
for(const [id,closest] of Object.entries(report.groups.boss.byBoss)){
  const title = foeStats[id].name;
  // Reuse the four actor-specific recordings already loaded above.
  const key = 'actor'+id;
  banks[key] = {title:'同一首领 · '+title,phases:triple,voices:Object.entries(spells).map(([spell,label])=>({
    id:spell,label,files:banks[spell].voices.find(v=>v.id===id).files
  }))};
  const [a,b,p] = closest.phasePair;
  picks.push([key,a,b,p,title+' · '+names[p]]);
}
assert.equal(Object.keys(audio).length,734);
const data = JSON.stringify({banks,names,picks,audio}).replaceAll('<','\\u003c');
const page = fs.readFileSync(path.join(__dirname,'rc350_listen.html'),'utf8')
  .replaceAll('@@VERSION@@',version).replace('@@DATA@@',()=>data);
fs.mkdirSync(output,{recursive:true});
fs.writeFileSync(path.join(output,'index.html'),page);
const summary = {entry:report.entry,source:report.audio,page:sha(page),version,
  samples:Object.keys(audio).length,presets:picks.length,groups:Object.keys(banks).length};
fs.writeFileSync(path.join(output,'manifest.json'),JSON.stringify(summary,null,2)+'\n');
console.log(summary);
