const fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib');
const {createHash}=require('node:crypto');
const dir=process.argv[2],name=(process.argv[3]||'lordpearl').toLowerCase();
const seen=new Set(),groups=new Map();
let skipped=0;
for(const file of fs.readdirSync(dir)){
  if(!/\.btnks$/i.test(file))continue;
  let data;
  try{
    const bytes=fs.readFileSync(path.join(dir,file));
    const hash=createHash('sha256').update(bytes).digest('hex');
    if(seen.has(hash))continue;
    seen.add(hash);
    data=JSON.parse(zlib.inflateSync(bytes,{maxOutputLength:128*1024*1024}));
  }catch{skipped++;continue}
  if(data.replayHost?.toLowerCase()!==name)continue;
  const events=data.eventBuffer.filter(e=>['welcome','tank info'].includes(e.event)).sort((a,b)=>a.timeOffset-b.timeOffset);
  let cursor=0,id,config,prev,run;
  function flush(){
    if(!run||run.ticks<10)return;
    const key=[config.match_general_tankSpeed,Math.max(Math.abs(run.dx),Math.abs(run.dy)),run.diagonal?'diagonal':'straight'].join('/');
    if(!groups.has(key))groups.set(key,{files:new Set(),runs:0,ticks:0,ms:0,local:0,units:0});
    const g=groups.get(key);
    g.files.add(file);
    g.runs++;
    for(const k of ['ticks','ms','local','units'])g[k]+=run[k];
  }
  for(const record of data.binaryBuffer){
    while(events[cursor]?.timeOffset<=record.timeOffset){
      const e=events[cursor++];
      if(e.event==='welcome'){
        flush();run=prev=null;config=e.data.config;
      }else id=Object.entries(e.data.idPool||{}).find(([user])=>user.toLowerCase()===name)?.[1]??id;
    }
    if(!config||id==null)continue;
    // Only the fixed-width tank prefix is needed. Shot path extensions follow it.
    const b=record.data;
    let p;
    for(let i=4;i<4+8*b[3]&&i+7<b.length;i+=8){
      if((b[i]>>2)!==id)continue;
      p={x:b[i+1]*256+b[i+3],y:b[i+2]*256+b[i+4],clock:b[0]*65536+b[1]*256+b[2],local:record.timeOffset};
      break;
    }
    if(!p||!p.x||!p.y||!prev){
      flush();run=null;prev=p?.x&&p.y?p:null;continue;
    }
    const dx=p.x-prev.x,dy=p.y-prev.y,ms=prev.clock-p.clock,local=p.local-prev.local;
    prev=p;
    const diagonal=!!(dx&&dy);
    if(run&&(run.dx!==dx||run.dy!==dy)){flush();run=null}
    if(ms<20||ms>50||Math.hypot(dx,dy)>20||(!dx&&!dy)||(diagonal&&Math.abs(dx)!==Math.abs(dy))){
      flush();run=null;continue;
    }
    run??={dx,dy,diagonal,ticks:0,units:0,ms:0,local:0};
    run.ticks++;run.units+=Math.hypot(dx,dy);run.ms+=ms;run.local+=local;
  }
  flush();
}
console.log({unique:seen.size,skipped});
console.table([...groups].map(([key,g])=>{
  const [multiplier,axisStep,direction]=key.split('/');
  return {multiplier,axisStep,direction,replays:g.files.size,runs:g.runs,ticks:g.ticks,
    msPerTick:(g.ms/g.ticks).toFixed(3),blocksPerSec:(g.units*10/g.ms).toFixed(4),
    recorderBlocksPerSec:(g.units*10/g.local).toFixed(4)};
}));
