// Single video track, constant frame rate, one contiguous chunk of samples.
// AVC baseline and realtime VP9 produce frames in presentation order.
function mp4Video(samples,config,width,height,fps){
  const text=s=>new TextEncoder().encode(s);
  const zero=n=>new Uint8Array(n);
  const u16=n=>Uint8Array.of(n>>>8,n);
  const u32=n=>Uint8Array.of(n>>>24,n>>>16,n>>>8,n);
  const join=(...parts)=>new Blob(parts);
  function box(type,...parts){
    const payload=join(...parts);
    return join(u32(payload.size+8),text(type),payload);
  }
  const full=(type,flags,...parts)=>box(type,u32(flags),...parts);
  const matrix=join(u32(65536),zero(12),u32(65536),zero(12),u32(0x40000000));
  const count=samples.length,scale=fps*1000,duration=count*1000;
  const avc=config.codec.startsWith('avc1');
  if(!count||avc&&!config.description)throw Error('The encoder returned incomplete video.');
  const ftyp=box('ftyp',text('isom'),u32(512),text('isomiso6mp41'+(avc?'avc1':'vp09')));
  const mdat=new Blob(samples.map(s=>s.bytes));
  if(mdat.size>=0xffffffff-8)throw Error('Export a shorter clip under 4 GB.');
  const mvhd=full('mvhd',0,zero(8),u32(scale),u32(duration),u32(65536),u16(256),zero(10),matrix,zero(24),u32(2));
  const tkhd=full('tkhd',7,zero(8),u32(1),zero(4),u32(duration),zero(16),matrix,u32(width*65536),u32(height*65536));
  const mdhd=full('mdhd',0,zero(8),u32(scale),u32(duration),u16(0x55c4),zero(2));
  const hdlr=full('hdlr',0,zero(4),text('vide'),zero(12),text('Video\0'));
  const dinf=box('dinf',full('dref',0,u32(1),full('url ',1)));
  const codec=avc?box('avcC',config.description):
    full('vpcC',0x01000000,Uint8Array.of(0,31,0x82,1,1,1,0,0));
  const entry=box(avc?'avc1':'vp09',zero(6),u16(1),zero(16),u16(width),u16(height),
    u32(0x480000),u32(0x480000),zero(4),u16(1),zero(32),u16(24),u16(65535),codec);
  const sizes=[],keys=[];
  samples.forEach((s,i)=>{
    sizes.push(u32(s.bytes.length));
    if(s.key)keys.push(u32(i+1));
  });
  const stbl=box('stbl',full('stsd',0,u32(1),entry),
    full('stts',0,u32(1),u32(count),u32(1000)),
    full('stsc',0,u32(1),u32(1),u32(count),u32(1)),
    full('stsz',0,u32(0),u32(count),new Blob(sizes)),
    full('stco',0,u32(1),u32(ftyp.size+8)),
    full('stss',0,u32(keys.length),new Blob(keys)));
  const minf=box('minf',full('vmhd',1,zero(8)),dinf,stbl);
  const moov=box('moov',mvhd,box('trak',tkhd,box('mdia',mdhd,hdlr,minf)));
  return new Blob([ftyp,box('mdat',mdat),moov],{type:'video/mp4'});
}

async function encodeMovie(from,to,paint,progress,signal){
  if(typeof VideoEncoder==='undefined')throw Error('MP4 encoding requires a recent Edge or Chrome on localhost or HTTPS.');
  const width=1280,height=720,fps=30;
  const base={width,height,framerate:fps,bitrate:4500000,latencyMode:'realtime'};
  let settings;
  for(const codec of [{codec:'avc1.42001f',avc:{format:'avc'}},{codec:'vp09.00.31.08'}]){
    const candidate={...base,...codec};
    if((await VideoEncoder.isConfigSupported(candidate)).supported){settings=candidate;break}
  }
  if(!settings)throw Error('This browser has no supported MP4 encoder.');
  const surface=document.createElement('canvas');
  surface.width=width;surface.height=height;
  const pen=surface.getContext('2d',{alpha:false});
  const samples=[];
  let failure,config=settings,lastTimestamp=-1;
  const encoder=new VideoEncoder({
    output(chunk,meta){
      if(chunk.timestamp<=lastTimestamp)failure=Error('Unexpected frame ordering.');
      lastTimestamp=chunk.timestamp;
      if(meta.decoderConfig)config=meta.decoderConfig;
      const bytes=new Uint8Array(chunk.byteLength);
      chunk.copyTo(bytes);
      samples.push({bytes,key:chunk.type==='key'});
    },
    error(err){failure=err}
  });
  try{
    encoder.configure(settings);
    const count=Math.ceil((to-from)*fps/1000);
    for(let i=0;i<count;i++){
      signal.throwIfAborted();
      if(failure)throw failure;
      paint(from+i*1000/fps,pen);
      const frame=new VideoFrame(surface,{timestamp:Math.round(i*1000000/fps)});
      try{encoder.encode(frame,{keyFrame:i%(2*fps)===0})}
      finally{frame.close()}
      if(i%8===0||encoder.encodeQueueSize>6){
        progress((i+1)/count);
        do{
          await new Promise(resolve=>setTimeout(resolve,0));
          signal.throwIfAborted();
          if(failure)throw failure;
        }while(encoder.encodeQueueSize>6);
      }
    }
    await encoder.flush();
    signal.throwIfAborted();
    if(failure)throw failure;
    if(samples.length!==count)throw Error('Incomplete export. Try a shorter clip.');
    return mp4Video(samples,config,width,height,fps);
  }finally{if(encoder.state!=='closed')encoder.close()}
}
