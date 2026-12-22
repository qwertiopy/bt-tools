BT.recent("theme","Launch");
const el=id=>document.getElementById(id);
const ctx=el('scene').getContext('2d');
const channel=typeof BroadcastChannel==='undefined'?null:new BroadcastChannel('replay-theme');
projectileOptions(el('previewWeapon'),false,spriteRadii);
el('previewWeapon').onchange=el('showRadius').onchange=scene;
function slotLabel(slot){
  return slot.split('.').map(part=>/^\d+$/.test(part)?projectileName(part):part[0].toUpperCase()+part.slice(1)).join(' / ');
}
function scene(){
  drawMap([[1,1,0,0,0,0,1,1],[0,0,0,0,0,0,0,0],[0,0,0,0,0,0,0,0],[1,0,0,1,1,0,0,1]]);
  paintTank({x:190,y:195,angleRaw:0},{name:'Blue',team:'b'},true);
  paintTank({x:610,y:195,angleRaw:90},{name:'Red',team:'r'},true);
  const code=Number(el('previewWeapon').value),radius=spriteRadii[code];
  const outline=el('showRadius').checked;
  el('projectileSize').textContent='Sprite radius '+radius+' u · '+(radius/50)+' blocks wide · '+
    (code===7?'Beam width ':'Sprite size ')+projectileArtSize(code)+' u';
  if(code===7)paintBeam({x:225,y:195},{x:575,y:195},outline);
  else for(const x of [300,400,500])paintProjectile(code,x,195,0,null,outline);
  if(!spriteAt('pickup.6',400,85,20)){
    ctx.fillStyle=theme.colors.hud.pickup;ctx.fillRect(390,75,20,20);
  }
}
let dirty=false;
const versions=editorVersions('theme',()=>({
  name:theme.name.trim()||'Untitled',value:themeSnapshot()
}),async({value})=>{
  // Allow recovery while the name field was temporarily blank.
  const original=value.manifest.name;
  if(!original.trim())value.manifest.name='Untitled';
  await installTheme(value);
  theme.name=original;
  rebuild();refreshThemePreview();
});
function refreshThemePreview(){
  dirty=true;
  versions.changed(350);
  el('status').textContent='Unapplied changes';
  scene();
}
function rebuild(){
  sheetView.id=null;sheetView.selection=null;
  el('name').value=theme.name;
  buildThemeFields();renderThemeAssets();setSpriteSelection(null);fitSheet();
  refreshSpriteAssignment();scene();
  el('themeAssetStatus').textContent='';
}
function showTab(palette){
  el('sprites').hidden=el('assignment').hidden=palette;
  el('palette').hidden=el('colourTip').hidden=!palette;
  el('paletteTab').setAttribute('aria-pressed',String(palette));
  el('spritesTab').setAttribute('aria-pressed',String(!palette));
}
el('paletteTab').onclick=()=>showTab(true);
el('spritesTab').onclick=()=>showTab(false);
el('name').oninput=()=>{theme.name=el('name').value;refreshThemePreview()};
el('themeReset').onclick=()=>{theme.colors=structuredClone(defaultTheme.colors);buildThemeFields();refreshThemePreview()};
function buildThemeFields(){
  const root=el('themeFields');root.replaceChildren();
  for(const [group,colors] of Object.entries(theme.colors)){
    const field=document.createElement('fieldset'),legend=document.createElement('legend');
    legend.textContent=group;field.append(legend);
    for(const [key,value] of Object.entries(colors)){
      const label=document.createElement('label'),picker=document.createElement('input');
      label.textContent=key.replace(/([A-Z])/g,' $1').toLowerCase();
      picker.type='color';picker.setAttribute('aria-label',group+' '+key);
      picker.value=value.length===4?'#'+value.slice(1).split('').map(c=>c+c).join(''):value.slice(0,7);
      const alpha=value.length===9?value.slice(7):null;
      let opacity=alpha;
      const apply=()=>{theme.colors[group][key]=picker.value+(opacity||'');refreshThemePreview()};
      picker.oninput=apply;label.append(picker);
      if(alpha!==null){
        const slider=document.createElement('input');slider.type='range';slider.min=0;slider.max=255;slider.value=parseInt(alpha,16);
        slider.setAttribute('aria-label',group+' '+key+' opacity');
        slider.oninput=()=>{opacity=Number(slider.value).toString(16).padStart(2,'0');apply()};label.append(slider);
      }
      field.append(label);
    }
    root.append(field);
  }
}
const sheetView={id:null,x:0,y:0,scale:1,drag:null,selection:null};
const sheetCanvas=el('sheetCanvas'),sheetCtx=sheetCanvas.getContext('2d');
function sheetNumber(id,min){return Math.max(min,Math.min(4096,Math.floor(Number(el(id).value)||min)))}
function drawSheet(){
  const w=sheetCanvas.width,h=sheetCanvas.height,c=sheetCtx;
  c.clearRect(0,0,w,h);
  const asset=themeAssets.get(sheetView.id);
  if(!asset){el('sheetInfo').textContent='Upload an image to begin.';return}
  const {x,y,scale}=sheetView,iw=asset.image.naturalWidth,ih=asset.image.naturalHeight;
  c.save();c.translate(x,y);c.scale(scale,scale);c.beginPath();c.rect(0,0,iw,ih);c.clip();
  c.fillStyle='#383d45';c.fillRect(0,0,iw,ih);
  c.imageSmoothingEnabled=false;c.drawImage(asset.image,0,0);
  if(el('sheetGrid').checked){
    const cw=sheetNumber('sheetW',1),ch=sheetNumber('sheetH',1),dx=cw+sheetNumber('sheetGapX',0),dy=ch+sheetNumber('sheetGapY',0);
    // Only draw visible grid lines, and suppress subpixel grids.
    const left=Math.max(0,-x/scale),right=Math.min(iw,(w-x)/scale),top=Math.max(0,-y/scale),bottom=Math.min(ih,(h-y)/scale);
    c.strokeStyle='#74e4c2aa';c.lineWidth=1/scale;c.beginPath();
    if(dx*scale>=3)for(let i=Math.max(0,Math.floor(left/dx));i*dx<=right;i++){for(const v of new Set([i*dx,i*dx+cw])){c.moveTo(v,top);c.lineTo(v,bottom)}}
    if(dy*scale>=3)for(let i=Math.max(0,Math.floor(top/dy));i*dy<=bottom;i++){for(const v of new Set([i*dy,i*dy+ch])){c.moveTo(left,v);c.lineTo(right,v)}}
    c.stroke();
  }
  if(sheetView.selection){
    const r=sheetView.selection;c.fillStyle='#74e4c233';c.fillRect(r.x,r.y,r.w,r.h);
    c.strokeStyle='#74e4c2';c.lineWidth=2/scale;c.strokeRect(r.x,r.y,r.w,r.h);
  }
  c.restore();el('sheetInfo').textContent=iw+' × '+ih+' px · '+Math.round(scale*100)+'%';
}
function fitSheet(){
  const a=themeAssets.get(sheetView.id);if(!a){drawSheet();return}
  sheetView.scale=Math.min(sheetCanvas.width/a.image.naturalWidth,sheetCanvas.height/a.image.naturalHeight,16);
  sheetView.x=(sheetCanvas.width-a.image.naturalWidth*sheetView.scale)/2;
  sheetView.y=(sheetCanvas.height-a.image.naturalHeight*sheetView.scale)/2;
  el('sheetZoom').value=Math.log2(sheetView.scale);drawSheet();
}
function syncSheetAssets(){
  const select=el('sheetAsset');select.replaceChildren();
  select.disabled=!themeAssets.size;
  if(!themeAssets.size)select.add(new Option('No image selected',''));
  for(const a of themeAssets.values()){const option=document.createElement('option');option.value=a.id;option.textContent=a.name;select.append(option)}
  if(!themeAssets.has(sheetView.id)){sheetView.id=themeAssets.keys().next().value||null;setSpriteSelection(null);fitSheet()}
  select.value=sheetView.id||'';drawSheet();
}
el('sheetAsset').onchange=e=>{sheetView.id=e.target.value;setSpriteSelection(null);fitSheet()};
el('sheetFit').onclick=fitSheet;
el('sheetZoom').oninput=e=>{
  const scale=2**Number(e.target.value),ratio=scale/sheetView.scale,cx=sheetCanvas.width/2,cy=sheetCanvas.height/2;
  sheetView.x=cx+(sheetView.x-cx)*ratio;sheetView.y=cy+(sheetView.y-cy)*ratio;sheetView.scale=scale;drawSheet();
};
for(const id of ['sheetGrid','sheetW','sheetH','sheetGapX','sheetGapY'])el(id).oninput=drawSheet;
function sheetPoint(e){const r=sheetCanvas.getBoundingClientRect();return [(e.clientX-r.left)*sheetCanvas.width/r.width,(e.clientY-r.top)*sheetCanvas.height/r.height]}
const spriteFields=['spriteX','spriteY','spriteW','spriteH'];
function setSpriteSelection(rect){
  const a=themeAssets.get(sheetView.id),preview=el('spritePreview'),p=preview.getContext('2d');
  p.clearRect(0,0,preview.width,preview.height);
  if(!a||!rect){sheetView.selection=null;for(const [i,id] of spriteFields.entries()){el(id).value=i<2?0:1;el(id).disabled=!a}drawSheet();return}
  const iw=a.image.naturalWidth,ih=a.image.naturalHeight;
  const clamp=(n,min,max)=>Math.max(min,Math.min(max,Math.floor(Number(n)||0)));
  const x=clamp(rect.x,0,iw-1),y=clamp(rect.y,0,ih-1),w=clamp(rect.w,1,iw-x),h=clamp(rect.h,1,ih-y);
  sheetView.selection={x,y,w,h};
  for(const [i,id] of spriteFields.entries()){el(id).disabled=false;el(id).value=[x,y,w,h][i]}
  const scale=Math.min(preview.width/w,preview.height/h);
  p.imageSmoothingEnabled=false;p.drawImage(a.image,x,y,w,h,(preview.width-w*scale)/2,(preview.height-h*scale)/2,w*scale,h*scale);
  drawSheet();
}
for(const id of spriteFields)el(id).onchange=()=>setSpriteSelection(Object.fromEntries(['x','y','w','h'].map((key,i)=>[key,Number(el(spriteFields[i]).value)])));
el('spriteClear').onclick=()=>setSpriteSelection(null);
el('sheetTool').onchange=()=>{sheetCanvas.style.cursor=el('sheetTool').value==='pan'?'grab':'crosshair'};
sheetCanvas.style.cursor='crosshair';
function imagePoint(p){return [(p[0]-sheetView.x)/sheetView.scale,(p[1]-sheetView.y)/sheetView.scale]}
function selectBetween(a,b){
  let x=Math.floor(Math.min(a[0],b[0])),y=Math.floor(Math.min(a[1],b[1])),right=Math.floor(Math.max(a[0],b[0]))+1,bottom=Math.floor(Math.max(a[1],b[1]))+1;
  if(el('sheetSnap').checked){
    const cw=sheetNumber('sheetW',1),ch=sheetNumber('sheetH',1),dx=cw+sheetNumber('sheetGapX',0),dy=ch+sheetNumber('sheetGapY',0);
    x=Math.floor(x/dx)*dx;y=Math.floor(y/dy)*dy;
    right=Math.floor((right-1)/dx)*dx+cw;bottom=Math.floor((bottom-1)/dy)*dy+ch;
  }
  const asset=themeAssets.get(sheetView.id);if(!asset)return;
  x=Math.max(0,x);y=Math.max(0,y);right=Math.min(asset.image.naturalWidth,right);bottom=Math.min(asset.image.naturalHeight,bottom);
  if(right>x&&bottom>y)setSpriteSelection({x,y,w:right-x,h:bottom-y});
}
sheetCanvas.onpointerdown=e=>{
  if((e.button!==0&&e.button!==1)||!sheetView.id)return;
  e.preventDefault();const point=sheetPoint(e),pan=e.button===1||el('sheetTool').value==='pan';
  sheetView.drag={id:e.pointerId,point,pan,origin:imagePoint(point)};sheetCanvas.setPointerCapture(e.pointerId);
  if(!pan)selectBetween(sheetView.drag.origin,sheetView.drag.origin);
};
sheetCanvas.onpointermove=e=>{
  const d=sheetView.drag;if(d?.id!==e.pointerId)return;const p=sheetPoint(e);
  if(d.pan){sheetView.x+=p[0]-d.point[0];sheetView.y+=p[1]-d.point[1];d.point=p;drawSheet()}
  else selectBetween(d.origin,imagePoint(p));
};
sheetCanvas.onpointerup=sheetCanvas.onpointercancel=sheetCanvas.onlostpointercapture=e=>{if(sheetView.drag?.id===e.pointerId)sheetView.drag=null};
const spriteTransformIds=['spriteAnchorX','spriteAnchorY','spriteScale','spriteRotation','spriteFlipX','spriteFlipY'];
for(const slot of spriteSlots){const option=document.createElement('option');option.value=slot;option.textContent=slotLabel(slot);el('spriteSlot').append(option)}
function activeSprite(){return theme.sprites[el('spriteSlot').value]}
function drawAssignedSprite(){
  const canvas=el('spriteAssignedPreview'),c=canvas.getContext('2d'),sprite=activeSprite();
  c.clearRect(0,0,canvas.width,canvas.height);
  const asset=sprite&&themeAssets.get(sprite.asset);
  if(!asset){
    const slot=el('spriteSlot').value;
    if(slot.startsWith('projectile.')&&slot!=='projectile.7'){
      drawProjectileArt(c,Number(slot.split('.')[1]),64,64,0,40);
    }
    return;
  }
  const [x,y,w,h]=sprite.rect,[ax,ay]=sprite.anchor;
  const fit=Math.min(80/w,80/h)*sprite.scale;
  c.save();c.translate(64,64);c.rotate(sprite.rotationOffset*Math.PI/180);
  c.scale(sprite.flipX?-fit:fit,sprite.flipY?-fit:fit);c.imageSmoothingEnabled=false;
  c.drawImage(asset.image,x,y,w,h,-ax*w,-ay*h,w,h);c.restore();
  c.strokeStyle='#74e4c2';c.beginPath();c.moveTo(59,64);c.lineTo(69,64);c.moveTo(64,59);c.lineTo(64,69);c.stroke();
}
function refreshSpriteAssignment(){
  const sprite=activeSprite(),asset=sprite&&themeAssets.get(sprite.asset);
  const values=sprite?[...sprite.anchor,sprite.scale,sprite.rotationOffset,sprite.flipX,sprite.flipY]:[0.5,0.5,1,0,false,false];
  spriteTransformIds.forEach((id,i)=>{const input=el(id);input.disabled=!asset;if(i<4)input.value=values[i];else input.checked=values[i]});
  el('spriteUnassign').disabled=!sprite;
  el('spriteAssignmentStatus').textContent=asset?asset.name+' · '+sprite.rect.join(', '):'No sprite assigned to this slot.';
  el('count').textContent=Object.keys(theme.sprites).length+' assigned';
  drawAssignedSprite();
}
el('spriteSlot').onchange=()=>{
  const slot=el('spriteSlot').value;
  const projectile=slot.startsWith('projectile.')||slot==='effect.sniper';
  el('projectileHint').hidden=!projectile;
  if(projectile){
    el('previewWeapon').value=slot==='effect.sniper'?'7':slot.split('.')[1];
    scene();
  }
  const s=activeSprite();
  if(s){
    sheetView.id=s.asset;
    el('sheetAsset').value=s.asset;
    fitSheet();
    const [x,y,w,h]=s.rect;
    setSpriteSelection({x,y,w,h});
  }
  refreshSpriteAssignment();
};
el('spriteAssign').onclick=()=>{
  const r=sheetView.selection;if(!r||!themeAssets.has(sheetView.id)){el('spriteAssignmentStatus').textContent='Select a sprite region first.';return}
  const slot=el('spriteSlot').value,previous=activeSprite();
  theme.sprites[slot]={anchor:[0.5,0.5],scale:1,rotationOffset:0,flipX:false,flipY:false,...previous,asset:sheetView.id,rect:[r.x,r.y,r.w,r.h]};
  refreshSpriteAssignment();refreshThemePreview();
};
el('spriteUnassign').onclick=()=>{delete theme.sprites[el('spriteSlot').value];refreshSpriteAssignment();refreshThemePreview()};
for(const id of spriteTransformIds)el(id).oninput=()=>{
  const sprite=activeSprite();if(!sprite)return;
  const number=(id,fallback,min,max)=>{const v=el(id).valueAsNumber;return Number.isFinite(v)?Math.max(min,Math.min(max,v)):fallback};
  sprite.anchor=[number('spriteAnchorX',sprite.anchor[0],0,1),number('spriteAnchorY',sprite.anchor[1],0,1)];
  sprite.scale=number('spriteScale',sprite.scale,0.05,20);
  sprite.rotationOffset=number('spriteRotation',sprite.rotationOffset,-36000,36000);
  sprite.flipX=el('spriteFlipX').checked;sprite.flipY=el('spriteFlipY').checked;drawAssignedSprite();refreshThemePreview();
};
function renderThemeAssets(){
  el('emptySheet').hidden=themeAssets.size>0;
  el('assetCount').textContent='Images ('+themeAssets.size+')';
  const root=el('themeAssets');root.replaceChildren();
  for(const asset of themeAssets.values()){
    const row=document.createElement('div');row.className='themeAsset';
    const preview=document.createElement('img');preview.src=asset.url;preview.alt='';
    const info=document.createElement('div'),name=document.createElement('input'),size=document.createElement('small');
    name.value=asset.name;name.maxLength=120;name.setAttribute('aria-label','Asset name');
    name.onchange=()=>{asset.name=name.value.trim()||asset.name;name.value=asset.name;syncSheetAssets();refreshThemePreview()};
    size.textContent=asset.image.naturalWidth+' × '+asset.image.naturalHeight+' px';
    info.append(name,size);
    const remove=document.createElement('button');remove.textContent='Remove';
    remove.onclick=()=>{themeAssets.delete(asset.id);for(const [slot,sprite] of Object.entries(theme.sprites))if(sprite.asset===asset.id)delete theme.sprites[slot];URL.revokeObjectURL(asset.url);renderThemeAssets();refreshSpriteAssignment();refreshThemePreview()};
    row.append(preview,info,remove);root.append(row);
  }
  if(!themeAssets.size)root.textContent='No images uploaded.';
  syncSheetAssets();
}

function selectWhole(){
  const image=themeAssets.get(sheetView.id)?.image;
  if(image)setSpriteSelection({x:0,y:0,w:image.naturalWidth,h:image.naturalHeight});
}
el('whole').onclick=selectWhole;
el('browse').onclick=el('upload').onclick=()=>el('themeUpload').click();
async function addImages(files){
  const errors=[];
  let first;
  for(const file of files){
    try{
      if(themeAssets.size>=64)throw Error('64 image limit reached.');
      const id='asset-'+nextThemeAssetId++;
      const asset=await decodeAsset(file,id,file.name);
      themeAssets.set(id,asset);
      first??=id;
    }catch(err){errors.push(file.name+' — '+err.message)}
  }
  if(first){
    sheetView.id=first;
    renderThemeAssets();fitSheet();selectWhole();refreshThemePreview();
  }
  el('themeAssetStatus').textContent=errors.join(' · ');
}
el('themeUpload').onchange=e=>{
  const files=Array.from(e.target.files);e.target.value='';addImages(files);
};
document.ondragover=e=>e.preventDefault();
document.ondrop=e=>{
  e.preventDefault();
  if(!el('folders').open){showTab(false);addImages(Array.from(e.dataTransfer.files))}
};
function replaceDraft(){
  return !dirty||confirm('Discard unapplied edits and open another theme?');
}
el('newTheme').onclick=async()=>{
  if(!replaceDraft())return;
  await versions.flush();
  await installTheme({manifest:defaultTheme,assets:[]});
  rebuild();refreshThemePreview();
};
el('apply').onclick=async()=>{
  try{
    theme.name=themeFolderName(el('name').value);
    const snapshot=themeSnapshot();
    await preference('activeTheme',snapshot);
    await versions.flush();
    channel?.postMessage('apply');
    dirty=false;
    el('status').textContent='Applied to player and maps · '+theme.name;
  }catch(err){el('status').textContent=err.message}
};
let library,themeRoot;
function fileMessage(message){el('fileStatus').textContent=message}
function fileAction(action){
  return async()=>{
    fileMessage('');
    try{await action()}
    catch(err){
      if(err.name==='AbortError')return;
      fileMessage(err.name==='NotFoundError'?'Missing theme.json or image. Select the theme folder itself.':err.message);
    }
  };
}
async function listThemes(selected){
  const select=el('libraryThemes');
  select.replaceChildren();
  themeRoot=null;
  el('loadTheme').disabled=el('saveTheme').disabled=true;
  const active=await folderPermission(library);
  const readable=active||await folderPermission(library,'read');
  el('chooseLibrary').textContent=library?'Change folder':'Choose folder';
  el('reconnect').hidden=active||!library;
  el('libraryPath').textContent=library?library.name+' / Themes'+(active?'':' · Permission required'):
    'Choose the folder that holds your replays. Themes live in a Themes subfolder.';
  if(!readable)return;
  if(!active)el('libraryPath').textContent=library.name+' / Themes · Read only. Reconnect to save.';
  el('saveTheme').disabled=!active;
  const names=[];
  try{
    themeRoot=await library.getDirectoryHandle('Themes');
    for await(const handle of themeRoot.values())if(handle.kind==='directory')names.push(handle.name);
  }catch(err){if(err.name!=='NotFoundError')throw err}
  for(const name of names.sort())select.add(new Option(name,name));
  if(selected)select.value=selected;
  if(!names.length)select.add(new Option('No themes yet',''));
  el('loadTheme').disabled=!names.length;
}
el('files').onclick=fileAction(async()=>{
  el('folders').showModal();
  library=await rememberFolder();
  await listThemes();
});
el('done').onclick=()=>el('folders').close();
el('chooseLibrary').onclick=fileAction(async()=>{
  library=await pickLibrary();
  await listThemes();
});
el('reconnect').onclick=fileAction(async()=>{
  await folderPermission(library,'readwrite',true);
  await listThemes();
});
async function openFolder(dir){
  const pack=await readThemeFolder(dir);
  if(!replaceDraft())return;
  await versions.flush();
  await installTheme(pack);
  rebuild();refreshThemePreview();
  el('folders').close();
  el('status').textContent='Loaded · Apply to update the player';
}
el('importTheme').onclick=fileAction(async()=>openFolder(await pickFolder('theme-import','read')));
el('loadTheme').onclick=fileAction(async()=>{
  await folderPermission(library,'read',true);
  await openFolder(await themeRoot.getDirectoryHandle(el('libraryThemes').value));
});
async function saveFolder(parent){
  theme.name=themeFolderName(el('name').value);
  const saved=await writeThemeFolder(parent,themeSnapshot(),name=>confirm('Replace '+name+'/theme.json? Existing images will be kept.'));
  if(saved)fileMessage('Saved '+parent.name+' / '+theme.name+' / theme.json');
  return saved;
}
el('exportTheme').onclick=fileAction(async()=>saveFolder(await pickFolder('theme-export')));
el('saveTheme').onclick=fileAction(async()=>{
  await folderPermission(library,'readwrite',true);
  themeRoot=await library.getDirectoryHandle('Themes',{create:true});
  if(await saveFolder(themeRoot))await listThemes(theme.name);
});
async function startEditor(){
  rebuild();
  document.querySelector('main').inert=true;
  try{
    if(await versions.start())return;
    const pack=await preference('activeTheme');
    if(pack&&!dirty){await installTheme(pack);rebuild();el('status').textContent='Active in player'}
  }catch(err){el('status').textContent='Could not restore theme. '+err.message}
  finally{document.querySelector('main').inert=false}
}
BTPage.waitFor(startEditor());
