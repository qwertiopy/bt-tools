// PNG, JPEG and WebP are already compressed. Store the original bytes in a standard ZIP.
async function themeArchive({manifest,assets},preview){
  const index={...validateTheme(manifest),assets:[]};
  const files=new Map();
  for(const {id,name,file} of assets){
    const path='assets/'+id+'.'+imageTypes[file.type];
    index.assets.push({id,name,file:path});
    files.set(path,file);
  }
  files.set('theme.json',new Blob([JSON.stringify(index,null,2)]));
  files.set('preview.png',preview);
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
  return new File([...body,...directory,end],themeFolderName(index.name)+'.bttheme',{type:'application/octet-stream'});
}

async function readThemeArchive(file){
  const entries=new Map();
  const imagePath=/^assets\/asset-\d{1,7}\.(png|jpg|webp)$/;
  for(const entry of await zipEntries(file,{
    include:path=>path==='theme.json'||imagePath.test(path),maxEntries:128,maxTotal:1025*1024**2
  })){
    if(entries.has(entry.path))throw Error('Duplicate theme file.');
    entries.set(entry.path,entry);
  }
  const json=entries.get('theme.json');
  if(!json||json.length>1024**2)throw Error('Missing or oversized theme.json.');
  const data=JSON.parse(await (await json.read()).text());
  const manifest=validateTheme(data);
  if(!Array.isArray(data.assets)||data.assets.length>64)throw Error('Invalid theme image list.');
  const assets=[];
  for(const {id,name,file:path} of data.assets){
    const entry=entries.get(path);
    if(!entry||!imagePath.test(path)||entry.length>16*1024**2)throw Error('Missing or oversized theme image.');
    entries.delete(path);
    const type=Object.keys(imageTypes).find(key=>path.endsWith('.'+imageTypes[key]));
    assets.push({id,name,file:new File([await entry.read()],entry.name,{type})});
  }
  return {manifest,assets};
}
