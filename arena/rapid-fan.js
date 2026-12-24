// Open-space rapid walls, tuned for the 120 Hz movement grid.
// Square tanks and independent movement on each axis break rotational
// symmetry. Fold the bearing into one octant and reflect the wings back.
// tools/verify-rapid.mjs checks the full intervals, including their seams.
const RapidFan=(()=>{
  const limit=316;
  const rad=Math.PI/180;
  // node tools/verify-rapid.mjs --axis. Rows start at five shots, with
  // one candidate per 5 world units from 150 to 900. Values are adjacent
  // angles in thousandths of a degree, verified only at exact grid points.
  const axisSteps=[
    [20193,19543,18933,18361,17818,16839,16387,15958,15552,15167,14529,14118,13800,13496,
      13206,12685,12405,11877,11473,11266,10987,10687,10507,10333,10165,10003,9846,9673,
      9403,9265,9130,8999,8872,8747,8513,8399,8289,8182,7975,7875,7778,7684],
    [7425,7339,7254,7172,7092,7013,6862,6788,6716,6646,6577,6429],
    [6318,6255,6194,6076,6018,5962,5907,5792,5739,5687,5587,5538],
    [5450,5404,5358,5314,5270,5184,5130,5056,5016,4977,4938,4899,4853],
    [4792,4721,4686,4652,4619,4586,4518,4486,4423,4393,4362,4333],
    [4276,4247,4219,4163,4130,4083,4056,4031,4005,3980,3956,3907],
    [3860,3837,3814,3769,3746,3724,3702,3659,3639,3618,3597,3577,3557],
    [3498,3479,3441,3424,3424,3386,3368,3351,3333,3299,3282,3265],
    [3214,3198,3182,3165,3150,3120,3105,3090,3074,3059,3031,3017],
    [2987,2960,2960,2932,2919,2906,2893,2879,2854,2841,2829]
  ];
  function axisWall(distance){
    // The certified all-bearing cutoff falls between grid points.
    if(Math.abs(distance-limit)<1e-7)return {count:5,step:8.629*rad};
    let i=Math.ceil((distance-150-1e-7)/5);
    if(i<0)return;
    for(let n=0;n<axisSteps.length;n++){
      const row=axisSteps[n];
      if(i<row.length)return {count:n+5,step:row[i]*rad/1000};
      i-=row.length;
    }
  }
  const table=typeof module==='undefined'?RapidTable:require('./rapid-table.js');
  // Mirror all eight octants. Each cell covers its whole closed interval.
  // Bits 24..27 are the count, 14..23 the final tick, 0..13 the angular
  // step in hundredths of a degree. A zero cell has no proven spread.
  function lookup(angle,distance,fractional=false,gridOnly=false){
    const bearing=Math.abs(angle/rad-90*Math.round(angle/rad/90));
    if(distance<=0||distance>table.cells.length*table.stride/(2*table.sectors))return;
    // Stabilize exact seams after a rotate/translate round trip. The
    // tolerance is well inside the generator's collision margin.
    const row=Math.max(0,Math.ceil((distance-1e-9)/table.stride)-1);
    const col=Math.min(table.sectors-1,Math.floor(bearing+1e-10));
    let cell=table.cells[(row*table.sectors+col)*2+Number(fractional)];
    const onAxis=!gridOnly&&bearing<1e-10;
    const exactRange=Math.abs(distance-5*Math.round(distance/5))<1e-8;
    if(onAxis&&exactRange&&fractional)cell=table.botAxis[Math.round(distance/5)-30]||cell;
    let count=cell>>>24,tick=(cell>>>14)&1023,step=(cell&16383)*rad/100;
    if(onAxis&&!fractional&&(exactRange||Math.abs(distance-limit)<1e-8)){
      const exact=axisWall(distance);
      if(exact){
        count=exact.count;step=exact.step;
        tick=Math.ceil((distance+30)/(725/120-Math.SQRT2*246/120));
      }
    }
    if(!gridOnly&&!fractional&&distance<=limit){
      const wings=offsets(angle,distance);
      if(count!==5||4*step<wings[4]-wings[0])return {angles:wings,tick:110};
    }
    if(count)return {angles:Array.from({length:count},(_,i)=>(i-(count-1)/2)*step),tick};
  }
  // Bearing, inner/outer offsets toward the nearest axis, then away (degrees).
  const angles=[
    [0,8,16,8,16],
    [10,8.48,16.98,8,15.9],
    [15,8.78,17.67,8.05,15.9],
    [18,8.89,18,8.12,15.96],
    [20,8.93,18.13,8.2,16.27],
    [23,9.01,18.46,8.23,16.8],
    [25,9.08,18.61,8.25,17.1],
    [27,9.18,18.79,8.25,17.5],
    [30,9.23,18.99,8.24,17.9],
    [35,9.35,19.15,8.3,18.4],
    [40,9.36,19.24,8.6,18.8],
    [45,9.42,19.32,9.42,19.32]
  ];
  // Close to the cutoff, a single tick changes which diagonal escapes
  // are possible. These narrow bands adjust the axis-side pair only.
  // [bearing min/max, distance min/max in units, corrections in 0.01°]
  const bands=[
    [20,21.5,311.0625,316,5,5],
    [21.5,23,311.0625,316,-5,0],
    [23,24,311.0625,316,-3,0],
    [25.5,26,313.53125,316,-10,-10],
    [26,26.5,313.53125,316,-5,0],
    [26.5,26.75,315.3828125,316,-12,-16],
    [26.5,26.625,314.765625,315.3828125,-15,-15],
    [26.625,26.75,314.765625,315.3828125,-12,-12],
    [26.75,27,315.3828125,316,-12,-12],
    [26.75,27,314.765625,315.3828125,-10,-10],
    [27,27.375,314.765625,316,-3,-6],
    [27,27.375,313.53125,314.765625,-10,0],
    [27.375,27.75,313.53125,316,-7,-3],
    [27.75,27.9375,314.765625,316,-5,0],
    [28.125,28.5,313.53125,316,-15,-15],
    [27.75,28.5,311.0625,313.53125,-5,0],
    [28.5,30,311.0625,316,-10,-5]
  ];
  function offsets(angle,distance){
    distance=Math.min(distance,limit); // Roundoff at the inclusive cutoff.
    const signed=angle/rad-90*Math.round(angle/rad/90);
    const bearing=Math.min(45,Math.abs(signed));
    let i=1;
    while(angles[i][0]<bearing)i++;
    const lo=angles[i-1],hi=angles[i];
    const t=(bearing-lo[0])/(hi[0]-lo[0]);
    const interpolate=j=>lo[j]+t*(hi[j]-lo[j]);
    let inner=interpolate(1),outer=interpolate(2);
    for(const [a,b,l,h,x,y] of bands){
      if(bearing>=a&&bearing<b&&distance>=l&&distance<=h){
        inner+=x/100;
        outer+=y/100;
        break;
      }
    }
    const wings=[-outer,-inner,0,interpolate(3),interpolate(4)];
    if(signed<0)wings.reverse();
    return wings.map(value=>value*(signed<0?-rad:rad));
  }
  // A tank crossing the segment between simultaneous rays at time t
  // must be within the reachable square on BOTH world axes. Bound the
  // latest crossing radius on each axis, then require the whole segment
  // to be covered at the nearest collision tick (at most half a tick away).
  function sealedPair(u,v,dx,dy,speed,step,width,x,y){
    let far=Infinity;
    for(const [p,l,h] of [[x,u,dx],[y,v,dy]]){
      const sign=l<0?-1:1;
      const rate=Math.min(sign*l,sign*h)-step/speed;
      if(rate>0)far=Math.min(far,Math.max(20,(sign*p-20*step/speed)/rate));
    }
    // Each half of the chord belongs to its nearer shot.
    return Number.isFinite(far)&&
      far*Math.abs(dx-u)+step+speed*Math.max(Math.abs(dx),Math.abs(u))<width&&
      far*Math.abs(dy-v)+step+speed*Math.max(Math.abs(dy),Math.abs(v))<width;
  }
  function spacing(angle,distance,speed,step,width,count,x,y){
    function sealed(gap){
      let u,v;
      for(let i=0;i<count;i++){
        const a=angle+Math.atan2((i-(count-1)/2)*gap,distance);
        const dx=Math.cos(a),dy=Math.sin(a);
        if(i&&!sealedPair(u,v,dx,dy,speed,step,width,x,y))return false;
        u=dx;v=dy;
      }
      return true;
    }
    let lo=0,hi=width;
    for(let i=0;i<16;i++){
      const gap=(lo+hi)/2;
      if(sealed(gap))lo=gap;
      else hi=gap;
    }
    return Math.max(.01,lo);
  }
  // Reachable keyboard positions relative to the target at launch. Every
  // tick dilates the surviving cells by the nine possible inputs, then
  // removes strict hits at that tick. Ignoring tank obstacles only adds
  // escapes. Projectile paths, including wall collisions, come from Arena.
  function guarantees(target,paths,step,horizon){
    if(!paths.length||horizon<1||horizon>1000)return false;
    // Cheap counterexamples first. A surviving straight run disproves
    // the wall immediately. Passing this filter alone never certifies it.
    for(const vx of [-step,step,0])for(const vy of [-step,step,0]){
      let hit=false;
      for(const {points,offset,reach} of paths){
        for(let t=Math.max(1,target.shield);t<=horizon;t++){
          const p=points[offset+t-1];
          if(!p)break;
          if(Math.abs(p.x-target.x-vx*t)<reach&&Math.abs(p.y-target.y-vy*t)<reach){
            hit=true;
            break;
          }
        }
        if(hit)break;
      }
      if(!hit)return false;
    }
    const size=2*horizon+3,mid=horizon+1;
    let rows=Array(size).fill(0n),next=rows.slice();
    rows[mid]=1n<<BigInt(mid);
    let lo=mid,hi=mid;
    for(let t=1;t<=horizon;t++){
      // Reuse identical rows across large rectangular stretches.
      let last=-1n,bits=0n;
      for(let y=lo-1;y<=hi+1;y++){
        const adjacent=rows[y-1]===rows[y]&&rows[y]===rows[y+1]?rows[y]:rows[y-1]|rows[y]|rows[y+1];
        if(adjacent!==last){
          last=adjacent;
          bits=adjacent|(adjacent>>1n)|(adjacent<<1n);
        }
        next[y]=bits;
      }
      lo--;hi++;
      if(t>=target.shield)for(const {points,offset,reach} of paths){
        const p=points[offset+t-1];
        if(!p)continue;
        const x=p.x-target.x,y=p.y-target.y,r=reach-1e-7;
        const bottom=Math.max(lo,mid+Math.ceil((y-r)/step));
        const top=Math.min(hi,mid+Math.floor((y+r)/step));
        if(bottom>top||Math.abs(x)>step*t+r)continue;
        const left=Math.max(0,mid+Math.ceil((x-r)/step)),right=mid+Math.floor((x+r)/step);
        const keep=~(((1n<<BigInt(right-left+1))-1n)<<BigInt(left));
        for(let i=bottom;i<=top;i++)next[i]&=keep;
      }
      rows.fill(0n,lo,hi+1);
      const swap=rows;rows=next;next=swap;
      while(lo<=hi&&!rows[lo])lo++;
      if(lo>hi)return true;
      while(!rows[hi])hi--;
    }
    return false;
  }
  return {limit,offsets,angles,bands,lookup,sealedPair,spacing,guarantees};
})();
if(typeof module!=='undefined')module.exports=RapidFan;
