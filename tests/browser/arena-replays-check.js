async function checkArenaReplay(){
  const game=Arena.create(),recording=recordArena(game,Arena,'Storage check');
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
    await ArenaReplays.remove(recording.id);
    recording.step({x:0,y:0},game.player);
    let rejected=false;
    try{await recording.save(game.player)}catch{rejected=true}
    if(!rejected||(await matches()).length)throw Error('Deleted replay reappeared');
  }finally{await ArenaReplays.remove(recording.id)}
}
const statusLine=document.querySelector('p');
checkArenaReplay().then(()=>statusLine.textContent='Passed · Two autosaves, pause, JSON playback and deletion',
  error=>statusLine.textContent='Failed · '+error.message);
