// Run with node tools/verify-rapid.mjs. This is an offline check, never
// part of the frame loop. One bit per reachable keyboard position.
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import fan from '../arena/rapid-fan.js';
import projectiles from '../shared/projectiles.js';

const rad=Math.PI/180,step=246/120,speed=725/120;
const reach=27+projectiles.projectileRadius(3),muzzle=20;

function covered(l,h,near,far,slopes,padding){
  const a=(l+h)/2*rad,d=(near+far)/2;
  const da=(h-l)/2*rad,dd=(far-near)/2;
  const x=d*Math.cos(a),y=d*Math.sin(a);
  const rays=fan.offsets(a,d).map((offset,i)=>({
    dx:Math.cos(a+offset),dy:Math.sin(a+offset),variation:da*slopes[i]
  }));
  // Until the fastest possible approach, start from the entire reachable
  // square. Including extra cells can only make this test more conservative.
  const start=Math.max(0,Math.floor((near-muzzle-Math.SQRT2*reach)/(speed+Math.SQRT2*step)));
  let rows=Array(2*start+1).fill((1n<<BigInt(2*start+1))-1n);
  for(let t=start+1;t<=110;t++){
    const next=Array(2*t+1).fill(0n);
    for(let i=0;i<rows.length;i++){
      const bits=rows[i]|(rows[i]<<1n)|(rows[i]<<2n);
      next[i]|=bits;
      next[i+1]|=bits;
      next[i+2]|=bits;
    }
    const r=muzzle+t*speed;
    for(const {dx,dy,variation} of rays){
      const u=r*dx-x,v=r*dy-y;
      // Bound the displacement across the entire parameter rectangle:
      // range change, common rotation, then the interpolated wing angle.
      const error=dd+Math.hypot(u,v)*da+r*variation+1e-7;
      const radius=(reach-padding-error)/step;
      if(radius<=0)continue;
      const col=t+u/step,row=t+v/step;
      const left=Math.max(0,Math.floor(col-radius)+1),right=Math.min(2*t,Math.ceil(col+radius)-1);
      if(left>right)continue;
      const mask=~(((1n<<BigInt(right-left+1))-1n)<<BigInt(left));
      for(let j=Math.max(0,Math.floor(row-radius)+1);j<=Math.min(2*t,Math.ceil(row+radius)-1);j++)
        next[j]&=mask;
    }
    if(!next.some(Boolean))return true;
    rows=next;
  }
  return false;
}

export function verify(near=0,far=fan.limit,padding=0){
  let checks=0;
  function check(l,h,b,e,slopes){
    checks++;
    if(covered(l,h,b,e,slopes,padding))return;
    assert.ok(h-l>1e-6||e-b>1e-5,'Uncertified bearing '+l+' at '+b+' units');
    if((h-l)*4>e-b){
      check(l,(l+h)/2,b,e,slopes);
      check((l+h)/2,h,b,e,slopes);
    }else{
      check(l,h,b,(b+e)/2,slopes);
      check(l,h,(b+e)/2,e,slopes);
    }
  }
  // Partition at every discontinuity. Each closed cell is checked with
  // its own one-sided offsets, so both possible seam values are safe.
  function cuts(l,h,values){
    return [...new Set([l,h,...values.filter(x=>x>l&&x<h)])].sort((a,b)=>a-b);
  }
  for(let i=1;i<fan.angles.length;i++){
    const lo=fan.angles[i-1],hi=fan.angles[i];
    const slope=j=>Math.abs((hi[j]-lo[j])/(hi[0]-lo[0]));
    const slopes=[slope(2),slope(1),0,slope(3),slope(4)];
    const bearings=cuts(lo[0],hi[0],fan.bands.flatMap(([a,b])=>[a,b]));
    for(let j=1;j<bearings.length;j++){
      const l=bearings[j-1],h=bearings[j];
      const bands=fan.bands.filter(([a,b])=>a<h&&b>l);
      const ranges=cuts(near,far,bands.flatMap(([,,b,e])=>[b,e]));
      if(near===far)ranges.push(far);
      for(let k=1;k<ranges.length;k++)check(l,h,ranges[k-1],ranges[k],slopes);
    }
  }
  return checks;
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  console.log('Verified',verify(),'interval checks through',fan.limit/100,'blocks.');
}
