function slotLabel(slot){
  return slot.split('.').map(part=>/^\d+$/.test(part)?projectileName(part):part[0].toUpperCase()+part.slice(1)).join(' / ');
}
// Only the 128px transparent interiors become sprites. Guides stay in the gutters.
function sheetTemplate(){
  const canvas=document.createElement('canvas');
  canvas.width=5*192;canvas.height=Math.ceil(spriteSlots.length/5)*180;
  const art=canvas.getContext('2d',{willReadFrequently:true});
  art.fillStyle='#17212d';art.fillRect(0,0,canvas.width,canvas.height);
  art.font='600 13px system-ui';art.textAlign='center';
  const cells=spriteSlots.map((slot,i)=>{
    const x=i%5*192+32,y=Math.floor(i/5)*180+36;
    art.fillStyle='#85efd2';
    art.fillText(slotLabel(slot),x+64,y-12,182);
    art.fillStyle='#516a7c';art.fillRect(x-1,y-1,130,130);
    art.clearRect(x,y,128,128);
    return {slot,x,y};
  });
  return {canvas,art,cells};
}
function paintedCells(image){
  const {canvas,art,cells}=sheetTemplate();
  if(image.naturalWidth!==canvas.width||image.naturalHeight!==canvas.height)
    throw Error('Keep the original '+canvas.width+' × '+canvas.height+' template size.');
  art.clearRect(0,0,canvas.width,canvas.height);
  art.drawImage(image,0,0);
  const painted=cells.filter(({x,y})=>art.getImageData(x,y,128,128).data.some((v,i)=>i%4===3&&v));
  if(!painted.length)throw Error('No painted squares found.');
  return painted;
}

async function replaceArtwork(previous,file){
  const next=await decodeAsset(file,previous.id,file.name);
  for(const [slot,sprite] of Object.entries(theme.sprites)){
    const [x,y,w,h]=sprite.rect;
    if(sprite.asset===previous.id&&(x+w>next.image.naturalWidth||y+h>next.image.naturalHeight)){
      URL.revokeObjectURL(next.url);
      throw Error('Sheet too small for '+slotLabel(slot)+'. Original kept.');
    }
  }
  themeAssets.set(previous.id,next);
  URL.revokeObjectURL(previous.url);
}
