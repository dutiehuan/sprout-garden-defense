// The arena engine wraps each function in nodes in its own PIXI.RenderContainer.
// One battle clock drives both pose and effect. No rAF, DOM animation or timeout here.
function peoplePlantTrack(count){
  const seats=Array.from({length:count},()=>({shot:null,hurt:-Infinity}));
  const channels=new Array(count).fill(null);
  let now=0;
  function fire(i,shot){
    // Reserve 270 ms of the existing 380 ms for flight, even on a combo.
    const windup=Math.min(.11,shot.duration*.3);
    seats[i].shot={at:now+windup,windup,combo:shot.skill?.id};
    return {...shot,windup};
  }
  function channel(caster,plant,duration){
    const windup=duration*.64;
    channels[caster]={plant,at:now+windup,windup};
  }
  function interrupt(i){channels[i]=null}
  function cancelAttacks(){
    channels.fill(null);
    for(const seat of seats)seat.shot=null;
  }
  function react(event,elapsed=0){
    for(const i of event.interrupted||[])interrupt(i);
    if(event.kind==='hurt'&&event.damage>0)seats[event.player].hurt=now-elapsed;
  }
  function step(dt,events,stopChannel){
    // The original FX step plays release sounds before the screen dispatches
    // damage. A dropped frame can contain both the death and the release.
    // Suppress only channels that were interrupted before they could launch.
    for(const e of events||[])for(const i of e.interrupted||[]){
      if(channels[i]?.at>=e.at-1e-9){
        interrupt(i);
        stopChannel?.(i);
      }
    }
    now+=dt;
    for(const seat of seats)if(seat.shot&&now>=seat.shot.at+.24)seat.shot=null;
    for(let j=0;j<count;j++)if(channels[j]&&now>=channels[j].at+.28)interrupt(j);
  }
  function pose(i,id,reduced){
    // The leading edge is inclusive, as in peopleEffects.step. Several callers
    // can channel into the same plant, or hit it while its own bolt is in flight.
    const seat=seats[i],shot=seat.shot;
    const charge=s=>now+1e-9<s.at ? .18+.82*(1-(s.at-now)/s.windup) : 0;
    const pulse=(at,life)=>{
      const age=now-at;
      return age< -1e-9||age>=life?0:(1-Math.max(0,age)/life)**2;
    };
    const wind=shot?charge(shot):0,fire=shot?pulse(shot.at,.24):0;
    const combo=shot?.combo,extra=combo==='thunder'?1.3:combo==='nova'?1.15:1;
    let focus=0,cast=0,assist=0;
    for(let j=0;j<count;j++){
      const s=channels[j];
      if(!s)continue;
      if(s.plant===i){
        focus=Math.max(focus,charge(s));
        cast=Math.max(cast,pulse(s.at,.28));
      }else if(j===i)assist=Math.max(charge(s),pulse(s.at,.2));
    }
    const hit=pulse(seat.hurt,.35);
    const impact=hit?hit*Math.cos((now-seat.hurt)*46):0;
    const attack=fire*extra,draw=Math.max(wind,focus),release=Math.max(attack,cast);
    const tm=(now+i*.69+id*.17)*(reduced ? .36 : 1);
    const k=reduced ? .46 : 1,bob=Math.sin(tm*2.65);
    // Independent petioles settle after the crown and lag each other at idle.
    const open=.72+k*(draw*.36-.59*release+.25*hit-.32*assist);
    return {tm,wind,fire,focus,cast,assist,hit,combo,draw,release,
      kick:k*(.87*release-.45*draw),
      lean:k*(.055*bob-.09*draw+.105*release+.17*impact),
      dx:k*(5*impact-2*draw+2*release),dy:k*(6*draw-6*release+3*hit-2*assist),
      left:open+k*.17*Math.sin(tm*3.65+.4),
      right:open+k*.18*Math.sin(tm*3.65+2.1)};
  }
  return {fire,channel,interrupt,cancelAttacks,react,pose,step,get time(){return now}};
}

// The vector faces blink inside drawPlant. On the illustrated seats, position
// the eyelids in the original art's 100 x 100 space, before its mirror/sway.
const arenaLids={
  0:[[43,32,3.6,3,'#efa45b'],[63,32,3.9,3,'#e89551']],
  1:[[67,23,4,3.4,'#80a661']],
  2:[[63,25,7,5.6,'#4c98c7']],
  3:[[35,30,5,5,'#d09263'],[68,30,6,5,'#a26844']],
  4:[[19,30,4,4,'#db4341'],[34,26,4.8,4.5,'#cb3b3a'],
     [67,26,4.5,4,'#e14743'],[83,30,5,4,'#d54d4b']],
  8:[[40,45,3,4,'#75b85d'],[63,45,3.6,4,'#64964b']],
  12:[[34,60,3.5,3.6,'#f0e3dc'],[55,60,3.6,3.6,'#d8c6c0']],
  14:[[29,58,3,3,'#c7e790'],[53,59,3.6,3.4,'#b79b72']]
};
function peoplePlantBlink(id,p,image){
  const shut=Math.max(Math.min(1,(sin(p.tm*1.8)-.985)*100),Math.min(1,1.7*p.hit));
  if(!(shut>0)||!image||!arenaLids[id])return;
  const bob=sin(p.tm*2.65),sway=bob*(id===3 ? .014 : .035)-p.kick*.09;
  const {width,height}=engine.textureFor(image);
  if(!width||!height)return;
  at(-3*p.kick,0,id===1||id===2||id===14?-1:1,sway,1+.016*bob-.065*p.kick);
  c.scale(width/100,height/100);
  c.globalAlpha*=shut;
  for(const [x,y,w,h,color] of arenaLids[id]){
    at(x-50,y-100,w,0,h);
    disk(0,0,1,color);
    path('M-.8 -.05 Q0 .48 .8 -.05',null,'#432527',.43);
    end();
  }
  end();
}

// Articulate the leaf pairs around a fixed root. Each blade turns about the
// end of its own stem. The crown uses the exact campaign painter and clock.
function drawPeoplePlant(id,p,accent,facing){
  const ice=id===2||id===12||seeds[id].trait==='slow';
  const ink=ice?'#154867':'#174b32';
  const light=ice?'#bdfdff':'#bded54',shade=ice?'#36b9d5':'#40a546';
  const force=Math.min(1,Math.max(p.draw,p.release,p.assist));
  function branch(side,a){
    at(side*10,36,side,0,1);
    const x=17*Math.sin(a+.32),y=-17*Math.cos(a+.32);
    line(0,0,x,y,ink,6);line(0,0,x,y,shade,3);
    leaf(x,y,.65,a+.21+.13*Math.sin(p.tm*4+side),light,shade,ink);
    end();
  }
  branch(-1,p.left);branch(1,p.right);
  // The white edge opens into distinct petals at release. Assistants lift
  // their leaves but only the target plant launches the channel projectile.
  if(force>0){
    at(0,-3,1,p.tm*.75);
    fade(force*3);
    const petals=id===0?10:ice?6:5;
    for(let j=0;j<petals;j++){
      c.rotate(TAU/petals);
      at(0,-26-12*force,.36+.64*force);
      path('M0 7Q-10 -3 0 -14Q10 -3 0 7Z',accent,'#fff9c8',1.6);
      end();
    }
    end();
  }
  const image=unitImage(plantIllustrations[id]);
  at(facing*p.dx,38+p.dy,facing,facing*p.lean,1);
  drawPlant(id,0,-39,1,p.tm,p.kick,1,true,image);
  peoplePlantBlink(id,p,image);
  end();
  // Short front leaves hinge independently of the back pair. Keep the
  // campaign face readable even on the smallest phone layout.
  leaf(-7,39,.49,-1.53+.35*Math.cos(p.left*2),light,shade,ink);
  leaf(7,39,.50,1.53-.35*Math.cos(p.right*2),light,shade,ink);
  if(p.hit>0){
    c.save();
    c.globalCompositeOperation='source-atop';c.globalAlpha=p.hit*.57;
    c.fillStyle='#ff5748';c.fillRect(-100,-100,200,200);c.restore();
    star(-29,-25,11*p.hit,'#fff5cd',.38);
  }
  if(force>0){
    const f=Math.max(p.focus,p.cast),r=5+8*force;
    const color=p.combo&&p.fire+p.wind>0?(p.combo==='nova'?'#ffda55':'#89f5ff'):accent;
    // At full extension the core meets the bolt at the button centre.
    at(0,-3+(1-force)*17);
    c.globalAlpha*=Math.min(1,force*3);
    disk(0,0,r,color,'#fff7dd',2);
    if(f>0){
      for(let i=0;i<4;i++){
        const a=i*PI/2+p.tm*6,d=12+9*f;
        star(Math.cos(a)*d,Math.sin(a)*d,5*f,'#ffffd6',a);
      }
    }
    star(0,0,r*.93,'#fff',p.tm*3);
    end();
  }
}

function peoplePlantMotion(root,fx,ids){
  const plants=[...root.querySelectorAll('.pa-plant')];
  const badges=root.querySelectorAll('.pd-id img');
  const track=peoplePlantTrack(plants.length);
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const surfaces=plants.map((button,i)=>{
    const key='plant-'+button.dataset.art;
    let id=ids?.[i]??Number(button.dataset.seed??Object.keys(plantIllustrations).find(t=>plantIllustrations[t]===key));
    if(!Number.isInteger(id)||!seeds[id])throw Error('Missing arena plant for P'+(i+1));
    const img=button.querySelector('img'),badge=badges[i];
    const facing=i*2<plants.length?1:-1;
    const canvas=document.createElement('canvas');
    canvas.className='pa-live';canvas.dataset.seed=id;
    canvas.setAttribute('aria-hidden','true');
    canvas.style.cssText='position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);pointer-events:none';
    button.style.overflow='visible';
    // Keep the original image boxes for layout and targeting only.
    if(img)img.style.visibility='hidden';
    button.insertBefore(canvas,button.querySelector('span'));
    const ctx=canvas.getContext('2d');
    let icon,iconCtx,side=0,show=false,downAt;
    if(badge){
      badge.style.visibility='hidden';badge.parentElement.style.position='relative';
      icon=document.createElement('canvas');
      icon.className='pd-live';icon.dataset.seed=id;
      icon.setAttribute('aria-hidden','true');
      icon.style.cssText='position:absolute;pointer-events:none';
      badge.after(icon);iconCtx=icon.getContext('2d');
    }
    function resize(){
      const b=button.getBoundingClientRect(),dpr=Math.min(3,window.devicePixelRatio||1);
      // Reserve a transparent rim for recoil. Keep the original hit box and
      // the actual sprite size, including on a wider-than-tall button.
      const display=Math.min(b.width,b.height)*1.2;
      side=Math.max(1,Math.ceil(display*dpr));
      canvas.style.width=canvas.style.height=display+'px';
      if(!icon)return;
      show=!!badge.offsetWidth;
      icon.hidden=!show;
      if(show){
        const style=getComputedStyle(badge);
        Object.assign(icon.style,{width:style.width,height:style.height,left:badge.offsetLeft+'px',
          top:badge.offsetTop+'px',background:style.background,outline:style.outline,borderRadius:style.borderRadius});
        const size=Math.max(1,Math.ceil(badge.offsetWidth*dpr));
        if(icon.width!==size)icon.width=icon.height=size;
      }
    }
    function drawSeat(ctx,size,pose,fall){
      const shape=seeds[id].shape;
      const extent=shape==='herb'?184:shape==='pearl'?172:arenaLids[id]?137:154;
      c=ctx;
      c.setTransform(1,0,0,1,0,0);
      c.clearRect(0,0,size,size);
      c.lineCap=c.lineJoin='round';
      const scale=size/extent;
      c.setTransform(scale,0,0,scale,size*.5,size*.5+3*scale);
      if(fall){
        c.translate(0,19*fall);
        c.scale(1,1-.5*fall);
      }
      drawPeoplePlant(id,pose,button.dataset.color,facing);
    }
    function paint(){
      if(!side)return;
      if(canvas.width!==side)canvas.width=canvas.height=side;
      if(button.dataset.seed!==undefined&&Number(button.dataset.seed)!==id){
        id=Number(button.dataset.seed);
        canvas.dataset.seed=id;
        if(icon)icon.dataset.seed=id;
      }
      const down=button.classList.contains('pa-down');
      if(down&&downAt===undefined)downAt=track.time;
      const p=track.pose(i,id,reduced.matches);
      const fall=down?Math.min(1,(track.time-downAt)/.28):0;
      p.lean+=fall*.3;
      const previous=c;
      try{
        drawSeat(ctx,side,p,fall);
        // Copying a freshly rendered canvas to another canvas can block
        // WebKit. Reuse the exact pose and the existing texture cache.
        if(show)drawSeat(iconCtx,icon.width,p,fall);
      }finally{c=previous}
    }
    return {resize,paint};
  });
  return {...fx,nodes:surfaces.map(s=>s.paint),
    resize(){
      fx.resize();
      for(const surface of surfaces)surface.resize();
      engine.paint('arena',track.time);
    },
    fire(i,shot,heal){fx.fire(i,track.fire(i,shot),heal)},
    channel(caster,plant,duration=PeopleDefenseBattle.channelTime){
      track.channel(caster,plant,duration);fx.channel(caster,plant,duration);
    },
    step(dt,events){track.step(dt,events,fx.interrupt);fx.step(dt)},
    react(event,elapsed=0){track.react(event,elapsed);fx.react(event,elapsed)},
    interrupt(i){track.interrupt(i);fx.interrupt(i)},
    cancelAttacks(){track.cancelAttacks();fx.cancelAttacks()}
  };
}
