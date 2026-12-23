// Gzip stream: little-endian JSON header length, UTF-8 header, packed rows.
// A missing row has length -1. An empty computed row has length zero.
const MatrixFile=(()=>{
  const headerLimit=128*1024*1024,rowLimit=1024*1024*1024;
  function check(ok){
    if(!ok)throw Error('Invalid or inconsistent position matrix.');
  }
  async function pack(map,r,rows){
    const lengths=r.regions.map(({id})=>rows[id]?.length??-1);
    const {grid,connectStraightEdges,classification,frame,layer,shotRadius,radius,threshold,scale,
      memberships,regions,zones,signatures,atomSignatures,rectangles,boundaries,overlapArea,
      uncoveredArea,maxDepth}=r;
    const result={grid,connectStraightEdges,classification,frame,layer,shotRadius,radius,threshold,scale,
      memberships,regions,zones,signatures,atomSignatures,rectangles,boundaries,overlapArea,
      uncoveredArea,maxDepth,zoneByAtom:Array.from(r.zoneByAtom)};
    const header=new TextEncoder().encode(JSON.stringify({version:1,map,result,lengths}));
    const size=new Uint8Array(4);
    new DataView(size.buffer).setUint32(0,header.length,true);
    if(header.length>headerLimit||lengths.reduce((s,n)=>s+Math.max(n,0),0)>rowLimit)
      throw Error('Matrix too large. Save fewer rows or use a coarser resolution.');
    const data=new Blob([size,header,...rows.filter(Boolean)]);
    return new Response(data.stream().pipeThrough(new CompressionStream('gzip'))).blob();
  }
  function restore(r,grid){
    check(JSON.stringify(grid)===JSON.stringify(r.grid));
    const model=new VisibilityModel(grid,r.connectStraightEdges);
    const {width,height,faces}=model,n=faces.length,s=r.scale;
    const integer=Number.isInteger,valid=(v,count)=>integer(v)&&v>=0&&v<count;
    const finite=v=>Number.isFinite(v)&&v>=0;
    check([2,4,8,16,32,64].includes(s)&&width*height*s*s<=16777216&&
      ['witness','shared-face'].includes(r.classification)&&['include','exclude'].includes(r.frame)&&
      ['direct','reflected','combined'].includes(r.layer)&&typeof r.connectStraightEdges==='boolean'&&
      [0,1,3,5,10,20].includes(r.threshold)&&(r.radius===null||finite(r.radius))&&
      finite(r.shotRadius)&&r.shotRadius<.5&&finite(r.overlapArea)&&finite(r.uncoveredArea)&&finite(r.maxDepth));
    const count=r.regions.length,atoms=r.memberships.length;
    check(Array.isArray(r.regions)&&count>0&&Array.isArray(r.memberships)&&atoms<=width*height*s*s&&
      Array.isArray(r.zones)&&r.zoneByAtom.length===atoms&&r.atomSignatures.length===atoms&&r.signatures.length===count);
    const ids=list=>Array.isArray(list)&&list.every(i=>valid(i,count));
    r.zones.forEach((z,i)=>check(z.id===i&&ids(z.ids)&&finite(z.area)));
    r.memberships.forEach((list,i)=>{
      check(ids(list)&&valid(r.zoneByAtom[i],r.zones.length)&&
        list.join(',')===r.zones[r.zoneByAtom[i]].ids.join(',')&&
        typeof r.atomSignatures[i]==='string'&&/^[0-9,]*$/.test(r.atomSignatures[i]));
    });
    const labels=new Int32Array(width*height*s*s).fill(-1);
    for(const {x,y,w,h,region} of r.rectangles){
      check(valid(region,atoms)&&[x,y,w,h].every(v=>finite(v)&&integer(v*s))&&w&&h&&x+w<=width&&y+h<=height);
      for(let j=y*s;j<(y+h)*s;j++)for(let i=x*s;i<(x+w)*s;i++){
        const k=j*width*s+i;
        check(labels[k]===-1&&grid[Math.floor(j/s)][Math.floor(i/s)]!=='#');
        labels[k]=region;
      }
    }
    for(let k=0;k<labels.length;k++)check(labels[k]>=0||grid[Math.floor(k/(width*s*s))][Math.floor(k/s)%width]==='#');
    for(const b of r.boundaries)check(Array.isArray(b)&&b.length===4&&b.every(finite));
    r.regions.forEach((region,id)=>{
      const p=region.representative;
      check(region.id===id&&region.signature===id&&finite(region.area)&&ids(region.neighbours)&&
        Array.isArray(p)&&p.length===2&&p.every(finite)&&p[0]<width&&p[1]<height&&
        r.memberships[labels[Math.floor(p[1]*s)*width*s+Math.floor(p[0]*s)]]?.includes(id)&&
        Array.isArray(r.signatures[id])&&r.signatures[id].every(v=>valid(v,n*(n+1))));
    });
    return {...r,width,height,labels,faces,minSize:1/s,zoneByAtom:Int32Array.from(r.zoneByAtom),approximate:true};
  }
  async function unpack(file,parse){
    const reader=file.stream().pipeThrough(new DecompressionStream('gzip')).getReader();
    let chunk=new Uint8Array(),pos=0;
    async function take(size){
      const bytes=new Uint8Array(size);
      for(let offset=0;offset<size;){
        if(pos===chunk.length){
          const next=await reader.read();
          check(!next.done);chunk=next.value;pos=0;
        }
        const n=Math.min(size-offset,chunk.length-pos);
        bytes.set(chunk.subarray(pos,pos+n),offset);
        pos+=n;offset+=n;
      }
      return bytes;
    }
    try{
      const size=new DataView((await take(4)).buffer).getUint32(0,true);
      check(size>0&&size<=headerLimit);
      const {version,map,result,lengths}=JSON.parse(new TextDecoder().decode(await take(size)));
      check(version===1&&Array.isArray(lengths)&&lengths.length===result.regions.length);
      const input=parse(JSON.stringify(map)),r=restore(result,input.grid),rows=[];
      let total=0;
      for(const length of lengths){
        check(Number.isInteger(length)&&length>=-1);
        if(length===-1){rows.push(null);continue}
        total+=length;
        check(total<=rowLimit&&length<=lengths.length*(20+5*r.faces.length));
        const row=await take(length);
        PositionMatrix.scan(row,lengths.length,r.faces.length);
        rows.push(row);
      }
      check(pos===chunk.length&&(await reader.read()).done);
      return {input,r,rows};
    }finally{await reader.cancel().catch(()=>{})}
  }
  return {pack,unpack};
})();
