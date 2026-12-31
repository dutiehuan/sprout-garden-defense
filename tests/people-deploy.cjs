'use strict';
// Playwright page.evaluate callback. Follow the same recommendation and
// confirmation path as keyboard users without touching the profile or model.
module.exports=function deployRecommended(){
 const picker=document.querySelector('#sheet[data-panel=people-defense-pick]');
 const buttons=picker?.querySelectorAll('[data-pd-fill]');
 if(!buttons||buttons.length<2||buttons.length>4)throw Error('Missing cooperative plant picker');
 for(const b of buttons)b.click();
 const start=picker.querySelector('[data-pd-start]');
 if(!start||start.disabled)throw Error('Incomplete cooperative decks');
 start.click();
 const arena=document.querySelector('.people-defense-screen');
 if(!arena||+arena.dataset.players!==buttons.length)throw Error('Cooperative defense failed to start');
};
