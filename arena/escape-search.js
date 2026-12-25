// Track the surviving movement grid at 120 Hz. One bit per X coordinate,
// one row per Y coordinate, relative to the end of the reaction window.
const ArenaEscapeSearch=(()=>{
  // A train of identical rounds viewed in its moving frame. Fold the
  // heading to 0..45 degrees. X always decreases for every tank input.
  // Test every possible sub-tick offset, including exact hitbox contact.
  function denialTicks(dx,dy,speed,step,width,peeks){
    const x=speed*Math.max(Math.abs(dx),Math.abs(dy));
    const y=speed*Math.min(Math.abs(dx),Math.abs(dy));
    const slow=x-step,fast=x+step;
    if(slow<=0)return 0;
    if(peeks)return Math.ceil(width/x-1e-10)-1;
    // To change sides between rounds the tank must pass on opposite
    // sides of their Y bands. Let n be the steps from last X overlap
    // with the leading round to first X overlap with the trailing one.
    // The n-2 interior steps fit in the gap, while all n must span it.
    // Extremal diagonal inputs attain the two Y bounds independently.
    for(let ticks=1;;ticks++){
      const gap=ticks*x-width,offset=ticks*y;
      if(gap<=-fast)continue;
      const min=Math.max(1,Math.floor(gap/fast)+1);
      const max=gap<0?1:Math.floor(gap/slow+1e-10)+2;
      if(max*(step+y)>=width+offset-1e-9||
         (step>=y?max:min)*(step-y)>=width-offset-1e-9)return ticks-1;
    }
  }
  // Can a tank change sides between two straight passes? Work on the
  // faster common axis, so each projectile overtakes even a retreating
  // tank. Ignore obstacles here: they can only reduce keyboard movement.
  function holdsLine(first,next,target,now,step,side,sweep=0){
    const common=k=>Math.min(Math.abs(first[k]),Math.sign(first[k])*next[k]);
    const horizontal=common('vx')>=common('vy');
    const x=horizontal?'x':'y',y=horizontal?'y':'x',vx='v'+x,vy='v'+y;
    const sign=Math.sign(first[vx]),a=sign*first[vx],b=sign*next[vx];
    // The protected exit runs from the wall side to the open side.
    // A closing pair can let a tank retreat without permitting an exit.
    const outward=side*sign*(horizontal?1:-1);
    if(Math.min(a,b)<=step)return false;
    const width=first.reach+next.reach,eps=1e-7;
    const clearance=width*(1-sweep)-eps;
    const origin=sign*(first[x]-target[x])+a*(now-first.tick);
    const end=Math.floor((first.reach-origin+eps)/(a-step));
    // i is the last X overlap with the leader. At i+1 the tank is
    // behind it. Bound i by every reachable X, including full retreat.
    const start=Math.max(0,Math.ceil((-first.reach-origin-eps)/(a+step)));
    for(let i=start;i<=end;i++){
      const t=now+i;
      const dx=origin+a*i-(sign*(next[x]-target[x])+b*(t-next.tick));
      const dy=first[y]+first[vy]*(t-first.tick)-next[y]-next[vy]*(t-next.tick);
      // If the X bands overlap in time, changing sides requires fitting
      // between the Y bands on the same tick.
      if(Math.abs(dx)<=width+eps&&outward*dy>=clearance)return false;
      // Let i+n be the first X overlap with the trailer. At i+n-1
      // the tank is ahead of it. These two outside samples bound n
      // from above, and the two inside samples bound it from below.
      const lo=Math.max(1,Math.floor((dx-width-eps)/(b+step))+1);
      const hi=Math.max(1,Math.floor((dx+a-b-width+eps)/(b-step))+2);
      if(lo>hi)continue;
      // The greatest possible outward separation is linear in n.
      // Touching either hitbox edge exactly is a legal escape.
      const rate=step-outward*next[vy];
      if(outward*dy+rate*(rate>0?hi:lo)>=clearance)return false;
    }
    return true;
  }
  const span=(lo,hi)=>hi<lo?0n:((1n<<BigInt(hi-lo+1))-1n)<<BigInt(lo);
  // Immutable trajectory -> two recent zero-reaction movement grids.
  // Index by projectile age, independent of launch tick, shield and
  // forecast offset. Wall clipping still happens in the movement search.
  const grids=new WeakMap();
  function masks(points,reach,x0,y0,step,r){
    let recent=grids.get(points);
    if(!recent)grids.set(points,recent=[]);
    for(const g of recent)if(g.x0===x0&&g.y0===y0&&g.step===step&&g.r===r&&g.reach===reach)return g.cuts;
    const cuts=new Map();
    if(recent.length===2)recent.shift();
    recent.push({x0,y0,step,r,reach,cuts});
    return cuts;
  }
  function model({start,velocity,reaction,horizon,step,move,forecast,beamGap,
                  walls=[],width=Infinity,height=Infinity,half=27,tactics}){
    const locked=start.lock?.time||0;
    const lead=Math.min(horizon,Math.max(locked,reaction));
    const p={x:start.x,y:start.y},prefix=[{...p}];
    for(let t=1;t<=lead;t++){
      if(t>locked)move(p,velocity[0]*step,velocity[1]*step);
      prefix.push({...p});
    }
    const r=horizon-lead,size=2*r+1;
    const x0=p.x-r*step,y0=p.y-r*step;
    const onMap=span(Math.max(0,Math.ceil((half-x0)/step)),Math.min(size-1,Math.floor((width-half-x0)/step)));
    const open=Array.from({length:size},(_,j)=>{
      const y=y0+j*step;
      return y<half||y>height-half?0n:onMap;
    });
    // Exact edge contact is legal. Apply the map between the X and Y
    // steps as well, so a diagonal cannot pass through a blocked corner.
    for(const w of walls){
      const reach=50+half;
      const low=Math.max(0,Math.floor((w.y-reach-y0)/step)+1);
      const high=Math.min(size-1,Math.ceil((w.y+reach-y0)/step)-1);
      if(low>high)continue;
      const cut=~span(Math.max(0,Math.floor((w.x-reach-x0)/step)+1),
        Math.min(size-1,Math.ceil((w.x+reach-x0)/step)-1));
      for(let j=low;j<=high;j++)open[j]&=cut;
    }
    function hazards(){
      const events=Array(horizon+1);
      function add(t,lo,hi,mask){
        if(lo<=hi&&mask)(events[t]??=[]).push({lo,hi,mask});
      }
      function bullet(shot,delay=0){
        const {points,offset,reach}=forecast(shot);
        const cached=!lead&&masks(points,reach,x0,y0,step,r);
        for(let t=Math.max(1+delay,start.shield||0);t<=horizon;t++){
          const age=offset+t-1-delay,q=points[age];
          if(!q)break;
          const centre=prefix[t]||p,k=Math.max(0,t-lead);
          if(Math.abs(centre.x-q.x)>=reach+k*step||Math.abs(centre.y-q.y)>=reach+k*step)continue;
          if(!k){add(t,r,r,1n<<BigInt(r));continue}
          if(cached){
            let cut=cached.get(age);
            if(!cut){
              const lo=Math.max(0,Math.floor((q.y-reach-y0)/step)+1);
              const hi=Math.min(2*r,Math.ceil((q.y+reach-y0)/step)-1);
              const left=Math.max(0,Math.floor((q.x-reach-x0)/step)+1);
              const right=Math.min(2*r,Math.ceil((q.x+reach-x0)/step)-1);
              cut={lo,hi,left,right,mask:span(left,right)};
              cached.set(age,cut);
            }
            if(!cut.mask||cut.lo>cut.hi)continue;
            if(cut.lo>=r-k&&cut.hi<=r+k&&cut.left>=r-k&&cut.right<=r+k)
              (events[t]??=[]).push(cut);
            else add(t,Math.max(r-k,cut.lo),Math.min(r+k,cut.hi),
              span(Math.max(r-k,cut.left),Math.min(r+k,cut.right)));
            continue;
          }
          add(t,Math.max(r-k,Math.floor((q.y-reach-y0)/step)+1),
            Math.min(r+k,Math.ceil((q.y+reach-y0)/step)-1),
            span(Math.max(r-k,Math.floor((q.x-reach-x0)/step)+1),
                 Math.min(r+k,Math.ceil((q.x+reach-x0)/step)-1)));
        }
      }
      function beam(origin,line,t){
        if(t<1||t<start.shield||t>horizon)return;
        const segment={...line,origin},centre=prefix[t]||p,k=Math.max(0,t-lead);
        for(let j=-k;j<=k;j++){
          let lo=Infinity,hi=-Infinity;
          // A beam expanded by a square is convex on every row.
          for(let i=-k;i<=k;i++){
            if(beamGap(segment,{x:centre.x+i*step,y:centre.y+j*step})<=0){
              lo=Math.min(lo,r+i);hi=r+i;
            }
          }
          if(lo<=hi)add(t,r+j,r+j,span(lo,hi));
        }
      }
      return {events,bullet,beam};
    }
    const live=hazards();
    // Count bits in parallel, then sum the 16-bit lanes. Even the
    // widest search grid fits in one lane without carrying.
    const shift=BigInt(Math.ceil(size/16)*16),ones=(1n<<shift)-1n;
    const pairs=ones/3n,quads=ones/5n,bytes=ones/17n,words=ones/257n;
    const sumLanes=ones/65535n;
    function bits(value){
      if(!value)return 0;
      value-=(value>>1n)&pairs;
      value=(value&quads)+((value>>2n)&quads);
      value=(value+(value>>4n))&bytes;
      value=(value+(value>>8n))&words;
      return Number(((value*sumLanes)>>(shift-16n))&65535n);
    }
    // Consecutive Y rows usually have identical reachability. Process a
    // whole strip at once, splitting at wall edges and projectile boundaries.
    const edge=new Int32Array(size);
    for(let j=size-1;j>=0;j--)edge[j]=open[j]===open[j+1]?edge[j+1]:j;
    function simulate(extra=[],visit,end=horizon,measure=null){
      const area=new Int32Array(end+1);
      let strips=[{lo:r,hi:r,mask:1n<<BigInt(r)}];
      area[0]=1;
      for(let t=1;t<=end;t++){
        const cuts=live.events[t]?.slice()||[];
        for(const event of extra)if(event[t])cuts.push(...event[t]);
        const expanded=t>lead;
        const next=[];
        let total=0;
        const count=!measure||measure[t];
        for(const strip of strips){
          const v=strip.mask;
          strip.spread=expanded?(v|(v<<1n)|(v>>1n))&open[strip.lo]:v;
        }
        const pad=Number(expanded);
        let idx=0,j=strips[0].lo-pad;
        while(idx<strips.length){
          const first=strips[idx];
          if(first.hi+pad<j){idx++;continue}
          j=Math.max(j,first.lo-pad);
          let hi=Math.min(edge[j],first.hi+pad),mask=first.spread;
          for(let i=idx+1;i<strips.length;i++){
            const other=strips[i];
            if(other.lo-pad>j){hi=Math.min(hi,other.lo-pad-1);break}
            mask|=other.spread;
          }
          mask&=open[j];
          for(const cut of cuts){
            if(cut.hi<j||cut.lo>hi)continue;
            if(cut.lo>j)hi=cut.lo-1;
            else{hi=Math.min(hi,cut.hi);mask&=~cut.mask}
          }
          if(mask){
            const prev=next[next.length-1];
            if(prev&&prev.hi+1===j&&prev.mask===mask&&open[prev.lo]===open[j])prev.hi=hi;
            else next.push({lo:j,hi,mask});
            if(count)total+=(hi-j+1)*bits(mask);
          }
          j=hi+1;
        }
        strips=next;
        area[t]=count?total:Number(next.length>0);
        if(visit&&count)visit(t,strips,r,prefix[t]||p,total);
        if(!next.length)break;
      }
      return area;
    }
    // Compare all candidates in the same pass over the reachable rows.
    // Score the fraction of surviving positions threatened each tick.
    // Overlapping rays are unioned before counting; a later proposal is
    // measured after propagating the earlier proposals through the grid.
    function evaluate(prior,options,checkpoints){
      const peak=new Float64Array(options.length),sum=peak.slice();
      const proposals=options.map(option=>option.events(api));
      const previous=prior.map(option=>option.events(api));
      const measure=checkpoints?.measure.slice()??new Uint8Array(horizon+1);
      let end=0;
      for(let t=1;t<=(checkpoints?.end??horizon);t++)if(measure[t]||proposals.some(events=>events[t])){
        measure[t]=1;
        end=t;
      }
      const space=simulate(previous,(t,rows,mid,centre,total)=>{
        if(!total)return;
        if(tactics&&checkpoints?.measure[t])checkpoints.samples[t]=sample(t,rows,mid,centre);
        for(let i=0;i<proposals.length;i++){
          const bands=proposals[i][t];
          if(!bands)continue;
          let hit=0;
          for(const strip of rows){
            let j=strip.lo;
            while(j<=strip.hi){
              let hi=strip.hi,mask=0n;
              for(const band of bands){
                if(band.hi<j||band.lo>hi)continue;
                if(band.lo>j)hi=band.lo-1;
                else{hi=Math.min(hi,band.hi);mask|=band.mask}
              }
              if(mask)hit+=(hi-j+1)*bits(strip.mask&mask);
              j=hi+1;
            }
          }
          const share=hit/total;
          peak[i]=Math.max(peak[i],share);
          sum[i]+=share;
        }
      },end,measure);
      if(checkpoints)checkpoints.base=space;
      // If existing fire already leaves no escape there is no need to
      // spend another round on this target.
      if(!space[end])return options.map(()=>0);
      return options.map((option,i)=>peak[i]===1?100:Math.min(99,peak[i]*75+sum[i]*1.5));
    }
    function finishes(option){
      const end=Math.min(horizon,Math.ceil(option.plan.time*1.55)+5);
      return !simulate([option.events(api)],null,end,[])[end];
    }
    // Recover one actual evasion from a surviving endpoint. The reverse
    // step must undo Y before X: the intermediate X position had to be
    // open on the previous row, even on a diagonal around a wall.
    function escape(events,end){
      const history=[];
      const area=simulate(events,(t,rows)=>{history[t]=rows},end);
      if(!area[end])return null;
      const path=Array(end+1);
      let y=history[end][0].lo,bit=history[end][0].mask;
      bit&=-bit;
      for(let t=end;t>0;t--){
        path[t]={bit,y};
        if(t===1)break;
        const pad=Number(t>lead);
        const neighbours=pad?bit|(bit<<1n)|(bit>>1n):bit;
        for(const strip of history[t-1]){
          if(strip.hi<y-pad)continue;
          if(strip.lo>y+pad)break;
          const possible=strip.mask&neighbours;
          if(!possible||!(open[strip.lo]&bit))continue;
          y=Math.max(strip.lo,y-pad);
          bit=possible&-possible;
          break;
        }
      }
      return path;
    }
    // Intersect the *surviving* grid with a common set of probes. As
    // reach grows, double the stride to keep at most 5 x 5 probes per
    // checkpoint. All plans use identical probes, including the baseline.
    const probes=new Map();
    function sample(t,rows,mid,centre,visit){
      const k=Math.max(0,t-lead);
      let stride=1;
      while(k>2*stride)stride*=2;
      const extent=Math.floor(k/stride)*stride;
      const exits=new Map();
      let n=0,risk=0,cover=0,first=Infinity;
      for(let y=-extent,j=0;y<=extent;y+=stride){
        while(j<rows.length&&rows[j].hi<mid+y)j++;
        if(!rows[j]||rows[j].lo>mid+y)continue;
        const mask=rows[j].mask;
        for(let x=-extent;x<=extent;x+=stride){
          if(!(mask&(1n<<BigInt(mid+x))))continue;
          const key=(t*size+mid+y)*size+mid+x;
          if(!probes.has(key))probes.set(key,tactics.value({x:centre.x+x*step,y:centre.y+y*step},t));
          const v=probes.get(key);
          if(visit)visit(v,centre.x+x*step,centre.y+y*step);
          n++;
          risk+=v.risk;
          cover+=v.cover;
          first=Math.min(first,v.earliest);
          if(v.exit)exits.set(v.id,Math.max(exits.get(v.id)||0,v.cover));
        }
      }
      let routes=0;
      for(const c of exits.values())routes+=c;
      return {n,risk,cover,routes,exits:exits.size,first};
    }
    // Probe only cells reachable through the live fire at this tick.
    // Cache once for teammates with the same sighting and travel time.
    const aims=new Map();
    function exitAims(t){
      if(!tactics||t<=lead||t>horizon)return [];
      if(aims.has(t))return aims.get(t);
      const exits=[],measure=new Uint8Array(t+1);
      measure[t]=1;
      const value=v=>v.cover*tactics.position+v.risk*tactics.counter;
      const current=value(tactics.value(start,t));
      simulate([],(_,rows,mid,centre)=>{
        sample(t,rows,mid,centre,(v,x,y)=>{
          if(v.exit&&value(v)>current)exits.push({x,y,value:value(v)});
        });
      },t,measure);
      exits.sort((a,b)=>b.value-a.value);
      aims.set(t,exits);
      return exits;
    }
    function assess(events,end,measure){
      const samples=[];
      const visit=tactics?(t,rows,mid,centre)=>{samples[t]=sample(t,rows,mid,centre)}:null;
      return {area:simulate(events,visit,end,measure),samples};
    }
    function reduction(base,left,t){
      if(!base.area[t])return 0;
      if(!left.area[t])return 1;
      const removed=1-left.area[t]/base.area[t];
      const a=base.samples[t],b=left.samples[t];
      if(!a?.n||!b?.n)return removed;
      // Blend exact area with exits closed, loss of cover and opportunities
      // to shoot back. Missing samples alone can never certify a finish.
      const cover=a.cover/a.n-(1-removed)*b.cover/b.n;
      const routes=a.routes?(a.routes-b.routes)/a.routes:removed;
      const danger=a.risk/a.n-(1-removed)*b.risk/b.n;
      return (removed+tactics.position*(cover+routes)/2+tactics.counter*danger)/
        (1+tactics.position*(a.cover/a.n+1)/2+tactics.counter*a.risk/a.n);
    }
    // Re-run movement with each proposed barrier in place. Count the
    // exits still closed after crossing, including paths that reopen.
    function containment(prior,options){
      const previous=prior.map(o=>o.events(api));
      const arrival=Math.max(...options.map(o=>o.plan.time+o.delay));
      const measure=new Uint8Array(horizon+1);
      const end=Math.min(horizon,arrival+48);
      for(let t=arrival;t<end;t+=12)measure[t]=1;
      measure[end]=1;
      const checkpoints={measure,end,samples:[]};
      const immediate=evaluate(prior,options,checkpoints);
      const base={area:checkpoints.base,samples:checkpoints.samples};
      const pressure=options.map((o,i)=>{
        if(!immediate[i]||!base.area[end])return 0;
        const remaining=assess([...previous,o.events(api)],end,measure);
        if(!remaining.area[end])return 100;
        let removed=0,n=0;
        for(let t=arrival;t<=end;t++)if(measure[t]){
          removed+=reduction(base,remaining,t);
          n++;
        }
        return Math.min(99,100*removed/n);
      });
      return {immediate,pressure};
    }
    // Beyond the known movement prefix the grid branches. Use its origin
    // as an aiming reference, while scoring against every surviving cell.
    const api={live,hazards,simulate,evaluate,finishes,escape,containment,horizon,tactics,assess,reduction,exitAims,
      referenceAt:t=>prefix[Math.min(t,lead)],reaction};
    return api;
  }
  // A corner is one team obligation, even when two different opponents
  // could peek it. A scheduled bridge and a later renewal fill distinct gaps.
  function task(plan){
    return plan.corner+'@'+(plan.previousArrival??'open');
  }
  function handoff(first,second){
    if(first.slotTicks==null||!(second.slotTicks<first.slotTicks))return false;
    const gap=second.arrival-first.arrival;
    const span=Math.min(first.interval,second.interval);
    // Leave at least half a coverage interval after the last bridge.
    // A cheaper round a tick behind the opener just duplicates the lane.
    const bridges=Math.max(0,Math.ceil((gap-Math.min(first.coverage,second.coverage))/span));
    return gap-bridges*span>=span/2;
  }
  function conflict(a,b){
    const x=a.plan,y=b.plan;
    if(!x||!y)return false;
    if(x.pin&&y.pin&&x.corner===y.corner){
      if(x.slotTicks!=null&&y.slotTicks!=null&&task(x)!==task(y))return false;
      return !(x.arrival<y.arrival?handoff(x,y):handoff(y,x));
    }
    if(a.requires===b||b.requires===a)return false;
    if(!a.lanes||!b.lanes)return false;
    return a.lanes.some(l=>b.lanes.some(r=>overlap(l,r)));
  }
  // Compare both rays at the same time, in world coordinates. This also
  // catches an ordinary poke crossing a pin aimed at another target.
  function overlap(l,r){
    if(l.dx*r.dx+l.dy*r.dy<.995||l.code!==r.code)return false;
    const t=Math.min(l.time,r.time);
    if(t<Math.max(l.start,r.start))return false;
    const x=l.x+l.dx*l.speed*(t-l.time)-r.x-r.dx*r.speed*(t-r.time);
    const y=l.y+l.dy*l.speed*(t-l.time)-r.y-r.dy*r.speed*(t-r.time);
    return Math.max(Math.abs(x),Math.abs(y))<Math.min(l.reach,r.reach);
  }
  // Every successful setup has to intersect the witness left by the
  // finisher. Branch only on such volleys, then find the next witness.
  function setup(model,finish,options,end){
    const possible=options.filter(o=>!conflict(finish,o));
    const events=possible.map(o=>o.events(model));
    // Even the union (including mutually exclusive alternatives) fails.
    if(!possible.length||model.simulate([finish.events,...events],null,end,[])[end])return;
    const queue=[{ids:[],ammo:0,cost:0}],seen=new Set();
    for(let n=0;n<12&&queue.length;n++){
      const {ids,ammo,cost}=queue.shift();
      const fire=ids.map(i=>events[i]);
      const path=model.escape([finish.events,...fire],end);
      if(!path){
        if(!ids.length)return;
        if(model.simulate(fire,null,end,[])[end])return ids.map(i=>possible[i]);
        continue;
      }
      if(ids.length>=3)continue;
      for(let i=0;i<possible.length;i++){
        const o=possible[i];
        if(ids.some(j=>possible[j].bot===o.bot||conflict(possible[j],o)))continue;
        const next=[...ids,i].sort((a,b)=>a-b),key=next.join('/');
        if(seen.has(key))continue;
        let hits=false;
        for(let t=1;t<=end&&!hits;t++){
          const cuts=events[i][t];
          if(!cuts)continue;
          const {bit,y}=path[t];
          hits=cuts.some(c=>c.lo<=y&&y<=c.hi&&(c.mask&bit));
        }
        if(!hits)continue;
        seen.add(key);
        queue.push({ids:next,ammo:ammo+o.ammo,cost:cost+o.cost});
      }
      queue.sort((a,b)=>a.ammo-b.ammo||a.cost-b.cost);
    }
  }
  function choose(groups,tempo){
    // Reserve at most one predicted direct finish per target. Other
    // targets still participate, and every model sees the reserved fire.
    const fixed=[],settled=new Set();
    const direct=groups.flat().filter(o=>!o.delay&&!o.requires&&o.plan&&!o.plan.pin&&!o.plan.extension&&
      !o.plan.beams&&o.plan.rounds.every(b=>!b.impact.bank)&&o.cost<100);
    direct.sort((a,b)=>a.ammo-b.ammo||a.cost-b.cost||a.load-b.load);
    for(const o of direct){
      if(settled.has(o.target)||fixed.some(f=>conflict(f,o)))continue;
      if(o.model.finishes(o)){
        settled.add(o.target);
        if(o.model.simulate(fixed.map(f=>f.events(o.model))).at(-1))fixed.push(o);
      }
    }

    // Price each physical denial task once. Evaluate real movement and
    // costs before allowing a bot to bid for it. Equivalent assignments
    // compete on arrival, ammo lifetime and remaining team capacity.
    const values=new Map(),jobs=new Map(),batches=[];
    for(const group of groups){
      if(!group.length||settled.has(group[0].target))continue;
      const available=group.filter(o=>!fixed.some(f=>conflict(o,f)));
      const pins=available.filter(o=>o.plan?.pin);
      const normal=available.filter(o=>!o.plan?.pin);
      if(pins.length){
        const {model,bot}=pins[0],weight=bot.planner.containment/100;
        const {pressure,immediate}=model.containment(fixed,pins);
        for(let i=0;i<pins.length;i++){
          const o=pins[i],p=o.plan;
          if(!pressure[i])continue;
          const exposure=p.gain*bot.planner.visibility;
          const value=(pressure[i]===100?100:
            Math.min(99,immediate[i]*(1-weight)+(pressure[i]+exposure)*weight))-o.cost;
          if(value<=0)continue;
          values.set(o,value);
          const id=task(p);
          jobs.set(id,Math.max(jobs.get(id)||0,value));
        }
      }
      batches.push({normal,pins:pins.filter(o=>values.has(o))});
    }

    // Expand whole team assignments including an explicit hold for every
    // bot. Exhaust small combinations, bound the frontier for larger fights.
    const empty={choices:fixed,score:0,late:0,arrival:0,upkeep:0,ammo:0,load:0};
    const rank=(a,b)=>b.score-a.score||a.late-b.late||a.arrival-b.arrival||
      a.upkeep-b.upkeep||a.ammo-b.ammo||a.load-b.load||a.choices.length-b.choices.length;
    let frontier=[empty];
    const combinations=batches.reduce((n,g)=>n*(1+g.normal.length+g.pins.length),1);
    const width=combinations<=64?64:jobs.size?16:6;
    for(const {normal,pins} of batches){
      const next=frontier.slice();
      for(const state of frontier){
        const prior=state.choices;
        const legal=o=>(!o.requires||prior.includes(o.requires))&&!prior.some(a=>conflict(a,o));
        const candidates=normal.filter(legal);
        const gains=candidates.length?candidates[0].model.evaluate(prior,candidates):[];
        function add(o,gain,late=0,arrival=0,upkeep=0){
          next.push({choices:[...prior,o],score:state.score+gain,ammo:state.ammo+o.ammo,
            late:state.late+late,arrival:state.arrival+arrival,upkeep:state.upkeep+upkeep,
            load:state.load+(o.load||0)});
        }
        for(let i=0;i<candidates.length;i++){
          const o=candidates[i],gain=gains[i]-o.cost;
          if(gain>0)add(o,gain);
        }
        for(const o of pins){
          if(!legal(o))continue;
          const p=o.plan,id=task(p);
          const same=prior.filter(a=>a.plan?.pin&&task(a.plan)===id);
          if(same.length>1)continue;
          if(p.slotTicks==null){add(o,values.get(o));continue}
          const late=q=>q.deadline==null?0:Math.max(0,q.arrival-q.deadline-1e-8);
          const opening=q=>q.deadline==null?q.arrival:0;
          if(!same.length)add(o,jobs.get(id),late(p),opening(p),p.slotTicks);
          else{
            // Only the opener establishes the lane. The second shot can
            // lower future upkeep but cannot claim its coverage twice.
            const old=same[0].plan;
            const [first,last]=old.arrival<p.arrival?[old,p]:[p,old];
            add(o,0,late(first)-late(old),opening(first)-opening(old),last.slotTicks-old.slotTicks);
          }
        }
      }
      frontier=next.sort(rank).slice(0,width);
      if(!frontier.includes(empty))frontier.push(empty);
    }
    return tempo?tempo(frontier,settled):frontier[0].choices;
  }
  return {choose,model,denialTicks,holdsLine,overlap,setup};
})();
if(typeof module!=='undefined')module.exports=ArenaEscapeSearch;
