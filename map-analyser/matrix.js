// Sampled, directional position compatibility. Row format is independent of
// the DOM so the analyser worker and future Arena consumers can share it.
const PositionMatrix=(()=>{
  function samples(r){
    const cells=r.regions.map(()=>[]),w=r.width*r.scale;
    for(let k=0;k<r.labels.length;k++){
      const atom=r.labels[k];
      if(atom>=0)for(const id of r.memberships[atom])cells[id].push(k);
    }
    return cells.map(list=>{
      const count=Math.min(list.length,4);
      return Array.from({length:count},(_,i)=>{
        const k=list[Math.floor((i+.5)*list.length/count)];
        return [(k%w+.5)/r.scale,(Math.floor(k/w)+.5)/r.scale];
      });
    });
  }
  // Scan the polygon including its edges. At a shared boundary the
  // point-ray check resolves grazing shots and finite face endpoints.
  function raster(poly,bins,scale,visit){
    let low=Infinity,high=-Infinity;
    for(const p of poly){low=Math.min(low,p[1]);high=Math.max(high,p[1])}
    const ends=[],eps=1e-7;
    for(let k=Math.max(0,Math.ceil(low*scale-.5-eps));k<=high*scale-.5+eps&&k<bins.length;k++){
      const line=bins[k];
      if(!line.length)continue;
      const y=(k+.5)/scale;
      ends.length=0;
      for(let i=0,j=poly.length-1;i<poly.length;j=i++){
        const a=poly[i],b=poly[j];
        if(Math.abs(a[1]-y)<eps){
          ends.push(a[0],a[0]);
          if(Math.abs(b[1]-y)<eps){
            const left=Math.min(a[0],b[0])-eps,right=Math.max(a[0],b[0])+eps;
            for(const t of line)if(t.x>=left&&t.x<=right)visit(t,true);
          }
        }
        if((a[1]>y)!==(b[1]>y))ends.push(a[0]+(b[0]-a[0])*(y-a[1])/(b[1]-a[1]));
      }
      ends.sort((a,b)=>a-b);
      for(let e=0;e+1<ends.length;e+=2){
        let l=0,h=line.length;
        while(l<h){
          const mid=(l+h)>>1;
          if(line[mid].x<ends[e]-eps)l=mid+1;else h=mid;
        }
        while(l<line.length&&line[l].x<=ends[e+1]+eps){
          const t=line[l++];
          visit(t,t.x<=ends[e]+eps||t.x>=ends[e+1]-eps||Math.abs(y-high)<eps||Math.abs(y-low)<eps);
        }
      }
    }
  }
  function create(r){
    const model=new VisibilityModel(r.grid,r.connectStraightEdges);
    const engine=Bounce.create(model,r.shotRadius,r.radius);
    const points=samples(r),bins=Array.from({length:r.scale*r.height},()=>[]);
    points.forEach((list,id)=>list.forEach(([x,y],j)=>{
      if(engine.valid([x,y]))bins[Math.floor(y*r.scale)].push({x,y,id,j});
    }));
    for(const line of bins)line.sort((a,b)=>a.x-b.x);
    function row(source){
      const hits=new Map();
      for(const [i,p] of points[source].entries()){
        const view=engine.view(p);
        // The virtual shooter points along the final, incoming direction.
        for(let k=0;k<view.polygons.length;k++){
          const poly=view.polygons[k],bank=view.banks[k],f=model.faces[bank];
          const origin=p.slice();
          if(f)origin[f.axis]=2*(f.c+f.n*r.shotRadius)-p[f.axis];
          raster(poly,bins,r.scale,(t,boundary)=>{
                if(t.id===source)return;
                if(boundary&&!engine.routes(p,[t.x,t.y],bank).length)return;
                const dx=t.x-origin[0],dy=t.y-origin[1],length=Math.hypot(dx,dy);
                if(length<1e-8)return;
                let h=hits.get(t.id);
                if(!h){
                  h={direct:0,bounce:0,min:Infinity,max:0,directions:0,faces:new Set()};
                  hits.set(t.id,h);
                }
                h[f?'bounce':'direct']|=1<<(i*4+t.j);
                if(f)h.faces.add(bank);
                h.min=Math.min(h.min,length);h.max=Math.max(h.max,length);
                h.directions|=1<<(Math.round(Math.atan2(dy,dx)*8/Math.PI)&15);
          });
        }
      }
      return encode(hits);
    }
    return {row,points};
  }

  // Delta-coded target IDs, two 4 × 4 reachability masks, lengths in
  // hundredths of a tile, 16 incoming directions and reflecting face IDs.
  function encode(hits){
    const out=[];
    function put(n){
      while(n>=128){out.push(128|(n&127));n>>>=7}
      out.push(n);
    }
    let previous=-1;
    for(const id of [...hits.keys()].sort((a,b)=>a-b)){
      const h=hits.get(id);
      put(id-previous);previous=id;
      for(const n of [h.direct,h.bounce,Math.round(h.min*100),Math.round(h.max*100),h.directions])
        out.push(n&255,n>>8);
      put(h.faces.size);
      for(const face of h.faces)put(face);
    }
    return Uint8Array.from(out);
  }
  function scan(bytes,count,faceCount,visit){
    let i=0,id=-1;
    function read(){
      let value=0;
      for(let shift=0;shift<=28&&i<bytes.length;shift+=7){
        const b=bytes[i++];
        value+=(b&127)*2**shift;
        if(b<128)return value;
      }
      throw Error('Invalid matrix integer.');
    }
    const word=()=>bytes[i++]|bytes[i++]<<8;
    while(i<bytes.length){
      const delta=read();
      id+=delta;
      if(!delta||id>=count||i+10>=bytes.length)throw Error('Invalid matrix target.');
      const direct=word(),bounce=word(),min=word(),max=word(),directions=word(),n=read();
      if(!directions||!(direct|bounce)||min>max||n>faceCount||!!bounce!==!!n)throw Error('Invalid matrix route.');
      const faces=[];
      for(let k=0;k<n;k++){
        const face=read();
        if(face>=faceCount)throw Error('Invalid reflector.');
        faces.push(face);
      }
      if(visit?.(id,{direct,bounce,min:min/100,max:max/100,directions,faces}))return;
    }
  }
  function coverage(mask,count){
    let union=0,common=false;
    const all=(1<<count)-1;
    for(let i=0;i<4;i++){
      const targets=(mask>>(4*i))&all;
      union|=targets;
      if(targets===all)common=true;
    }
    return {fraction:union.toString(2).replaceAll('0','').length/count,common};
  }
  function lookup(r,rows,points,a,b){
    if(!rows[a])return undefined;
    let hit=null;
    scan(rows[a],points.length,r.faces.length,(id,h)=>{
      if(id===b){
        const count=points[b].length;
        hit={...h,...coverage(h.direct|h.bounce,count),
          directCoverage:coverage(h.direct,count),bounceCoverage:coverage(h.bounce,count)};
      }
      return id>=b;
    });
    return hit;
  }
  function crossfire(a,b){
    let spread=0;
    for(let i=0;i<16;i++)if(a&(1<<i))for(let j=0;j<16;j++)if(b&(1<<j)){
      const diff=Math.abs(i-j);
      spread=Math.max(spread,Math.min(diff,16-diff)*22.5);
    }
    return spread;
  }
  return {samples,create,scan,lookup,coverage,crossfire};
})();
