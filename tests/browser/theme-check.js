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
    theme.author='Test artist';
    const archive=await themeArchive(themeSnapshot(),png);
    await installTheme({manifest:defaultTheme,assets:[]});
    await installTheme(await readThemeArchive(archive));
    if(theme.author!=='Test artist'||theme.sprites['tank.body.blue'].rotationOffset!==90||
       themeAssets.get('asset-1').image.naturalWidth!==32)throw Error('Theme package round trip failed');
    log('Reopened .bttheme with metadata, image and transform');
    const {canvas,art,cells}=sheetTemplate();
    art.fillRect(cells[0].x,cells[0].y,1,1);
    art.fillRect(cells.at(-1).x+127,cells.at(-1).y+127,1,1);
    const asFile=async canvas=>new File([await new Promise(done=>canvas.toBlob(done))],'sheet.png',{type:'image/png'});
    await replaceArtwork(themeAssets.get('asset-1'),await asFile(canvas));
    const updated=themeAssets.get('asset-1'),painted=paintedCells(updated.image);
    if(painted.length!==2||painted[0].slot!==spriteSlots[0]||painted[1].slot!==spriteSlots.at(-1))
      throw Error('Wrong painted template cells');
    image.width=8;
    try{await replaceArtwork(updated,await asFile(image));throw Error('Accepted undersized replacement')}
    catch(err){if(!err.message.includes('Sheet too small'))throw err}
    if(themeAssets.get('asset-1')!==updated||theme.sprites['tank.body.blue'].rotationOffset!==90)
      throw Error('Replacement lost artwork or transforms');
    log('Detected painted cells only and preserved assignments across valid and undersized replacements');
    log('PASS');
  }catch(err){log('FAIL '+err)}
  finally{
    await preference(key,null);
    await root.removeEntry(key,{recursive:true});
    this.disabled=false;
  }
};
