// Keep the unmodified entry, deterministic-clock derivative, logs and PNGs separate.
// node qa/rc-arena-ui.cjs <release.html> <new-directory>
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process'),{createHash}=require('node:crypto');
const root=path.resolve(__dirname,'..'),file=path.resolve(process.argv[2]),out=path.resolve(process.argv[3]);
const local=path.join(root,'.build/webkit-check');
const hash=f=>createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const tests=path.join(root,'tests/people-ui.cjs');
const pageHash=hash(file),testHash=hash(tests);
fs.mkdirSync(out);
for(const engine of ['chromium','webkit']){
  const env={...process.env,ARENA_TEST_DIR:out,NODE_PATH:path.join(local,'node_modules'),
    PLAYWRIGHT_BROWSERS_PATH:path.join(local,'browsers')};
  const result=spawnSync(process.execPath,[tests,engine,file],{cwd:root,env,encoding:'utf8',
    timeout:300000,windowsHide:true});
  if(result.error)throw result.error;
  const log=engine+'.log';
  fs.writeFileSync(path.join(out,log),result.stdout+result.stderr,{flag:'wx'});
  console.log(engine,result.status,result.stdout.trim().split('\n').slice(-2),result.stderr.slice(0,350));
  assert.equal(hash(file),pageHash);
  assert.equal(hash(tests),testHash);
  assert.equal(result.status,0);
  assert.match(result.stdout,/^errors \[\]$/m);
  const dir='screens/'+engine+'/';
  const files=[engine+'-play.html',log,...fs.readdirSync(path.join(out,dir)).map(f=>dir+f)];
  const raw={engine,pageHash,testHash,script:hash(__filename),status:result.status,
    files:Object.fromEntries(files.map(f=>[f,hash(path.join(out,f))]))};
  fs.writeFileSync(path.join(out,engine+'.json'),JSON.stringify(raw,null,2)+'\n',{flag:'wx'});
}
