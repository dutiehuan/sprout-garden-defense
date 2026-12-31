// NODE_PATH=.build/webkit-check/node_modules node qa/rc350_listen.test.cjs [output-directory]
'use strict';
const path = require('node:path');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright');
async function run(){
  const dir=path.resolve(process.argv[2] || path.join(__dirname,'../.build/rc350/listen'));
  const browser=await chromium.launch({channel:'msedge'});
  try {
    const page=await browser.newPage({viewport:{width:320,height:640},offline:true});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())});
    await page.goto(pathToFileURL(path.join(dir,'index.html')).href,{timeout:90000});
    const result=await page.evaluate(()=>{
      const files=new Set();
      const change=(id,value)=>{
        el(id).value=value;
        el(id).dispatchEvent(new Event('change'));
      };
      for(const key of Object.keys(banks)){
        change('bank',key);
        if(left.value===right.value)throw Error('same voice');
        for(const item of banks[key].voices){
          change('left',item.id);
          if(left.value===right.value)throw Error('selection collision');
          for(const part of banks[key].phases){
            change('phase',part);
            const id=item.files[phase.value];
            if(!audio[id])throw Error('missing audio '+id);
            files.add(id);
          }
        }
      }
      picks.forEach((pick,i)=>{
        change('preset',String(i));
        if([bank,left,right,phase].some((control,j)=>control.value!==pick[j]))throw Error('bad preset '+i);
        if(document.documentElement.scrollWidth>innerWidth)throw Error('horizontal overflow');
      });
      change('preset','0');
      return {samples:files.size,presets:picks.length,groups:Object.keys(banks).length};
    });
    assert.deepEqual(result,{samples:734,presets:34,groups:28});
    for(const i of [0,3,4,8,19]){
      await page.selectOption('#preset',String(i));
      for(const [k,id] of ['a','b','x'].entries()){
        await page.click('#'+id);
        await page.waitForFunction(k=>heard.has(k),k,{timeout:10000});
        assert.ok(await page.evaluate(k=>{
          const voice=banks[bank.value].voices.find(v=>v.id===[left.value,right.value][k===2?answer:k]);
          return player.currentSrc==='data:audio/wav;base64,'+audio[voice.files[phase.value]];
        },k));
      }
      const first=await page.evaluate(()=>answer===0);
      await page.click(first?'#chooseA':'#chooseB');
      assert.ok(await page.isDisabled('#chooseA'));
    }
    assert.deepEqual(await page.evaluate(()=>[correct,total]),[5,5]);
    await page.click('#next');
    await page.click('#a');
    await page.waitForFunction(()=>heard.has(0));
    await page.evaluate(()=>window.dispatchEvent(new Event('pagehide')));
    assert.ok(await page.evaluate(()=>player.paused&&!player.hasAttribute('src')));
    await page.click('#reset');
    assert.deepEqual(await page.evaluate(()=>[correct,total]),[0,0]);
    assert.deepEqual(errors,[]);
    const report={...result,browser:browser.version(),trials:5,errors,passed:true};
    fs.writeFileSync(path.join(dir,'test.json'),JSON.stringify(report,null,2)+'\n');
    console.log(report);
  }finally{await browser.close()}
}
run().catch(e=>{console.error(e.message);process.exitCode=1});
