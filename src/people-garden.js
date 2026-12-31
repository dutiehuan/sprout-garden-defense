// Finish the static meadow in peopleScenery.draw, once per layout change.
// Use its 500-unit coordinate space so the glints meet the actual stones,
// lamps and rails, including after a cutout or orientation change.
function peopleGardenFinish(c,{W,H,foot,platform,wide,duel,glow,oval,shape,grass,flower}){
  const mid=W/2, gap=mid-platform, pick=seeded(4180);
  const front=H-foot, tight=!wide&&duel;
  c.save();
  // Pull the far corners into shade. Leave a strip of deep blue between
  // the tree crowns and the lights, especially on the four-seat board.
  const sky=c.createLinearGradient(0,0,0,foot);
  sky.addColorStop(0,duel?'#001d8666':wide?'#201c512c':'#130b337c');
  sky.addColorStop(.65,duel?'#0646b126':wide?'#090d260c':'#1005253b');
  sky.addColorStop(1,'#00000000');
  c.fillStyle=sky;c.fillRect(0,0,W,foot);
  for(const side of [-1,1]){
    const at=u=>mid+side*(platform+gap*u);
    // Catch the staggered plank tops, leaving cool, overgrown wood in
    // shadow between lights. The daisy clusters sit at the rail's foot.
    const lamp=at(.21);
    // Portrait puts the rail directly behind the dais. Carry the two-seat
    // lantern glow out to the posts, and shade the busier three/four-seat rail.
    if(!wide)glow(at(.54),foot-42,gap*.95,foot*.38,
      duel?'#ffd23f54':'#08214c73',duel?'#ffae1a26':'#081a372e');
    glow(lamp,foot-44,wide?101:63,65,tight?'#ffcb5c88':'#ffcb5c38','#ffae3616');
    if(gap>226)glow(at(.65),foot-15,101,51,'#ffdd6a3a','#fa99371a');
    for(let i=0;i<Math.ceil(gap/85);i++){
      const u=(i+.23+pick()*.4)/Math.ceil(gap/85);
      if(Math.abs(u-.21)<.085||gap>226&&Math.abs(u-.65)<.09)continue;
      const x=at(u),y=foot+13+42*Math.pow(u,1.35);
      for(let j=-1;j<=1;j++){
        grass(x+10*j,y+pick()*8,.53+pick()*.37,true);
        flower(x+8*j,y-13+pick()*6,.32+pick()*.29,j?'#ffe791':'#fff7e6');
      }
    }
    // Rim light on the grass surrounding each illuminated mushroom.
    // Keep the edge lamps warm without flooding the narrow portrait lawn.
    const rim=mid+side*(mid-Math.min(1,W/970)*49);
    const radius=wide?84:W*.116;
    glow(rim,H-57,radius,13,'#ffd66a60','#ffc84c25');
    for(let i=0;i<16;i++){
      const x=rim+(pick()-.5)*radius*1.48,y=H-68+pick()*27;
      shape([x-4,y,x,y-2,x+4,y-1],null,i%3?'#fff59a6b':'#ffb23588',1.4);
    }
    if(!wide)glow(at(.95),foot+front*.40,gap*.9,front*.64,tight?'#001f63a6':'#001d4280','#06192f40');
    else glow(at(.8),foot+front*.48,gap*.64,front*.6,'#240f383f','#30173619');
  }

  // Short, overlapping strokes follow the perspective of the central path.
  // Avoid another full-size canvas or a filter on every frame of combat.
  const path=Math.min(duel?1.33:.86,W/1240+.26)*(wide?1:duel?.82:.67);
  if(duel)glow(mid,foot+front*.64,125*path,front*.43,tight?'#95dfff71':'#fbe6ff3b','#d4ecff1e');
  else glow(mid,foot+front*.66,W*.37,front*.48,wide?'#98680227':'#ffe87560','#e7ba211f');
  for(const side of [-1,1]){
    const x=mid+side*W*.205,y=foot+front*.72;
    if(!duel||tight)glow(x,y,W*.22,front*.3,
      tight?'#9cda4e60':wide?'#ffc13463':'#d5bc353a',tight?'#b7ec4225':'#faa6251a');
    for(let i=0;i<W/12;i++){
      const depth=pick(),y=foot+front*(.29+.64*depth);
      const verge=path*(76+65*depth);
      const x=mid+side*(verge+(mid-verge)*pick());
      const size=.38+.5*depth;
      oval(x,y,7*size,1.3*size,i%3?'#f8ef8a40':'#1d2e2266');
      if(i%5===0)shape([x-6*size,y,x-2*size,y-5*size,x,y,x+4*size,y-4*size],
        null,i%2?'#d2e94c9c':'#5c832da6',1.5*size);
    }
  }
  c.restore();
}
