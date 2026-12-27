function skillPanel(chosen){
 if(game.phase!=='play')return note('开始迎战后，点植物或按 S 使用专属技能');
 const plants=game.plants.filter(p=>p.hp>0).sort((a,b)=>a.row-b.row||a.col-b.col);
 const canArm=game.deck.includes(4);
 if(!plants.length&&!canArm)return note('先种下一株植物');
 const ready=game.ticket===1;
 const redraw=()=>skillPanel(chosen);
 function select(p){
  if(!ready)return quiz({source:'skill',back:redraw,afterSkill:()=>skillPanel(p)});
  if(!signatureCast(p,true))return redraw();
  closePanel();game.pick=null;
  game.foes=game.foes.filter(e=>e.hp>0);waveEnd();checkpoint();
 }
 function arm(){
  if(!ready)return quiz({source:'skill',back:redraw,afterSkill:redraw});
  game.armCherry=!game.armCherry;
  checkpoint();closePanel();note(game.armCherry?'已预约绯红焰，种樱桃时有目标才消耗机会':'已取消预约，机会仍保留',3);
 }
 const list=chosen?[chosen]:plants;
 screen('skill',ready?'选择植物释放技能':'植物专属技能',()=>`
 <div class="split"><b>主动机会 × ${game.ticket}</b><span class="tag greenish">战斗暂停中</span></div>
 ${hint(ready?'选择一株释放，消耗 1 次机会。没有合适目标时可先回到战场，机会保留到本局结束。':'答对 1 题获得 1 次主动机会。战斗中每株植物也会随机发动技能，不占主动次数。')}
 ${canArm&&!chosen?foot(btn(!ready?'答题预约樱桃技能':game.armCherry?'取消樱桃预约':'预约下次种植樱桃时释放',arm,'secondary')):''}
 <div class="skill-list">${list.map(p=>{
  const s=seeds[p.t],possible=signatureReady(p);
  return btn(`${artTag('plant',p.t)}<span><b>${s.name} · ${s.signature.name}</b>
  <small>第 ${p.row+1} 行 第 ${p.col+1} 列 · ${s.signature.text}</small></span>
  <strong>${ready?(possible?'释放':'暂无目标'):'答题'}</strong>`,ready&&!possible?null:()=>select(p),'move');
 }).join('')}</div>
 ${foot(chosen?btn('选择其他植物',()=>skillPanel()):'',btn('回到战场',closePanel,'primary'))}`,closePanel,chosen?.t??0);
}
