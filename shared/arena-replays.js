// Append short chunks so an autosave never copies the entire match.
const ArenaReplays=(()=>{
  let connection;
  function open(){
    if(!connection)connection=new Promise((resolve,reject)=>{
      const request=indexedDB.open('bt-arena-replays',1);
      request.onupgradeneeded=()=>{
        request.result.createObjectStore('matches');
        request.result.createObjectStore('chunks');
      };
      request.onsuccess=()=>resolve(request.result);
      request.onerror=()=>reject(request.error);
    });
    return connection;
  }
  async function transaction(mode,run){
    const db=await open();
    return new Promise((resolve,reject)=>{
      const tx=db.transaction(['matches','chunks'],mode);
      tx.onabort=()=>reject(tx.error||Error('Replay storage unavailable.'));
      const result=run(tx.objectStore('matches'),tx.objectStore('chunks'));
      tx.oncomplete=()=>resolve(result?.());
    });
  }
  const range=id=>IDBKeyRange.bound([id,0],[id,Infinity]);
  function append(meta,chunk){
    return transaction('readwrite',(matches,chunks)=>{
      // Do not recreate a recording deleted from the library in another tab.
      const previous=matches.get(meta.id);
      previous.onsuccess=()=>{
        if((previous.result?.part??-1)!==meta.part-1){
          matches.transaction.abort();
          return;
        }
        chunks.add(chunk,[meta.id,meta.part]);
        matches.put(meta,meta.id);
      };
    });
  }
  function list(){
    return transaction('readonly',matches=>{
      const request=matches.getAll();
      return ()=>request.result.sort((a,b)=>b.started-a.started);
    });
  }
  function remove(id){
    return transaction('readwrite',(matches,chunks)=>{
      matches.delete(id);
      chunks.delete(range(id));
    });
  }
  function assemble(meta,chunks){
    const frames=[],eventBuffer=[],packets=[];
    for(const chunk of chunks){
      for(const frame of chunk.frames)frames.push({...frame,paths:[]});
      eventBuffer.push(...chunk.events);
      packets.push(...chunk.packets);
    }
    const byTime=new Map(frames.map(frame=>[frame.timeMs,frame]));
    for(const {timeMs,path} of [...packets,...meta.active]){
      byTime.get(timeMs).paths.push(path);
    }
    return {arenaVersion:1,startTime:meta.started,mapName:meta.mapName,replayHost:meta.host,matchLength:meta.duration,
      frames,eventBuffer,unknownFrames:[]};
  }
  async function file(id){
    const [meta,chunks]=await transaction('readonly',(matches,store)=>{
      const info=matches.get(id),parts=store.getAll(range(id));
      return ()=>[info.result,parts.result];
    });
    if(!meta||chunks.length!==meta.part+1)throw Error('Arena replay is missing or incomplete.');
    return new File([JSON.stringify(assemble(meta,chunks))],meta.name,{type:'application/json'});
  }
  return {append,list,remove,file,assemble};
})();
if(typeof module!=='undefined')module.exports=ArenaReplays;
