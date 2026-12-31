// Effects track DOM anchors during rotation. Canvas never participates in hit testing.
function peopleEffects(root,zones){
  const canvas=root.querySelector('.pd-effects'),ctx=canvas.getContext('2d');
  // Animate the inner artwork, leaving the parent's breathing/attack transform intact.
  const body=root.querySelector('.pa-body');
  const heart=root.querySelector('.people-boss-monster .pa-pulse');
  const stage=root.querySelector('.people-boss-stage');
  const warning=root.querySelector('.pd-warning');
  const plants=[...root.querySelectorAll('.pa-plant')];
  const scenery=peopleScenery(root.querySelector('.pa-meadow'));
  const colorFor=i=>plants[i].dataset.color;
  const lightCanvas=root.querySelector('.pa-lights');
  const voices={cherrybomb:4,snowpea:2,sunflower:0,peashooter:1};
  const plantSound=(i,phase)=>sound('plant:'+(plants[i].dataset.seed??voices[plants[i].dataset.art])+':'+phase);
  const bossSound=(skill,phase)=>sound('boss:'+skill.id+':'+phase+':'+(root.dataset?.bossId||0));
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  let w,h,unit,center,ports,hud,arena,panels,warningBox,rows,shots=[],dirty=false;
  const recoilDuration=.3;
  let recoil;
  const tau=2*Math.PI;
  function resize(){
    const dpr=Math.min(2,window.devicePixelRatio||1);
    w=canvas.clientWidth;h=canvas.clientHeight;
    const width=Math.round(w*dpr),height=Math.round(h*dpr);
    if(canvas.width!==width)canvas.width=width;
    if(canvas.height!==height)canvas.height=height;
    ctx.setTransform(dpr,0,0,dpr,0,0);
    unit=Math.min(2,Math.max(.73,Math.min(w,h)/415));
    const r=stage.getBoundingClientRect();
    center={x:r.left+r.width/2,y:r.top+r.height*.64};
    hud=root.querySelector('.pd-hud').getBoundingClientRect();
    arena=root.querySelector('.people-boss-zone').getBoundingClientRect();
    scenery(arena,r,Math.min(3,window.devicePixelRatio||1));
    if(lightCanvas){
      const hh=Math.ceil(arena.height*dpr);
      if(lightCanvas.width!==width)lightCanvas.width=width;
      if(lightCanvas.height!==hh)lightCanvas.height=hh;
      lightCanvas.style.clipPath='inset('+Math.ceil(hud.bottom)+'px 0 0)';
    }
    warningBox=warning.textContent?warning.getBoundingClientRect():null;
    panels=zones.map(zone=>zone.getBoundingClientRect());
    // Every seat has a physical plant on the lawn, regardless of how its
    // answer card wraps. Symmetrical bends keep simultaneous shots ordered.
    const bend=Math.min(40*unit,w*.06)/(plants.length-1);
    ports=plants.map((plant,i)=>{
      const b=plant.getBoundingClientRect();
      return {x:b.left+b.width*.5,y:b.top+b.height*.5,bend:(2*i+1-plants.length)*bend};
    });

    // Each number can move through its whole row without crossing an earlier/later hit.
    const floor=arena.bottom-2,room=Math.max(1,floor-hud.bottom-2);
    const large=Math.min(29*unit,room*.24),small=Math.min(17*unit,room*.17);
    const outline=Math.min(4*unit,room*.07);
    const line=small*1.3+outline,title=large*1.3+outline;
    const rise=reduced?0:Math.max(0,Math.min(18*unit,(room-title-2*line)/3));
    // A three-seat volley has a centre label directly in front of the boss.
    // Keep it on the plinth while it rises, clear of the moving face.
    const hitLine=plants.length===3?r.bottom+rise*.5:center.y;
    rows={
      boss:{size:large,y:Math.min(Math.max(hitLine,hud.bottom+rise+title/2+2),floor-2*(line+rise)-title/2),rise,outline},
      hurt:{size:small,y:floor-1.5*line-rise,rise,outline},
      heal:{size:small,y:floor-line*.5,rise,outline}
    };
    // ResizeObserver runs after animation callbacks. Restore live shots at
    // their new anchors before paint, even on the zero-time resume frame.
    paint();
  }
  function add(kind,duration,player,color,extra={}){
    const effect={kind,duration,player,color,age:0,...extra};
    engine.emit(shots,effect);
    return effect;
  }
  function number(player,text,color,lane,age=0){
    shots=shots.filter(s=>s.kind!=='number'||s.player!==player||s.lane!==lane);
    add('number',.86,player,color,{text,lane,age});
  }
  function healing(player,heal,age){
    if(!heal?.healed)return;
    number(player,(heal.capRaised?'上限 +':'+')+heal.healed,'#a6ffb3','heal',age);
  }
  function fire(player,shot,heal){
    add('bolt',shot.duration,player,shot.skill?.color||shot.color||colorFor(player),{large:!!shot.skill,windup:shot.windup||0});
    healing(player,heal,0);
  }
  function interrupt(caster){
    shots=shots.filter(s=>s.kind!=='channel'||s.caster!==caster);
  }
  function channel(caster,plant,duration=PeopleDefenseBattle.channelTime){
    interrupt(caster);
    plantSound(plant,'charge');
    add('channel',duration,plant,colorFor(plant),{caster,large:true});
  }
  // Seek the recoil before the canvas measures the moving crystal.
  function syncRecoil(){
    const {animation,hit}=recoil;
    if(hit.age+1e-9>=recoilDuration){
      animation.cancel();
      recoil=null;
    }else engine.seek(animation,hit.age);
  }
  function recoilOnHit(hit){
    recoil?.animation.cancel();
    const red='brightness(.8) sepia(1) saturate(13) hue-rotate(-42deg) drop-shadow(0 0 7px #ff3455)';
    const shake=x=>reduced?'none':'translateX('+x+'%)';
    const animation=engine.animate(body,[
      {transform:shake(0),filter:'brightness(2.2)'},
      {transform:shake(-5),filter:red},
      {transform:shake(4),filter:red},
      {transform:shake(-2),filter:'drop-shadow(0 0 12px #ff3455)'},
      {transform:shake(0),filter:'none'}
    ],{duration:recoilDuration*1000,easing:'ease-out'});
    recoil={animation,hit};
    syncRecoil();
  }
  function react(e,elapsed=0){
    const i=e.player,color=e.skill?.color||e.color||colorFor(i);
    if(e.heal)healing(e.heal.player??e.plant??i,e.heal,elapsed);
    for(const caster of e.interrupted||[])interrupt(caster);
    if(e.kind==='windup'){
      warningBox=warning.getBoundingClientRect();
      add('charge',e.duration,0,color,{targets:e.targets,type:e.skill.id,age:elapsed});
      bossSound(e.skill,'charge');
    }else if(e.kind==='launch'){
      warningBox=null;
      for(const target of e.targets)add('bolt',e.duration,target,color,{down:true,large:e.skill.id!=='orb',type:e.skill.id,age:elapsed});
      bossSound(e.skill,'release');
    }else if(e.kind==='hit'&&e.damage){
      const hit=add('burst',.48,i,color,{age:elapsed});
      // Simultaneous hits share the light budget but retain their own colour,
      // damage numbers and impact age. Do not whiten the whole boss four times.
      if(recoil&&Math.abs(recoil.hit.age-elapsed)<1e-9){
        hit.volley=recoil.hit.volley;
        hit.index=hit.volley.count++;
      }else{
        hit.volley={count:1};hit.index=0;
      }
      number(i,'−'+e.damage,colorFor(i),'boss',elapsed);
      // Share a recoil only at the same impact time. A late frame can also
      // contain a second volley that must restart the animation.
      if(!recoil||recoil.hit.age!==elapsed)recoilOnHit(hit);
      if(e.skill&&e.skill.id!=='garden'&&!shots.some(s=>s.kind===e.skill.id&&s.age-elapsed<.15))add(e.skill.id,.83,i,color,{age:elapsed});
      if(e.skill?.id==='garden')plantSound(e.plant,'hit');
      else sound(e.skill?.id==='nova'?'nova':e.skill?.id==='thunder'?'thunder':'hit');
    }else if(e.kind==='hurt'){
      const hit=add('burst',.46,i,color,{down:true,type:e.skill?.id,age:elapsed});
      number(i,'−'+e.damage,'#ff8892','hurt',elapsed);
      // Tie the panel flash to the same burst, including when a slow frame
      // crosses impact or the viewport changes with the battle paused.
      hit.flash=engine.animate(zones[i],[{boxShadow:'inset 0 0 48px #ff273d, 0 0 12px #ff784e'},{boxShadow:'none'}],
        {duration:hit.duration*1000,easing:'ease-out'},elapsed);
      if(e.skill)bossSound(e.skill,'hit');
    }
  }
  function cancelAttacks(){
    // The battle discards queued hits at victory or defeat. Keep resolved
    // bursts, combo finishes and numbers for the brief ranking transition.
    shots=shots.filter(s=>!['charge','bolt','channel'].includes(s.kind));
    warningBox=null;
  }
  function step(dt){
    if(!shots.length)return;
    // Trigger at the flight boundary in simulation time, never queue a future
    // Web Audio event that could replay after a pause, cancellation or mute.
    for(const s of shots)if(s.kind==='channel'&&!s.launched&&s.age+dt+1e-9>=s.duration*.64){
      s.launched=true;
      plantSound(s.player,'release');
    }
    engine.stepParticles(shots,dt,true);
    if(recoil)syncRecoil();
  }
  function circle(x,y,r,fill){
    ctx.fillStyle=fill;ctx.beginPath();ctx.arc(x,y,r,0,tau);ctx.fill();
  }
  function glow(x,y,r,color){
    const fill=ctx.createRadialGradient(x,y,0,x,y,r);
    fill.addColorStop(0,'#fff');fill.addColorStop(.28,color);fill.addColorStop(1,color+'00');
    circle(x,y,r,fill);
  }
  function ring(x,y,r,color,width){
    ctx.strokeStyle=color;ctx.lineWidth=width;ctx.beginPath();ctx.arc(x,y,r,0,tau);ctx.stroke();
  }
  function bolt(s,t){
    const port=ports[s.player],r=unit*(s.large?12:8);
    const path=time=>{
      const u=s.down?1-time:time;
      const art=plants[s.player].dataset.art;
      const lift=s.kind==='channel'&&art==='cherrybomb'?.65:s.type==='meteor'?.48:0;
      const y=port.y+(center.y-port.y)*(u+lift*u*(1-u));
      const curve=port.bend*Math.sin(Math.PI*u);
      return [port.x+(center.x-port.x)*u+curve,y];
    };
    // A tapered luminous filament links the projectile to the firing lane.
    if(!reduced){
      ctx.lineJoin=ctx.lineCap='round';
      ctx.beginPath();
      for(let j=0;j<=18;j++){
        const [x,y]=path(t*(j/18));
        ctx.lineTo(x,y);
      }
      ctx.globalAlpha=.38;ctx.strokeStyle=s.color;ctx.lineWidth=r*.54;ctx.stroke();
      ctx.globalAlpha=.8;ctx.strokeStyle='#fff7ce';ctx.lineWidth=unit*1.25;ctx.stroke();
    }
    const tail=reduced?5:19;
    for(let k=tail;k>=0;k--){
      const u=t-k*.019;
      if(u<0)continue;
      const [x,y]=path(u);
      const fade=1-k/(tail+1);
      ctx.globalAlpha=fade*.5;
      circle(x,y,r*fade*1.6,s.color);
      ctx.globalAlpha=fade;
      circle(x,y,r*fade,s.color);
      circle(x,y,r*fade*.47,'#fffae9');
      if(!reduced&&k%3===0)star(x+Math.sin(71*u)*r*1.85,y+Math.cos(44*u)*r,r*.5*fade,'#fff');
    }
    const [x,y]=path(t);
    glow(x,y,r*2.6,s.color);
    circle(x,y,r*.68,'#fffdea');
    ring(x,y,r*1.1,s.color,1.6*unit);
    if(!s.down){
      ctx.translate(x,y);
      const art=plants[s.player].dataset.art;
      ctx.rotate(Math.atan2(center.y-port.y,center.x-port.x));
      if(art==='cherrybomb'){
        circle(-r*.34,-r*.39,r*.62,'#ff367a');circle(0,r*.35,r*.69,'#ff759a');
        circle(-r*.21,-r*.48,r*.21,'white');
      }else if(art==='sunflower'){
        for(let j=0;j<8;j++){ctx.rotate(tau/8);circle(0,r*.91,r*.32,'#ffdb42')}
        circle(0,0,r*.61,'#fffde4');
      }else if(art==='snowpea'){
        ctx.beginPath();ctx.moveTo(-r,0);ctx.lineTo(0,-r*.65);ctx.lineTo(1.75*r,0);
        ctx.lineTo(0,r*.65);ctx.closePath();ctx.fillStyle='#f1ffff';ctx.fill();
        ctx.strokeStyle='#48caff';ctx.lineWidth=unit*2;ctx.stroke();
      }else{
        circle(0,0,r*.87,'#96f742');circle(.24*r,-r*.29,r*.34,'white');
      }
    }else if(s.type==='frost'){
      ctx.translate(x,y);ctx.rotate(t*3);
      ctx.fillStyle='#efffff';
      for(let k=0;k<6;k++){
        ctx.rotate(tau/6);ctx.fillRect(-r*.13,0,r*.26,r*1.64);
      }
    }else if(s.type==='shadow'){
      circle(x,y,r*.84,'#30114d');ring(x,y,r*1.28,'#ffd0ff',2*unit);
    }else if(s.type==='meteor'){
      ring(x,y,r,'#ff5328',4*unit);circle(x,y,r*.52,'#ffe772');
    }
  }
  function star(x,y,r,color){
    ctx.beginPath();
    for(let i=0;i<8;i++){
      const a=tau*i/8,l=i%2?r*.29:r;
      ctx.lineTo(x+Math.cos(a)*l,y+Math.sin(a)*l);
    }
    ctx.fillStyle=color;ctx.fill();
  }
  function channelGlow(s,t){
    const {x,y}=ports[s.player];
    if(s.launched){bolt(s,Math.max(0,t-.64)/.36);return}
    const u=t/.64,r=unit*(20+14*u);
    glow(x,y,r*1.7,s.color);
    ring(x,y,r,s.color,unit*2);
    ctx.beginPath();ctx.arc(x,y,r,-tau/4,tau*(u-.25));
    ctx.strokeStyle='#fffbc4';ctx.lineWidth=unit*3;ctx.stroke();
    if(!reduced)for(let i=0;i<12;i++){
      const a=i*tau/12+u*2,d=r*(1.6-u);
      star(x+Math.cos(a)*d,y+Math.sin(a)*d,unit*(3+i%4),i%2?'#fff':s.color);
    }
  }
  function burst(s,t){
    const {x,y}=s.down?ports[s.player]:center;
    const count=s.volley?.count||1;
    ctx.globalAlpha=(1-t)/count;
    glow(x,y,(42+t*36)*unit,s.color);
    if(reduced)return;
    star(x,y,unit*43*(1-t),'#fffcdd');
    ring(x,y,(8+Math.sqrt(t)*64)*unit,s.color,4*unit*(1-t));
    ctx.globalAlpha=1-t;
    if(s.down)sigil(s.type,x,y,unit*(13+28*t),s.color,t);
    for(let k=s.index||0;k<18;k+=count){
      const a=tau*k/18,dist=(22+Math.sqrt(t)*(38+29*(k%3)))*unit;
      ctx.save();ctx.translate(x+Math.cos(a)*dist,y+Math.sin(a)*dist);ctx.rotate(a);
      ctx.fillStyle=k%2?s.color:'#fff7bd';
      ctx.fillRect(0,0,(14-10*t)*unit,3*unit);ctx.restore();
    }
  }
  // Four silhouettes remain readable at reduced motion. Range is confined
  // to the threatened plant, and progress closes toward its hit point.
  function sigil(type,x,y,r,color,t){
    ctx.save();ctx.translate(x,y);
    if(!reduced)ctx.rotate((type==='shadow'?-1:1)*t*.9);
    ctx.lineCap='round';ctx.lineWidth=2*unit;ctx.strokeStyle=color;
    const count=type==='frost'?6:type==='shadow'?3:4;
    for(let i=0;i<count;i++){
      ctx.rotate(tau/count);ctx.beginPath();
      if(type==='meteor'){
        ctx.moveTo(-r*.25,-r*1.3);ctx.lineTo(0,-r*.91);ctx.lineTo(r*.25,-r*1.3);
      }else if(type==='frost'){
        ctx.moveTo(0,-r*.68);ctx.lineTo(0,-r*1.36);
        ctx.moveTo(-r*.18,-r*1.21);ctx.lineTo(0,-r);ctx.lineTo(r*.18,-r*1.21);
      }else if(type==='shadow'){
        ctx.moveTo(-.74*r,-.58*r);ctx.quadraticCurveTo(r*.39,-r*1.68,r*.87,-.49*r);
        ctx.quadraticCurveTo(.23*r,-1.23*r,-.74*r,-.58*r);
      }else{
        ctx.arc(0,0,r,0,tau*.16);ctx.moveTo(r*.78,0);ctx.lineTo(r*1.19,0);
      }
      ctx.stroke();
    }
    ctx.restore();
  }
  function lights({layer,scatter,flash},now){
    if(!ports||reduced)return;
    layer.scale.set(lightCanvas.width/w,lightCanvas.height/arena.height);
    const height=arena.height-hud.bottom;
    for(let j=0;j<24;j++){
      const phase=j*7.11+now*(.61+j%3*.17);
      scatter(w*((j*37%97+1)/99)+Math.cos(phase)*5,
        hud.bottom+height*(.14+.72*((j*19)%29)/29)+Math.sin(phase)*5,
        unit*(1.2+j%3*.45),phase,0xffea83,.42+.36*Math.cos(phase));
    }
    for(const s of shots){
      if(s.kind!=='burst'&&s.kind!=='channel'&&s.kind!=='charge')continue;
      const t=s.age/s.duration;
      const source=s.down||s.kind==='channel'?ports[s.player]:center;
      if(s.kind==='burst'){
        if(!s.index)flash(source.x,source.y,unit*72,s.color,t);
      }
      else if(s.kind==='channel'&&s.launched)flash(source.x,source.y,unit*46,s.color,(t-.64)/.36);
      else{
        for(let j=0;j<12;j++){
          const a=j*tau/12+4*t,d=unit*(20+(1-t)*24+(j%3)*4);
          scatter(source.x+d*Math.cos(a),source.y+d*Math.sin(a),unit*(2+j%2),a,s.color,.9);
        }
      }
    }
  }
  function ultimate(s,t){
    const {x,y}=center;
    ctx.globalAlpha=Math.sin(t*Math.PI)*.58;
    const light=ctx.createRadialGradient(x,y,0,x,y,Math.max(w,h)*.86);
    light.addColorStop(0,s.color+'00');light.addColorStop(1,s.color+'99');
    ctx.fillStyle=light;ctx.fillRect(0,0,w,h);
    const radius=Math.hypot(w/2,h-y);
    ring(x,y,radius*t,s.color,6*unit*(1-t));
    ctx.globalAlpha=(1-t)*.85;
    if(s.kind==='nova'){
      for(let k=0;k<32;k++){
        const a=tau*k/32+t*.23,dist=radius*(.15+t)*(.55+(k%5)*.105);
        ctx.save();ctx.translate(x,y);ctx.rotate(a);
        ctx.fillStyle=k%2?s.color:'#fffae4';
        ctx.beginPath();ctx.moveTo(dist*.65,0);ctx.lineTo(dist,4*unit);
        ctx.lineTo(dist+24*unit,0);ctx.lineTo(dist,-4*unit);ctx.fill();ctx.restore();
      }
    }else{
      ctx.lineJoin='round';ctx.shadowColor=s.color;ctx.shadowBlur=10;
      for(let k=0;k<8;k++){
        ctx.beginPath();ctx.moveTo(x,y);
        for(let j=1;j<=10;j++){
          const dx=(k%4)/3*w-x,dy=k<4?-y:h-y;
          ctx.lineTo(x+dx*j/10+Math.sin(9*k+47*j+Math.floor(t*9))*24*unit,y+dy*j/10);
        }
        ctx.strokeStyle=s.color;ctx.lineWidth=6*unit;ctx.stroke();
        ctx.strokeStyle='#fff';ctx.lineWidth=2*unit;ctx.stroke();
      }
    }
  }
  function label(s,t){
    const {size,y,rise,outline}=rows[s.lane];
    const half=(size*1.3+outline)/2;
    const avoid=warningBox&&y+half>=warningBox.top&&y-rise-half<=warningBox.bottom;
    const low=Math.min(...panels.map(b=>b.left)),high=Math.max(...panels.map(b=>b.right));
    const left=Math.max(low,avoid?warningBox.right+3:0);
    const width=high-left;
    const lane=(s.lane==='boss'?Math.min(width,panels.length*145*unit):width)/panels.length;
    const i=s.player;
    const column=i-(panels.length-1)*.5;
    const text=panels.length>2?'P'+(i+1)+' '+s.text:s.text;
    ctx.font='900 '+size+'px "Microsoft YaHei",sans-serif';
    ctx.textAlign='center';ctx.textBaseline='middle';ctx.lineJoin='round';
    ctx.globalAlpha=Math.min(1,(1-t)*3);
    const args=[text,left+width*.5+lane*column,y-Math.sin(t*Math.PI/2)*rise,Math.max(1,lane-8*unit)];
    ctx.strokeStyle='#14091f';ctx.lineWidth=outline;ctx.strokeText(...args);
    if(s.lane==='boss'){
      ctx.strokeStyle='#482029';ctx.lineWidth=outline*.62;ctx.strokeText(...args);
      ctx.shadowColor=s.color;ctx.shadowBlur=unit*3;
    }
    ctx.fillStyle=s.color;ctx.fillText(...args);
  }
  function paint(){
    if(!shots.length&&!dirty)return;
    ctx.clearRect(0,0,w,h);dirty=!!shots.length;
    // The stage stays centered while the artwork moves. Read its crystal once
    // for the whole volley, skipping frames that only show floating numbers.
    if(shots.some(s=>s.kind!=='number')){
      const r=heart.getBoundingClientRect();
      center.x=r.left+r.width/2;
      center.y=r.top+r.height/2;
    }
    for(const s of shots){
      if(s.kind==='number')continue;
      const t=s.age/s.duration;
      ctx.save();
      if(s.kind==='bolt'){
        const wait=s.windup||0;
        if(s.age+1e-9>=wait)bolt(s,Math.max(0,s.age-wait)/(s.duration-wait));
      }
      else if(s.kind==='channel')channelGlow(s,t);
      else if(s.kind==='charge'){
        glow(center.x,center.y,(8+25*t)*unit,s.color);
        sigil(s.type,center.x,center.y,(17+15*t)*unit,s.color,t);
        for(const i of s.targets){
          const {x,y}=ports[i],r=(26-12*t)*unit;
          ring(x,y,r,s.color,2*unit);
          sigil(s.type,x,y,r,'#fff4cb',t);
        }
      }
      else if(s.kind==='burst')burst(s,t);
      else if(!reduced)ultimate(s,t);
      ctx.restore();
    }
    // Clip explosions at the lawn edge so answers remain legible throughout.
    ctx.save();
    ctx.globalCompositeOperation='destination-out';
    ctx.fillStyle='#000';
    ctx.fillRect(0,arena.bottom,w,h-arena.bottom);
    ctx.fillRect(0,0,w,hud.bottom);
    if(warningBox)ctx.fillRect(warningBox.left,warningBox.top,warningBox.width,warningBox.height);
    ctx.restore();
    for(const s of shots)if(s.kind==='number'){
      ctx.save();label(s,s.age/s.duration);ctx.restore();
    }
  }
  return {resize,step,paint,lights,fire,channel,interrupt,react,cancelAttacks};
}
