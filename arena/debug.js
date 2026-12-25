// Wall-clock measurements stay outside simulation state and TAS checkpoints.
function performanceWindow(){
  let frames=[],peak=0;
  function clear(){frames=[];peak=0}
  function push(sample){
    frames.push(sample);
    peak=Math.max(peak,sample.dt);
    while(frames.length>1&&frames[0].time<=sample.time-2000)frames.shift();
  }
  function read(){
    const n=frames.length;
    if(!n)return null;
    const sum=key=>frames.reduce((total,f)=>total+f[key],0);
    const elapsed=sum('dt'),rate=1000/elapsed;
    const times=frames.map(f=>f.dt).sort((a,b)=>a-b);
    return {frames,peak,fps:n*rate,mean:elapsed/n,p95:times[Math.ceil(.95*n)-1],
      ticks:sum('ticks')*rate,sim:sum('sim')/n,render:sum('render')/n,
      move:sum('move')/n,attack:sum('attack')/n,tempo:frames.findLast(f=>f.tempo)?.tempo,
      lookups:sum('lookups')*rate,checks:sum('checks')*rate};
  }
  return {clear,push,read};
}

// The HUD needs only animation timestamps, without simulation profiling.
function fpsCounter(label){
  let start=null,count=0;
  return function update(now,running){
    if(!running){start=null;return}
    if(start===null){start=now;count=0;return}
    count++;
    const elapsed=now-start;
    if(elapsed<500)return;
    const text=Math.round(count*1000/elapsed)+' FPS';
    if(label.textContent!==text)label.textContent=text;
    start=now;
    count=0;
  };
}

function arenaDebug(ui){
  const panel=ui('debugPanel'),main=panel.parentElement,history=performanceWindow();
  const buttons=[ui('debugOpen'),ui('debugToggle')];
  let last=null,refresh=0,previousState,previousSpeed,sample;
  const show=(key,value)=>{ui('debug'+key).textContent=value};
  function clear(){
    history.clear();
    last=null;
    refresh=0;
  }
  function toggle(){
    panel.hidden=!panel.hidden;
    for(const button of buttons)button.setAttribute('aria-pressed',String(!panel.hidden));
    clear();
  }
  for(const button of [...buttons,ui('debugClose')])button.onclick=()=>{button.blur();toggle()};
  ui('debugReset').onclick=()=>{ui('debugReset').blur();clear()};

  function draw(game,state,speed){
    const stats=history.read();
    const ms=value=>value.toFixed(2)+' ms';
    show('Status',state);
    show('FPS',stats?Math.round(stats.fps):'—');
    show('Ticks',(stats?Math.round(stats.ticks):'—')+' / '+120*speed+' ticks/s');
    show('Frame',stats?stats.mean.toFixed(1)+' / '+stats.p95.toFixed(1)+' ms':'—');
    for(const key of ['Peak','Sim','Render','Move','Attack'])
      show(key,stats?ms(stats[key.toLowerCase()]):'—');
    show('Walls',stats?stats.lookups.toFixed(1)+' / '+stats.checks.toFixed(1)+' per s':'—');
    show('Tempo',stats?.tempo||'—');
    const count=(n,label)=>n+' '+label+(n===1?'':'s');
    show('Counts',count(game.bots.length,'bot')+' · '+count(game.shots.length,'shot')+' · Tick '+game.tick);
    const frames=stats?.frames||[],end=frames.at(-1)?.time;
    const scale=38/Math.max(34,...frames.map(f=>f.dt));
    const y=dt=>(40-dt*scale).toFixed(1);
    ui('debugGuide').setAttribute('d','M0 '+y(1000/60)+'h240');
    ui('debugPlot').setAttribute('points',frames.map(f=>(240-(end-f.time)*.12).toFixed(1)+','+y(f.dt)).join(' '));
  }
  function begin(now,arena,game,running,state,speed){
    const parent=ui('overlay').hidden?main:ui('debugSlot');
    if(panel.parentElement!==parent)parent.append(panel);
    if(previousSpeed!==speed)clear();
    if(previousState!==state){last=null;refresh=0}
    previousState=state;
    previousSpeed=speed;
    if(now>=refresh){
      draw(game,state,speed);
      refresh=now+(running?250:500);
    }
    if(!running)return;
    sample={time:now,dt:last===null?0:now-last,ticks:0,render:0,move:0,attack:0,lookups:0,checks:0};
    last=now;
    arena.setMetrics(sample);
    sample.start=performance.now();
  }
  function end(arena){
    if(!sample)return;
    sample.sim=Math.max(0,performance.now()-sample.start-sample.render);
    arena.setMetrics(null);
    if(sample.dt>0)history.push(sample);
    sample=null;
  }
  return {toggle,clear,begin,end,fps:fpsCounter(ui('hudFPS')),get enabled(){return !panel.hidden},get sample(){return sample}};
}
if(typeof module!=='undefined')module.exports=Object.assign(performanceWindow,{fpsCounter});
