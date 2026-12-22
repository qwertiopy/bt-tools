// Arena coordinates use 100 replay units per tile. Simulate at 120 Hz.
const Arena=(()=>{
  const radius=typeof module==='undefined'?projectileRadius:require('../shared/projectiles.js').projectileRadius;
  const map=[
    '#########################',
    '#...........#...........#',
    '#..##................#..#',
    '#......###.....##.......#',
    '#...........#...........#',
    '#...........#...........#',
    '#.......##.....###......#',
    '#..#................##..#',
    '#...........#...........#',
    '#########################'
  ].map(row=>Array.from(row,c=>Number(c==='#')));
  const blue=[[150,250],[150,750]],red=[[2350,250],[2350,750]];
  const rapidSpawns=[[250,250],[2250,250],[650,350],[1750,350],[1150,450],[1350,450],
    [1150,550],[1350,550],[750,650],[1850,650],[250,750],[2250,750]];
  const cycle=[[7],[0],[3]],speeds={0:425,3:725};
  const walls=[];
  map.forEach((row,y)=>row.forEach((tile,x)=>{
    if(tile)walls.push({x:x*100+50,y:y*100+50});
  }));
  const halfTank=27,charge=60,cooldown=60;
  const tankStep=246/120,shotLimit=5;
  const beam=radius(7);
  function overlaps(a,b,r){
    return Math.abs(a.x-b.x)<r && Math.abs(a.y-b.y)<r;
  }
  function blocked(p,r){
    // Only inspect tiles touched by the square. Exact edge contact is allowed.
    const right=Math.ceil((p.x+r)/100),bottom=Math.ceil((p.y+r)/100);
    for(let y=Math.floor((p.y-r)/100);y<bottom;y++){
      for(let x=Math.floor((p.x-r)/100);x<right;x++)if(map[y]?.[x]!==0)return true;
    }
    return false;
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
  function create(options={}){
    const timers={respawn:5,protection:4,attackRhythm:0.5,followDistance:5,
      cycle:cycle.map(row=>row.slice()),...options};
    if(timers.cycle.some(row=>row.length>shotLimit))throw RangeError('An attack can contain at most five shots.');
    const s={player:spawn(blue,0),bot:spawn(red,0),timers,score:[0,0],shots:[],
      reload:0,lock:null,wait:0,dead:null,shield:0,weaponIndex:0,ammo:0,
      orbit:false,turn:1,
      pickups:rapidSpawns.map(([x,y])=>({x,y,delay:0}))};
    observe(s);
    return s;
  }
  function observe(s){
    s.sample={x:s.player.x,y:s.player.y,ticks:0};
    s.wait=Math.max(1,Math.round(s.timers.attackRhythm*120));
  }
  function kill(s,victim){
    s.dead=victim;
    s.score[victim===s.bot?0:1]++;
    s.wait=Math.round(s.timers.respawn*120);
    if(s.lock?.time||victim===s.bot)s.lock=null;
    s.shots=[];
  }
  function move(p,bot,dx,dy){
    for(const axis of ['x','y']){
      const old=p[axis];
      p[axis]+=axis==='x'?dx:dy;
      if(blocked(p,halfTank)||overlaps(p,bot,2*halfTank))p[axis]=old;
    }
  }
  function firstWall(origin,dir,r){
    let distance=Infinity;
    for(const wall of walls)distance=Math.min(distance,ray(origin,dir,wall,50+r));
    return distance;
  }
  const width=map[0].length;
  const cell=p=>Math.floor(p.y/100)*width+Math.floor(p.x/100);
  const center=id=>({x:id%width*100+50,y:Math.floor(id/width)*100+50});
  function route(start,goal){
    // Flood from the destination. Four-way edges cannot cut a blocked corner.
    const queue=[goal],next=new Map([[goal,null]]);
    for(let i=0;i<queue.length&&!next.has(start);i++){
      const id=queue[i];
      for(const neighbor of [id-1,id+1,id-width,id+width]){
        if(next.has(neighbor)||map[Math.floor(neighbor/width)]?.[neighbor%width]!==0)continue;
        next.set(neighbor,id);
        queue.push(neighbor);
      }
    }
    const points=[];
    for(let id=start;id!=null;id=next.get(id))points.push(center(id));
    return {goal,points};
  }
  function retreat(s,remaining){
    const {bot,player}=s;
    s.route=null;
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
  function circle(s,gap){
    const {bot,player}=s;
    const distance=Math.hypot(bot.x-player.x,bot.y-player.y);
    const angle=Math.atan2(bot.y-player.y,bot.x-player.x);
    // Step along an arc, easing back to the desired radius while strafing.
    const correction=Math.max(-1,Math.min(1,gap));
    for(const radial of [correction,0,-1.5,1.5]){
      for(const turn of [s.turn,-s.turn]){
        const next=angle+turn*Math.sqrt(tankStep*tankStep-radial*radial)/distance;
        const x=player.x+(distance-radial)*Math.cos(next);
        const y=player.y+(distance-radial)*Math.sin(next);
        if(blocked({x,y},halfTank)||overlaps({x,y},player,2*halfTank))continue;
        bot.x=x;
        bot.y=y;
        s.turn=turn;
        s.route=null;
        return true;
      }
    }
    return false;
  }
  function pursue(s){
    const {player,bot}=s;
    const gap=Math.hypot(player.x-bot.x,player.y-bot.y)-s.timers.followDistance*100;
    if(s.lock?.time)return;
    // Keep pathfinding through distant obstacles instead of circling at spawn.
    if(s.orbit&&Math.abs(gap)<=100&&circle(s,gap))return;
    if(Math.abs(gap)<=1e-6)return;
    if(gap<0)return retreat(s,-gap);
    const goal=cell(player);
    if(s.route?.goal!==goal)s.route=route(cell(bot),goal);
    const points=s.route.points;
    // Skip intermediate tiles only when the entire tank fits along the shortcut.
    for(let i=points.length;i>=0;i--){
      const target=i===points.length?player:points[i];
      const dx=target.x-bot.x,dy=target.y-bot.y;
      if(!dx&&!dy)continue;
      if(firstWall(bot,{x:dx,y:dy},halfTank-1e-6)<=1)continue;
      points.splice(0,i);
      const scale=Math.min(1,tankStep/Math.max(Math.abs(dx),Math.abs(dy)),gap/Math.hypot(dx,dy));
      bot.x+=dx*scale;
      bot.y+=dy*scale;
      return;
    }
    // The player can move behind a corner without changing destination tiles.
    s.route=null;
  }
  function placeBot(s,p){
    if(s.dead||!(p.x>=halfTank&&p.x<=width*100-halfTank&&p.y>=halfTank&&p.y<=map.length*100-halfTank)
      ||blocked(p,halfTank)||overlaps(p,s.player,2*halfTank))return false;
    s.bot.x=p.x;
    s.bot.y=p.y;
    s.orbit=false;
    s.bot.angleRaw=Math.atan2(s.player.y-p.y,s.player.x-p.x)*90/Math.PI;
    s.route=null;
    if(s.lock?.time)s.weaponIndex=s.lock.index;
    s.lock=null;
    observe(s);
    return true;
  }
  // Project net displacement per tick with the same wall sliding as actual movement.
  function planShots(s,code,count){
    const {player,bot,sample}=s;
    const dx=(player.x-sample.x)/sample.ticks,dy=(player.y-sample.y)/sample.ticks;
    const target={x:player.x,y:player.y},path=[{...target}];
    const protection=s.protectedTank===player?s.shield:0;
    // Two arena diagonals bound the travel time of any single bank shot.
    const limit=code===7?charge:Math.ceil(2*Math.hypot(2500,1000)*120/speeds[code]);
    for(let i=1;i<=limit;i++){
      const x=target.x,y=target.y;
      move(target,bot,dx,dy);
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
    for(const axis of ['x','y']){
      const old=shot[axis],v='d'+axis;
      shot[axis]+=shot[v]*speeds[shot.code]/120;
      if(blocked(shot,r)){
        shot[axis]=old;
        shot[v]*=-1;
        shot.bounces++;
      }
    }
    if(shot.bounces>1)return 'spent';
    if(overlaps(shot,target,halfTank+r))return 'hit';
  }
  function fireRounds(s,row){
    const before=s.shots.length;
    for(const code of new Set(row)){
      if(code===7)continue;
      const rounds=planShots(s,code,row.filter(c=>c===code).length);
      if(!rounds)continue;
      s.bot.angleRaw=rounds[Math.floor(rounds.length/2)].angle*90/Math.PI;
      for(const shot of rounds)s.shots.push(makeShot(s.bot,code,shot.angle));
    }
    return s.shots.length>before;
  }
  function volley(s){
    const {bot,weaponIndex:index}=s;
    const row=s.timers.cycle[index];
    s.weaponIndex=(index+1)%s.timers.cycle.length;
    const snipers=row.filter(code=>code===7).length;
    const beams=snipers&&planShots(s,7,snipers);
    if(beams){
      s.orbit=false;
      const {dir}=beams[Math.floor(beams.length/2)];
      bot.angleRaw=Math.atan2(dir.y,dir.x)*90/Math.PI;
      s.lock={origin:{x:bot.x,y:bot.y},index,beams,time:charge};
      // Sample movement during the charge for any accompanying projectiles.
      s.sample={x:s.player.x,y:s.player.y,ticks:0};
    }else{
      s.orbit=!fireRounds(s,row);
      observe(s);
    }
  }
  function attack(s){
    const {player,bot,lock}=s;
    if(lock?.time){
      s.sample.ticks++;
      if(--lock.time===0){
        // Never swivel a telegraphed laser after the player dodges.
        lock.beams=lock.beams.filter(b=>ray(bot,b.dir,player,halfTank+beam)<=b.distance);
        const fired=fireRounds(s,s.timers.cycle[lock.index]);
        s.orbit=!fired&&!lock.beams.length;
        observe(s);
        s.wait=Math.max(s.wait,cooldown);
        lock.age=0;
        if(s.protectedTank!==player&&lock.beams.length)kill(s,player);
      }
      return;
    }
    if(lock&&++lock.age>=30)s.lock=null;
    s.sample.ticks++;
    bot.angleRaw=Math.atan2(player.y-bot.y,player.x-bot.x)*90/Math.PI;
    if(s.wait>0)s.wait--;
    // Reserve the entire volley before charging. No other bot attack can start
    // during a charge, and a beam only deals damage on its firing tick.
    if(!s.wait&&freeShots(s,bot)>=s.timers.cycle[s.weaponIndex].length)volley(s);
  }
  function advanceShots(s){
    for(let i=s.shots.length-1;i>=0;i--){
      const shot=s.shots[i],target=shot.source===s.bot?s.player:s.bot;
      const result=advanceShot(shot,target);
      if(result==='spent')s.shots.splice(i,1);
      else if(result==='hit'){
        if(s.protectedTank!==target)return kill(s,target);
        s.shots.splice(i,1);
      }
    }
  }
  function step(s,input){
    if(s.dead){
      if(--s.wait<=0){
        if(s.dead===s.player){
          const next=spawn(blue,s.score[1]);
          s.protectedTank=s.player=overlaps(next,s.bot,2*halfTank)?spawn(blue,s.score[1]+1):next;
          s.ammo=0;
        }else{
          const next=spawn(red,s.score[0]);
          s.protectedTank=s.bot=overlaps(next,s.player,2*halfTank)?spawn(red,s.score[0]+1):next;
        }
        s.lock=null;
        s.route=null;
        s.orbit=false;
        s.shield=Math.round(s.timers.protection*120);
        s.reload=0;
        s.dead=null;
        observe(s);
      }
      return;
    }
    if(s.shield)s.shield--;
    if(!s.shield)s.protectedTank=null;
    const p=s.player;
    if(!s.sample.ticks&&!s.lock?.time){
      s.sample.x=p.x;
      s.sample.y=p.y;
    }
    // Normal-speed replays move 8 units per active axis every ~32.5 ms.
    move(p,s.bot,input.x*tankStep,input.y*tankStep);
    pursue(s);
    for(const pickup of s.pickups){
      if(pickup.delay)pickup.delay--;
      else if(s.ammo<12&&overlaps(p,pickup,38)){
        s.ammo=12;
        pickup.delay=1200;
      }
    }
    const target=input.aim||s.bot;
    const angle=input.aimAngle??Math.atan2(target.y-p.y,target.x-p.x);
    p.angleRaw=angle*90/Math.PI;
    if(s.reload)s.reload--;
    if(input.fire&&!s.reload&&freeShots(s,p)>0){
      s.shots.push(makeShot(p,s.ammo?3:0,angle));
      s.reload=s.ammo?12:42;
      if(s.ammo)s.ammo--;
    }
    advanceShots(s);
    if(!s.dead)attack(s);
  }
  return {map,create,step,charge,cooldown,cycle,placeBot,shotLimit};
})();
if(typeof module!=='undefined')module.exports=Arena;
