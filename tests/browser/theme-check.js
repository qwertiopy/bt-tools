const log=message=>document.querySelector('pre').textContent+=message+'\n';
log('System folder picker available · '+(typeof showDirectoryPicker==='function'));
document.querySelector('button').onclick=async function(){
  this.disabled=true;
  const key='test-'+crypto.randomUUID();
  const root=await navigator.storage.getDirectory();
  const dir=await root.getDirectoryHandle(key,{create:true});
  try{
    if(!await folderPermission(dir))throw Error('No write permission');
    await preference(key,dir);
    const restored=await preference(key);
    if(!await restored.isSameEntry(dir))throw Error('Folder identity changed');
    log('Restored directory handle and checked write permission');
    const image=document.createElement('canvas');
    image.width=32;image.height=32;
    image.getContext('2d').fillRect(0,0,8,8);
    const png=await new Promise(done=>image.toBlob(done));
    await copyToFolder(restored,new File(['test'],'test.btnks'));
    const replay=await (await restored.getFileHandle('test.btnks')).getFile();
    if(await replay.text()!=='test')throw Error('Replay write failed');
    log('Replay saved and read');
    const folder=await restored.getDirectoryHandle('Themes',{create:true});
    const manifest=structuredClone(defaultTheme);
    manifest.name='Sample';
    manifest.sprites['tank.body.blue']={asset:'asset-1',rect:[0,0,16,16],anchor:[0.5,0.5],scale:1,rotationOffset:90};
    const pack={manifest,assets:[{id:'asset-1',name:'Body',file:png}]};
    await writeThemeFolder(folder,pack,()=>false);
    await writeThemeFolder(folder,pack,()=>true);
    const saved=await folder.getDirectoryHandle('Sample');
    await installTheme(await readThemeFolder(saved));
    if(theme.sprites['tank.body.blue'].rotationOffset!==90||themeAssets.get('asset-1').image.naturalWidth!==32)
      throw Error('Theme round trip failed');
    log('Theme saved, updated and reloaded with PNG and crop');
    log('PASS');
  }catch(err){log('FAIL '+err)}
  finally{
    await preference(key,null);
    await root.removeEntry(key,{recursive:true});
    this.disabled=false;
  }
};
