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
    const s={tick:0,player:null,tanks:[],bots:[],timers,score:[0,0],shots:[],events:[],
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
      let best=null,score=-Infinity;
      // Prefer an exposed target several bots can reach. A small preference
      // for the current target avoids restarting observation on distance ties.
      if(allies.length>1)for(const enemy of enemies){
        let value=0;
        for(const ally of allies){
          const x=enemy.x-ally.x,y=enemy.y-ally.y,d=Math.hypot(x,y);
          const range=(ally.traits.maxAttackDistance??Infinity)*100;
          value+=1/(1+d/400);
          if(ally.target===enemy)value+=.12;
          if(d<=range)value+=obstructed(ally,enemy,x,y) ? .35 : 2;
        }
        if(enemy.shield>charge)value*=.25;
        if(value>score){score=value;best=enemy}
      }
      for(const bot of allies){
        bot.focus=best;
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
      bot.syncUntil=null;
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
  const navigation=(typeof module==='undefined'?firingPositions:require('./firing-positions.js'))({
    map,blocked,halfTank,cell,center,firstWall,radius,makeShot,advanceShot,speeds
  });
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
      if(shot.source!==bot||shot.bounces)continue;
      const previous=shotTargets.get(shot);
      if(!previous||previous.target!==bot.target||previous.deaths!==bot.target.deaths||
         previous.life!==bot.deaths)continue;
      const along=shot.dx*cos+shot.dy*sin;
      if(along<=0)continue;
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
      // A wider angle takes longer to arrive. Solve for the last spacing
      // whose hitboxes still overlap after allowing for sidestep time.
      function clearance(distance,side){
        const length=Math.hypot(depth,offset+side*distance);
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
  // Project net displacement per tick with the same wall sliding as actual movement.
  function planShots(s,bot,code,count,volley){
    const player=bot.sighting||bot.target,{sample}=bot;
    const velocity=axis=>Math.max(-tankStep,Math.min(tankStep,(player[axis]-sample[axis])/sample.ticks));
    const dx=velocity('x'),dy=velocity('y');
    const target={x:player.x,y:player.y},observed=[{...target}];
    const protection=player.shield;
    const rapidFan=code===3&&count===shotLimit;
    // A spread covers deviations from the last predictable point. Single
    // shots still track the intercept unless existing fire forces a dodge.
    const reaction=bot.target===s.player?profiles.delayTicks(200):bot.target.reaction;
    const support=s.support;
    const cone=count>1||volley?.cone||support?.length;
    // Two arena diagonals bound the travel time of any single bank shot.
    const limit=code===7?charge:Math.ceil(2*Math.hypot(map[0].length * 100, map.length * 100)*120/speeds[code]);
    const lead=cone?Math.min(limit,reaction):limit;
    for(let i=1;i<=lead;i++){
      const x=target.x,y=target.y;
      if(player.lock?.time||!cone&&player.dodging)break;
      move(target,dx,dy);
      if(target.x===x&&target.y===y)break;
      observed.push({...target});
    }
    // Only project dodges forced by the time this weapon reaches the target.
    const horizon=code===7?charge:candidate(observed).tick;
    // For a joint impact, spread around the same reaction point rather
    // than predicting a separate dodge of each teammate's new lane.
    const joint=support?.some(line=>Math.abs(line.time-horizon)<=syncWindow);
    const path=joint?observed:escapePath(s,bot,observed,horizon,reaction);
    const predicted=path.at(-1);
    const split=volley?.split;
    const maxRange=(bot.traits.maxAttackDistance??Infinity)*100+1e-7;
    const verifyRoute=split||Number.isFinite(maxRange)||!!support;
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
      const shot=makeShot(bot,code,angle);
      for(let i=1;i<=limit;i++){
        const target=shifted(path[Math.min(i,path.length-1)]);
        const before=shot.bounces;
        const result=advanceShot(shot,target);
        if(result==='spent')break;
        if(verifyRoute&&shot.bounces!==before){
          // The live simulation rolls back the colliding axis by one step.
          // Reject accidental banks off a different face or an earlier wall.
          if(!axis||Math.abs(shot[axis]-plane)>speeds[code]/120||
            shot['d'+axis]*(axis==='x'?Math.cos(angle):Math.sin(angle))>=0)return null;
        }
        if(result==='hit'){
          if(i<protection||verifyRoute&&!!axis!==!!shot.bounces||split&&blocked(target,halfTank))return null;
          if(!support)return {code,angle};
          const {x,y,dx,dy}=shot;
          return {code,angle,impact:{x,y,dx,dy,time:i,reach:halfTank+radius(code)}};
        }
      }
      return null;
    }
    function fan({angle,length,axis,plane,tick},count){
      // Mirrored bank distances include both legs of the planned shot.
      if(length>maxRange)return null;
      const middle=check(angle,0,0,axis,plane);
      if(!middle)return null;
      // Contact is strict. At exactly two combined radii a tank can sit
      // between rounds. Keep a hundredth of a world unit of overlap.
      const contactWidth=2*(halfTank+radius(code))-.01;
      // Rays diverge after crossing the original intercept. Reserve room
      // for a retreat at full axis speed during the extra flight time.
      const spacing=rapidFan&&!axis?contactWidth*(1-tankStep*120/speeds[code]):contactWidth;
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
      // Intersect allied firing lines with this fan in real map space.
      // A reflected shot reverses the corresponding axis of its lane normal.
      if(support?.length&&!prior&&count<shotLimit){
        const nx=-sin*(axis==='x'?-1:1),ny=cos*(axis==='y'?-1:1);
        const origin=path[Math.min(tick??charge,path.length-1)];
        const edges=[];
        for(const ally of support){
          const alignment=ny*ally.dx-nx*ally.dy;
          const delta=middle.impact.time-ally.time;
          if(Math.abs(alignment)<.9||Math.abs(delta)>syncWindow)continue;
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
        if(shots.every(Boolean))return shots;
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
        const needed=split?Math.min(count,width>0&&width<=contactWidth?2:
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
            const from=offsets.at(-1),distance=Math.hypot(range,from);
            let lo=0,hi=spacing;
            for(let i=0;i<18;i++){
              const gap=(lo+hi)/2;
              const extra=Math.abs(Math.hypot(range,from+side*gap)-distance);
              if(gap+extra*tankStep*120/speeds[code]<=spacing)lo=gap;
              else hi=gap;
            }
            offsets.push(from+side*lo);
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
    const rounds=fan(candidate(path),count)||[];
    const compareBanks=support?.length&&s.timers.coordination[bot.team]==='advanced'&&
      count===volley?.size;
    if(!compareBanks&&(rounds.length===count||!split&&rounds.length))return rounds;
    const banks=[];
    for(const axis of ['x','y']){
      const planes=new Set(walls.map(w=>w[axis]+Math.sign(bot[axis]-w[axis])*(50+r)));
      if(split||support&&s.timers.coordination[bot.team]==='advanced'){
        planes.add(r);
        planes.add((axis==='x'?width:map.length)*100-r);
      }
      for(const plane of planes){
        if(plane!==bot[axis])banks.push(candidate(path,axis,plane));
      }
    }
    banks.sort((a,b)=>a.length-b.length);
    if(compareBanks&&(!split||rounds.length===count)){
      // Compare complete, collision-tested routes, including the *outgoing*
      // direction after the bounce. Prefer near-simultaneous crossfire.
      function score(shots){
        if(!shots?.length)return -Infinity;
        const hit=shots[Math.floor(shots.length/2)].impact;
        let cross=Infinity;
        for(const ally of support){
          const dt=hit.time-ally.time;
          if(Math.abs(dt)>syncWindow)continue;
          const angle=Math.abs(hit.dx*ally.dy-hit.dy*ally.dx);
          cross=Math.min(cross,1+angle*2-Math.max(0,dt)/syncWindow);
        }
        return shots.length*5+(Number.isFinite(cross)?cross:0)-hit.time/240;
      }
      let best=rounds,value=score(rounds),tested=0;
      const latest=Math.max(...support.map(ally=>ally.time))+syncWindow;
      for(const bank of banks){
        if(bank.length>maxRange||best.length&&(bank.tick>latest+12||tested>=8))break;
        tested++;
        const shots=fan(bank,count),quality=score(shots);
        if(quality>value){best=shots;value=quality}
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
  function planRounds(s,bot,row){
    // Give slower rounds a preview of faster ones without publishing any
    // projectiles until the whole configured attack has been validated.
    const preview={...s,shots:s.shots.slice()};
    const roundsInCone=row.filter(code=>code!==7).length;
    const plan={size:roundsInCone,cone:roundsInCone>1,split:roundsInCone===shotLimit,frames:new Map()};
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
  function fireRounds(s,bot,rounds){
    if(!rounds.length)return false;
    const middle=rounds[Math.floor(rounds.length/2)];
    bot.angleRaw=Math.atan2(middle.dy,middle.dx)*90/Math.PI;
    const aim={target:bot.target,deaths:bot.target?.deaths,life:bot.deaths};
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
  function planVolley(s,bot,available){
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
    // Only an explicit five-shot row is all-or-nothing. Separate zero-delay
    // rows can still combine opportunistically as slots become available.
    const strict=cycle[index].length===shotLimit;
    const snipers=row.filter(code=>code===7).length;
    const beams=snipers?planShots(s,bot,7,snipers):null;
    const rounds=strict||!beams?planRounds(s,bot,row):null;
    const invalid=strict&&(beams?.length??0)+rounds.length!==shotLimit;
    const time=beams?charge:rounds[Math.floor(rounds.length/2)]?.impact?.time;
    return {index,next,row,rounds,beams,invalid,time};
  }
  function release(s,bot,plan){
    if(!plan)return;
    bot.syncUntil=null;
    const {index,next,row,rounds,beams,invalid}=plan;
    if(invalid){
      bot.orbit=true;
      observe(s,bot,true);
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
      bot.orbit=!fireRounds(s,bot,rounds);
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
  function coordinate(s,ready){
    // Stage without changing ammo, cooldowns or sniper locks. Longer flights
    // launch first so faster teammates can use the actual selected routes.
    const plans=[];
    for(const bot of ready){
      const available=freeShots(s,bot);
      if(available<bot.traits.cycle[bot.weaponIndex].length)continue;
      const support=alliedLanes(s,bot);
      const plan=planVolley({...s,support},bot,available);
      plans.push({bot,available,plan,support});
    }
    plans.sort((a,b)=>(b.plan.time||0)-(a.plan.time||0));
    // When a useful bank would arrive after both direct shots, give it
    // the lead. The partner can then wait or take a complementary bank.
    const leaders=new Map();
    const compared=new Set();
    for(const entry of plans){
      const {bot,plan,available,support}=entry;
      if(s.timers.coordination[bot.team]!=='advanced'||plan.invalid||!plan.time||support.length)continue;
      const lead=leaders.get(bot.target);
      if(!lead){leaders.set(bot.target,plan);continue}
      if(lead.time-plan.time>syncWindow||plan.beams||compared.has(bot.target))continue;
      compared.add(bot.target);
      const preview=(lead.beams||lead.rounds).map(shot=>shot.impact);
      const alternative=planVolley({...s,support:preview},bot,available);
      if(!alternative.invalid&&alternative.time>lead.time&&alternative.time-lead.time<=syncWindow&&
         alternative.rounds.length>=plan.rounds.length&&alternative.rounds.some(shot=>
           shot.dx*shot.impact.dx<0||shot.dy*shot.impact.dy<0)){
        entry.plan=alternative;
        leaders.set(bot.target,alternative);
      }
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
      if(!plan.invalid&&plan.time){
        const wait=support.some(ally=>ally.time>plan.time&&ally.time-plan.time<=syncWindow);
        // A narrow corridor or a full five-shot fan can leave no useful
        // side lane. Stagger a duplicate burst instead of stacking it.
        const duplicate=support.length&&(plan.beams||plan.rounds).every(({impact})=>
          support.some(ally=>Math.abs(impact.time-ally.time)<12&&
            Math.abs(impact.dx*ally.dy-impact.dy*ally.dx)<.05&&
            Math.abs((impact.x-ally.x)*ally.dy-(impact.y-ally.y)*ally.dx)<12));
        if((wait||duplicate)&&!bot.dodging){
          bot.syncUntil??=s.tick+syncWindow;
          if(s.tick<bot.syncUntil)continue;
        }
        launched.add(bot.target);
      }
      release(s,bot,plan);
    }
  }
  function attack(s,bot,beamHits,ready){
    const {target,lock}=bot;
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
        const rounds=lock.rounds??(player&&target&&!target.respawnTicks?planRounds(s,bot,lock.row):[]);
        const fired=fireRounds(s,bot,rounds);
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
    if(bot.reaction&&!bot.sample.ticks)Object.assign(bot.sample,{x:player.x,y:player.y});
    bot.sample.ticks++;
    bot.angleRaw=Math.atan2(player.y-bot.y,player.x-bot.x)*90/Math.PI;
    // Reserve the entire volley before charging. No other bot attack can start
    // during a charge, and a beam only deals damage on its firing tick.
    // Finish stepping out of the firing lane before committing to a charge.
    if(bot.dodging&&bot.traits.cycle[bot.weaponIndex].includes(7))return;
    if(bot.wait||s.tick<(bot.nextVolley??0))return;
    if(s.timers.coordination[bot.team]==='independent'){
      release(s,bot,planVolley(s,bot,freeShots(s,bot)));
    }else ready.push(bot);
  }
  function advanceShots(s){
    for(let i=s.shots.length-1;i>=0;i--){
      const shot=s.shots[i];
      if(advanceShot(shot,null)==='spent'){s.shots.splice(i,1);continue}
      const path=forecasts.get(shot);
      if(path)path.offset++;
      const reach=halfTank+radius(shot.code);
      for(const target of s.tanks){
        if(target.team===shot.source.team||target.respawnTicks||target.shield)continue;
        if(overlaps(shot,target,reach))kill(s,target,shot.source,shot.code);
      }
    }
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
    s.tick++;
    const duel=s.player&&s.tanks.length===2;
    const paused=duel&&s.tanks.some(t=>t.respawnTicks);
    for(const tank of s.tanks){
      if(tank.respawnTicks)revive(s,tank);
      else if(tank.shield)tank.shield--;
    }
    // During a duel respawn, let the survivor evade shots already in flight.
    // New attacks and pursuit still wait for the next life.
    if(paused&&!s.shots.length)return;
    if(!paused&&(s.tick%syncWindow===1||s.bots.some(b=>!b.respawnTicks&&b.focus?.respawnTicks)))updateFocus(s);
    for(const bot of s.bots){
      if(paused||bot.respawnTicks||bot.lock?.time)continue;
      if(!bot.target||bot.target.respawnTicks){
        bot.route=null;
        observe(s,bot);
      }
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
      if(!bot.dodging)bot.dodgeDirection=null;
    }
    advanceShots(s);
    if(paused)return;
    // Resolve simultaneous beams together so team order cannot cancel a shot.
    const beamHits=new Map(),ready=[];
    for(const bot of s.bots){
      if(duel&&s.player.respawnTicks)break;
      if(!bot.respawnTicks)attack(s,bot,beamHits,ready);
    }
    if(ready.length)coordinate(s,ready);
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
      if(dodge(bot,start,threats[bot.team],beams[bot.team]))bot.dodging=true;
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
  return {map,level,navigation,create,step,checkpoint,charge,cooldown,cycle,placeBot,shotLimit,maxBots,teamLimit,forMap,command};
}
if(typeof module!=='undefined')module.exports=Arena;
