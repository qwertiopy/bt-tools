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
  const span=(lo,hi)=>hi<lo?0n:((1n<<BigInt(hi-lo+1))-1n)<<BigInt(lo);
  function model({start,velocity,reaction,horizon,step,move,forecast,beamGap,
                  walls=[],width=Infinity,height=Infinity,half=27}){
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
        for(let t=Math.max(1+delay,start.shield||0);t<=horizon;t++){
          const q=points[offset+t-1-delay];
          if(!q)break;
          const centre=prefix[t]||p,k=Math.max(0,t-lead);
          if(Math.abs(centre.x-q.x)>=reach+k*step||Math.abs(centre.y-q.y)>=reach+k*step)continue;
          if(!k){add(t,r,r,1n<<BigInt(r));continue}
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
    // Re-run movement with each proposed barrier in place. Count the
    // exits still closed after crossing, including paths that reopen.
    function containment(prior,options){
      const previous=prior.map(o=>o.events(api));
      const arrival=Math.max(...options.map(o=>o.plan.time+o.delay));
      const measure=new Uint8Array(horizon+1);
      const end=Math.min(horizon,arrival+48);
      for(let t=arrival;t<end;t+=12)measure[t]=1;
      measure[end]=1;
      const checkpoints={measure,end};
      const immediate=evaluate(prior,options,checkpoints);
      const {base}=checkpoints;
      const pressure=options.map((o,i)=>{
        if(!immediate[i]||!base[end])return 0;
        const remaining=simulate([...previous,o.events(api)],null,end,measure);
        if(!remaining[end])return 100;
        let removed=0,n=0;
        for(let t=arrival;t<=end;t++)if(measure[t]){
          removed+=1-remaining[t]/base[t];
          n++;
        }
        return 100*removed/n;
      });
      return {immediate,pressure};
    }
    const api={live,hazards,simulate,evaluate,finishes,containment};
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
  function choose(groups){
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
    return frontier[0].choices;
  }
  return {choose,model,denialTicks,overlap};
})();
if(typeof module!=='undefined')module.exports=ArenaEscapeSearch;
