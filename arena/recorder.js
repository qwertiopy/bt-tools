// Record simulation time, never wall-clock pauses or chat.
function recordArena(game,arena,mapName,storage=ArenaReplays){
  const started=Date.now(),id=crypto.randomUUID?.()||crypto.getRandomValues(new Uint32Array(4)).join('-');
  const stamp=new Date(started).toISOString().replace(/[:T]/g,'-').slice(0,19);
  const name='Arena '+stamp+' '+mapName.replace(/[<>:"/\\|?*]/g,'_')+'.json';
  const ids=new WeakMap(),live=new Map(),pickups=[];
  let serial=0,ticks=0,index=0,part=0,lastSaved=-1,lastFrame=-1,roster='';
  let frames=[],events=[],packets=[],pending=Promise.resolve();
  const ms=()=>Math.round(ticks*1000/120);
  const round=x=>Math.round(x*100)/100;
  const xy=p=>({x:round(p.x),y:round(p.y)});
  function actor(tank){
    if(!ids.has(tank))ids.set(tank,++serial);
    return ids.get(tank);
  }
  function event(event,data){
    events.push({timeOffset:ms(),event,data});
  }
  function snapshot(camera){
    if(lastFrame===ticks)return;
    lastFrame=ticks;
    const tanks=game.tanks.map(t=>({id:actor(t),state:t.respawnTicks?0:t.shield?1:2,...xy(t),
      angleRaw:round(t.angleRaw),shield:!!t.shield}));
    frames.push({index:index++,timeMs:ms(),tanks,paths:[],cameraId:camera?actor(camera):null});
  }
  function finish(entry){
    const {path,timeMs,shot}=entry;
    const duration=ms()-timeMs;
    if(shot){
      const end={...xy(shot),timeRaw:duration*.03};
      return {timeMs,path:{...path,points:[...path.points,end]}};
    }
    return {timeMs,path:{...path,arenaDuration:duration}};
  }
  function capture(camera){
    const signature=game.tanks.map(t=>actor(t)+t.team).join(',');
    if(signature!==roster){
      roster=signature;
      event('tank info',{idPool:Object.fromEntries(game.tanks.map(t=>[t.name,actor(t)])),
        tanks:Object.fromEntries(game.tanks.map(t=>[t.name,{team:t.team}]))});
      snapshot(camera);
    }
    game.pickups.forEach(({x,y,delay},id)=>{
      if(pickups[id]===!delay)return;
      pickups[id]=!delay;
      event(delay?'power up gone':'power up',{id,x,y,key:'Rapid'});
    });
    const seen=new Set();
    function track(key,tank,code,points,shot){
      seen.add(key);
      if(live.has(key))return live.get(key);
      snapshot(camera);
      const path={actorId:actor(tank),teamCode:tank.team==='b'?1:2,typeCode:code,
        points:points.map(p=>({...xy(p),timeRaw:0}))};
      const entry={timeMs:ms(),path,shot,bounces:shot?.bounces};
      live.set(key,entry);
      return entry;
    }
    for(const shot of game.shots){
      const entry=track(shot,shot.source,shot.code,[shot],shot);
      if(entry.bounces!==shot.bounces){
        entry.path.points.push({...xy(shot),timeRaw:(ms()-entry.timeMs)*.03});
        entry.bounces=shot.bounces;
      }
    }
    for(const bot of game.bots){
      if(!bot.lock)continue;
      for(const beam of bot.lock.beams)track(beam,bot,7,[bot.lock.origin,beam.end]);
    }
    for(const [key,entry] of live){
      if(seen.has(key))continue;
      packets.push(finish(entry));
      live.delete(key);
    }
    if(ticks%4===0||events.at(-1)?.timeOffset===ms())snapshot(camera);
  }
  event('welcome',{map:arena.level,config:{match_general_spawnProtect:game.timers.protection,
    match_general_respawnTime:game.timers.respawn}});
  game.onDeath=(victim,killer,code)=>{
    event('death',{username:victim.name,killer:killer.name,userPos:xy(victim),
      weapon:code===7?'Sniper':code===3?'Rapid':'Regular'});
    event('kill count',{blue:game.score[0],red:game.score[1]});
  };
  function save(camera){
    if(!ticks||lastSaved===ticks)return pending;
    snapshot(camera);
    const meta={id,started,name,mapName,host:game.human?.name||'Spectator',duration:ms(),
      score:game.score.slice(),part:part++,active:Array.from(live.values(),finish)};
    const chunk={frames,events,packets};
    frames=[];events=[];packets=[];
    lastSaved=ticks;
    pending=pending.then(()=>storage.append(meta,chunk));
    return pending;
  }
  return {id,save,get ticks(){return ticks},start:camera=>capture(camera),
    step(input,camera){
      ticks++;
      arena.step(game,input);
      capture(camera);
      if(ticks%600===0)return save(camera);
    }};
}
if(typeof module!=='undefined')module.exports=recordArena;
