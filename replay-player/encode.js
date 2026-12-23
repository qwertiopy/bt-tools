// Pack the snapshot layout read by decode.js and tools/decoder.py.
const Btnks=(()=>{
  function integer(value,max,label,min=0){
    if(!Number.isInteger(value)||value<min||value>max)
      throw Error(label+' must be an integer from '+min+' to '+max+'.');
    return value;
  }
  // Older Arena recordings used 1 for every live tank and stored protection separately.
  function arenaState(tank){
    return tank.state===0?0:tank.shield?1:2;
  }
  function packFrame(frame,arena,duration){
    const {timeMs,tanks,paths}=frame;
    if(!Number.isFinite(timeMs)||!Array.isArray(tanks)||!Array.isArray(paths))throw Error('Invalid snapshot.');
    const clock=integer(frame.clockRaw??Math.max(0,Math.round(duration-timeMs)),0xffffff,'Clock');
    const data=[clock>>16,(clock>>8)&255,clock&255,integer(tanks.length,255,'Tank count')];
    function position(point){
      const x=integer(arena?Math.round(point.x):point.x,65535,'X coordinate');
      const y=integer(arena?Math.round(point.y):point.y,65535,'Y coordinate');
      data.push(x>>8,y>>8,x&255,y&255);
    }
    for(const tank of tanks){
      const id=integer(tank.id,63,'Tank ID'),state=integer(tank.state,3,'Tank state');
      data.push(id*4+(arena?arenaState(tank):state));
      position(tank);
      const angle=arena?((Math.round(tank.angleRaw)%180)+180)%180:tank.angleRaw;
      data.push(integer(tank.vxRaw??0,127,'X velocity',-128)+128,
        integer(tank.vyRaw??0,127,'Y velocity',-128)+128,integer(angle,255,'Angle'));
    }
    data.push(0);
    for(const path of paths){
      const type=integer(path.typeCode,15,'Weapon code'),team=integer(path.teamCode,15,'Team code');
      data.push(integer(path.actorId,255,'Actor ID'),type*16+team,
        integer(path.points?.length,255,'Path point count',2));
      for(const point of path.points){
        position(point);
        data.push(integer(arena?Math.round(point.timeRaw):point.timeRaw,255,'Path time'));
      }
    }
    const record={timeOffset:timeMs,data};
    // Keep the standard byte stream readable independently. Arena has
    // sub-unit positions and per-frame presentation data with no wire field.
    if(arena)record.btArena={
      cameraId:frame.cameraId??null,
      tanks:tanks.map(t=>[t.x,t.y,t.angleRaw,!!t.shield]),
      paths:paths.map(p=>[p.arenaDuration??null,p.points.map(q=>[q.x,q.y,q.timeRaw])])
    };
    return record;
  }
  // Arena autosaves use compact events. Expand them at export time so
  // existing JSON and earlier .btnks exports can be opened and repaired.
  function arenaEvents(meta,frames,duration){
    const stats=new Map();
    let index=0;
    return meta.eventBuffer.map(entry=>{
      const {event,timeOffset}=entry,data={...entry.data};
      if(event==='welcome'){
        const mapKey=meta.mapName||'Arena';
        const map={roof_spawns:[],red_spawns:[],blue_spawns:[],ffa_spawns:[],
          power_up_spawns:[],control_points:[],blue_flag_spawns:[],red_flag_spawns:[],
          force_field_spawns:[],...data.map};
        const shields=frames.some(f=>f.tanks.some(t=>t.shield));
        const config={mode:meta.gameMode,matchDarkMode:null,visionOverlay:null,
          weapons:{},mapKeys:[mapKey],match_general_matchTime:duration/60000,
          match_general_voteTime:0,match_general_tankSize:1,match_general_tankSpeed:1,
          match_general_respawnTime:5,match_general_spawnProtect:shields?4:0,
          match_general_friendlyFire:false,match_regular_speed:4.25,match_regular_maxBounce:1,
          match_rapid_speed:7.25,match_rapid_maxBounce:1,
          match_sniper_warmup:.5,match_sniper_cooldown:.5,...data.config};
        // Old exports supplied a four-second default even after unprotected respawns.
        if(meta.arenaTeamCodes==='native'&&!shields&&config.match_general_spawnProtect===4&&
          frames.some((f,i)=>f.tanks.some(t=>t.state===0&&
            frames[i+1]?.tanks.some(next=>next.id===t.id&&next.state===1&&next.shield===false))))
          config.match_general_spawnProtect=0;
        return {...entry,data:{mapKey,mapNames:[mapKey],matchID:meta.matchID,blue:0,red:0,
          clock:duration,powerups:[],hazards:{},portals:[],blueValid:true,redValid:true,
          stealth:false,...data,map,config}};
      }
      if(event==='tank info'){
        while(index+1<frames.length&&frames[index+1].timeMs<=timeOffset)index++;
        const snapshot=new Map(frames[index].tanks.map(t=>[t.id,t]));
        const tanks=[],objects=[];
        for(const [name,id] of Object.entries(data.idPool)){
          const state=snapshot.get(id),info=data.tanks[name];
          if(!state||!['b','r'].includes(info?.team))throw Error('Missing Arena tank data for '+name+'.');
          const score=stats.get(name)?.id===id?stats.get(name):{id,kills:0,deaths:0,streak:0};
          stats.set(name,score);
          tanks.push([name,{displayName:name,guest:true,vip:false,bot:name!==meta.replayHost,
            turnSticker:true,killStreak:score.streak,...info,
            appearance:{arm:0,decal:0,sticker:0,explosion:0,...info.appearance},
            completedGame:{kills:score.kills,deaths:score.deaths,...info.completedGame}}]);
          objects.push([name,{x:state.x,y:state.y,a:state.angleRaw*2,
            dX:1,dY:1,vX:0,vY:0,collision:{t:0,b:0,l:0,r:0},...data.tankObjects?.[name],o:arenaState(state)}]);
        }
        data.tanks=Object.fromEntries(tanks);
        data.tankObjects=Object.fromEntries(objects);
      }else if(event==='death'){
        const killer=stats.get(data.killer),victim=stats.get(data.username);
        if(!killer||!victim)throw Error('A death references a tank missing from the Arena roster.');
        data.kk=++killer.kills;
        data.ks=++killer.streak;
        data.ud=++victim.deaths;
        data.uks=victim.streak;
        victim.streak=0;
        data.weapon=({Regular:'re',Rapid:'ra',Sniper:'sn'})[data.weapon]??data.weapon;
      }else if(event==='power up')data.key=data.key.toLowerCase();
      return {...entry,data};
    });
  }
  function pack(replay){
    const {frames,unknownFrames=[],binaryBuffer:unused,...meta}=replay;
    if(!Array.isArray(frames)||!frames.length||!Array.isArray(meta.eventBuffer)||!Array.isArray(unknownFrames))
      throw Error('Expected a decoded replay with snapshots and events.');
    meta.replayVersion??='1.0.3';
    if(!['1.0.2','1.0.3'].includes(meta.replayVersion))throw Error('Unsupported replay version.');
    const arena=meta.arenaVersion===1;
    const duration=meta.matchLength??frames.at(-1).timeMs;
    if(arena){
      meta.gameMode??='tdm';
      meta.startTime??=Date.now()-duration;
      meta.key??=crypto.getRandomValues(new Uint32Array(1))[0];
      meta.matchID??='arena-'+meta.key;
      meta.gameServer??='local';
      meta.eventBuffer=arenaEvents(meta,frames,duration);
      // Before this revision Arena stored Blue/Red as 1/2 instead of 0/1.
      meta.arenaTeamCodes='native';
      meta.aimBuffer??=[];
      meta.weaponBuffer??=[];
      meta.abilityBuffer??=[];
      meta.respawnBuffer??=[];
    }
    const binaryBuffer=new Array(frames.length+unknownFrames.length);
    function put(index,record){
      integer(index,binaryBuffer.length-1,'Snapshot index');
      if(index in binaryBuffer)throw Error('Duplicate snapshot index '+index+'.');
      binaryBuffer[index]=record;
    }
    for(const {index,record} of unknownFrames){
      if(record===undefined)throw Error('Unknown snapshot is missing its original data.');
      put(index,record);
    }
    let next=0;
    for(const frame of frames){
      while(next in binaryBuffer)next++;
      const index=frame.index??next;
      try{
        const source=arena&&replay.arenaTeamCodes!=='native'&&frame.paths.length?
          {...frame,paths:frame.paths.map(p=>({...p,teamCode:p.teamCode-1}))}:frame;
        put(index,packFrame(source,arena,duration));
      }
      catch(error){throw Error('Snapshot '+index+': '+error.message)}
    }
    return {...meta,binaryBuffer};
  }
  async function encode(replay,name){
    if(typeof CompressionStream==='undefined')throw Error('This browser does not support .btnks compression.');
    const source=new Blob([JSON.stringify(pack(replay))]);
    if(source.size>128*1024*1024)throw Error('Replay exceeds the player’s 128 MB decompressed size limit.');
    const stream=source.stream().pipeThrough(new CompressionStream('deflate'));
    const blob=await new Response(stream).blob();
    const base=String(name||replay.mapName||'Replay').replace(/\.(json|btnks)$/i,'').replace(/[<>:"/\\|?*]/g,'_');
    return new File([blob],base+'.btnks',{type:'application/octet-stream'});
  }
  return {packFrame,pack,encode};
})();
if(typeof module!=='undefined')module.exports=Btnks;
