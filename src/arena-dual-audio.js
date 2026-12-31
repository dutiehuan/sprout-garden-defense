// Both lanes share the garden mixer, device focus and master limiter. Its
// debounce is per cue name. Give each player a different timbre so a P1
// volley cannot suppress P2's simultaneous feedback, even on mono speakers.
function arenaDualAudio(){
 const cues={
  plant:['plant','dig'],
  shot:['shoot','frost'],
  hit:['hit','chomp'],
  skill:['nova','thunder'],
  leak:['wrong','warning'],
  win:['win','win'],
  draw:['start','start']
 };
 const spacing={plant:90,shot:140,hit:265,skill:300,leak:420,win:1600,draw:600};
 const next=[Object.create(null),Object.create(null)];
 function play(side,kind,seed){
  if((side!==0&&side!==1)||!Object.hasOwn(cues,kind))return;
  const now=performance.now();
  // Coalesce clustered combat events on the wall clock, including catch-up
  // ticks after a slow frame. Never queue stale audio for the next frame.
  const limits=next[side];
  if(now<limits[kind])return;
  limits[kind]=now+spacing[kind];
  const signature=kind==='skill'&&Number.isInteger(seed)&&seed>=0&&seed<plantVoices.length;
  engine.audio.play(signature?'plant:'+seed+(side===0?':release':':hit'):cues[kind][side]);
 }
 function stop(){
  // The engine releases active voices over 12 ms and drops pending cues.
  // Re-selecting the current theme keeps its playhead intact on pause.
  if(musicMode!==null)engine.audio.scene(musicMode,{newRound:true});
  else if(audioState)retireEffects('scene'); // Result music has already stopped.
  for(const timers of next)for(const kind in timers)delete timers[kind];
 }
 return {play,stop};
}
