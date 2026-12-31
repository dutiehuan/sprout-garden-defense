const fs=require('node:fs'), path=require('node:path'),vm=require('node:vm');
const src=name=>fs.readFileSync(path.join(__dirname,'..','src',name),'utf8').replaceAll('\r\n','\n');
function bundleModule(name){
 const code=src(name+'.js');
 // Preserve the exact audio source for offline mix verification. Skip modules
 // with template strings, continued lines or block comments. Keep line numbers.
 if(name==='audio'||name==='foe-skill-sound'||/[`]|\\\n|\/\*/.test(code))return code;
 return code.replace(/^[ \t]*(?:\/\/[^\n]*)?/gm,'');
}
const js=['engine','canvas','foe-skill-sound','audio','roster','levels','sprites','abilities','units','foe-skill-fx','foe-skill-performance','battle',
 'question-bank-cn','question-bank-math','question-bank-en','question-bank-legacy','question-bank-core','study','questions','game-settings-core','game-settings-difficulty','game-settings-rules','game-settings-panel','game-settings-campaign','profile','hud','panels','world','collection','school','quiz','bank','skill-panel','menu','people-battle','people-garden','people-art','people-plant-motion','people-effects','people-screen',
 'plant-pick','plant-pick-motion','plant-pick-panel','plant-pick-duel',
 'arena-dual-model','arena-dual-audio','arena-dual-view','arena-dual-screen',
 'arena-swap-model','arena-swap-field','arena-swap-pick','arena-swap-screen',
 'people-defense-difficulty','people-defense-draft','people-defense-round','people-defense-pick','game'].map(bundleModule).join('\n');
new vm.Script(`'use strict';(()=>{\n${js}\n})();`);
// Offline browser probes attach immediately before the one initial campaign reset.
if(js.split('reset(profile.last,profile.deck);').length!==2)throw Error('Ambiguous game bootstrap');
if(/<\/script/i.test(js))throw new Error('Invalid script content');
// Ship the MIT notice and the pinned browser build offline. The map would
// otherwise make developer tools request a nonexistent file on the device.
const pixi=src('vendor/pixi/pixi.min.js');
if(require('node:crypto').createHash('sha256').update(pixi).digest('hex')!=='f049bd1ae2a586a7eb5c66ade02636149e02215f8c524d7863cdbbc5a17efbe1')
 throw Error('Unexpected PixiJS 8.24.0 browser bundle');
const library='/*!\n'+src('vendor/pixi/LICENSE')+'\n*/\nconst PIXI=(()=>{\n'+pixi.replace(/\/\/# sourceMappingURL=.*$/m,'')+'\nreturn PIXI;\n})();';
if(/<\/script/i.test(library))throw Error('Invalid engine script');
new vm.Script(library);
const html=src('index.html').replace('/*CSS*/',()=>src('theme.css')+'\n'+src('adventure.css')+'\n'+src('world.css')+'\n'+src('people-battle.css')+'\n'+src('people-layout.css')+'\n'+src('boss-picker.css')+'\n'+src('plant-pick.css')+'\n'+src('plant-pick-duel.css')+
 '\n'+src('arena-dual-screen.css')+'\n'+src('arena-swap-pick.css')+'\n'+src('arena-swap-screen.css')+'\n'+src('people-defense-pick.css')+'\n'+src('game-settings-panel.css')+'\n'+src('game-settings-campaign.css')).replace('/*JS*/',()=>js).replace('/*PIXI*/',()=>library);
// Embed each illustration once. No file or network fetch at runtime.
const artRoot=path.join(__dirname,'..','src','art');
const artNames=['bg-garden-day','bg-garden-night','bg-menu','icon-sun','icon-coin','icon-heart','icon-star','logo-sprout',
 ...['sunflower','peashooter','snowpea','wallnut','cherrybomb','repeater','cactus','mushroom'].map(s=>'plant-'+s),
 ...['normal','cone','bucket','flag','runner','giant','dancer','boss'].map(s=>'zombie-'+s)];
const illustrations=artNames.map(name=>{
 const bytes=fs.readFileSync(path.join(artRoot,name+'.webp'));
 if(bytes.toString('ascii',8,12)!=='WEBP')throw Error('Invalid illustration '+name);
 return `<img alt="" data-clay="${name}" src="data:image/webp;base64,${bytes.toString('base64')}">`;
}).join('\n');
const version=require('../package.json').version;
if(!/^\d+\.\d+\.\d+$/.test(version))throw Error('Invalid version');
const page=html.replace('__APP_VERSION__',version).replace('<!--ART-->',()=>illustrations);
const args=process.argv.slice(2);
if(args.length&&(args.length!==2||args[0]!=='--out'||!args[1].endsWith('.html')))throw Error('Usage: node scripts/build.cjs [--out path.html]');
const output=args.length?path.resolve(args[1]):path.join(__dirname,'..','萌芽保卫战.html');
fs.mkdirSync(path.dirname(output),{recursive:true});
fs.writeFileSync(output,page);
console.log('单文件 HTML 已构建',Buffer.byteLength(page),'bytes');
