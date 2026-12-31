'use strict';
// Use the integrated page directly. Keep the legacy preview only for standalone probes.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const base=path.resolve(__dirname,'..');
const releaseHash='98285b4f94fc5437afca6ffd6ea0b4d0408e4ac7394e150001f5b4ab3f96d16a';
// Once the integrator has rebuilt the main page, keep comparing against
// the original, byte-verified 3.6.0 control instead of the page under test.
function baselineHtml(){
  const source=process.env.ARENA_MOTION_BASELINE;
  const options=source?[source]:[path.join(base,'萌芽保卫战.html'),path.join(base,'.build/integration360/independent.html')];
  for(const file of options){
    if(!fs.existsSync(file))continue;
    const data=fs.readFileSync(file);
    if(createHash('sha256').update(data).digest('hex')===releaseHash)return data.toString('utf8');
  }
  throw Error('Set ARENA_MOTION_BASELINE to a verified 3.6.0 HTML copy');
}
function replaceOnce(html,from,to){
  const n=html.indexOf(from);
  assert.ok(n>=0&&n===html.lastIndexOf(from),'Missing or ambiguous integration point: '+from);
  return html.slice(0,n)+to+html.slice(n+from.length);
}
function candidateHtml(){
  let html=fs.readFileSync(path.join(base,'萌芽保卫战.html'),'utf8').replaceAll('\r\n','\n');
  if(html.includes('function peoplePlantMotion('))return html;
  assert.notEqual(process.env.ARENA_MOTION_REQUIRE_INTEGRATED,'1','Plant motion missing from built game');
  const moduleText=fs.readFileSync(path.join(base,'src/people-plant-motion.js'),'utf8');
  const start='function peopleEffects(root,zones){';
  html=replaceOnce(html,start,moduleText+'\n'+start);
  html=replaceOnce(html,'const fx=peopleEffects(root,zones);','const fx=peoplePlantMotion(root,peopleEffects(root,zones));');
  html=replaceOnce(html,"engine.define('arena',poseBoss,fx.paint)","engine.define('arena',poseBoss,fx.paint,...fx.nodes)");
  html=replaceOnce(html,'fx.step(dt);','fx.step(dt,events);');
  html=replaceOnce(html,'{large:!!shot.skill}', '{large:!!shot.skill,windup:shot.windup||0}');
  html=replaceOnce(html,'if(t>=.64){bolt(s,(t-.64)/.36);return}',
    'if(s.launched){bolt(s,Math.max(0,t-.64)/.36);return}');
  return replaceOnce(html,"if(s.kind==='bolt')bolt(s,t);",`if(s.kind==='bolt'){
    const wait=s.windup||0;
    if(s.age+1e-9>=wait)bolt(s,Math.max(0,s.age-wait)/(s.duration-wait));
  }`);
}
const outputDir=path.join(require('./integration-dir.cjs'),'arena-motion');
module.exports={baselineHtml,candidateHtml,replaceOnce,outputDir};
