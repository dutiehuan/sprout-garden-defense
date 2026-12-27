const fs=require('node:fs'), path=require('node:path'),vm=require('node:vm');
const src=name=>fs.readFileSync(path.join(__dirname,'..','src',name),'utf8').replaceAll('\r\n','\n');
const js=['canvas','roster','levels','sprites','abilities','units','battle','study','questions','profile','hud','panels','world','collection','school','quiz','bank','skill-panel','menu','game'].map(k=>src(k+'.js')).join('\n');
new vm.Script(`'use strict';(()=>{\n${js}\n})();`);
if(/<\/script/i.test(js))throw new Error('Invalid script content');
const html=src('index.html').replace('/*CSS*/',()=>src('theme.css')+'\n'+src('adventure.css')+'\n'+src('world.css')).replace('/*JS*/',()=>js);
fs.writeFileSync(path.join(__dirname,'..','萌芽保卫战.html'),html);
console.log('单文件 HTML 已构建',Buffer.byteLength(html),'bytes');
