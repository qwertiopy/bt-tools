const BotProfileFile=(()=>{
  const limit=2*1024*1024;
  async function write(draft,index){
    const profiles=index==null?draft.profiles:[draft.profiles[index]];
    const data=BotProfiles.pack({shared:draft.shared,profiles});
    const json=new Blob([JSON.stringify(data)]);
    if(json.size>limit)throw Error('Profiles exceed 2 MB. Export individual bots instead.');
    const label=index==null?'Arena bots':'Bot - '+profiles[0].name.replace(/[<>:"/\\|?*\x00-\x1f]/g,'_');
    return zipArchive(new Map([['profiles.json',json]]),label+'.btbots');
  }
  async function read(file){
    if(file.size>limit+65536)throw Error('Bot profile file is too large.');
    const entries=await zipEntries(file,{maxEntries:1,maxTotal:limit,include:path=>path==='profiles.json'});
    if(entries.length!==1)throw Error('Choose a .btbots file containing profiles.json.');
    const json=await entries[0].read();
    try{return JSON.parse(await json.text())}
    catch{throw Error('Invalid profiles.json in bot profile file.')}
  }
  return {read,write};
})();
