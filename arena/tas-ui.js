// The editor owns a separate simulation. Practice and its replay stay paused.
tasEditor=(()=>{
  const panel=ui('tas'),main=panel.parentElement;
  const buttons=[...ui('tasMove').children];
  const number=ui('tasFrame'),slider=ui('tasSeek'),angle=ui('tasAngle');
  const count=ui('tasCount'),shoot=ui('tasFire');
  let practice=null,timeline=null,draft=null,mode='',append=null;
  let last=0,budget=0,held=false,tap=false,exporting=false;
  const down=new Set();
  const moves={w:['y',-1],a:['x',-1],s:['y',1],d:['x',1]};
  const active=()=>!!practice;
  const degrees=r=>Math.round(r*180/Math.PI*10000)/10000;
  function directions(){
    for(const button of buttons){
      const [axis,sign]=moves[button.dataset.key];
      button.setAttribute('aria-pressed',draft[axis]===sign);
    }
  }
  function position(){
    const tick=game.tick;
    slider.max=timeline.length;
    slider.value=tick;
    number.max=timeline.length+1;
    number.value=tick+1;
    ui('tasTime').textContent=(tick/120).toFixed(3)+' s';
    ui('tasLength').textContent=timeline.length+(timeline.length===1?' frame':' frames')+' · 120 fps';
    ui('tasPrev').disabled=!tick||!!mode;
    ui('tasNext').disabled=tick===timeline.length||!!mode;
  }
  function refresh(){
    pausedMode='';
    game=timeline.game;
    const end=game.tick===timeline.length;
    draft=timeline.selected();
    directions();
    angle.value=degrees(draft.aimAngle);
    shoot.checked=draft.fire;
    ui('tasStep').textContent=end?'Add & step':'Apply & step';
    ui('tasEdit').disabled=!!mode;
    ui('tasDelete').disabled=ui('tasInsert').disabled=end;
    ui('tasUndo').disabled=!timeline.canUndo;
    number.disabled=slider.disabled=!!mode;
    ui('tasSave').disabled=!!mode||!timeline.length;
    ui('tasExport').disabled=exporting||ui('tasSave').disabled;
    ui('tasLoad').disabled=!!mode;
    ui('tasRecord').disabled=mode==='play';
    ui('tasRecord').setAttribute('aria-pressed',mode==='record');
    ui('tasRecord').textContent=mode==='record'?'Stop':'Record';
    ui('tasPlay').disabled=!timeline.length||mode==='record';
    ui('tasPlay').textContent=mode==='play'?'Pause':end&&timeline.length?'Replay':'Play';
    ui('timeScale').hidden=active();
    ui('tasHint').textContent=mode==='record'?'Recording at the end · WASD to move · Aim with the mouse · Hold click to fire · Esc to stop':
      mode==='play'?'Playing saved inputs · Esc to pause':
      'Toggle WASD · Click the map to aim · F toggles fire · Space applies input · ← → seek · Record appends live play';
    position();
    render();
  }
  function stop(){
    if(!mode)return;
    mode='';
    append=null;
    held=tap=false;
    down.clear();
    refresh();
  }
  function seek(index){
    timeline.seek(Math.max(0,Math.min(index,timeline.length)));
    refresh();
  }
  function toggleMove(key){
    const [axis,sign]=moves[key];
    draft[axis]=draft[axis]===sign?0:sign;
    directions();
  }
  function edit(action){
    if(!count.reportValidity()||!angle.reportValidity())return;
    timeline.edit(action==='delete'?null:draft,count.valueAsNumber,action==='insert');
    count.value=1;
    refresh();
  }
  function open(){
    practice=game;
    timeline??=createTAS(arena,practice.timers);
    game=timeline.game;
    ui('overlay').hidden=true;
    ui('match').hidden=false;
    panel.hidden=false;
    main.classList.add('tasMode');
    refresh();
    resize();
  }
  function close(){
    stop();
    game=practice;
    practice=null;
    panel.hidden=true;
    main.classList.remove('tasMode');
    ui('timeScale').hidden=false;
    ui('overlay').hidden=false;
    ui('match').hidden=!started;
    ui('tasOpen').textContent='Resume TAS';
    resize();
    ui('tasOpen').focus();
  }
  function reset(){
    timeline=null;
    count.value=1;
    ui('tasOpen').textContent='TAS mode';
  }
  function run(kind){
    if(mode){stop();return}
    if(kind==='record')append=timeline.record();
    else if(game.tick===timeline.length)timeline.seek(0);
    mode=kind;
    last=performance.now();
    budget=0;
    refresh();
  }
  let pausedMode='';
  function pauseOrResume(){
    if(mode){
      const current=mode;
      stop();
      pausedMode=current;
    }else if(pausedMode==='record'||timeline.length)run(pausedMode||'play');
  }
  function frame(now){
    if(!mode)return;
    const speed=Number(ui('tasSpeed').value);
    budget+=Math.max(0,Math.min(100,now-last))*.12*speed;
    last=now;
    while(budget>=1){
      budget--;
      if(append){
        append({x:Number(down.has('d'))-Number(down.has('a')),
          y:Number(down.has('s'))-Number(down.has('w')),aimAngle:draft.aimAngle,fire:held||tap});
        tap=false;
      }else if(!timeline.advance()||game.tick===timeline.length){
        stop();
        return;
      }
    }
    if(append){
      draft.x=Number(down.has('d'))-Number(down.has('a'));
      draft.y=Number(down.has('s'))-Number(down.has('w'));
      draft.fire=held;
    }else draft=timeline.selected();
    directions();
    shoot.checked=draft.fire;
    angle.value=degrees(draft.aimAngle);
    position();
    render();
  }
  function guide(ctx){
    if(mode||!draft||game.player.respawnTicks)return;
    ctx.save();
    ctx.translate(game.player.x,game.player.y);
    ctx.rotate(draft.aimAngle);
    ctx.strokeStyle=draft.fire?'#ffaf83':'#77e6c8';
    ctx.lineWidth=2/scale;
    ctx.setLineDash([8/scale,6/scale]);
    ctx.beginPath();
    ctx.moveTo(38,0);
    ctx.lineTo(440,0);
    ctx.stroke();
    ctx.restore();
  }
  ui('tasOpen').hidden=game.timers.role==='spectate';
  ui('tasOpen').onclick=open;
  ui('tasExit').onclick=close;
  ui('tasExport').onclick=async()=>{
    const current=timeline,button=ui('tasExport');
    button.disabled=exporting=true;
    button.textContent='Encoding…';
    try{
      const data=await current.replay(mapName);
      const file=await Btnks.encode(data,'TAS '+data.mapName);
      BT.download(file);
      if(timeline===current)ui('tasHint').textContent='Download started · '+file.name;
    }catch(error){
      if(timeline===current)ui('tasHint').textContent='Export failed · '+error.message;
    }finally{
      exporting=false;
      button.textContent='Export .btnks';
      button.disabled=!!mode||!timeline?.length;
    }
  };
  ui('tasSave').onclick=()=>{
    const link=document.createElement('a');
    link.href=URL.createObjectURL(new Blob([timeline.serialize()],{type:'application/json'}));
    link.download='TAS '+mapName+' '+timeline.length+' frames.json';
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),30000);
  };
  ui('tasLoad').onclick=()=>ui('tasFile').click();
  ui('tasFile').onchange=async e=>{
    const file=e.target.files[0],session=timeline;
    if(!file)return;
    e.target.value='';
    try{
      const text=await file.text();
      if(!active()||mode||timeline!==session)return;
      timeline.load(text);
      count.value=1;
      refresh();
      ui('tasHint').textContent='Loaded inputs on '+mapName+' with the current settings. Undo restores your previous timeline.';
    }catch{
      ui('tasHint').textContent='Could not open this file. Choose a JSON file from Save inputs.';
    }
  };
  ui('tasPlay').onclick=()=>run('play');
  ui('tasRecord').onclick=()=>run('record');
  ui('tasPrev').onclick=()=>seek(game.tick-1);
  ui('tasNext').onclick=()=>seek(game.tick+1);
  slider.oninput=()=>seek(slider.valueAsNumber);
  number.onchange=()=>seek(Number.isInteger(number.valueAsNumber)?number.valueAsNumber-1:game.tick);
  ui('tasStep').onclick=()=>edit('apply');
  ui('tasInsert').onclick=()=>edit('insert');
  ui('tasDelete').onclick=()=>edit('delete');
  ui('tasUndo').onclick=()=>{timeline.undo();refresh()};
  for(const button of buttons)button.onclick=()=>toggleMove(button.dataset.key);
  angle.oninput=()=>{
    if(angle.validity.valid)draft.aimAngle=angle.valueAsNumber*Math.PI/180;
    render();
  };
  shoot.onchange=()=>{draft.fire=shoot.checked;render()};
  function point(e){
    draft.aimAngle=pointerAngle(e);
    angle.value=degrees(draft.aimAngle);
    if(!mode)render();
  }
  canvas.addEventListener('pointerdown',e=>{
    if(!active()||mode==='play'||e.button!==0)return;
    document.activeElement.blur();
    point(e);
    canvas.setPointerCapture(e.pointerId);
    if(append)held=tap=true;
  });
  canvas.addEventListener('pointermove',e=>{
    if(active()&&(append||!mode&&canvas.hasPointerCapture(e.pointerId)))point(e);
  });
  for(const event of ['pointerup','pointercancel','lostpointercapture'])
    canvas.addEventListener(event,()=>{held=false});
  window.addEventListener('keydown',e=>{
    if(!active()||e.defaultPrevented||e.metaKey||e.ctrlKey||e.altKey)return;
    if(e.code==='Escape'){
      e.preventDefault();
      if(mode)stop();else close();
      return;
    }
    if(e.target.matches('input[type=number],select')||
       e.target===slider&&e.code.startsWith('Arrow'))return;
    const key=e.key.toLowerCase();
    if(append&&Object.hasOwn(moves,key)){down.add(key);return}
    if(mode)return;
    if(Object.hasOwn(moves,key)){if(!e.repeat)toggleMove(key)}
    else if(e.code==='KeyF'){if(!e.repeat)shoot.click()}
    else if(e.code==='Space')edit('apply');
    else if(e.code==='ArrowLeft'||e.code==='ArrowRight')seek(game.tick+(e.code==='ArrowRight'?1:-1));
    else return;
    e.preventDefault();
  });
  window.addEventListener('keyup',e=>down.delete(e.key.toLowerCase()));
  new ResizeObserver(()=>{if(active())resize()}).observe(canvas);
  return {get active(){return active()},get running(){return !!mode},frame,guide,reset,stop,pauseOrResume};
})();
