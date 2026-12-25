const canvas=document.querySelector('canvas'),ctx=canvas.getContext('2d');
const ui=id=>document.getElementById(id);
const debugMenu=arenaDebug(ui);
const keys=new Set();
const matrixView=arenaMatrixView(ui,()=>({arena,game,focus:cameraTarget()}),render);
let arena=Arena,mapName='Tower',recording=null;
function initialMatch(){
  const saved=BotProfiles.load();
  // A lineup saved on a larger map may not fit Tower.
  try{return arena.create(saved)}
  catch(error){
    if(!saved.slots)throw error;
    return arena.create({...saved,role:'b',blueBots:0,redBots:1});
  }
}
let game=initialMatch(),playing=false,started=false,aim=null,fire=false;
let previous=0,credit=0,clicked=false;
const timeScales=[.25,.5,1,1.5,2,5,10];
let timeScale=1,uiHidden=false;
function nextSpeed(current){
  return timeScales[(timeScales.indexOf(current)+1)%timeScales.length];
}
function cycleSpeed(){
  if(tasEditor?.active){
    const speed=ui('tasSpeed');
    speed.value=String(nextSpeed(Number(speed.value)));
    return;
  }
  timeScale=nextSpeed(timeScale);
  ui('timeScale').textContent=ui('menuSpeed').textContent=timeScale+'×';
  ui('timeScale').classList.toggle('accelerated',timeScale!==1);
}
ui('timeScale').onclick=()=>{ui('timeScale').blur();cycleSpeed()};
function hideUI(hidden){
  uiHidden=hidden;
  canvas.parentElement.classList.toggle('hideUI',hidden);
  if(hidden)document.activeElement?.blur();
  resize();
}
let drag=null,tasEditor=null;
const botWeapons=[7,0,3];
function counts(row){
  return botWeapons.map(code=>row.filter(c=>c===code).length);
}
// Match the replay camera's 9.9-block height on desktop.
let scale=1;
function cameraTarget(){
  return game.player||game.bots[ui('camera').selectedIndex-1];
}
function setCamera(){
  const focus=cameraTarget();
  scale=focus?Math.min(canvas.height/990,canvas.width/1200):
    Math.min(canvas.height/(arena.map.length*100+180),canvas.width/(arena.map[0].length*100+120));
  const x=focus?.x??arena.map[0].length*50,y=focus?.y??arena.map.length*50;
  ctx.setTransform(scale,0,0,scale,canvas.width/2-x*scale,canvas.height/2-y*scale);
}
ui('camera').onchange=()=>{ui('camera').blur();render()};
function resize(){
  const ratio=window.devicePixelRatio||1;
  canvas.width=Math.round(canvas.clientWidth*ratio);
  canvas.height=Math.round(canvas.clientHeight*ratio);
  render();
}
window.addEventListener('resize',resize);

function ring(tank,r,color,width){
  ctx.beginPath();
  ctx.arc(tank.x,tank.y,r,0,2*Math.PI);
  ctx.strokeStyle=color;
  ctx.lineWidth=width;
  ctx.stroke();
}
function render(){
  const timing=debugMenu.sample;
  const start=timing&&performance.now();
  const {player,bots,score}=game;
  const fx=theme.colors.effects;
  ctx.setTransform(1,0,0,1,0,0);
  ctx.fillStyle=theme.colors.hud.exportBackground;
  ctx.fillRect(0,0,canvas.width,canvas.height);
  setCamera();
  drawMap(arena.map);
  matrixView.paint(ctx);
  for(const item of game.pickups){
    if(item.delay||spriteAt('pickup.3',item.x,item.y,44))continue;
    ctx.save();
    ctx.translate(item.x,item.y);
    ctx.fillStyle=theme.colors.hud.pickup;
    ctx.fillRect(-19,-19,38,38);
    ctx.fillStyle=theme.colors.tank.outline;
    for(const x of [-10,0,10])ctx.fillRect(x-3,-10,6,20);
    ctx.restore();
  }
  let status='';
  if(playing){
    if(drag&&!drag.valid)status='Move to open floor';
    else if(!player){
      const focus=cameraTarget();
      if(focus?.respawnTicks)status=focus.name+' respawns in '+Math.ceil(focus.respawnTicks/120)+'s';
    }
    else if(player.respawnTicks)status='Respawning in '+Math.ceil(player.respawnTicks/120)+'s';
    else if(bots.length===1&&bots[0].respawnTicks)status='Bot respawns in '+Math.ceil(bots[0].respawnTicks/120)+'s';
    else if(player.shield)status='Protected · '+Math.ceil(player.shield/120)+'s';
    else if(game.ammo)status='Rapid · '+game.ammo;
  }
  if(!tasEditor?.active&&game.events.length)ArenaChat.events(game.events);
  ui('state').hidden=!status;
  if(ui('state').textContent!==status)ui('state').textContent=status;
  if(ui('blue').textContent!==String(score[0]))ui('blue').textContent=score[0];
  if(ui('red').textContent!==String(score[1]))ui('red').textContent=score[1];
  for(const bot of bots){
    const {lock}=bot;
    const age=player?.respawnTicks&&bots.length===1?Math.round(game.timers.respawn*120)-player.respawnTicks:lock?.age;
    if(!lock)continue;
    ctx.save();
    if(lock.time){
      ctx.setLineDash([14,9]);
      ctx.strokeStyle=fx.sniperCharge;
      ctx.lineWidth=3;
      ctx.beginPath();
      for(const beam of lock.beams){
        ctx.moveTo(bot.x,bot.y);
        ctx.lineTo(beam.end.x,beam.end.y);
      }
      ctx.stroke();
      ctx.setLineDash([]);
      ring(bot,42,fx.sniperCharge,1+6*(1-lock.time/arena.charge));
    }else if(age<30){
      ctx.globalAlpha=1-age/30;
      ctx.shadowBlur=10;
      ctx.shadowColor=fx.sniperBeam;
      for(const beam of lock.beams)paintBeam(lock.origin,beam.end);
    }
    ctx.restore();
  }
  for(const shot of game.shots)paintProjectile(shot.code,shot.x,shot.y,Math.atan2(shot.dy,shot.dx),undefined,false,shot.source.team);
  for(const tank of game.tanks){
    if(tank.respawnTicks){
      paintDeath(tank,Math.round(game.timers.respawn*120)-tank.respawnTicks,fx);
      continue;
    }
    paintTank(tank,tank,!uiHidden&&tank!==player);
    if(tank.shield&&!spriteAt('effect.bubble',tank.x,tank.y,94)){
      ring(tank,47,fx.bubbleOutline,3);
      ctx.fillStyle=fx.bubbleFill;
      ctx.fill();
    }
  }
  if(tasEditor?.active&&!uiHidden)tasEditor.guide(ctx);
  if(drag&&!uiHidden){
    ring(drag.bot,46,theme.colors.hud.pickup,4);
    if(!drag.valid)ring(drag.point,35,'#ff796e',5);
  }
  if(timing)timing.render+=performance.now()-start;
}
function paintDeath(dead,age,fx){
  if(age<66){
    const t=age/66;
    ctx.save();
    ctx.globalAlpha=1-t;
    if(!spriteAt('effect.explosion',dead.x,dead.y,60+116*t)){
      ring(dead,22+66*t,fx.deathRing,10*(1-t));
      ctx.fillStyle=t<.2?fx.deathFlash:fx.deathCore;
      ctx.fill();
      ctx.translate(dead.x,dead.y);
      for(let i=0;i<13;i++){
        ctx.rotate(Math.PI*2/13);
        ctx.fillStyle=i%2?fx.sparkA:fx.sparkB;
        ctx.fillRect(18+(65+i%4*12)*t,-4,16*(1-t),8);
      }
    }
    ctx.restore();
  }
}
function reportSave(session,promise){
  ui('replayStatus').textContent='Saving replay…';
  ui('watchReplay').removeAttribute('href');
  ui('saveReplay').disabled=ui('exportReplay').disabled=true;
  promise.then(()=>{
    if(recording!==session)return;
    ui('replayStatus').textContent='Autosaved to Local library → Replays';
    ui('watchReplay').href='../replay-player/?arena='+session.id;
    ui('saveReplay').disabled=ui('exportReplay').disabled=false;
  }).catch(error=>{
    if(recording===session)ui('replayStatus').textContent='Replay save failed. '+error.message;
  });
}
ui('exportReplay').onclick=async()=>{
  const session=recording;
  ui('exportReplay').disabled=true;
  ui('replayStatus').textContent='Encoding replay…';
  try{
    const file=await ArenaReplays.file(session.id);
    const result=await Btnks.encode(JSON.parse(await file.text()),file.name);
    BT.download(result);
    if(session===recording)ui('replayStatus').textContent='Download started · '+result.name;
  }catch(error){
    if(session===recording)ui('replayStatus').textContent='Export failed · '+error.message;
  }finally{
    if(session===recording)ui('exportReplay').disabled=false;
  }
};
ui('saveReplay').onclick=async()=>{
  const session=recording;
  ui('saveReplay').disabled=true;
  try{
    const file=await ArenaReplays.file(session.id);
    const result=await BT.save('Replays',file);
    if(session===recording)ui('replayStatus').textContent=result.message;
  }catch(error){
    if(session===recording)ui('replayStatus').textContent=error.message;
  }finally{
    if(session===recording)ui('saveReplay').disabled=false;
  }
};
function toggle(run){
  endPointer();
  playing=run;
  if(run&&!started){
    BT.recent('arena','Practice arena');
    recording=recordArena(game,arena,mapName);
    recording.start(cameraTarget());
  }
  ui('recording').hidden=run||!recording?.ticks;
  if(!run&&recording?.ticks)reportSave(recording,recording.save(cameraTarget()));
  started=started||run;
  keys.clear();
  clicked=fire=false;
  ui('overlay').hidden=run;
  ui('pause').hidden=!run;
  ui('match').hidden=ui('reset').hidden=!started;
  ui('camera').hidden=!!game.player||!run;
  ui('returnToTank').hidden=!run||!game.human||!!game.player;
  ui('spectate').hidden=!game.player||started;
  ui('tasOpen').hidden=game.timers.role==='spectate';
  ArenaChat.show(run);
  ui('heading').textContent=started?'Paused':'Practice arena';
  ui('play').textContent=started?'Resume':game.player?'Start practice':'Start spectating';
  previous=performance.now();
  credit=0;
  render();
}
function updateRoster(focus){
  const role=game.player?.team||'spectate';
  const side=(team,name)=>{
    const n=game.bots.filter(b=>b.team===team).length;
    return n&&n+' '+name+' bot'+(n===1?'':'s');
  };
  ui('lineupSummary').textContent=[{b:'You on Blue',r:'You on Red',spectate:'Spectator'}[role],
    side('b','blue'),side('r','red')].filter(Boolean).join(' · ');
  const camera=ui('camera');
  camera.replaceChildren(new Option('Full map'),...game.bots.map(bot=>
    new Option(bot.name+' · '+(bot.team==='b'?'Blue':'Red'))));
  camera.selectedIndex=game.bots.indexOf(focus)+1;
  camera.hidden=!!game.player||!playing;
  ui('returnToTank').hidden=!playing||!game.human||!!game.player;
  ArenaChat.setRole(role);
}
ArenaChat.command=text=>{
  const result=arena.command(game,text,cameraTarget());
  updateRoster(result.focus);
  render();
  return result.message;
};
ui('returnToTank').onclick=()=>ArenaChat.command('/spectate me');
function reset(timers=game.timers,next=arena.create(timers)){
  debugMenu.clear();
  tasEditor?.reset();
  recording=null;
  game=next;
  updateRoster();
  ui('help').textContent=game.player?'WASD to move · Hold click to fire · G + drag to move a bot · Enter to chat':
    'Click a tank to follow · Arrows to switch · Space for full map · Enter to chat';
  ArenaChat.reset(game.timers.role);
  started=false;
  aim=null;
  toggle(false);
}
function frame(now){
  const tas=tasEditor?.active;
  const running=tas?tasEditor.running:playing&&!drag;
  debugMenu.fps(now,running);
  if(debugMenu.enabled){
    const state=running?(tas?'TAS':'Live'):started||tas?'Paused':'Ready';
    debugMenu.begin(now,arena,game,running,state,tas?Number(ui('tasSpeed').value):timeScale);
  }
  if(tasEditor?.active)tasEditor.frame(now);
  else if(playing&&!drag){
    // Scale elapsed time only. Physics and recordings stay at 120 ticks per game second.
    credit+=Math.min(100,Math.max(0,now-previous))*0.12*timeScale;
    previous=now;
    const down=(a,b)=>Number(keys.has(a)||keys.has(b));
    const input={x:down('KeyD','ArrowRight')-down('KeyA','ArrowLeft'),
      y:down('KeyS','ArrowDown')-down('KeyW','ArrowUp'),aimAngle:aim?pointerAngle(aim):null,fire};
    while(credit>=1){
      input.fire=fire||clicked;
      clicked=false;
      const saving=recording.step(input,cameraTarget());
      if(saving)reportSave(recording,saving);
      credit--;
    }
    render();
  }
  if(debugMenu.sample)debugMenu.end(arena);
  requestAnimationFrame(frame);
}
function offset(event){
  const box=canvas.getBoundingClientRect();
  return {x:(event.clientX-box.left-box.width/2)*canvas.width/(box.width*scale),
          y:(event.clientY-box.top-box.height/2)*canvas.height/(box.height*scale)};
}
function pointerAngle(event){
  const delta=offset(event);
  return Math.atan2(delta.y,delta.x);
}
function dragTo(e){
  const delta=offset(e);
  drag.point={x:game.player.x+delta.x,y:game.player.y+delta.y};
  drag.valid=arena.placeBot(game,drag.point,drag.bot);
  render();
}
canvas.onpointermove=e=>{
  if(tasEditor?.active)return;
  if(!drag)aim=e;
  else if(e.pointerId===drag.id)dragTo(e);
};
canvas.onpointerdown=e=>{
  if(!playing||drag||e.button!==0)return;
  if(ArenaChat.active){ArenaChat.edit(false);return}
  if(!game.player){
    const delta=offset(e),focus=cameraTarget();
    const x=(focus?.x??arena.map[0].length*50)+delta.x;
    const y=(focus?.y??arena.map.length*50)+delta.y;
    const index=game.bots.findIndex(b=>!b.respawnTicks&&Math.hypot(b.x-x,b.y-y)<=45);
    ui('camera').selectedIndex=index+1;
    render();
    return;
  }
  canvas.setPointerCapture(e.pointerId);
  if(keys.has('KeyG')){
    clicked=fire=false;
    if(game.player.respawnTicks)return;
    const delta=offset(e);
    const distance=bot=>Math.hypot(bot.x-game.player.x-delta.x,bot.y-game.player.y-delta.y);
    const bot=game.bots.filter(b=>!b.respawnTicks).sort((a,b)=>distance(a)-distance(b))[0];
    if(!bot)return;
    drag={id:e.pointerId,bot};
    canvas.style.cursor='grabbing';
    dragTo(e);
    return;
  }
  aim=e;
  clicked=fire=true;
};
function endPointer(e){
  if(drag&&e&&e.pointerId!==drag.id)return;
  fire=false;
  if(drag){
    drag=null;
    previous=performance.now();
    render();
  }
  canvas.style.cursor=keys.has('KeyG')&&e?'grab':'';
}
canvas.onlostpointercapture=canvas.onpointercancel=canvas.onpointerup=endPointer;
function openChat(){
  if(!playing||drag)return;
  if(uiHidden)hideUI(false);
  keys.clear();
  clicked=fire=false;
  ArenaChat.edit(true);
}
ui('chatOpen').onclick=openChat;
window.addEventListener('keydown',e=>{
  if(e.ctrlKey||e.metaKey||e.altKey||document.querySelector('dialog[open]')||
     document.activeElement.localName==='bt-tools')return;
  if(ArenaChat.active){
    if(e.code==='Escape'){e.preventDefault();ArenaChat.edit(false)}
    return;
  }
  if(e.target.matches?.('input[type=number],textarea,[contenteditable=true]'))return;
  if(e.code==='Escape'&&uiHidden){
    e.preventDefault();
    if(!e.repeat){hideUI(false);pause()}
    return;
  }
  if(['KeyH','KeyP','KeyT','KeyM','F3'].includes(e.code)){
    e.preventDefault();
    if(e.repeat)return;
    if(e.code==='F3')debugMenu.toggle();
    if(e.code==='KeyH')hideUI(!uiHidden);
    if(e.code==='KeyT')cycleSpeed();
    if(e.code==='KeyP'){
      if(tasEditor?.active)tasEditor.pauseOrResume();
      else if(started)toggle(!playing);
    }
    if(e.code==='KeyM'&&(playing||tasEditor?.active||uiHidden)&&arena.navigation)matrixView.toggle();
    return;
  }
  if(tasEditor?.active)return;
  if(playing&&e.code==='Enter'&&!e.repeat){e.preventDefault();openChat();return}
  if(e.code==='Escape'&&!e.repeat&&started){toggle(!playing);return}
  if(!playing)return;
  if(!game.player){
    const camera=ui('camera');
    if(e.target===camera)return;
    if(e.code==='Space')camera.selectedIndex=0;
    else if(e.code==='ArrowRight'||e.code==='ArrowLeft'){
      const n=game.bots.length,i=camera.selectedIndex;
      if(!n)return;
      camera.selectedIndex=e.code==='ArrowRight'?i%n+1:i<=1?n:i-1;
    }else return;
    e.preventDefault();
    render();
    return;
  }
  if(e.code==='KeyG'&&!drag)canvas.style.cursor='grab';
  if(e.code.startsWith('Arrow'))e.preventDefault();
  keys.add(e.code);
});
window.addEventListener('keyup',e=>{
  keys.delete(e.code);
  if(e.code==='KeyG'&&!drag)canvas.style.cursor='';
});
function pause(){if(tasEditor?.active)tasEditor.stop();else if(playing)toggle(false)}
window.addEventListener('blur',pause);
window.addEventListener('pagehide',pause);
document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()});
document.querySelector('bt-tools').addEventListener('click',pause);
function selectMap(value,name){
  const next=Arena.forMap(value);
  const match=next.create(game.timers);
  arena=next;
  mapName=name;
  ui('chooseMap').textContent='Map · '+name;
  reset(game.timers,match);
  ui('mapPicker').close();
}
const library=document.querySelector('map-library');
library.choose=selectMap;
ui('chooseMap').onclick=()=>{
  ui('mapPicker').showModal();
  library.refresh();
};
ui('closeMaps').onclick=()=>ui('mapPicker').close();
ui('pause').onclick=pause;
ui('play').onclick=()=>toggle(true);
ui('spectate').onclick=()=>{
  const {blueBots,redBots}=game.timers;
  reset({...game.timers,role:'spectate',blueBots:Math.max(1,blueBots),redBots:Math.max(1,redBots)});
  toggle(true);
};
ui('reset').onclick=()=>reset();
function numberRows(){
  const rows=ui('cycle').children;
  Array.from(rows).forEach((row,i)=>{
    row.firstChild.textContent=i+1;
    row.querySelectorAll('input').forEach((field,j)=>{
      field.setAttribute('aria-label','Attack '+(i+1)+' '+(j===botWeapons.length?'delay in seconds':projectileName(botWeapons[j])));
    });
    const [up,copy,remove]=row.querySelectorAll('button');
    up.disabled=i===0;
    remove.disabled=rows.length===1;
    for(const button of [up,copy,remove])button.setAttribute('aria-label',button.title+' · '+(i+1));
  });
}
function addAttack(values,after,delay=null){
  const row=document.createElement('div');
  row.className='attack';
  row.append(document.createElement('span'));
  const fields=values.map(value=>{
    const field=document.createElement('input');
    Object.assign(field,{type:'number',min:0,max:arena.shotLimit,required:true,value});
    row.append(field);
    return field;
  });
  const wait=document.createElement('input');
  Object.assign(wait,{type:'number',min:0,max:60,step:.01,placeholder:'Default',value:delay??''});
  row.append(wait);
  row.oninput=()=>{
    const total=fields.reduce((sum,field)=>sum+field.valueAsNumber,0);
    fields[0].setCustomValidity(total===0?'Add at least one shot or remove this attack.':
      total>arena.shotLimit?'Use at most five shots per attack.':'');
  };
  row.oninput();
  const actions=document.createElement('span');
  function action(icon,title,run){
    const button=document.createElement('button');
    Object.assign(button,{type:'button',textContent:icon,title});
    button.onclick=()=>{run();numberRows()};
    actions.append(button);
  }
  action('↑','Move attack up',()=>row.previousElementSibling.before(row));
  action('⧉','Duplicate attack',()=>addAttack(fields.map(field=>field.value),row,wait.value));
  action('×','Remove attack',()=>row.remove());
  row.append(actions);
  if(after)after.after(row);
  else ui('cycle').append(row);
  return row;
}
function showCycle(cycle,delays){
  ui('cycle').replaceChildren();
  cycle.forEach((row,i)=>addAttack(counts(row),null,delays?.[i]));
  numberRows();
}
ui('add').onclick=()=>{
  const row=addAttack([0,1,0]);
  numberRows();
  row.querySelector('input').focus();
};
ui('defaults').onclick=()=>showCycle(arena.cycle);
let draft,editing;
const plannerInputs={};
for(const [title,keys] of [
  ['Prediction and timing',['humanMs','syncMs','wallMemoryMs']],
  ['Shared target selection',['proximity','clear','obstructed','stickiness','shield']],
  ['Advanced attack search',['ammo','flight','bank','banks','containment','denyPeeks','cornerPush','positionValue','counterValue']],
  ['Tower positioning',['travel','steps','spacing','positionBank','visibility']]
]){
  const heading=document.createElement('h4'),group=document.createElement('div');
  heading.textContent=title;
  group.className='options';
  for(const key of keys){
    const [text,,max,step]=BotProfiles.fields[key];
    const label=document.createElement('label'),field=document.createElement(key==='denyPeeks'||key==='cornerPush'?'select':'input');
    if(key==='denyPeeks')field.append(new Option('Exits only','0'),new Option('All peeks','1'));
    else if(key==='cornerPush')field.append(new Option('Off','0'),new Option('On','1'));
    else Object.assign(field,{type:'number',min:0,max,step,required:true});
    field.oninvalid=()=>ui('plannerSettings').open=true;
    plannerInputs[key]=field;
    label.append(text,field);
    group.append(label);
  }
  ui('plannerFields').append(heading,group);
}
function showPlanner(values){
  for(const [key,value] of Object.entries(BotProfiles.preferences(values)))plannerInputs[key].value=value;
}
ui('resetPlanner').onclick=()=>showPlanner();
function readTraits(){
  const optional=field=>field.value===''?null:field.valueAsNumber;
  const delays=[];
  const cycle=Array.from(ui('cycle').children,row=>{
    const fields=Array.from(row.querySelectorAll('input'));
    delays.push(optional(fields.pop()));
    return fields.flatMap((field,i)=>Array(field.valueAsNumber).fill(botWeapons[i]));
  });
  const planner=Object.fromEntries(Object.entries(plannerInputs).map(([k,v])=>[k,v.tagName==='SELECT'?Number(v.value):v.valueAsNumber]));
  return {cycle,delays,planner,reactionTime:optional(ui('reactionTime')),maxAttackDistance:optional(ui('maxAttackDistance')),dodge:ui('dodge').checked,followDistance:ui('range').valueAsNumber,
    attackRhythm:ui('rhythm').valueAsNumber/120};
}
function showTraits(traits){
  showPlanner(traits.planner);
  const reaction=ui('reactionTime');
  reaction.required=editing===-1;
  reaction.placeholder='Shared ('+(draft.shared.reactionTime??0)+')';
  reaction.value=traits.reactionTime??(editing===-1?0:'');
  ui('dodge').checked=traits.dodge;
  ui('range').value=traits.followDistance;
  // Stored profiles and older .btbots files express rhythm in seconds.
  ui('rhythm').value=Math.ceil(traits.attackRhythm*120-1e-9);
  ui('maxAttackDistance').value=traits.maxAttackDistance??'';
  showCycle(traits.cycle,traits.delays);
}
function showProfile(index){
  editing=index;
  const profile=draft.profiles[index];
  ui('profile').value=String(index);
  ui('exportBot').disabled=!profile;
  ui('botName').setCustomValidity('');
  ui('removeProfile').hidden=index<BotProfiles.defaults().length;
  ui('profileFields').hidden=!profile;
  ui('botName').disabled=!profile;
  ui('botName').value=profile?.name||'';
  ui('customTraits').checked=!!profile?.traits;
  ui('traits').disabled=!!profile&&!profile.traits;
  ui('profileHint').textContent=profile?'Changes apply to every slot using this profile. Enable custom traits to override shared settings.':
    'Shared settings apply to bots without custom traits. Profiles are saved in this browser.';
  showTraits(profile?.traits||draft.shared);
}
function captureProfile(){
  for(const input of ui('traits').querySelectorAll('input'))if(!input.reportValidity())return false;
  if(editing===-1)draft.shared=readTraits();
  else{
    const name=BotProfiles.normalize(ui('botName').value);
    const profiles=draft.profiles.slice();
    profiles[editing]={name,traits:ui('customTraits').checked?readTraits():null};
    try{BotProfiles.validate(profiles)}
    catch(error){
      ui('botName').setCustomValidity(error.message);
      ui('botName').reportValidity();
      return false;
    }
    draft.profiles=profiles;
    ui('profile').options[editing+1].textContent=(editing+1)+' · '+name;
    for(const select of ui('lineup').querySelectorAll('select:not(.copies)'))select.options[editing].textContent=name;
  }
  return true;
}
ui('botName').oninput=()=>ui('botName').setCustomValidity('');
ui('profile').onchange=()=>{
  const next=Number(ui('profile').value);
  if(captureProfile())showProfile(next);
  else ui('profile').value=String(editing);
};
ui('customTraits').onchange=()=>{
  ui('traits').disabled=!ui('customTraits').checked;
  showTraits(ui('customTraits').checked&&draft.profiles[editing].traits||draft.shared);
};
function profileMenu(){
  ui('profile').replaceChildren(new Option('Shared settings','-1'),
    ...draft.profiles.map((p,i)=>new Option((i+1)+' · '+p.name,String(i))));
}
function renderSlots(){
  const limit=arena.teamLimit(draft.profiles);
  const size=team=>Math.min(limit,Math.max(ui('role').value===team?0:1,draft.slots[team].length));
  draft.slots=BotProfiles.lineup({...draft,blueBots:size('b'),redBots:size('r')});
  ui('lineup').replaceChildren();
  for(const team of ['b','r']){
    const group=document.createElement('section');
    const slots=draft.slots[team],name=team==='b'?'Blue':'Red';
    const heading=document.createElement('div'),add=document.createElement('button');
    heading.className='teamHeading';
    add.type='button';
    add.textContent='+ Add bot';
    add.setAttribute('aria-label','Add '+name+' bot');
    add.disabled=slots.length>=limit;
    add.onclick=()=>{
      const used=new Set([...draft.slots.b,...draft.slots.r]);
      const next=draft.profiles.findIndex((_,i)=>!used.has(i));
      slots.push(next>=0?next:draft.profiles.findIndex((_,i)=>!slots.includes(i)));
      renderSlots();
    };
    heading.append(name+' bots · '+slots.length,add);
    group.append(heading);
    BotProfiles.lineupRows(slots).forEach(({start,index,count},i)=>{
      const title=name+' '+(i+1);
      const row=document.createElement('div'),quantity=document.createElement('select');
      const select=document.createElement('select');
      const remove=document.createElement('button');
      quantity.className='copies';
      quantity.setAttribute('aria-label',title+' copies');
      for(let n=1;n<=limit-slots.length+count;n++)quantity.add(new Option(n+'×',String(n)));
      quantity.value=String(count);
      select.setAttribute('aria-label',title+' profile');
      select.append(...draft.profiles.map((p,j)=>new Option(p.name,String(j))));
      select.value=String(index);
      function replace(n){
        slots.splice(start,count,...Array(n).fill(Number(select.value)));
        renderSlots();
      }
      select.onchange=()=>replace(count);
      quantity.onchange=()=>replace(Number(quantity.value));
      remove.type='button';
      remove.textContent='×';
      remove.setAttribute('aria-label','Remove '+title);
      remove.disabled=slots.length===count&&ui('role').value!==team;
      remove.onclick=()=>replace(0);
      row.append(quantity,select,remove);
      group.append(row);
    });
    ui('lineup').append(group);
  }
}
async function exportProfiles(index){
  if(!captureProfile())return;
  const status=ui('botFileStatus');
  try{
    const file=await BotProfileFile.write(draft,index);
    BT.download(file);
    status.textContent='Exported '+file.name;
  }catch(error){status.textContent=error.message}
}
ui('exportBot').onclick=()=>exportProfiles(editing);
ui('exportBots').onclick=()=>exportProfiles();
ui('starterBots').onclick=()=>{
  if(!confirm('Replace the draft profiles and shared bot settings with the eight defaults? Cancel Arena settings to undo.'))return;
  const {profiles,...shared}=BotProfiles.starter();
  draft={profiles,shared,slots:{b:Array(draft.slots.b.length),r:Array(draft.slots.r.length)}};
  profileMenu();updateTeams();showProfile(-1);
  ui('botFileStatus').textContent='Default roster loaded · Apply and restart to save';
};
ui('importBots').onclick=()=>ui('botFile').click();
async function importProfiles(file){
  const current=draft,status=ui('botFileStatus');
  try{
    if(!file||!file.name.toLowerCase().endsWith('.btbots'))throw Error('Choose one .btbots file.');
    const data=await BotProfileFile.read(file);
    if(current!==draft||!ui('timers').open||!captureProfile())return;
    const {profiles,renamed,skipped}=BotProfiles.merge(draft,data);
    const first=draft.profiles.length,added=profiles.length-first;
    if(added){
      draft.profiles=profiles;
      profileMenu();
      renderSlots();
      showProfile(first);
    }
    status.textContent=[added+' imported',renamed&&renamed+' renamed',skipped&&skipped+' already here',
      added&&'Apply and restart to save'].filter(Boolean).join(' · ');
  }catch(error){if(current===draft)status.textContent=error.message}
}
ui('botFile').onchange=e=>{
  const file=e.target.files[0];
  e.target.value='';
  if(file)importProfiles(file);
};
ui('timers').ondragover=e=>e.preventDefault();
ui('timers').ondrop=e=>{
  e.preventDefault();
  const files=e.dataTransfer.files;
  importProfiles(files.length===1?files[0]:null);
};
ui('addProfile').onclick=()=>{
  if(!captureProfile())return;
  let n=draft.profiles.length+1;
  while(draft.profiles.some(p=>BotProfiles.id(p.name)==='bot '+n))n++;
  draft.profiles.push({name:'Bot '+n,traits:null});
  profileMenu();
  renderSlots();
  showProfile(draft.profiles.length-1);
  ui('botName').focus();
  ui('botName').select();
};
ui('removeProfile').onclick=()=>{
  draft.profiles.splice(editing,1);
  for(const team of ['b','r']){
    draft.slots[team]=draft.slots[team].map(j=>j===editing?undefined:j>editing?j-1:j);
  }
  profileMenu();
  renderSlots();
  showProfile(-1);
};
ui('settings').onclick=()=>{
  pause();
  ui('botFileStatus').textContent='';
  ui('role').value=game.timers.role;
  ui('blueCoord').value=game.timers.coordination.b;
  ui('redCoord').value=game.timers.coordination.r;
  draft={shared:game.timers,profiles:structuredClone(game.timers.profiles),slots:structuredClone(game.timers.slots)};
  updateTeams();
  ui('botName').setCustomValidity('');
  profileMenu();
  showProfile(-1);
  ui('delay').value=game.timers.respawn;
  ui('shield').value=game.timers.protection;
  ui('fakePing').value=game.timers.fakePing;
  ui('timers').showModal();
};
ui('cancel').onclick=()=>ui('timers').close();
function updateTeams(){
  ui('teamError').hidden=true;
  renderSlots();
}
ui('role').onchange=updateTeams;
document.querySelector('#timers form').onsubmit=e=>{
  e.preventDefault();
  if(!captureProfile())return;
  try{
    const {cycle,dodge,followDistance,attackRhythm,delays,maxAttackDistance,reactionTime}=draft.shared;
    const options={cycle,dodge,followDistance,attackRhythm,delays,maxAttackDistance,reactionTime,fakePing:ui('fakePing').valueAsNumber,profiles:draft.profiles,role:ui('role').value,
      blueBots:draft.slots.b.length,redBots:draft.slots.r.length,
      respawn:ui('delay').valueAsNumber,protection:ui('shield').valueAsNumber};
    options.coordination={b:ui('blueCoord').value,r:ui('redCoord').value};
    options.planner=draft.shared.planner;
    options.slots=BotProfiles.lineup({...options,slots:draft.slots});
    const next=arena.create(options);
    BotProfiles.save(options);
    reset(options,next);
    ui('timers').close();
  }catch(error){
    ui('teamError').textContent=error.message;
    ui('teamError').hidden=false;
    ui('teamError').scrollIntoView({block:'nearest'});
  }
};
async function loadArenaTheme(){
  try{
    const pack=await preference('activeTheme');
    if(pack)await installTheme(pack);
    ui('theme').textContent='Theme · '+theme.name;
  }catch{ui('theme').textContent='Theme unavailable · Edit'}
  ui('chat').style.setProperty('--blue',theme.colors.tank.blue);
  ui('chat').style.setProperty('--red',theme.colors.tank.red);
  ui('player').style.color=theme.colors.tank.blue;
  ui('bot').style.color=theme.colors.tank.red;
  render();
}
if(typeof BroadcastChannel!=='undefined'){
  const updates=new BroadcastChannel('replay-theme');
  updates.onmessage=loadArenaTheme;
}else window.addEventListener('focus',loadArenaTheme);
BTPage.waitFor(loadArenaTheme());
reset(game.timers,game);
try{
  const transfer=BT.receive();
  if(transfer)selectMap(transfer.value,transfer.name);
}catch(error){alert(error.message)}
resize();
requestAnimationFrame(frame);
