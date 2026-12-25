const BotProfiles=(()=>{
  const key='bt-arena-profiles-v1';
  const names=['Atlas','Nova','Echo','Flint','Ivy','Pike','Rook','Zephyr'];
  const defaults=()=>names.map(name=>({name,traits:null}));
  // Starter roster from Arena bots.btbots. Keep existing saved matches intact.
  function starter(){
    const rapid=(n=1)=>Array(n).fill(3);
    const traits=(followDistance,attackRhythm,cycle,delays,reactionTime=null,maxAttackDistance=null)=>
      ({followDistance,attackRhythm,dodge:true,cycle,delays,maxAttackDistance,reactionTime});
    return {...traits(1,1,[[3],[3],[3]],[0,0,0],0,10),profiles:[
      {name:'Ares',traits:traits(5,.1,Array.from({length:5},()=>rapid()),[0,0,0,0,0],0)},
      {name:'Athena',traits:traits(5,.1,[rapid(5)],[null])},
      {name:'Echo',traits:traits(3.5,.2,[[0,3]],[.1])},
      {name:'Apollo',traits:traits(5,.1,[[7]],[null])},
      {name:'Kevin',traits:traits(10,.1,[[3]],[null],500)},
      ...['Pike','Rook','Zephyr'].map(name=>({name,traits:null}))
    ]};
  }
  // Label, default, maximum, step. All preferences have a lower bound of zero.
  const fields={
    humanMs:['Expected human reaction (ms)',200,5000,1],
    syncMs:['Maximum wait (ms)',200,1000,1],
    wallMemoryMs:['Wall memory after impact (ms)',500,2000,1],
    proximity:['Prefer nearby targets',1,20,.01],
    clear:['Clear shot bonus',2,20,.01],
    obstructed:['Obstructed shot bonus',.35,20,.01],
    stickiness:['Keep target bonus',.12,20,.01],
    shield:['Protected target multiplier',.25,1,.01],
    ammo:['Cost per shot',.05,100,.01],
    flight:['Cost per second to impact',.5,100,.01],
    bank:['Extra cost per bank shot',0,100,.01],
    banks:['Bank routes to compare',8,32,1],
    containment:['Corner containment (%)',75,100,1],
    positionValue:['Position denial (%)',50,100,1],
    counterValue:['Counterattack risk (%)',60,100,1],
    denyPeeks:['Corner denial',0,1,1],
    cornerPush:['Corner push',0,1,1],
    travel:['Travel distance weight',.55,20,.01],
    steps:['Path step cost',45,500,1],
    spacing:['Follow distance weight',2,20,.01],
    positionBank:['Bank position penalty',60,500,1],
    visibility:['Firing angle bonus',5,100,1]
  };
  function preferences(values={}){
    if(!values||typeof values!=='object'||Array.isArray(values))throw Error('Invalid planner preferences.');
    const result={};
    for(const [key,[label,base,max,step]] of Object.entries(fields)){
      const v=values[key]===undefined?base:values[key];
      if(!Number.isFinite(v)||v<0||v>max||Math.abs(v/step-Math.round(v/step))>1e-6)
        throw Error('Invalid preference for '+label+'.');
      result[key]=v;
    }
    return result;
  }
  const normalize=name=>name.trim().replace(/\s+/g,' ');
  const id=name=>normalize(name).toLowerCase();
  function validate(profiles){
    if(!Array.isArray(profiles)||profiles.length<names.length)throw Error('Keep at least eight bot profiles.');
    return validateList(profiles);
  }
  function validateList(profiles){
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
  function validateTraits({followDistance,attackRhythm,dodge,cycle,delays,maxAttackDistance,reactionTime,fakePing,planner}){
    if(planner!==undefined)preferences(planner);
    delayTicks(reactionTime??0);
    delayTicks(fakePing);
    if(maxAttackDistance!=null&&(!Number.isFinite(maxAttackDistance)||maxAttackDistance<=0))
      throw Error('Enter a positive attack distance or leave it blank.');
    if(delays!=null&&(!Array.isArray(delays)||delays.length!==cycle?.length||
      delays.some(value=>value!=null&&(!Number.isFinite(value)||value<0||value>60))))
      throw Error('Enter a delay between 0 and 60 seconds.');
    if(!Number.isFinite(followDistance)||followDistance<1||followDistance>25||
      !Number.isFinite(attackRhythm)||attackRhythm<0||attackRhythm>10||typeof dodge!=='boolean'||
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
  // Collapse consecutive copies only. Spawn order affects starting positions.
  function lineupRows(slots){
    const rows=[];
    for(const [start,index] of slots.entries()){
      if(rows.at(-1)?.index===index)rows.at(-1).count++;
      else rows.push({start,index,count:1});
    }
    return rows;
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
    return starter();
  }
  function save({profiles,coordination,followDistance,attackRhythm,dodge,cycle,role,slots,delays,maxAttackDistance,reactionTime,fakePing,planner}){
    const shared={followDistance,attackRhythm,dodge,cycle,delays,maxAttackDistance,reactionTime,fakePing,planner};
    validateTraits(shared);
    localStorage.setItem(key,JSON.stringify({profiles:validate(profiles),shared,role,slots,coordination:coordination&&coordinationModes(coordination)}));
  }
  // Only transfer bot behaviour. The shared settings object can also contain
  // the entire match configuration, including profiles outside the selection.
  function portableTraits(value){
    if(!value||typeof value!=='object')throw Error('Missing bot behaviour settings.');
    const {followDistance,attackRhythm,dodge,cycle,delays,maxAttackDistance,reactionTime}=value;
    const traits={followDistance,attackRhythm,dodge,cycle,delays,maxAttackDistance,reactionTime};
    if(value.planner!==undefined)traits.planner=preferences(value.planner);
    validateTraits(traits);
    return traits;
  }
  function pack({shared,profiles}){
    if(!Array.isArray(profiles)||!profiles.length)throw Error('No bot profiles found.');
    const list=profiles.map(profile=>{
      if(typeof profile?.name!=='string')throw Error('Missing bot name.');
      return {name:normalize(profile.name),traits:profile.traits===null?null:portableTraits(profile.traits)};
    });
    return {version:1,shared:portableTraits(shared),profiles:validateList(list)};
  }
  function merge(draft,data){
    if(data?.version!==1)throw Error('Unsupported bot profile file.');
    const incoming=pack(data),local=portableTraits(draft.shared);
    const profiles=draft.profiles.slice();
    const used=new Map(profiles.map(p=>[id(p.name),p]));
    function signature(traits){
      return JSON.stringify({...portableTraits(traits),planner:preferences(traits.planner),reactionTime:traits.reactionTime??null,
        maxAttackDistance:traits.maxAttackDistance??null,delays:traits.delays??traits.cycle.map(()=>null)});
    }
    const sameShared=signature(local)===signature(incoming.shared);
    let renamed=0,skipped=0;
    for(const profile of incoming.profiles){
      let {name,traits}=profile;
      if(!traits&&!sameShared)traits={...incoming.shared};
      if(traits&&traits.reactionTime==null&&(local.reactionTime??0)!==(incoming.shared.reactionTime??0))
        traits.reactionTime=incoming.shared.reactionTime??0;
      let number=2;
      while(used.has(id(name))){
        const existing=used.get(id(name));
        if(existing.traits===traits||existing.traits&&traits&&signature(existing.traits)===signature(traits))break;
        const suffix=' ('+(number++)+')';
        name=profile.name.slice(0,24-suffix.length).trimEnd()+suffix;
      }
      if(used.has(id(name))){skipped++;continue}
      if(name!==profile.name)renamed++;
      const added={name,traits};
      profiles.push(added);
      used.set(id(name),added);
    }
    return {profiles:validate(profiles),renamed,skipped};
  }
  return {coordinationModes,delayTicks,defaults,starter,fields,preferences,normalize,id,validate,lineup,lineupRows,load,save,pack,merge};
})();
if(typeof module!=='undefined')module.exports=BotProfiles;
