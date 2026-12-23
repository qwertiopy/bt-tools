// Cursor n shows the state after n ticks, ready to edit input n + 1.
function createTAS(arena,settings){
  const options=structuredClone(settings);
  let game=arena.create(options);
  if(!game.player)throw Error('Choose a team to edit your tank.');
  let frames=[];
  const history=[],checkpoints=new Map();
  const neutral={x:0,y:0,aimAngle:game.player.angleRaw*Math.PI/90,fire:false};
  const selected=()=>({...(frames[game.tick]??frames.at(-1)??neutral)});
  function advance(){
    if(game.tick>=frames.length)return false;
    arena.step(game,frames[game.tick]);
    if(game.tick%120===0&&!checkpoints.has(game.tick)){
      checkpoints.set(game.tick,arena.checkpoint(game));
      if(checkpoints.size>60)checkpoints.delete(checkpoints.keys().next().value);
    }
    return true;
  }
  function seek(index){
    if(!Number.isInteger(index)||index<0||index>frames.length)throw RangeError('Frame out of range');
    let best=game.tick<=index?game.tick:-1;
    for(const tick of checkpoints.keys())if(tick<=index&&tick>best)best=tick;
    if(best<0)game=arena.create(options);
    else if(best!==game.tick)game=arena.checkpoint(checkpoints.get(best));
    while(game.tick<index)advance();
  }
  function invalidate(index){
    for(const tick of checkpoints.keys())if(tick>index)checkpoints.delete(tick);
  }
  function remember(entry){
    history.push(entry);
    if(history.length>100)history.shift();
  }
  function edit(input,count=1,insert=false){
    if(!Number.isInteger(count)||count<1||count>1200)throw RangeError('Enter 1 to 1200 frames.');
    const index=game.tick;
    const added=input?Array(count).fill({...input}):[];
    const removed=frames.splice(index,insert?0:count,...added);
    if(!added.length&&!removed.length)return;
    remember({index,removed,count:added.length});
    invalidate(index);
    seek(index+added.length);
  }
  function undo(){
    const entry=history.pop();
    if(!entry)return;
    const {index,removed,count}=entry;
    if(entry.replace)frames=removed;
    else frames.splice(index,count,...removed);
    invalidate(index);
    seek(index);
  }
  // Live recording appends at the end and is undone in one action.
  function record(){
    seek(frames.length);
    const entry={index:frames.length,count:0,removed:[]};
    return input=>{
      if(!entry.count)remember(entry);
      frames.push({...input});
      entry.count++;
      advance();
    };
  }
  function serialize(){
    return JSON.stringify({format:'bt-tas-v1',fps:120,frames});
  }
  function load(text){
    const data=JSON.parse(text);
    if(data?.format!=='bt-tas-v1'||data.fps!==120||!Array.isArray(data.frames)||
       !data.frames.every(f=>f&&[-1,0,1].includes(f.x)&&[-1,0,1].includes(f.y)&&
        Number.isFinite(f.aimAngle)&&typeof f.fire==='boolean'))throw Error('Invalid TAS input file.');
    const inputs=data.frames.map(({x,y,aimAngle,fire})=>({x,y,aimAngle,fire}));
    remember({index:0,removed:frames,replace:true});
    frames=inputs;
    checkpoints.clear();
    game=arena.create(options);
  }
  async function replay(mapName){
    if(!frames.length)throw Error('Add at least one frame first.');
    // Record a fresh simulation without moving the editor or writing an autosave.
    const recordMatch=typeof module==='undefined'?recordArena:require('./recorder.js');
    const library=typeof module==='undefined'?ArenaReplays:require('../shared/arena-replays.js');
    const inputs=frames.slice(),match=arena.create(options),chunks=[];
    let latest;
    const session=recordMatch(match,arena,mapName,{append(meta,chunk){
      latest=meta;
      chunks.push(chunk);
    }});
    session.start(match.player);
    for(const input of inputs){
      const pending=session.step(input,match.player);
      if(pending){
        await pending;
        await new Promise(resolve=>setTimeout(resolve,0));
      }
    }
    await session.save(match.player);
    return library.assemble(latest,chunks);
  }
  return {seek,advance,edit,undo,selected,record,serialize,load,replay,
    get game(){return game},get length(){return frames.length},get canUndo(){return history.length>0}};
}
if(typeof module!=='undefined')module.exports=createTAS;
