// Tower's position memberships and sampled compatibility are hints. Verify
// the actual target, projectile and reachable tank centre before routing.
function firingPositions({map,blocked,halfTank,cell,center,firstWall,radius,makeShot,advanceShot,speeds}){
  const data=typeof module==='undefined'?TowerMatrix:require('./tower-matrix.js');
  if(map.length!==data.grid.length||map.some((row,y)=>row.map(t=>t?'#':'.').join('')!==data.grid[y]))return null;
  const {scale,count,memberships,sets,faces}=data,width=map[0].length;
  function unpack(text){
    const bytes=atob(text);
    return Uint16Array.from({length:bytes.length/2},(_,i)=>bytes.charCodeAt(i*2)+256*bytes.charCodeAt(i*2+1));
  }
  const cells=unpack(data.cells),pairs=unpack(data.pairs);
  const zone=p=>cells[Math.floor(p.y*scale/100)*width*scale+Math.floor(p.x*scale/100)];
  const cache=new Map();
  function links(target){
    if(cache.has(target))return cache.get(target);
    const table=memberships.map(sources=>{
      let direct=0,bounce=0;
      const banks=new Set();
      for(const a of sources)for(const b of memberships[target]){
        // The stored matrix omits its diagonal. A position may still have
        // an internal lane, which must pass the same live visibility test.
        if(a===b){direct=Math.max(1,direct);continue}
        const entry=pairs[a*count+b];
        direct=Math.max(direct,entry&7);
        bounce=Math.max(bounce,(entry>>3)&7);
        for(const id of sets[entry>>6])banks.add(id);
      }
      return {direct,bounce,banks:[...banks]};
    });
    cache.set(target,table);
    return table;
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
        if(result==='hit'&&shot.bounces===1)return id;
      }
    }
    return -1;
  }
  function choose(bot,t,code,preferred,limit){
    const target=zone(t),table=links(target),range=Math.hypot(bot.x-t.x,bot.y-t.y);
    const r=radius(code),sniper=code===7;
    if(range<=limit&&(direct(bot,t,r,range)||!sniper&&bank(bot,t,code,limit,table[zone(bot)].banks)>=0))
      return null;
    const costs=steps(cell(bot)),ranked=[];
    function consider(p){
      const cost=costs[cell(p)];
      if(cost<0)return;
      const d=Math.hypot(p.x-t.x,p.y-t.y);
      if(d>limit||d<1)return;
      const source=zone(p),link=table[source];
      if(!link.direct&&(sniper||!link.bounce))return;
      const travel=Math.hypot(p.x-bot.x,p.y-bot.y);
      const prefs=bot.planner;
      const score=prefs.travel*travel+prefs.steps*cost+prefs.spacing*Math.abs(d-preferred);
      if(link.direct)ranked.push({p,d,score:score-prefs.visibility*link.direct,source});
      if(!sniper&&link.bounce)ranked.push({p,d,score:score+prefs.positionBank-prefs.visibility*link.bounce,source,banks:link.banks});
    }
    // Preserve the requested spacing exactly wherever a firing lane exists.
    for(let i=0;i<72;i++){
      const a=i*Math.PI/36,p={x:t.x+preferred*Math.cos(a),y:t.y+preferred*Math.sin(a)};
      if(!blocked(p,halfTank))consider(p);
    }
    for(const p of candidates)consider(p);
    ranked.sort((a,b)=>a.score-b.score);
    for(const {p,d,source,banks} of ranked){
      const face=banks?bank(p,t,code,limit,banks):-1;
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
      const table=links(zone(ally)),before=table[a],after=table[b];
      gain=Math.max(gain,after.direct-before.direct,after.bounce-before.bounce);
    }
    return gain;
  }
  return {choose,zone,cells,exposureGain,entry:(source,target)=>pairs[source*count+target]};
}
if(typeof module!=='undefined')module.exports=firingPositions;
