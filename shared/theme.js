const defaultTheme = {
  "version": 1,
  "name": "Default",
  "sprites": {},
  "colors": {
    "map": {
      "base": "#192632",
      "wallBase": "#34485a",
      "wallFace": "#455e72",
      "wallHighlight": "#536f84",
      "floor": "#20303e"
    },
    "tank": {
      "blue": "#64baff",
      "red": "#ff796e",
      "neutral": "#d6e0ea",
      "outline": "#09131d",
      "body": "#182735",
      "barrel": "#e6f4ff"
    },
    "effects": {
      "bubbleFill": "#58e6ad38",
      "bubbleOutline": "#76ffc9",
      "grenadeFill": "#ffc34c88",
      "rocketFill": "#ff703888",
      "blastOutline": "#ffdf96",
      "sniperCharge": "#fda3ff",
      "sniperBeam": "#da55ff",
      "sniperCore": "#fff",
      "deathRing": "#ff9144",
      "deathFlash": "#fff6be",
      "deathCore": "#ffb334",
      "sparkA": "#ff7340",
      "sparkB": "#ffe598"
    },
    "projectile": {
      "thrown": "#91f7cb",
      "bomb": "#ff9060",
      "regular": "#ffdf89",
      "debug": "#fff293"
    },
    "hud": {
      "waiting": "#a1acbd",
      "pickup": "#74e4c2",
      "exportBackground": "#080c11"
    }
  }
};
let theme = JSON.parse(JSON.stringify(defaultTheme));

const themeAssets=new Map();
let nextThemeAssetId=1;
const spriteSlots=[
  'tank.body.blue','tank.body.red','tank.body.neutral',
  'tank.turret.blue','tank.turret.red','tank.turret.neutral',
  'map.floor','map.wall',
  ...projectileRadii.map((_,i)=>'projectile.'+i),
  ...Array.from({length:10},(_,i)=>'pickup.'+i),
  'effect.explosion','effect.grenade','effect.rocket','effect.bubble','effect.sniper'
];
// Draw an assigned sprite in world units, preserving aspect ratio and caller transforms.
// Return false for missing assets so each procedural component can fall back independently.
function drawThemeSprite(slot,targetSize,context=ctx,beamWidth,tint){
  const sprite=theme.sprites[slot],asset=sprite&&themeAssets.get(sprite.asset);
  if(!asset)return false;
  const [x,y,w,h]=sprite.rect,[ax,ay]=sprite.anchor;
  const scale=targetSize/(beamWidth?w:Math.max(w,h))*sprite.scale;
  const scaleY=beamWidth?beamWidth/h*sprite.scale:scale;
  context.save();
  try{
    context.rotate(sprite.rotationOffset*Math.PI/180);
    context.scale(sprite.flipX?-scale:scale,sprite.flipY?-scaleY:scaleY);
    context.imageSmoothingEnabled=false;
    if(tint)context.drawImage(tintedSprite(asset,sprite,tint),-ax*w,-ay*h,w,h);
    else context.drawImage(asset.image,x,y,w,h,-ax*w,-ay*h,w,h);
  }finally{context.restore()}
  return true;
}

// Cache the two team versions without changing the source atlas.
const teamSprites=new WeakMap();
function tintedSprite(asset,sprite,tint){
  let cache=teamSprites.get(sprite);
  if(!cache||cache.asset!==asset){
    cache={asset,images:new Map()};
    teamSprites.set(sprite,cache);
  }
  if(!cache.images.has(tint)){
    const [x,y,w,h]=sprite.rect;
    const canvas=document.createElement('canvas');
    canvas.width=w;
    canvas.height=h;
    const art=canvas.getContext('2d');
    art.drawImage(asset.image,x,y,w,h,0,0,w,h);
    art.globalCompositeOperation='source-atop';
    art.globalAlpha=.82;
    art.fillStyle=tint;
    art.fillRect(0,0,w,h);
    cache.images.set(tint,canvas);
  }
  return cache.images.get(tint);
}
function spriteAt(slot,x,y,size,rotation=0,tint){
  if(!theme.sprites[slot])return false;
  ctx.save();
  try{
    ctx.translate(x,y);
    ctx.rotate(rotation);
    return drawThemeSprite(slot,size,ctx,undefined,tint);
  }finally{ctx.restore()}
}
function projectileColour(code){
  const colors=theme.colors.projectile;
  return isThrowable(code)?colors.thrown:code===4?colors.bomb:colors.regular;
}
// Built-in artwork fits a unit disc. Positive X is the direction of flight.
function drawProjectileArt(ctx,code,x,y,angle,radius,tint=projectileColour(code)){
  const ink=theme.colors.tank.outline,light=theme.colors.tank.barrel;
  ctx.save();
  ctx.translate(x,y);
  ctx.rotate(angle);
  ctx.scale(radius,radius);
  function disc(r,color){
    ctx.fillStyle=color;ctx.beginPath();ctx.arc(0,0,r,0,2*Math.PI);ctx.fill();
  }
  function shape(color,...xy){
    ctx.fillStyle=color;ctx.beginPath();ctx.moveTo(xy[0],xy[1]);
    for(let i=2;i<xy.length;i+=2)ctx.lineTo(xy[i],xy[i+1]);
    ctx.fill();
  }
  if(code===6){
    // Swept fins, a contrasting nose and a bright exhaust.
    shape(theme.colors.effects.sparkA,-1,0,-.52,-.23,-.52,.23);
    shape(ink,-.7,-.69,-.12,-.4,.44,-.4,1,0,.44,.4,-.12,.4,-.7,.69,-.56,0);
    shape(theme.colors.effects.sparkB,-.56,-.51,-.12,-.23,-.12,.23,-.56,.51,-.42,0);
    shape(tint,-.38,-.26,.4,-.26,.8,0,.4,.26,-.38,.26);
    shape(light,.36,-.26,.8,0,.36,.26);
  }else if(code===9){
    // Glass bottle with a narrow neck, stopper and liquid highlight.
    shape(ink,-1,0,-.83,-.47,.17,-.47,.51,-.24,.96,-.24,.96,.24,.51,.24,.17,.47,-.83,.47);
    shape(tint,-.87,0,-.74,-.35,.14,-.35,.5,-.13,.73,-.13,.73,.13,.5,.13,.14,.35,-.74,.35);
    ctx.fillStyle=light;ctx.fillRect(-.64,-.25,.73,.1);
    ctx.fillStyle=theme.colors.effects.sparkA;ctx.fillRect(.75,-.16,.21,.32);
  }else if(code===4){
    disc(1,ink);disc(.86,tint);disc(.67,theme.colors.tank.body);
    shape(tint,-.46,.32,-.3,-.32,-.07,-.08,.14,-.53,.46,.32);
    shape(theme.colors.effects.deathFlash,-.2,.32,.04,-.1,.22,.32);
  }else if(code===1||code===2){
    disc(1,ink);disc(.83,tint);
    if(code===1){
      ctx.fillStyle=ink;
      for(const offset of [-.32,.18]){
        ctx.fillRect(offset,-.8,.14,1.6);ctx.fillRect(-.8,offset,1.6,.14);
      }
    }else{
      disc(.68,theme.colors.tank.body);
      shape(light,.22,-.6,-.46,.09,-.06,.09,-.21,.6,.46,-.09,.06,-.09);
    }
  }else{
    disc(1,tint);
    if(code!==8)disc(.45,theme.colors.effects.deathFlash);
  }
  ctx.restore();
}
function paintProjectile(code,x,y,angle=0,config,outline=false,team){
  const tint=team==='b'?theme.colors.tank.blue:team==='r'?theme.colors.tank.red:undefined;
  const diameter=projectileArtSize(code,config),radius=diameter/2;
  if(!spriteAt('projectile.'+code,x,y,diameter,angle,tint))drawProjectileArt(ctx,code,x,y,angle,radius,tint);
  if(outline){
    ctx.save();ctx.strokeStyle='#74e4c2';ctx.lineWidth=1.5;
    ctx.beginPath();ctx.arc(x,y,radius,0,2*Math.PI);ctx.stroke();ctx.restore();
  }
}
function paintBeam(a,b,outline=false){
  const width=2*projectileRadii[7],dx=b.x-a.x,dy=b.y-a.y;
  ctx.save();
  ctx.translate((a.x+b.x)/2,(a.y+b.y)/2);
  ctx.rotate(Math.atan2(dy,dx));
  const length=Math.hypot(dx,dy);
  if(!drawThemeSprite('effect.sniper',length,ctx,width)&&!drawThemeSprite('projectile.7',length,ctx,width)){
    ctx.beginPath();ctx.moveTo(-length/2,0);ctx.lineTo(length/2,0);
    ctx.strokeStyle=theme.colors.effects.sniperBeam;ctx.lineWidth=width;ctx.stroke();
    ctx.strokeStyle=theme.colors.effects.sniperCore;ctx.lineWidth=width*.4;ctx.stroke();
  }
  if(outline){
    ctx.strokeStyle='#74e4c2';ctx.lineWidth=1.5;
    ctx.strokeRect(-length/2,-width/2,length,width);
  }
  ctx.restore();
}
function drawMap(map){
  const w=map[0].length*100,h=map.length*100;
  ctx.fillStyle=theme.colors.map.base;
  ctx.fillRect(0,0,w,h);
  map.forEach((row,y)=>row.forEach((tile,x)=>{
    const left=x*100,top=y*100;
    const slot=tile?'map.wall':'map.floor';
    if(theme.sprites[slot]){
      ctx.save();
      try{
        // Keep transformed sprites inside their cell. Transparent areas show the map base.
        ctx.beginPath();ctx.rect(left,top,100,100);ctx.clip();
        ctx.translate(left+50,top+50);
        if(drawThemeSprite(slot,100))return;
      }finally{ctx.restore()}
    }
    if(tile){
      ctx.fillStyle=theme.colors.map.wallBase;ctx.fillRect(left+1,top+1,98,98);
      ctx.fillStyle=theme.colors.map.wallFace;ctx.fillRect(left+1,top+1,98,88);
      ctx.fillStyle=theme.colors.map.wallHighlight;ctx.fillRect(left+1,top+1,98,4);
    }else{
      ctx.fillStyle=theme.colors.map.floor;ctx.fillRect(left+1,top+1,98,98);
    }
  }));
}
function paintTank(tank,who,names){
  const {x,y}=tank;
  const team=who?.team==='b'?'blue':who?.team==='r'?'red':'neutral';
  const color=theme.colors.tank[team];
  ctx.save();
  ctx.translate(x,y);
  if(!drawThemeSprite('tank.body.'+team,54)){
  ctx.fillStyle=theme.colors.tank.outline;ctx.fillRect(-27,-25,54,54);
  ctx.fillStyle=color;ctx.fillRect(-23,-22,46,44);
  ctx.fillStyle=theme.colors.tank.body;
  for(let i=-19;i<22;i+=9){
    ctx.fillRect(-24,i,8,5);ctx.fillRect(16,i,8,5);
  }
  }
  ctx.rotate((tank.angleRaw||0)*Math.PI/90);
  if(!drawThemeSprite('tank.turret.'+team,52)){
  ctx.fillStyle=theme.colors.tank.outline;ctx.fillRect(0,-7,37,14);
  ctx.beginPath();ctx.arc(0,0,15,0,2*Math.PI);ctx.fill();
  ctx.fillStyle=theme.colors.tank.barrel;ctx.fillRect(0,-4,34,8);
  ctx.beginPath();ctx.arc(0,0,10,0,2*Math.PI);ctx.fill();
  }
  ctx.restore();
  if(names){
    const label=who?.name??tank.id;
    ctx.font='bold 24px system-ui';ctx.textAlign='center';
    ctx.strokeStyle=theme.colors.tank.outline;ctx.lineWidth=6;ctx.strokeText(label,x,y-38);
    ctx.fillStyle=color;ctx.fillText(label,x,y-38);
  }
}

const imageTypes={'image/png':'png','image/jpeg':'jpg','image/webp':'webp'};
async function decodeAsset(file,id,name){
  if(!Object.hasOwn(imageTypes,file.type))throw Error('Use PNG, WebP or JPEG images.');
  if(file.size>16*1024*1024)throw Error('Image exceeds 16 MB.');
  // Detach imported files once. Drafts must survive edits to the original image.
  if(file instanceof File)file=new Blob([await file.arrayBuffer()],{type:file.type});
  const url=URL.createObjectURL(file),image=new Image();
  try{
    image.src=url;
    await image.decode();
    if(!image.naturalWidth||!image.naturalHeight||image.naturalWidth*image.naturalHeight>16777216)
      throw Error('Image exceeds 16 megapixels or is empty.');
    return {id,name:name.slice(0,120),url,image,file};
  }catch(err){URL.revokeObjectURL(url);throw err}
}
function themeSnapshot(){
  const assets=Array.from(themeAssets.values(),({id,name,file})=>({id,name,file}));
  return {manifest:structuredClone(theme),assets};
}
function validateTheme(data){
  if(data?.version!==1||typeof data.name!=='string'||!data.name.trim()||data.name.length>80)
    throw Error('Expected a named version 1 theme.');
  const clean=structuredClone(defaultTheme);
  clean.name=data.name;
  for(const [key,limit] of Object.entries({author:80,description:500,themeVersion:32})){
    const value=data[key]??'';
    if(typeof value!=='string'||value.length>limit)throw Error('Invalid theme '+key+'.');
    if(value)clean[key]=value;
  }
  for(const [group,colors] of Object.entries(clean.colors)){
    for(const key of Object.keys(colors)){
      const color=data.colors?.[group]?.[key]??colors[key];
      const pattern=colors[key].length===9?/^#[\da-f]{8}$/i:/^#(?:[\da-f]{3}|[\da-f]{6})$/i;
      if(typeof color!=='string'||!pattern.test(color))throw Error('Invalid colour for '+group+'.'+key);
      colors[key]=color.length===4?'#'+color.slice(1).split('').map(c=>c+c).join(''):color;
    }
  }
  for(const [slot,s] of Object.entries(data.sprites||{})){
    if(!spriteSlots.includes(slot)||typeof s?.asset!=='string'||!Array.isArray(s.rect)||s.rect.length!==4||
      !s.rect.every(Number.isSafeInteger)||!Array.isArray(s.anchor)||s.anchor.length!==2||
      !s.anchor.every(a=>Number.isFinite(a)&&a>=0&&a<=1)||!Number.isFinite(s.scale)||s.scale<0.05||s.scale>20||
      !Number.isFinite(s.rotationOffset)||Math.abs(s.rotationOffset)>36000)
      throw Error('Invalid sprite assignment for '+slot);
    clean.sprites[slot]={asset:s.asset,rect:[...s.rect],anchor:[...s.anchor],scale:s.scale,
      rotationOffset:s.rotationOffset,flipX:!!s.flipX,flipY:!!s.flipY};
  }
  return clean;
}
function releaseAssets(assets){
  for(const asset of assets.values())URL.revokeObjectURL(asset.url);
}
async function installTheme({manifest,assets}){
  const next=validateTheme(manifest);
  if(!Array.isArray(assets)||assets.length>64)throw Error('A theme may have up to 64 images.');
  const loaded=new Map();
  try{
    for(const {file,id,name} of assets){
      if(typeof id!=='string'||!/^asset-\d{1,7}$/.test(id)||loaded.has(id)||typeof name!=='string')
        throw Error('Invalid or duplicate image ID.');
      loaded.set(id,await decodeAsset(file,id,name));
    }
    for(const [slot,s] of Object.entries(next.sprites)){
      const img=loaded.get(s.asset)?.image;
      const [x,y,w,h]=s.rect;
      if(!img||x<0||y<0||w<1||h<1||x+w>img.naturalWidth||y+h>img.naturalHeight)
        throw Error('Missing image or invalid crop for '+slot);
    }
  }catch(err){releaseAssets(loaded);throw err}
  releaseAssets(themeAssets);
  themeAssets.clear();
  nextThemeAssetId=1;
  for(const [id,a] of loaded){
    themeAssets.set(id,a);
    nextThemeAssetId=Math.max(nextThemeAssetId,Number(id.slice(6))+1);
  }
  theme=next;
}
function themeFolderName(name){
  const clean=name.trim();
  if(!clean||clean.length>80||/[<>:"/\\|?*\x00-\x1f]|[. ]$/.test(clean)||/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(clean))
    throw Error('Enter a valid theme folder name.');
  return clean;
}
async function readThemeFolder(dir){
  const file=await (await dir.getFileHandle('theme.json')).getFile();
  if(file.size>1024*1024)throw Error('Theme manifest exceeds 1 MB.');
  const manifest=JSON.parse(await file.text());
  const assets=[];
  if(!Array.isArray(manifest.assets)||manifest.assets.length>64)throw Error('Invalid theme image list.');
  for(const asset of manifest.assets){
    if(typeof asset?.file!=='string'||!(/^[^/\\:\x00-\x1f]+\.(png|webp|jpe?g)$/i.test(asset.file)))
      throw Error('Use image filenames inside the theme folder.');
    const original=await (await dir.getFileHandle(asset.file)).getFile();
    const ext=asset.file.split('.').pop().toLowerCase().replace('jpeg','jpg');
    const type=Object.keys(imageTypes).find(key=>imageTypes[key]===ext);
    const file=new File([original],asset.file,{type});
    assets.push({...asset,file});
  }
  return {manifest,assets};
}
async function writeThemeFolder(parent,snapshot,confirmReplace){
  const name=themeFolderName(snapshot.manifest.name);
  const dir=await parent.getDirectoryHandle(name,{create:true});
  let existing;
  try{existing=await dir.getFileHandle('theme.json')}
  catch(err){if(err.name!=='NotFoundError')throw err}
  if(existing&&!confirmReplace(name))return false;
  // Write new images first. Until the manifest closes, the old theme still works.
  const assets=[];
  for(const {id,name:label,file} of snapshot.assets){
    const filename=id+'.'+imageTypes[file.type];
    const saved=await copyToFolder(dir,new File([file],filename,{type:file.type}));
    assets.push({id,name:label,file:saved});
  }
  const manifest={...snapshot.manifest,name,assets};
  const handle=existing||await dir.getFileHandle('theme.json',{create:true});
  const stream=await handle.createWritable();
  try{await stream.write(JSON.stringify(manifest,null,2));await stream.close()}
  catch(err){await stream.abort().catch(()=>{});throw err}
  return true;
}
