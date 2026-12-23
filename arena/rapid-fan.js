// Open-space five-rapid fan, tuned for the 120 Hz keyboard movement grid.
// Square tanks and independent movement on each axis break rotational
// symmetry. Fold the bearing into one octant and reflect the wings back.
// tools/verify-rapid.mjs checks the full intervals, including their seams.
const RapidFan=(()=>{
  const limit=316;
  const rad=Math.PI/180;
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
  return {limit,offsets,angles,bands};
})();
if(typeof module!=='undefined')module.exports=RapidFan;
