'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const Campaign=require('../src/levels.js');
const {foeStats}=require('../src/roster.js');
const source=['battle','hud'].map(n=>fs.readFileSync(path.resolve(__dirname,'../src/'+n+'.js'),'utf8')).join('\n');
const layouts=[
 {name:'横屏',vertical:false,tall:false,width:1440,height:864,lawn:[340,166,1008,590]},
 {name:'方屏',vertical:true,tall:false,width:1216,height:1230,lawn:[116,458,1008,590]},
 {name:'竖屏',vertical:true,tall:true,width:1216,height:1940,lawn:[116,822,1008,590]}
];
function hud(layout){
 const boxes=[],labels=[],fills=[];
 const api={...layout,game:{...Campaign.plan(50),kills:96},max:Math.max,floor:Math.floor,
  boxes,labels,fills,box:(x,y,w,h,r,fill)=>{boxes.push([x,y,w,h]);fills.push(fill)},line(){},
  label:(text,x,y,size)=>labels.push({text,x,y,size})};
 vm.runInNewContext(source,api);
 return api;
}

test('布阵和开战共用两侧按钮位置，波数栏与操作、卡槽和草坪分别占位',()=>{
 for(const layout of layouts){
  const a=hud(layout),{name,width,height,lawn}=layout;
  const controls=()=>({map:a.navRect('map'),school:a.navRect('school'),atlas:a.sideRect('atlas'),
   change:a.sideRect('change'),ultimate:a.navRect('ultimate')});
  a.game.phase='ready';
  const ready=controls();
  a.game.phase='play';
  assert.deepEqual(controls(),ready,name+'开战后点击区域变化');
  for(const center of [{go:a.mainRect()},{wave:a.waveRect()}]){
   const rects={...ready,...center,shovel:a.shovelRect(),lawn};
   for(let i=0;i<7;i++)rects['card'+i]=a.cardRect(i);
   const entries=Object.entries(rects);
   for(const [i,[key,[x,y,w,h]]] of entries.entries()){
    assert.ok(w>0&&h>0&&x>=0&&y>=0&&x+w<=width&&y+h<=height,name+key+'超出画布');
    for(const [other,[u,v,r,s]] of entries.slice(0,i)){
     const gap=Math.max(x-u-r,u-x-w,y-v-s,v-y-h);
     assert.ok(gap>=6,`${name} ${other} 与 ${key} 间距 ${gap}`);
    }
   }
  }
 }
});

test('底栏悬浮描边与草坪木框和投影保持间距，按钮底部阴影不被裁掉',()=>{
 for(const layout of layouts){
  const a=hud(layout),[,y,,h]=layout.lawn;
  const bottom=y+h+24; // lawn() includes the wooden rim and its shadow.
  const ids=['ultimate','change','go','wave'];
  if(!layout.vertical)ids.push('school','atlas');
  for(const id of ids){
   const [,top,,height]=a.navRect(id);
   const lift=id==='wave'?0:3,stroke=layout.tall?4:2;
   assert.ok(top-lift-stroke>=bottom+3,layout.name+' '+id+' 压住草坪边框');
   assert.ok(top+height+(layout.tall?12:6)<=layout.height-4,layout.name+' '+id+' 阴影越界');
  }
 }
});

test('实际绘制采用波数栏边界，倒计时向上取整，第四波不访问下一波',()=>{
 for(const layout of layouts){
  const a=hud(layout),[x,y,w,h]=a.waveRect();
  for(const [wave,time,countdown] of [[1,.3,'00:43'],[2,59.8,'00:27'],[3,129.1,'00:00'],[4,130,null]]){
   a.game.wave=wave;
   a.game.time=time;
   a.boxes.length=a.labels.length=0;
   a.drawWaveStatus();
   assert.deepEqual(a.boxes[0],[x,y,w,h]);
   assert.deepEqual(a.labels.map(l=>l.text),['击退 96 / 97',countdown?'下一波 '+countdown:'最后一波']);
   for(const [i,l] of a.labels.entries()){
    assert.equal(l.x,x+(i+.5)*w/2);
    assert.ok(l.y-l.size/2>y&&l.y+l.size/2<y+h);
   }
  }
 }
});

test('来袭和末波预警只占右栏，击退数常显，预警最后一秒仍显示倒计时',()=>{
 for(const layout of layouts){
  const a=hud(layout),[x,y,w,h]=a.waveRect();
  a.panel='';
  a.game.phase='play';
  for(const [wave,banner,warning,left,expected] of [
   [2,2,false,43,'第 2 波来袭'],[2,0,false,41,'下一波 00:41'],
   [3,2,false,43,'第 3 波来袭'],[3,0,false,5,'下一波 00:05'],
   [3,3.6,true,4,'末波 00:04'],[3,0,true,.2,'末波 00:01'],[4,0,true,0,'最后一波']
  ]){
   Object.assign(a.game,{wave,banner,warning,time:a.game.times[Math.min(3,wave)]-left});
   a.boxes.length=a.labels.length=0;
   a.waveUI();
   assert.deepEqual(a.boxes,[[x,y,w,h]],layout.name+'来袭横幅不得覆盖草坪或控件');
   assert.deepEqual(a.labels.map(l=>l.text),['击退 96 / 97',expected]);
   assert.deepEqual(a.labels.map(l=>l.x),[x+w*.25,x+w*.75]);
   assert.ok(a.labels.every(l=>l.y===y+h/2));
  }
  for(const [phase,panel] of [['play','pause'],['play','quiz'],['ready','']]){
   a.boxes.length=a.labels.length=0;
   a.game.phase=phase;a.panel=panel;
   a.waveUI();
   assert.equal(a.boxes.length+a.labels.length,0);
  }
 }
});

test('末行爆炸可能越过波次栏，计时、来袭、警告与最后一波的文字底板均不透光',()=>{
 for(const layout of layouts){
  const a=hud(layout);
  for(const [wave,banner,warning] of [[2,0,false],[3,1,false],[3,1,true],[4,0,true]]){
   Object.assign(a.game,{wave,banner,warning,time:0});
   a.drawWaveStatus();
   assert.match(a.fills.at(-1),/^#[0-9a-f]{6}$/i,layout.name+' 波次 '+wave);
  }
 }
});

test('五十关按实际出怪顺序进入来袭、末波预警和最后一波，跨布局保留击退进度',()=>{
 const a=hud(layouts[0]);
 Object.assign(a,{foeStats,panel:'',spawn(){},note(){},sound(){}});
 for(const level of Campaign.levels){
  const plan=Campaign.plan(level.id);
  a.game={...plan,phase:'play',index:0,wave:1,banner:0,warning:false,time:0,charge:0};
  const [start,second,third,last]=plan.times;
  const countdown=seconds=>'下一波 '+a.clockText(seconds);
  for(const [time,wave,expected] of [
   [start,1,countdown(second)],[second-.01,1,countdown(1)],[second,2,'第 2 波来袭'],
   [second+2.1,2,countdown(third-second-2)],[third,3,'第 3 波来袭'],
   [last-4.01,3,countdown(5)],[last-4,3,'末波 00:04'],[last-.15,3,'末波 00:01'],
   [last,4,'最后一波']
  ]){
   const dt=time-a.game.time;
   a.game.time=time;
   a.waveStep(dt);
   assert.equal(a.game.wave,wave);
   a.game.kills=plan.initial.length+a.game.index-1;
   for(const layout of layouts){
    Object.assign(a,layout);
    a.boxes.length=a.labels.length=0;
    a.waveUI();
    const where='第 '+level.id+' 关 '+time+' 秒 '+layout.name;
    assert.deepEqual(a.boxes,[Array.from(a.waveRect())],where);
    assert.deepEqual(a.labels.map(l=>l.text),['击退 '+a.game.kills+' / '+plan.total,expected],where);
   }
  }
 }
});
