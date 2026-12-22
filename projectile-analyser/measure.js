// The replay stores integer coordinates, with 100 units per block.
// Distances are signed so a path sampled inside a wall remains visible.
function contacts(grid,points,visit){
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i],c=points[i+1];
    const dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy);
    if(len<40)continue;
    const out=c&&Math.hypot(c.x-b.x,c.y-b.y);
    if(c&&out<40)continue;
    for(const vertical of [true,false]){
      const normal=(vertical?dx:dy)/len,tangent=(vertical?dy:dx)/len;
      const incidence=Math.abs(normal);
      if(incidence<.05)continue;
      if(c){
        const nx=(c.x-b.x)/out,ny=(c.y-b.y)/out;
        if(Math.hypot((vertical?nx:ny)+normal,(vertical?ny:nx)-tangent)>.06)continue;
      }
      const x=vertical?b.x:b.y,y=vertical?b.y:b.x;
      // Keep the contact clear of tile corners, even for the largest shots.
      if(y%100<30||y%100>70)continue;
      const line=Math.round(x/100),row=Math.floor(y/100),dir=Math.sign(normal);
      const wall=line-(dir<0?1:0);
      const tile=k=>vertical?grid[row]?.[k]:grid[k]?.[row];
      if(tile(wall)!==1||tile(wall-dir)!==0)continue;
      const gap=(100*line-x)*dir;
      visit(c?'bounce':'end',gap,incidence,dir);
    }
  }
}
function analyseReplay(data,visit){
  const maps=data.eventBuffer.filter(e=>e.event==='welcome'&&Array.isArray(e.data?.map?.map))
    .sort((a,b)=>a.timeOffset-b.timeOffset);
  if(!maps.length)throw Error('No map');
  let index=0;
  for(const frame of data.frames){
    while(maps[index+1]?.timeOffset<=frame.timeMs)index++;
    for(const path of frame.paths){
      contacts(maps[index].data.map.map,path.points,(...args)=>visit(path.typeCode,...args));
    }
  }
}

// Use the same frame validation as the player, without retaining tank snapshots.
function sample(data,decode=decodeFrame){
  if(!['1.0.2','1.0.3'].includes(data?.replayVersion)||!Array.isArray(data.binaryBuffer)||
     !data.binaryBuffer.length||!Array.isArray(data.eventBuffer))throw Error('Unsupported or empty replay');
  const result={skipped:0,frames:0,paths:0,groups:{}};
  // Some recordings add a single trailing byte to every packet. Accept
  // that variant only if the entire recording validates with that layout.
  const records=data.binaryBuffer;
  const first=records[0]?.data;
  result.trailer=false;
  if(records.length>=30&&Array.isArray(first)&&first.length>=6){
    try{decode(records[0])}catch(e){
      result.trailer=e.message==='truncated path header'&&records.every(record=>{
        const b=record?.data;
        return Array.isArray(b)&&b.length>=6&&Number.isInteger(b.at(-1))&&b.at(-1)>=0&&b.at(-1)<=255&&
          b[4+8*b[3]]===0;
      });
    }
  }
  function* frames(){
    let plain=0;
    for(const record of records){
      let frame;
      try{
        if(result.trailer){
          frame=decode({...record,data:record.data.slice(0,-1)});
          if(!frame.paths.length)plain++;
        }else frame=decode(record);
      }catch(e){
        if(result.trailer)throw Error('Inconsistent packet layout');
        result.skipped++;continue;
      }
      result.frames++;
      result.paths+=frame.paths.length;
      if(frame.paths.length)yield frame;
    }
    if(result.trailer&&plain<10)throw Error("Unconfirmed packet layout");
  }
  analyseReplay({eventBuffer:data.eventBuffer,frames:frames()},(code,kind,gap,incidence,dir)=>{
    const id=code+'-'+kind;
    const group=result.groups[id]??={hist:{},n:0,x:0,y:0,xx:0,xy:0};
    // With truncated coordinates the true gap is in [low,low+1].
    const low=gap-(dir>0?1:0);
    group.hist[low]=(group.hist[low]||0)+1;
    // Extrapolate to a grazing contact. Perpendicular shots can cross
    // farther into the wall in a single simulation step.
    if(incidence<.98){
      group.n++;
      group.x+=incidence;
      group.y+=low+.5;
      group.xx+=incidence*incidence;
      group.xy+=incidence*(low+.5);
    }
  });
  if(!result.frames)throw Error('No readable frames');
  return result;
}

function report(samples){
  const groups={};
  for(const sample of samples)for(const [id,g] of Object.entries(sample.groups)){
    (groups[id]??=[]).push(g);
  }
  return Object.entries(groups).sort().map(([id,parts])=>{
    const [code,kind]=id.split('-');
    const total={n:0,x:0,y:0,xx:0,xy:0},hist={};
    for(const g of parts){
      for(const k of Object.keys(total))total[k]+=g[k];
      for(const [k,v] of Object.entries(g.hist))hist[k]=(hist[k]||0)+v;
    }
    const count=Object.values(hist).reduce((a,b)=>a+b,0);
    let remaining=Math.ceil(.99*count),edge;
    for(const low of Object.keys(hist).map(Number).sort((a,b)=>a-b)){
      remaining-=hist[low];
      if(remaining<=0){edge=low+1;break}
    }
    const {n,x,y,xx,xy}=total;
    const denom=n*xx-x*x;
    const fit=n>=30&&denom>n*n*.01?(xx*y-x*xy)/denom:null;
    // Bounces provide direct evidence. Use endpoints only where repeated
    // bounces are rare and an impact normally terminates the path.
    const primary=kind===([6,7,8].includes(Number(code))?'end':'bounce');
    const radius=primary&&parts.length>=5&&fit>0&&Math.abs(edge-fit)<=1.25?fit:null;
    return {code:Number(code),kind,primary,files:parts.length,count,fitCount:n,edge,fit,radius,hist};
  });
}
if(typeof module!=='undefined')module.exports={contacts,analyseReplay,sample,report};
