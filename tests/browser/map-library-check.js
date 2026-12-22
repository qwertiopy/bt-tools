async function checkMaps(){
  const name=crypto.randomUUID(),next=name+' renamed';
  const get=key=>MapLibrary.access('readonly',store=>store.get(key));
  const model=MapEditorModel;
  const layered=model.toLevel(model.fromLevel(ArenaMaps.Smog),'tilemap');
  const file=new File([JSON.stringify(layered)],'test.json');
  try{
    await MapLibrary.store(name,await MapLibrary.read(file));
    await MapLibrary.rename(name,next);
    if(await get(name)||(await get(next)).map[0].length!==39)throw Error('Rename failed');
    await MapLibrary.store(name,ArenaMaps.Tower);
    let duplicate=false;
    try{await MapLibrary.rename(name,next)}catch(error){duplicate=error.message.includes('taken')}
    if(!duplicate||(await get(name)).map.length!==10||(await get(next)).map.length!==25)
      throw Error('A name conflict changed a map');
  }finally{
    await MapLibrary.access('readwrite',store=>{
      store.delete(name);
      return store.delete(next);
    });
  }

  // Two identical polygons in the first position must contribute a single vote.
  const full=[[0,0],[2,0],[2,1],[0,1]],half=[[1,0],[2,0],[2,1],[1,1]];
  const cache=new Map([[0,{isovist:{polygons:[full,full]}}],[1,{isovist:{polygons:[half]}}]]);
  const state={zone:{ids:[0,1],area:2},controller:new AbortController()};
  const key=document.createElement('div');
  await RegionView.build(state,{width:2,height:1},[],cache,null,key,()=>{});
  if(!state.image)throw Error(key.textContent);
  const image=new Image();
  image.src=state.image;
  await image.decode();
  const ctx=document.createElement('canvas').getContext('2d');
  ctx.drawImage(image,0,0);
  for(const [x,n] of [[32,1],[96,2]]){
    const rgb=ctx.getImageData(x,32,1,1).data.slice(0,3);
    if(String(rgb)!==String(RegionView.colour(n,2)))throw Error('Incorrect coverage '+n);
  }
}
const output=document.querySelector('p');
checkMaps().then(()=>output.textContent='Passed · Import, rename, duplicate protection and combined visibility',
  error=>output.textContent='Failed · '+error.message);
