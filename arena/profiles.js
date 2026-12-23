const BotProfiles=(()=>{
  const key='bt-arena-profiles-v1';
  const names=['Atlas','Nova','Echo','Flint','Ivy','Pike','Rook','Zephyr'];
  const defaults=()=>names.map(name=>({name,traits:null}));
  const normalize=name=>name.trim().replace(/\s+/g,' ');
  const id=name=>normalize(name).toLowerCase();
  function validate(profiles){
    if(!Array.isArray(profiles)||profiles.length<names.length)throw Error('Keep at least eight bot profiles.');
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
  function delayTicks(ms=0){
    if(!Number.isInteger(ms)||ms<0||ms>5000)throw Error('Enter a whole number from 0 to 5000 ms.');
    return Math.round(ms*120/1000);
  }
  function validateTraits({followDistance,attackRhythm,dodge,cycle,delays,maxAttackDistance,reactionTime,fakePing}){
    delayTicks(reactionTime??0);
    delayTicks(fakePing);
    if(maxAttackDistance!=null&&(!Number.isFinite(maxAttackDistance)||maxAttackDistance<=0))
      throw Error('Enter a positive attack distance or leave it blank.');
    if(delays!=null&&(!Array.isArray(delays)||delays.length!==cycle?.length||
      delays.some(value=>value!=null&&(!Number.isFinite(value)||value<0||value>60))))
      throw Error('Enter a delay between 0 and 60 seconds.');
    if(!Number.isFinite(followDistance)||followDistance<1||followDistance>25||
      !Number.isFinite(attackRhythm)||attackRhythm<.1||attackRhythm>10||typeof dodge!=='boolean'||
      !Array.isArray(cycle)||!cycle.length||!cycle.every(row=>Array.isArray(row)&&row.length&&
        row.length<=5&&row.every(code=>[0,3,7].includes(code))))throw Error('Invalid bot behaviour settings.');
  }
  // Fill unassigned slots in the same alternating order as the spawn loop.
  function lineup({blueBots,redBots,profiles,slots}){
    const result={b:[],r:[]};
    const assigned=new Set([...(slots?.b||[]).slice(0,blueBots),...(slots?.r||[]).slice(0,redBots)]);
    let next=0;
    for(let i=0;i<Math.max(blueBots,redBots);i++){
      for(const team of ['b','r']){
        if(i>=(team==='b'?blueBots:redBots))continue;
        let index=slots?.[team]?.[i];
        if(!Number.isInteger(index)||!profiles[index]){
          while(next<profiles.length&&assigned.has(next))next++;
          index=next++%profiles.length;
        }
        result[team].push(index);
      }
    }
    return result;
  }
  function coordinationModes(value){
    const modes={b:value?.b??'independent',r:value?.r??'independent'};
    if(!Object.values(modes).every(mode=>['independent','coordinated','advanced'].includes(mode)))
      throw Error('Choose a coordination mode for each team.');
    return modes;
  }
  function load(){
    try{
      const data=JSON.parse(localStorage.getItem(key));
      if(data){
        validateTraits(data.shared);
        validate(data.profiles);
        const settings={...data.shared,profiles:data.profiles};
        if(data.coordination)settings.coordination=coordinationModes(data.coordination);
        const {role,slots}=data;
        if(['b','r','spectate'].includes(role)&&['b','r'].every(team=>
          Array.isArray(slots?.[team])&&slots[team].length<=data.profiles.length&&
          (slots[team].length||team===role))){
          Object.assign(settings,{role,blueBots:slots.b.length,redBots:slots.r.length});
          settings.slots=lineup({...settings,slots});
        }
        return settings;
      }
    }catch{}
    return {profiles:defaults()};
  }
  function save({profiles,coordination,followDistance,attackRhythm,dodge,cycle,role,slots,delays,maxAttackDistance,reactionTime,fakePing}){
    const shared={followDistance,attackRhythm,dodge,cycle,delays,maxAttackDistance,reactionTime,fakePing};
    validateTraits(shared);
    localStorage.setItem(key,JSON.stringify({profiles:validate(profiles),shared,role,slots,coordination:coordination&&coordinationModes(coordination)}));
  }
  return {coordinationModes,delayTicks,defaults,normalize,id,validate,lineup,load,save};
})();
if(typeof module!=='undefined')module.exports=BotProfiles;
