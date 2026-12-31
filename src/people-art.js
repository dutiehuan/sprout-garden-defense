// Use the simulation clock for transforms that move the target. The document
// timeline can advance during a long frame or a rotation when no shot moved.
function peopleBossMotion(boss){
  const actor=boss.querySelector('.people-boss-monster');
  const rune=actor.querySelector('.pa-rune');
  const {track,seek}=engine;
  const patrol=track(actor.parentElement,'pd-patrol');
  const walk=peopleBossWalk(actor,patrol);
  let pose=track(actor,'pd-breathe'),spell,start=0,stopped,vanish;
  function change(charging,at){
    start=at;
    pose=track(actor,charging?'pd-charge':'pd-breathe');
    spell=charging?track(rune,'pd-summon'):null;
  }
  function finish(at,won){
    // Changing the phase can replace the CSS animation. Hold the final patrol
    // position at impact and let only the victory fade run with the effects.
    seek(patrol,at);
    walk();
    stopped=at;
    if(won)vanish=track(actor,'pd-vanish');
    else{
      const idle=track(actor,'pd-breathe');
      seek(idle,at-start);
    }
  }
  function move(now){
    if(stopped!==undefined){
      seek(vanish,now-stopped);
      return;
    }
    seek(patrol,now);
    seek(pose,now-start);
    seek(spell,now-start);
    walk();
  }
  move(0);
  return {change,finish,move};
}

// The avatar and its crystal share one coordinate space. Patrol, casting and
// hit recoil move both together, so the canvas can track the visible target.
function peopleBossWalk(actor,animation){
  const canvas=actor.querySelector('.pa-avatar'),id=Number(canvas.dataset.id);
  const ctx=canvas.getContext('2d'),patrol=actor.parentElement,stage=patrol.parentElement;
  const cycle=TAU*196/(strideLength*foePortraitScale(id));
  let last,lastFacing;
  canvas.addEventListener('contextrestored',()=>{last=undefined;paint()});
  // Convert the actual eased displacement back to garden units. The patrol
  // reverses at each end. Breathing, spell recoil and the crystal are separate.
  function paint(){
    const base=stage.getBoundingClientRect();
    if(!base.height)return;
    const x=patrol.getBoundingClientRect().left-base.left;
    // The garden poses face left. Mirror just the portrait on the outward
    // pass and reverse its local displacement too, keeping planted feet still.
    // Use the animation iteration so a pause or resize cannot fake a turn.
    const turn=animation?.effect.getComputedTiming().currentIteration;
    const facing=turn!=null&&turn%2===0?1:-1;
    const stride=.4+facing*x*cycle/(base.height*295/300);
    if(stride===last&&lastFacing===facing)return;
    const previous=c;
    try{
      c=ctx;
      const ratio=canvas.width/196;
      c.setTransform(-ratio*facing,0,0,ratio,facing===1?canvas.width:0,0);
      c.clearRect(0,0,196,196);
      c.lineCap=c.lineJoin='round';
      paintFoePortrait(id,stride);
      last=stride;lastFacing=facing;
    }finally{c=previous}
  }
  return paint;
}
function peopleArenaArt(id){
  const sparks=Array.from({length:32},(_,i)=>
    `<circle cx="${(i*421)%1200}" cy="${43+i*37%268}" r="${.75+i%3*.55}" opacity=".${4+i%6}"/>`
  ).join('');
  return `<div class="people-landscape" aria-hidden="true">
    <img alt="" src="${clayURL('bg-garden-night')}" style="height:144%;object-fit:fill">
    <canvas class="pa-meadow" style="position:absolute;inset:0;width:100%;height:100%"></canvas>
    <svg width="100%" height="100%" viewBox="0 0 1200 400" preserveAspectRatio="none">
      <g class="pa-sparks" fill="#fff9ab">${sparks}</g>
    </svg>
  </div>
  <canvas class="pa-lights" aria-hidden="true"></canvas>
  <div class="people-boss-stage" aria-label="Boss 本体">
    <div class="pa-patrol">
      <div class="people-boss-monster">
       <div class="pa-body" aria-hidden="true">
        <svg width="100%" height="100%" viewBox="0 0 360 300" style="display:block;overflow:visible" aria-hidden="true">
          <defs>
            <radialGradient id="pa-glow">
              <stop stop-color="white"/><stop offset=".28" stop-color="currentColor"/>
              <stop offset="1" stop-color="currentColor" stop-opacity="0"/>
            </radialGradient>
          </defs>
          <g class="pa-rune" fill="none" stroke="currentColor">
            <circle cx="180" cy="156" r="124" stroke-width="3"/>
            <circle cx="180" cy="156" r="135" stroke-width="6" stroke-dasharray="27 6 3 6"/>
            <path d="M180 32 287 218H73ZM180 280 73 94H287Z" stroke-width="2"/>
          </g>
        </svg>
        <canvas class="pa-avatar" width="392" height="392" data-id="${id}"></canvas>
        <svg width="100%" height="100%" viewBox="0 0 360 300">
          <circle class="pa-pulse" cx="202" cy="183" r="26" fill="url(#pa-glow)"/>
          <path d="M202 172 211 182 202 194 193 182Z" fill="#6cecff" stroke="#ffe9a3" stroke-width="3"/>
          <path d="M202 175 208 182H196Z" fill="#fff"/>
        </svg>
       </div>
      </div>
    </div>
  </div>`;
}

// A static illustrated set beneath the independent actors and effects. Work in
// height units so a square garden and a very wide one have round lamps and a
// consistent horizon. Reframe only when the viewport or safe area changes.
function peopleScenery(canvas){
  let key='',last;
  const duel=canvas.closest('.people-defense-screen')?.dataset.players==='2';
  canvas.addEventListener('contextrestored',()=>{key='';if(last)draw(...last)});
  function draw(bounds,stage,dpr){
    const scale=Math.min(dpr,3200/bounds.width,2200/bounds.height);
    const width=Math.round(bounds.width*scale),height=Math.round(bounds.height*scale);
    if(!width||!height)return;
    const H=500,W=width*H/height,X=W/2;
    const foot=(stage.bottom-bounds.top-stage.height*.06)*H/bounds.height;
    const wide=W>890;
    // A narrow garden needs an opening for the two lamps beside the dais.
    const platform=Math.min(W*(wide?.173:duel?.249:.271),Math.max(H*.235,stage.width*(wide&&!duel?1.09:.79)*H/bounds.height));
    const next=[width,height,foot,platform].join('/');
    if(key===next)return;
    last=[bounds,stage,dpr];key=next;
    canvas.width=width;canvas.height=height;
    const c=canvas.getContext('2d');
    c.scale(height/H,height/H);
    c.lineCap=c.lineJoin='round';
    const random=seeded(810),tau=Math.PI*2;
    function gradient(p,...colors){
      colors.forEach((col,i)=>p.addColorStop(i/(colors.length-1),col));
      return p;
    }
    const wash=(from,to,...colors)=>gradient(c.createLinearGradient(0,from,0,to),...colors);
    const shine=(x,y,r,...colors)=>gradient(c.createRadialGradient(x,y,0,x,y,r),...colors);
    function paint(fill,stroke,line=1){
      if(fill){c.fillStyle=fill;c.fill()}
      if(stroke){c.strokeStyle=stroke;c.lineWidth=line;c.stroke()}
    }
    function oval(x,y,a,b,fill,stroke,line,rot=0){
      c.beginPath();c.ellipse(x,y,a,b,rot,0,tau);paint(fill,stroke,line);
    }
    function shape(points,fill,stroke,line){
      c.beginPath();
      for(let i=0;i<points.length;i+=2)c.lineTo(points[i],points[i+1]);
      if(fill)c.closePath();
      paint(fill,stroke,line);
    }
    function place(x,y,s,tilt=0){c.save();c.translate(x,y);c.scale(s,s);c.rotate(tilt)}

    function glow(x,y,rx,ry,core,rim){
      place(x,y,1);c.scale(1,ry/rx);
      oval(0,0,rx,rx,shine(0,0,rx,core,rim,'#ffcb5000'));
      c.restore();
    }
    // A band of blue haze separates the silhouettes of the village and the
    // closer, warm-lit garden. Keep the open strip of sky on a narrow device.
    c.fillStyle=duel?wash(0,foot,'#092357f5','#1556a9f1','#638bdfae'):
      wide?wash(0,foot,'#152e43f7','#1f5771ec','#79a887ad'):
      wash(0,foot,'#101d4bf3','#21539df3','#6a8ab3b6');
    c.fillRect(0,0,W,foot);
    const sky=seeded(126);
    for(let i=0;i<W*.13;i++){
      const x=W*sky(),y=sky()*foot*.72,r=.38+1.22*sky();
      oval(x,y,r,r,i%3?'#b7e5ffb3':'#fffacc');
      if(!(i%12)){
        glow(x,y,9,9,'#ceffff85','#8bbcff23');
        shape([x,y-4,x,y+4],null,'#d5ecff',.7);
        shape([x-3,y,x+3,y],null,'#d5ecff',.7);
      }
    }
    const moonX=W*(wide?.718:.79),moonY=foot*(wide?.36:.44),moonR=wide?21:16;
    glow(moonX,moonY,moonR*4,moonR*4,'#fff6b7bb','#a8e1ff39');
    oval(moonX,moonY,moonR,moonR,wash(moonY-moonR,moonY+moonR,'#fffce2','#b8e1ff'));
    for(const [x,y,r] of [[-.41,.23,.22],[.03,.56,.14],[.2,-.38,.13]])
      oval(moonX+x*moonR,moonY+y*moonR,r*moonR,r*moonR,'#9dc5ed6e');
    for(let i=0;i<W/130;i++){
      const x=W*sky(),y=foot*(.46+sky()*.18);
      for(let j=0;j<6;j++)
        oval(x+j*16,y-5*Math.sin(j*.64),13+sky()*22,4+sky()*5,'#a0c3ef20');
    }
    for(let j=0;j<2;j++){
      const tone=j?'#122f32':'#142d54';
      for(let x=-40;x<W+100;x+=31+random()*52){
        const y=foot*(.79+j*.09-.13*Math.pow((x-X)/X,2))-random()*23;
        oval(x,y+88,70+random()*60,85,tone);
        for(let k=0;k<3;k++)oval(x+k*16,y+random()*24+12,29,28,tone);
      }
      if(!j)for(const sign of [-1,1]){
        const x=X+sign*(platform+(X-platform)*.43),y=foot*.63;
        place(x,y,wide?1:.65);c.scale(sign,1);
        shape([-36,63,-36,-8,0,-41,40,-9,40,63],wash(-28,40,'#5b4042','#19293e'));
        shape([19,-28,19,-47,30,-47,30,-11],'#20213c');
        shape([-49,-4,-4,-48,8,-48,52,-4,42,0,1,-29,-41,2],
          wash(-48,0,'#3557a0','#1d2852','#141c35'),'#17213d',3);
        for(const a of [-16,15]){
          glow(a,9,25,26,'#ffd663ae','#ffbb373b');
          for(const b of [-6,1])for(const v of [0,10]){
            c.fillStyle='#ffca61';c.fillRect(a+b,v,5,8);
          }
        }
        c.restore();
      }
    }
    for(const edge of [0,W]){
      const dir=edge?1:-1;
      const spread=Math.min(1,X/580);
      for(let j=2;j>=0;j--){
        const x=edge-dir*(j*53+14)*spread,y=foot*(.22+j*.14);
        c.beginPath();c.moveTo(x-dir*21,foot);c.quadraticCurveTo(x+dir*14,y+32,x,y-88);
        paint(null,'#192235',31-j*6);
        const size=wide?1:.27+.4*spread;
        for(let i=0;i<12;i++){
          const a=x+(random()*112-56)*size,b=y-104+random()*99,r=(26+random()*42)*size;
          oval(a,b,r,r*.86,wash(b-r,b+r,'#225451','#0d2732','#0b192c'));
          for(let l=0;l<7;l++){
            const angle=sky()*tau,dx=a+.87*r*Math.cos(angle),dy=b+.72*r*Math.sin(angle);
            oval(dx,dy,r*.32,r*.26,wash(dy-r*.3,dy+r*.3,'#214944','#0c2133'));
            oval(dx,dy-r*.18,r*.2,r*.05,'#66b8bb35',null,0,angle+.45);
          }
        }
      }
    }

    // Soft rim light at the canopy. The two gaps between the branches
    // stay cool so the round amber bulbs read clearly against the sky.
    for(const side of [-1,1]){
      const x=X+side*W*.285;
      glow(x,foot*.31,W*.175,foot*.37,duel?'#459dff6b':wide?'#8dc4a340':'#567eff55','#478ce622');
    }
    // Warm garden lights hang between the trees, behind the combat plane.
    // A separate seed keeps a resize from changing the foreground plants.
    const lights=seeded(1729);
    for(const sign of [-1,1]){
      const span=X-platform*.93;
      const cord=t=>foot*(.26+.19*t+.135*Math.sin(t*Math.PI));
      place(X+sign*X,0,1);c.scale(-sign,1);
      c.beginPath();
      for(let j=0;j<=36;j++)c.lineTo(span*j/36,cord(j/36));
      paint(null,'#192531',3);
      const count=Math.max(3,Math.round(span/68));
      for(let j=0;j<count;j++){
        const t=(j+.45)/count,x=t*span,y=cord(t),size=4+lights()*2.6;
        shape([x,y,x,y+10],null,'#302326',2);
        shape([x-3,y+4,x+3,y+4],null,'#5b3e30',5);
        oval(x,y+10,size*6,size*6,shine(x,y+10,size*6,'#ffdf82ba','#ffae353e','#e7851600'));
        oval(x,y+10,size*.86,size*1.18,wash(y+2,y+18,'#ff9238','#fff5ab','#ffb038'),'#773220',1.4);
        oval(x-1,y+9,size*.38,size*.6,'#fffbd8');
      }
      c.restore();
    }

    // Elliptical pools of warm light on the turf. Perspective increases the
    // size of grass tufts and the spacing of the flagstones toward the viewer.
    const horizon=foot-58;
    c.fillStyle=wide&&!duel?wash(horizon,H,'#182d17','#52641e','#77802a','#798128','#444b10'):
      wash(horizon,H,'#112723','#35531c','#456d20','#304921','#102720');
    c.fillRect(0,horizon,W,H-horizon);
    glow(X,foot+102,X*.83,153,duel&&!wide?'#b9dd6059':'#ffdc507a','#faaa2b24');
    // The centre of the path catches the lanterns. Keep the four-player
    // foreground darker and the path narrow enough to separate the two rows.
    if(wide)glow(X,H*.76,W*.34,98,duel?'#ffd662a8':'#ffce445f','#ffc44528');
    // The moon breaks through at the path. Keep the foot of the dais and
    // the nearest row of characters on separate planes of light.
    for(const sign of [-1,1]){
      glow(X+sign*W*.15,H*.78,W*.18,H*.17,duel?'#c9dc5050':'#bee44773','#abc93c22');
    }
    // Irregular speckles, flattened shadows and two-tone blades keep the
    // gaps between plants readable, even under the luminous attack trails.
    function grass(x,y,s,dark=false){
      place(x,y,s);
      oval(0,0,14,3,dark?'#101d2496':'#2737196b');
      for(let i=-1;i<=1;i++){
        const tip=i*10,high=9+random()*10;
        c.beginPath();c.moveTo(i*2-3,0);c.quadraticCurveTo(i*6,-10,tip,-high);
        c.quadraticCurveTo(i*8,-3,i*2+4,0);
        paint(dark?'#254820':i?'#76922e':'#9cb83f');
        shape([i*2,-2,tip,-high+1],null,dark?'#4a682c':'#dfdf6d',1.3);
      }
      c.restore();
    }
    for(let i=0;i<W*.17;i++){
      const x=random()*W,y=horizon+random()*(H-horizon),r=12+random()*54;
      glow(x,y,r,r*.42,i%2?'#26321c61':'#b9c84947','#2b64200c');
    }
    const turf=seeded(456);
    for(let i=0;i<W*1.05;i++){
      const x=turf()*W,y=horizon+turf()*(H-horizon);
      const k=(y-horizon)/(H-horizon);
      oval(x,y,1.5+turf()*9,.7+turf()*1.7,i%2?'#ffec753c':'#12352247');
      if(i%8===0)grass(x,y,.18+turf()*.35+k*.25,i%3===0);
      if(i%3===0)shape([x-3,y,x,y-2,x+4,y],null,'#d8eb6638',1.5);
    }
    // Staggered left and right stones share one seam. Every row widens and
    // gains a thicker bevel as it approaches the front edge of the garden.
    for(let i=0;i<6;i++){
      const u=i/5,s=.72+u*.8,x=X+Math.sin(i*.94)*10,y=foot+31+(H-foot-30)*Math.pow(u,1.2);
      place(x,y,s,(random()-.5)*.08);
      c.scale(Math.min(duel?1.33:.86,W/1240+.26)*(wide?1:duel?.82:.67),Math.min(1,(H-foot)/220));
      const seam=(i%2?-1:1)*(3+random()*18);
      oval(0,6,108,18,'#14261c78');
      for(let side=-1;side<=1;side+=2){
        c.save();c.scale(side,1);
        const end=79+random()*11-seam*side;
        c.translate(seam*side,0);
        const stone=[2,-6,10,-13,end-14,-12,end,-5,end-3,8,end-17,14,10,12,1,8];
        c.translate(0,5);shape(stone,wash(4,18,'#695542','#352e29'),'#2b321c',2);
        const palette=duel?(wide?['#e5dbb4','#bab4a5','#777687']:['#cac397','#8f9b72','#494f39']):
          ['#e7ce78','#a69650','#686235'];
        c.translate(0,-5);shape(stone,wash(-12,13,...palette),'#594e3e',1.8);
        shape([3,0,10,-10,end-14,-10,end-4,-5],null,'#ffe6a79c',2);
        shape([8,7,16,10,end-19,11,end-12,8],null,'#d6c69878',2);
        for(let k=0;k<12;k++)oval(14+turf()*(end-26),turf()*16-8,1+turf()*4,.4+turf(),k%2?'#544d424c':'#fada9c30');
        if((i+side)%3!==0)shape([end-21,-11,end-24,-3,end-33,0,end-30,6],null,'#564a3e8a',1.6);
        if(i>1)grass(end,10,.43,true);
        c.restore();
      }
      c.restore();
    }

    // Two continuous wooden rails with irregular hand-hewn pickets, grain,
    // end caps and nail heads. The centre opens onto the boss dais.
    for(const sign of [-1,1]){
      place(X,foot,1);c.scale(sign,1);
      const inner=platform*.86;
      const span=X-inner,n=Math.max(2,Math.round(span/47));
      const rail=x=>-16+58*Math.pow((x-inner)/span,1.35);
      for(const h of [24,52]){
        const points=[inner,rail(inner)-h,X+40,rail(X+40)-h];
        shape(points,null,'#291b17',24);
        shape(points,null,'#6c371b',18);
        shape(points.map((v,i)=>i%2?v-7:v),null,'#b26733',3);
      }
      for(let i=n;i>=0;i--){
        const x=inner+i*span/n;
        place(x,rail(x),.85+i/n*.35,(random()-.5)*.16);
        const top=-90-19*random();
        shape([-14,3,-16,top+10,-8,top,9,top+1,14,top+9,15,1],
          gradient(c.createLinearGradient(-15,0,15,0),'#c68038','#83421f','#42241b'),'#241718',3.5);
        shape([-14,top+10,-7,top+2,8,top+3,13,top+9], '#eda859');
        shape([-12,top+11,-10,-51,-12,-14],null,'#ffd06f5e',2);
        shape([-6,top+14,-5,-57,-7,-42,-6,-11],null,'#5d2b1db5',2);
        shape([6,top+14,3,-64,5,-30,4,-8],null,'#d292475c',2);
        oval(4,-43,2,9,'#522516ae');
        for(const y of [-24,-53])oval(0,y,2.7,2.7,'#cec2a6','#523032',1.3);
        c.restore();
      }
      c.restore();
    }
    // Cool the wood under the canopy without shading the lanterns or the
    // boss. A phone shows less sky and more of the brightly lit approach.
    const twilight=duel
      ?wash(0,H,'#0519434a','#09173942','#101e212b','#19210530','#06132956')
      :wash(0,H,'#19290925','#13200842','#19230152','#17220748','#101e1636');
    c.fillStyle=twilight;c.fillRect(0,0,W,H);
    if(!wide){
      c.fillStyle=wash(foot-90,H,'#0c241200','#071e0b25',duel?'#12251020':'#07120852');
      c.fillRect(0,foot-90,W,H-foot+90);
    }
    function bush(x,y,r){
      oval(x,y,r,r*.34,'#1a3226a6');
      for(let i=-2;i<=2;i++){
        const a=x+i*r*.38,b=y-r*(.51-.07*i*i);
        oval(a,b,.39*r,.37*r,wash(b-r*.35,b+r*.36,'#689438','#306726','#19462b'));
        oval(a-3,b-r*.24,r*.18,r*.056,'#acc64593',null,0,-.25);
      }
    }
    // Interleave ivy with exposed timber. Draw only on a resize, and keep
    // the strand positions independent of the lamp and flower random streams.
    const ivy=seeded(817);
    function vine(x,y,dir,size){
      place(x,y,size);c.scale(dir,1);
      const dip=12+ivy()*24;
      const curve=t=>dip*Math.sin(t*Math.PI)+16*t;
      c.beginPath();c.moveTo(0,0);
      for(let k=1;k<=18;k++)c.lineTo(142*k/18,curve(k/18));
      paint(null,'#162821',4);
      paint(null,'#58672b',1.8);
      for(let i=0;i<12;i++){
        const t=(i+ivy()*.7)/12;
        place(142*t,curve(t),.52+ivy()*.62,i%2?-.85:.83);
        c.beginPath();c.moveTo(0,0);c.quadraticCurveTo(-13,5,0,21);
        c.quadraticCurveTo(11,7,0,0);
        paint(wash(0,20,'#98b442','#48712c','#153c27'),'#1b361d',1.2);
        shape([0,1,0,14],null,'#d5e26590',1.3);
        c.restore();
      }
      c.restore();
    }
    for(const sign of [-1,1]){
      const spread=X-platform;
      for(let u=0;u<spread-35;u+=148){
        const s=Math.min(1,(spread-u)/142);
        vine(X+sign*(platform+u),foot-86+47*u/spread,sign,s);
      }
    }
    function lantern(x,y,s,tilt){
      place(x,y,s,tilt);
      oval(0,0,37,9,'#40251b85');
      oval(0,-30,79,79,shine(0,-30,79,'#fff6a9','#ffb3306e','#f9801100'));
      oval(0,-23,16,25,wash(-38,2,'#fffecc','#ffda62','#b96128'),'#804624',2);
      oval(-3,-21,7,13,'#fff8bc');
      oval(0,-36,34,12,'#ffc43e','#672f21',3);
      c.beginPath();c.moveTo(-35,-37);c.bezierCurveTo(-30,-85,28,-81,35,-37);
      c.bezierCurveTo(31,-30,-31,-30,-35,-37);
      paint(shine(-9,-61,47,'#ffbd7f','#ff5436','#a40f2d','#611536'),'#431b29',3);
      for(const [a,b,r] of [[-19,-52,6],[2,-60,5],[17,-45,7],[-4,-40,3]])
        oval(a,b,r,r*.76,'#ffe6a2',null,0,a/33);
      for(let rib=-3;rib<=3;rib++){
        shape([rib*4,-29,rib*8,-34],null,'#fff5a7cc',1.6);
      }
      oval(0,-33,27,2.8,'#fff7aa');
      oval(-16,-61,10,3,'#fffcdc7a',null,0,-.51);
      oval(0,0,25,4,shine(0,0,24,'#fff49490','#ffb43e00'));
      c.restore();
    }
    for(const sign of [-1,1]){
      const gap=X-platform;
      for(let i=0;i<gap/32;i++){
        const x=platform+i*32;
        bush(X+sign*x,foot+7+(x-platform)/gap*45,(16+random()*18)*(wide&&!duel?1.45:1));
      }
      const lamp=X+sign*(platform+gap*.21);
      glow(lamp,foot+19,88,21,'#ffed868e','#ffb52a4c');
      lantern(lamp,foot+11,wide?.83:.72,sign*.12);
      if(gap>226)lantern(X+sign*(platform+gap*.65),foot+39,1.02,-sign*.12);
    }

    // A pair of carved boards marks the entrance to the night garden.
    if(W>1120&&bounds.height>175){
      place(112,foot-93,1,-.065);
      shape([0,-58,0,95],null,'#39222a',20);
      shape([-3,-58,-3,95],null,'#8b4c33',11);
      for(const [i,title] of ['黏土花园','夜间防线'].entries()){
        place(0,i*40-43,1,i*.1);
        shape([-82,-18,74,-18,89,0,74,19,-83,19,-78,3],
          wash(-18,19,'#d59753','#8e4a2f','#5c3027'),'#351f25',4);
        shape([-73,-15,72,-15,82,-2],null,'#f8bf71',2);
        for(const x of [-65,65])oval(x,0,3,3,'#e0bc87','#492a22',1);
        c.font='900 25px "Microsoft YaHei UI","PingFang SC",sans-serif';
        c.textAlign='center';c.textBaseline='middle';c.fillStyle='#532025';c.fillText(title,0,4);
        c.fillStyle='#fff4c2';c.fillText(title,0,1);
        c.restore();
      }
      c.restore();
    }

    // Stone plinth, bevelled rim, segments and luminous inlaid diamonds.
    place(X,foot,1);
    const R=platform;
    oval(0,24,R+17,35,'#27392098');
    // Side buttresses sit behind the glowing ring. The small overhangs
    // carry moss, so the pedestal reads as part of the garden wall.
    for(const side of [-1,1]){
      c.save();c.scale(side,1);
      const edge=R*.91;
      place(edge,9,Math.min(1,R/165));
      shape([-18,19,-9,-14,16,-9,29,13,12,23],wash(-18,22,'#9a9980','#665e57','#312d35'),'#242236',2.6);
      shape([-9,-13,15,-9,23,4,3,0],'#b2a682');
      shape([2,0,5,8,2,12,7,21],null,'#3e3735',2);
      for(const [x,y,k] of [[15,14,.49],[22,18,.72],[-1,21,.39]])grass(x,y,k,true);
      c.restore();c.restore();
    }
    oval(0,14,R,29,wash(10,43,'#847965','#574830','#2e2922'),'#272438',4);
    for(let i=-5;i<=5;i++){
      const u=i/5,v=Math.sqrt(1-u*u);
      shape([u*R,27*v,u*R,11+30*v],null,'#322939',3);
      if(i%2===0&&v>0){
        const a=u*R,b=8+29*v;
        shape([a-6,b,a,b-5,a+6,b,a,b+5],'#a2fdff','#409eaf',1);
      }
    }
    oval(0,1,R,29,wash(-27,32,'#585637','#a19a6a','#bdac72'),'#e4c873',3);
    oval(0,1,R*.88,23,'#716d60','#574b39',2);
    // Keep a cool focal stone under the crystal, with an aged grass-covered
    // coping on the sunlit sides instead of one uniform silver disc.
    oval(0,1,R*.40,21,'#756e7c');
    oval(0,1,R*.8,20,null,'#83ecf8',2);
    glow(0,0,R*.72,22,'#70d7ff6b','#7ef9ff27');
    for(let i=0;i<12;i++){
      const a=i*tau/12;
      oval(Math.cos(a)*R*.8,1+Math.sin(a)*20,6,2.5,'#d2ffff');
    }
    const moss=seeded(382);
    for(const side of [-1,1]){
      for(let j=0;j<58;j++){
        const a=moss()*1.14-.35,u=.84+moss()*.16;
        const x=side*Math.cos(a)*R*u,y=1+Math.sin(a)*29*u;
        const r=1.7+moss()*4.8;
        oval(x,y,r,r*.52,j%3?'#586628':'#99a441');
        oval(x,y-r*.32,r*.64,.7,'#e4db735f');
      }
      for(let j=0;j<12;j++){
        const a=.23+j*.055,x=side*Math.cos(a)*R,y=1+Math.sin(a)*29;
        oval(x,y,3+j%3,2.6+j%4,wash(y-3,y+6,'#bbcb56','#51762d','#294821'));
        if(j%4===1)oval(x,y+5,1.8,6,'#53782f');
      }
    }
    c.restore();

    // A shadow under each canopy, then isolated warm pools around the lamps.
    // These are baked once on resize rather than blended over live projectiles.
    const edgeTone=duel?(wide?'#040f2582':'#061d4266'):wide?'#0418218a':'#06132997';
    const shade=gradient(c.createLinearGradient(0,0,W,0),edgeTone,'#0b112f22','#10142b00','#0b112f22',edgeTone);
    c.fillStyle=shade;c.fillRect(0,0,W,H);
    function flower(x,y,s,hue){
      place(x,y,s);
      shape([0,8,-2,19],null,'#78a541',2);
      oval(-5,13,7,3,'#759f27',null,0,.58);
      oval(4,16,7,3,'#527f20',null,0,-.58);
      for(let k=0;k<5;k++){
        c.rotate(tau/5);oval(0,-6,4.2,5,hue,'#54274288',.86);
        oval(-1,-8,1.4,2,'#ffffffa1');
      }
      oval(0,0,4,4,'#ffc52d','#c45825',1);c.restore();
    }
    // Blooming foreground frames the player row, leaving the launch points clear.
    const blossoms=['#ff88a5','#fff8c7','#ceabff','#ffcd55'];
    for(const sign of [-1,1]){
      const edge=X+sign*X;
      const bank=Math.min(1,W/970);
      for(let i=0;i<7;i++)bush(edge-sign*(i%3)*21*bank,foot+88+i*27,(46+random()*26)*bank);
      glow(edge-sign*56*bank,H-69,134*bank,48,'#ffc74ba6','#ffae2b2e');
      lantern(edge-sign*49*bank,H-64,1.06*bank,sign*.2);
      lantern(edge-sign*90*bank,H-46,.63*bank,-sign*.18);
      // On a tall screen the side pair by the fence is out of view.
      // Bring a single warm lamp forward, outside the plant touch targets.
      if(!wide&&duel){
        const x=edge-sign*W*.08;
        glow(x,foot+54,49,15,'#ffda638c','#f6a52640');
        lantern(x,foot+51,.68,-sign*.14);
      }
      for(let i=0;i<23;i++){
        const u=random(),x=edge-sign*(12+u*W*.158),y=H-18-random()*62*(1-u*.76);
        grass(x,y,.64+random()*.61);
        flower(x,y-7,.45+random()*.65,blossoms[i%4]);
      }
      for(let i=0;i<W/58;i++){
        const x=edge-sign*(.04+.35*random())*W,y=foot+29+random()*48;
        flower(x,y,.29+random()*.31,blossoms[i%4]);
      }
    }
    for(let i=0;i<W/11;i++)grass(random()*W,H+4,.65+random()*.88,true);
    c.fillStyle=wash(413,H,'#14223900',duel?(wide?'#091a27aa':'#09252065'):wide?'#20251270':'#061422bb');
    c.fillRect(0,413,W,87);
    peopleGardenFinish(c,{W,H,foot,platform,wide,duel,glow,oval,shape,grass,flower});
  }
  return draw;
}
