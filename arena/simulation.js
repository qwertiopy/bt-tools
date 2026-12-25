// Arena coordinates use 100 replay units per tile. Simulate at 120 Hz.
const Arena=(()=>{
  const maps=typeof module==='undefined'?ArenaMaps:require('./maps.js');
  return forMap(maps.Tower);
})();

function forMap(level){
  let metrics=null;
  function setMetrics(sample){metrics=sample}
  const radius=typeof module==='undefined'?projectileRadius:require('../shared/projectiles.js').projectileRadius;
  const map=level.map.map(row=>row.map(tile=>Number(tile!==0&&tile!==3)));
  const width=map[0]?.length;
  if(!width||map.some(row=>row.length!==width))throw Error('Expected a rectangular map.');
  const rapidSpread=typeof module==='undefined'?RapidFan:require('./rapid-fan.js');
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
  // Only exposed convex corners can form a silhouette. Internal tile
  // seams and diagonal joins cannot be cleared by a projectile.
  const corners=[];
  for(const w of walls)for(const sx of [-1,1])for(const sy of [-1,1]){
    const i=(w.x-50)/100,j=(w.y-50)/100;
    if(map[j][i+sx]===0&&map[j+sy]?.[i]===0&&map[j+sy][i+sx]===0)
      corners.push({x:w.x+50*sx,y:w.y+50*sy,sx,sy});
  }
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
  const escapeSearch=typeof module==='undefined'?ArenaEscapeSearch:require('./escape-search.js');
  const pressure=typeof module==='undefined'?positionPressure:require('./position-pressure.js');
  const life={shield:0,respawnTicks:0,deaths:0};
  function configurePlanner(bot){
    bot.planner=profiles.preferences(bot.traits.planner);
    bot.syncTicks=profiles.delayTicks(bot.planner.syncMs);
    bot.wallMemory=profiles.delayTicks(bot.planner.wallMemoryMs);
  }
  function addBot(s,team,index,profile){
    const point=startPoint(s,team==='b'?blue:red,index);
    if(!point)throw Error('No free starting spot. Reduce the number of bots.');
    let name=profile.name;
    for(let n=2;s.tanks.some(t=>t.name===name);n++)name=profile.name+' #'+n;
    const bot={...point,...life,team,index,name,traits:profile.traits||s.timers,
      lock:null,weaponIndex:0,orbit:false,turn:1};
    configurePlanner(bot);
    s.bots.push(bot);
    s.tanks.push(bot);
    return bot;
  }
  const teamLimit=roster=>Math.min(roster.length,floor.length-1);
  const maxBots=teamLimit(profiles.defaults());
  function create(options={}){
    const timers={reactionTime:0,fakePing:0,respawn:5,protection:4,attackRhythm:0.5,followDistance:5,dodge:true,
      role:'b',profiles:profiles.defaults(),blueBots:0,redBots:options.botCount??1,cycle:cycle.map(row=>row.slice()),...options};
    const {role,blueBots,redBots}=timers;
    timers.coordination=profiles.coordinationModes(options.coordination);
    profiles.validate(timers.profiles);
    profiles.delayTicks(timers.reactionTime);
    const capacity=teamLimit(timers.profiles);
    if(!['b','r','spectate'].includes(role))throw RangeError('Choose a team or spectate.');
    if(![blueBots,redBots].every(n=>Number.isInteger(n)&&n>=0&&n<=capacity))
      throw RangeError('Choose up to '+capacity+' bots per team.');
    if((!blueBots&&role!=='b')||(!redBots&&role!=='r'))throw RangeError('Each team needs at least one tank.');
    if(blueBots+redBots+Number(role!=='spectate')>floor.length)
      throw RangeError('This map fits up to '+floor.length+' tanks.');
    if(timers.cycle.some(row=>row.length>shotLimit))throw RangeError('An attack can contain at most five shots.');
    timers.slots=profiles.lineup(timers);
    const s={tick:0,player:null,tanks:[],bots:[],timers,score:[0,0],shots:[],events:[],attackHistory:[],cornerHistory:[],
      pingTicks:profiles.delayTicks(timers.fakePing),inputs:[],reload:0,ammo:0,pickups:rapidSpawns.map(([x,y])=>({x,y,delay:0}))};
    if(role!=='spectate'){
      s.human=s.player={...spawn(role==='b'?blue:red,0),...life,team:role,index:0,name:'You',traits:timers};
      s.tanks.push(s.player);
    }
    // Alternate teams so both sides get their authored starts before reserves.
    for(let i=0;i<Math.max(blueBots,redBots);i++){
      for(const team of ['b','r']){
        if(i>=(team==='b'?blueBots:redBots))continue;
        const index=i+Number(role===team);
        addBot(s,team,index,timers.profiles[timers.slots[team][i]]);
      }
    }
    updateFocus(s);
    for(const bot of s.bots)observe(s,bot);
    return s;
  }
  const syncWindow=24;
  function updateFocus(s){
    for(const team of ['b','r']){
      if(s.timers.coordination[team]==='independent')continue;
      const allies=s.bots.filter(bot=>bot.team===team&&!bot.respawnTicks);
      const enemies=s.tanks.filter(t=>t.team!==team&&!t.respawnTicks);
      const advanced=s.timers.coordination[team]==='advanced';
      const priorities=[];
      // Prefer an exposed target several bots can reach. A small preference
      // for the current target avoids restarting observation on distance ties.
      if(advanced||allies.length>1)for(const enemy of enemies){
        let value=0;
        for(const ally of allies){
          const x=enemy.x-ally.x,y=enemy.y-ally.y,d=Math.hypot(x,y);
          const range=(ally.traits.maxAttackDistance??Infinity)*100;
          const p=ally.planner;
          let weight=p.proximity/(1+d/400);
          if(ally.target===enemy)weight+=p.stickiness;
          if(d<=range)weight+=obstructed(ally,enemy,x,y)?p.obstructed:p.clear;
          value+=enemy.shield>charge?weight*p.shield:weight;
        }
        priorities.push({enemy,value});
      }
      priorities.sort((a,b)=>b.value-a.value);
      const best=priorities[0]?.enemy??null;
      for(const bot of allies){
        // Assign range exceptions from the same team ranking. Keep the
        // primary assignment for pursuit when no enemy is within range.
        const range=(bot.traits.maxAttackDistance??Infinity)*100;
        bot.focus=advanced?priorities.find(({enemy})=>
          Math.hypot(enemy.x-bot.x,enemy.y-bot.y)<=range)?.enemy??best:best;
        if(bot.lock?.time||!bot.target)continue;
        const next=opponent(s,bot);
        if(next!==bot.target){
          const wait=bot.wait;
          bot.route=null;
          observe(s,bot);
          bot.wait=wait;
        }
      }
    }
  }
  function opponent(s,tank){
    const focus=s.timers.coordination[tank.team]!=='independent'&&tank.focus;
    if(tank!==s.player&&s.timers.coordination[tank.team]==='advanced')
      return focus&&!focus.respawnTicks&&focus.team!==tank.team&&s.tanks.includes(focus)?focus:null;
    if(tank!==s.player&&focus&&focus.team!==tank.team&&!focus.respawnTicks&&s.tanks.includes(focus)){
      const range=(tank.traits.maxAttackDistance??Infinity)*100;
      if(Math.hypot(focus.x-tank.x,focus.y-tank.y)<=range)return focus;
    }
    let best=null,distance=Infinity;
    for(const other of s.tanks){
      if(other.team===tank.team||other.respawnTicks)continue;
      const d=(tank.x-other.x)**2+(tank.y-other.y)**2;
      if(d<distance){best=other;distance=d}
    }
    return best;
  }
  function attackDelay(bot,index){
    const {delays,attackRhythm}=bot.traits;
    return Math.round((delays?.[index]??attackRhythm)*120);
  }
  function observe(s,bot,retry=false){
    const target=opponent(s,bot);
    const changed=target!==bot.target||target?.deaths!==bot.targetDeaths;
    if(changed){
      bot.finish=null;
      bot.cornerRetry=null;
      bot.syncUntil=null;
      bot.searchAfter=0;
      bot.navigation=null;
      bot.history=[];
      bot.sighting=null;
      bot.targetDeaths=target?.deaths;
    }
    bot.target=target;
    bot.reaction=profiles.delayTicks(bot.traits.reactionTime??s.timers.reactionTime);
    const point=bot.sighting||target||bot;
    // A rejected plan is not an attack. Keep averaging until a shot fires.
    if(!retry||changed)bot.sample={x:point.x,y:point.y,ticks:0};
    bot.wait=attackDelay(bot,bot.weaponIndex);
  }
  function kill(s,victim,source,code){
    s.score[source.team==='b'?0:1]++;
    s.events.push({team:source.team,text:source.name+' hit '+victim.name});
    if(s.events.length>20)s.events.shift();
    s.onDeath?.(victim,source,code);
    if(victim===s.player)s.inputs.length=0;
    victim.history=[];
    victim.sighting=null;
    victim.deaths++;
    victim.respawnTicks=Math.max(1,Math.round(s.timers.respawn*120));
    victim.lock=null;
    victim.finish=null;
  }
  function revive(s,tank){
    if(tank.respawnTicks>1){tank.respawnTicks--;return}
    const point=startPoint(s,tank.team==='b'?blue:red,tank.index+tank.deaths);
    if(!point)return;
    Object.assign(tank,point,{respawnTicks:0,shield:Math.round(s.timers.protection*120)});
    if(tank===s.player)s.ammo=s.reload=0;
    for(const bot of s.bots){
      if(bot!==tank&&s.tanks.length!==2)continue;
      bot.navigation=null;
      bot.lock=bot.route=null;
      bot.orbit=false;
      observe(s,bot);
    }
  }
  function move(p,dx,dy){
    for(const axis of ['x','y']){
      const old=p[axis];
      p[axis]+=axis==='x'?dx:dy;
      if(blocked(p,halfTank))p[axis]=old;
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
  function retreat(bot,remaining,player){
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
      if(clearance<step)continue;
      const value=Math.min(clearance,lookahead)*(1+Math.cos(angle-away));
      if(!best||value>best.value)best={x,y,step,value};
      if(!offset&&clearance>=lookahead)break;
    }
    if(best){
      bot.x+=best.x*best.step;
      bot.y+=best.y*best.step;
    }
  }
  function circle(bot,gap,player){
    const distance=Math.hypot(bot.x-player.x,bot.y-player.y);
    if(!distance)return false;
    const angle=Math.atan2(bot.y-player.y,bot.x-player.x);
    // Step along an arc, easing back to the desired radius while strafing.
    const correction=Math.max(-1,Math.min(1,gap));
    for(const radial of [correction,0,-1.5,1.5]){
      for(const turn of [bot.turn,-bot.turn]){
        const next=angle+turn*Math.sqrt(tankStep*tankStep-radial*radial)/distance;
        const x=player.x+(distance-radial)*Math.cos(next);
        const y=player.y+(distance-radial)*Math.sin(next);
        if(blocked({x,y},halfTank))continue;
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
  const positions=typeof module==='undefined'?firingPositions:require('./firing-positions.js');
  const navigation=positions({
    map,blocked,halfTank,cell,center,firstWall,radius,makeShot,advanceShot,speeds,sightline
  });
  const firingRoutes={};
  const centreHits=new WeakMap();
  for(const code of [0,3])firingRoutes[code]=positions.routes(map,navigation,radius(code),speeds[code]/120);
  function pursue(bot,tick){
    if(bot.lock?.time)return;
    const player=navigation&&bot.reaction?bot.sighting:bot.target;
    if(!player)return;
    const limit=(bot.traits.maxAttackDistance??Infinity)*100+1e-7;
    const preferred=Math.min(bot.traits.followDistance*100,navigation?limit:Infinity);
    const gap=Math.hypot(player.x-bot.x,player.y-bot.y)-preferred;
    if(navigation){
      const row=bot.traits.cycle[bot.weaponIndex],code=row.includes(7)?7:row[0];
      let nav=bot.navigation;
      // Retain a route between observations. A new weapon or enemy can
      // require a different firing angle even when the tile is unchanged.
      const moved=nav?Math.hypot(player.x-nav.x,player.y-nav.y):Infinity;
      if(!nav||nav.code!==code||nav.limit!==limit||nav.preferred!==preferred||
          moved>35||tick>=nav.review&&(!nav.spot||moved>0)){
        const prior=nav?.spot;
        const spot=navigation.choose(bot,player,code,preferred,limit);
        if(prior&&!spot)bot.orbit=false;
        nav=bot.navigation={spot,code,preferred,limit,x:player.x,y:player.y,review:tick+24};
        bot.route=null;
      }
      if(nav.spot){
        const left=Math.hypot(bot.x-nav.spot.x,bot.y-nav.spot.y);
        if(left>1e-6){
          bot.orbit=false;
          return approach(bot,nav.spot,Infinity);
        }
        if(!bot.orbit)return;
        bot.navigation=null;
      }
    }
    // Keep pathfinding through distant obstacles instead of circling at spawn.
    if(bot.orbit&&Math.abs(gap)<=100&&circle(bot,gap,player))return;
    if(Math.abs(gap)<=1e-6)return;
    if(gap<0)return retreat(bot,-gap,player);
    approach(bot,player,gap);
  }
  function approach(bot,player,gap){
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
      bot.x+=dx*scale;
      bot.y+=dy*scale;
      return;
    }
    // The player can move behind a corner without changing destination tiles.
    bot.route=null;
  }
  function placeBot(s,p,bot=s.bots[0]){
    if(!s.bots.includes(bot)||bot.respawnTicks)return false;
    if(!(p.x>=halfTank&&p.x<=width*100-halfTank&&p.y>=halfTank&&p.y<=map.length*100-halfTank)
      ||blocked(p,halfTank))return false;
    bot.navigation=null;
    bot.pushReset=s.tick;
    bot.x=p.x;
    bot.y=p.y;
    for(const shot of s.shots){
      const aim=shotTargets.get(shot);
      if(aim?.target===bot)delete aim.proof;
    }
    bot.orbit=false;
    const enemy=opponent(s,bot);
    if(enemy)bot.angleRaw=Math.atan2(enemy.y-p.y,enemy.x-p.x)*90/Math.PI;
    bot.route=null;
    if(bot.lock?.time)bot.weaponIndex=bot.lock.index;
    bot.lock=null;
    observe(s,bot);
    return true;
  }
  // Predict a forced sidestep only when the observed course crosses live fire.
  // Try legal moves against the whole group, including teammates' bank shots.
  function escapePath(s,bot,path,limit,reaction){
    const player=bot.sighting||bot.target;
    if((bot.target!==s.player&&player.traits?.dodge===false)||player.lock?.time)return path;
    const at=(route,t)=>route[Math.min(t,route.length-1)];
    const hazards=[];
    let start=Infinity;
    for(const shot of s.shots){
      if(shot.source.team===player.team)continue;
      // A lane added this tick is part of the same team volley. Older
      // threats still force a dodge, even when another ally joins in.
      const aim=shotTargets.get(shot);
      if(s.support&&aim?.tick===s.tick&&aim.target===bot.target&&shot.source!==bot)continue;
      const {points,offset,reach}=forecast(shot);
      for(let t=Math.max(1,player.shield);t<=limit&&offset+t<=points.length;t++){
        const point=points[offset+t-1];
        if(overlaps(point,at(path,t),reach))start=Math.min(start,Math.max(0,reaction-offset));
        if(overlaps(point,player,dodgeSteps*tankStep+reach+8))hazards.push({point,t,reach});
      }
    }
    for(const ally of s.bots){
      const lock=ally.lock;
      if(ally.team!==bot.team||!lock?.time||lock.time>limit||lock.time<player.shield)continue;
      if(s.support&&lock.time===charge&&ally.target===bot.target)continue;
      for(const line of lock.beams){
        const beamLine={...line,origin:lock.origin};
        if(beamGap(beamLine,at(path,lock.time))<=0)start=Math.min(start,Math.max(0,reaction-(charge-lock.time)));
        hazards.push({beamLine,t:lock.time});
      }
    }
    if(start>=limit||!hazards.length)return path;
    // Keep the observed course until the first threatening round is noticed.
    const prefix=Array.from({length:start+1},(_,i)=>at(path,i));
    let best=null;
    for(const direction of directions){
      const [x,y]=direction,p={...prefix.at(-1)},route=prefix.slice();
      for(let i=start+1;i<=Math.min(limit,start+dodgeSteps);i++){
        move(p,x*tankStep,y*tankStep);
        route.push({...p});
        // Stop just outside the swept hitboxes, as a dodging tank can.
        let clear=true;
        for(const {point,t,reach,beamLine} of hazards){
          const pos=at(route,t);
          if(beamLine?beamGap(beamLine,pos)<6:overlaps(point,pos,reach+6)){
            clear=false;
            break;
          }
        }
        if(!clear)continue;
        const intended=at(path,i);
        const cost=i+Math.hypot(p.x-intended.x,p.y-intended.y)/tankStep
          -(sameDirection(direction,player.dodgeDirection)?dodgeSteps:0);
        if(!best||cost<best.cost)best={cost,route};
        break;
      }
    }
    return best?.route||path;
  }
  // Compare live rounds at the new intercept plane. Movement is capped
  // independently on each axis, and both collision boxes are squares.
  const shotTargets=new WeakMap();
  function timedLanes(s,bot,code,range,cos,sin){
    if(range<=20)return [];
    const lanes=[];
    for(const shot of s.shots){
      if(shot.bounces)continue;
      const allied=shot.source!==bot;
      if(allied&&(!s.support||shot.source.team!==bot.team||!shot.impact||
          shot.impact.bank||shot.impact.time<=s.tick))continue;
      const previous=shotTargets.get(shot);
      if(!previous||previous.target!==bot.target||previous.deaths!==bot.target.deaths||
         previous.life!==shot.source.deaths)continue;
      const along=shot.dx*cos+shot.dy*sin;
      if(along<=0||allied&&along<.9)continue;
      // Use the previous round's normal so a predicted sidestep doesn't
      // rotate the measuring plane and artificially widen the opening.
      const x=shot.x-bot.x,y=shot.y-bot.y;
      const depth=range*along;
      const travel=depth-x*shot.dx-y*shot.dy;
      if(travel<0||travel>firstWall(shot,{x:shot.dx,y:shot.dy},radius(shot.code)))continue;
      const offset=y*shot.dx-x*shot.dy;
      const cross=sin*shot.dx-cos*shot.dy;
      const width=2*halfTank+radius(code)+radius(shot.code)-.01;
      const component=Math.max(Math.abs(shot.dx),Math.abs(shot.dy));
      if(Math.abs(offset-range*cross)*component>width)continue;
      const arrival=travel*120/speeds[shot.code];
      const simultaneous=previous.tick===s.tick&&code===shot.code&&
        Math.hypot(x-20*shot.dx,y-20*shot.dy)<1e-6;
      // A wider angle takes longer to arrive. Solve for the last spacing
      // whose hitboxes still overlap after allowing for sidestep time.
      function clearance(distance,side){
        const length=Math.hypot(depth,offset+side*distance);
        if(simultaneous){
          const target=bot.sighting||bot.target;
          const across=offset+side*distance;
          const dx=(depth*shot.dx-across*shot.dy)/length;
          const dy=(depth*shot.dy+across*shot.dx)/length;
          if(!rapidSpread.sealedPair(shot.dx,shot.dy,dx,dy,speeds[code]/120,tankStep,width,
            target.x-bot.x,target.y-bot.y))return -1;
        }
        const ticks=Math.abs((length-20)*120/speeds[code]-arrival);
        return width-component*distance-tankStep*ticks;
      }
      if(clearance(0,1)<=0)continue;
      for(const side of [-1,1]){
        let lo=0,hi=width/component;
        for(let i=0;i<18;i++){
          const mid=(lo+hi)/2;
          if(clearance(mid,side)>0)lo=mid;
          else hi=mid;
        }
        // Convert the solved ray back to offsets in the new fan's frame.
        const across=offset+side*lo;
        const forward=depth*along+across*cross;
        if(forward>0)lanes.push({side,edge:range*(across*along-depth*cross)/forward});
      }
    }
    return lanes;
  }
  // Compare surviving rays on the new intercept plane. An estimated hit
  // tick can pass while a retreating tank is still ahead of the wall.
  function coveredFan(s,bot,code,centre,cos,sin){
    const groups=new Map();
    const reach=halfTank+radius(code);
    for(const shot of s.shots){
      if(shot.bounces||shot.code!==code||shot.source.team!==bot.team)continue;
      const aim=shotTargets.get(shot),fan=aim?.fan;
      if(!fan||aim.target!==bot.target||aim.deaths!==bot.target.deaths)continue;
      if(fan.dx*cos+fan.dy*sin<.9)continue;
      const along=shot.dx*cos+shot.dy*sin;
      if(along<=0)continue;
      const x=shot.x-centre.x,y=shot.y-centre.y;
      const distance=-(x*cos+y*sin)/along;
      if(distance<0||distance>reach+firstWall(shot,{x:shot.dx,y:shot.dy},radius(code)))continue;
      const offset=(y+distance*shot.dy)*cos-(x+distance*shot.dx)*sin;
      // Project the square collision box onto this plane too. Comparing
      // only centre distances invents gaps for slightly off-axis allies.
      const extent=reach*(Math.abs(shot.dx)+Math.abs(shot.dy))/along;
      if(!groups.has(fan))groups.set(fan,[]);
      groups.get(fan).push({offset,extent,time:distance*120/speeds[code],base:aim.base});
    }
    for(const [fan,lanes] of groups){
      lanes.sort((a,b)=>a.offset-b.offset);
      // A flexible cycle can form a wall with three or four rounds. Split
      // at missing lanes so a hole through the middle is never counted.
      let start=0,base=0;
      for(let i=0;i<lanes.length;i++){
        if(lanes[i].base)base++;
        if(i+1<lanes.length&&lanes[i+1].offset-lanes[i].offset<lanes[i].extent+lanes[i+1].extent)continue;
        const left=lanes[start],right=lanes[i];
        if(base>=3&&left.offset<=left.extent&&right.offset>=-right.extent)return {fan,left,right};
        start=i+1;base=0;
      }
    }
  }
  // Project net displacement per tick with the same wall sliding as actual movement.
  function planShots(s,bot,code,count,volley){
    const player=bot.sighting||bot.target,{sample}=bot;
    const velocity=axis=>Math.max(-tankStep,Math.min(tankStep,(player[axis]-sample[axis])/sample.ticks));
    const instant=bot.traits.attackRhythm===0;
    const dx=instant?0:velocity('x'),dy=instant?0:velocity('y');
    const target={x:player.x,y:player.y},observed=[{...target}];
    const protection=player.shield;
    const rapidFan=code===3&&count===shotLimit;
    // A spread covers deviations from the last predictable point. Single
    // shots still track the intercept unless existing fire forces a dodge.
    const reaction=s.remainingReaction??(bot.target===s.player?profiles.delayTicks(bot.planner.humanMs):bot.target.reaction);
    const support=s.support;
    const cone=count>1||volley?.cone;
    // Two arena diagonals bound the travel time of any single bank shot.
    const limit=code===7?charge:Math.ceil(2*Math.hypot(map[0].length * 100, map.length * 100)*120/speeds[code]);
    const lead=instant||s.wallOffsets?0:cone?Math.min(limit,reaction):limit;
    for(let i=1;i<=lead;i++){
      const x=target.x,y=target.y;
      if(player.lock?.time||!cone&&player.dodging)break;
      move(target,dx,dy);
      if(target.x===x&&target.y===y)break;
      observed.push({...target});
    }
    // Only project dodges forced by the time this weapon reaches the target.
    const routes=firingRoutes[code];
    const direct=code===7?null:observed.length===1?routes.direct(bot,player):candidate(observed);
    const horizon=direct?.tick??charge;
    const covered=direct&&s.support&&count===shotLimit&&volley?.size===count&&
      coveredFan(s,bot,code,observed[Math.min(direct.tick,observed.length-1)],Math.cos(direct.angle),Math.sin(direct.angle));
    const path=instant||covered||s.wallOffsets?observed:escapePath(s,bot,observed,horizon,reaction);
    const predicted=path.at(-1);
    const split=volley?.split;
    const maxRange=(bot.traits.maxAttackDistance??Infinity)*100+1e-7;
    function check(angle,shiftX=0,shiftY=0,axis,plane){
      const shifted=p=>({x:p.x+shiftX,y:p.y+shiftY});
      if(code===7){
        const dir={x:Math.cos(angle),y:Math.sin(angle)};
        const distance=firstWall(bot,dir,beam);
        if(protection>charge||ray(bot,dir,shifted(predicted),halfTank+beam)>distance)return null;
        const line={dir,distance,end:{x:bot.x+distance*dir.x,y:bot.y+distance*dir.y}};
        if(support)line.impact={x:bot.x,y:bot.y,dx:dir.x,dy:dir.y,time:charge,reach:halfTank+beam};
        return line;
      }
      const impact=trace(angle,shifted,axis,plane);
      if(!impact||impact.time<protection||split&&blocked(shifted(path[Math.min(impact.time,path.length-1)]),halfTank))return null;
      return support?{code,angle,impact}:{code,angle};
    }
    function trace(angle,shifted,axis,plane){
      const shot=makeShot(bot,code,angle);
      for(let i=1;i<=limit;i++){
        const target=shifted(path[Math.min(i,path.length-1)]);
        const before=shot.bounces;
        const result=advanceShot(shot,target);
        if(result==='spent')break;
        if(shot.bounces!==before){
          // The live simulation rolls back the colliding axis by one step.
          // Reject accidental banks off a different face or an earlier wall.
          if(!axis||Math.abs(shot[axis]-plane)>speeds[code]/120||
            shot['d'+axis]*(axis==='x'?Math.cos(angle):Math.sin(angle))>=0)return null;
        }
        if(result==='hit'){
          if(!!axis!==!!shot.bounces)return null;
          const {x,y,dx,dy}=shot;
          const impact={x,y,dx,dy,time:i,reach:halfTank+radius(code),bank:!!axis};
          if(axis)Object.assign(impact,{axis,plane});
          return impact;
        }
      }
      return null;
    }
    function fan(route,count){
      const {angle,length,axis,plane,tick}=route;
      // Mirrored bank distances include both legs of the planned shot.
      if(length>maxRange)return null;
      let middle;
      if(path.length===1&&code!==7){
        // Exact endpoints, projectile and map are part of the route key.
        // Cache only geometry. Protection and absolute release time vary.
        if(!centreHits.has(route))centreHits.set(route,trace(angle,p=>p,axis,plane));
        const hit=centreHits.get(route);
        if(!hit||hit.time<protection||split&&blocked(path[0],halfTank))return null;
        middle=support?{code,angle,impact:{...hit}}:{code,angle};
      }else middle=check(angle,0,0,axis,plane);
      if(!middle)return null;
      // Contact is strict. At exactly two combined radii a tank can sit
      // between rounds. Keep a hundredth of a world unit of overlap.
      const contactWidth=2*(halfTank+radius(code))-.01;
      // Rays diverge after crossing the original intercept. Reserve room
      // for a retreat at full axis speed during the extra flight time.
      const wall=!axis&&!s.wallOffsets&&count>=2&&code!==7&&count===volley?.size;
      const spacing=wall?rapidSpread.spacing(angle,length,speeds[code]/120,tankStep,contactWidth,
        count,player.x-bot.x,player.y-bot.y):contactWidth;
      const key=axis?axis+plane:'direct';
      const prior=volley?.frames.get(key);
      const base=prior?.angle??angle,range=prior?.length??length;
      const cos=Math.cos(base),sin=Math.sin(base);
      const centre={...path[Math.min(tick??charge,path.length-1)]};
      if(axis){
        if((centre[axis]-plane)*(bot[axis]-plane)<=0)return null;
        centre[axis]=2*plane-centre[axis];
      }
      const depth=prior?(centre.x-bot.x)*cos+(centre.y-bot.y)*sin:length;
      const lateral=prior?(centre.y-bot.y)*cos-(centre.x-bot.x)*sin:0;
      // Measure each lane on one plane perpendicular to the original
      // firing direction. Reflect the offset back for a bank shot.
      function lane(offset){
        if(!prior&&offset===0)return middle;
        if(!range)return null;
        const across=offset*depth/range;
        const shift=across-lateral;
        const aim=base+Math.atan2(offset,range);
        // The central intercept gates the volley. Outer rounds only need
        // to reach the near edge of their predicted hitbox. Work in the
        // unfolded plane so a bank still pays for both legs.
        if(Number.isFinite(maxRange)){
          const box={x:centre.x-sin*shift,y:centre.y+cos*shift};
          const dir={x:Math.cos(aim),y:Math.sin(aim)};
          if(ray(bot,dir,box,halfTank+radius(code))>maxRange)return null;
        }
        return check(aim,
          -sin*shift*(axis==='x'?-1:1),cos*shift*(axis==='y'?-1:1),axis,plane);
      }
      if(s.wallOffsets){
        const shots=s.wallOffsets.map(lane);
        return shots.every(Boolean)?shots:null;
      }
      // Alternate aim points pass the same route and range checks.
      if(s.routes&&s.flanks&&!axis&&count===1&&!covered&&!support.length){
        for(const offset of [-.5,.5]){
          const shot=lane(offset*contactWidth);
          if(shot)s.routes.push([shot]);
        }
      }
      // Reserve room for a sidestep during the difference in arrival times.
      const flight=offset=>(Math.hypot(range,offset)-20)*120/speeds[code];
      function nextOffset(from,side,time=flight(from)){
        let lo=0,hi=spacing;
        if(tankStep*Math.abs(flight(from)-time)>=spacing)return from;
        for(let i=0;i<18;i++){
          const gap=(lo+hi)/2;
          const extra=Math.abs(flight(from+side*gap)-time);
          if(gap+extra*tankStep<=spacing)lo=gap;
          else hi=gap;
        }
        return from+side*lo;
      }
      if(covered&&!axis){
        volley.extension=covered.fan;
        const shots=[];
        // Grow the less covered side first. Stop when the tank cannot
        // reach beyond the last hitbox, or the next lane is obstructed.
        const reach=tankStep*tick*(Math.abs(cos)+Math.abs(sin));
        const edges=[{...covered.left,side:-1},{...covered.right,side:1}];
        while(edges.length&&shots.length<count){
          edges.sort((a,b)=>Math.abs(a.offset)-Math.abs(b.offset));
          const {offset,side,time}=edges.shift();
          if(offset*side+halfTank+r>=reach)continue;
          const next=nextOffset(offset,side,time);
          if(Math.abs(next-offset)<1||blocked({x:centre.x-sin*next,y:centre.y+cos*next},halfTank))continue;
          const shot=lane(next);
          if(!shot)continue;
          shots.push(shot);
          edges.push({offset:next,side,time:flight(next)});
        }
        return shots;
      }
      // Intersect allied firing lines with this fan in real map space.
      // A reflected shot reverses the corresponding axis of its lane normal.
      if(support?.length&&!prior&&count<shotLimit){
        const nx=-sin*(axis==='x'?-1:1),ny=cos*(axis==='y'?-1:1);
        const origin=path[Math.min(tick??charge,path.length-1)];
        const edges=[];
        for(const ally of support){
          // Direct projectiles share the solo timing solver below. Keep
          // reflected paths and beams in the outgoing impact frame.
          if(!axis&&code!==7&&ally.bank===false)continue;
          const alignment=ny*ally.dx-nx*ally.dy;
          const delta=middle.impact.time-ally.time;
          if(Math.abs(alignment)<.9||Math.abs(delta)>bot.syncTicks)continue;
          const offset=((ally.y-origin.y)*ally.dx-(ally.x-origin.x)*ally.dy)/alignment;
          // A faster approach can wait to align arrivals. A slower one
          // must leave room for the target's movement between impacts.
          const gap=ally.reach+middle.impact.reach-.01-tankStep*Math.max(0,delta);
          const reach=middle.impact.time*tankStep*(Math.abs(nx)+Math.abs(ny))+middle.impact.reach;
          if(Math.abs(offset)<=reach)edges.push({offset,gap});
        }
        if(edges.length){
          const left=Math.min(...edges.map(e=>e.offset-e.gap));
          const right=Math.max(...edges.map(e=>e.offset+e.gap));
          const starts=[left-spacing*(count-1),right];
          starts.sort((a,b)=>Math.abs(a+spacing*(count-1)/2)-Math.abs(b+spacing*(count-1)/2));
          for(const start of starts){
            const end=start+spacing*(count-1);
            const reach=middle.impact.time*tankStep*(Math.abs(nx)+Math.abs(ny))+middle.impact.reach;
            if(start>reach||end< -reach)continue;
            if([start,end].some(d=>blocked({x:origin.x+nx*d,y:origin.y+ny*d},halfTank)))continue;
            const shots=sample(start,end,count);
            if(!shots)continue;
            if(volley)volley.frames.set(key,{angle,length,left:start,right:end});
            return shots;
          }
        }
      }
      // Try the certified direct fan first. If cover prevents any lane,
      // retain the existing wall-aware fan and bank-shot planner.
      if(rapidFan&&!axis&&length>0&&length<=rapidSpread.limit+1e-7&&
          !obstructed(bot,centre,centre.x-bot.x,centre.y-bot.y)){
        const shots=rapidSpread.offsets(angle,length).map(offset=>lane(length*Math.tan(offset)));
        if(shots.every(Boolean)){
          certified=true;
          return shots;
        }
      }
      function edge(start,sign,span){
        let lo=0,hi=span;
        if(lane(start+sign*hi))return hi;
        while(hi-lo>.01){
          const mid=(lo+hi)/2;
          if(lane(start+sign*mid))lo=mid;
          else hi=mid;
        }
        return lo;
      }
      // A mixed volley already has rapid rounds in the middle. Add regular
      // rounds at its edges, starting on the predicted escape side.
      if(prior&&depth>0){
        const shots=[];
        let left=prior.left,right=prior.right;
        for(let i=0;i<count;i++){
          const sign=lateral?Math.sign(lateral):i%2?-1:1;
          const a=sign>0?right+spacing:left-spacing;
          const b=sign>0?left-spacing:right+spacing;
          let offset=a,shot=lane(a);
          if(!shot){offset=b;shot=lane(b)}
          if(!shot){
            const l=edge(left,-1,spacing),r=edge(right,1,spacing);
            if(!l&&!r)break;
            offset=l>r?left-l:right+r;
            shot=lane(offset);
          }
          if(offset<left)left=offset;
          else right=offset;
          shots.push(shot);
        }
        if(shots.length===count||split)return shots;
      }
      function fit(left,right){
        // Cover the same endpoints with the fewest overlapping lanes.
        // A shorter fan leaves the remaining rounds for another wall.
        // In a corridor narrower than one hitbox, two edge shots already
        // cover the lane. Keep the spare rounds for other bounce routes.
        const width=right-left;
        const needed=split?Math.min(count,width>0&&width<=contactWidth&&width<span-.01?2:
          1+Math.ceil(width/spacing-1e-9)):count;
        const shots=sample(left,right,needed)||(needed<count?sample(left,right,count):null);
        if(shots&&volley&&!prior)volley.frames.set(key,{angle,length,left,right});
        return shots;
      }
      function sample(left,right,count){
        const step=count===1?0:(right-left)/(count-1);
        const shots=[];
        for(let i=0;i<count;i++){
          const shot=lane(left+i*step);
          if(!shot)return null;
          shots.push(shot);
        }
        return shots;
      }
      const span=spacing*(count-1);
      // Put the nearest edge of this burst beside the previous one.
      // Prefer the predicted escape side and keep simultaneous rows intact.
      if(!axis&&!prior&&code!==7&&count===volley?.size){
        const lanes=timedLanes(s,bot,code,range,cos,sin);
        const choices=[];
        for(const side of [-1,1]){
          const edges=lanes.filter(l=>l.side===side).map(l=>l.edge*side);
          if(!edges.length)continue;
          const edge=side*Math.max(...edges);
          // A grouped burst starts together, but its outer rays travel
          // farther. Allow for that extra sidestep time on each lane.
          const offsets=[edge];
          while(offsets.length<count){
            offsets.push(nextOffset(offsets.at(-1),side));
          }
          if(side<0)offsets.reverse();
          choices.push({offsets,score:Math.abs(offsets[0]+offsets.at(-1))});
        }
        for(const {offsets} of choices.sort((a,b)=>a.score-b.score)){
          const clear=offsets.every(offset=>{
            const box={x:centre.x-sin*offset,y:centre.y+cos*offset};
            if(blocked(box,halfTank))return false;
            const aim=base+Math.atan2(offset,range);
            const dir={x:Math.cos(aim),y:Math.sin(aim)};
            return firstWall(bot,dir,radius(code))>=ray(bot,dir,box,halfTank+radius(code));
          });
          if(!clear)continue;
          const shots=offsets.map(offset=>lane(offset));
          if(shots.every(Boolean))return shots;
        }
      }
      const full=fit(-span/2,span/2);
      if(full)return full;
      // Find each edge independently so a wall on one side can shift
      // the fan toward the open side before it needs to shrink.
      const left=edge(0,-1,span),right=edge(0,1,span);
      function shiftedFan(width){
        const start=Math.max(-left,Math.min(-width/2,right-width));
        return fit(start,start+width);
      }
      let lo=0,hi=Math.min(span,left+right);
      const shifted=shiftedFan(hi);
      if(shifted&&hi>0)return shifted;
      // Interior obstacles can still block a lane between valid edges.
      let best=[middle];
      while(hi-lo>.01){
        const width=(lo+hi)/2,shots=shiftedFan(width);
        if(shots){best=shots;lo=width}
        else hi=width;
      }
      return best;
    }
    if(code===7)return fan({angle:Math.atan2(predicted.y-bot.y,predicted.x-bot.x),
      length:Math.hypot(predicted.x-bot.x,predicted.y-bot.y)},count);

    const r=radius(code);
    // Mirror the predicted position across each possible contact plane.
    // Projectiles are faster than tanks, so the first reachable tick is monotone.
    function candidate(route,axis,plane){
      function point(i){
        const p={...route[Math.min(i,route.length-1)]};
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
      return {angle:Math.atan2(y,x),length:Math.hypot(x,y),axis,plane,tick:lo};
    }
    let certified=false;
    const rounds=fan(path===observed?direct:candidate(path),count)||[];
    if(s.wallOffsets||certified||volley?.extension)return rounds;
    const compareBanks=s.routes&&bot.planner.banks>0&&count===volley?.size;
    if(!compareBanks&&(rounds.length===count||!split&&rounds.length))return rounds;
    const border=!!(split||bot.focus&&s.timers.coordination[bot.team]==='advanced');
    // A moving intercept may cross several matrix cells. Solve its tick
    // against the compiled planes instead of freezing it in the first cell.
    const banks=path.length===1?routes.stationary(bot,path[0],border):
      routes.planes.filter(f=>(border||!f.border)&&(bot[f.axis]-f.plane)*f.n>0)
        .map(f=>candidate(path,f.axis,f.plane)).sort((a,b)=>a.length-b.length);
    if(compareBanks&&(!split||rounds.length===count)){
      let best=rounds,tested=0;
      for(const bank of banks){
        if(bank.length>maxRange||best.length&&tested>=bot.planner.banks)break;
        tested++;
        const shots=fan(bank,count);
        if(!shots?.length)continue;
        if(!best.length)best=shots;
        else if(shots.length===count)s.routes.push(shots);
      }
      return best.length?best:null;
    }
    for(const bank of banks){
      const shots=fan(bank,count-rounds.length);
      if(!shots?.length)continue;
      rounds.push(...shots);
      if(rounds.length===count||!split)break;
    }
    return rounds.length?rounds:null;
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
  const trajectories=new Map();
  const directions=[[0,-1],[0,1],[-1,0],[1,0],[-1,-1],[1,-1],[-1,1],[1,1],[0,0]];
  const sameDirection=([x,y],other)=>other&&x===other[0]&&y===other[1];
  // TAS checkpoints also need the per-projectile state held outside the
  // match. Forecast points are immutable, but each copy advances separately.
  function checkpoint(s){
    const {game,targets}=structuredClone({game:s,targets:s.shots.map(shot=>shotTargets.get(shot))});
    game.shots.forEach((shot,i)=>{
      if(targets[i])shotTargets.set(shot,targets[i]);
      const prediction=forecasts.get(s.shots[i]);
      if(prediction)forecasts.set(shot,{...prediction});
    });
    return game;
  }
  function forecast(shot){
    if(forecasts.has(shot))return forecasts.get(shot);
    // Preview copies and identical launches share immutable points only.
    // Each projectile and TAS branch advances its own offset.
    const key=[shot.code,shot.x,shot.y,shot.dx,shot.dy,shot.bounces].join('/');
    if(trajectories.has(key)){
      const path={points:trajectories.get(key),offset:0,reach:halfTank+radius(shot.code)};
      forecasts.set(shot,path);
      return path;
    }
    const copy={...shot},points=[];
    const limit=Math.ceil(2*Math.hypot(width,map.length)*100*120/speeds[shot.code])+2;
    for(let i=0;i<limit;i++){
      if(advanceShot(copy,null)==='spent')break;
      points.push({x:copy.x,y:copy.y});
    }
    const path={points,offset:0,reach:halfTank+radius(shot.code)};
    if(trajectories.size>=128)trajectories.delete(trajectories.keys().next().value);
    trajectories.set(key,points);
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
  function dodge(bot,start,paths,beams){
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
        if(!blocked(next,halfTank)){
          pos.x=next.x;
          pos.y=next.y;
        }
        steps.push({...pos});
      }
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
      const gap=bot.target?Math.abs(Math.hypot(pos.x-bot.target.x,pos.y-bot.target.y)-bot.traits.followDistance*100):0;
      // Stay on the chosen side while equally safe, even when the opposite
      // side would put the bot slightly closer to its preferred distance.
      const continuing=sameDirection(direction,bot.dodgeDirection);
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
  function planRounds(s,bot,row,plan={}){
    // Give slower rounds a preview of faster ones without publishing any
    // projectiles until the whole configured attack has been validated.
    const preview={...s,shots:s.shots.slice()};
    const roundsInCone=row.filter(code=>code!==7).length;
    Object.assign(plan,{size:roundsInCone,cone:roundsInCone>1,split:roundsInCone===shotLimit,frames:new Map()});
    const codes=[...new Set(row)].filter(code=>code!==7);
    for(const code of [...codes].sort((a,b)=>speeds[b]-speeds[a])){
      const rounds=planShots(preview,bot,code,row.filter(c=>c===code).length,plan);
      if(!rounds)continue;
      for(const shot of rounds){
        const round=makeShot(bot,code,shot.angle);
        if(shot.impact)round.impact=shot.impact;
        preview.shots.push(round);
      }
    }
    const rounds=preview.shots.slice(s.shots.length);
    return rounds.sort((a,b)=>codes.indexOf(a.code)-codes.indexOf(b.code));
  }
  function fireRounds(s,bot,rounds,extension){
    if(!rounds.length)return false;
    const middle=rounds[Math.floor(rounds.length/2)];
    bot.angleRaw=Math.atan2(middle.dy,middle.dx)*90/Math.PI;
    const aim={target:bot.target,deaths:bot.target?.deaths,life:bot.deaths,tick:s.tick};
    if(extension)aim.fan=extension;
    else if(rounds.length>=3&&rounds.every(b=>b.code===middle.code&&b.impact?.bank===false)){
      aim.base=true;
      const first=rounds[0],last=rounds.at(-1);
      const x=first.dx+last.dx,y=first.dy+last.dy,length=Math.hypot(x,y);
      aim.fan={dx:x/length,dy:y/length};
    }
    for(const shot of rounds){
      shotTargets.set(shot,aim);
      if(shot.impact)shot.impact.time+=s.tick;
    }
    s.shots.push(...rounds);
    return true;
  }
  // Only a released volley starts the rhythm. A zero-delay row may join
  // this volley, but any rows left over must wait for the next one.
  function startRhythm(s,bot){
    bot.nextVolley=s.tick+Math.ceil(bot.traits.attackRhythm*120-1e-9);
  }
  function volleyRow(bot,available){
    const index=bot.weaponIndex,{cycle}=bot.traits;
    const row=cycle[index].slice();
    if(row.length>available)return;
    // Combine whole rows, at most one trip through the cycle per tick.
    // Keep a sniper's warmup separate from instant-fire attacks.
    let next=(index+1)%cycle.length;
    while(next!==index&&bot.traits.delays?.[next]===0&&
          cycle[next].includes(7)===row.includes(7)&&row.length+cycle[next].length<=available){
      row.push(...cycle[next]);
      next=(next+1)%cycle.length;
    }
    return {index,next,row};
  }
  function planVolley(s,bot,available){
    const choice=volleyRow(bot,available);
    if(!choice)return;
    const {index,next,row}=choice,{cycle}=bot.traits;
    // A five-shot row needs a full fan unless a live allied fan already
    // covers the centre. Only then can a teammate supply just the edges.
    const strict=cycle[index].length===shotLimit;
    const snipers=row.filter(code=>code===7).length;
    const beams=snipers?planShots(s,bot,7,snipers):null;
    const volley={};
    const rounds=strict||!beams?planRounds(s,bot,row,volley):null;
    const invalid=strict&&!volley.extension&&(beams?.length??0)+rounds.length!==shotLimit;
    const time=beams?charge:rounds[Math.floor(rounds.length/2)]?.impact?.time;
    return {index,next,row,rounds,beams,invalid,time,extension:volley.extension};
  }
  // Keep the same aim records as shotTargets, including the final approach
  // of bank shots. Only real releases enter history, never search previews.
  function rememberWall(s,bot,rounds){
    const aim=shotTargets.get(rounds[0]);
    aim.team=bot.team;
    aim.lanes=rounds.map(b=>b.impact);
    aim.end=Math.max(...aim.lanes.map(l=>l.time));
    s.attackHistory.push(aim);
  }
  function repeatsWall(s,bot,plan){
    if(!bot.wallMemory||plan.beams||plan.extension||plan.rounds.length<3||!s.attackHistory.length)return false;
    const target=bot.sighting||bot.target;
    // Compare signed distances from the same target point, so different
    // shooter positions and flight times can still describe the same wall.
    const offset=l=>(l.y-target.y)*l.dx-(l.x-target.x)*l.dy;
    for(const aim of s.attackHistory){
      if(plan.pin&&plan.corner===aim.corner&&plan.renew)continue;
      if(aim.team!==bot.team||aim.target!==bot.target||aim.deaths!==bot.target.deaths||
         s.tick>=aim.end+bot.wallMemory)continue;
      if(aim.base&&s.tick<aim.end){
        // A partially destroyed fan with surviving shots on both sides
        // of a missing lane has a real opening. Allow a replacement.
        const live=s.shots.filter(b=>shotTargets.get(b)===aim).map(b=>aim.lanes.indexOf(b.impact));
        if(live.length&&Math.max(...live)-Math.min(...live)+1>live.length)continue;
      }
      const unused=aim.lanes.slice();
      let matches=0;
      for(const {impact} of plan.rounds){
        let best=-1,error=impact.reach;
        for(let i=0;i<unused.length;i++){
          const lane=unused[i];
          if(lane.dx*impact.dx+lane.dy*impact.dy<.9)continue;
          const gap=Math.abs(offset(lane)-offset(impact));
          if(gap<=error){error=gap;best=i}
        }
        if(best<0)continue;
        unused.splice(best,1);
        if(++matches>=3)return true;
      }
    }
    return false;
  }
  function release(s,bot,plan,approved=false){
    if(!plan)return;
    bot.syncUntil=null;
    const {index,next,row,rounds,beams,invalid}=plan;
    if(invalid){
      bot.orbit=true;
      observe(s,bot,true);
      return;
    }
    if(!approved&&repeatsWall(s,bot,plan)){
      bot.searchAfter=s.tick+4;
      return;
    }
    bot.weaponIndex=next;
    if(beams){
      bot.orbit=false;
      const {dir}=beams[Math.floor(beams.length/2)];
      bot.angleRaw=Math.atan2(dir.y,dir.x)*90/Math.PI;
      bot.lock={origin:{x:bot.x,y:bot.y},index,row,beams,rounds,time:charge};
      // Sample movement during the charge for any accompanying projectiles.
      const point=bot.sighting||bot.target;
      bot.sample={x:point.x,y:point.y,ticks:0};
    }else{
      bot.orbit=!fireRounds(s,bot,rounds,plan.extension);
      if(plan.pin){
        const {corner,arrival,interval,coverage,slotTicks}=plan;
        const aim=shotTargets.get(rounds[0]);
        aim.corner=corner;
        // A teammate taking over from a different origin has not swept
        // that whole angle. Measure its own movement since this launch.
        const pushers=s.bots.filter(b=>b.team===bot.team&&b.planner.cornerPush&&!b.respawnTicks)
          .map(b=>({bot:b,x:b.x,y:b.y,life:b.deaths,reset:b.pushReset}));
        s.cornerHistory.push({corner,arrival,interval,coverage,slotTicks,source:bot,team:bot.team,
          pushers,tangent:plan.tangent,line:plan.line,enter:plan.enter,leave:plan.leave,
          anchor:plan.side<0?rounds.at(-1):rounds[0]});
      }
      if(rounds.length>=3&&!plan.extension&&s.timers.coordination[bot.team]!=='independent')
        rememberWall(s,bot,rounds);
      if(!bot.orbit)startRhythm(s,bot);
      observe(s,bot,bot.orbit);
    }
  }
  function alliedLanes(s,bot){
    const lanes=[];
    for(const shot of s.shots){
      if(shot.source===bot||shot.source.team!==bot.team||!shot.impact)continue;
      const aim=shotTargets.get(shot);
      if(aim?.target!==bot.target||aim.deaths!==bot.target.deaths)continue;
      const {x,y,dx,dy}=shot.impact;
      const time=shot.impact.time-s.tick;
      const target=bot.sighting||bot.target;
      const miss=Math.abs((target.x-x)*dy-(target.y-y)*dx);
      if(time>0&&miss<shot.impact.reach+time*tankStep*(Math.abs(dx)+Math.abs(dy)))
        lanes.push({...shot.impact,time});
    }
    for(const ally of s.bots){
      if(ally===bot||ally.team!==bot.team||ally.target!==bot.target||!ally.lock?.time)continue;
      for(const beam of ally.lock.beams)if(beam.impact)lanes.push({...beam.impact,time:ally.lock.time});
    }
    return lanes;
  }
  // A rotating tangent uncovers space behind the corner. Charge the
  // fraction of a collision band swept there against the normal interval.
  // Only the opening direction matters. Closing straight along the ray
  // already compresses arrivals and needs no additional ammunition.
  function cornerSweep(bot,last,tangent,side,depth,reach,origin){
    if(!bot.planner.cornerPush||bot.dodging||depth<=0||!last.tangent)return 0;
    const from=last.pushers.find(p=>p.bot===bot&&p.life===bot.deaths&&p.reset===bot.pushReset);
    if(!from)return 0;
    const {x,y,dx,dy}=tangent;
    const u=x-from.x,v=y-from.y,d=Math.hypot(u,v);
    if(!d||Math.max(Math.abs(origin.x-from.x),Math.abs(origin.y-from.y))<1e-6)return 0;
    // Project onto the old ray's normal. Cap by both the actual change
    // of lane and the pusher's own turn, even across a shooter handoff.
    const turn=(a,b)=>side*(b*dx-a*dy);
    const swept=Math.min(turn(last.tangent.dx,last.tangent.dy),turn(u/d,v/d));
    if(swept<=1e-8)return 0;
    const width=(reach+last.anchor.impact.reach)*(Math.abs(dx)+Math.abs(dy));
    return Math.min(1,depth*swept/width);
  }
  // Intersect the actual muzzle ray with the square collision band at
  // the expanded corner. X-before-Y clipping can turn the chosen shot
  // away from the geometric tangent and make this interval asymmetric.
  function passage(shot,corner,tick,speed,reach,peeks){
    const {dx,dy}=shot;
    const x=corner.x-shot.x,y=corner.y-shot.y;
    const arrival=tick+(x*dx+y*dy)/speed;
    let enter=tick,leave=tick+(shot.cornerBounce??Infinity);
    for(const [offset,v] of [[x,dx*speed],[y,dy*speed]]){
      if(Math.abs(v)<1e-10){
        if(Math.abs(offset)>=reach)return;
        continue;
      }
      const centre=tick+offset/v,half=reach/Math.abs(v);
      enter=Math.max(enter,centre-half);
      leave=Math.min(leave,centre+half);
    }
    // New bullets first collide on the following tick. Edge contact
    // alone is not a hit in the live simulation.
    if(Math.floor(enter+1e-8)+1>=leave-1e-8)return;
    const base=escapeSearch.denialTicks(dx,dy,speed,tankStep,2*reach,peeks);
    const coverage=peeks?leave-enter-1e-8:base;
    const line={x:shot.x,y:shot.y,vx:dx*speed,vy:dy*speed,tick,reach};
    return {arrival,enter,leave,coverage,line,interval:Math.min(base,Math.floor(coverage))};
  }
  // Anchor the inside lane on a visible silhouette, with the remaining
  // rounds fanning away from cover. The target itself may be hidden.
  function cornerPlans(s,bot,plan){
    bot.cornerRetry=null;
    const {row,index,next}=plan,code=row[0],p=bot.planner;
    if(!p.containment||!speeds[code]||!row.every(c=>c===code))return [];
    const target=bot.sighting||bot.target,x=target.x-bot.x,y=target.y-bot.y;
    const d=Math.hypot(x,y),limit=(bot.traits.maxAttackDistance??Infinity)*100;
    const r=radius(code),speed=speeds[code]/120,reach=halfTank+r;
    if(!d||d>limit+1e-7)return [];
    const allies=s.tanks.filter(t=>t.team===bot.team&&!t.respawnTicks);
    // The same projectile guards a physical exit against every enemy.
    const history=s.cornerHistory.filter(entry=>entry.team===bot.team);
    const candidates=[];
    for(const {x:cx,y:cy,sx,sy} of corners){
      const u=cx+sx*r-bot.x,v=cy+sy*r-bot.y;
      if(u*sx*v*sy>=0)continue;
      const distance=Math.hypot(u,v),dx=u/distance,dy=v/distance;
      const along=x*dx+y*dy,across=x*dy-y*dx;
      const side=Math.sign(dx*sy-dy*sx);
      const corner=cx+'/'+cy+'/'+side;
      // Prefer nearby exits. A corner beyond the enemy's possible
      // movement cannot pin it, even if the ray passes near its centre.
      const time=Math.ceil((along-20)/speed);
      if(time<1||time>720||time<target.shield||distance>limit||
         Math.max(Math.abs(cx-target.x),Math.abs(cy-target.y))>halfTank+time*tankStep||
         Math.abs(across)>reach+time*tankStep*(Math.abs(dx)+Math.abs(dy)))continue;
      const exit={x:bot.x+along*dx-side*dy*halfTank,y:bot.y+along*dy+side*dx*halfTank};
      if(blocked(exit,halfTank)||firstWall(bot,{x:dx,y:dy},r)<distance-1e-6)continue;
      const gain=navigation?.exposureGain(target,exit,allies)??0;
      candidates.push({angle:Math.atan2(v,u),side,distance,gain,corner,
        tangent:{x:cx+sx*r,y:cy+sy*r,dx,dy},depth:along-distance,
        rank:Math.hypot(cx-target.x,cy-target.y)-gain*p.visibility});
    }
    const plans=[];
    for(const {angle,side,distance,gain,corner,tangent,depth} of candidates.sort((a,b)=>a.rank-b.rank)){
      if(!p.denyPeeks&&plans.some(a=>a.side===side))continue;
      function trace(a,origin=bot,range=distance,isAnchor=false){
        const shot=makeShot(origin,code,a),{dx,dy}=shot;
        const depth=(target.x-origin.x)*dx+(target.y-origin.y)*dy,time=Math.ceil((depth-20)/speed);
        if(time<=0||depth>limit||firstWall(origin,{x:dx,y:dy},r)<Math.max(range,depth))return;
        // X moves before Y. Even a geometric tangent can clip the tile.
        const copy={...shot};
        for(let i=0;i<time;i++){
          advanceShot(copy,null);
          if(copy.bounces)return;
        }
        shot.impact={x:copy.x,y:copy.y,dx,dy,time,reach,bank:false};
        // A target on the near side can put the impact plane before
        // the corner. Check the rest of the tangent through its contact.
        if(isAnchor){
          const end=Math.ceil((range-20+Math.SQRT2*reach)/speed);
          for(let i=time+1;i<=end;i++){
            advanceShot(copy,null);
            if(copy.bounces){
              if(i*speed+20<=range)return;
              shot.cornerBounce=i;
              break;
            }
          }
        }
        return shot;
      }
      function anchor(origin,bearing,range){
        let first=trace(bearing+side*1e-7,origin,range,true);
        if(first)return first;
        let lo=0,hi=Math.atan2(speed,range);
        first=trace(bearing+side*hi,origin,range,true);
        if(!first)return;
        for(let i=0;i<12;i++){
          const mid=(lo+hi)/2,shot=trace(bearing+side*mid,origin,range,true);
          if(shot){hi=mid;first=shot}else lo=mid;
        }
        return first;
      }
      // Align actual passage at the corner, not trigger times. Only the
      // tangent round counts, even when the row fans out into five shots.
      const first=anchor(bot,angle,distance);
      const timing=first&&passage(first,tangent,s.tick,speed,reach,p.denyPeeks);
      if(!timing)continue;
      let a=Math.atan2(first.dy,first.dx);
      const {arrival,interval}=timing;
      // A slower upkeep shot can already be airborne while faster shots
      // are still needed in front of it. Launch order isn't arrival order.
      let last,future;
      for(const entry of history){
        if(entry.corner!==corner)continue;
        if(!p.denyPeeks||entry.arrival<=arrival){
          if(!last||entry.arrival>last.arrival)last=entry;
        }else if(!future||entry.arrival<future.arrival)future=entry;
      }
      if(future&&(!last&&future.arrival-arrival<interval/2||
         last&&future.enter<last.leave-1e-8&&future.arrival-last.arrival<=Math.min(last.coverage,future.coverage))){
        bot.cornerRetry=s.tick+1;
        continue;
      }
      let deadline;
      if(last){
        function due(pass,origin,line,beyond){
          const sweep=cornerSweep(bot,last,line,side,beyond,reach,origin);
          const end=last.arrival+Math.min(last.interval,pass.interval)*(1-sweep);
          const deadline=p.denyPeeks?Math.min(end,last.leave+pass.arrival-pass.enter-1e-7):end;
          return {deadline,sweep};
        }
        const current=due(timing,bot,tangent,depth);
        deadline=current.deadline;
        let sweep=current.sweep;
        const remaining=deadline-arrival;
        let wait=remaining>=1-1e-8;
        const motion=bot.cornerStep;
        // A one-tick wait changes flight time, bearing, denial interval
        // and the swept space. Re-trace the next launch before deferring.
        const review=!!motion||Math.abs(timing.line.vx-last.line.vx)>1e-8||
          Math.abs(timing.line.vy-last.line.vy)>1e-8;
        let projectedLine={...timing.line,tick:s.tick+1};
        if(motion&&remaining>=0){
          const origin={x:bot.x+motion.x,y:bot.y+motion.y};
          if(!blocked(origin,halfTank)){
            const u=tangent.x-origin.x,v=tangent.y-origin.y,range=Math.hypot(u,v);
            const projected=range&&anchor(origin,Math.atan2(v,u),range);
            const pass=projected&&passage(projected,tangent,s.tick+1,speed,reach,p.denyPeeks);
            if(pass){
              projectedLine=pass.line;
              const line={...tangent,dx:u/range,dy:v/range};
              const beyond=(target.x-line.x)*line.dx+(target.y-line.y)*line.dy;
              const projectedDue=due(pass,origin,line,beyond);
              sweep=projectedDue.sweep;
              wait=pass.arrival<=projectedDue.deadline+1e-8;
            }else wait=false;
          }
        }
        // Arrival at the tangent alone says nothing about a widening
        // gap behind it. Verify the actual next launch before waiting.
        if(wait&&!escapeSearch.holdsLine(last.line,projectedLine,target,s.tick,tankStep,side,sweep))wait=false;
        if(wait){
          const retry=s.tick+(review?1:Math.max(1,Math.floor(remaining/(1+Math.SQRT2*tankStep/speed))));
          bot.cornerRetry=Math.min(bot.cornerRetry??Infinity,retry);
          continue;
        }
      }
      const rounds=[first];
      while(rounds.length<row.length){
        const last=rounds.at(-1);
        let lo=0,hi=Math.atan2(2*reach,d);
        for(let i=0;i<16;i++){
          const mid=(lo+hi)/2,b=a+side*mid;
          if(rapidSpread.sealedPair(last.dx,last.dy,Math.cos(b),Math.sin(b),speed,tankStep,2*reach-.01,x,y))lo=mid;
          else hi=mid;
        }
        if(lo<1e-6)break;
        a+=side*lo;
        const shot=trace(a);
        if(!shot)break;
        rounds.push(shot);
      }
      if(rounds.length!==row.length)continue;
      if(side<0)rounds.reverse();
      const pin={index,next,row,rounds,side,gain,corner,tangent,pin:true,time:first.impact.time,
        ...timing,renew:!!last,previousArrival:last?.arrival,
        deadline};
      if(!repeatsWall(s,bot,pin))plans.push(pin);
      if(!p.denyPeeks&&plans.length===2)break;
    }
    return plans;
  }
  // Compare complete volleys before committing any of the ready teammates.
  function lane(shot,start=0){
    if(!shot.impact)return;
    return {...shot.impact,code:shot.code,speed:speeds[shot.code]/120,start,
      time:shot.impact.time+start};
  }
  // Estimate the next usable shot, including a whole configured row and
  // any rounds which must finish bouncing before that row fits.
  function readiness(s,tank){
    const human=tank===s.player;
    const row=human?[s.ammo?3:0]:tank.traits.cycle[tank.weaponIndex];
    const code=row.includes(3)?3:row.includes(0)?0:7;
    const locked=tank.lock?.time||0;
    const returns=s.shots.filter(b=>b.source===tank).map(b=>{
      const path=forecast(b);
      return path.points.length+1-path.offset;
    });
    for(const b of tank.lock?.rounds||[])if(locked)returns.push(locked+forecast(b).points.length+1);
    returns.sort((a,b)=>a-b);
    const need=returns.length+row.length-shotLimit;
    const ready=Math.max(0,need>0?returns[need-1]:0,human?s.reload:
      Math.max(tank.wait,(tank.nextVolley||0)-s.tick,locked?locked+cooldown:0));
    return {point:tank,locked,ready,code,warmup:row.includes(7)?charge:0,
      limit:human?Infinity:(tank.traits.maxAttackDistance??Infinity)*100};
  }
  function sightline(from,to,code,limit){
    const x=to.x-from.x,y=to.y-from.y,length=Math.hypot(x,y);
    if(length>limit)return;
    // Segment vs expanded wall, using the two map axes and the line
    // normal. Only visibility matters here, so stop on the first block.
    const r=50+radius(code),band=r*(Math.abs(x)+Math.abs(y));
    const left=Math.min(from.x,to.x)-r,right=Math.max(from.x,to.x)+r;
    const top=Math.min(from.y,to.y)-r,bottom=Math.max(from.y,to.y)+r;
    for(const w of walls){
      if(w.x<left||w.x>right||w.y<top||w.y>bottom)continue;
      if(Math.abs(x*(w.y-from.y)-y*(w.x-from.x))<=band)return;
    }
    const edge=length?(halfTank+radius(code))*length/Math.max(Math.abs(x),Math.abs(y)):0;
    const ticks=code===7?0:Math.max(1,Math.floor((length-edge-20)*120/speeds[code])+1);
    return {length,ticks,bank:false,coverage:1};
  }
  // An optional single-shot row can intercept a valuable transition even
  // when the ordinary intercept follows the opponent in another direction.
  function exitPrefire(bot,start,model,choices){
    const index=bot.weaponIndex,{cycle}=bot.traits,row=cycle[index],code=row[0];
    if(!navigation||!model.tactics||row.length!==1||code===7||choices.some(c=>c.plan.pin))return;
    const speed=speeds[code]/120,reach=halfTank+radius(code);
    const d=Math.hypot(start.x-bot.x,start.y-bot.y);
    const t=Math.ceil((d-20-reach)/speed);
    if(t<1||t>180||d>(bot.traits.maxAttackDistance??Infinity)*100)return;
    const prior=choices.filter(c=>c.plan.rounds?.length===1).map(c=>lane(c.plan.rounds[0]));
    for(const point of model.exitAims(t)){
      const route=sightline(bot,point,code,(bot.traits.maxAttackDistance??Infinity)*100);
      if(!route||route.ticks<start.shield||route.ticks<t||route.ticks>model.horizon)continue;
      const shot=makeShot(bot,code,Math.atan2(point.y-bot.y,point.x-bot.x));
      const copy={...shot};
      let time=0;
      while(time<=route.ticks&&!copy.bounces){
        time++;
        if(advanceShot(copy,point)==='hit')break;
      }
      if(copy.bounces||time>model.horizon||!overlaps(copy,point,reach))continue;
      shot.impact={x:copy.x,y:copy.y,dx:shot.dx,dy:shot.dy,time,reach,bank:false};
      if(prior.some(l=>escapeSearch.overlap(l,lane(shot))))continue;
      return {index,next:(index+1)%cycle.length,row,rounds:[shot],time,exit:true};
    }
  }
  // A forecast is never permission to fire. Rebuild the terminal rays at
  // the current muzzle, then require a fresh no-survivor check below.
  function terminalVolley(s,bot,free){
    const f=bot.finish;
    if(!f||f.at!==s.tick||bot.dodging||bot.weaponIndex!==f.index||free<f.rays.length)return;
    const choice=volleyRow(bot,f.rays.length);
    if(!choice||choice.row.length!==f.rays.length)return;
    const target=bot.sighting||bot.target,limit=(bot.traits.maxAttackDistance??Infinity)*100;
    if(Math.hypot(target.x-bot.x,target.y-bot.y)>limit)return;
    const rounds=[];
    for(const [i,point] of f.rays.entries()){
      const code=choice.row[i],speed=speeds[code]/120;
      const angle=Math.atan2(point.y-bot.y,point.x-bot.x);
      const shot=makeShot(bot,code,angle),copy={...shot};
      const distance=Math.hypot(point.x-bot.x,point.y-bot.y);
      const time=Math.max(1,Math.round((distance-20)/speed));
      if(distance>limit||code!==point.code)return;
      const {axis,plane}=point;
      for(let t=0;t<time;t++){
        const before=copy.bounces;
        if(advanceShot(copy,null)==='spent')return;
        if(copy.bounces!==before&&(!axis||Math.abs(copy[axis]-plane)>speed||
            copy['d'+axis]*shot['d'+axis]>=0))return;
      }
      if(axis&&!copy.bounces)return;
      shot.impact={x:copy.x,y:copy.y,dx:copy.dx,dy:copy.dy,time,reach:halfTank+radius(code),bank:!!axis};
      if(axis)Object.assign(shot.impact,{axis,plane});
      rounds.push(shot);
    }
    return {...choice,rounds,time:rounds[Math.floor(rounds.length/2)].impact.time,terminal:true};
  }
  function buildOptions(s,entries,frame){
    const target=entries[0].bot.target;
    const preview={...s,shots:s.shots.slice()};
    let parent=null;
    const groups=[];
    for(const {bot,available,plan,routes} of entries){
      const choices=[];
      const terminal=terminalVolley(s,bot,available);
      if(terminal)choices.push({plan:terminal});
      if(!plan.invalid&&plan.time)choices.push({plan});
      // Zero-delay rows are optional. Compare every shorter whole-row
      // prefix too, advancing the cycle only by the rows actually used.
      const {cycle}=bot.traits;
      let size=cycle[plan.index].length,next=(plan.index+1)%cycle.length;
      while(size<plan.row.length){
        const prefix=planVolley({...s,support:alliedLanes(s,bot)},bot,size);
        if(prefix.time&&!prefix.invalid)choices.push({plan:prefix});
        size+=cycle[next].length;
        next=(next+1)%cycle.length;
      }
      for(const shots of routes){
        if(shots.length!==plan.row.length)continue;
        if(shots[0].dir)choices.push({plan:{...plan,beams:shots,time:charge,invalid:false}});
        else{
          const rounds=shots.map(shot=>({...makeShot(bot,shot.code,shot.angle),impact:shot.impact}));
          choices.push({plan:{...plan,rounds,time:rounds[Math.floor(rounds.length/2)].impact.time,invalid:false}});
        }
      }
      // Build one additional set of candidates against the tentative direct
      // fans. An edge-only option is valid only with its supporting volley.
      for(let i=choices.length-1;i>=0;i--)
        if(repeatsWall(s,bot,choices[i].plan))choices.splice(i,1);
      let tentative=choices.find(c=>!c.plan.terminal);
      if(parent&&!plan.beams){
        const extra=planVolley({...preview,support:alliedLanes(preview,bot)},bot,available);
        if(extra.time&&!extra.invalid&&!repeatsWall(s,bot,extra)){
          tentative={plan:extra,dependency:extra.extension?parent:null};
          choices.push(tentative);
        }else tentative=null;
      }
      if(tentative&&!tentative.plan.beams&&tentative.plan.rounds.length){
        const copy=tentative.plan.rounds.map(b=>({...b,impact:{...b.impact}}));
        fireRounds(preview,{...bot},copy,tentative.plan.extension);
        if(shotTargets.get(copy[0]).fan)parent=tentative;
      }
      // Each outer ray depends on the inner rays on its own side. Compare
      // shorter extensions as well, without trimming a standalone row.
      for(const choice of choices.slice()){
        const {plan:extra,dependency}=choice;
        if(!extra.extension)continue;
        for(let n=1;n<extra.rounds.length;n++){
          const rounds=extra.rounds.slice(0,n);
          choices.push({dependency,plan:{...extra,rounds,time:rounds[Math.floor(n/2)].impact.time}});
        }
      }
      for(const pin of cornerPlans(s,bot,plan)){
        choices.push({plan:pin});
        // Keep the anchored lane when a flexible burst can save ammo.
        const n=cycle[plan.index].length;
        if(n<pin.rounds.length){
          const rounds=pin.side<0?pin.rounds.slice(-n):pin.rounds.slice(0,n);
          choices.push({plan:{...pin,rounds,row:cycle[plan.index],next:(plan.index+1)%cycle.length}});
        }
      }
      if(!choices.length){
        if(!bot.cornerRetry&&!plan.time)frame.orbit.add(bot);
        continue;
      }
      groups.push({bot,choices});
    }
    if(!groups.length)return [];
    const times=groups.map(g=>Math.min(...g.choices.map(c=>c.plan.time)));
    const live=frame.live;
    const charged=s.bots.filter(b=>b.team!==target.team&&b.lock?.time);
    // A distant optional bank mustn't extend every close-range comparison.
    // Extend the usual 1.5 s if a shooter has only longer approaches.
    const horizon=Math.min(720,Math.max(180,Math.max(...times)+Math.max(...groups.map(g=>g.bot.syncTicks))+12));
    const age=Math.max(0,...live.filter(b=>shotTargets.get(b)?.target===target&&
      shotTargets.get(b).deaths===target.deaths&&b.impact?.time>s.tick).map(b=>s.tick-shotTargets.get(b).tick),
      ...charged.filter(b=>b.target===target).map(b=>charge-b.lock.time));
    const options=[];
    const models=new Map();
    for(const {bot,choices} of groups){
      const start=bot.sighting||target,p=bot.planner;
      const velocity=bot.traits.attackRhythm===0?[0,0]:
        ['x','y'].map(k=>Math.max(-1,Math.min(1,(start[k]-bot.sample[k])/Math.max(1,bot.sample.ticks)/tankStep)));
      const reaction=target===s.player?profiles.delayTicks(p.humanMs):target.reaction;
      const support=alliedLanes(s,bot);
      const react=Math.max(0,reaction-age);
      const key=[start.x,start.y,start.shield,start.lock?.time,react,react?velocity:'',p.positionValue,p.counterValue].join('/');
      if(!models.has(key)){
        const tactics=(p.positionValue||p.counterValue)?pressure({
          start,opponent:readiness(s,target),allies:frame.allies,access:navigation?.access??sightline,
          others:bot.reaction?[]:s.tanks.filter(t=>t.team===target.team&&t!==target&&!t.respawnTicks).map(t=>readiness(s,t)),
          zone:navigation?.region,speeds,charge,position:p.positionValue/100,counter:p.counterValue/100
        }):null;
        const model=escapeSearch.model({start,velocity,reaction:react,horizon,move,step:tankStep,
          forecast,beamGap,walls,width:width*100,height:map.length*100,half:halfTank,tactics});
        for(const b of live)model.live.bullet(b);
        for(const ally of charged){
          for(const beam of ally.lock.beams)model.live.beam(ally.lock.origin,beam,ally.lock.time);
          for(const round of ally.lock.rounds||[])model.live.bullet(round,ally.lock.time);
        }
        models.set(key,model);
      }
      const model=models.get(key);
      const exit=exitPrefire(bot,start,model,choices);
      if(exit)choices.push({plan:exit});
      const candidates=[];
      const remaining=bot.dodging?0:Math.max(0,(bot.syncUntil??s.tick+bot.syncTicks)-s.tick);
      for(const choice of choices){
        const {plan,dependency}=choice;
        const waits=new Set([0]);
        if(remaining&&!plan.extension&&!plan.pin&&!plan.exit&&!plan.terminal){
          const later=[...support.map(a=>a.time),...groups.filter(g=>g.bot!==bot).map(g=>g.choices[0].plan.time)]
            .filter(time=>time>plan.time&&time-plan.time<=remaining);
          if(later.length)waits.add(Math.max(...later)-plan.time);
          if(support.length)waits.add(remaining);
        }
        const rounds=plan.rounds??(plan.row.some(code=>code!==7)?planRounds({...s,support},bot,plan.row):[]);
        // A charged mixed row must release exactly what the team scored.
        if(plan.beams)plan.rounds=rounds;
        for(const delay of waits){
          if(plan.time+delay>horizon)continue;
          const banks=rounds.filter(b=>b.impact.bank).length;
          const cache=new Map();
          function events(view){
            if(!cache.has(view)){
              const hazard=view.hazards();
              for(const b of rounds)hazard.bullet(b,delay+(plan.beams?charge:0));
              for(const line of plan.beams||[])hazard.beam(bot,line,delay+charge);
              cache.set(view,hazard.events);
            }
            return cache.get(view);
          }
          const ammo=rounds.length+(plan.beams?.length||0);
          const risk=plan.beams&&model.tactics?model.tactics.chargeRisk(bot,delay):0;
          const cost=ammo*p.ammo+banks*p.bank+(plan.time+delay)*p.flight/120+100*risk;
          const option={bot,plan,delay,model,events,ammo,cost,requires:dependency?.immediate,
            inventory:frame.inventory.get(bot),target};
          if(plan.terminal&&!model.finishes(option))continue;
          const nextTick=delay+(plan.beams?charge:0)+Math.max(1,Math.ceil(bot.traits.attackRhythm*120));
          const occupied=option.inventory.returns.filter(t=>t>nextTick).length;
          // Marginal increase in squared slot occupancy. Spread equivalent
          // tasks across shooters, allowing for rounds about to expire.
          option.load=ammo*(2*occupied+ammo);
          option.lanes=rounds.map(b=>lane(b,delay+(plan.beams?charge:0))).filter(Boolean);
          if(!plan.extension&&option.lanes.length&&option.lanes.every(l=>
              frame.lanes.some(r=>escapeSearch.overlap(l,r))))continue;
          // Penetrating rounds occupy slots until spent, even after a hit.
          // The forecast omits the last step that removes the projectile.
          if(plan.pin&&p.denyPeeks){
            plan.slotTicks=rounds.reduce((sum,b)=>sum+forecast(b).points.length+1,0);
            // A late, costlier shot should not take over a lane whose
            // current shooter can still make the next renewal.
            if(plan.arrival>plan.deadline+1e-8){
              const last=s.cornerHistory.find(h=>h.corner===plan.corner&&h.arrival===plan.previousArrival&&h.team===bot.team);
              const owner=last?.source;
              if(owner&&owner!==bot&&last.slotTicks<=plan.slotTicks&&owner.target===target&&
                 last.arrival>s.tick&&frame.inventory.get(owner)?.readyIn<=last.interval)continue;
            }
          }
          if(!delay)choice.immediate=option;
          candidates.push(option);
        }
      }
      options.push(candidates);
    }
    return options;
  }
  // Capture every teammate, including bots still reloading. Slot returns
  // use the same full trajectory (including ricochets) as movement forecasts.
  function teamFrame(s,team){
    const live=s.shots.filter(b=>b.source.team===team);
    const inventory=new Map();
    for(const bot of s.bots){
      if(bot.team!==team||bot.respawnTicks)continue;
      const returns=live.filter(b=>b.source===bot).map(b=>{
        const path=forecast(b);
        return path.points.length+1-path.offset;
      }).sort((a,b)=>a-b);
      const free=shotLimit-returns.length;
      const need=bot.traits.cycle[bot.weaponIndex].length-free;
      const readyIn=Math.max(bot.wait,(bot.nextVolley||0)-s.tick,(bot.searchAfter||0)-s.tick,
        bot.lock?.time?bot.lock.time+cooldown:0,need>0?returns[need-1]:0);
      inventory.set(bot,{free,returns,readyIn});
    }
    const lanes=live.filter(b=>b.impact?.time>s.tick).map(b=>lane(b,-s.tick));
    for(const bot of inventory.keys())if(bot.lock?.time){
      for(const b of bot.lock.rounds||[])if(b.impact)lanes.push(lane(b,bot.lock.time));
    }
    const allies=s.tanks.filter(t=>t.team===team&&!t.respawnTicks).map(t=>readiness(s,t));
    return {live,lanes,inventory,allies,proofs:[],orbit:new Set()};
  }
  function commitWall(s,{pending,proof}){
    let fan;
    for(const {bot,plan} of pending){
      plan.extension=fan;
      release(s,bot,plan,true);
      const aim=shotTargets.get(plan.rounds[0]);
      fan??=aim.fan;
      aim.proof=proof;
    }
  }
  const tempoWindow=60;
  // Probe the next actual changes in rapid capacity. This is a reason
  // to wait, never a proof for a future position. Rebuild on launch.
  function wallWait(s,frame,entries){
    const target=entries[0].bot.target,times=new Set(),members=[];
    for(const [bot,inv] of frame.inventory){
      if(bot.target!==target||bot.reaction||bot.dodging||bot.lock?.time||
          !bot.traits.cycle[bot.weaponIndex].every(c=>c===3))continue;
      members.push(bot);
      for(const t of [inv.readyIn,...inv.returns])if(t>0&&t<=tempoWindow)times.add(t);
    }
    if(!times.size||!members.length)return;
    for(const delay of [...times].sort((a,b)=>a-b).slice(0,4)){
      const available=new Map();
      for(const bot of members){
        const inv=frame.inventory.get(bot);
        if(inv.readyIn>delay||delay-inv.readyIn>bot.syncTicks||s.tick+delay>(bot.syncUntil??Infinity))continue;
        available.set(bot,inv.free+inv.returns.filter(t=>t<=delay).length);
      }
      if(!entries.some(e=>available.has(e.bot)))continue;
      const probe={proofs:[],live:[],lanes:[],available};
      if(!guaranteedWall(s,[...available.keys()],probe))continue;
      const needed=probe.proofs[0].pending;
      if(needed.some(({bot})=>entries.some(e=>e.bot===bot)))return delay;
    }
  }
  // Find the earliest legal next row after each possible opening. A round
  // still occupies its slot after an intercept, including its return leg.
  function nextWindow(bot,inv,opening){
    const index=opening?opening.plan.next:bot.weaponIndex;
    const row=bot.traits.cycle[index];
    if(row.includes(7)||bot.lock?.time||bot.dodging)return;
    let delay=inv.readyIn;
    const returns=inv.returns.slice();
    if(opening){
      delay=Math.max(1,attackDelay(bot,index),Math.ceil(bot.traits.attackRhythm*120-1e-9));
      for(const b of opening.plan.rounds)returns.push(forecast(b).points.length+1);
      returns.sort((a,b)=>a-b);
    }
    const need=row.length+returns.length-shotLimit;
    if(need>0)delay=Math.max(delay,returns[need-1]);
    if(!delay||delay>tempoWindow)return;
    return {bot,index,delay,free:shotLimit-returns.filter(t=>t>delay).length};
  }
  // Preview on private projectile copies. Keep the last observed shooter
  // position and let the ordinary aiming solver react to the opening fire.
  function followUps(s,frame,first,{bot,index,delay,free},model,compareBanks=false){
    const seen=bot.sighting||bot.target;
    const sighting={...seen,...model.referenceAt(delay),shield:Math.max(0,seen.shield-delay),
      lock:{time:Math.max(0,(seen.lock?.time||0)-delay)}};
    const sample={x:seen.x,y:seen.y,ticks:delay};
    const shooter={...bot,weaponIndex:index,sighting,sample};
    const preview={...s,shots:[],attackHistory:s.attackHistory.slice(),
      remainingReaction:Math.max(0,model.reaction-delay),
      bots:s.bots.filter(b=>b.lock?.time>delay).map(b=>({...b,lock:{...b.lock,time:b.lock.time-delay}}))};
    for(const o of first){
      const rounds=o.plan.rounds.map(b=>({...b,impact:{...b.impact}}));
      fireRounds(preview,{...o.bot},rounds,o.plan.extension);
      if(rounds.length>=3&&!o.plan.extension)rememberWall(preview,o.bot,rounds);
    }
    const shots=[];
    for(const b of [...frame.live,...preview.shots]){
      const path=forecast(b);
      if(path.offset+delay>path.points.length)continue;
      const copy={...b,source:b.source===bot?shooter:b.source};
      for(let t=0;t<delay;t++)advanceShot(copy,null);
      forecasts.set(copy,{...path,offset:path.offset+delay});
      if(shotTargets.has(b))shotTargets.set(copy,shotTargets.get(b));
      shots.push(copy);
    }
    preview.shots=shots;
    preview.tick+=delay;
    preview.support=alliedLanes(preview,shooter);
    if(compareBanks)preview.routes=[];
    const plan=planVolley(preview,shooter,free);
    const booked=frame.lanes.concat(first.flatMap(o=>o.lanes));
    const plans=[plan];
    for(const route of preview.routes||[]){
      if(route.length!==plan.row.length||!route.every(b=>b.impact?.bank))continue;
      const rounds=route.map(b=>({...makeShot(shooter,b.code,b.angle),impact:b.impact}));
      plans.push({...plan,rounds,time:rounds[Math.floor(rounds.length/2)].impact.time,invalid:false});
    }
    const results=[];
    for(const plan of plans){
      if(!plan?.time||plan.invalid||plan.time+delay>model.horizon||repeatsWall(preview,shooter,plan))continue;
      const rounds=plan.rounds;
      if(!plan.extension&&rounds.length!==plan.row.length)continue;
      const lanes=rounds.map(b=>lane(b,delay));
      if(!plan.extension&&lanes.some(l=>booked.some(r=>escapeSearch.overlap(l,r))))continue;
      const hazard=model.hazards();
      for(const b of rounds)hazard.bullet(b,delay);
      const p=bot.planner;
      results.push({events:hazard.events,time:plan.time+delay,ammo:rounds.length,delay,bot,plan,lanes,
        cost:rounds.length*p.ammo+rounds.filter(b=>b.impact.bank).length*p.bank+(delay+plan.time)*p.flight/120});
    }
    return results;
  }
  // Add legal edge shots alongside the future fan. The search still has
  // to eliminate every predicted route, including backing through a gap.
  function setupEdges(s,frame,finish,options){
    const {bot,plan}=finish,centre=bot.sighting||bot.target;
    // In the reflected view the last leg starts at the mirrored shooter.
    const origin={x:bot.x,y:bot.y};
    const {axis,plane}=plan.rounds[0].impact;
    if(plan.rounds.some(b=>b.impact.axis!==axis||b.impact.plane!==plane))return [];
    if(axis)origin[axis]=2*plane-origin[axis];
    const x=centre.x-origin.x,y=centre.y-origin.y,d=Math.hypot(x,y);
    if(!d||plan.rounds.length<2)return [];
    const offsets=plan.rounds.map(({impact:b})=>d*(x*b.dy-y*b.dx)/(x*b.dx+y*b.dy));
    const edges=[],seen=new Set();
    for(const o of options){
      const source=o.bot;
      if(seen.has(source)||o.ammo!==1||o.plan.row.length!==1||source.dodging)continue;
      seen.add(source);
      const code=o.plan.row[0],p=source.planner;
      for(const sign of [-1,1]){
        const edge=sign<0?Math.min(...offsets):Math.max(...offsets);
        const shift=edge+sign*(halfTank+radius(code))*1.15;
        const point={x:centre.x-y*shift/d,y:centre.y+x*shift/d};
        const dx=centre.x-source.x,dy=centre.y-source.y;
        const u=point.x-source.x,v=point.y-source.y;
        if(dx*u+dy*v<=0)continue;
        const offset=Math.hypot(dx,dy)*(dx*v-dy*u)/(dx*u+dy*v);
        const rounds=planRounds({...s,support:[],wallOffsets:[offset]},source,[code]);
        if(!rounds.length)continue;
        const time=rounds[0].impact.time,lanes=[lane(rounds[0])];
        if(time>o.model.horizon||frame.lanes.some(l=>escapeSearch.overlap(l,lanes[0])))continue;
        const hazard=o.model.hazards();
        hazard.bullet(rounds[0]);
        edges.push({...o,plan:{...o.plan,rounds,time},cost:p.ammo+time*p.flight/120,
          lanes,events:()=>hazard.events});
      }
    }
    return edges;
  }
  function killSequence(s,frame,groups,best,settled){
    if(frame.inventory.size<2||!best.length||best.some(o=>o.plan.pin||o.plan.beams))return;
    const {model,target}=best[0];
    if(settled.size||!best.every(o=>o.target===target&&o.model===model))return;
    const offers=groups.flat().filter(o=>o.model===model&&!o.delay&&!o.requires&&
      !o.plan.pin&&!o.plan.extension&&!o.plan.beams&&!o.plan.terminal&&o.cost<100&&
      o.plan.rounds.length===o.plan.row.length);
    if(!offers.length)return;
    const windows=[];
    for(const [bot,inv] of frame.inventory){
      if(bot.target!==target||bot.lock?.time||bot.dodging||bot.reaction!==best[0].bot.reaction||
        bot.reaction&&!bot.sighting||bot.finish)continue;
      const row=bot.traits.cycle[bot.weaponIndex];
      if(row.includes(7)||!offers.some(o=>o.bot!==bot))continue;
      const earliest=Math.max(0,inv.readyIn);
      if(earliest>tempoWindow)continue;
      const point=bot.sighting||target;
      const flight=Math.ceil((Math.hypot(point.x-bot.x,point.y-bot.y)-20-halfTank-radius(row[0]))*120/speeds[row[0]]);
      const gap=Math.max(...offers.filter(o=>o.bot!==bot&&!o.plan.rounds[0].impact.bank).map(o=>o.plan.time-flight));
      const delay=Math.min(tempoWindow,earliest+bot.syncTicks,Math.max(earliest,gap));
      if(delay<1||delay+flight>180||s.tick+delay>(bot.syncUntil??Infinity))continue;
      const free=inv.free+inv.returns.filter(t=>t<=delay).length;
      const choice=volleyRow(bot,free);
      if(choice)windows.push({bot,delay,index:bot.weaponIndex,free,size:choice.row.length});
    }
    let winner;
    const finishes=[];
    for(const window of windows.sort((a,b)=>b.size-a.size||a.delay-b.delay).slice(0,2)){
      finishes.push(...followUps(s,frame,[],window,model,true));
    }
    for(const finish of finishes){
      if(finish.cost>=100||finish.plan.extension)continue;
      const options=offers.filter(o=>o.bot!==finish.bot);
      const end=Math.min(model.horizon,180,Math.ceil(finish.time*1.55)+5);
      if(finish.time>end||!options.length)continue;
      const openers=escapeSearch.setup(model,finish,[...options,...setupEdges(s,frame,finish,options)],end);
      if(!openers)continue;
      if(best.every(o=>!o.delay)&&!model.simulate(best.map(o=>o.events(model)),null,end,[])[end])return best;
      const ammo=openers.reduce((n,o)=>n+o.ammo,finish.ammo);
      const cost=openers.reduce((n,o)=>n+o.cost,finish.cost);
      if(!winner||ammo<winner.ammo||ammo===winner.ammo&&cost<winner.cost)
        winner={openers,finish,ammo,cost};
    }
    if(!winner)return;
    const {openers,finish}=winner;
    const {bot,delay,plan}=finish;
    bot.finish={at:s.tick+delay,target,deaths:target.deaths,index:plan.index,team:bot.team,
      rays:plan.rounds.map(b=>{
        const {x,y,axis,plane,time}=b.impact;
        if(!axis)return {code:b.code,x,y};
        // Unfold the sampled trajectory, retaining the collision tick's
        // rolled-back step. A stationary shooter recovers the original aim.
        const ray={code:b.code,x,y,axis,plane};
        ray[axis]=b[axis]+time*speeds[b.code]/120*b['d'+axis];
        return ray;
      }),
      setup:openers.flatMap(o=>o.plan.rounds)};
    if(metrics)metrics.tempo='Kill sequence · '+(winner.ammo-finish.ammo)+' now · '+bot.name+' +'+finish.ammo+' in '+delay+' ticks';
    return openers;
  }
  function tempoChoice(s,frame,frontier,settled){
    const best=frontier[0].choices;
    if(!best.length||settled.size||frontier.length<3)return best;
    const {model,target}=best[0];
    // Compare like-for-like observations. Leave denial deadlines, sniper
    // commitments and synchronized multi-target plans to the joint search.
    const compatible=o=>o.model===model&&o.target===target&&!o.delay&&!o.plan.pin&&!o.plan.beams;
    if(!best.every(compatible))return best;
    const candidates=frontier.filter(f=>f.choices.length&&f.choices.every(compatible)).slice(0,3);
    if(candidates.length<2)return best;
    const sequences=[];
    let start=Infinity,end=0,extended=false;
    for(const {choices} of candidates){
      const first={choices,events:choices.map(o=>o.events(model)),
        cost:choices.reduce((n,o)=>n+o.cost,0)};
      sequences.push(first);
      for(const o of choices){
        start=Math.min(start,o.plan.time);
        end=Math.max(end,o.plan.time);
      }
      const windows=[];
      for(const [bot,inv] of frame.inventory){
        if(bot.target!==target||bot.reaction!==best[0].bot.reaction||bot.reaction&&!bot.sighting)continue;
        const opening=choices.find(o=>o.bot===bot);
        const window=nextWindow(bot,inv,opening);
        if(window)windows.push(window);
      }
      for(const window of windows.sort((a,b)=>a.delay-b.delay||a.bot.index-b.bot.index).slice(0,2)){
        const [next]=followUps(s,frame,choices,window,model);
        if(!next)continue;
        sequences.push({choices,events:[...first.events,next.events],cost:first.cost+next.cost,next});
        end=Math.max(end,next.time);
        extended=true;
      }
    }
    if(!extended&&(!navigation||!model.tactics))return best;
    // Use common checkpoints so early control and persistent containment
    // both matter. Count each survivor once across the complete sequence.
    end=Math.min(model.horizon,end+12);
    const measure=new Uint8Array(end+1);
    const spacing=Math.max(12,Math.ceil((end-start)/6));
    for(let t=start;t<end;t+=spacing)measure[t]=1;
    measure[end]=1;
    const base=model.assess([],end,measure);
    if(!base.area[end])return best;
    let winner,high=-Infinity;
    for(const seq of sequences){
      const left=model.assess(seq.events,end,measure);
      let gain=0,n=0;
      let earliest=Infinity;
      for(let t=start;t<=end;t++)if(measure[t]){
        gain+=model.reduction(base,left,t);
        earliest=Math.min(earliest,left.samples[t]?.first??Infinity);
        n++;
      }
      const score=(left.area[end]?0:100)+100*gain/n-seq.cost;
      seq.outcome=left.samples[end]&&{...left.samples[end],first:earliest};
      if(score>high){high=score;winner=seq}
    }
    if(metrics){
      const {next,choices}=winner;
      const ammo=choices.reduce((n,o)=>n+o.ammo,0);
      metrics.tempo=(choices[0].bot.team==='b'?'Blue':'Red')+' · '+ammo+' now'+
        (next?' · '+next.bot.name+' +'+next.ammo+' in '+next.delay+' ticks':' · hold');
      if(choices.some(o=>o.plan.exit))metrics.tempo+=' · exit prefire';
      if(winner.outcome){
        const {exits,first}=winner.outcome;
        if(navigation)metrics.tempo+=' · '+base.samples[end].exits+' → '+exits+' exit regions';
        if(model.tactics.counter)metrics.tempo+=' · '+(Number.isFinite(first)?'possible return ~'+first+'t':'no sampled return');
      }
    }
    return winner.choices;
  }
  function planTeam(s,team,ready,beamHits){
    const frame=teamFrame(s,team);
    const reserved=new Set();
    for(const bot of frame.inventory.keys()){
      const f=bot.finish;
      if(!f)continue;
      const seen=bot.sighting||bot.target;
      if(f.at<s.tick||f.team!==team||bot.target!==f.target||f.target.deaths!==f.deaths||
          !seen||Math.hypot(seen.x-bot.x,seen.y-bot.y)>(bot.traits.maxAttackDistance??Infinity)*100||
          bot.dodging||f.setup.some(b=>!s.shots.includes(b)))bot.finish=null;
      else if(s.tick<f.at)reserved.add(f.target);
    }
    const byTarget=new Map(),eligible=[];
    for(const bot of ready){
      if(beamHits.has(bot.target)||reserved.has(bot.target))continue;
      const available=frame.inventory.get(bot).free;
      const choice=volleyRow(bot,available);
      if(!choice)continue;
      const target=bot.target;
      if(!byTarget.has(target))byTarget.set(target,[]);
      byTarget.get(target).push({bot,available,size:choice.row.length,
        distance:Math.hypot(bot.x-target.x,bot.y-target.y)});
    }
    const batches=[],waits=new Map();
    for(const [target,entries] of byTarget){
      // A preview's parent must precede its edges, independent of roster order.
      entries.sort((a,b)=>b.size-a.size||a.distance-b.distance||
        a.bot.x-b.bot.x||a.bot.y-b.bot.y||a.bot.index-b.bot.index);
      const proofs=new Map();
      let incoming=false;
      for(const shot of frame.live){
        const aim=shotTargets.get(shot);
        if(aim?.target!==target||aim.deaths!==target.deaths)continue;
        if(shot.impact?.time>=s.tick)incoming=true;
        if(aim.proof?.until>=s.tick)proofs.set(aim.proof,(proofs.get(aim.proof)||0)+1);
      }
      if([...proofs].some(([proof,n])=>n===proof.count))continue;
      if(!incoming&&guaranteedWall(s,entries.map(e=>e.bot),frame))continue;
      if(!incoming){
        const delay=wallWait(s,frame,entries);
        if(delay)waits.set(target,delay);
      }
      batches.push(entries);
    }
    const groups=[];
    for(const entries of batches){
      for(const entry of entries){
        const {bot,available}=entry;
        const row=bot.traits.cycle[bot.weaponIndex];
        const routes=row.every(c=>c===row[0])?[]:null;
        entry.plan=planVolley({...s,support:alliedLanes(s,bot),routes,flanks:entries.length>1},bot,available);
        entry.routes=routes||[];
        eligible.push(bot);
      }
      groups.push(...buildOptions(s,entries,frame));
    }
    const selected=escapeSearch.choose(groups,(frontier,settled)=>{
      const best=frontier[0].choices;
      for(const [target,delay] of waits){
        const unavailable=eligible.some(bot=>bot.target===target&&
          (bot.dodging||bot.syncTicks<delay||(bot.syncUntil??Infinity)<s.tick+delay));
        if(unavailable||settled.has(target)||best.some(o=>o.target===target&&
            (o.plan.pin||o.plan.beams)))waits.delete(target);
      }
      return waits.size?best:killSequence(s,frame,groups,best,settled)??tempoChoice(s,frame,frontier,settled);
    });
    const actions=new Map(selected.map(o=>[o.bot,o]));
    // No individual firing decision after this point. Dependencies and
    // overlapping lanes have already been checked against the same snapshot.
    for(const wall of frame.proofs)commitWall(s,wall);
    for(const bot of eligible){
      const action=actions.get(bot);
      if(bot.finish?.at>s.tick)continue;
      if(bot.finish){
        if(metrics)metrics.tempo=action?.plan.terminal?'Kill sequence · finish confirmed':'Kill sequence · replanned';
        bot.finish=null;
      }
      if(waits.has(bot.target)){
        if(metrics)metrics.tempo=(team==='b'?'Blue':'Red')+' · wall in '+waits.get(bot.target)+' ticks';
        bot.syncUntil??=s.tick+bot.syncTicks;
        bot.searchAfter=s.tick+Math.min(waits.get(bot.target),4);
      }else if(!action){
        if(frame.orbit.has(bot)){bot.orbit=true;observe(s,bot,true)}
        bot.searchAfter=Math.min(bot.cornerRetry??Infinity,s.tick+4);
      }else if(action.delay){
        bot.syncUntil??=s.tick+bot.syncTicks;
        bot.searchAfter=s.tick+Math.min(action.delay,4);
      }else{
        if(action.requires)action.plan.extension=shotTargets.get(action.requires.plan.rounds[0]).fan;
        release(s,bot,action.plan,true);
      }
    }
  }
  // Build one direct wall before scoring individual attacks. Search outward
  // from the centre and only consume a teammate's edge shots when the
  // complete set eliminates every first-frame keyboard escape.
  function guaranteedWall(s,ready,frame){
    const members=[];
    for(const bot of ready){
      if(bot.reaction)continue; // A stale observation isn't a launch position.
      const choice=volleyRow(bot,frame?.available?.get(bot)??freeShots(s,bot));
      if(!choice||!choice.row.every(c=>c===3))continue;
      const x=bot.target.x-bot.x,y=bot.target.y-bot.y,d=Math.hypot(x,y);
      if(!d||d>(bot.traits.maxAttackDistance??Infinity)*100+1e-7||obstructed(bot,bot.target,x,y))continue;
      members.push({bot,choice,d,angle:Math.atan2(y,x)});
    }
    members.sort((a,b)=>b.choice.row.length-a.choice.row.length||a.d-b.d);
    if(!members.length)return false;
    const {bot:leader,d,angle}=members[0],target=leader.target;
    const team=members.filter(m=>Math.cos(m.angle-angle)>.9);
    const capacity=Math.min(80,team.reduce((n,m)=>n+m.choice.row.length,0));
    if(capacity<5||d>capacity*72)return false;
    const coordinated=s.timers.coordination[leader.team]!=='independent';
    if(metrics)metrics.lookups++;
    const wall=rapidSpread.lookup(angle,d,target!==s.player);
    if(!wall||wall.angles.length>capacity)return false;
    // The lookup assumes simultaneous fire from one origin. Recheck the
    // actual trajectories only if the geometry or protection differs.
    const retreat=Math.max(0,d-20)*tankStep/(speeds[3]/120-tankStep);
    const cos=Math.cos(angle),sin=Math.sin(angle);
    function localOffset(member,offset){
      if(member===team[0])return offset;
      const x=target.x-member.bot.x+cos*retreat-sin*offset*(1+retreat/d);
      const y=target.y-member.bot.y+sin*retreat+cos*offset*(1+retreat/d);
      const a=member.angle;
      return member.d*(y*Math.cos(a)-x*Math.sin(a))/(x*Math.cos(a)+y*Math.sin(a));
    }
    function attempt({angles,tick}){
      if(angles.length>capacity)return false;
      const pending=[],shots=[];
      const core=team[0].choice.row.length;
      const order=angles.map(a=>d*Math.tan(a)).sort((a,b)=>Math.abs(a)-Math.abs(b));
      const first=order.splice(0,core).sort((a,b)=>a-b);
      let recheck=target.shield>1;
      for(const member of team){
        const {bot,choice}=member;
        const wallOffsets=pending.length?order.splice(0,choice.row.length):first;
        if(!wallOffsets.length)break;
        const n=wallOffsets.length;
        let row=choice;
        if(n<choice.row.length){
          // Only an existing full core permits a partial five-shot edge row.
          if(bot.traits.cycle[choice.index].length!==shotLimit){
            row=volleyRow(bot,n);
            if(row?.row.length!==n)return false;
          }else if(core!==shotLimit)return false;
        }
        const same=bot.x===leader.x&&bot.y===leader.y;
        const local=same?wallOffsets:wallOffsets.map(offset=>localOffset(member,offset));
        const rounds=planRounds({...s,support:[],wallOffsets:local},bot,Array(n).fill(3));
        if(rounds.length!==n)return false;
        const plan={...row,rounds};
        if(coordinated&&repeatsWall(s,bot,plan))return false;
        pending.push({bot,plan});
        shots.push(...rounds);
        if(!same)recheck=true;
      }
      if(order.length)return false;
      // Expand by one step to include the intermediate X-only collision
      // check. Nothing along a clear ray can change before the proof tick.
      const speed=speeds[3]/120;
      if(recheck||shots.some(b=>firstWall(leader,{x:b.dx,y:b.dy},radius(3)+speed)<=20+tick*speed)){
        const paths=shots.map(shot=>{
          const path=forecast(shot);
          return target===s.player?path:{...path,reach:path.reach-tankStep/2};
        });
        tick=Math.ceil((d+30)/(speed-Math.SQRT2*tankStep));
        if(metrics)metrics.checks++;
        if(!rapidSpread.guarantees(target,paths,tankStep,tick))return false;
      }
      const proof={count:shots.length,until:s.tick+tick};
      if(frame){
        frame.proofs.push({pending,proof});
        frame.live.push(...shots);
        for(const b of shots)if(b.impact)frame.lanes.push(lane(b));
        return true;
      }
      commitWall(s,{pending,proof});
      return true;
    }
    if(attempt(wall))return true;
    // A teammate standing off the original axis may need the wider
    // distance/bearing cell instead of its exact-axis special case.
    if(metrics)metrics.lookups++;
    const backup=rapidSpread.lookup(angle,d,target!==s.player,true);
    return !!backup&&backup.angles.length!==wall.angles.length&&attempt(backup);
  }
  function coordinate(s,ready,beamHits){
    for(const team of ['b','r']){
      if(s.timers.coordination[team]!=='advanced')continue;
      const members=ready.filter(b=>b.team===team);
      if(members.length)planTeam(s,team,members,beamHits);
    }
    // Stage without changing ammo, cooldowns or sniper locks. Longer flights
    // launch first so faster teammates can use the actual selected routes.
    const plans=[],groups=new Map();
    for(const bot of ready){
      if(s.timers.coordination[bot.team]==='advanced')continue;
      if(!groups.has(bot.target))groups.set(bot.target,[]);
      groups.get(bot.target).push(bot);
    }
    for(const [target,bots] of groups){
      const proofs=new Map();
      let incoming=false;
      for(const b of s.shots){
        const aim=shotTargets.get(b);
        if(aim?.target!==target||aim.deaths!==target.deaths||b.source.team===target.team)continue;
        if(b.impact?.time>=s.tick)incoming=true;
        const proof=aim.proof;
        if(proof&&s.tick<=proof.until)proofs.set(proof,(proofs.get(proof)||0)+1);
      }
      if([...proofs].some(([proof,n])=>n===proof.count)){
        groups.delete(target);
        continue;
      }
      if(incoming)continue;
      if(guaranteedWall(s,bots))groups.delete(target);
    }
    for(const bot of ready){
      if(!groups.has(bot.target))continue;
      const available=freeShots(s,bot);
      if(available<bot.traits.cycle[bot.weaponIndex].length)continue;
      const support=alliedLanes(s,bot);
      const plan=planVolley({...s,support},bot,available);
      plans.push({bot,available,plan,support});
    }
    plans.sort((a,b)=>(b.plan.time||0)-(a.plan.time||0));
    const launched=new Set();
    for(const entry of plans){
      const {bot,available}=entry;
      let {plan,support}=entry;
      if(launched.has(bot.target)){
        support=alliedLanes(s,bot);
        plan=planVolley({...s,support},bot,available);
      }
      if(plan.extension){
        if(!plan.rounds.length)continue;
        launched.add(bot.target);
      }else if(!plan.invalid&&plan.time){
        const wait=support.some(ally=>ally.time>plan.time&&ally.time-plan.time<=bot.syncTicks);
        // A narrow corridor or a full five-shot fan can leave no useful
        // side lane. Stagger a duplicate burst instead of stacking it.
        const duplicate=support.length&&(plan.beams||plan.rounds).every(({impact})=>
          support.some(ally=>Math.abs(impact.time-ally.time)<12&&
            Math.abs(impact.dx*ally.dy-impact.dy*ally.dx)<.05&&
            Math.abs((impact.x-ally.x)*ally.dy-(impact.y-ally.y)*ally.dx)<12));
        if((wait||duplicate)&&!bot.dodging){
          bot.syncUntil??=s.tick+bot.syncTicks;
          if(s.tick<bot.syncUntil)continue;
        }
        launched.add(bot.target);
      }
      release(s,bot,plan);
    }
  }
  function attack(s,bot,beamHits,ready){
    const {target,lock}=bot;
    const previous=bot.sighting;
    // Delay observations, not the weapon clock or a committed sniper charge.
    if(bot.reaction&&target&&!target.respawnTicks){
      const {x,y,team,shield,traits,dodging,dodgeDirection}=target;
      bot.history.push({x,y,team,shield,traits,dodging,dodgeDirection,lock:{time:target.lock?.time}});
      if(bot.history.length>bot.reaction)bot.sighting=bot.history.shift();
    }
    const player=bot.reaction?bot.sighting:target;
    if(lock?.time){
      bot.sample.ticks++;
      if(--lock.time===0){
        // Only walls stop a beam. Count each tank once across overlapping beams.
        const hits=new Set();
        lock.beams=lock.beams.filter(b=>{
          let contact=false;
          for(const target of s.tanks){
            if(target.team===bot.team||target.respawnTicks)continue;
            if(ray(lock.origin,b.dir,target,halfTank+beam)>b.distance)continue;
            hits.add(target);
            contact=true;
          }
          return contact;
        });
        // Instant rounds accompanying a charged beam still use the live
        // team lanes at release. The committed beam itself never changes.
        let rounds=lock.rounds;
        if(!rounds&&s.timers.coordination[bot.team]!=='advanced'&&player&&target&&!target.respawnTicks){
          const context=s.timers.coordination[bot.team]==='independent'?s:{...s,support:alliedLanes(s,bot)};
          rounds=planRounds(context,bot,lock.row);
        }
        const fired=fireRounds(s,bot,rounds??[]);
        bot.orbit=!fired&&!lock.beams.length;
        for(const target of hits)if(!target.shield)beamHits.set(target,bot);
        observe(s,bot);
        startRhythm(s,bot);
        bot.wait=Math.max(bot.wait,cooldown);
        lock.age=0;
      }
      return;
    }
    if(lock&&++lock.age>=30)bot.lock=null;
    if(!target||target.respawnTicks)return;
    if(bot.wait>0)bot.wait--;
    if(!player)return;
    if(bot.reaction&&!bot.sample.ticks){
      const origin=bot.traits.attackRhythm===1/120&&previous?previous:player;
      Object.assign(bot.sample,{x:origin.x,y:origin.y});
    }
    bot.sample.ticks++;
    bot.angleRaw=Math.atan2(player.y-bot.y,player.x-bot.x)*90/Math.PI;
    // Reserve the entire volley before charging. No other bot attack can start
    // during a charge, and a beam only deals damage on its firing tick.
    // Finish stepping out of the firing lane before committing to a charge.
    if(bot.dodging&&bot.traits.cycle[bot.weaponIndex].includes(7))return;
    if(bot.wait||s.tick<(bot.nextVolley??0)||s.tick<(bot.searchAfter??0))return;
    if(s.timers.coordination[bot.team]==='independent'){
      if(guaranteedWall(s,[bot]))return;
      release(s,bot,planVolley(s,bot,freeShots(s,bot)));
    }else ready.push(bot);
  }
  function advanceShots(s){
    let hits;
    for(let i=s.shots.length-1;i>=0;i--){
      const shot=s.shots[i];
      if(advanceShot(shot,null)==='spent'){s.shots.splice(i,1);continue}
      const path=forecasts.get(shot);
      if(path)path.offset++;
      const reach=halfTank+radius(shot.code);
      for(const target of s.tanks){
        if(target.team===shot.source.team||target.respawnTicks||!overlaps(shot,target,reach)){
          shot.contacts?.delete(target);
          continue;
        }
        if(target.shield||shot.contacts?.has(target))continue;
        // Record every round in the contact, even when another shooter
        // gets the kill. Instant respawns can still be inside the volley.
        (shot.contacts??=new Set()).add(target);
        hits??=new Map();
        if(!hits.has(target))hits.set(target,shot);
      }
    }
    if(hits)for(const [target,shot] of hits)kill(s,target,shot.source,shot.code);
  }
  function controlPlayer(s,input){
    const p=s.player;
    // Normal-speed replays move 8 units per active axis every ~32.5 ms.
    move(p,input.x*tankStep,input.y*tankStep);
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
    if(metrics)metrics.ticks++;
    s.tick++;
    if(s.cornerHistory.length)s.cornerHistory=s.cornerHistory.filter(a=>a.arrival+a.coverage>=s.tick&&
      (s.tick>=a.arrival||s.shots.includes(a.anchor)&&!a.anchor.bounces&&a.source.team===a.team));
    if(s.attackHistory.length){
      const memory=profiles.delayTicks(profiles.fields.wallMemoryMs[2]);
      s.attackHistory=s.attackHistory.filter(a=>a.end+memory>s.tick&&a.deaths===a.target.deaths&&s.tanks.includes(a.target));
    }
    const duel=s.player&&s.tanks.length===2;
    const paused=duel&&s.tanks.some(t=>t.respawnTicks);
    for(const tank of s.tanks){
      if(tank.respawnTicks)revive(s,tank);
      else if(tank.shield)tank.shield--;
    }
    // During a duel respawn, let the survivor evade shots already in flight.
    // New attacks and pursuit still wait for the next life.
    if(paused&&!s.shots.length)return;
    if(!paused&&(s.tick%syncWindow===1||s.bots.some(b=>!b.respawnTicks&&(b.focus?.respawnTicks||
        !b.focus&&s.timers.coordination[b.team]==='advanced'))))updateFocus(s);
    for(const bot of s.bots){
      if(paused||bot.respawnTicks||bot.lock?.time)continue;
      if(!bot.target||bot.target.respawnTicks){
        bot.route=null;
        observe(s,bot);
      }
      if(bot.traits.attackRhythm===1/120)bot.sample.ticks=0;
      if(!bot.reaction&&bot.target&&!bot.sample.ticks){
        bot.sample.x=bot.target.x;
        bot.sample.y=bot.target.y;
      }
    }
    if(s.player&&!s.player.respawnTicks){
      if(s.pingTicks){
        // The renderer reuses its input object across simulation steps.
        s.inputs.push({...input,aim:input.aim&&{...input.aim}});
        input=s.inputs.length>s.pingTicks?s.inputs.shift():{x:0,y:0,aimAngle:s.player.angleRaw*Math.PI/90};
      }
      if(!paused)controlPlayer(s,input);
      else if(s.shots.some(shot=>shot.source.team!==s.player.team))
        move(s.player,input.x*tankStep,input.y*tankStep);
    }
    const moveStart=metrics&&performance.now();
    const threats={b:[],r:[]},beams={b:[],r:[]},mobile=new Map();
    if(s.bots.some(bot=>bot.traits.dodge)){
      for(const shot of s.shots)threats[shot.source.team==='b'?'r':'b'].push({...forecast(shot)});
      for(const bot of s.bots)if(bot.lock?.time)addBeams(beams,bot,bot.lock.time-1);
    }
    for(const bot of s.bots){
      if(bot.respawnTicks)continue;
      const start={x:bot.x,y:bot.y};
      if(!paused&&bot.target)pursue(bot,s.tick);
      // A charging sniper is committed to its origin and aim until it fires.
      const free=bot.traits.dodge&&!bot.lock?.time;
      if(free&&!bot.reaction)mobile.set(bot,start);
      // Use current trajectories once the shot or warmup is old enough.
      const paths=bot.reaction?threats[bot.team].filter(p=>p.offset>=bot.reaction):threats[bot.team];
      const lines=bot.reaction?beams[bot.team].filter(b=>charge-b.tick>=bot.reaction):beams[bot.team];
      bot.dodging=free&&(paths.length>0||lines.length>0)&&dodge(bot,start,paths,lines);
      if(s.timers.coordination[bot.team]==='advanced'){
        const prev=bot.cornerOrigin;
        const dx=bot.x-prev?.x,dy=bot.y-prev?.y;
        const motion=Math.max(Math.abs(dx),Math.abs(dy));
        bot.cornerStep=prev?.tick===s.tick-1&&motion>1e-7&&motion<=tankStep+1e-7?{x:dx,y:dy}:null;
        bot.cornerOrigin={tick:s.tick,x:bot.x,y:bot.y};
      }
      if(bot.dodging&&bot.planner.cornerPush)bot.pushReset=s.tick;
      if(!bot.dodging)bot.dodgeDirection=null;
    }
    if(metrics)metrics.move+=performance.now()-moveStart;
    advanceShots(s);
    if(paused)return;
    // Resolve simultaneous beams together so team order cannot cancel a shot.
    const attackStart=metrics&&performance.now();
    const beamHits=new Map(),ready=[];
    for(const bot of s.bots){
      if(duel&&s.player.respawnTicks)break;
      if(!bot.respawnTicks)attack(s,bot,beamHits,ready);
    }
    if(ready.length)coordinate(s,ready,beamHits);
    if(metrics)metrics.attack+=performance.now()-attackStart;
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
      if(dodge(bot,start,threats[bot.team],beams[bot.team])){
        bot.dodging=true;
        if(bot.planner.cornerPush)bot.pushReset=s.tick;
      }
    }
  }
  function command(s,text,focus){
    const [verb,...words]=profiles.id(text).split(' '),name=words.join(' ');
    const teamName=team=>team==='b'?'Blue':'Red';
    const opposite=team=>team==='b'?'r':'b';
    const count=team=>s.tanks.filter(t=>t.team===team).length;
    const full=team=>s.tanks.filter(t=>t!==s.human&&t.team===team).length>=teamLimit(s.timers.profiles);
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
      let team=s.player?opposite(s.player.team):(count('b')<=count('r')?'b':'r');
      if(full(team))team=opposite(team);
      if(full(team)||s.tanks.length>=floor.length)throw Error('This match is full.');
      const bot=addBot(s,team,count(team),profile);
      updateFocus(s);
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
        configurePlanner(s.player);
        observe(s,s.player);
        s.inputs.length=0;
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
      if(target===s.player)s.inputs.length=0;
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
    updateFocus(s);
    for(const bot of s.bots)if(bot.target===target){
      bot.route=null;
      if(bot.lock?.time)bot.target=null;
      else observe(s,bot);
    }
    return changed(verb==='/kick'?target.name+' left the match.':target.name+' switched to '+teamName(target.team)+'.');
  }
  return {map,level,navigation,create,step,setMetrics,checkpoint,charge,cooldown,cycle,placeBot,shotLimit,maxBots,teamLimit,forMap,command};
}
if(typeof module!=='undefined')module.exports=Arena;
