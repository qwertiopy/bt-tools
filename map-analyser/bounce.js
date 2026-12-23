// Coordinates and path lengths are in tiles. A route token encodes the
// ordered pair (reflector, destination) above the ordinary face indices.
const Bounce=(()=>{
  const tau=2*Math.PI,eps=1e-8;
  const parts=(id,n)=>id<n?[id]:[Math.floor(id/n)-1,id%n];
  const point=(p,d,t)=>[p[0]+t*d[0],p[1]+t*d[1]];
  const direction=a=>[Math.cos(a),Math.sin(a)];
  const mirror=(p,f)=>{
    const q=p.slice();
    q[f.axis]=2*f.c-p[f.axis];
    return q;
  };
  function create(model,radius=0,range=null){
    const geo=projectileGeometry(model.grid,radius),limit=model.radiusLimit(range);
    const faces=model.faces.map((f,id)=>({...f,id,c:geo.plane(f)})),n=faces.length;
    const vertices=faces.flatMap(f=>[f.lo,f.hi].map(u=>f.axis?[u,f.c]:[f.c,u]));
    // Include the intersections of inset planes at inside corners.
    if(radius)for(const [x,y] of model.corners)
      for(const dx of [-radius,radius])for(const dy of [-radius,radius])vertices.push([x+dx,y+dy]);
    function valid(p){
      return p&&geo.distance(p,1,0,eps*10)>eps;
    }
    function routes(p,target,only){
      const paths=[];
      if(!valid(p)||!valid(target))return paths;
      function add(end,f,q){
        const dx=end[0]-p[0],dy=end[1]-p[1],length=Math.hypot(dx,dy);
        if(length<=limit+eps&&length>eps&&geo.clear(p,q||target)&&(!q||geo.clear(q,target)))
          paths.push({face:f?.id,q,length,angle:(Math.atan2(dy,dx)*180/Math.PI+360)%360});
      }
      if(only===undefined||only===-1)add(target);
      if(only===-1)return paths;
      for(const f of only===undefined?faces:[faces[only]]){
        const a=f.axis,u=1-a;
        if((p[a]-f.c)*f.n<=eps||(target[a]-f.c)*f.n<=eps)continue;
        const end=mirror(target,f),t=(f.c-p[a])/(end[a]-p[a]);
        const q=p.slice();
        q[a]=f.c;q[u]+=t*(end[u]-p[u]);
        if(q[u]>f.lo+eps&&q[u]<f.hi-eps)add(end,f,q);
      }
      return paths;
    }

    // Partition rays at occlusion changes. For the second leg the source
    // is mirrored and only angles through the first visible span are swept.
    function sweep(origin,bank,start,end,visit){
      const cuts=[start,end],axis=bank?.axis;
      function cut(angle){
        angle=start+((angle-start)%tau+tau)%tau;
        if(angle>start+eps&&angle<end-eps)cuts.push(angle);
      }
      function vertex(v){
        if(!bank||(v[axis]-bank.c)*bank.n>=-eps)
          cut(Math.atan2(v[1]-origin[1],v[0]-origin[0]));
      }
      for(const v of vertices)vertex(v);
      if(radius)for(const [x,y] of model.corners){
        const dx=x-origin[0],dy=y-origin[1],dist=Math.hypot(dx,dy);
        if(dist<=radius)continue;
        const a=Math.atan2(dy,dx),h=Math.asin(radius/dist);
        cut(a-h);cut(a+h);
      }
      if(Number.isFinite(limit))for(const f of faces){
        const h=limit**2-(f.c-origin[f.axis])**2;
        if(h<=0)continue;
        for(const sign of [-1,1]){
          const v=origin.slice();
          v[f.axis]=f.c;v[1-f.axis]+=sign*Math.sqrt(h);
          if(v[1-f.axis]>=f.lo&&v[1-f.axis]<=f.hi)vertex(v);
        }
      }
      const near=d=>bank?(bank.c-origin[axis])/d[axis]:0;
      const travel=(d,t)=>t+geo.distance(point(origin,d,t),...d);
      cuts.sort((a,b)=>a-b);
      let current;
      for(let i=1;i<cuts.length;i++){
        const lo=cuts[i-1],hi=cuts[i];
        if(hi-lo<eps)continue;
        const d=direction((lo+hi)/2),t=near(d);
        if(t>=limit-eps)continue;
        const length=travel(d,t);
        if(length<=t+eps)continue;
        let id=-1;
        if(length<=limit+eps){
          const hit=point(origin,d,length);
          for(let a=0;a<2;a++){
            const normal=-Math.sign(d[a]),c=hit[a]-normal*radius;
            if(Math.abs(c-Math.round(c))>eps)continue;
            id=model.faceAt(a,Math.round(c),normal,hit[1-a]);
            if(id>=0)break;
          }
        }
        if(current&&current.id===id&&Math.abs(current.hi-lo)<eps)current.hi=hi;
        else{
          if(current)visit(current);
          current={id,lo,hi,origin,near,travel};
        }
      }
      if(current)visit(current);
    }
    function view(p,layer='combined',draw=true){
      const widths=new Map(),segments=new Map(),polygons=[],reflectors=[],direct=[],reflected=[];
      const banks=[];
      const result={widths,segments,polygons,reflectors,direct,reflected,banks};
      if(!valid(p)||!limit)return result;
      function record(span,bank){
        const {lo,hi,id,origin,near,travel}=span,f=faces[id];
        const key=bank?(bank.id+1)*n+id:id;
        if(f){
          widths.set(key,(widths.get(key)||0)+hi-lo);
        }
        if(!draw)return;
        const steps=f?1:Math.ceil((hi-lo)*180/Math.PI);
        // On a tangent the exact endpoint can jump to the next wall.
        const inset=f?0:Math.min(1e-6,(hi-lo)*.01);
        const poly=[];
        for(let i=0;i<=steps;i++){
          const d=direction(lo+(hi-lo)*i/steps);
          const sample=f?d:direction(lo+inset+(hi-lo-2*inset)*i/steps);
          const length=f?(f.c-origin[f.axis])/d[f.axis]:travel(sample,near(sample));
          poly.push(point(origin,d,Math.min(length,limit)));
        }
        if(f){
          if(!segments.has(key))segments.set(key,[]);
          segments.get(key).push(poly.slice());
        }
        if(bank)poly.push(...[hi,lo].map(a=>{const d=direction(a);return point(origin,d,near(d))}));
        else poly.push(p);
        polygons.push(poly);
        banks.push(bank?.id??-1);
        (bank?reflected:direct).push(poly);
      }
      sweep(p,null,0,tau,span=>{
        if(layer!=='reflected')record(span);
        const bank=faces[span.id];
        if(!bank||layer==='direct')return;
        const origin=mirror(p,bank),flip=bank.axis?0:Math.PI;
        let start=flip-span.hi;
        if(start < -Math.PI)start+=tau;
        const end=start+span.hi-span.lo;
        if(draw){
          const contact=a=>{
            const d=direction(a);
            return point(p,d,(bank.c-p[bank.axis])/d[bank.axis]);
          };
          reflectors.push({id:bank.id,lo:span.lo,hi:span.hi,a:contact(span.lo),b:contact(span.hi)});
        }
        sweep(origin,bank,start,end,s=>record(s,bank));
      });
      return result;
    }
    function signature(p,layer,threshold,sample=view(p,layer,false)){
      const ids=[];
      for(const [id,width] of sample.widths)
        if(width+eps>=threshold*Math.PI/180)ids.push(id);
      return ids.sort((a,b)=>a-b).join(',');
    }
    return {view,routes,signature,valid};
  }

  async function inspect(model,r,regionId,progress,cancelled){
    const engine=create(model,r.shotRadius,r.radius),region=r.regions[regionId];
    const cells=[],width=r.width*r.scale;
    for(let k=0;k<r.labels.length;k++)if(r.memberships[r.labels[k]]?.includes(regionId))cells.push(k);
    const polygons=[],best=new Map(),points=[region.representative];
    const count=Math.min(96,cells.length);
    for(let i=0;i<count;i++){
      const k=cells[Math.floor((i+.5)*cells.length/count)];
      const p=[(k%width+.5)/r.scale,(Math.floor(k/width)+.5)/r.scale];
      if(p[0]!==points[0][0]||p[1]!==points[0][1])points.push(p);
    }
    let samples=0,viewpointCount=0;
    for(const p of points){
      if(cancelled())throw Error('Region inspection cancelled.');
      if(++samples%8===0){
        progress({stage:'isovist',samples,fraction:samples/points.length});
        await new Promise(resolve=>setTimeout(resolve,0));
      }
      const atom=r.labels[Math.floor(p[1]*r.scale)*width+Math.floor(p[0]*r.scale)];
      const view=engine.view(p,r.layer);
      if(engine.signature(p,r.layer,r.threshold,view)!==r.atomSignatures[atom])continue;
      viewpointCount++;
      for(const poly of view.polygons)polygons.push(poly);
      for(const [id,width] of view.widths){
        const angle=width*180/Math.PI;
        if(angle<=(best.get(id)?.angle||0))continue;
        const ids=parts(id,r.faces.length);
        best.set(id,{faceIndex:id,face:{id:ids.map(i=>r.faces[i].id).join(' → ')},angle,point:p,
          segments:view.segments.get(id)});
      }
    }
    return {regionId,edges:[...best.values()],samples,approximate:true,
      isovist:{polygons,wallEdges:[],viewpointCount,approximate:true}};
  }
  return {create,parts,inspect};
})();
