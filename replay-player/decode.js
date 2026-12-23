// Mirror tools/decoder.py so the standalone viewer can open compressed replays offline.
function decodeFrame(record,index) {
  const bytes=record?.data;
  if(!Array.isArray(bytes) || !bytes.every(b=>Number.isInteger(b)&&b>=0&&b<=255)
      || !Number.isFinite(record.timeOffset))throw Error('invalid snapshot');
  const end=4+8*bytes[3];
  if(bytes.length<5 || bytes.length<=end)throw Error('truncated snapshot');
  const tanks=[],paths=[];
  for(let i=4;i<end;i+=8){
    const [flags,xh,yh,xl,yl,vx,vy,angleRaw]=bytes.slice(i,i+8);
    tanks.push({id:flags>>2,state:flags&3,x:xh*256+xl,y:yh*256+yl,vxRaw:vx-128,vyRaw:vy-128,angleRaw});
  }
  if(bytes[end])throw Error('unrecognised snapshot extension');
  let offset=end+1;
  while(offset<bytes.length){
    const byteOffset=offset;
    if(bytes.length-offset<3)throw Error('truncated path header');
    const actorId=bytes[offset++],flags=bytes[offset++],count=bytes[offset++];
    if(count<2 || bytes.length-offset<count*5)throw Error('invalid path length');
    const points=[];
    for(let j=0;j<count;j++){
      const [xh,yh,xl,yl,timeRaw]=bytes.slice(offset,offset+5);
      points.push({x:xh*256+xl,y:yh*256+yl,timeRaw});
      offset+=5;
    }
    paths.push({byteOffset,actorId,typeCode:flags>>4,teamCode:flags&15,points});
  }
  const frame={index,timeMs:record.timeOffset,clockRaw:bytes[0]*65536+bytes[1]*256+bytes[2],tanks,paths};
  const extra=record.btArena;
  if(extra){
    frame.cameraId=extra.cameraId;
    tanks.forEach((tank,i)=>{
      const [x,y,angleRaw,shield]=extra.tanks[i];
      if(![x,y,angleRaw].every(Number.isFinite))throw Error('Invalid arena tank');
      Object.assign(tank,{x,y,angleRaw,shield:!!shield});
    });
    paths.forEach((path,i)=>{
      const [duration,points]=extra.paths[i];
      if(Number.isFinite(duration))path.arenaDuration=duration;
      path.points.forEach((point,j)=>{
        const [x,y,timeRaw]=points[j];
        if(![x,y,timeRaw].every(Number.isFinite))throw Error('Invalid arena path');
        Object.assign(point,{x,y,timeRaw});
      });
    });
  }
  return frame;
}
async function readReplay(file,validateOnly=false) {
  if(/\.json$/i.test(file.name)){
    const data=JSON.parse(await file.text());
    if(!Array.isArray(data?.frames)||!data.frames.length||!Array.isArray(data.eventBuffer))
      throw Error('Invalid replay JSON.');
    return data;
  }
  if(!/\.btnks$/i.test(file.name))throw Error('Choose a .btnks replay or decoded .json file.');
  if(typeof DecompressionStream==='undefined')throw Error('This browser cannot decompress .btnks files. Import a JSON export from tools/decoder.py.');
  let data;
  try{
    const stream=file.stream().pipeThrough(new DecompressionStream('deflate'));
    data=JSON.parse(await (await limitedBlob(stream,128*1024*1024)).text());
  }catch{
    throw Error('Cannot read this .btnks file. It may be damaged or incomplete.');
  }
  if(!['1.0.2','1.0.3'].includes(data?.replayVersion))throw Error('Unsupported replay version '+(data?.replayVersion??'(missing)'));
  if(!Array.isArray(data.binaryBuffer))throw Error('Missing replay snapshots.');
  if(validateOnly){
    if(!data.binaryBuffer.length||!Array.isArray(data.eventBuffer))throw Error('Missing snapshots or events.');
    return;
  }
  const frames=[],unknownFrames=[];
  data.binaryBuffer.forEach((record,index)=>{
    try{frames.push(decodeFrame(record,index))}
    catch(err){unknownFrames.push({index,reason:err.message,record})}
  });
  const {binaryBuffer,...metadata}=data;
  return {...metadata,frames,unknownFrames};
}
if(typeof module!=='undefined')module.exports={decodeFrame};
