const BotProfiles=(()=>{
  const key='bt-arena-profiles-v1';
  const names=['Atlas','Nova','Echo','Flint','Ivy','Pike','Rook','Zephyr'];
  const defaults=()=>names.map(name=>({name,traits:null}));
  const normalize=name=>name.trim().replace(/\s+/g,' ');
  const id=name=>normalize(name).toLowerCase();
  function validate(profiles){
    if(!Array.isArray(profiles)||profiles.length!==8)throw Error('Expected eight bot profiles.');
    const used=new Set(['me','you']);
    for(const {name,traits} of profiles){
      if(typeof name!=='string'||!name.trim()||name.length>24||/[#\/]/.test(name))
        throw Error('Use a name of up to 24 characters without # or /.');
      if(used.has(id(name)))throw Error('Choose a unique bot name. '+name+' is already in use.');
      used.add(id(name));
      if(traits)validateTraits(traits);
    }
    return profiles;
  }
  function validateTraits({followDistance,attackRhythm,dodge,cycle}){
    if(!Number.isFinite(followDistance)||followDistance<1||followDistance>25||
      !Number.isFinite(attackRhythm)||attackRhythm<.1||attackRhythm>10||typeof dodge!=='boolean'||
      !Array.isArray(cycle)||!cycle.length||!cycle.every(row=>Array.isArray(row)&&row.length&&
        row.length<=5&&row.every(code=>[0,3,7].includes(code))))throw Error('Invalid bot behaviour settings.');
  }
  function load(){
    try{
      const data=JSON.parse(localStorage.getItem(key));
      if(data){
        validateTraits(data.shared);
        validate(data.profiles);
        return {...data.shared,profiles:data.profiles};
      }
    }catch{}
    return {profiles:defaults()};
  }
  function save({profiles,followDistance,attackRhythm,dodge,cycle}){
    const shared={followDistance,attackRhythm,dodge,cycle};
    validateTraits(shared);
    localStorage.setItem(key,JSON.stringify({profiles:validate(profiles),shared}));
  }
  return {defaults,normalize,id,validate,load,save};
})();
if(typeof module!=='undefined')module.exports=BotProfiles;
