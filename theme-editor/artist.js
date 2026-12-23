// Portable files and local collections share the same editable snapshot.
function artistAction(action){
  return async()=>{
    const status=el('gallery').open?'galleryStatus':el('template').open?'templateStatus':el('folders').open?'fileStatus':'status';
    el(status).textContent='';
    try{await action()}
    catch(error){el(status).textContent=error.message}
  };
}
function chooseImage(button,input,action){
  el(button).onclick=()=>el(input).click();
  el(input).onchange=artistAction(async()=>{
    const file=el(input).files[0];
    el(input).value='';
    if(file)await action(file);
  });
}
el('detailsOpen').onclick=()=>el('details').showModal();
for(const key of ['author','description','themeVersion']){
  el(key).oninput=()=>{theme[key]=el(key).value;refreshThemePreview()};
}
function png(canvas){
  return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error('Could not create PNG.'))));
}
async function captureTheme(){
  const pack=themeSnapshot();
  pack.manifest.name=themeFolderName(el('name').value);
  const canvas=document.createElement('canvas');
  canvas.width=400;canvas.height=180;
  scene(false);
  canvas.getContext('2d').drawImage(el('scene'),0,0,400,180);
  scene();
  return {pack,preview:await png(canvas)};
}
el('exportPack').onclick=artistAction(async()=>{
  const {pack,preview}=await captureTheme();
  const file=await themeArchive(pack,preview);
  BT.download(file);
  el('status').textContent='Exported · '+file.name;
});
const importPackFile=async file=>openPack(await readThemeArchive(file));
chooseImage('importPack','packInput',importPackFile);
document.ondrop=e=>{
  e.preventDefault();
  const files=Array.from(e.dataTransfer.files);
  if(files.some(file=>/\.bttheme$/i.test(file.name))){
    artistAction(async()=>{
      if(files.length!==1)throw Error('Drop one theme at a time.');
      await importPackFile(files[0]);
    })();
  }else if(!document.querySelector('dialog[open]')){
    showTab(false);addImages(files);
  }
};

chooseImage('replaceSheet','replacement',async file=>{
  const previous=themeAssets.get(sheetView.id);
  await replaceArtwork(previous,file);
  setSpriteSelection(null);renderThemeAssets();fitSheet();refreshSpriteAssignment();refreshThemePreview();
  el('status').textContent='Sheet replaced · Assignments preserved';
});

el('templateOpen').onclick=()=>{el('templateStatus').textContent='';el('template').showModal()};
el('templateClose').onclick=()=>el('template').close();
el('templateDownload').onclick=artistAction(async()=>{
  BT.download(new File([await png(sheetTemplate().canvas)],'BT-template.png',{type:'image/png'}));
});
chooseImage('templateImport','painted',async file=>{
  if(themeAssets.size>=64)throw Error('64 image limit reached.');
  const asset=await decodeAsset(file,'asset-'+nextThemeAssetId++,file.name);
  try{
    const painted=paintedCells(asset.image);
    const conflicts=painted.filter(({slot})=>theme.sprites[slot]).length;
    if(conflicts&&!confirm('Replace '+conflicts+' existing sprite assignments?'))return;
    themeAssets.set(asset.id,asset);
    for(const {slot,x,y} of painted){
      theme.sprites[slot]={anchor:[0.5,0.5],scale:1,rotationOffset:0,flipX:false,flipY:false,
        ...theme.sprites[slot],asset:asset.id,rect:[x,y,128,128]};
    }
    sheetView.id=asset.id;
    el('spriteSlot').value=painted[0].slot;
    el('sheetGrid').checked=el('sheetSnap').checked=false;
    renderThemeAssets();fitSheet();el('spriteSlot').onchange();refreshThemePreview();
    el('template').close();
    el('status').textContent='Assigned '+painted.length+' painted sprites';
  }finally{if(!themeAssets.has(asset.id))URL.revokeObjectURL(asset.url)}
});

// Keep thumbnails separate so opening the gallery never reads every full spritesheet.
async function collection(mode,action){
  const db=await new Promise((resolve,reject)=>{
    const request=indexedDB.open('bt-theme-library',1);
    request.onupgradeneeded=()=>{
      request.result.createObjectStore('cards');
      request.result.createObjectStore('packs');
    };
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error);
  });
  try{
    return await new Promise((resolve,reject)=>{
      const tx=db.transaction(['cards','packs'],mode);
      tx.onabort=()=>reject(tx.error);
      const result=action(tx.objectStore('cards'),tx.objectStore('packs'));
      tx.oncomplete=()=>resolve(result?.result);
    });
  }finally{db.close()}
}
function clearCards(){
  for(const img of el('cards').querySelectorAll('img'))URL.revokeObjectURL(img.src);
  el('cards').replaceChildren();
}
async function showCards(){
  const cards=await collection('readonly',store=>store.getAll());
  if(!el('gallery').open)return;
  clearCards();
  if(!cards.length)el('cards').textContent='Save your first theme to see it here.';
  for(const {name,author,themeVersion,description,preview} of cards){
    const card=document.createElement('article'),img=document.createElement('img');
    img.src=URL.createObjectURL(preview);img.alt='';card.append(img);
    for(const [tag,value] of [['h3',name],['small',[author,themeVersion].filter(Boolean).join(' · ')],['p',description]]){
      if(!value)continue;
      const line=document.createElement(tag);line.textContent=value;card.append(line);
    }
    const actions=document.createElement('div');actions.className='tools';
    const read=()=>collection('readonly',(_,packs)=>packs.get(name));
    function button(label,action){
      const b=document.createElement('button');b.textContent=label;b.onclick=artistAction(action);
      if(label==='Apply')b.className='primary';
      actions.append(b);
    }
    button('Apply',async()=>{
      const pack=await read();
      if(!pack)throw Error('Theme no longer available.');
      await applyPack(pack);
      el('galleryStatus').textContent=el('status').textContent='Applied '+name+' · Editor draft unchanged';
    });
    button('Edit',async()=>openPack(await read()));
    button('Remove',async()=>{
      if(!confirm('Remove '+name+' from this browser’s library?'))return;
      await collection('readwrite',(cards,packs)=>{cards.delete(name);packs.delete(name)});
      await showCards();
    });
    card.append(actions);el('cards').append(card);
  }
}
el('libraryOpen').onclick=()=>{
  el('gallery').showModal();
  artistAction(showCards)();
};
el('galleryClose').onclick=()=>el('gallery').close();
el('gallery').onclose=clearCards;
el('saveLocal').onclick=artistAction(async()=>{
  const {pack,preview}=await captureTheme();
  const {name,author,themeVersion,description}=pack.manifest;
  if(await collection('readonly',cards=>cards.count(name))&&!confirm('Update '+name+' in the library?'))return;
  await collection('readwrite',(cards,packs)=>{
    cards.put({name,author,themeVersion,description,preview},name);
    packs.put(pack,name);
  });
  await showCards();
  el('galleryStatus').textContent='Saved · '+name;
});
