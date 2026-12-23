// Render the same packed Tower data that the movement planner reads.
function arenaMatrixView(ui,state,redraw){
  const {memberships,faces,sets,grid,count,scale}=TowerMatrix;
  const w=grid[0].length*scale,h=grid.length*scale,tile=100/scale;
  const colours=['#24313f','#66e5bb','#ffbc61','#ac94ff'];
  const plot=ui('matrixPlot'),map=ui('matrixMap'),from=ui('matrixFrom'),to=ui('matrixTo');
  const button=ui('matrixToggle'),enabled=ui('matrixEnable'),key=ui('matrixKey');
  const bitmap=document.createElement('canvas'),mask=document.createElement('canvas');
  bitmap.width=bitmap.height=plot.width;
  mask.width=w;mask.height=h;
  let cachedTarget=-1,ready=false;
  const kind=entry=>Number(!!(entry&7))+2*Number(!!(entry&56));
  const strength=entry=>Math.max(entry&7,(entry>>3)&7);
  function matrix(nav){
    const c=bitmap.getContext('2d');
    c.fillStyle='#0b111b';c.fillRect(0,0,864,864);
    c.font='19px system-ui';c.textAlign='center';c.textBaseline='middle';
    for(let i=0;i<count;i++){
      if(i===0||i===count-1||(i+1)%10===0&&i<99){
        c.fillStyle='#b0c0d4';
        c.fillText(i+1,44+i*8,20);
        c.fillText(i+1,19,44+i*8);
      }
      for(let j=0;j<count;j++){
        const entry=nav.entry(i,j);
        c.fillStyle=i===j?'#09111b':colours[kind(entry)];
        c.globalAlpha=entry ? .35+.65*strength(entry)/4 : 1;
        c.fillRect(40+j*8,40+i*8,7,7);
      }
      c.globalAlpha=1;
    }
    ready=true;
  }
  function show(a,b){
    if(!Number.isInteger(a)||!Number.isInteger(b)||a<0||b<0||a>=count||b>=count)return;
    const nav=state().arena.navigation;
    if(!ready)matrix(nav);
    const c=plot.getContext('2d'),x=40+b*8,y=40+a*8;
    c.drawImage(bitmap,0,0);
    c.strokeStyle='#fff';c.lineWidth=2;
    c.strokeRect(40,y,816,8);c.strokeRect(x,40,8,816);
    c.lineWidth=4;c.strokeRect(x-3,y-3,14,14);
    const m=map.getContext('2d');
    m.fillStyle='#101b28';m.fillRect(0,0,map.width,map.height);
    const shades=memberships.map(ids=>ids.includes(a)?ids.includes(b)?'#fff':'#66e5bb':ids.includes(b)?'#ffbc61':null);
    for(let k=0;k<nav.cells.length;k++){
      const fill=shades[nav.cells[k]];
      if(!fill)continue;
      m.fillStyle=fill;m.fillRect(k%w*4,Math.floor(k/w)*4,4,4);
    }
    m.fillStyle='#40516a';
    grid.forEach((row,j)=>[...row].forEach((v,i)=>{
      if(v==='#')m.fillRect(i*32,j*32,31,31);
    }));
    const entry=nav.entry(a,b);
    ui('matrixPair').textContent='Shooter '+(a+1)+' → Target '+(b+1);
    ui('matrixDetails').textContent=a===b?'Same position · untested':!entry?'No sampled route':
      'Direct '+(entry&7)+'/4 · Bounce '+((entry>>3)&7)+'/4'+
      (entry>>6?' · Reflectors '+sets[entry>>6].map(id=>faces[id].id).join(', '):'');
  }
  const selected=()=>show(from.valueAsNumber-1,to.valueAsNumber-1);
  function point(event,save){
    const rect=plot.getBoundingClientRect();
    const a=Math.floor(((event.clientY-rect.top)*864/rect.height-40)/8);
    const b=Math.floor(((event.clientX-rect.left)*864/rect.width-40)/8);
    if(a<0||a>=count||b<0||b>=count)return;
    if(save){from.value=a+1;to.value=b+1}
    show(a,b);
  }
  plot.onpointermove=e=>point(e,false);
  plot.onclick=e=>point(e,true);
  plot.onpointerleave=selected;
  from.oninput=to.oninput=selected;
  ui('matrixSwap').onclick=()=>{
    [from.value,to.value]=[to.value,from.value];selected();
  };
  ui('matrixOpen').onclick=()=>{selected();ui('matrixDialog').showModal()};
  function toggle(){
    enabled.checked=!enabled.checked;
    button.blur();redraw();
  }
  enabled.onchange=redraw;button.onclick=toggle;
  function buildMask(nav,target){
    const c=mask.getContext('2d');
    c.clearRect(0,0,w,h);
    const fills=memberships.map(ids=>{
      let type=0,best=0;
      for(const a of ids)for(const b of memberships[target]){
        const entry=nav.entry(a,b);
        type|=kind(entry);
        best=Math.max(best,strength(entry));
      }
      return type?colours[type]+['00','36','4c','64','7c'][best]:null;
    });
    for(let k=0;k<nav.cells.length;k++){
      const fill=fills[nav.cells[k]];
      if(fill){c.fillStyle=fill;c.fillRect(k%w,Math.floor(k/w),1,1)}
    }
    cachedTarget=target;
  }
  function paint(c){
    const {arena,game,focus}=state(),nav=arena.navigation;
    const active=!!nav&&enabled.checked;
    ui('matrixOpen').hidden=button.hidden=!nav;
    button.setAttribute('aria-pressed',String(active));
    key.hidden=!active||!ui('overlay').hidden&&!uiHidden;
    if(key.hidden)return;
    const bot=focus&&game.bots.includes(focus)?focus:game.bots.find(b=>!b.respawnTicks&&b.target===game.player)
      ||game.bots.find(b=>!b.respawnTicks&&b.target);
    const t=bot?.reaction?bot.sighting:bot?.target;
    const note=ui('matrixFocus');
    if(!t||bot.respawnTicks||bot.target?.respawnTicks){
      note.textContent='Waiting for a target';return;
    }
    const zone=nav.zone(t),spot=bot.navigation?.spot;
    const ids=z=>memberships[z].map(i=>i+1).join('/');
    const label=bot.name+' · '+ids(nav.zone(bot))+' → '+bot.target.name+' · '+ids(zone);
    if(note.textContent!==label)note.textContent=label;
    if(cachedTarget!==zone)buildMask(nav,zone);
    c.save();
    c.imageSmoothingEnabled=false;
    c.drawImage(mask,0,0,w*tile,h*tile);
    c.lineWidth=4;c.strokeStyle='#ffbc61';
    c.beginPath();c.arc(t.x,t.y,48,0,2*Math.PI);c.stroke();
    c.strokeStyle='#fff';c.beginPath();c.arc(bot.x,bot.y,44,0,2*Math.PI);c.stroke();
    if(spot){
      c.strokeStyle='#fff';c.setLineDash([10,9]);c.beginPath();c.moveTo(bot.x,bot.y);
      for(const p of bot.route?.points||[])c.lineTo(p.x,p.y);
      c.lineTo(spot.x,spot.y);c.stroke();c.setLineDash([]);
      c.translate(spot.x,spot.y);c.rotate(Math.PI/4);
      c.fillStyle='#0d1826';c.fillRect(-15,-15,30,30);c.strokeRect(-15,-15,30,30);
    }
    c.restore();
  }
  return {paint,toggle};
}
