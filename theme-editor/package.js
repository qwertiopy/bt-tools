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
  return zipArchive(files,themeFolderName(index.name)+'.bttheme');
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
