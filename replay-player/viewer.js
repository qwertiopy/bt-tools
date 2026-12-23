const el=id=>document.getElementById(id);
const canvas=el('field'),ctx=canvas.getContext('2d');
let replay, frames, paths, deaths, scores, joins, pickups, maps, t=0, playing=false, last=0, end=0;
// Binary search from the recovered viewer. Include events exactly at the seek time.
function before(arr,t) {
  let lo=0,hi=arr.length;
  while(lo<hi){const mid=(lo+hi)>>1;if(arr[mid].timeMs<=t)lo=mid+1;else hi=mid}
  return lo-1;
}
const icons={
  play:'M7 4v16l13-8z', pause:'M8 5v14M16 5v14',
  back:'M9 5l-6 6 6 6M3 11h11q6 0 6 7',
  forward:'M15 5l6 6-6 6M21 11H10q-6 0-6 7',
  full:'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
  exit:'M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5',
  list:'M4 6h1M9 6h11M4 12h1M9 12h11M4 18h1M9 18h11',
  options:'M3 7h4m4 0h10M3 17h10m4 0h4M7 7a2 2 0 1 0 4 0a2 2 0 1 0-4 0M13 17a2 2 0 1 0 4 0a2 2 0 1 0-4 0'
};
function icon(id,key=id){
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  const path=document.createElementNS(svg.namespaceURI,'path');
  svg.setAttribute('viewBox','0 0 24 24');
  svg.setAttribute('aria-hidden','true');
  path.setAttribute('d',icons[key]);
  svg.append(path);
  el(id).replaceChildren(svg);
  el(id).setAttribute('aria-label',el(id).title);
}
for(const id of ['play','back','forward','list','options','full'])icon(id);
function clock(ms){
  const seconds=Math.floor(ms/1000);
  return Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
}
function elimination(d){return d.data.killer+' → '+d.data.username}
let replayFilename;
function setup(data,filename){
  if(!Array.isArray(data?.frames)||!data.frames.length||!Array.isArray(data.eventBuffer)
      ||data.frames.some(f=>!Number.isFinite(f?.timeMs)||!Array.isArray(f.tanks)||!Array.isArray(f.paths)))
    throw Error('Replay needs readable snapshots and events.');
  const events=data.eventBuffer.filter(e=>Number.isFinite(e?.timeOffset)&&e.data)
    .map(e=>({...e,timeMs:e.timeOffset})).sort((a,b)=>a.timeMs-b.timeMs);
  const welcomes=events.filter(e=>e.event==='welcome'&&Array.isArray(e.data.map?.map)
    &&e.data.map.map[0]?.length&&e.data.map.map.every(Array.isArray));
  if(!welcomes.length)throw Error('Replay has no supported map.');
  maps=welcomes;
  frames=data.frames.slice().sort((a,b)=>a.timeMs-b.timeMs);
  paths=frames.filter(f=>f.paths.length);
  prepareEffects(events);
  deaths=events.filter(e=>e.event==='death');
  scores=events.filter(e=>e.event==='kill count');
  joins=events.filter(e=>e.event==='tank info');
  const recorder=data.replayHost||'lordpearl';
  el('pov').textContent=data.arenaVersion===1?'Practice arena':recorder+' POV';
  if(data.arenaVersion===1){
    for(const welcome of maps)welcome.terrain=welcome.data.map.map.map(row=>row.map(tile=>Number(tile!==0&&tile!==3)));
  }else buildCamera(recorder);
  for(const death of deaths){
    const frame=frames[before(frames,death.timeMs)];
    const id=playerId(death.data.username,death.timeMs);
    const tank=frame?.tanks.find(a=>a.id===id);
    const pos=death.data.userPos;
    death.position=hasPosition(pos)?pos:hasPosition(tank)?tank:null;
  }
  pickups=[];
  const active=new Map();
  for(const e of events){
    if(e.event==='welcome'||e.event==='clearPowerUps'){
      for(const p of active.values())p.to=e.timeMs;
      active.clear();
    }
    if(e.event==='power up'||e.event==='power up gone'){
      const old=active.get(e.data.id);
      if(old)old.to=e.timeMs;
      active.delete(e.data.id);
      if(e.event==='power up'){
        const p={...e.data,from:e.timeMs,to:Infinity};
        active.set(p.id,p);
        pickups.push(p);
      }
    }
  }
  replay=data;
  replayFilename=filename;
  end=Math.max(frames.at(-1).timeMs,events.at(-1).timeMs,Number(data.matchLength)||0);
  el('scrub').max=end;
  el('empty').hidden=true;
  el('player').hidden=el('open').hidden=false;
  el('mapAction').hidden=el('btnks').hidden=el('export').hidden=false;
  el('mapName').textContent=data.mapName||'Replay';
  el('status').textContent=paths.length+' path packets · '+(data.unknownFrames?.length||0)+' unknown snapshots';
  el('markers').replaceChildren();
  el('kills').textContent=deaths.length?'':'No eliminations recorded.';
  for(const d of deaths){
    const marker=document.createElement('i');
    marker.style.left=100*d.timeMs/(end||1)+'%';
    el('markers').append(marker);
    const button=document.createElement('button');
    const label=document.createElement('span'),time=document.createElement('time');
    label.textContent=elimination(d);
    time.textContent=clock(d.timeMs);
    button.append(label,time);
    button.onclick=()=>{menu();seek(d.timeMs-2000);setPlaying(true)};
    el('kills').append(button);
  }
  menu();
  setPlaying(false);
  seek(0);
}
function seek(value){
  if(!replay)return;
  t=Math.max(0,Math.min(end,value));
  el('scrub').value=t;
  if(t===end&&playing)setPlaying(false);
  draw();
}
function hasPosition(p){
  return Number.isFinite(p?.x)&&Number.isFinite(p?.y)&&(p.x!==0||p.y!==0);
}
function playerId(name,time){
  const key=String(name).toLowerCase();
  for(let i=before(joins,time);i>=0;i--){
    for(const [user,id] of Object.entries(joins[i].data.idPool||{})){
      if(user.toLowerCase()===key)return id;
    }
  }
}
function positionAt(tank,next,ratio){
  if(!hasPosition(next)||Math.hypot(next.x-tank.x,next.y-tank.y)>80)return tank;
  return {...tank,x:tank.x+(next.x-tank.x)*ratio,y:tank.y+(next.y-tank.y)*ratio};
}
// Cache only recorder samples, so a seek during a gap holds the same view
// as continuous playback, including the wait between death and respawn.
function buildCamera(recorder){
  for(const map of maps)map.track=[];
  for(const frame of frames){
    const map=maps[before(maps,frame.timeMs)];
    if(!map)continue;
    const id=playerId(recorder,frame.timeMs);
    const tank=frame.tanks.find(a=>a.id===id);
    if(hasPosition(tank))map.track.push({timeMs:frame.timeMs,tank});
  }
}
function cameraAt(track,time){
  const i=before(track,time);
  if(i<0)return track[0]?.tank;
  const current=track[i],next=track[i+1],gap=next?.timeMs-current.timeMs;
  if(!current.tank.state||!(gap>0&&gap<=150))return current.tank;
  return positionAt(current.tank,next.tank,(time-current.timeMs)/gap);
}
function drawTank(tank,next,ratio,who){
  if(!hasPosition(tank)||tank.state===0)return;
  const pos=positionAt(tank,next,ratio);
  paintTank(pos,who,el('names').checked);
  if(tank.shield&&!spriteAt('effect.bubble',pos.x,pos.y,94)){
    ctx.beginPath();
    ctx.arc(pos.x,pos.y,47,0,2*Math.PI);
    ctx.strokeStyle=theme.colors.effects.bubbleOutline;
    ctx.lineWidth=3;
    ctx.stroke();
    ctx.fillStyle=theme.colors.effects.bubbleFill;
    ctx.fill();
  }
}
// Blocks per second, indexed by packet type. One block is 100 map units.
const speeds=[4.25,null,null,7.25,3.25,7.25,7.25,null,7.25,null];
const warmupMs=500,cooldownMs=500;
let longestShot=0;
let blasts=[];
const throwFuse=1500,flashMs=450,bottleMs=10000;
function prepareEffects(events){
  // A bottle can be visible even if the throw itself wasn't recorded.
  const hazards=[];
  for(const e of events){
    if(e.event!=='new hazard'||e.data.shape!=='circle'||e.data.renderTypeValue!=='bubble')continue;
    const point=e.data.path?.[0];
    if(Number.isFinite(point?.[1])&&Number.isFinite(point[2])){
      hazards.push({timeMs:e.timeMs,x:point[1],y:point[2],typeCode:9});
    }
  }
  blasts=hazards.slice();
  longestShot=0;
  for(const frame of paths)for(const path of frame.paths){
    const flight=prepareShot(path);
    const {typeCode,points}=path;
    const endPoint=points.at(-1);
    let duration=flight;
    if(endPoint&&typeCode===2){
      const config=maps[Math.max(0,before(maps,frame.timeMs))].data.config;
      const life=config?.match_flashbang_life;
      path.detonationMs=duration=Number.isFinite(life)&&life>0?life*1000:throwFuse;
    }
    if(endPoint&&[1,6,9].includes(typeCode)){
      const {x,y}=endPoint;
      if(typeCode!==6)duration=Math.max(throwFuse,flight);
      const recorded=typeCode===9&&hazards.find(h=>!h.matched&&
        Math.abs(h.timeMs-frame.timeMs-duration)<1000&&Math.hypot(h.x-x,h.y-y)<2);
      if(recorded){
        recorded.matched=true;
        duration=recorded.timeMs-frame.timeMs;
      }else{
        blasts.push({timeMs:frame.timeMs+duration,x,y,typeCode});
      }
      path.detonationMs=duration;
    }
    longestShot=Math.max(longestShot,duration);
  }
  blasts.sort((a,b)=>a.timeMs-b.timeMs);
}
function drawBlasts(start){
  for(let i=before(blasts,t);i>=0;i--){
    const {timeMs,typeCode,x,y}=blasts[i],age=t-timeMs;
    if(age>bottleMs||timeMs<start)break;
    const bottle=typeCode===9;
    if(!bottle&&age>=flashMs)continue;
    ctx.save();
    const size=bottle?200+250*age/bottleMs:typeCode===1?400:250;
    if(!bottle)ctx.globalAlpha=1-age/flashMs;
    if(spriteAt(bottle?'effect.bubble':typeCode===1?'effect.grenade':'effect.rocket',x,y,size)){
      ctx.restore();continue;
    }
    ctx.beginPath();
    if(bottle){
      ctx.arc(x,y,size/2,0,2*Math.PI);
      ctx.fillStyle=theme.colors.effects.bubbleFill;
      ctx.strokeStyle=theme.colors.effects.bubbleOutline;
    }else{
      ctx.rect(x-size/2,y-size/2,size,size);
      ctx.fillStyle=typeCode===1?theme.colors.effects.grenadeFill:theme.colors.effects.rocketFill;
      ctx.strokeStyle=theme.colors.effects.blastOutline;
    }
    ctx.lineWidth=4;
    ctx.fill();ctx.stroke();
    ctx.restore();
  }
}
function prepareShot({typeCode,points}){
  if(typeCode===7)return warmupMs+cooldownMs;
  const speed=speeds[typeCode];
  let ms=0;
  points.forEach((p,i)=>{
    const prev=points[i-1];
    if(speed&&prev)ms+=Math.hypot(p.x-prev.x,p.y-prev.y)*10/speed;
    // Throws and unidentified types use recorded ticks at roughly 30 Hz.
    p.arrivalMs=speed?ms:p.timeRaw*1000/30;
  });
  return points.at(-1)?.arrivalMs||0;
}
function shotAt(points,age){
  const j=points.findIndex(q=>q.arrivalMs>=age);
  if(j<0||age<0)return;
  const a=points[Math.max(0,j-1)],b=points[j];
  const fraction=(age-a.arrivalMs)/(b.arrivalMs-a.arrivalMs||1);
  return {segmentEnd:j,x:a.x+(b.x-a.x)*fraction,y:a.y+(b.y-a.y)*fraction};
}
// Walk backwards along the recorded route. Distance, including the fade,
// stays continuous through ricochets and independent of the display frame rate.
function drawTrail(points,shot,color){
  const length=60;
  let remaining=length,{x,y}=shot;
  ctx.lineWidth=5;
  for(let i=shot.segmentEnd-1;i>=0&&remaining>0;i--){
    const dx=points[i].x-x,dy=points[i].y-y;
    const distance=Math.hypot(dx,dy);
    if(!distance)continue;
    const step=Math.min(distance,remaining);
    const tx=x+dx*step/distance,ty=y+dy*step/distance;
    const fade=ctx.createLinearGradient(x,y,tx,ty);
    const shade=d=>color+Math.round(190*d/length).toString(16).padStart(2,'0');
    fade.addColorStop(0,shade(remaining));
    fade.addColorStop(1,shade(remaining-step));
    ctx.strokeStyle=fade;
    ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(tx,ty);ctx.stroke();
    remaining-=step;
    x=tx;y=ty;
  }
}
function drawSniper(points,age){
  if(age>=warmupMs+cooldownMs)return;
  const charging=age<warmupMs;
  const strength=charging?age/warmupMs:1-(age-warmupMs)/cooldownMs;
  ctx.save();
  if(!charging){
    ctx.globalAlpha=strength;
    for(let i=1;i<points.length;i++)paintBeam(points[i-1],points[i],el('hitboxes').checked);
    ctx.restore();return;
  }
  ctx.beginPath();
  points.forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));
  ctx.setLineDash([12,9]);
  ctx.globalAlpha=0.25+0.6*strength;
  ctx.strokeStyle=theme.colors.effects.sniperCharge;ctx.lineWidth=3;ctx.stroke();
  ctx.restore();
}
function drawExplosions(start){
  for(let i=before(deaths,t);i>=0;i--){
    const {timeMs,position}=deaths[i],progress=(t-timeMs)/550;
    if(progress>=1||timeMs<start)break;
    if(!position)continue;
    ctx.save();
    ctx.translate(position.x,position.y);
    ctx.globalAlpha=1-progress;
    if(drawThemeSprite('effect.explosion',60+116*progress)){ctx.restore();continue}
    ctx.strokeStyle=theme.colors.effects.deathRing;ctx.lineWidth=10*(1-progress);
    ctx.beginPath();ctx.arc(0,0,22+66*progress,0,2*Math.PI);ctx.stroke();
    ctx.fillStyle=progress<0.2?theme.colors.effects.deathFlash:theme.colors.effects.deathCore;
    ctx.beginPath();ctx.arc(0,0,36*(1-progress),0,2*Math.PI);ctx.fill();
    for(let n=0;n<13;n++){
      ctx.rotate(2*Math.PI/13);
      ctx.fillStyle=n%2?theme.colors.effects.sparkA:theme.colors.effects.sparkB;
      ctx.fillRect(18+(65+n%4*12)*progress,-4,16*(1-progress),8);
    }
    ctx.restore();
  }
}
// Visible diameter is about 11 px per 102 px tile in the reference frame.
function drawShots(start,config){
  for(let i=before(paths,t);i>=0;i--){
    const packet=paths[i],age=t-packet.timeMs;
    if(age>longestShot||packet.timeMs<start)break;
    for(const path of packet.paths){
      const points=path.points;
      if(path.typeCode===7){
        if(path.arenaDuration==null||age<path.arenaDuration)drawSniper(points,age);
        continue;
      }
      if(path.detonationMs!=null&&age>=path.detonationMs)continue;
      const thrown=isThrowable(path.typeCode);
      const shot=shotAt(points,age)??(thrown?points.at(-1):null);
      if(!shot)continue;
      const {x,y}=shot;
      const color=projectileColour(path.typeCode);
      if(el('trails').checked&&!thrown)drawTrail(points,shot,color);
      const segment=Math.max(1,shot.segmentEnd??(points.length-1));
      const a=points[segment-1],b=points[segment];
      paintProjectile(path.typeCode,x,y,a&&b?Math.atan2(b.y-a.y,b.x-a.x):0,config,el('hitboxes').checked);

    }
  }
}
function draw(){
  const index=before(frames,t),frame=frames[index],next=frames[index+1];
  // Some recordings send two welcomes before the first snapshot.
  const welcome=maps[Math.max(0,before(maps,Math.max(t,frames[0].timeMs)))];
  let camera;
  if(welcome.terrain){
    const tank=frame?.tanks.find(tank=>tank.id===frame.cameraId);
    const gap=next?.timeMs-frame?.timeMs;
    camera=tank?positionAt(tank,next?.tanks.find(other=>other.id===tank.id),gap?(t-frame.timeMs)/gap:0):
      {x:welcome.terrain[0].length*50,y:welcome.terrain.length*50,overview:true};
  }else camera=cameraAt(welcome.track,t);
  if(canvas.width!==1760||canvas.height!==990){canvas.width=1760;canvas.height=990}
  ctx.clearRect(0,0,canvas.width,canvas.height);
  ctx.save();
  if(camera)drawWorld(camera,welcome,frame,next);
  else{
    ctx.fillStyle=theme.colors.hud.waiting;ctx.font='32px system-ui';ctx.textAlign='center';
    ctx.fillText('Waiting for recorder position',canvas.width/2,canvas.height/2);
  }
  drawDetails(frame,index,camera);
  ctx.restore();
}
function drawWorld(camera,welcome,frame,next){
  if(camera.overview){
    const scale=Math.min(canvas.width/(camera.x*2+120),canvas.height/(camera.y*2+120));
    ctx.translate(canvas.width/2,canvas.height/2);
    ctx.scale(scale,scale);
    ctx.translate(-camera.x,-camera.y);
  }else ctx.translate(canvas.width/2-camera.x,canvas.height/2-camera.y);
  drawMap(welcome.terrain||welcome.data.map.map);
  drawBlasts(welcome.timeMs);
  ctx.fillStyle=theme.colors.hud.pickup;
  for(const p of pickups)if(p.from<=t&&t<p.to){
    const key=String(p.key).toLowerCase();
    const code=key==='bottlebomb'?9:weapons.findIndex(w=>w?.toLowerCase()===key);
    if(!spriteAt('pickup.'+code,p.x,p.y,20))ctx.fillRect(p.x-10,p.y-10,20,20);
  }
  const ids=new Map();
  for(const e of joins){
    if(e.timeMs>t)break;
    for(const [name,id] of Object.entries(e.data.idPool||{}))ids.set(id,{name,team:e.data.tanks?.[name]?.team});
  }
  if(frame&&frame.timeMs>=welcome.timeMs){
    const gap=next?.timeMs-frame.timeMs;
    const ratio=gap>0&&gap<=150?(t-frame.timeMs)/gap:0;
    for(const tank of frame.tanks)drawTank(tank,next?.tanks.find(other=>other.id===tank.id),ratio,ids.get(tank.id));
  }
  drawShots(welcome.timeMs,welcome.data.config);
  drawExplosions(welcome.timeMs);
}
function drawDetails(frame,index,camera){
  const lines=['Snapshot '+(index+1)+' / '+frames.length+' · '+Math.round(t)+' ms'];
  for(const p of frame?.paths||[]){
    if(camera&&el('debug').checked){
      ctx.strokeStyle=theme.colors.projectile.debug;ctx.lineWidth=4;ctx.beginPath();
      p.points.forEach((q,i)=>i?ctx.lineTo(q.x,q.y):ctx.moveTo(q.x,q.y));
      ctx.stroke();
    }
    lines.push('Frame '+frame.index+' byte '+p.byteOffset+' · actor '+p.actorId+' · '+(weapons[p.typeCode]||'Type '+p.typeCode)+' · '+p.points.map(q=>'('+q.x+', '+q.y+') @ '+q.timeRaw).join(' → '));
  }
  el('detail').textContent=lines.join('\n');
  const s=scores[before(scores,t)]?.data;
  el('blue').textContent=s?.blue??0;
  el('red').textContent=s?.red??0;
  el('time').textContent=clock(t)+' / '+clock(end);
  const d=deaths[before(deaths,t)];
  const weapon=d?.data.weapon;
  const label=replay.arenaVersion===1?({re:'Regular',ra:'Rapid',sn:'Sniper'})[weapon]:null;
  el('feed').textContent=el('showFeed').checked&&d&&t-d.timeMs<3000?elimination(d)+' · '+(label||weapon):'';
}
function menu(id){
  for(const [button,panel] of [['list','events'],['options','settings']]){
    const show=id===panel&&el(panel).hidden;
    el(panel).hidden=!show;
    el(button).setAttribute('aria-expanded',String(show));
  }
}
for(const [button,panel] of [['list','events'],['options','settings']]){
  el(button).setAttribute('aria-controls',panel);
  el(button).onclick=e=>{
    menu(panel);
    if(!e.detail&&!el(panel).hidden)el(panel).querySelector('button,input,select')?.focus();
  };
}
document.addEventListener('focusin',e=>{
  if(!e.target.closest('.menu,#options,#list'))menu();
});
document.addEventListener('click',e=>{
  if(!e.target.closest('.menu,#options,#list'))menu();
});
for(const id of ['names','showFeed','trails','hitboxes','debug'])el(id).onchange=()=>seek(t);
el('mapAction').onchange=()=>{
  const tool=el('mapAction').value;
  el('mapAction').value='';
  if(!tool||!replay)return;
  setPlaying(false);
  const event=maps[Math.max(0,before(maps,Math.max(t,frames[0].timeMs)))];
  try{
    if(tool==='download'){
      const name=(replay.mapName||'Map').replace(/[<>:"/\\|?*]/g,'_')+'.json';
      BT.download(new File([JSON.stringify(event.data.map,null,2)],name,{type:'application/json'}));
    }else BT.send(tool,event.data.map,replay.mapName);
  }
  catch(e){el('status').textContent=e.message}
};
let folderHandle,entries=[],pending=[],importId=0;
async function connected(){
  if(typeof indexedDB!=='undefined')folderHandle=await rememberFolder();
  return folderPermission(folderHandle);
}
function renderLibrary(){
  const query=el('filter').value.trim().toLowerCase();
  const list=el('saved');
  list.replaceChildren();
  for(const entry of [...pending,...entries]){
    if(!entry.name.toLowerCase().includes(query))continue;
    const row=document.createElement('div'),play=document.createElement('button');
    const detail=document.createElement('small');
    row.className='row';
    play.textContent=entry.name.replace(/\.(btnks|json)$/i,'');
    detail.textContent=entry.arena?'Arena · '+clock(entry.duration)+' · Blue '+entry.score[0]+' – '+entry.score[1]+' Red':
      entry.file?'Unsaved · This session':folderHandle.name+(entry.legacy?' / ':' / Replays / ')+entry.name;
    const read=()=>entry.arena?ArenaReplays.file(entry.id):entry.file||entry.handle.getFile();
    play.title=entry.name;
    play.style.overflowWrap='anywhere';
    play.append(detail);
    play.onclick=async()=>{
      try{
        const file=await read();
        el('collection').close();
        await openReplays([file],false);
        if(entry.handle&&!entry.legacy)BT.recent('player',file.name,{file:file.name});
      }catch{el('folderInfo').textContent='File unavailable. Reopen the library to refresh.'}
    };
    const download=document.createElement('button');
    download.textContent='Download';
    download.title='Download original '+entry.name;
    download.onclick=async()=>{
      try{BT.download(await read())}
      catch{el('folderInfo').textContent='File unavailable. Reopen the library to refresh.'}
    };
    row.append(play,download);
    if(entry.arena){
      const remove=document.createElement('button');
      remove.textContent='Delete';
      remove.onclick=async()=>{
        if(!confirm('Delete '+entry.name+' from this browser?'))return;
        try{await ArenaReplays.remove(entry.id);await refreshLibrary()}
        catch(error){el('folderInfo').textContent=error.message}
      };
      row.append(remove);
    }
    list.append(row);
  }
  if(!list.childElementCount)list.textContent=query?'No matching replays.':'Your library is empty.';
}
async function refreshLibrary(){
  entries=[];
  const active=await connected();
  const readable=active||await folderPermission(folderHandle,'read');
  el('sync').hidden=!folderHandle||(!pending.length&&active);
  el('sync').textContent=active?'Save imports':'Reconnect';
  el('folder').textContent=folderHandle?'Change folder':'Choose folder';
  el('folderInfo').textContent=active?folderHandle.name+' / Replays · New imports save here automatically.':
    'Arena matches save in this browser. Choose a folder to keep imported replays on disk.';
  if(readable){
    if(!active)el('folderInfo').textContent=folderHandle.name+' · Read only. Reconnect to save imports.';
    const folders=[folderHandle];
    try{folders.unshift(await folderHandle.getDirectoryHandle('Replays'))}
    catch(e){if(e.name!=='NotFoundError')throw e}
    for(const directory of folders)for await(const handle of directory.values()){
      if(handle.kind==='file'&&/\.(btnks|json)$/i.test(handle.name)&&handle.name.toLowerCase()!=='theme.json')entries.push({name:handle.name,handle,legacy:directory===folderHandle});
    }
    entries.sort((a,b)=>b.name.localeCompare(a.name,undefined,{numeric:true}));
  }
  if(typeof ArenaReplays!=='undefined'){
    try{
      const matches=await ArenaReplays.list();
      entries.unshift(...matches.map(meta=>({...meta,arena:true})));
    }catch(error){el('folderInfo').textContent='Arena recordings unavailable. '+error.message}
  }
  renderLibrary();
}
function folderError(err){
  if(err.name!=='AbortError')el('folderInfo').textContent='Folder unavailable. '+err.message;
}
el('filter').oninput=renderLibrary;
function showLibrary(){
  if(el('collection').open)return;
  if(replay)setPlaying(false);
  el('filter').value='';
  el('saved').textContent='Loading…';
  el('collection').showModal();
  refreshLibrary().catch(folderError);
}
el('library').onclick=showLibrary;
if(typeof window!=='undefined'){
  const routeLibrary=()=>{
    if(location.hash==='#library')showLibrary();
    else if(el('collection').open)el('collection').close();
  };
  window.addEventListener('hashchange',routeLibrary);
  el('collection').onclose=()=>{
    if(location.hash==='#library')history.replaceState(history.state,'',location.pathname+location.search);
  };
  routeLibrary();
}
el('folder').onclick=async()=>{
  try{
    folderHandle=await pickLibrary();
    await refreshLibrary();
  }catch(err){folderError(err)}
};
el('sync').onclick=async()=>{
  el('sync').disabled=true;
  try{
    await folderPermission(folderHandle,'readwrite',true);
    while(pending.length){
      await copyToFolder(await folderHandle.getDirectoryHandle('Replays',{create:true}),pending[0].file);
      pending.shift();
    }
    await refreshLibrary();
    el('status').textContent='Library connected · '+folderHandle.name;
  }catch(err){folderError(err)}
  finally{el('sync').disabled=false}
};
el('closeLibrary').onclick=()=>el('collection').close();
el('addFiles').onclick=()=>el('file').click();
async function openReplays(files,save=true){
  if(!files.length||el('movie').open)return;
  const id=++importId;
  if(replay)setPlaying(false);
  el('status').className='';
  const issues=[],queue=[];
  let opened=0,unsaved=0;
  const target=save&&await connected().catch(()=>false)?folderHandle:null;
  for(const file of files){
    try{
      if(/\.zip$/i.test(file.name))queue.push(...await zipEntries(file));
      else queue.push({name:file.name,read:()=>file});
    }catch(err){issues.push(file.name+' — '+err.message)}
  }
  for(const [i,item] of queue.entries()){
    if(id!==importId)return;
    el('status').textContent='Opening '+(i+1)+' / '+queue.length+' · '+item.name;
    try{
      const file=await item.read();
      const data=await readReplay(file,opened>0);
      if(id!==importId)return;
      if(!opened)setup(data,file.name);
      opened++;
      if(save){
        if(target){
          try{
            const name=await copyToFolder(await target.getDirectoryHandle('Replays',{create:true}),file);
            if(opened===1)BT.recent('player',name,{file:name});
            continue;
          }
          catch(err){issues.push(file.name+' — '+err.message)}
        }
        pending.push({name:file.name,file});
        unsaved++;
      }
    }catch(err){issues.push(item.name+' — '+err.message)}
  }
  if(id!==importId)return;
  const messages=[];
  if(opened>1)messages.push(opened+' replays imported');
  if(unsaved)messages.push(unsaved+' unsaved · Open Library to save to a folder');
  if(issues.length){
    el('status').className='error';
    messages.push(...issues.slice(0,3));
    if(issues.length>3)messages.push('and '+(issues.length-3)+' more errors');
  }
  if(messages.length)el('status').textContent=messages.join(' · ');
  if(el('collection').open)refreshLibrary().catch(folderError);
}
el('choose').onclick=el('open').onclick=()=>el('file').click();
el('file').onchange=e=>{
  const files=Array.from(e.target.files);
  e.target.value='';
  if(files.length&&el('collection').open)el('collection').close();
  return openReplays(files);
};
document.ondragover=e=>{e.preventDefault();document.body.classList.add('drag')};
document.ondragleave=e=>{if(!e.relatedTarget)document.body.classList.remove('drag')};
document.ondrop=e=>{
  e.preventDefault();
  document.body.classList.remove('drag');
  if(el('collection').open)el('collection').close();
  openReplays(Array.from(e.dataTransfer.files));
};
el('btnks').onclick=async()=>{
  const current=replay,button=el('btnks');
  if(!current||button.disabled)return;
  button.disabled=true;
  el('status').textContent='Encoding replay…';
  try{
    const file=await Btnks.encode(current,replayFilename);
    BT.download(file);
    if(current===replay)el('status').textContent='Download started · '+file.name;
  }catch(error){
    if(current===replay)el('status').textContent='Export failed · '+error.message;
  }finally{button.disabled=false}
};
let exportJob,previewURL;
function clearMovie(){
  if(previewURL){
    el('preview').pause();
    el('preview').removeAttribute('src');
    el('preview').load();
    el('download').removeAttribute('href');
    URL.revokeObjectURL(previewURL);
    previewURL=null;
  }
  el('saveMovie').onclick=null;
  el('saveMovie').hidden=el('preview').hidden=el('download').hidden=true;
}
el('export').onclick=()=>{
  if(!replay||exportJob)return;
  setPlaying(false);
  menu();
  el('from').value=0;
  el('from').max=el('until').max=el('until').value=end/1000;
  el('movieStatus').textContent='Keep the full range or select a clip.';
  el('movie').showModal();
};
el('movie').onclose=()=>{exportJob?.abort();clearMovie()};
el('closeMovie').onclick=()=>el('movie').close();
el('bounds').oninput=()=>{clearMovie();el('movieStatus').textContent=''};
el('render').onclick=async()=>{
  if(exportJob){exportJob.abort();return}
  const from=Math.round(el('from').valueAsNumber*1000),to=Math.round(el('until').valueAsNumber*1000);
  const status=el('movieStatus');
  if(!(from>=0&&from<to&&to<=end)){
    status.textContent='Choose a valid time range within the replay.';
    return;
  }
  clearMovie();
  const previous=t,job=new AbortController();
  exportJob=job;
  el('from').disabled=el('until').disabled=true;
  el('render').textContent='Cancel';
  el('progress').hidden=false;
  el('progress').value=0;
  status.textContent='Preparing video…';
  try{
    const blob=await encodeMovie(from,to,(ms,pen)=>{
      t=ms;
      draw();
      pen.fillStyle=theme.colors.hud.exportBackground;
      pen.fillRect(0,0,1280,720);
      pen.drawImage(canvas,0,0,1280,720);
      const feed=el('feed').textContent;
      if(feed){
        pen.font='bold 18px system-ui';pen.textAlign='center';
        pen.strokeStyle=theme.colors.hud.exportBackground;pen.lineWidth=5;
        pen.strokeText(feed,640,685);pen.fillStyle='white';pen.fillText(feed,640,685);
      }
    },fraction=>{
      el('progress').value=fraction;
      status.textContent='Encoding · '+Math.floor(fraction*100)+'%';
    },job.signal);
    job.signal.throwIfAborted();
    previewURL=URL.createObjectURL(blob);
    el('saveMovie').onclick=async()=>{
      try{status.textContent=(await BT.save('Exports',new File([blob],el('download').download,{type:'video/mp4'}))).message}
      catch(e){status.textContent=e.message}
    };
    el('preview').src=el('download').href=previewURL;
    el('download').download=(replay.mapName||'Replay').replace(/[^a-z0-9 ._-]/gi,'_')+'-'+from+'-'+to+'.mp4';
    el('saveMovie').hidden=el('preview').hidden=el('download').hidden=false;
    status.textContent='Ready · '+(blob.size/1048576).toFixed(1)+' MB';
  }catch(err){status.textContent=job.signal.aborted?'Export cancelled.':err.message}
  finally{
    exportJob=null;
    el('render').textContent='Create MP4';
    el('from').disabled=el('until').disabled=false;
    el('progress').hidden=true;
    seek(previous);
    if(themePending){themePending=false;loadPlayerTheme()}
  }
};
function setPlaying(value){
  playing=value;
  last=performance.now();
  el('play').title=playing?'Pause (Space)':'Play (Space)';
  icon('play',playing?'pause':'play');
}
function toggle(){
  if(!replay)return;
  if(t===end)seek(0);
  setPlaying(!playing);
}
// The editor runs in its own tab. Reload applied themes without losing the replay.
let themePending=false;
async function loadPlayerTheme(){
  if(exportJob){themePending=true;return}
  try{
    const pack=await preference('activeTheme');
    if(!pack)return;
    await installTheme(pack);
    el('blue').style.color=theme.colors.tank.blue;
    el('red').style.color=theme.colors.tank.red;
    el('stage').style.background=theme.colors.hud.exportBackground;
    el('themeOpen').title='Active theme · '+theme.name;
    if(replay)draw();
  }catch(err){el('status').textContent='Theme unavailable. '+err.message}
}
if(typeof indexedDB!=='undefined'){
  loadPlayerTheme();
  if(typeof BroadcastChannel!=='undefined'){
    const updates=new BroadcastChannel('replay-theme');
    updates.onmessage=loadPlayerTheme;
  }else window.addEventListener('focus',loadPlayerTheme);
}
el('themeOpen').onclick=()=>{if(replay)setPlaying(false)};
el('scrub').oninput=e=>seek(+e.target.value);
el('play').onclick=canvas.onclick=toggle;
el('back').onclick=()=>seek(t-5000);
el('forward').onclick=()=>seek(t+5000);
function jump(target){
  if(target){setPlaying(false);seek(target.timeMs)}
}
el('next').onclick=()=>jump(paths[before(paths,t)+1]);
el('previous').onclick=()=>jump(paths[before(paths,Math.ceil(t)-1)]);
el('death').onclick=()=>jump(deaths[before(deaths,t)+1]);
el('full').hidden=!document.fullscreenEnabled;
el('full').onclick=async()=>{
  if(!document.fullscreenEnabled)return;
  if(document.fullscreenElement)await document.exitFullscreen();
  else await el('player').requestFullscreen();
};
function setFocusedView(focused){
  el('player').classList.toggle('focused-view',focused);
  if(focused){
    menu();
    canvas.focus({preventScroll:true});
  }
}
document.onfullscreenchange=()=>{
  const fullscreen=document.fullscreenElement===el('player');
  setFocusedView(fullscreen);
  el('full').title=fullscreen?'Exit fullscreen (F)':'Fullscreen (F)';
  icon('full',fullscreen?'exit':'full');
};
document.onkeydown=e=>{
  if(e.target.closest?.('bt-tools,bt-versions'))return;
  if(!replay||el('movie').open||el('collection').open||e.altKey||e.ctrlKey||e.metaKey)return;
  if(e.key==='Escape'){
    const trigger=document.querySelector('#list[aria-expanded=true],#options[aria-expanded=true]');
    menu();
    trigger?.focus();
    return;
  }
  if(e.key.toLowerCase()==='h'&&document.fullscreenElement===el('player')){
    if(!e.repeat)setFocusedView(!el('player').classList.contains('focused-view'));
    e.preventDefault();
    return;
  }
  if(e.target.matches('select,input[type=checkbox],summary'))return;
  if(e.key===' '&&e.target.matches('button'))return;
  switch(e.key.toLowerCase()){
    case ' ':case 'k':toggle();break;
    case 'arrowleft':seek(t-5000);break;
    case 'arrowright':seek(t+5000);break;
    case '.':jump(frames[before(frames,t)+1]);break;
    case ',':jump(frames[before(frames,Math.ceil(t)-1)]);break;
    case 'f':el('full').click();break;
    default:
      if(!/^[0-9]$/.test(e.key))return;
      seek(end*Number(e.key)/10);
  }
  e.preventDefault();
};
function tick(now){
  if(playing)seek(t+Math.max(0,now-last)*Number(el('speed').value));
  last=now;
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);
if(typeof window!=='undefined'){
  const query=new URLSearchParams(location.search);
  const file=query.get('file'),arenaId=query.get('arena');
  if(arenaId)BTPage.waitFor((async()=>{
    try{await openReplays([await ArenaReplays.file(arenaId)],false)}
    catch(error){el('status').textContent=error.message}
  })());
  else if(file)BTPage.waitFor((async()=>{
    try{
      const root=await rememberFolder();
      if(!await folderPermission(root,'read'))throw Error('Reconnect your workspace under Tools and reload.');
      const directory=await root.getDirectoryHandle('Replays');
      await openReplays([await (await directory.getFileHandle(file)).getFile()],false);
      BT.recent('player',file,{file});
    }catch(e){el('status').textContent=e.message}
  })());
  else BT.recent(location.hash==='#library'?'library':'player','Launch');
}
