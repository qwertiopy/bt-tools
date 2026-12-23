// Build overlapping covers on the graph of four-connected strict edge regions.
// Labels, rectangles and boundary segments still refer to elementary regions.
const PositionCover=(()=>{
  const active=mode=>mode==='shared-face'||mode==='witness';
  function frameFaces(model){
    const {width:w,height:h,grid}=model;
    const sides=[grid.every(row=>row[0]==='#'),grid.every(row=>row[w-1]==='#'),
      !/[^#]/.test(grid[0]),!/[^#]/.test(grid[h-1])];
    return model.faces.map(({axis,c,n})=>{
      const size=axis?h:w;
      return c===0||c===size||sides[2*axis+(n<0?1:0)]&&c===(n>0?1:size-1);
    });
  }
  async function build(base,options,progress,cancelled){
    const shared=options.classification==='shared-face';
    const ignore=options.frame!=='include'?frameFaces(base):base.faces.map(()=>false);
    const layer=options.layer||'direct',shotRadius=options.shotRadius||0;
    const qualifies=id=>id<ignore.length?!ignore[id]:Bounce.parts(id,ignore.length).every(i=>!ignore[i]);
    const atoms=base.regions,signatures=base.signatures.map(ids=>ids.filter(qualifies));
    const faces=atoms.map(a=>signatures[a.signature]);
    const groups=new Map();
    for(const a of atoms){
      if(!faces[a.id].length&&(layer!=='direct'||shotRadius))continue;
      const keys=shared?faces[a.id]:[faces[a.id].join(',')];
      for(const key of keys){
        if(!groups.has(key))groups.set(key,[]);
        groups.get(key).push(a.id);
      }
    }
    const candidates=[];
    let done=0,until=performance.now()+12;
    for(const [key,seeds] of groups){
      const seen=new Set(),allowed=new Set(faces[seeds[0]]);
      const accepts=shared?id=>faces[id].includes(key):id=>(layer==='direct'&&!shotRadius||faces[id].length)&&faces[id].every(f=>allowed.has(f));
      // Starting at an actual witness prevents a disconnected subset from
      // borrowing an exposure that only occurs in a different room.
      for(const seed of seeds){
        if(seen.has(seed))continue;
        const members=[seed];
        seen.add(seed);
        for(let i=0;i<members.length;i++){
          for(const n of atoms[members[i]].neighbours){
            if(!seen.has(n)&&accepts(n)){seen.add(n);members.push(n)}
          }
        }
        candidates.push({members,seed});
      }
      done++;
      if(cancelled())throw Error('Analysis cancelled.');
      if(performance.now()>until){
        progress({stage:'cover',fraction:done/groups.size,samples:base.samples});
        await new Promise(resolve=>setTimeout(resolve,0));
        until=performance.now()+12;
      }
    }
    // A component for one face (or witness) may be wholly contained in
    // another. Retain every inclusion-maximal mask, including intersecting ones.
    candidates.sort((a,b)=>b.members.length-a.members.length||a.seed-b.seed);
    const memberships=atoms.map(()=>[]),regions=[],keys=[];
    for(const {members,seed} of candidates){
      if(cancelled())throw Error('Analysis cancelled.');
      if(memberships[seed].some(id=>members.every(k=>memberships[k].includes(id))))continue;
      const id=regions.length;
      const signature=shared?faces[seed].filter(f=>members.every(k=>faces[k].includes(f))):faces[seed];
      keys.push(signature);
      let area=0;
      for(const k of members){memberships[k].push(id);area+=atoms[k].area}
      regions.push({id,signature:id,representative:atoms[seed].representative,area,neighbours:[]});
    }
    const neighbours=regions.map(()=>new Set());
    let overlapArea=0,uncoveredArea=0,maxDepth=0;
    for(const atom of atoms){
      const ids=memberships[atom.id];
      if(!ids.length)uncoveredArea+=atom.area;
      if(ids.length>1)overlapArea+=atom.area;
      maxDepth=Math.max(maxDepth,ids.length);
      const near=new Set(ids);
      for(const n of atom.neighbours)for(const id of memberships[n])near.add(id);
      for(const id of ids)for(const other of near)if(id!==other)neighbours[id].add(other);
    }
    for(const region of regions)region.neighbours=Array.from(neighbours[region.id]).sort((a,b)=>a-b);
    // Equal memberships can occur in several disconnected patches.
    const codes=memberships.map(ids=>ids.join(','));
    const zoneByAtom=new Int32Array(atoms.length).fill(-1),zones=[];
    for(const {id:start} of atoms){
      if(zoneByAtom[start]>=0)continue;
      const id=zones.length,queue=[start];
      zoneByAtom[start]=id;
      let area=0;
      for(const k of queue){
        area+=atoms[k].area;
        for(const n of atoms[k].neighbours){
          if(zoneByAtom[n]>=0||codes[n]!==codes[start])continue;
          zoneByAtom[n]=id;
          queue.push(n);
        }
      }
      zones.push({id,ids:memberships[start],area});
    }
    const width=base.width*base.scale;
    const at=(x,y)=>x<0||x>=width||y<0?-1:base.labels[y*width+x]??-1;
    const boundaries=base.boundaries.filter(([x1,y1,x2])=>{
      const x=Math.round(x1*base.scale),y=Math.round(y1*base.scale);
      const a=at(x,y),b=x1===x2?at(x-1,y):at(x,y-1);
      return a<0||b<0||zoneByAtom[a]!==zoneByAtom[b];
    });
    return {...base,layer,shotRadius,classification:options.classification,frame:options.frame||'exclude',
      regions,signatures:keys,memberships,boundaries,overlapArea,uncoveredArea,maxDepth,zones,zoneByAtom,
      atomSignatures:atoms.map(a=>base.signatures[a.signature].join(','))};
  }
  return {active,build};
})();
