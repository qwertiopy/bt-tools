// Sweep the projectile centre through floor tiles. Each tile has up to
// four inset wall planes and four rounded corners from diagonal walls.
function projectileGeometry(grid,radius){
  const width=grid[0].length,height=grid.length,eps=1e-9;
  const solid=(x,y)=>x<0||y<0||x>=width||y>=height||grid[y][x]==='#';
  const cells=grid.map((row,y)=>Array.from(row,(_,x)=>{
    if(solid(x,y))return null;
    const l=solid(x-1,y),r=solid(x+1,y),u=solid(x,y-1),d=solid(x,y+1);
    const corners=[];
    for(const i of [-1,1])for(const j of [-1,1]){
      if(!(i<0?l:r)&&!(j<0?u:d)&&solid(x+i,y+j))
        corners.push([x+(i>0),y+(j>0)]);
    }
    return {left:x+(l?radius:0),right:x+1-(r?radius:0),
      top:y+(u?radius:0),bottom:y+1-(d?radius:0),corners};
  }));
  function distance([x,y],dx,dy,limit=Infinity){
    const sx=Math.sign(dx),sy=Math.sign(dy);
    let i=Math.floor(x+sx*eps),j=Math.floor(y+sy*eps),t=0;
    while(t<limit){
      const cell=cells[j]?.[i];
      if(!cell)return t;
      const px=x+t*dx,py=y+t*dy;
      if(px<cell.left-eps||px>cell.right+eps||py<cell.top-eps||py>cell.bottom+eps)return t;
      const tx=sx?((sx>0?cell.right:cell.left)-x)/dx:Infinity;
      const ty=sy?((sy>0?cell.bottom:cell.top)-y)/dy:Infinity;
      let hit=Math.min(tx,ty,limit);
      for(const [cx,cy] of cell.corners){
        const a=cx-px,b=cy-py,delta=a*a+b*b-radius*radius;
        if(delta < -eps)return t;
        const along=a*dx+b*dy,disc=along*along-delta;
        if(along>0&&disc>eps)hit=Math.min(hit,t+along-Math.sqrt(disc));
      }
      if(hit>=limit||hit<Math.min(tx,ty)-eps)return hit;
      if(tx<=ty+eps){
        if(sx>0?cell.right<i+1:cell.left>i)return tx;
        i+=sx;
      }
      if(ty<=tx+eps){
        if(sy>0?cell.bottom<j+1:cell.top>j)return ty;
        j+=sy;
      }
      t=hit;
    }
    return limit;
  }
  function clear(a,b){
    const x=b[0]-a[0],y=b[1]-a[1],length=Math.hypot(x,y);
    return length<eps||distance(a,x/length,y/length,length)>=length-eps;
  }
  function ray(q,d){
    const t=distance(q,d[0],d[1]);
    return [q[0]+t*d[0],q[1]+t*d[1]];
  }
  function plane(f){return f.c+f.n*radius}
  function edgePoint(edge,fraction){
    const {face:f,lo}=edge,axis=f.axis;
    const x=Math.floor(plane(f)),adjacent=y=>axis?solid(y,x):solid(x,y);
    const min=lo+(adjacent(lo-1)?radius:0),max=lo+1-(adjacent(lo+1)?radius:0);
    const point=[];
    point[axis]=plane(f);
    point[1-axis]=min+(max-min)*fraction;
    return point;
  }
  return {clear,ray,plane,edgePoint,distance};
}

// The bundled overview tables describe point rays. Recompute only when
// one of the overview views is requested, once per map and radius.
function projectileOverview(points,paths){
  const degree=points.map(()=>[0,0,0]),pairs={};
  let maxGain=0;
  for(let i=0;i<points.length;i++)for(let j=i+1;j<points.length;j++){
    const routes=paths(points[i],points[j]);
    if(!routes.length)continue;
    const kind=routes.some(p=>!p.q)?0:1;
    pairs[i+','+j]=[[kind]];
    for(const index of [i,j]){
      degree[index][kind]++;
      degree[index][2]++;
      maxGain=Math.max(maxGain,degree[index][1]);
    }
  }
  return {degree,pairs,maxGain};
}
if(typeof module!=='undefined')module.exports={projectileGeometry,projectileOverview};
