// Archive paths never become local directory names.
async function limitedBlob(stream,limit){
  const chunks=[];
  let size=0;
  const reader=stream.getReader();
  for(;;){
    const {value,done}=await reader.read();
    if(done)return new Blob(chunks);
    size+=value.length;
    if(size>limit){
      await reader.cancel();
      throw Error('Decompressed file exceeds the size limit.');
    }
    chunks.push(value);
  }
}

const crcTable=Uint32Array.from({length:256},(_,n)=>{
  for(let i=0;i<8;i++)n=(n>>>1)^((n&1)?0xedb88320:0);
  return n;
});
function crc32(bytes){
  let crc=-1;
  for(const b of bytes)crc=(crc>>>8)^crcTable[(crc^b)&255];
  return (crc^-1)>>>0;
}

async function zipEntries(file,{include,maxEntries=65534,maxTotal=1024**3}={}){
  const view=async (start,length)=>new DataView(await file.slice(start,start+length).arrayBuffer());
  const tail=await view(Math.max(0,file.size-65557),65557);
  let pos=tail.byteLength-22;
  while(pos>=0&&(tail.getUint32(pos,true)!==0x06054b50||
    pos+22+tail.getUint16(pos+20,true)!==tail.byteLength))pos--;
  if(pos<0)throw Error('Invalid ZIP directory.');
  const count=tail.getUint16(pos+10,true),size=tail.getUint32(pos+12,true);
  const offset=tail.getUint32(pos+16,true);
  if(tail.getUint32(pos+4,true)||count===65535||size>32*1024*1024||offset+size>file.size)
    throw Error('Use a single standard ZIP archive under 4 GB.');
  if(count>maxEntries)throw Error('Too many ZIP entries.');
  const dir=await view(offset,size);
  const results=[];
  let i=0,total=0;
  for(let n=0;n<count;n++){
    const u16=k=>dir.getUint16(i+k,true),u32=k=>dir.getUint32(i+k,true);
    if(u32(0)!==0x02014b50)throw Error('Invalid ZIP entry.');
    const path=new TextDecoder().decode(new Uint8Array(dir.buffer,i+46,u16(28)));
    const name=path.split(/[\\/]/).pop();
    const flags=u16(8),method=u16(10),check=u32(16),packed=u32(20),length=u32(24),start=u32(42);
    i+=46+u16(28)+u16(30)+u16(32);
    if(include?!include(path):(!/\.(btnks|json)$/i.test(name)||name.startsWith('._')||path.startsWith('__MACOSX/')))continue;
    total+=length;
    if(total>maxTotal)throw Error('Archive exceeds the unpacked size limit.');
    results.push({name,path,length,async read(){
      if(flags&1||![0,8].includes(method))throw Error('Use unencrypted ZIP with Store or Deflate.');
      if(length>128*1024*1024)throw Error('Replay exceeds 128 MB.');
      const header=await view(start,30);
      if(header.getUint32(0,true)!==0x04034b50)throw Error('Invalid ZIP header.');
      const from=start+30+header.getUint16(26,true)+header.getUint16(28,true);
      if(from+packed>offset)throw Error('Truncated entry.');
      const input=file.slice(from,from+packed);
      const result=method===0?input:await limitedBlob(input.stream().pipeThrough(new DecompressionStream('deflate-raw')),length);
      if(result.size!==length||crc32(new Uint8Array(await result.arrayBuffer()))!==check)
        throw Error('ZIP checksum failed.');
      return new File([result],name);
    }});
  }
  if(!results.length&&!include)throw Error('No .btnks or .json files in ZIP.');
  return results;
}

// Store original file bytes with standard ZIP headers and CRCs.
async function zipArchive(files,filename){
  const body=[],directory=[];
  let offset=0,size=0;
  for(const [path,file] of files){
    const name=new TextEncoder().encode(path);
    const local=new DataView(new ArrayBuffer(30)),central=new DataView(new ArrayBuffer(46));
    local.setUint32(0,0x04034b50,true);
    local.setUint16(4,20,true);
    local.setUint16(12,33,true); // 1980-01-01
    local.setUint32(14,crc32(new Uint8Array(await file.arrayBuffer())),true);
    local.setUint32(18,file.size,true);
    local.setUint32(22,file.size,true);
    local.setUint16(26,name.length,true);
    central.setUint32(0,0x02014b50,true);
    central.setUint16(4,20,true);
    new Uint8Array(central.buffer,6,26).set(new Uint8Array(local.buffer,4));
    central.setUint32(42,offset,true);
    body.push(local,name,file);
    directory.push(central,name);
    offset+=30+name.length+file.size;
    size+=46+name.length;
  }
  const end=new DataView(new ArrayBuffer(22));
  end.setUint32(0,0x06054b50,true);
  end.setUint16(8,files.size,true);
  end.setUint16(10,files.size,true);
  end.setUint32(12,size,true);
  end.setUint32(16,offset,true);
  return new File([...body,...directory,end],filename,{type:'application/octet-stream'});
}
