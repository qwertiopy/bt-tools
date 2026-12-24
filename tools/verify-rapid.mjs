// Run with node tools/verify-rapid.mjs. This is an offline check, never
// part of the frame loop. One bit per reachable keyboard position.
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import fan from '../arena/rapid-fan.js';
import projectiles from '../shared/projectiles.js';

const rad=Math.PI/180,step=246/120,speed=725/120;
const reach=27+projectiles.projectileRadius(3),muzzle=20;

function covered(l,h,near,far,slopes,padding,trial){
  const a=(l+h)/2*rad,d=(near+far)/2;
  const da=(h-l)/2*rad,dd=(far-near)/2;
  const x=d*Math.cos(a),y=d*Math.sin(a);
  const rays=(trial?.offsets??fan.offsets(a,d)).map((offset,i)=>({
    dx:Math.cos(a+offset),dy:Math.sin(a+offset),variation:da*slopes[i]
  }));
  // Until the fastest possible approach, start from the entire reachable
  // square. Including extra cells can only make this test more conservative.
  const start=Math.max(0,Math.floor((near-muzzle-Math.SQRT2*reach)/(speed+Math.SQRT2*step)));
  let rows=Array(2*start+1).fill((1n<<BigInt(2*start+1))-1n);
  const end=trial?.end??110;
  for(let t=start+1;t<=end;t++){
    const next=Array(2*t+1).fill(0n);
    for(let i=0;i<rows.length;i++){
      const bits=rows[i]|(rows[i]<<1n)|(rows[i]<<2n);
      next[i]|=bits;
      next[i+1]|=bits;
      next[i+2]|=bits;
    }
    const r=muzzle+t*speed;
    for(const [index,{dx,dy,variation}] of rays.entries()){
      const u=r*dx-x,v=r*dy-y;
      // Bound the displacement across the entire parameter rectangle:
      // range change, common rotation, then the interpolated wing angle.
      const error=dd+Math.hypot(u,v)*da+r*variation+1e-7;
      const radius=(trial?.errors?reach+error+r*trial.errors[index]:reach-padding-error)/step;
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

// Cross-check the generated row-hull solver with exact position bitsets.
// The full interval errors remain inside the hitbox, including both seams.
export function verifyCell(bearing,angleRadius,distance,depthRadius,angles,end,fractional){
  return covered(bearing-angleRadius,bearing+angleRadius,distance-depthRadius,distance+depthRadius,
    angles.map(()=>0),fractional?step/2:0,{offsets:angles,end});
}

export function verifyAxis(){
  for(const d of [316,...Array.from({length:151},(_,i)=>150+i*5)]){
    for(const fractional of [false,true]){
      const wall=fan.lookup(0,d,fractional);
      assert.ok(wall&&verifyCell(0,0,d,0,wall.angles,wall.tick,fractional),'Axis at '+d);
    }
  }
}

// For equal angular steps, rule out a whole interval with one escape.
// Enlarge each hitbox by the maximum drift of that ray over the interval.
// A survivor then evades every spread in it, even at a discontinuity.
export function upperStep(distance,number=5,low=0,high=180/(number-1)){
  const end=1+Math.ceil((distance+Math.SQRT2*reach-muzzle)/(speed-Math.SQRT2*step));
  const indices=Array.from({length:number},(_,i)=>i-(number-1)/2);
  function reject(l,h){
    const trial={end,offsets:indices.map(i=>i*(l+h)*rad/2),
      errors:indices.map(i=>Math.abs(i)*(h-l)*rad/2)};
    if(!covered(0,0,distance,distance,indices,0,trial))return 0;
    if(h-l<1e-6)return h;
    const mid=(l+h)/2;
    return reject(mid,h)||reject(l,mid);
  }
  return reject(low,high);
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
  if(process.argv.includes('--grid')){
    const {default:table}=await import('../arena/rapid-table.js');
    let verified=0;
    verifyAxis();
    for(let i=0;i<table.cells.length;i++){
      if(!table.cells[i])continue;
      const a=(i>>1)%table.sectors+.5,d=(Math.floor(i/(2*table.sectors))+.5)*table.stride;
      const fractional=!!(i&1),wall=fan.lookup(a*rad,d,fractional,true);
      assert.ok(verifyCell(a,.5,d,table.stride/2,wall.angles,wall.tick,fractional),'Bad cell '+i);
      verified++;
    }
    console.log('Verified',verified,'whole cells and all exact axis entries.');
  }else if(process.argv.includes('--axis')){
    // First promising step for each distance. The live planner must
    // still prove the actual launch including off-axis teammates and cover.
    for(let n=5,d=150;n<=15&&d<=900;n++){
      const start=d,table=[];
      for(;d<=900;d+=5){
        const upper=upperStep(d,n);
        if(!upper)break;
        let gap=Math.floor(upper*1000);
        while(gap&&!verifyCell(0,0,d,0,Array.from({length:n},(_,j)=>(j-(n-1)/2)*gap*rad/1000),300,false))gap--;
        if(!gap)break;
        table.push(gap);
      }
      console.log(n,start,table.join(','));
    }
  }else console.log('Verified',verify(),'interval checks through',fan.limit/100,'blocks.');
}
