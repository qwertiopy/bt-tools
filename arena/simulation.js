// Arena coordinates use 100 replay units per tile. Simulate at 120 Hz.
const Arena=(()=>{
  const maps=typeof module==='undefined'?ArenaMaps:require('./maps.js');
  return forMap(maps.Tower);
})();

function forMap(level){
  const radius=typeof module==='undefined'?projectileRadius:require('../shared/projectiles.js').projectileRadius;
  const map=level.map.map(row=>row.map(tile=>Number(tile!==0&&tile!==3)));
  const width=map[0]?.length;
  if(!width||map.some(row=>row.length!==width))throw Error('Expected a rectangular map.');
  const halfTank=27,charge=60,cooldown=60;
  const valid=points=>(points||[]).filter(([x,y])=>Number.isFinite(x)&&Number.isFinite(y)&&!blocked({x,y},halfTank));
  const blue=valid(level.blue_spawns),red=valid(level.red_spawns);
  const rapidSpawns=valid(level.power_up_spawns);
  const floor=[];
  map.forEach((row,y)=>row.forEach((tile,x)=>{
    if(!tile)floor.push([100*x+50,100*y+50]);
  }));
  // Prefer team starts, then free-for-all markers. Use opposite ends of
  // the floor list for maps without markers so players start apart.
  const starts=valid(level.ffa_spawns);
  function fallback(team,other,tiles){
    if(team.length)return;
    const free=([x,y])=>other.every(([u,v])=>!overlaps({x,y},{x:u,y:v},2*halfTank));
    const point=starts.find(free)||tiles.find(free);
    if(!point)throw Error('This map needs room for two separate starting spots.');
    team.push(point);
  }
  fallback(blue,red,floor);
  if(!red.length)fallback(red,blue,floor.slice().reverse());
  const [player,bot]=[spawn(blue,0),spawn(red,0)];
  if(overlaps(player,bot,2*halfTank))throw Error('Choose separate team starts.');
  const cycle=[[7],[0],[3]],speeds={0:425,3:725};
  const walls=[];
  map.forEach((row,y)=>row.forEach((tile,x)=>{
    if(tile)walls.push({x:x*100+50,y:y*100+50});
  }));
  const tankStep=246/120,shotLimit=5;
  const beam=radius(7);
  function overlaps(a,b,r){
    return Math.abs(a.x-b.x)<r && Math.abs(a.y-b.y)<r;
  }
  function blocked(p,r){
    // Tanks and rounds are smaller than one tile. Only their four corners
    // can touch distinct tiles. Exact edge contact is allowed.
    const left=Math.floor((p.x-r)/100),right=Math.ceil((p.x+r)/100)-1;
    const top=map[Math.floor((p.y-r)/100)],bottom=map[Math.ceil((p.y+r)/100)-1];
    return top?.[left]!==0||top[right]!==0||bottom?.[left]!==0||bottom[right]!==0;
  }
  // Distance to the first intersection with an axis-aligned square.
  function ray(origin,dir,box,r){
    let near=0,far=Infinity;
    for(const axis of ['x','y']){
      const delta=box[axis]-origin[axis],v=dir[axis];
      if(Math.abs(v)<1e-9){
        if(Math.abs(delta)>r)return Infinity;
        continue;
      }
      const a=(delta-r)/v,b=(delta+r)/v;
      near=Math.max(near,Math.min(a,b));
      far=Math.min(far,Math.max(a,b));
    }
    return near<=far?near:Infinity;
  }
  function spawn(points,index){
    const [x,y]=points[index%points.length];
    return {x,y,angleRaw:points===blue?0:90};
  }
  function occupied(s,point,except){
    return s.tanks.some(t=>t!==except&&!t.respawnTicks&&overlaps(point,t,2*halfTank));
  }
  // Prefer authored starts, then open tiles near the team's starting area.
  const nearTeam=team=>floor.slice().sort(([x,y],[u,v])=>{
    const [a,b]=team[0];
    return (x-a)**2+(y-b)**2-(u-a)**2-(v-b)**2;
  });
  const reserves=new Map([[blue,nearTeam(blue)],[red,nearTeam(red)]]);
  function startPoint(s,team,index){
    const free=p=>!occupied(s,p);
    for(let i=0;i<team.length;i++){
      const point=spawn(team,index+i);
      if(free(point))return point;
    }
    const open=reserves.get(team).find(([x,y])=>free({x,y}));
    if(open)return {...spawn(team,index),x:open[0],y:open[1]};
  }
  const profiles=typeof module==='undefined'?BotProfiles:require('./profiles.js');
  const life={shield:0,respawnTicks:0,deaths:0};
  function addBot(s,team,index,profile){
    const point=startPoint(s,team==='b'?blue:red,index);
    if(!point)throw Error('No free starting spot. Reduce the number of bots.');
    let name=profile.name;
    for(let n=2;s.tanks.some(t=>t.name===name);n++)name=profile.name+' #'+n;
    const bot={...point,...life,team,index,name,traits:profile.traits||s.timers,
      lock:null,weaponIndex:0,orbit:false,turn:1};
    s.bots.push(bot);
    s.tanks.push(bot);
    return bot;
  }
  const maxBots=Math.min(8,floor.length-1);
  function create(options={}){
    const timers={respawn:5,protection:4,attackRhythm:0.5,followDistance:5,dodge:true,
      role:'b',profiles:profiles.defaults(),blueBots:0,redBots:options.botCount??1,cycle:cycle.map(row=>row.slice()),...options};
    const {role,blueBots,redBots}=timers;
    if(!['b','r','spectate'].includes(role))throw RangeError('Choose a team or spectate.');
    if(![blueBots,redBots].every(n=>Number.isInteger(n)&&n>=0&&n<=maxBots))
      throw RangeError('Choose up to '+maxBots+' bots per team.');
    if((!blueBots&&role!=='b')||(!redBots&&role!=='r'))throw RangeError('Each team needs at least one tank.');
    if(blueBots+redBots+Number(role!=='spectate')>floor.length)
      throw RangeError('This map fits up to '+floor.length+' tanks.');
    if(timers.cycle.some(row=>row.length>shotLimit))throw RangeError('An attack can contain at most five shots.');
    profiles.validate(timers.profiles);
    const s={player:null,tanks:[],bots:[],timers,score:[0,0],shots:[],events:[],
      reload:0,ammo:0,pickups:rapidSpawns.map(([x,y])=>({x,y,delay:0}))};
    if(role!=='spectate'){
      s.human=s.player={...spawn(role==='b'?blue:red,0),...life,team:role,index:0,name:'You',traits:timers};
      s.tanks.push(s.player);
    }
    // Alternate teams so both sides get their authored starts before reserves.
    for(let i=0;i<Math.max(blueBots,redBots);i++){
      for(const team of ['b','r']){
        if(i>=(team==='b'?blueBots:redBots))continue;
        const index=i+Number(role===team);
        addBot(s,team,index,timers.profiles[s.bots.length%timers.profiles.length]);
      }
    }
    for(const bot of s.bots)observe(s,bot);
    return s;
  }
  function opponent(s,tank){
    let best=null,distance=Infinity;
    for(const other of s.tanks){
      if(other.team===tank.team||other.respawnTicks)continue;
      const d=(tank.x-other.x)**2+(tank.y-other.y)**2;
      if(d<distance){best=other;distance=d}
    }
    return best;
  }
  function observe(s,bot){
    bot.target=opponent(s,bot);
    const point=bot.target||bot;
    bot.sample={x:point.x,y:point.y,ticks:0};
    bot.wait=Math.max(1,Math.round(bot.traits.attackRhythm*120));
  }
  function kill(s,victim,source,code){
    s.score[source.team==='b'?0:1]++;
    s.events.push({team:source.team,text:source.name+' hit '+victim.name});
    if(s.events.length>20)s.events.shift();
    s.onDeath?.(victim,source,code);
    victim.deaths++;
    victim.respawnTicks=Math.max(1,Math.round(s.timers.respawn*120));
    victim.lock=null;
    if(s.tanks.length===2)s.shots.length=0;
  }
  function revive(s,tank){
    if(tank.respawnTicks>1){tank.respawnTicks--;return}
    const point=startPoint(s,tank.team==='b'?blue:red,tank.index+tank.deaths);
    if(!point)return;
    Object.assign(tank,point,{respawnTicks:0,shield:Math.round(s.timers.protection*120)});
    if(tank===s.player)s.ammo=s.reload=0;
    for(const bot of s.bots){
      if(bot!==tank&&s.tanks.length!==2)continue;
      bot.lock=bot.route=null;
      bot.orbit=false;
      observe(s,bot);
    }
  }
  function move(p,s,dx,dy,except=p){
    for(const axis of ['x','y']){
      const old=p[axis];
      p[axis]+=axis==='x'?dx:dy;
      if(blocked(p,halfTank)||occupied(s,p,except))p[axis]=old;
    }
  }
  function firstWall(origin,dir,r){
    let distance=Infinity;
    for(const [axis,limit] of [['x',width*100],['y',map.length*100]]){
      if(dir[axis])distance=Math.min(distance,((dir[axis]>0?limit-r:r)-origin[axis])/dir[axis]);
    }
    for(const wall of walls)distance=Math.min(distance,ray(origin,dir,wall,50+r));
    return distance;
  }

  const cell=p=>Math.floor(p.y/100)*width+Math.floor(p.x/100);
  const center=id=>({x:id%width*100+50,y:Math.floor(id/width)*100+50});
  function route(start,goal){
    // Flood from the destination. Four-way edges cannot cut a blocked corner.
    const queue=[goal],next=new Map([[goal,null]]);
    for(let i=0;i<queue.length&&!next.has(start);i++){
      const id=queue[i];
      for(const neighbor of [id-1,id+1,id-width,id+width]){
        if(Math.floor(neighbor/width)!==Math.floor(id/width)&&neighbor%width!==id%width)continue;
        if(next.has(neighbor)||map[Math.floor(neighbor/width)]?.[neighbor%width]!==0)continue;
        next.set(neighbor,id);
        queue.push(neighbor);
      }
    }
    const points=[];
    for(let id=start;id!=null;id=next.get(id))points.push(center(id));
    return {goal,points};
  }
  function retreat(s,bot,remaining){
    const player=bot.target;
    bot.route=null;
    const away=Math.atan2(bot.y-player.y,bot.x-player.x);
    // Prefer backing straight up. Probe both sides for a clear escape along cover.
    const lookahead=Math.min(remaining,100);
    let best=null;
    for(const offset of [0,1,-1,2,-2,3,-3,4,-4]){
      const angle=away+offset*Math.PI/8;
      const x=Math.cos(angle),y=Math.sin(angle);
      const step=Math.min(remaining,tankStep/Math.max(Math.abs(x),Math.abs(y)));
      const clearance=firstWall(bot,{x,y},halfTank-1e-6);
      if(clearance<step||occupied(s,{x:bot.x+x*step,y:bot.y+y*step},bot))continue;
      const value=Math.min(clearance,lookahead)*(1+Math.cos(angle-away));
      if(!best||value>best.value)best={x,y,step,value};
      if(!offset&&clearance>=lookahead)break;
    }
    if(best){
      bot.x+=best.x*best.step;
      bot.y+=best.y*best.step;
    }
  }
  function circle(s,bot,gap){
    const player=bot.target;
    const distance=Math.hypot(bot.x-player.x,bot.y-player.y);
    const angle=Math.atan2(bot.y-player.y,bot.x-player.x);
    // Step along an arc, easing back to the desired radius while strafing.
    const correction=Math.max(-1,Math.min(1,gap));
    for(const radial of [correction,0,-1.5,1.5]){
      for(const turn of [bot.turn,-bot.turn]){
        const next=angle+turn*Math.sqrt(tankStep*tankStep-radial*radial)/distance;
        const x=player.x+(distance-radial)*Math.cos(next);
        const y=player.y+(distance-radial)*Math.sin(next);
        if(occupied(s,{x,y},bot)||blocked({x,y},halfTank))continue;
        bot.x=x;
        bot.y=y;
        bot.turn=turn;
        bot.route=null;
        return true;
      }
    }
    return false;
  }
  // Route checks only need to know whether a segment is blocked. Stop at
  // the first obstruction and skip walls outside the segment's bounds.
  function obstructed(bot,end,dx,dy){
    const r=50+halfTank-1e-6;
    const x0=Math.min(bot.x,end.x)-r,x1=Math.max(bot.x,end.x)+r;
    const y0=Math.min(bot.y,end.y)-r,y1=Math.max(bot.y,end.y)+r;
    for(const w of walls){
      if(w.x<x0||w.x>x1||w.y<y0||w.y>y1)continue;
      if(!dx||!dy)return true;
      const x=w.x-bot.x,y=w.y-bot.y;
      const a=(x-r)/dx,b=(x+r)/dx,c=(y-r)/dy,d=(y+r)/dy;
      if(Math.max(Math.min(a,b),Math.min(c,d))<=Math.min(Math.max(a,b),Math.max(c,d)))return true;
    }
    return false;
  }
  function pursue(s,bot){
    const player=bot.target;
    const gap=Math.hypot(player.x-bot.x,player.y-bot.y)-bot.traits.followDistance*100;
    if(bot.lock?.time)return;
    // Keep pathfinding through distant obstacles instead of circling at spawn.
    if(bot.orbit&&Math.abs(gap)<=100&&circle(s,bot,gap))return;
    if(Math.abs(gap)<=1e-6)return;
    if(gap<0)return retreat(s,bot,-gap);
    const goal=cell(player);
    if(bot.route?.goal!==goal)bot.route=route(cell(bot),goal);
    const points=bot.route.points;
    // Skip intermediate tiles only when the entire tank fits along the shortcut.
    for(let i=points.length;i>=0;i--){
      const target=i===points.length?player:points[i];
      const dx=target.x-bot.x,dy=target.y-bot.y;
      if(!dx&&!dy)continue;
      if(obstructed(bot,target,dx,dy))continue;
      points.splice(0,i);
      const scale=Math.min(1,tankStep/Math.max(Math.abs(dx),Math.abs(dy)),gap/Math.hypot(dx,dy));
      const next={x:bot.x+dx*scale,y:bot.y+dy*scale};
      if(occupied(s,next,bot)){
        // Slide around a teammate instead of stacking in the same lane.
        for(const sign of [bot.turn,-bot.turn]){
          const side={x:bot.x-sign*dy*scale,y:bot.y+sign*dx*scale};
          if(occupied(s,side,bot)||blocked(side,halfTank))continue;
          Object.assign(bot,side);
          bot.turn=sign;
          break;
        }
        bot.route=null;
      }else Object.assign(bot,next);
      return;
    }
    // The player can move behind a corner without changing destination tiles.
    bot.route=null;
  }
  function placeBot(s,p,bot=s.bots[0]){
    if(!s.bots.includes(bot)||bot.respawnTicks||occupied(s,p,bot))return false;
    if(!(p.x>=halfTank&&p.x<=width*100-halfTank&&p.y>=halfTank&&p.y<=map.length*100-halfTank)
      ||blocked(p,halfTank))return false;
    bot.x=p.x;
    bot.y=p.y;
    bot.orbit=false;
    const enemy=opponent(s,bot);
    if(enemy)bot.angleRaw=Math.atan2(enemy.y-p.y,enemy.x-p.x)*90/Math.PI;
    bot.route=null;
    if(bot.lock?.time)bot.weaponIndex=bot.lock.index;
    bot.lock=null;
    observe(s,bot);
    return true;
  }
  // Project net displacement per tick with the same wall sliding as actual movement.
  function planShots(s,bot,code,count){
    const player=bot.target,{sample}=bot;
    const dx=(player.x-sample.x)/sample.ticks,dy=(player.y-sample.y)/sample.ticks;
    const target={x:player.x,y:player.y},path=[{...target}];
    const protection=player.shield;
    // Two arena diagonals bound the travel time of any single bank shot.
    const limit=code===7?charge:Math.ceil(2*Math.hypot(map[0].length * 100, map.length * 100)*120/speeds[code]);
    for(let i=1;i<=limit;i++){
      const x=target.x,y=target.y;
      move(target,s,dx,dy,player);
      if(target.x===x&&target.y===y)break;
      path.push({...target});
    }
    function check(angle){
      if(code===7){
        const dir={x:Math.cos(angle),y:Math.sin(angle)};
        const distance=firstWall(bot,dir,beam);
        if(protection>charge||ray(bot,dir,target,halfTank+beam)>distance)return null;
        return {dir,distance,end:{x:bot.x+distance*dir.x,y:bot.y+distance*dir.y}};
      }
      const shot=makeShot(bot,code,angle);
      for(let i=1;i<=limit;i++){
        const result=advanceShot(shot,path[Math.min(i,path.length-1)]);
        if(result==='spent')break;
        if(result==='hit')return i>=protection?{code,angle}:null;
      }
      return null;
    }
    // Tighten the fan in narrow lanes, keeping every round on a reachable path.
    function fan(angle){
      const middle=check(angle);
      if(!middle)return null;
      if(count===1)return [middle];
      for(let spread=4;spread>=0.125;spread/=2){
        const shots=[];
        for(let i=0;i<count;i++){
          const offset=i-(count-1)/2;
          const shot=offset===0?middle:check(angle+offset*spread*Math.PI/180);
          if(!shot)break;
          shots.push(shot);
        }
        if(shots.length===count)return shots;
      }
      return Array(count).fill(middle);
    }
    if(code===7)return fan(Math.atan2(target.y-bot.y,target.x-bot.x));

    const r=radius(code);
    // Mirror the predicted position across each possible contact plane.
    // Projectiles are faster than tanks, so the first reachable tick is monotone.
    function candidate(axis,plane){
      function point(i){
        const p={...path[Math.min(i,path.length-1)]};
        if(axis)p[axis]=2*plane-p[axis];
        return p;
      }
      let lo=0,hi=limit;
      while(lo<hi){
        const mid=(lo+hi)>>1,p=point(mid);
        if(20+mid*speeds[code]/120>=Math.hypot(p.x-bot.x,p.y-bot.y))hi=mid;
        else lo=mid+1;
      }
      const p=point(lo),x=p.x-bot.x,y=p.y-bot.y;
      return {angle:Math.atan2(y,x),length:Math.hypot(x,y),axis,plane};
    }
    const direct=fan(candidate().angle);
    if(direct)return direct;
    const banks=[];
    for(const axis of ['x','y']){
      const planes=new Set(walls.map(w=>w[axis]+Math.sign(bot[axis]-w[axis])*(50+r)));
      for(const plane of planes){
        if(plane!==bot[axis])banks.push(candidate(axis,plane));
      }
    }
    for(const bank of banks.sort((a,b)=>a.length-b.length)){
      const shots=fan(bank.angle);
      if(shots)return shots;
    }
    return null;
  }
  function freeShots(s,source){
    return shotLimit-s.shots.filter(shot=>shot.source===source).length;
  }
  function makeShot(source,code,angle){
    const dx=Math.cos(angle),dy=Math.sin(angle);
    return {x:source.x+20*dx,y:source.y+20*dy,dx,dy,bounces:0,code,source};
  }
  // Prediction and live rounds share the muzzle offset, tick order and bounce limit.
  function advanceShot(shot,target){
    const r=radius(shot.code);
    const {x,y,dx,dy}=shot,speed=speeds[shot.code];
    shot.x+=dx*speed/120;
    if(blocked(shot,r)){
      shot.x=x;
      shot.dx=-dx;
      shot.bounces++;
    }
    shot.y+=dy*speed/120;
    if(blocked(shot,r)){
      shot.y=y;
      shot.dy=-dy;
      shot.bounces++;
    }
    if(shot.bounces>1)return 'spent';
    if(target&&overlaps(shot,target,halfTank+r))return 'hit';
  }
  // Track the whole shot, including its bounce. Only the movement plan is
  // short: after 48 steps, test holding the proposed escape point.
  const dodgeSteps=48;
  const forecasts=new WeakMap();
  const directions=[[0,-1],[0,1],[-1,0],[1,0],[-1,-1],[1,-1],[-1,1],[1,1],[0,0]];
  function forecast(shot){
    if(forecasts.has(shot))return forecasts.get(shot);
    const copy={...shot},points=[];
    const limit=Math.ceil(2*Math.hypot(width,map.length)*100*120/speeds[shot.code])+2;
    for(let i=0;i<limit;i++){
      if(advanceShot(copy,null)==='spent')break;
      points.push({x:copy.x,y:copy.y});
    }
    const path={points,offset:0,reach:halfTank+radius(shot.code)};
    forecasts.set(shot,path);
    return path;
  }
  // Separating axes for a finite beam and a square hitbox. A positive
  // gap means the tank clears the line, including beyond a wall endpoint.
  function beamGap({origin,dir,end},p){
    const cross=Math.abs((p.x-origin.x)*dir.y-(p.y-origin.y)*dir.x);
    return Math.max(cross/(Math.abs(dir.x)+Math.abs(dir.y)),
      Math.min(origin.x,end.x)-p.x,p.x-Math.max(origin.x,end.x),
      Math.min(origin.y,end.y)-p.y,p.y-Math.max(origin.y,end.y))-halfTank-beam;
  }
  function addBeams(threats,bot,tick){
    const incoming=threats[bot.team==='b'?'r':'b'];
    for(const {dir,end} of bot.lock.beams)incoming.push({origin:bot.lock.origin,dir,end,tick});
  }
  function dodge(s,bot,start,paths,beams){
    // Ignore samples outside the area a candidate dodge could reach.
    const nearby=[];
    let threatened=false;
    for(const {points,offset,reach} of paths){
      const range=dodgeSteps*tankStep+reach+speeds[3]/120;
      for(let i=offset+bot.shield;i<points.length;i++){
        const point=points[i];
        if(!overlaps(point,start,range))continue;
        if(overlaps(point,bot,reach))threatened=true;
        nearby.push({point,tick:i-offset,reach});
      }
    }
    // A leading sniper can aim ahead of a moving tank. Check its current
    // lane and where its intended step would take it by the firing tick.
    for(const line of beams){
      if(line.tick<bot.shield)continue;
      const predicted={x:bot.x+(bot.x-start.x)*line.tick,y:bot.y+(bot.y-start.y)*line.tick};
      if(beamGap(line,bot)<=0||beamGap(line,predicted)<=0)threatened=true;
    }
    if(!threatened)return false;

    // Prefer surviving the full window. Once clear by a full rapid-shot
    // step, favour staying close to the requested follow distance.
    let best=null;
    for(const direction of directions){
      const [dx,dy]=direction;
      const pos={...start};
      const stepX=dx*tankStep,stepY=dy*tankStep;
      const steps=[];
      for(let i=0;i<dodgeSteps;i++){
        const next={x:pos.x+stepX,y:pos.y+stepY};
        if(!blocked(next,halfTank)&&!occupied(s,next,bot)){
          pos.x=next.x;
          pos.y=next.y;
        }
        steps.push({...pos});
      }
      // Another tank may have moved into the original spot before a new charge.
      if(occupied(s,steps[0],bot))continue;
      let ticks=Infinity,clearance=Infinity;
      for(const {point,tick,reach} of nearby){
        const at=steps[tick]||pos;
        const gap=Math.max(Math.abs(at.x-point.x),Math.abs(at.y-point.y))-reach;
        if(gap<0)ticks=Math.min(ticks,tick);
        clearance=Math.min(clearance,gap);
      }
      for(const line of beams){
        if(line.tick<bot.shield)continue;
        const gap=beamGap(line,steps[line.tick]||pos);
        if(gap<=0)ticks=Math.min(ticks,line.tick);
        clearance=Math.min(clearance,gap);
      }
      const safety=Math.min(clearance,speeds[3]/120);
      const gap=Math.abs(Math.hypot(pos.x-bot.target.x,pos.y-bot.target.y)-bot.traits.followDistance*100);
      // Stay on the chosen side while equally safe, even when the opposite
      // side would put the bot slightly closer to its preferred distance.
      const continuing=direction===bot.dodgeDirection;
      if(!best||ticks>best.ticks||ticks===best.ticks&&(
        safety>best.safety||safety===best.safety&&
        (continuing!==best.continuing?continuing:gap<best.gap)))
        best={ticks,safety,continuing,gap,direction,first:steps[0]};
    }
    if(!best)return false;
    bot.dodgeDirection=best.direction;
    Object.assign(bot,best.first);
    bot.route=null;
    return true;
  }
  function fireRounds(s,bot,row){
    const before=s.shots.length;
    for(const code of new Set(row)){
      if(code===7)continue;
      const rounds=planShots(s,bot,code,row.filter(c=>c===code).length);
      if(!rounds)continue;
      bot.angleRaw=rounds[Math.floor(rounds.length/2)].angle*90/Math.PI;
      for(const shot of rounds)s.shots.push(makeShot(bot,code,shot.angle));
    }
    return s.shots.length>before;
  }
  function volley(s,bot){
    const index=bot.weaponIndex;
    const row=bot.traits.cycle[index];
    bot.weaponIndex=(index+1)%bot.traits.cycle.length;
    const snipers=row.filter(code=>code===7).length;
    const beams=snipers&&planShots(s,bot,7,snipers);
    if(beams){
      bot.orbit=false;
      const {dir}=beams[Math.floor(beams.length/2)];
      bot.angleRaw=Math.atan2(dir.y,dir.x)*90/Math.PI;
      bot.lock={origin:{x:bot.x,y:bot.y},index,beams,time:charge};
      // Sample movement during the charge for any accompanying projectiles.
      bot.sample={x:bot.target.x,y:bot.target.y,ticks:0};
    }else{
      bot.orbit=!fireRounds(s,bot,row);
      observe(s,bot);
    }
  }
  function attack(s,bot,beamHits){
    const player=bot.target,{lock}=bot;
    if(lock?.time){
      bot.sample.ticks++;
      if(--lock.time===0){
        // Resolve the original beam against the first live enemy in its lane.
        const hits=new Set();
        lock.beams=lock.beams.filter(b=>{
          let first=null,limit=b.distance;
          for(const target of s.tanks){
            if(target.team===bot.team||target.respawnTicks)continue;
            const distance=ray(bot,b.dir,target,halfTank+beam);
            if(distance<=limit){first=target;limit=distance}
          }
          if(first)hits.add(first);
          return !!first;
        });
        const fired=player&&!player.respawnTicks&&fireRounds(s,bot,bot.traits.cycle[lock.index]);
        bot.orbit=!fired&&!lock.beams.length;
        for(const target of hits)if(!target.shield)beamHits.set(target,bot);
        observe(s,bot);
        bot.wait=Math.max(bot.wait,cooldown);
        lock.age=0;
      }
      return;
    }
    if(lock&&++lock.age>=30)bot.lock=null;
    if(!player||player.respawnTicks)return;
    bot.sample.ticks++;
    bot.angleRaw=Math.atan2(player.y-bot.y,player.x-bot.x)*90/Math.PI;
    if(bot.wait>0)bot.wait--;
    // Reserve the entire volley before charging. No other bot attack can start
    // during a charge, and a beam only deals damage on its firing tick.
    // Finish stepping out of the firing lane before committing to a charge.
    if(bot.dodging&&bot.traits.cycle[bot.weaponIndex].includes(7))return;
    if(!bot.wait&&freeShots(s,bot)>=bot.traits.cycle[bot.weaponIndex].length)volley(s,bot);
  }
  function advanceShots(s){
    for(let i=s.shots.length-1;i>=0;i--){
      const shot=s.shots[i];
      if(shot.source.respawnTicks)continue;
      if(advanceShot(shot,null)==='spent'){s.shots.splice(i,1);continue}
      const path=forecasts.get(shot);
      if(path)path.offset++;
      const hit=tank=>!tank.respawnTicks&&overlaps(shot,tank,halfTank+radius(shot.code));
      const target=s.tanks.find(t=>t.team!==shot.source.team&&hit(t));
      if(!target)continue;
      s.shots.splice(i,1);
      if(!target.shield){
        kill(s,target,shot.source,shot.code);
        if(s.tanks.length===2)return;
      }
    }
  }
  function controlPlayer(s,input){
    const p=s.player;
    // Normal-speed replays move 8 units per active axis every ~32.5 ms.
    move(p,s,input.x*tankStep,input.y*tankStep);
    for(const pickup of s.pickups){
      if(pickup.delay)pickup.delay--;
      else if(s.ammo<12&&overlaps(p,pickup,38)){
        s.ammo=12;
        pickup.delay=1200;
      }
    }
    const target=input.aim||opponent(s,p)||p;
    const angle=input.aimAngle??Math.atan2(target.y-p.y,target.x-p.x);
    p.angleRaw=angle*90/Math.PI;
    if(s.reload)s.reload--;
    if(input.fire&&!s.reload&&freeShots(s,p)>0){
      s.shots.push(makeShot(p,s.ammo?3:0,angle));
      s.reload=s.ammo?12:42;
      if(s.ammo)s.ammo--;
    }
  }
  function step(s,input={x:0,y:0}){
    const duel=s.player&&s.tanks.length===2;
    const paused=duel&&s.tanks.some(t=>t.respawnTicks);
    for(const tank of s.tanks){
      if(tank.respawnTicks)revive(s,tank);
      else if(tank.shield)tank.shield--;
    }
    if(paused)return;
    for(const bot of s.bots){
      if(bot.respawnTicks||bot.lock?.time)continue;
      if(!bot.target||bot.target.respawnTicks){
        bot.route=null;
        observe(s,bot);
      }
      if(bot.target&&!bot.sample.ticks){
        bot.sample.x=bot.target.x;
        bot.sample.y=bot.target.y;
      }
    }
    if(s.player&&!s.player.respawnTicks)controlPlayer(s,input);
    const threats={b:[],r:[]},beams={b:[],r:[]},mobile=new Map();
    if(s.bots.some(bot=>bot.traits.dodge)){
      for(const shot of s.shots)threats[shot.source.team==='b'?'r':'b'].push({...forecast(shot)});
      for(const bot of s.bots)if(bot.lock?.time)addBeams(beams,bot,bot.lock.time-1);
    }
    for(const bot of s.bots){
      if(bot.respawnTicks||!bot.target)continue;
      const start={x:bot.x,y:bot.y},paths=threats[bot.team];
      pursue(s,bot);
      // A charging sniper is committed to its origin and aim until it fires.
      const free=bot.traits.dodge&&!bot.lock?.time;
      if(free)mobile.set(bot,start);
      const lines=beams[bot.team];
      bot.dodging=free&&(paths.length>0||lines.length>0)&&dodge(s,bot,start,paths,lines);
      if(!bot.dodging)bot.dodgeDirection=null;
    }
    advanceShots(s);
    // Resolve simultaneous beams together so team order cannot cancel a shot.
    const beamHits=new Map();
    for(const bot of s.bots){
      if(duel&&s.player.respawnTicks)break;
      if(!bot.respawnTicks)attack(s,bot,beamHits);
    }
    for(const [target,source] of beamHits)kill(s,target,source,7);
    // New locks become visible after pursuit. Replace the original step
    // from its starting point so reacting immediately never adds a second move.
    const fresh=new Set();
    for(const bot of s.bots)if(bot.lock?.time===charge){
      addBeams(beams,bot,charge);
      fresh.add(bot.team==='b'?'r':'b');
    }
    if(fresh.size)for(const [bot,start] of mobile){
      if(!fresh.has(bot.team)||bot.respawnTicks||bot.lock?.time||!bot.target)continue;
      if(dodge(s,bot,start,threats[bot.team],beams[bot.team]))bot.dodging=true;
    }
    if(s.shots.some(shot=>shot.source.respawnTicks))
      s.shots=s.shots.filter(shot=>!shot.source.respawnTicks);
  }
  function command(s,text,focus){
    const [verb,...words]=profiles.id(text).split(' '),name=words.join(' ');
    const teamName=team=>team==='b'?'Blue':'Red';
    const opposite=team=>team==='b'?'r':'b';
    const count=team=>s.tanks.filter(t=>t.team===team).length;
    const full=team=>s.tanks.filter(t=>t!==s.human&&t.team===team).length>=maxBots;
    const changed=message=>({message,focus:s.bots.includes(focus)?focus:null});
    if(verb==='/help')return changed('/bots · /spawn name · /kick name · /summon name · /switch name · /spectate name · /spectate me');
    if(verb==='/bots')return changed('Active: '+(s.tanks.map(t=>t.name+' ('+teamName(t.team)+')').join(', ')||'none')+
      '. Profiles: '+s.timers.profiles.map(p=>p.name).join(', '));
    if(!['/spectate','/kick','/spawn','/summon','/switch'].includes(verb))throw Error('Unknown command. Type /help.');
    if(!name)throw Error('Usage: '+verb+' name');
    const target=['you','me'].includes(name)?s.human:s.tanks.find(t=>profiles.id(t.name)===name);
    if(verb==='/spawn'){
      const profile=s.timers.profiles.find(p=>profiles.id(p.name)===name);
      if(!profile)throw Error('Unknown bot profile. Type /bots.');
      if(target)throw Error(target.name+' is already in the match.');
      let team=s.player?opposite(s.player.team):(count('b')<=count('r')?'b':'r');
      if(full(team))team=opposite(team);
      if(full(team)||s.tanks.length>=floor.length)throw Error('This match is full.');
      const bot=addBot(s,team,count(team),profile);
      observe(s,bot);
      return changed(bot.name+' joined '+teamName(team)+'.');
    }
    if(!target)throw Error('No such tank. Type /bots to see names.');
    if(verb==='/spectate'){
      if(target===s.human){
        if(!s.player){
          s.player=target;
          s.bots.splice(s.bots.indexOf(target),1);
          target.lock=target.route=target.target=null;
        }
        return {message:'Back in your tank.',focus:null};
      }
      if(s.player){
        Object.assign(s.player,{lock:null,weaponIndex:0,orbit:false,turn:1,route:null});
        observe(s,s.player);
        s.bots.push(s.player);
        s.player=null;
      }
      return {message:'Watching '+target.name+'.',focus:target};
    }
    if(verb==='/summon'){
      if(target===s.human)throw Error('Choose a bot to summon.');
      if(target.respawnTicks)throw Error(target.name+' is respawning.');
      const origin=s.player||focus||{x:width*50,y:map.length*50};
      let best=null,distance=Infinity;
      for(const [x,y] of floor){
        const d=(origin.x-x)**2+(origin.y-y)**2;
        if(d<distance&&!occupied(s,{x,y},target)){best={x,y};distance=d}
      }
      if(!best||!placeBot(s,best,target))throw Error('No open spot nearby.');
      return changed('Summoned '+target.name+'.');
    }
    if(verb==='/kick'){
      if(target===s.human)throw Error('Only bots can be kicked.');
      s.tanks.splice(s.tanks.indexOf(target),1);
      s.bots.splice(s.bots.indexOf(target),1);
    }else{
      const team=opposite(target.team);
      if(target!==s.human&&full(team))throw Error(teamName(team)+' is full.');
      target.team=team;
      target.index=0;
      if(s.bots.includes(target)){
        target.lock=target.route=null;
        observe(s,target);
      }
    }
    // Retire the old team's rounds and release stale targets. A committed
    // beam keeps its original direction but must not track a removed tank.
    s.shots=s.shots.filter(shot=>shot.source!==target);
    for(const bot of s.bots)if(bot.target===target){
      bot.route=null;
      if(bot.lock?.time)bot.target=null;
      else observe(s,bot);
    }
    return changed(verb==='/kick'?target.name+' left the match.':target.name+' switched to '+teamName(target.team)+'.');
  }
  return {map,level,create,step,charge,cooldown,cycle,placeBot,shotLimit,maxBots,forMap,command};
}
if(typeof module!=='undefined')module.exports=Arena;
