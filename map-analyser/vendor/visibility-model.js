// VISIBILITY_ENGINE_START
class VisibilityModel {
  constructor(grid, connectStraightEdges = true) {
    this.connectStraightEdges = connectStraightEdges;
    if (!Array.isArray(grid) || !grid.length || grid.length > 128 || !grid[0].length || grid[0].length > 128 || !grid.every(row => typeof row === 'string' && row.length === grid[0].length && /^[#.R]+$/.test(row))) throw new Error('Use a rectangular grid up to 128 × 128 tiles, containing # (wall), . (floor), and R (passable roof).');
    this.grid = grid.slice(); this.width = grid[0].length; this.height = grid.length;
    this.floor = []; const groups = new Map();
    const sites=new Map();
    const add = (axis, c, n, lo) => { for(const u of [lo,lo+1]){const p=axis===0?[c,u]:[u,c];sites.set(p.join(','),p);} const key = `${axis},${c},${n}`; if (!groups.has(key)) groups.set(key, {axis, c, n, spans: []}); groups.get(key).spans.push(lo); };
    for (let y = 0; y < this.height; y++) for (let x = 0; x < this.width; x++) if (!this.solid(x,y)) {
      this.floor.push([x,y]);
      if (this.solid(x-1,y)) add(0,x,1,y);
      if (this.solid(x+1,y)) add(0,x+1,-1,y);
      if (this.solid(x,y-1)) add(1,y,1,x);
      if (this.solid(x,y+1)) add(1,y+1,-1,x);
    }
    if (!this.floor.length) throw new Error('The map must contain at least one floor or roof tile.');
    this.faces = []; this.lookup = new Map(); const corners = new Map();
    for (const [key, group] of groups) {
      group.spans.sort((a,b)=>a-b); const indices = []; let lo = group.spans[0], hi = lo+1;
      const finish = () => {
        const index = this.faces.length, face = {axis:group.axis,c:group.c,n:group.n,lo,hi,id:`V${index+1}`};
        this.faces.push(face); indices.push(index);
        for (const v of [lo,hi]) { const p = face.axis===0?[face.c,v]:[v,face.c]; corners.set(p.join(','),p); }
      };
      for (const value of group.spans.slice(1)) { if (connectStraightEdges && value===hi) hi++; else { finish(); lo=value; hi=value+1; } }
      finish(); this.lookup.set(key,indices);
    }
    this.corners = [...corners.values()];
    this.features=[];
    for(const [key,point]of sites){
      const walls=[];for(const dx of [-1,0])for(const dy of [-1,0]){const x=point[0]+dx,y=point[1]+dy;if(x>=0&&y>=0&&x<this.width&&y<this.height&&this.grid[y][x]==='#')walls.push([x,y]);}
      // A shared site is a classification feature only when it lies on an exposed boundary.
      // The face geometry stays merged; no internal reflecting edge is introduced.
      if(walls.length>=2){const contact=walls.length===2?(Math.abs(walls[0][0]-walls[1][0])+Math.abs(walls[0][1]-walls[1][1])===1?'side':'diagonal'):'multiple';this.features.push({id:this.features.length,kind:'edge',point,walls,contact});}
      else if(corners.has(key))this.features.push({id:this.features.length,kind:'corner',point,walls,contact:null});
    }
    // Wall structures include both side-sharing and diagonal contacts.
    this.wallStructures=new Int32Array(this.width*this.height);this.wallStructures.fill(-1);
    this.structures=[{id:0,exterior:true,tiles:0}];const visited=new Uint8Array(this.wallStructures.length);
    for(let y=0;y<this.height;y++)for(let x=0;x<this.width;x++)if(this.solid(x,y)&&!visited[y*this.width+x]){
      const stack=[[x,y]],tiles=[];let exterior=false;visited[y*this.width+x]=1;
      while(stack.length){const [cx,cy]=stack.pop();tiles.push([cx,cy]);if(cx===0||cy===0||cx===this.width-1||cy===this.height-1)exterior=true;
        for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const nx=cx+dx,ny=cy+dy;if(nx>=0&&ny>=0&&nx<this.width&&ny<this.height&&this.solid(nx,ny)&&!visited[ny*this.width+nx]){visited[ny*this.width+nx]=1;stack.push([nx,ny]);}}
      }
      const id=exterior?0:this.structures.length;if(exterior)this.structures[0].tiles+=tiles.length;else this.structures.push({id,exterior:false,tiles:tiles.length});
      for(const [cx,cy]of tiles)this.wallStructures[cy*this.width+cx]=id;
    }
    this.faceStructures=this.faces.map(f=>{const x=f.axis===0?(f.n===1?f.c-1:f.c):f.lo,y=f.axis===1?(f.n===1?f.c-1:f.c):f.lo;return x<0||y<0||x>=this.width||y>=this.height?0:this.wallStructures[y*this.width+x];});
    for(const feature of this.features)feature.structure=feature.walls.length?this.wallStructures[feature.walls[0][1]*this.width+feature.walls[0][0]]:0;
  }
  solid(x,y) { return x<0 || y<0 || x>=this.width || y>=this.height || this.grid[y][x]==='#'; }
  faceAt(axis,c,n,u) {
    const indices = this.lookup.get(`${axis},${c},${n}`) || [];
    return indices.find(i => this.faces[i].lo-1e-8 <= u && u <= this.faces[i].hi+1e-8) ?? -1;
  }
  firstFace(p, angle) {
    const dx=Math.cos(angle), dy=Math.sin(angle), sx=Math.sign(dx), sy=Math.sign(dy);
    let x=Math.floor(p[0]), y=Math.floor(p[1]);
    const txStep=Math.abs(dx)>1e-12?1/Math.abs(dx):Infinity, tyStep=Math.abs(dy)>1e-12?1/Math.abs(dy):Infinity;
    let tx=txStep===Infinity?Infinity:((sx>0?x+1:x)-p[0])/dx, ty=tyStep===Infinity?Infinity:((sy>0?y+1:y)-p[1])/dy;
    for (let k=0;k<this.width+this.height+4;k++) {
      if (Math.abs(tx-ty)<1e-10) {
        if (this.solid(x+sx,y) || this.solid(x+sx,y+sy)) {
          const f=this.faceAt(0,sx>0?x+1:x,-sx,p[1]+tx*dy); if (f>=0) return f;
        }
        if (this.solid(x,y+sy) || this.solid(x+sx,y+sy)) {
          const f=this.faceAt(1,sy>0?y+1:y,-sy,p[0]+ty*dx); if (f>=0) return f;
        }
        x+=sx; y+=sy; tx+=txStep; ty+=tyStep;
      } else if (tx<ty) {
        if (this.solid(x+sx,y)) return this.faceAt(0,sx>0?x+1:x,-sx,p[1]+tx*dy);
        x+=sx; tx+=txStep;
      } else {
        if (this.solid(x,y+sy)) return this.faceAt(1,sy>0?y+1:y,-sy,p[0]+ty*dx);
        y+=sy; ty+=tyStep;
      }
    }
    throw new Error('Visibility ray failed to reach a boundary.');
  }
  radiusLimit(value=null){
    if(value===null||value===undefined||value===''||value===Infinity)return Infinity;
    const radius=Number(value);if(!Number.isFinite(radius)||radius<0)throw new Error('Visibility radius must be a non-negative number of tiles, or blank for unlimited.');return radius;
  }
  visibleAngles(p,radius=Infinity) {
    radius=this.radiusLimit(radius);if(radius===0)return new Float64Array(this.faces.length);const arcs=new Map();
    const radiusArc=id=>{
      if(arcs.has(id))return arcs.get(id);const f=this.faces[id],other=1-f.axis,distance=Math.abs(f.c-p[f.axis]);
      if(distance>=radius){arcs.set(id,null);return null;}
      const reach=Math.sqrt(Math.max(0,radius*radius-distance*distance)),lo=Math.max(f.lo,p[other]-reach),hi=Math.min(f.hi,p[other]+reach);
      if(hi<=lo){arcs.set(id,null);return null;}
      const a=f.axis===0?[f.c,lo]:[lo,f.c],b=f.axis===0?[f.c,hi]:[hi,f.c],start=Math.atan2(a[1]-p[1],a[0]-p[0]),end=Math.atan2(b[1]-p[1],b[0]-p[0]);
      const delta=Math.atan2(Math.sin(end-start),Math.cos(end-start)),arc=[Math.min(start,start+delta),Math.max(start,start+delta)];arcs.set(id,arc);return arc;
    };
    const tau=Math.PI*2, angles=[0,tau];
    for (const c of this.corners) { let a=Math.atan2(c[1]-p[1],c[0]-p[0]); if(a<0)a+=tau; angles.push(a); }
    angles.sort((a,b)=>a-b); const cuts=angles.filter((a,i)=>!i || a-angles[i-1]>1e-11), widths=new Float64Array(this.faces.length);
    for(let i=1;i<cuts.length;i++) {
      const span=cuts[i]-cuts[i-1]; if(span<=1e-11)continue;
      const face=this.firstFace(p,(cuts[i]+cuts[i-1])/2);
      if(face<0)throw new Error('Visibility ray has no exposed boundary.');
      if(!Number.isFinite(radius))widths[face]+=span;
      else{const arc=radiusArc(face);if(arc){const shift=Math.round(((cuts[i]+cuts[i-1])/2-(arc[0]+arc[1])/2)/tau)*tau;widths[face]+=Math.max(0,Math.min(cuts[i],arc[1]+shift)-Math.max(cuts[i-1],arc[0]+shift));}}
    }
    return widths;
  }
  visibleSite(p,q) {
    const d=[q[0]-p[0],q[1]-p[1]],distance=Math.hypot(...d);if(distance<1e-10)return false;
    const id=this.firstFace(p,Math.atan2(d[1],d[0]));if(id<0)return false;const face=this.faces[id];
    if(Math.abs(d[face.axis])<1e-12)return false;
    return Math.abs((face.c-p[face.axis])/d[face.axis]-1)*distance<=1e-8;
  }
  visibleCorners(p){const ids=[];for(let i=0;i<this.corners.length;i++)if(this.visibleSite(p,this.corners[i]))ids.push(i);return ids;}
  visibleFeatures(p){return this.features.filter(f=>this.visibleSite(p,f.point));}
  cornerSignature(p,radius=Infinity){radius=this.radiusLimit(radius);return this.features.filter(f=>f.kind==='corner'&&(!Number.isFinite(radius)||Math.hypot(f.point[0]-p[0],f.point[1]-p[1])<=radius+1e-8)&&this.visibleSite(p,f.point)).map(f=>'C'+f.id).join(',');}

  visibleSegments(p) {
    const tau=Math.PI*2,angles=[0,tau],pieces=Array.from({length:this.faces.length},()=>[]);
    for(const c of this.corners){let a=Math.atan2(c[1]-p[1],c[0]-p[0]);if(a<0)a+=tau;angles.push(a);}
    angles.sort((a,b)=>a-b);const cuts=angles.filter((a,i)=>!i||a-angles[i-1]>1e-11);
    for(let i=1;i<cuts.length;i++){
      if(cuts[i]-cuts[i-1]<=1e-11)continue;
      const id=this.firstFace(p,(cuts[i]+cuts[i-1])/2),f=this.faces[id],other=1-f.axis;
      const endpoint=angle=>{
        const d=[Math.cos(angle),Math.sin(angle)],t=(f.c-p[f.axis])/d[f.axis];
        return Math.max(f.lo,Math.min(f.hi,p[other]+t*d[other]));
      };
      const a=endpoint(cuts[i-1]),b=endpoint(cuts[i]);if(Math.abs(b-a)>1e-9)pieces[id].push([Math.min(a,b),Math.max(a,b)]);
    }
    return pieces.map(spans=>{
      spans.sort((a,b)=>a[0]-b[0]);const merged=[];
      for(const span of spans){const last=merged[merged.length-1];if(last&&span[0]<=last[1]+1e-8)last[1]=Math.max(last[1],span[1]);else merged.push(span.slice());}
      return merged;
    });
  }

  // Sample the union of the point isovists belonging to a position.
  async positionIsovist(candidates,edges,progress=()=>{},cancelled=()=>false){
    const points=new Map();
    const pick=(list,limit)=>{
      const n=Math.min(list.length,limit);
      for(let i=0;i<n;i++){
        const p=list[n===1?0:Math.round(i*(list.length-1)/(n-1))];
        points.set(p.map(v=>v.toFixed(10)).join(','),p);
      }
    };
    pick(candidates,128);
    pick([...new Map(edges.map(e=>[e.point.map(v=>v.toFixed(10)).join(','),e.point])).values()],128);
    const polygons=[],faceSpans=this.faces.map(()=>[]),tau=2*Math.PI;
    const same=(a,b)=>a&&b&&Math.hypot(a[0]-b[0],a[1]-b[1])<1e-9;
    let done=0;
    for(const p of points.values()){
      if(cancelled())throw new Error('Region inspection cancelled.');
      const intervals=[],visible=this.visibleSegments(p);
      for(let id=0;id<visible.length;id++){
        const f=this.faces[id],point=u=>f.axis===0?[f.c,u]:[u,f.c];
        for(const [lo,hi] of visible[id]){
          let a=point(lo),b=point(hi);
          const cross=(a[0]-p[0])*(b[1]-p[1])-(a[1]-p[1])*(b[0]-p[0]);
          if(Math.abs(cross)<1e-12)continue;
          if(cross<0)[a,b]=[b,a];
          let angle=Math.atan2(a[1]-p[1],a[0]-p[0]);if(angle<0)angle+=tau;
          intervals.push({angle,a,b});faceSpans[id].push([lo,hi]);
        }
      }
      // Angular order preserves occlusion jumps along radial boundaries.
      intervals.sort((a,b)=>a.angle-b.angle);
      const poly=[];
      for(const {a,b} of intervals)for(const q of [a,b])if(!same(poly.at(-1),q))poly.push(q);
      if(same(poly[0],poly.at(-1)))poly.pop();
      if(poly.length>=3)polygons.push(poly);
      if(++done%8===0){progress({stage:'isovist',samples:done,fraction:done/points.size});await new Promise(resolve=>setTimeout(resolve,0));}
    }
    const wallEdges=[];
    for(let id=0;id<faceSpans.length;id++){
      const f=this.faces[id],point=u=>f.axis===0?[f.c,u]:[u,f.c],merged=[];
      for(const span of faceSpans[id].sort((a,b)=>a[0]-b[0])){
        const last=merged.at(-1);
        if(last&&span[0]<=last[1]+1e-8)last[1]=Math.max(last[1],span[1]);
        else merged.push(span.slice());
      }
      for(const [lo,hi] of merged)wallEdges.push([point(lo),point(hi)]);
    }
    return {polygons,wallEdges,viewpointCount:points.size,approximate:true};
  }

  async inspectRegion(result,regionId,progress=()=>{},cancelled=()=>false) {
    if(result.memberships&&(result.layer!=='direct'||result.shotRadius))
      return Bounce.inspect(this,result,regionId,progress,cancelled);
    const region=result.regions[regionId];if(!region)throw new Error('Select an existing visibility region.');
    const radius=this.radiusLimit(result.radius),cornerMode=result.classification==='corners',angleMode=result.classification==='angle-union'||!!result.memberships,signature=result.signatures[region.signature].join(','),faceIndices=cornerMode||angleMode?[]:result.signatures[region.signature].slice(),faceSet=new Set(faceIndices),scale=result.scale,width=result.width*scale,height=result.height*scale;
    const cache=new Map(),best=new Map(),acceptedPoints=[],budget=20000;let samples=0,budgetReached=false;
    const belongs=id=>result.memberships?result.memberships[id]?.includes(regionId):id===regionId;
    const contains=p=>{
      if(p[0]<=0||p[1]<=0||p[0]>=result.width||p[1]>=result.height)return false;
      const touching=v=>Math.abs(v-Math.round(v))<1e-9?[Math.round(v)-1,Math.round(v)]:[Math.floor(v)];
      return touching(p[0]*scale).every(x=>touching(p[1]*scale).every(y=>x>=0&&y>=0&&x<width&&y<height&&belongs(result.labels[y*width+x])));
    };
    const at=p=>{
      if(!contains(p))return null;const key=p.map(v=>v.toFixed(10)).join(',');if(cache.has(key))return cache.get(key);
      if(samples>=budget){budgetReached=true;return null;}samples++;
      const widths=this.visibleAngles(p),localWidths=Number.isFinite(radius)&&!cornerMode?this.visibleAngles(p,radius):widths,ids=[],minimum=result.threshold*Math.PI/180;
      for(let i=0;i<localWidths.length;i++)if(localWidths[i]>1e-10&&localWidths[i]+1e-10>=minimum)ids.push(i);
      if(result.memberships){
        const atom=result.labels[Math.floor(p[1]*scale)*width+Math.floor(p[0]*scale)];
        if(result.atomSignatures[atom]!==ids.join(',')){cache.set(key,null);return null;}
      }
      if(!angleMode&&!(cornerMode&&result.structuralMerge)&&(cornerMode?this.cornerSignature(p,radius):ids.join(','))!==signature){cache.set(key,null);return null;}
      if(cornerMode||angleMode)for(let i=0;i<widths.length;i++)if(widths[i]>1e-10&&!faceSet.has(i)){faceSet.add(i);faceIndices.push(i);}
      cache.set(key,widths);acceptedPoints.push(p.slice());
      for(const id of faceIndices){const old=best.get(id);if(!old||widths[id]>old.width+1e-12)best.set(id,{point:p.slice(),width:widths[id]});}
      return widths;
    };
    if(region.representative)at(region.representative);
    const indices=[];for(let k=0;k<result.labels.length;k++)if(belongs(result.labels[k]))indices.push(k);
    const stride=Math.max(1,Math.ceil(indices.length/1000)),inset=1e-4/scale;
    for(let k=0;k<indices.length;k+=stride){
      if(cancelled())throw new Error('Region inspection cancelled.');
      const index=indices[k],x=(index%width)/scale,y=Math.floor(index/width)/scale,s=1/scale;
      for(const p of [[x+s/2,y+s/2],[x+inset,y+inset],[x+s-inset,y+inset],[x+inset,y+s-inset],[x+s-inset,y+s-inset]])at(p);
      if(k%(stride*20)===0){progress({stage:'sampling',samples,fraction:.5*k/indices.length});await new Promise(resolve=>setTimeout(resolve,0));}
    }
    const coverageCandidates=acceptedPoints.slice();
    let refined=0;
    for(const id of faceIndices){
      if(cancelled())throw new Error('Region inspection cancelled.');
      for(let step=result.minSize/2;step>=result.minSize/1024&&!budgetReached;step/=2){
        for(let pass=0;pass<2;pass++){
          const origin=best.get(id)?.point;if(!origin)break;
          for(const [dx,dy]of [[-1,-1],[0,-1],[1,-1],[-1,0],[1,0],[-1,1],[0,1],[1,1]])at([origin[0]+dx*step,origin[1]+dy*step]);
        }
      }
      refined++;progress({stage:'refining',samples,fraction:.5+.5*refined/Math.max(1,faceIndices.length)});await new Promise(resolve=>setTimeout(resolve,0));
    }
    const edges=[];
    for(const id of faceIndices){
      const found=best.get(id);if(!found)throw new Error('No matching observer sample found. Reanalyse the map at a finer resolution.');
      const f=this.faces[id],spans=this.visibleSegments(found.point)[id],point=u=>f.axis===0?[f.c,u]:[u,f.c];
      const segments=spans.map(([lo,hi])=>[point(lo),point(hi)]);
      if(segments.length)edges.push({faceIndex:id,face:f,point:found.point,angle:found.width*180/Math.PI,segments,ends:[segments[0][0],segments[segments.length-1][1]]});
    }
    const isovist=await this.positionIsovist(coverageCandidates,edges,progress,cancelled);
    return {regionId,edges,isovist,samples,budgetReached,approximate:true};
  }

  signature(p, threshold, classification='edges',radius=Infinity) {
    if(classification==='corners')return this.cornerSignature(p,radius);
    const widths=this.visibleAngles(p,radius), ids=[], minimum=threshold*Math.PI/180;
    for(let i=0;i<widths.length;i++)if(widths[i]>1e-10 && widths[i]+1e-10>=minimum)ids.push(i);
    return ids.join(',');
  }
  redundantCornerGain(from,to,visibleStructures){
    const old=new Set(from);
    return to.every(token=>old.has(token)||visibleStructures.has(this.features[Number(token.slice(1))].structure));
  }
  async chainCornerRegions(labels,regions,signatures,leaves,leafIndices,scale,radius,progress,cancelled){
    const width=this.width*scale,height=this.height*scale,parent=Int32Array.from({length:regions.length},(_,i)=>i),supports=new Map(),pairs=new Set();let unions=0;
    const root=i=>{let k=i;while(parent[k]!==k)k=parent[k];while(parent[i]!==i){const next=parent[i];parent[i]=k;i=next;}return k;};
    const support=leafId=>{
      if(!supports.has(leafId)){const l=leaves[leafId],p=[l.x+l.s/2,l.y+l.s/2],widths=this.visibleAngles(p,radius),set=new Set();for(let i=0;i<widths.length;i++)if(widths[i]>1e-10)set.add(this.faceStructures[i]);supports.set(leafId,set);}
      return supports.get(leafId);
    };
    const compare=(a,b)=>{
      const ra=labels[a],rb=labels[b];if(ra<0||rb<0||root(ra)===root(rb))return;
      const la=leafIndices[a],lb=leafIndices[b],key=la<lb?`${la},${lb}`:`${lb},${la}`;if(pairs.has(key))return;pairs.add(key);
      const ca=signatures[regions[ra].signature],cb=signatures[regions[rb].signature];
      // Check introductions in both directions, then intentionally take transitive closure.
      if(this.redundantCornerGain(ca,cb,support(la))&&this.redundantCornerGain(cb,ca,support(lb))){const aRoot=root(ra),bRoot=root(rb);parent[Math.max(aRoot,bRoot)]=Math.min(aRoot,bRoot);unions++;}
    };
    for(let y=0;y<height;){
      if(cancelled())throw new Error('Analysis cancelled.');const until=performance.now()+12;
      while(y<height&&performance.now()<until){for(let x=0;x<width;x++){const k=y*width+x;if(x+1<width)compare(k,k+1);if(y+1<height)compare(k,k+width);}y++;}
      progress({stage:'chaining',fraction:y/height,samples:supports.size,merged:unions});await new Promise(resolve=>setTimeout(resolve,0));
    }
    if(cancelled())throw new Error('Analysis cancelled.');
    const merged=[],byRoot=new Map(),remap=new Int32Array(regions.length),cornerSets=[];
    for(const region of regions){const r=root(region.id);if(!byRoot.has(r)){byRoot.set(r,merged.length);merged.push({id:merged.length,signature:-1,area:0,neighbours:[],baseRegions:0});cornerSets.push(new Set());}
      const id=byRoot.get(r);remap[region.id]=id;merged[id].area+=region.area;merged[id].baseRegions++;for(const token of signatures[region.signature])cornerSets[id].add(token);
    }
    const signatureIndex=new Map(signatures.map((tokens,i)=>[tokens.join(','),i]));
    for(const r of merged){const tokens=[...cornerSets[r.id]].sort((a,b)=>Number(a.slice(1))-Number(b.slice(1))),key=tokens.join(',');if(!signatureIndex.has(key)){signatureIndex.set(key,signatures.length);signatures.push(tokens);}r.signature=signatureIndex.get(key);r.structures=[...new Set(tokens.map(token=>this.features[Number(token.slice(1))].structure))].sort((a,b)=>a-b);}
    for(let i=0;i<labels.length;i++)if(labels[i]>=0)labels[i]=remap[labels[i]];
    return {regions:merged,mergedTransitions:unions,supportSamples:supports.size};
  }


  // Perpendicular faces may chain only around a common physical square.
  angleTopology(){
    const tiles=new Map(),links=this.faces.map(()=>[]),opposites=this.faces.map(()=>new Set());
    for(let id=0;id<this.faces.length;id++){
      const f=this.faces[id],fixed=f.n===1?f.c-1:f.c;
      for(let u=f.lo;u<f.hi;u++){
        const x=f.axis===0?fixed:u,y=f.axis===1?fixed:u;
        if(x<0||y<0||x>=this.width||y>=this.height||this.grid[y][x]!=='#')continue;
        const key=y*this.width+x;if(!tiles.has(key))tiles.set(key,[]);
        tiles.get(key).push(id);
      }
    }
    for(const ids of tiles.values())for(let i=0;i<ids.length;i++)for(let j=i+1;j<ids.length;j++){
      const a=ids[i],b=ids[j],fa=this.faces[a],fb=this.faces[b];
      if(fa.axis===fb.axis){
        if(fa.n!==fb.n){opposites[a].add(b);opposites[b].add(a);}
        continue;
      }
      const q=fa.axis===0?[fa.c,fb.c]:[fb.c,fa.c];
      // Both finite faces must reach the actual corner of the square.
      if(q[1-fa.axis]<fa.lo||q[1-fa.axis]>fa.hi||q[1-fb.axis]<fb.lo||q[1-fb.axis]>fb.hi)continue;
      links[a].push({id:b,q});links[b].push({id:a,q});
    }
    return {links,opposites};
  }
  angleWitnesses(p,ids,radius,topology){
    const exposed=new Set(ids),witnesses=new Map(),spans=this.visibleSegments(p);
    radius=this.radiusLimit(radius);
    const reaches=(id,q)=>{
      const f=this.faces[id],u=q[1-f.axis],distance=Math.abs(f.c-p[f.axis]);
      if(distance>=radius)return false;
      const reach=Number.isFinite(radius)?Math.sqrt(Math.max(0,radius*radius-distance*distance)):Infinity;
      const lo=p[1-f.axis]-reach,hi=p[1-f.axis]+reach;
      return spans[id].some(s=>{const a=Math.max(lo,s[0]),b=Math.min(hi,s[1]);return b-a>1e-9&&a<=u+1e-8&&b>=u-1e-8;});
    };
    for(const a of ids){
      const supported=new Set();
      for(const {id:b,q} of topology.links[a]){
        if(exposed.has(b)&&reaches(a,q)&&reaches(b,q))supported.add(b);
      }
      witnesses.set(a,supported);
    }
    return witnesses;
  }
  async chainAngleRegions(labels,regions,signatures,leaves,leafIndices,scale,radius,progress,cancelled){
    const topology=this.angleTopology(),width=this.width*scale,height=this.height*scale;
    const parent=Int32Array.from({length:regions.length},(_,i)=>i),sets=regions.map(r=>new Set(signatures[r.signature])),cache=new Map(),pairs=new Set();
    let unions=0,rejected=0;
    const root=i=>{while(parent[i]!==i){parent[i]=parent[parent[i]];i=parent[i];}return i;};
    const support=(leaf,id)=>{
      if(!cache.has(leaf)){const l=leaves[leaf];cache.set(leaf,this.angleWitnesses([l.x+l.s/2,l.y+l.s/2],signatures[regions[id].signature],radius,topology));}
      return cache.get(leaf);
    };
    const redundant=(before,after,w)=>after.every(id=>before.includes(id)||before.some(old=>after.includes(old)&&w.get(id)?.has(old)));
    const compare=(a,b)=>{
      const ra=labels[a],rb=labels[b];if(ra<0||rb<0)return;
      const x=root(ra),y=root(rb);if(x===y)return;
      const la=leafIndices[a],lb=leafIndices[b],key=la<lb?la+':'+lb:lb+':'+la;
      if(pairs.has(key))return;pairs.add(key);
      const ca=signatures[regions[ra].signature],cb=signatures[regions[rb].signature];
      if(!redundant(ca,cb,support(lb,rb))||!redundant(cb,ca,support(la,ra)))return;
      const small=sets[x].size<=sets[y].size?sets[x]:sets[y],big=small===sets[x]?sets[y]:sets[x];
      for(const id of small)for(const other of topology.opposites[id])if(big.has(other)){rejected++;return;}
      const keep=Math.min(x,y),drop=Math.max(x,y);
      for(const id of sets[drop])sets[keep].add(id);
      sets[drop].clear();parent[drop]=keep;unions++;
    };
    for(let y=0;y<height;){
      if(cancelled())throw new Error('Analysis cancelled.');const until=performance.now()+12;
      while(y<height&&performance.now()<until){for(let x=0;x<width;x++){const k=y*width+x;if(x+1<width)compare(k,k+1);if(y+1<height)compare(k,k+width);}y++;}
      progress({stage:'chaining',fraction:y/height,samples:cache.size,merged:unions});await new Promise(resolve=>setTimeout(resolve,0));
    }
    if(cancelled())throw new Error('Analysis cancelled.');
    const merged=[],byRoot=new Map(),remap=new Int32Array(regions.length),signatureIndex=new Map(signatures.map((v,i)=>[v.join(','),i]));
    for(const region of regions){
      const r=root(region.id);
      if(!byRoot.has(r)){
        const ids=[...sets[r]].sort((a,b)=>a-b),key=ids.join(',');
        if(!signatureIndex.has(key)){signatureIndex.set(key,signatures.length);signatures.push(ids);}
        byRoot.set(r,merged.length);merged.push({id:merged.length,signature:signatureIndex.get(key),area:0,neighbours:[],baseRegions:0});
      }
      const id=byRoot.get(r);remap[region.id]=id;merged[id].area+=region.area;merged[id].baseRegions++;
    }
    for(let i=0;i<labels.length;i++)if(labels[i]>=0)labels[i]=remap[labels[i]];
    return {regions:merged,mergedTransitions:unions,supportSamples:cache.size,angleRejected:rejected};
  }

  async analyse(options={}, progress=()=>{}, cancelled=()=>false) {
    if(PositionCover.active(options.classification)){
      const bank=options.layer&&options.layer!=='direct'||options.shotRadius?
        Bounce.create(this,options.shotRadius,options.radius):null;
      const base=await this.analyse({...options,bank,classification:'edges'},progress,cancelled);
      return PositionCover.build({...base,grid:this.grid},options,progress,cancelled);
    }
    const radius=this.radiusLimit(options.radius),classification=options.classification??'edges',threshold=classification==='corners'?0:Number(options.threshold ?? 0), minSize=Number(options.minSize ?? .25);
    if(!['edges','corners','angle-union'].includes(classification))throw new Error('Choose edge, corner or angle-union classification.');
    if(!Number.isFinite(threshold)||threshold<0||threshold>90||![.5,.25,.125,.0625,.03125,.015625].includes(minSize))throw new Error('Choose an exposure angle from 0° to 90° and a supported resolution.');
    const structuralMerge=classification==='corners'&&options.structuralMerge!==false,angleMerge=classification==='angle-union';
    const scale=1/minSize, width=this.width*scale, height=this.height*scale;
    if(width*height>16777216)throw new Error("Resolution exceeds the dense-grid memory limit. Choose a coarser resolution or a smaller map.");
    const pending=this.floor.map(([x,y])=>({x,y,s:1})), leaves=[], cache=new Map(); let area=0,samples=0;
    const at=p=>{ const key=p.map(v=>v.toFixed(8)).join(','); if(!cache.has(key)){ cache.set(key,options.bank?options.bank.signature(p,options.layer||'direct',threshold):this.signature(p,threshold,classification,radius)); samples++; } return cache.get(key); };
    while(pending.length) {
      if(cancelled())throw new Error('Analysis cancelled.');
      const until=performance.now()+12;
      while(pending.length && performance.now()<until) {
        const node=pending.pop(),{x,y,s}=node,centre=at([x+s/2,y+s/2]);
        let split=s>.5;
        if(s>minSize && !split) {
          const inset=s*1e-4;
          for(const p of [[x+inset,y+inset],[x+s-inset,y+inset],[x+inset,y+s-inset],[x+s-inset,y+s-inset]])if(at(p)!==centre){split=true;break;}
        }
        if(split && s>minSize)for(const [dx,dy]of [[0,0],[.5,0],[0,.5],[.5,.5]])pending.push({x:x+s*dx,y:y+s*dy,s:s/2});
        else{leaves.push({...node,signature:centre});area+=s*s;}
      }
      progress({stage:'sampling',fraction:area/this.floor.length,samples,leaves:leaves.length});
      await new Promise(resolve=>setTimeout(resolve,0));
    }
    if(cancelled())throw new Error('Analysis cancelled.');
    progress({stage:'merging',fraction:1,samples,leaves:leaves.length});
    const signatures=[], signatureIndex=new Map(), cells=new Int32Array(width*height),leafIndices=structuralMerge||angleMerge?new Int32Array(width*height):null;cells.fill(-1);
    for(let leafId=0;leafId<leaves.length;leafId++){const leaf=leaves[leafId];
      if(!signatureIndex.has(leaf.signature)){signatureIndex.set(leaf.signature,signatures.length);signatures.push(leaf.signature?leaf.signature.split(',').map(value=>classification==='corners'?value:Number(value)):[]);}
      const id=signatureIndex.get(leaf.signature),x0=Math.round(leaf.x*scale),y0=Math.round(leaf.y*scale),size=Math.round(leaf.s*scale);
      for(let y=y0;y<y0+size;y++){cells.fill(id,y*width+x0,y*width+x0+size);if(leafIndices)leafIndices.fill(leafId,y*width+x0,y*width+x0+size);}
    }
    const labels=new Int32Array(cells.length);labels.fill(-1);const queue=new Int32Array(cells.length);let regions=[];
    for(let start=0;start<cells.length;start++)if(cells[start]>=0 && labels[start]<0) {
      const id=regions.length,signature=cells[start];let head=0,tail=1,count=0;queue[0]=start;labels[start]=id;
      const region={id,signature,area:0,neighbours:[]};
      while(head<tail) {
        const k=queue[head++],x=k%width,y=Math.floor(k/width);count++;
        for(const n of [x? k-1:-1,x+1<width?k+1:-1,y?k-width:-1,y+1<height?k+width:-1])if(n>=0 && labels[n]<0 && cells[n]===signature){labels[n]=id;queue[tail++]=n;}
      }
      region.area=count/(scale*scale);regions.push(region);
    }
    const baseRegionCount=regions.length;let mergedTransitions=0,supportSamples=0,angleRejected=0;
    if(structuralMerge){const chained=await this.chainCornerRegions(labels,regions,signatures,leaves,leafIndices,scale,radius,progress,cancelled);regions=chained.regions;mergedTransitions=chained.mergedTransitions;supportSamples=chained.supportSamples;}
    if(angleMerge){const chained=await this.chainAngleRegions(labels,regions,signatures,leaves,leafIndices,scale,radius,progress,cancelled);regions=chained.regions;mergedTransitions=chained.mergedTransitions;supportSamples=chained.supportSamples;angleRejected=chained.angleRejected;}
    const rectangles=[],active=new Map(),neighbours=regions.map(()=>new Set());
    for(let y=0;y<height;y++) {
      const next=new Map();
      for(let x=0;x<width;) {
        const id=labels[y*width+x],start=x;while(x<width && labels[y*width+x]===id)x++;
        if(id<0)continue;
        const key=`${id},${start},${x}`,old=active.get(key);
        if(old){old.h+=1/scale;next.set(key,old);}else{const rect={region:id,x:start/scale,y:y/scale,w:(x-start)/scale,h:1/scale};rectangles.push(rect);next.set(key,rect);}
      }
      active.clear();for(const [key,value]of next)active.set(key,value);
    }
    const boundaries=[];
    for(let y=0;y<=height;y++)for(let x=0;x<width;) {
      const above=y?labels[(y-1)*width+x]:-1,below=y<height?labels[y*width+x]:-1;
      if(above===below){x++;continue;}const start=x;
      while(x<width && (y?labels[(y-1)*width+x]:-1)===above && (y<height?labels[y*width+x]:-1)===below)x++;
      boundaries.push([start/scale,y/scale,x/scale,y/scale]);
      if(above>=0&&below>=0){neighbours[above].add(below);neighbours[below].add(above);}
    }
    for(let x=0;x<=width;x++)for(let y=0;y<height;) {
      const left=x?labels[y*width+x-1]:-1,right=x<width?labels[y*width+x]:-1;
      if(left===right){y++;continue;}const start=y;
      while(y<height && (x?labels[y*width+x-1]:-1)===left && (x<width?labels[y*width+x]:-1)===right)y++;
      boundaries.push([x/scale,start/scale,x/scale,y/scale]);
      if(left>=0&&right>=0){neighbours[left].add(right);neighbours[right].add(left);}
    }
    for(const leaf of leaves){const point=[leaf.x+leaf.s/2,leaf.y+leaf.s/2],id=labels[Math.floor(point[1]*scale)*width+Math.floor(point[0]*scale)];if(id>=0&&!regions[id].representative)regions[id].representative=point;}
    regions.forEach((r,i)=>r.neighbours=[...neighbours[i]].sort((a,b)=>a-b));
    return {width:this.width,height:this.height,scale,labels,regions,signatures,classification,connectStraightEdges:this.connectStraightEdges,structuralMerge,angleMerge,angleRejected,baseRegionCount,mergedTransitions,supportSamples,structures:this.structures,faceStructures:this.faceStructures,radius:Number.isFinite(radius)?radius:null,features:this.features,corners:this.corners,faces:this.faces,rectangles,boundaries,threshold,minSize,samples,leafCount:leaves.length,approximate:true};
  }
}

// VISIBILITY_ENGINE_END
