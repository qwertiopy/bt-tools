const canvas=document.querySelector('canvas'),ctx=canvas.getContext('2d');
const ui=id=>document.getElementById(id);
const keys=new Set();
let game=Arena.create(),playing=false,started=false,aim=null,fire=false;
let previous=0,credit=0,clicked=false;
let drag=null;
const botWeapons=[7,0,3];
function counts(row){
  return botWeapons.map(code=>row.filter(c=>c===code).length);
}
// Match the replay camera's 9.9-block height on desktop.
let scale=1;
function resize(){
  const ratio=window.devicePixelRatio||1;
  canvas.width=Math.round(canvas.clientWidth*ratio);
  canvas.height=Math.round(canvas.clientHeight*ratio);
  scale=Math.min(canvas.height/990,canvas.width/1200);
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
  const {player,bot,dead,wait,lock,shield,score}=game;
  const fx=theme.colors.effects;
  ctx.setTransform(1,0,0,1,0,0);
  ctx.fillStyle=theme.colors.hud.exportBackground;
  ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.setTransform(scale,0,0,scale,canvas.width/2-player.x*scale,canvas.height/2-player.y*scale);
  drawMap(Arena.map);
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
    else if(dead)status=(dead===bot?'Bot respawns':'Respawning')+' in '+Math.ceil(wait/120)+'s';
    else if(shield&&game.protectedTank===player)status='Protected · '+Math.ceil(shield/120)+'s';
    else if(game.ammo)status='Rapid · '+game.ammo;
  }
  ui('state').hidden=!status;
  if(ui('state').textContent!==status)ui('state').textContent=status;
  if(ui('blue').textContent!==String(score[0]))ui('blue').textContent=score[0];
  if(ui('red').textContent!==String(score[1]))ui('red').textContent=score[1];
  const age=dead?Math.round(game.timers.respawn*120)-wait:lock?.age;
  if(lock){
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
      ring(bot,42,fx.sniperCharge,1+6*(1-lock.time/Arena.charge));
    }else if(age<30){
      ctx.globalAlpha=1-age/30;
      ctx.shadowBlur=10;
      ctx.shadowColor=fx.sniperBeam;
      for(const beam of lock.beams)paintBeam(lock.origin,beam.end);
    }
    ctx.restore();
  }
  for(const shot of game.shots)paintProjectile(shot.code,shot.x,shot.y,Math.atan2(shot.dy,shot.dx));
  if(player!==dead)paintTank(player,{team:'b'},false);
  if(bot!==dead)paintTank(bot,{team:'r'},false);
  if(drag){
    ring(bot,46,theme.colors.hud.pickup,4);
    if(!drag.valid)ring(drag.point,35,'#ff796e',5);
  }
  if(shield&&!dead&&!spriteAt('effect.bubble',game.protectedTank.x,game.protectedTank.y,94)){
    ring(game.protectedTank,47,fx.bubbleOutline,3);
    ctx.fillStyle=fx.bubbleFill;
    ctx.fill();
  }
  if(dead&&age<66){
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
function toggle(run){
  endPointer();
  playing=run;
  if(run&&!started)BT.recent('arena','Practice arena');
  started=started||run;
  keys.clear();
  clicked=fire=false;
  ui('overlay').hidden=run;
  ui('pause').hidden=!run;
  ui('score').hidden=ui('reset').hidden=!started;
  ui('heading').textContent=started?'Paused':'Practice arena';
  ui('play').textContent=started?'Resume':'Start practice';
  previous=performance.now();
  credit=0;
  render();
}
function reset(timers=game.timers){
  game=Arena.create(timers);
  started=false;
  aim=null;
  toggle(false);
}
function frame(now){
  if(playing&&!drag){
    credit+=Math.min(100,Math.max(0,now-previous))*0.12;
    previous=now;
    const down=(a,b)=>Number(keys.has(a)||keys.has(b));
    const input={x:down('KeyD','ArrowRight')-down('KeyA','ArrowLeft'),
      y:down('KeyS','ArrowDown')-down('KeyW','ArrowUp'),aimAngle:aim?pointerAngle(aim):null,fire};
    while(credit>=1){
      input.fire=fire||clicked;
      clicked=false;
      Arena.step(game,input);
      credit--;
    }
    render();
  }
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
  drag.valid=Arena.placeBot(game,drag.point);
  render();
}
canvas.onpointermove=e=>{
  if(!drag)aim=e;
  else if(e.pointerId===drag.id)dragTo(e);
};
canvas.onpointerdown=e=>{
  if(!playing||drag||e.button!==0)return;
  canvas.setPointerCapture(e.pointerId);
  if(keys.has('KeyG')){
    clicked=fire=false;
    if(game.dead)return;
    drag={id:e.pointerId};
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
window.addEventListener('keydown',e=>{
  if(ui('timers').open||document.activeElement.localName==='bt-tools')return;
  if(e.code==='Escape'&&!e.repeat&&started)toggle(!playing);
  if(!playing)return;
  if(e.code==='KeyG'&&!drag)canvas.style.cursor='grab';
  if(e.code.startsWith('Arrow'))e.preventDefault();
  keys.add(e.code);
});
window.addEventListener('keyup',e=>{
  keys.delete(e.code);
  if(e.code==='KeyG'&&!drag)canvas.style.cursor='';
});
function pause(){if(playing)toggle(false)}
window.addEventListener('blur',pause);
document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()});
document.querySelector('bt-tools').addEventListener('click',pause);
ui('pause').onclick=pause;
ui('play').onclick=()=>toggle(true);
ui('reset').onclick=()=>reset();
function numberRows(){
  const rows=ui('cycle').children;
  Array.from(rows).forEach((row,i)=>{
    row.firstChild.textContent=i+1;
    row.querySelectorAll('input').forEach((field,j)=>{
      field.setAttribute('aria-label','Attack '+(i+1)+' '+projectileName(botWeapons[j]));
    });
    const [up,copy,remove]=row.querySelectorAll('button');
    up.disabled=i===0;
    remove.disabled=rows.length===1;
    for(const button of [up,copy,remove])button.setAttribute('aria-label',button.title+' · '+(i+1));
  });
}
function addAttack(values,after){
  const row=document.createElement('div');
  row.className='attack';
  row.append(document.createElement('span'));
  const fields=values.map(value=>{
    const field=document.createElement('input');
    Object.assign(field,{type:'number',min:0,max:Arena.shotLimit,required:true,value});
    row.append(field);
    return field;
  });
  row.oninput=()=>{
    const total=fields.reduce((sum,field)=>sum+field.valueAsNumber,0);
    fields[0].setCustomValidity(total===0?'Add at least one shot or remove this attack.':
      total>Arena.shotLimit?'Use at most five shots per attack.':'');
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
  action('⧉','Duplicate attack',()=>addAttack(fields.map(field=>field.value),row));
  action('×','Remove attack',()=>row.remove());
  row.append(actions);
  if(after)after.after(row);
  else ui('cycle').append(row);
  return row;
}
function showCycle(cycle){
  ui('cycle').replaceChildren();
  for(const row of cycle)addAttack(counts(row));
  numberRows();
}
ui('add').onclick=()=>{
  const row=addAttack([0,1,0]);
  numberRows();
  row.querySelector('input').focus();
};
ui('defaults').onclick=()=>showCycle(Arena.cycle);
ui('settings').onclick=()=>{
  pause();
  showCycle(game.timers.cycle);
  ui('range').value=game.timers.followDistance;
  ui('rhythm').value=game.timers.attackRhythm;
  ui('delay').value=game.timers.respawn;
  ui('shield').value=game.timers.protection;
  ui('timers').showModal();
};
ui('cancel').onclick=()=>ui('timers').close();
document.querySelector('form').onsubmit=e=>{
  e.preventDefault();
  const cycle=Array.from(ui('cycle').children,row=>
    Array.from(row.querySelectorAll('input'),(field,i)=>Array(field.valueAsNumber).fill(botWeapons[i])).flat());
  ui('timers').close();
  reset({cycle,followDistance:ui('range').valueAsNumber,attackRhythm:ui('rhythm').valueAsNumber,
    respawn:ui('delay').valueAsNumber,protection:ui('shield').valueAsNumber});
};
async function loadArenaTheme(){
  try{
    const pack=await preference('activeTheme');
    if(pack)await installTheme(pack);
    ui('theme').textContent='Theme · '+theme.name;
  }catch{ui('theme').textContent='Theme unavailable · Edit'}
  ui('player').style.color=theme.colors.tank.blue;
  ui('bot').style.color=theme.colors.tank.red;
  render();
}
if(typeof BroadcastChannel!=='undefined'){
  const updates=new BroadcastChannel('replay-theme');
  updates.onmessage=loadArenaTheme;
}else window.addEventListener('focus',loadArenaTheme);
BTPage.waitFor(loadArenaTheme());
resize();
requestAnimationFrame(frame);
