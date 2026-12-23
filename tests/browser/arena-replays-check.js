async function checkArenaReplay(){
  const game=Arena.create({protection:0}),recording=recordArena(game,Arena,'Storage check');
  const matches=async()=>(await ArenaReplays.list()).filter(m=>m.id===recording.id);
  recording.start(game.player);
  try{
    for(let i=0;i<1260;i++){
      const save=recording.step({x:0,y:0,fire:i%120===0},game.player);
      if(save)await save;
    }
    await recording.save(game.player);
    const entries=await matches();
    if(entries.length!==1||entries[0].duration!==10500)throw Error('Expected one updated match');
    const data=await readReplay(await ArenaReplays.file(recording.id));
    if(data.frames.at(-1).timeMs!==10500||!data.frames.some(f=>f.paths.length))
      throw Error('Incomplete replay');
    const encoded=await Btnks.encode(data);
    const reopened=await readReplay(encoded);
    if(reopened.unknownFrames.length||reopened.frames.length!==data.frames.length||
        reopened.frames.at(-1).cameraId!==data.frames.at(-1).cameraId||
        reopened.frames.flatMap(f=>f.paths).length!==data.frames.flatMap(f=>f.paths).length)
      throw Error('Incomplete .btnks round trip');
    const welcome=reopened.eventBuffer.find(e=>e.event==='welcome').data;
    const roster=reopened.eventBuffer.find(e=>e.event==='tank info').data;
    if(welcome.config.match_general_spawnProtect!==0||
       Object.values(roster.tankObjects).some(t=>t.o!==2)||
       reopened.frames.some(f=>f.tanks.some(t=>t.state===1||t.shield)))
      throw Error('Unexpected spawn protection');
    if(welcome.config.matchDarkMode!==null||!welcome.mapNames.length||
       Object.keys(roster.idPool).some(name=>!roster.tankObjects[name]||!roster.tanks[name].appearance))
      throw Error('Incomplete client initialization events');
    await ArenaReplays.remove(recording.id);
    recording.step({x:0,y:0},game.player);
    let rejected=false;
    try{await recording.save(game.player)}catch{rejected=true}
    if(!rejected||(await matches()).length)throw Error('Deleted replay reappeared');
  }finally{await ArenaReplays.remove(recording.id)}
}
const statusLine=document.querySelector('p');
checkArenaReplay().then(()=>statusLine.textContent='Passed · Two autosaves, pause, JSON and .btnks playback and deletion',
  error=>statusLine.textContent='Failed · '+error.message);
