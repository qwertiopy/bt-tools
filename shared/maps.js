const byId=id=>document.getElementById(id);
const tool=document.body.dataset.tool;
const frame=document.querySelector('iframe'),picker=document.querySelector('dialog');
let api,mapName='Untitled',timer;
const versions=tool==='editor'?editorVersions('map',
  ()=>({name:mapName,value:api.snapshot()}),
  ({value,name})=>load(value,name)
):null;
function notice(text){
  byId('notice').textContent=text;byId('notice').hidden=false;
  clearTimeout(timer);timer=setTimeout(()=>byId('notice').hidden=true,6000);
}
function action(fn){
  return async()=>{
    try{
      if(!api)throw Error('Waiting for the map tool to start.');
      await fn();
    }catch(e){if(e.name!=='AbortError')notice(e.message)}
  };
}
function load(value,name){
  const previous=mapName;
  mapName=name||'Untitled';
  try{api.load(value)}catch(e){mapName=previous;throw e}
  document.title=mapName+' · BT Tools';
  notice('Opened '+mapName);
}
async function importMap(file){
  if(tool==='analyser'&&/\.btmatrix$/i.test(file.name)){
    await api.loadMatrix(file);
    mapName=file.name.replace(/\.btmatrix$/i,'');
    document.title=mapName+' · BT Tools';
    notice('Opened '+mapName+' with position matrix');
    return;
  }
  if(file.size>8*1024*1024)throw Error('Map exceeds 8 MB.');
  const name=file.name.replace(/\.(json|tilemap|map)$/i,'');
  const value=await api.readFile(file);
  load(value,name);
}
async function openFile(handle){
  const file=await handle.getFile();
  await importMap(file);
  BT.recent(tool,mapName,{file:file.name});
}
byId('importMap').onclick=()=>byId('mapFile').click();
const source=byId('mapSource'),pasteError=byId('pasteError');
byId('pasteMap').ontoggle=e=>{if(e.target.open)source.focus()};
source.oninput=()=>pasteError.hidden=true;
byId('loadPasted').onclick=()=>{
  try{
    if(!api)throw Error('Waiting for the map tool to start.');
    const value=parseCopiedMap(source.value);
    load(value,'Pasted map');
    picker.close();
    source.value='';
    pasteError.hidden=true;
    byId('pasteMap').open=false;
  }catch(e){
    pasteError.textContent=e.message;
    pasteError.hidden=false;
  }
};
byId('mapFile').onchange=action(async()=>{
  const input=byId('mapFile'),file=input.files[0];
  input.value='';
  if(!file)return;
  picker.close();
  await importMap(file);
});
byId('exportMap').onclick=action(async()=>{
  picker.close();
  if(byId('mapFormat').value==='matrix'){
    const blob=await api.exportMatrix();
    BT.download(new File([blob],mapName.replace(/[<>:"/\\|?*]/g,'_')+'.btmatrix',{type:'application/gzip'}));
    return;
  }
  const binary=byId('mapFormat').value==='binary';
  const data=binary?api.binary():JSON.stringify(api.game(),null,2);
  const name=mapName.replace(/[<>:"/\\|?*]/g,'_')+(binary?'.tilemap':'.json');
  BT.download(new File([data],name,{type:binary?'application/octet-stream':'application/json'}));
});
async function mapsFolder(){
  const folder=await rememberFolder();
  if(!await folderPermission(folder,'read'))throw Error('Connect a workspace under Tools to browse saved maps.');
  return folder.getDirectoryHandle('Maps');
}
byId('openMap').onclick=action(async()=>{
  const list=picker.querySelector('section');
  list.replaceChildren();picker.showModal();
  byId('message').textContent='No saved maps yet.';
  try{
    const maps=await mapsFolder();
    for await(const handle of maps.values()){
      if(handle.kind!=='file'||!(/\.(json|tilemap|map)$/i.test(handle.name)||tool==='analyser'&&/\.btmatrix$/i.test(handle.name)))continue;
      const button=document.createElement('button');
      button.textContent=handle.name;
      button.onclick=action(async()=>{picker.close();await openFile(handle)});
      list.append(button);
    }
    if(list.childElementCount)byId('message').textContent='Open a saved map';
  }catch(e){if(e.name!=='NotFoundError')byId('message').textContent=e.message}
});
byId('switch').onclick=action(()=>BT.send(tool==='editor'?'analyser':'editor',api.read(),mapName));
function save(report){
  return action(async()=>{
    const value=report?api.report():api.read();
    const name=prompt('Save a copy as',mapName+(report?' analysis':''))?.trim();
    if(!name)return;
    const file=new File([JSON.stringify(value)],name.replace(/\.json$/i,'')+'.json',{type:'application/json'});
    const saved=await BT.save(report?'Analysis':'Maps',file);
    if(!report){
      mapName=name;api.saved?.(value);
      versions?.changed();
      if(saved.name)BT.recent(tool,name,{file:saved.name});
    }
    notice(saved.message);
  });
}
byId('saveMap').onclick=save(false);
byId('storeMap').onclick=action(async()=>{
  const name=prompt('Map name',mapName)?.trim();
  if(!name)return;
  picker.close();
  await MapLibrary.store(name,api.game());
  notice('Saved '+name+' to Library → Maps');
});
if(byId('report'))byId('report').onclick=save(true);
async function palette(){
  const pack=await preference('activeTheme').catch(()=>null);
  if(pack?.manifest?.colors)api.palette(pack.manifest.colors);
}
if(typeof BroadcastChannel!=='undefined')new BroadcastChannel('replay-theme').onmessage=()=>{if(api)palette()};
async function start(){
  // Check frequently during the first few frames, then back off for slow loads.
  for(let i=0;i<200&&!api;i++){
    api=frame.contentWindow.btMap;
    if(!api)await new Promise(resolve=>setTimeout(resolve,i<10?16:60));
  }
  if(!api)throw Error('Could not start the map tool. Reload this page to retry.');
  await palette();
  const file=new URLSearchParams(location.search).get('file');
  const transfer=BT.receive();
  let resumed=false;
  if(versions){
    resumed=await versions.start(!transfer,!!file);
    api.changed=()=>queueMicrotask(()=>versions.changed());
    api.opened=name=>{
      mapName=name.replace(/\.(json|tilemap|map)$/i,'');
      document.title=mapName+' · BT Tools';
    };
  }
  if(transfer){
    const {value,name}=transfer;
    load(value,name);
  }else if(file&&!resumed)await openFile(await (await mapsFolder()).getFileHandle(file));
  else BT.recent(tool,'Launch');
}
async function initialise(){
  const stage=byId('editorStage');
  try{
    await start();
    if(stage)await api.synced();
  }catch(e){
    if(stage&&!api){
      byId('editorLoading').textContent=e.message;
      stage.removeAttribute('aria-busy');
      return;
    }
    notice(e.message);
  }
  if(!stage)return;
  byId('editorLoading').hidden=true;
  stage.setAttribute('aria-busy','false');
  frame.inert=false;
  byId('mapActions').inert=false;
}
BTPage.waitFor(initialise());
