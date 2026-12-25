// Tower's position memberships and sampled compatibility are hints. Verify
// the actual target, projectile and reachable tank centre before routing.
function firingPositions({map,blocked,halfTank,cell,center,firstWall,radius,makeShot,advanceShot,speeds,sightline}){
  const data=typeof module==='undefined'?TowerMatrix:require('./tower-matrix.js');
  if(map.length!==data.grid.length||map.some((row,y)=>row.map(t=>t?'#':'.').join('')!==data.grid[y]))return null;
  const {scale,count,memberships,sets,faces}=data,width=map[0].length;
  function unpack(text){
    const bytes=atob(text);
    return Uint16Array.from({length:bytes.length/2},(_,i)=>bytes.charCodeAt(i*2)+256*bytes.charCodeAt(i*2+1));
  }
  const cells=unpack(data.cells),pairs=unpack(data.pairs);
  const stride=width*scale;
  const address=p=>Math.floor(p.y*scale/100)*stride+Math.floor(p.x*scale/100);
  const zone=p=>cells[address(p)];
  // Memberships can recur across disconnected parts of the map. Label
  // connected regions separately so sealing one exit never seals its twin.
  const regions=new Uint16Array(cells.length);
  let regionCount=0;
  for(let i=0;i<cells.length;i++){
    if(regions[i]||!cells[i])continue;
    const queue=[i];
    regions[i]=++regionCount;
    for(let j=0;j<queue.length;j++){
      const k=queue[j];
      for(const n of [k-stride,k+stride,k-1,k+1]){
        if(cells[n]!==cells[i]||regions[n]||Math.abs(n%stride-k%stride)>1)continue;
        regions[n]=regionCount;
        queue.push(n);
      }
    }
  }
  const region=p=>regions[address(p)];
  const cache=memberships.map(()=>[]);
  function link(source,target){
    if(cache[target][source])return cache[target][source];
    let direct=0,bounce=0;
    const banks=new Set();
    for(const a of memberships[source])for(const b of memberships[target]){
      // The stored matrix omits its diagonal. A position may still have
      // an internal lane, which must pass the same live visibility test.
      if(a===b){direct=Math.max(1,direct);continue}
      const entry=pairs[a*count+b];
      direct=Math.max(direct,entry&7);
      bounce=Math.max(bounce,(entry>>3)&7);
      for(const id of sets[entry>>6])banks.add(id);
    }
    return cache[target][source]={direct,bounce,banks:[...banks]};
  }
  const candidates=[],distances=new Map();
  for(let id=0;id<width*map.length;id++){
    const c=center(id);
    if(blocked(c,halfTank))continue;
    for(const x of [-25,0,25])for(const y of [-25,0,25]){
      const p={x:c.x+x,y:c.y+y};
      if(!blocked(p,halfTank))candidates.push(p);
    }
  }
  function steps(start){
    if(distances.has(start))return distances.get(start);
    const costs=new Int16Array(width*map.length).fill(-1),queue=[start];
    costs[start]=0;
    for(let i=0;i<queue.length;i++){
      const id=queue[i];
      for(const n of [id-1,id+1,id-width,id+width]){
        if(costs[n]!==-1||map[Math.floor(n/width)][n%width])continue;
        costs[n]=costs[id]+1;
        queue.push(n);
      }
    }
    distances.set(start,costs);
    return costs;
  }
  function direct(p,t,r,d){
    return d>0&&firstWall(p,{x:(t.x-p.x)/d,y:(t.y-p.y)/d},r)>=d;
  }
  function bank(p,t,code,limit,ids){
    const r=radius(code);
    for(const id of ids){
      const f=faces[id],axis=f.axis?'y':'x',other=f.axis?'x':'y';
      const plane=f.c*100+f.n*r;
      if((p[axis]-plane)*f.n<=0||(t[axis]-plane)*f.n<=0)continue;
      const aim={x:t.x,y:t.y};
      aim[axis]=2*plane-t[axis];
      const fraction=(plane-p[axis])/(aim[axis]-p[axis]);
      const u=p[other]+fraction*(aim[other]-p[other]);
      if(u<=100*f.lo||u>=100*f.hi)continue;
      const length=Math.hypot(aim.x-p.x,aim.y-p.y);
      if(length>limit)continue;
      const shot=makeShot(p,code,Math.atan2(aim.y-p.y,aim.x-p.x));
      const step=speeds[code]/120,dir=shot['d'+axis];
      for(let k=0;k<=Math.ceil(length/step)+2;k++){
        const before=shot.bounces,result=advanceShot(shot,t);
        if(result==='spent')break;
        if(shot.bounces!==before&&(Math.abs(shot[axis]-plane)>step||
            shot['d'+axis]*dir>=0||shot[other]<f.lo*100||shot[other]>f.hi*100))break;
        if(result==='hit'&&shot.bounces===1)return {face:id,length,ticks:k+1};
      }
    }
    return null;
  }
  // A matrix link proposes faces. Check the actual radius, bank length
  // and discrete collision steps before crediting a return shot.
  function access(from,to,code,limit){
    if(Math.hypot(to.x-from.x,to.y-from.y)>limit)return;
    const path=link(zone(from),zone(to));
    const line=sightline(from,to,code,limit);
    if(line)return {...line,coverage:path.direct/4};
    if(code===7||!path.bounce)return;
    const route=bank(from,to,code,limit,path.banks);
    if(route)return {...route,bank:true,coverage:path.bounce/4};
  }
  function choose(bot,t,code,preferred,limit){
    const target=zone(t),range=Math.hypot(bot.x-t.x,bot.y-t.y);
    const r=radius(code),sniper=code===7;
    if(range<=limit&&(direct(bot,t,r,range)||!sniper&&bank(bot,t,code,limit,link(zone(bot),target).banks)))
      return null;
    const costs=steps(cell(bot)),ranked=[];
    function consider(p){
      const cost=costs[cell(p)];
      if(cost<0)return;
      const d=Math.hypot(p.x-t.x,p.y-t.y);
      if(d>limit||d<1)return;
      const source=zone(p),lane=link(source,target);
      if(!lane.direct&&(sniper||!lane.bounce))return;
      const travel=Math.hypot(p.x-bot.x,p.y-bot.y);
      const prefs=bot.planner;
      const score=prefs.travel*travel+prefs.steps*cost+prefs.spacing*Math.abs(d-preferred);
      if(lane.direct)ranked.push({p,d,score:score-prefs.visibility*lane.direct,source});
      if(lane.bounce&&!sniper)ranked.push({p,d,score:score+prefs.positionBank-prefs.visibility*lane.bounce,source,banks:lane.banks});
    }
    // Preserve the requested spacing exactly wherever a firing lane exists.
    for(let i=0;i<72;i++){
      const a=i*Math.PI/36,p={x:t.x+preferred*Math.cos(a),y:t.y+preferred*Math.sin(a)};
      if(!blocked(p,halfTank))consider(p);
    }
    for(const p of candidates)consider(p);
    ranked.sort((a,b)=>a.score-b.score);
    for(const {p,d,source,banks} of ranked){
      const face=banks?bank(p,t,code,limit,banks)?.face??-1:-1;
      if(banks?face>=0:direct(p,t,r,d))return {x:p.x,y:p.y,source,target,face};
    }
    return null;
  }
  // How much more firing access would the opponent gain by taking this exit?
  function exposureGain(from,exit,allies){
    const a=zone(from),b=zone(exit);
    if(a===b)return 0;
    let gain=0;
    for(const ally of allies){
      const target=zone(ally),before=link(a,target),after=link(b,target);
      gain=Math.max(gain,after.direct-before.direct,after.bounce-before.bounce);
    }
    return gain;
  }
  function routeFaces(from,to){
    const pair=link(zone(from),zone(to));
    return pair.faces??=pair.banks.map(id=>faces[id]);
  }
  return {choose,zone,region,cells,access,exposureGain,routeFaces,entry:(source,target)=>pairs[source*count+target]};
}

// Compile exposed wall runs once per map and projectile radius. Route
// planes include the projectile's radius, just like the live collision.
// The sampled matrix can miss a narrow lane, so retain geometric alternatives.
firingPositions.routes=function(map,navigation,r,step){
  const planes=[];
  for(const axis of ['x','y']){
    const vertical=axis==='x',other=vertical?'y':'x';
    const width=vertical?map[0].length:map.length,height=vertical?map.length:map[0].length;
    const solid=(a,b)=>(vertical?map[b]?.[a]:map[a]?.[b])!==0;
    for(let c=0;c<=width;c++)for(const n of [1,-1]){
      const front=n===1?c:c-1,back=front-n;
      const runs=[];
      for(let i=0;i<height;i++){
        if(solid(front,i)||!solid(back,i))continue;
        if(runs.at(-1)?.hi===i*100)runs.at(-1).hi+=100;
        else runs.push({lo:i*100,hi:i*100+100});
      }
      if(runs.length)planes.push({axis,other,n,c,plane:c*100+n*r,runs,border:c===0||c===width});
    }
  }
  // Factor the tile-pair matrix into independent X and Y masks. Tower's
  // 30 reflecting planes fit in one word. Avoid quadratic allocation on
  // very large custom maps by computing their masks on demand.
  function mask(axis,a,b,base){
    const lo=Math.min(a,b),hi=Math.max(a,b);
    let bits=0;
    for(let i=base;i<Math.min(base+32,planes.length);i++){
      const f=planes[i];
      if(axis===f.axis?(f.n>0?lo>=f.c:hi<f.c):
        f.runs.some(run=>run.lo<=100*(hi+1)+r+step&&run.hi>=100*lo-r-step))bits|=1<<(i-base);
    }
    return bits;
  }
  const words=Math.ceil(planes.length/32);
  function table(axis,size){
    if(size*size*planes.length>1000000)return (a,b,w)=>mask(axis,a,b,w*32);
    const data=new Uint32Array(size*size*words);
    for(let a=0;a<size;a++)for(let b=0;b<=a;b++)for(let w=0;w<words;w++)
      data[(a*size+b)*words+w]=data[(b*size+a)*words+w]=mask(axis,a,b,w*32);
    return (a,b,w)=>data[(a*size+b)*words+w];
  }
  const xMask=table('x',map[0].length),yMask=table('y',map.length);
  const exact=new Map(),lines=new Map();
  function direct(p,t){
    const key=[p.x,p.y,t.x,t.y].join('/');
    if(lines.has(key))return lines.get(key);
    const dx=t.x-p.x,dy=t.y-p.y,length=Math.hypot(dx,dy);
    const route={length,angle:Math.atan2(dy,dx),tick:Math.max(0,Math.ceil((length-20)/step))};
    if(lines.size>=256)lines.delete(lines.keys().next().value);
    lines.set(key,route);
    return route;
  }
  function between(p,t,border){
    const x=Math.floor(p.x/100),y=Math.floor(p.y/100),u=Math.floor(t.x/100),v=Math.floor(t.y/100);
    const list=[];
    for(let w=0;w<words;w++){
      let bits=xMask(x,u,w)&yMask(y,v,w);
      while(bits){
        const f=planes[w*32+31-Math.clz32(bits&-bits)];
        if(border||!f.border)list.push(f);
        bits&=bits-1;
      }
    }
    return list;
  }
  function stationary(p,t,border){
    const key=[p.x,p.y,t.x,t.y,border].join('/');
    if(exact.has(key))return exact.get(key);
    const hints=navigation?.routeFaces(p,t)||[];
    const banks=[];
    for(const f of between(p,t,border)){
      const {axis,other,plane,n}=f;
      const depth=(plane-p[axis])*n,across=t[other]-p[other];
      const normal=2*plane-p[axis]-t[axis];
      const u=p[other]+across*(plane-p[axis])/normal;
      // A discrete collision rolls one axis back. Include the adjacent
      // tick and the expanded wall ends before validating the actual ray.
      const run=f.runs.find(a=>u>=a.lo-r-step&&u<=a.hi+r+step);
      if(!run)continue;
      const [dx,dy]=axis==='x'?[normal,across]:[across,normal];
      const length=Math.hypot(dx,dy);
      const preferred=hints.some(h=>h.axis===Number(axis==='y')&&h.c===f.c&&h.n===n&&u>=100*h.lo&&u<=100*h.hi);
      banks.push({axis,plane,length,angle:Math.atan2(dy,dx),preferred,
        tick:Math.max(0,Math.ceil((length-20)/step)),
        // Limits relative to the inward firing normal, before occlusion.
        low:Math.atan2(run.lo-p[other],-depth),high:Math.atan2(run.hi-p[other],-depth)});
    }
    banks.sort((a,b)=>a.length-b.length||b.preferred-a.preferred);
    if(exact.size>=256)exact.delete(exact.keys().next().value);
    exact.set(key,banks);
    return banks;
  }
  return {direct,stationary,planes};
};
if(typeof module!=='undefined')module.exports=firingPositions;
