// Adventure preferences stay separate from Profile.difficulty (the legacy school grade).
const GameSettings=(()=>{
 const key='sprout.garden.settings.v1';
 const options=Object.freeze({
  difficulty:Object.freeze(['easy','normal','hard']),
  frequency:Object.freeze([0,15,30,60]),
  skillNeed:Object.freeze([1,2,3,4,5]),
  gateNeed:Object.freeze([1,2,3,4,5]),
  ultimateNeed:Object.freeze([1,2,3,4,5])
 });
 const defaults=Object.freeze({difficulty:'normal',frequency:30,skillNeed:1,gateNeed:1,ultimateNeed:3});
 function normalize(raw){
  const result={};
  for(const field of Object.keys(options)){
   result[field]=raw&&Object.hasOwn(raw,field)&&options[field].includes(raw[field])?raw[field]:defaults[field];
  }
  return Object.freeze(result);
 }
 function createStore(storage=()=>window.localStorage){
  // When storage is blocked or full, keep the current selection for this session.
  let current=defaults,pending=false;
  function load(){
   if(pending)return {settings:current,available:false};
   let raw;
   try{raw=storage().getItem(key)}catch{return {settings:current,available:false}}
   try{current=normalize(JSON.parse(raw))}catch{current=defaults}
   return {settings:current,available:true};
  }
  function save(settings){
   current=normalize(settings);
   try{storage().setItem(key,JSON.stringify(current));pending=false}
   catch{pending=true}
   return {settings:current,available:!pending};
  }
  return {load,save};
 }
 return Object.freeze({key,options,defaults,normalize,createStore,...createStore()});
})();
if(typeof module!=='undefined')module.exports=GameSettings;
