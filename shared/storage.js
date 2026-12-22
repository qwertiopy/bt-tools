// Workspace handles and preferences shared by all BT Tools pages.
async function preference(key,value){
  const db=await new Promise((resolve,reject)=>{
    const req=indexedDB.open('replay-location',1);
    req.onupgradeneeded=()=>req.result.createObjectStore('preferences');
    req.onsuccess=()=>resolve(req.result);
    req.onerror=()=>reject(req.error);
  });
  try{
    return await new Promise((resolve,reject)=>{
      const tx=db.transaction('preferences',value!==undefined?'readwrite':'readonly');
      const store=tx.objectStore('preferences');
      const request=value===undefined?store.get(key):store.put(value,key);
      tx.oncomplete=()=>resolve(request.result);
      tx.onabort=()=>reject(tx.error);
    });
  }finally{db.close()}
}
const rememberFolder=handle=>preference('folder',handle);
async function folderPermission(handle,mode='readwrite',prompt=false){
  if(!handle)return false;
  const options={mode};
  const state=await handle.queryPermission(options);
  if(state==='granted')return true;
  if(!prompt)return false;
  if(await handle.requestPermission(options)==='granted')return true;
  throw Error('Folder access denied. Reconnect or choose another folder.');
}
async function pickFolder(id,mode='readwrite'){
  if(!globalThis.isSecureContext||typeof showDirectoryPicker!=='function')
    throw Error('Open this page in Edge or Chrome on localhost or HTTPS to choose a folder.');
  const handle=await showDirectoryPicker({id,mode});
  await folderPermission(handle,mode,true);
  return handle;
}
async function pickLibrary(){
  const handle=await pickFolder('replay-library');
  await rememberFolder(handle);
  return handle;
}
async function fileHash(file){
  const hash=await crypto.subtle.digest('SHA-256',await file.arrayBuffer());
  return Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
}
async function copyToFolder(folder,file){
  const clean=file.name.replace(/[<>:"/\\|?*\x00-\x1f]/g,'_');
  const dot=clean.lastIndexOf('.');
  let hash;
  for(let n=1;;n++){
    const name=n===1?clean:clean.slice(0,dot)+' ('+n+')'+clean.slice(dot);
    try{
      const current=await (await folder.getFileHandle(name)).getFile();
      if(current.size===file.size&&(hash??=await fileHash(file))===await fileHash(current))return name;
    }catch(err){
      if(err.name!=='NotFoundError')throw err;
      const target=await folder.getFileHandle(name,{create:true});
      const writer=await target.createWritable();
      await file.stream().pipeTo(writer);
      return name;
    }
  }
}
