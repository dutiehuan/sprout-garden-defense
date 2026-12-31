// node tests/arena-motion-compat.cjs [chromium|webkit] [rotation|ui]
// Run the existing touch and rotation suites against a local test fixture.
// The shared files, production page and other lane's test output are untouched.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process'),{createHash}=require('node:crypto');
const {candidateHtml,outputDir}=require('./arena-motion-fixture.cjs');
const root=path.resolve(__dirname,'..'),cache=path.join(root,'.build/webkit-check');
const html=candidateHtml(),hash=createHash('sha256').update(html).digest('hex');
const dir=path.join(outputDir,'compat',hash.slice(0,12));
const source=path.join(dir,'test-input.html'),uiFile=path.join(__dirname,'people-ui.cjs');
const [browser,suite]=process.argv.slice(2);
const kinds=browser?[browser]:['chromium','webkit'];
assert.ok(kinds.every(k=>['chromium','webkit'].includes(k)));
assert.ok(!suite||['rotation','ui'].includes(suite));
fs.mkdirSync(dir,{recursive:true});
fs.writeFileSync(source,html);

// The shared UI test observes the windup and travel directly.
function run(kind,task){
  const env={...process.env,ARENA_TEST_DIR:path.join(dir,'ui'),
    NODE_PATH:[path.join(cache,'node_modules'),process.env.NODE_PATH].filter(Boolean).join(path.delimiter),
    PLAYWRIGHT_BROWSERS_PATH:process.env.PLAYWRIGHT_BROWSERS_PATH||path.join(cache,'browsers')};
  const args=task==='rotation'?[path.join(__dirname,'people-skill-rotation.cjs'),kind,source,path.join(dir,'rotation',kind)]
    :[uiFile,kind,source];
  const reply=spawnSync(process.execPath,args,{env,cwd:root,encoding:'utf8'});
  const output=reply.stdout+reply.stderr;
  fs.writeFileSync(path.join(dir,kind+'-'+task+'.log'),hash+'\n'+output);
  if(reply.error)throw reply.error;
  if(reply.status!==0)throw Error(output.slice(-2200));
  console.log(kind,task,'PASS',output.split('\n').filter(s=>s.startsWith('PASS')).length,'markers',hash.slice(0,12));
}
for(const task of suite?[suite]:['rotation','ui'])for(const kind of kinds)run(kind,task);
