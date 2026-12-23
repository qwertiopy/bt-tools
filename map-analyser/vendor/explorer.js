(()=>{

let authoredMap=null;

const bundledData=data;let mapWidth=data.grid[0].length,mapHeight=data.grid.length,mapRevision=0;

const root=document.getElementById('tetris-atlas'),get=id=>root.querySelector('#ta-'+id);
const a=get('a'),b=get('b'),mode=get('mode'),example=get('example'),route=get('route'),svg=get('map');
const mapViewport=get('map-viewport'),mapStage=get('map-stage');
let mapZoom=1,mapPanMode=false,panGesture=null,panIgnoreClick=false,zoomSaveTimer=null;
function drawingWidth(){
  return Math.floor(Math.min(mapViewport.getBoundingClientRect().width,36+Math.max(225,innerHeight*.7-48)*mapWidth/mapHeight));
}
function updateZoomDisplay(){
 const width=drawingWidth(),height=28+mapHeight*(width-36)/mapWidth+20;
 mapViewport.style.height=Math.min(Math.ceil(height),Math.floor(document.body.dataset.viewer==='true'?window.innerHeight-(get('viewer-toolbar')?.offsetHeight||100):window.innerHeight*.7))+'px';
 mapStage.style.width=width*mapZoom+'px';mapStage.style.height=height*mapZoom+'px';svg.style.height=height*mapZoom+'px';
 get('zoom').value=String(Math.round(mapZoom*100));get('zoom-value').textContent=Math.round(mapZoom*100)+'%';
 get('zoom-out').disabled=mapZoom<=1;get('zoom-in').disabled=mapZoom>=8;
 get('map-pan').setAttribute('aria-pressed',String(mapPanMode));mapViewport.style.touchAction=mapPanMode?'none':'auto';
 svg.style.cursor=mapPanMode?'grab':visibilityResult&&get('visibility-overlay').checked?'crosshair':'';
}
function setMapZoom(value,anchor){
 const next=Math.max(1,Math.min(8,Math.round(value*100)/100));
 const point=anchor||[mapViewport.clientWidth/2,mapViewport.clientHeight/2],content=[(point[0]+mapViewport.getBoundingClientRect().left-mapStage.getBoundingClientRect().left)/mapZoom,(mapViewport.scrollTop+point[1])/mapZoom];
 mapZoom=next;updateZoomDisplay();mapViewport.scrollLeft=content[0]*mapZoom-point[0];mapViewport.scrollTop=content[1]*mapZoom-point[1];
}
function resetMapZoom(){mapZoom=1;updateZoomDisplay();mapViewport.scrollLeft=mapViewport.scrollTop=0;save();}
function queueZoomSave(){clearTimeout(zoomSaveTimer);zoomSaveTimer=setTimeout(save,200);}

const fmt=n=>Number(n.toFixed(3));
const coord=p=>`(${fmt(p[0]+.5)}, ${fmt(p[1]+.5)})`;
let positions={a:null,b:null},drag=null;
let blocks={a:null,b:null},blockStats=null,blockGeneration=0,blockKey=null,blocksReady=false;
projectileOptions(get('visibility-shot'),true);
get('visibility-shot').value='point';
const inspector=bounceInspector(get,svg,mode,mapPoint,draw,coord);
const pairMode=()=>mode.value==='pair'||mode.value==='block';
const percent=(n,d)=>d?`${(100*n/d).toFixed(1)}%`:'0.0%';
const bounceEdges=[];
const shotSelect=get('projectile');
projectileOptions(shotSelect,true);
let shot,overview;
function updateShot(){
  const radius=(projectileRadii[shotSelect.value]||0)/100;
  shot=radius?projectileGeometry(data.grid,radius):null;
  overview=null;
}
function bounceSample(edge,t){
  if(shot)return shot.edgePoint(edge,t);
  return edge.face.axis?[edge.lo+t,edge.face.c]:[edge.face.c,edge.lo+t];
}
updateShot();
shotSelect.onchange=()=>{
  cancelAllEdges();allEdgeJob=null;edgeCacheKey=null;edgePage=0;
  blockKey=null;updateShot();resetRoutes();
};
function refreshBounceEdges(){bounceEdges.length=0;get('bounce-edge').innerHTML='<option value="">Select a wall edge</option><option value="all">All edges</option>';
for(const face of data.faces)for(let lo=face.lo;lo<face.hi;lo++){
 const wall=face.axis===0?[face.n===1?face.c-1:face.c,lo]:[lo,face.n===1?face.c-1:face.c];
 const side=face.axis===0?(face.n===1?'right':'left'):(face.n===1?'bottom':'top');
 const edge={id:`${face.id}:${lo}`,face,lo,label:`Wall (${wall[0]+1}, ${wall[1]+1}) · ${side} edge`};
 bounceEdges.push(edge);get('bounce-edge').add(new Option(edge.label,edge.id));
}
}
refreshBounceEdges();
function activeEdge(){return bounceEdges.find(e=>e.id===get('bounce-edge').value);}
let edgeCacheKey=null,edgeCache=[];
let allEdgeJob=null,allEdgeGeneration=0,edgePaintGeneration=0,edgePage=0;
const allEdgesSelected=()=>mode.value==='edge'&&get('bounce-edge').value==='all';
const edgeOpacity=()=>Number('1e'+get('edge-opacity').value);
function updateOpacityLabel(){const n=+get('edge-opacity').value;get('edge-opacity-value').textContent=`10^${n} (${edgeOpacity()})`;get('edge-opacity').setAttribute('aria-valuetext',`10 to the power ${n}, opacity ${edgeOpacity()}`);}
function cancelAllEdges(){
 allEdgeGeneration++;edgePaintGeneration++;
 if(allEdgeJob&&!allEdgeJob.complete)allEdgeJob=null;
 get('edge-canvas').hidden=true;
}
// Accumulate antialiased line coverage in floating point before applying opacity.
// Drawing each faint stroke directly into an 8-bit canvas loses values below 1/255.
function addLineCoverage(buffer,width,height,x0,y0,x1,y1){
 const steep=Math.abs(y1-y0)>Math.abs(x1-x0);
 if(steep){[x0,y0]=[y0,x0];[x1,y1]=[y1,x1];}
 if(x0>x1){[x0,x1]=[x1,x0];[y0,y1]=[y1,y0];}
 const dx=x1-x0;if(dx<1e-12)return;const gradient=(y1-y0)/dx;
 const fraction=x=>x-Math.floor(x);
 function plot(x,y,weight){if(steep)[x,y]=[y,x];if(x>=0&&y>=0&&x<width&&y<height)buffer[y*width+x]+=weight;}
 const first=Math.floor(x0+.5),firstY=y0+gradient*(first-x0),firstGap=1-fraction(x0+.5);
 const last=Math.floor(x1+.5),lastY=y1+gradient*(last-x1),lastGap=fraction(x1+.5);
 if(first===last){const mid=(y0+y1)/2;plot(first,Math.floor(mid),dx*(1-fraction(mid)));plot(first,Math.floor(mid)+1,dx*fraction(mid));return;}
 plot(first,Math.floor(firstY),(1-fraction(firstY))*firstGap);plot(first,Math.floor(firstY)+1,fraction(firstY)*firstGap);
 let y=firstY+gradient;
 for(let x=first+1;x<last;x++,y+=gradient){plot(x,Math.floor(y),1-fraction(y));plot(x,Math.floor(y)+1,fraction(y));}
 plot(last,Math.floor(lastY),(1-fraction(lastY))*lastGap);plot(last,Math.floor(lastY)+1,fraction(lastY)*lastGap);
}
function paintAllEdges(){
 const canvas=get('edge-canvas'),job=allEdgeJob;if(!allEdgesSelected()||!job?.complete)return;
 const token=++edgePaintGeneration,context=canvas.getContext('2d'),opacity=edgeOpacity(),s=(drawingWidth()-36)/mapWidth,width=canvas.width,height=canvas.height;
 context.clearRect(0,0,width,height);job.painting=true;job.painted=0;
 if(!job.raster||job.raster.width!==width||job.raster.height!==height)job.raster={width,height,incoming:new Float32Array(width*height),outgoing:new Float32Array(width*height),done:0};
 const raster=job.raster;
 const current=()=>token===edgePaintGeneration&&allEdgesSelected()&&job===allEdgeJob;
 function colourImage(){
  if(!current())return;
  const style=getComputedStyle(root),sample=document.createElement('canvas');sample.width=sample.height=1;const swatch=sample.getContext('2d');
  function rgb(value,fallback){swatch.clearRect(0,0,1,1);swatch.fillStyle=value||fallback;swatch.fillRect(0,0,1,1);return swatch.getImageData(0,0,1,1).data;}
  const incoming=rgb(style.getPropertyValue('--viz-series-1').trim(),'#007c78'),outgoing=rgb(style.getPropertyValue('--viz-series-2').trim(),'#ce6100'),pixels=context.createImageData(width,height),logRemain=Math.log1p(-opacity);
  let cursor=0;
  function colourChunk(){
   if(!current())return;
   const end=Math.min(cursor+40000,width*height);
   for(;cursor<end;cursor++){
    const a=raster.incoming[cursor],b=raster.outgoing[cursor],coverage=a+b;if(!coverage)continue;
    const alpha=opacity===1?1:-Math.expm1(logRemain*coverage),k=cursor*4;
    for(let c=0;c<3;c++)pixels.data[k+c]=(incoming[c]*a+outgoing[c]*b)/coverage;
    pixels.data[k+3]=Math.round(255*alpha);
   }
   if(cursor<width*height)setTimeout(colourChunk,0);
   else{context.putImageData(pixels,0,0);job.painting=false;job.painted=job.total;}
  }
  colourChunk();
 }
 function rasterChunk(){
  if(!current())return;
  const until=performance.now()+10;
  while(raster.done<job.total&&performance.now()<until){
   const k=raster.done*6,c=job.coords;
   addLineCoverage(raster.incoming,width,height,28+c[k]*s,28+c[k+1]*s,28+c[k+2]*s,28+c[k+3]*s);
   addLineCoverage(raster.outgoing,width,height,28+c[k+2]*s,28+c[k+3]*s,28+c[k+4]*s,28+c[k+5]*s);
   raster.done++;
  }
  if(raster.done<job.total)setTimeout(rasterChunk,0);else colourImage();
 }
 rasterChunk();
}
function ensureAllEdges(width,height){
 const canvas=get('edge-canvas'),ratio=1;
 canvas.hidden=false;
 if(canvas.width!==Math.round(width*ratio)||canvas.height!==Math.round(height*ratio)){canvas.width=Math.round(width*ratio);canvas.height=Math.round(height*ratio);}
 canvas.getContext('2d').setTransform(ratio,0,0,ratio,0,0);
 const n=+get('edge-points').value,step=+get('edge-step').value,key=JSON.stringify([n,step]);
 if(allEdgeJob?.key===key){if(allEdgeJob.complete)paintAllEdges();return;}
 const generation=++allEdgeGeneration;edgePaintGeneration++;
 canvas.getContext('2d').clearRect(0,0,width,height);
 const total=bounceEdges.length*n*(180/step),job={key,n,step,total,coords:new Float32Array(total*6),done:0,edges:0,complete:false};allEdgeJob=job;
 function chunk(){
  if(generation!==allEdgeGeneration||!allEdgesSelected())return;
  const until=performance.now()+10;
  while(job.edges<bounceEdges.length&&performance.now()<until){
   for(const p of edgeTrajectories(bounceEdges[job.edges],n,step)){
    job.coords.set([...p.A,...p.q,...p.B],job.done*6);job.done++;
   }
   job.edges++;
  }
  job.complete=job.edges===bounceEdges.length;drawEdgeDetails();
  if(!job.complete)setTimeout(chunk,0);else paintAllEdges();
 }
 setTimeout(chunk,0);
}
function allEdgePage(){
 if(!allEdgeJob?.complete)return [];
 const n=allEdgeJob.n,step=allEdgeJob.step,perEdge=n*180/step,start=edgePage*100,end=Math.min(start+100,allEdgeJob.total),shots=[];
 for(let i=start;i<end;){
  const index=Math.floor(i/perEdge),edge=bounceEdges[index],batch=edgeTrajectories(edge,n,step),last=Math.min(end,(index+1)*perEdge);
  for(;i<last;i++)shots.push({...batch[i%perEdge],edgeLabel:edge.label});
 }
 return shots;
}

function rayToWall(q,d){
 if(shot)return shot.ray(q,d);
 const stepX=Math.sign(d[0]),stepY=Math.sign(d[1]);
 let x=Math.floor(q[0]+d[0]*1e-7),y=Math.floor(q[1]+d[1]*1e-7);
 if(solid(x,y))return [...q];
 const deltaX=Math.abs(d[0])>1e-12?1/Math.abs(d[0]):Infinity,deltaY=Math.abs(d[1])>1e-12?1/Math.abs(d[1]):Infinity;
 let tx=deltaX===Infinity?Infinity:((stepX>0?x+1:x)-q[0])/d[0],ty=deltaY===Infinity?Infinity:((stepY>0?y+1:y)-q[1])/d[1];
 for(let k=0;k<mapWidth+mapHeight+4;k++){
  const t=Math.min(tx,ty),corner=Math.abs(tx-ty)<1e-9;
  if(corner){
   if(solid(x+stepX,y)||solid(x,y+stepY)||solid(x+stepX,y+stepY))return [q[0]+t*d[0],q[1]+t*d[1]];
   x+=stepX;y+=stepY;tx+=deltaX;ty+=deltaY;
  }else if(tx<ty){
   if(solid(x+stepX,y))return [q[0]+t*d[0],q[1]+t*d[1]];
   x+=stepX;tx+=deltaX;
  }else{
   if(solid(x,y+stepY))return [q[0]+t*d[0],q[1]+t*d[1]];
   y+=stepY;ty+=deltaY;
  }
 }
 throw new Error('Ray did not reach a wall');
}
function edgeTrajectories(edge,n,step){
 const f=edge.face,ax=f.axis,other=1-ax,result=[];
 for(let i=0;i<n;i++){
  const q=bounceSample(edge,(i+.5)/n);
  for(let k=0;k<180/step;k++){
   const theta=(-90+(k+.5)*step)*Math.PI/180,back=[],forward=[];
   back[ax]=forward[ax]=f.n*Math.cos(theta);back[other]=-Math.sin(theta);forward[other]=Math.sin(theta);
   const A=rayToWall(q,back),B=rayToWall(q,forward);
   result.push({A,B,q,face:f.id,point:i+1,incidence:Math.abs(theta*180/Math.PI),angle:(Math.atan2(-back[1],-back[0])*180/Math.PI+360)%360,length:Math.hypot(A[0]-q[0],A[1]-q[1])+Math.hypot(B[0]-q[0],B[1]-q[1])});
  }
 }
 return result;
}
function edgeShots(){
 const edge=activeEdge();if(mode.value!=='edge'||!edge)return [];
 const n=+get('edge-points').value,step=+get('edge-step').value,key=JSON.stringify([edge.id,n,step]);
 if(key!==edgeCacheKey){edgeCache=edgeTrajectories(edge,n,step);edgeCacheKey=key;}
 return edgeCache;
}
function drawEdgeDetails(){
 const edge=activeEdge(),all=allEdgesSelected(),visible=mode.value==='edge',job=allEdgeJob,shots=all?[]:edgeShots();
 get('edge-angles').hidden=!visible||(!edge&&!all);
 if(!visible)get('edge-summary').textContent='';
 else if(all)get('edge-summary').textContent=job?.complete?`All ${bounceEdges.length} edges · ${job.n} bounce points per edge · ${180/job.step} angles per point · ${job.total.toLocaleString()} complete one-bounce trajectories.`:`Calculating all edges: ${job?.edges||0} / ${bounceEdges.length} edges · ${(job?.done||0).toLocaleString()} trajectories…`;
 else get('edge-summary').textContent=!edge?'Select a wall edge to compute its trajectories.':`${edge.label}: ${get('edge-points').value} fixed bounce points · ${180/+get('edge-step').value} angles per point · ${shots.length.toLocaleString()} complete one-bounce trajectories. Each leg ends at its first wall contact.`;
 get('edge-page-controls').hidden=!all||!job?.complete;
 if(all&&job?.complete){
  const pages=Math.ceil(job.total/100);edgePage=Math.min(edgePage,pages-1);
  get('edge-page-label').textContent=`${edgePage*100+1}–${Math.min((edgePage+1)*100,job.total)} of ${job.total.toLocaleString()}`;
  get('edge-prev').disabled=edgePage===0;get('edge-next').disabled=edgePage===pages-1;
 }
 const rows=visible&&get('edge-angles').open?(all?allEdgePage():shots):[];
 get('edge-shots').innerHTML=rows.map(p=>`<tr><td>${coord(p.A)}</td><td>${coord(p.B)}</td><td>${p.angle.toFixed(4)}°</td><td>${p.length.toFixed(3)}</td><td>${p.edgeLabel?p.edgeLabel+' · ':''}${p.point}: ${coord(p.q)}</td></tr>`).join('');
}
function chooseEdge(id){edgePage=0;get('bounce-edge').value=id;draw();save();}

let matrix,combined=null;
get('clear-combined').onclick=clearRegionSelection;
function selectZone(id){
 clearRegionSelection();
 const zone=visibilityResult.zones[id];
 combined={zone,controller:new AbortController()};
 get('visibility-overlay').checked=true;
 get('count-key').title='';
 RegionView.build(combined,visibilityResult,data.grid,regionViewCache,cacheRegionView,get('count-key'),draw);
 draw();
}
let selectedRegion=null,regionView=null,regionWorker=null,regionGeneration=0,regionBusy=false,suppressRegionClick=false;
const regionViewCache=new Map();

let cacheAllPinned=false,cacheAllBusy=false,cacheAllGeneration=0,cacheAllWorker=null,cacheAllError='',regionMidpoints=[];
function buildRegionMidpoints(result){if(result?.memberships)return CoverUI.midpoints(result);
 if(!result)return [];
 const sums=result.regions.map(()=>[0,0,0]);
 for(const r of result.rectangles){const area=r.w*r.h,t=sums[r.region];t[0]+=(r.x+r.w/2)*area;t[1]+=(r.y+r.h/2)*area;t[2]+=area;}
 return sums.map((t,i)=>t[2]?[t[0]/t[2],t[1]/t[2]]:result.regions[i].representative);
}
function directionalRegion(points,selected,delta,origin){
 if(!points.length)return null;
 if(selected===null){
  let best=null,d=Infinity;
  for(let i=0;i<points.length;i++){if(!points[i])continue;const v=Math.hypot(points[i][0]-origin[0],points[i][1]-origin[1]);if(v<d){d=v;best=i;}}
  return best;
 }
 const p=points[selected];if(!p)return null;
 let best=null,bestCone=Infinity,bestScore=Infinity;
 for(let i=0;i<points.length;i++){
  if(i===selected||!points[i])continue;
  const dx=points[i][0]-p[0],dy=points[i][1]-p[1],forward=dx*delta[0]+dy*delta[1],side=Math.abs(dx*delta[1]-dy*delta[0]);
  if(forward<=1e-9)continue;
  // Prefer the nearest centroid in the requested 90-degree cone; fall back to the forward half-plane.
  const cone=side<=forward?0:1,score=dx*dx+dy*dy;
  if(cone<bestCone||(cone===bestCone&&score<bestScore)){best=i;bestCone=cone;bestScore=score;}
 }
 return best;
}
function cacheRegionView(id,view){
 regionViewCache.set(id,view);
 if(!cacheAllPinned&&regionViewCache.size>16)regionViewCache.delete(regionViewCache.keys().next().value);
 updateCacheControls();
}
function updateCacheControls(){
 const total=visibilityResult?.regions.length||0,button=get('cache-all-regions'),status=get('cache-all-status');
 button.disabled=!total||visibilityBusy||(!cacheAllBusy&&regionViewCache.size===total);
 button.textContent=cacheAllBusy?'Cancel caching':regionViewCache.size===total&&total?'All regions cached':'Cache all regions';
 const count=total?regionViewCache.size+'/'+total+' cached':'No analysis';
 status.textContent=(cacheAllBusy?'Caching: ': '')+count+(cacheAllError?' · '+cacheAllError:'');
}
function stopCacheAll(){
 cacheAllGeneration++;cacheAllBusy=false;
 if(cacheAllWorker){cacheAllWorker.terminate();cacheAllWorker=null;}
 
}
async function cacheAllRegions(){
 if(cacheAllBusy){stopCacheAll();updateCacheControls();return;}
 if(!visibilityResult||visibilityBusy)return;
 cacheAllPinned=true;cacheAllBusy=true;cacheAllError='';
 const generation=++cacheAllGeneration,analysis=visibilityResult,grid=data.grid;
 const ids=analysis.regions.map(r=>r.id).filter(id=>!regionViewCache.has(id));
 const current=()=>generation===cacheAllGeneration&&analysis===visibilityResult;
 let failures=0;
 const accept=(id,view)=>{
  if(!current())return;
  cacheRegionView(id,view);
  if(selectedRegion===id&&!regionView){stopRegionInspection();regionView=view;draw();}
 };
 const finish=()=>{if(!current())return;stopCacheAll();if(failures)cacheAllError=failures+' region(s) could not be cached; retry to resume.';updateCacheControls();};
 const fail=error=>{if(!current())return;stopCacheAll();cacheAllError=String(error.message||error);updateCacheControls();};
 updateCacheControls();
 try{
  if(!ids.length){finish();return;}
  if(typeof Worker==='function'){
   cacheAllWorker=new Worker('cacheAll-worker.js');
   cacheAllWorker.onmessage=e=>{if(!current())return;const v=e.data;if(v.type==='region')accept(v.id,v.view);else if(v.type==='skip'){failures++;}else if(v.type==='done')finish();else if(v.type==='error')fail(new Error(v.error));};
   cacheAllWorker.onerror=e=>fail(new Error(e.message||'Region cache worker failed.'));
   cacheAllWorker.postMessage({grid,result:analysis,ids});
  }else{
   const model=new VisibilityModel(grid,analysis.connectStraightEdges);
   for(const id of ids){if(!current())return;if(regionViewCache.has(id))continue;try{accept(id,await model.inspectRegion(analysis,id,()=>{},()=>!current()));}catch(error){if(!current())return;failures++;}}
   finish();
  }
 }catch(error){fail(error);}
}
function selectedRegionOutline(X,Y){
 if(compareMode()||selectedRegion===null||!visibilityResult||!get('visibility-overlay').checked)return '';
 const r=visibilityResult,scale=r.scale,w=r.width*scale,h=r.height*scale;
 const at=(x,y)=>x>=0&&x<w&&y>=0&&y<h?r.labels[y*w+x]:-1;
 let d='';
 for(const [x1,y1,x2,y2] of r.boundaries){
  const x=Math.round(x1*scale),y=Math.round(y1*scale);
  if(r.memberships){
   const inside=id=>!!r.memberships[id]?.includes(selectedRegion);
   if(inside(at(x,y))!==inside(at(x1===x2?x-1:x,x1===x2?y:y-1)))d+='M'+X(x1)+' '+Y(y1)+'L'+X(x2)+' '+Y(y2);
   continue;
  }
  if(x1===x2?(at(x-1,y)===selectedRegion||at(x,y)===selectedRegion):(at(x,y-1)===selectedRegion||at(x,y)===selectedRegion))d+=`M${X(x1)} ${Y(y1)}L${X(x2)} ${Y(y2)}`;
 }
 return `<g data-selected-region-outline="${selectedRegion}" pointer-events="none" fill="none" stroke-linejoin="round" stroke-linecap="round"><path d="${d}" stroke="#0b1926" stroke-width="4"/><path d="${d}" stroke="#f472b6" stroke-width="2"/></g>`;
}

let compareIds=[],compareViews=null,compareBusy=false,compareGeneration=0,compareWorker=null,compareError='';
const compareMode=()=>mode.value==='compare';
function cancelCompare(){
 compareGeneration++;compareBusy=false;
 if(compareWorker){compareWorker.terminate();compareWorker=null;}
 
}
function resetCompare(){cancelCompare();compareIds=[];compareViews=null;compareError='';}
function selectCompareRegion(id){
 if(!visibilityResult?.regions[id]||visibilityBusy)return;
 if(compareIds.length===1&&compareIds[0]===id)return;
 cancelCompare();compareViews=null;compareError='';
 if(compareIds.length===2)compareIds=[];
 compareIds.push(id);draw();
}
function compareSummary(){matrix?.pair(compareIds);
 const active=compareMode();get('position-compare').hidden=!active;
 get('compare-run').disabled=!active||compareBusy||visibilityBusy||compareIds.length!==2;
 get('compare-clear').disabled=!compareIds.length;
 if(!active)return;
 const pair=compareIds.map((id,i)=>'P'+(i+1)+': region '+(id+1)).join(' · ');
 const detail=compareError||(!visibilityResult?'Run Analyse visibility first.':compareBusy?'Computing position isovists…':compareViews?'Diff: teal = P1 only; orange = P2 only; neutral = shared.':compareIds.length===2?'Right-click the map to show diff.':compareIds.length===1?'Left-click position 2.':'Left-click position 1.');
 get('compare-status').textContent=(pair?pair+' · ':'')+detail;
}
async function runCompare(){
 if(!compareMode()||!visibilityResult||visibilityBusy||compareBusy||compareIds.length!==2)return;
 cancelCompare();compareBusy=true;compareError='';compareViews=null;
 const generation=compareGeneration,analysis=visibilityResult,ids=compareIds.slice(),grid=data.grid;
 const current=()=>generation===compareGeneration&&analysis===visibilityResult&&compareMode();
 const completed=views=>{if(!current())return;for(let i=0;i<ids.length;i++){cacheRegionView(ids[i],views[i]);}cancelCompare();compareViews=views;draw();};
 const failed=err=>{if(!current())return;cancelCompare();compareError=String(err.message||err);draw();};
 draw();
 try{
  const cached=ids.map(id=>regionViewCache.get(id)||null);
  if(cached.every(Boolean)){completed(cached);return;}
  if(typeof Worker==='function'){
   compareWorker=new Worker('compare-worker.js');
   compareWorker.onmessage=e=>e.data.error?failed(new Error(e.data.error)):completed(e.data.views);
   compareWorker.onerror=e=>failed(new Error(e.message||'Position comparison failed.'));
   compareWorker.postMessage({grid,result:analysis,ids,cached});
  }else{
   const m=new VisibilityModel(grid,analysis.connectStraightEdges);
   for(let i=0;i<2;i++)if(!cached[i]){if(!current())return;cached[i]=await m.inspectRegion(analysis,ids[i],()=>{},()=>!current());}
   completed(cached);
  }
 }catch(error){failed(error);}
}
function comparisonOverlay(X,Y){
 if(!compareMode()||!get('visibility-overlay').checked||!visibilityResult)return '';
 const xy=p=>`${X(p[0])} ${Y(p[1])}`,d=poly=>poly.map(p=>'M'+p.map(xy).join('L')+'Z').join(' ');
 let out='<g id="ta-position-diff" pointer-events="none">';
 if(compareViews){
  const [a,b]=compareViews.map(v=>d(v.isovist.polygons)),x=X(0)-2,y=Y(0)-2,w=X(mapWidth)-X(0)+4,h=Y(mapHeight)-Y(0)+4;
  const mask=(id,base,shape,ink)=>`<mask id="${id}" maskUnits="userSpaceOnUse" maskContentUnits="userSpaceOnUse" x="${x}" y="${y}" width="${w}" height="${h}" style="mask-type:luminance"><rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${base}"/><use href="#${shape}" fill="${ink}"/></mask>`;
  out+=`<defs><path id="ta-diff-a" d="${a}" fill-rule="nonzero"/><path id="ta-diff-b" d="${b}" fill-rule="nonzero"/>${mask('ta-diff-not-b','white','ta-diff-b','black')}${mask('ta-diff-not-a','white','ta-diff-a','black')}${mask('ta-diff-in-b','black','ta-diff-b','white')}</defs>
   <use data-position-diff="shared" href="#ta-diff-a" mask="url(#ta-diff-in-b)" fill="#94a3b8" fill-opacity=".24"/>
   <use data-position-diff="p1" href="#ta-diff-a" mask="url(#ta-diff-not-b)" fill="#14b8a6" fill-opacity=".65"/>
   <use data-position-diff="p2" href="#ta-diff-b" mask="url(#ta-diff-not-a)" fill="#f59e0b" fill-opacity=".65"/>`;
 }
 for(let i=0;i<compareIds.length;i++){
  const p=visibilityResult.regions[compareIds[i]].representative;if(!p)continue;
  const colour=i?'#f59e0b':'#14b8a6';
  out+=`<g data-compare-marker="${i+1}"><circle cx="${X(p[0])}" cy="${Y(p[1])}" r="10" fill="${colour}" stroke="#0b1926" stroke-width="1.5"/><text x="${X(p[0])}" y="${Y(p[1])+4}" text-anchor="middle" font-size="11" font-weight="bold" fill="#0b1926">P${i+1}</text></g>`;
 }
 return out+'</g>';
}

let visibilityResult=null,visibilityWorker=null,visibilityGeneration=0,visibilityBusy=false,visibilityError='';
function stopRegionInspection(){combined?.controller.abort();combined=null;regionGeneration++;if(regionWorker){regionWorker.terminate();regionWorker=null;}regionBusy=false;}
function clearRegionSelection(){stopRegionInspection();selectedRegion=null;regionView=null;get('visibility-region').value='';get('region-inspection').hidden=true;draw();}
function refreshRegionOptions(){matrix?.reset(visibilityResult);
 resetCompare();stopRegionInspection();stopCacheAll();cacheAllPinned=false;cacheAllError='';selectedRegion=null;regionView=null;regionViewCache.clear();regionMidpoints=buildRegionMidpoints(visibilityResult);const el=get('visibility-region');el.innerHTML='<option value="">Select a region on the map</option>';el.disabled=!visibilityResult;
 if(visibilityResult)for(const r of visibilityResult.regions)el.add(new Option(`Region ${r.id+1} · ${visibilityRegionFeatures(r)} · ${fmt(r.area)} tiles²`,r.id));
 get('region-inspection').hidden=true;
}
async function selectVisibilityRegion(id){
 if(!visibilityResult||!Number.isInteger(id)||!visibilityResult.regions[id])return;
 if(selectedRegion===id&&(regionBusy||regionView))return;
 stopRegionInspection();selectedRegion=id;regionView=null;get('visibility-region').value=String(id);get('visibility-overlay').checked=true;get('region-inspection').hidden=false;get('visibility-panel').open=true;
 get('region-summary').textContent=`Region ${id+1}: finding widest views of its exposed edges…`;get('region-edge-details').innerHTML='';
 if(regionViewCache.has(id)){regionView=regionViewCache.get(id);draw();return;}
 regionBusy=true;const generation=regionGeneration,analysis=visibilityResult;
 const current=()=>generation===regionGeneration&&analysis===visibilityResult&&selectedRegion===id;
 const progress=p=>{if(current())get('region-summary').textContent=`Region ${id+1}: ${p.stage==='sampling'?'sampling viewpoints':p.stage==='isovist'?'combining isovists':'refining widest angles'} · ${p.samples.toLocaleString()} samples · ${Math.round(p.fraction*100)}%`;};
 const complete=result=>{if(!current())return;stopRegionInspection();regionView=result;cacheRegionView(id,result);draw();};
 const fail=error=>{if(!current())return;stopRegionInspection();get('region-summary').textContent=error.message||String(error);};
 draw();
 try{
  if(typeof Worker==='function'){
   regionWorker=new Worker('region-worker.js');
   regionWorker.onmessage=e=>{if(e.data.type==='progress')progress(e.data.value);else if(e.data.type==='complete')complete(e.data.value);else fail(new Error(e.data.value));};
   regionWorker.onerror=e=>fail(new Error(e.message||'Region inspection failed.'));regionWorker.postMessage({grid:data.grid,result:analysis,id});
  }else complete(await new VisibilityModel(data.grid,analysis.connectStraightEdges).inspectRegion(analysis,id,progress,()=>!current()));
 }catch(error){fail(error);}
}
function regionViewOverlay(X,Y){
 if(compareMode()||!regionView?.isovist||!get('visibility-overlay').checked)return '';
 const {polygons,wallEdges}=regionView.isovist;
 if(!polygons.length)return '';
 const xy=p=>`${X(p[0])} ${Y(p[1])}`;
 const d=polygons.map(poly=>'M'+poly.map(xy).join('L')+'Z').join(' ');
 const e=wallEdges.map(([a,b])=>'M'+xy(a)+'L'+xy(b)).join(' ');
 const x=X(0)-4,y=Y(0)-4,w=X(mapWidth)-X(0)+8,h=Y(mapHeight)-Y(0)+8;
 // Fill all consistently wound point isovists as one union. Mask the
 // stroke against that fill to remove all internal boundaries.
 return `<g id="ta-region-view" pointer-events="none">
  <defs><path id="ta-region-isovist-shape" d="${d}" fill-rule="nonzero"/>
   <mask id="ta-region-isovist-outline-mask" maskUnits="userSpaceOnUse" maskContentUnits="userSpaceOnUse" x="${x}" y="${y}" width="${w}" height="${h}" style="mask-type:luminance">
    <rect x="${x}" y="${y}" width="${w}" height="${h}" fill="white"/>
    <use href="#ta-region-isovist-shape" fill="black"/>
   </mask></defs>
  <use data-region-view-isovist href="#ta-region-isovist-shape" fill="#14b8a6" fill-opacity=".19"/>
  <use data-region-view-outline href="#ta-region-isovist-shape" fill="none" stroke="#0d9488" stroke-width="3" stroke-linejoin="round" mask="url(#ta-region-isovist-outline-mask)"/>
  <path data-region-view-edges d="${e}" fill="none" stroke="#0d9488" stroke-width="2.5" stroke-linecap="round"/>
 </g>`;
}
function regionInspectionSummary(){
 const shown=!compareMode()&&selectedRegion!==null&&get('visibility-overlay').checked;get('region-inspection').hidden=!shown;
 get('region-select-label').hidden=compareMode();compareSummary();updateCacheControls();
 if(shown)get('region-features').textContent=visibilityFeatureDetails(visibilityResult.regions[selectedRegion]);
 if(shown&&regionView&&!regionBusy){get('region-summary').textContent=`Region ${selectedRegion+1} · ${regionView.edges.length} exposed edges · ${regionView.isovist.viewpointCount} isovist viewpoints · ${regionView.samples.toLocaleString()} tested viewpoints. Sampled LOS union; widest angles refined within this region.${regionView.budgetReached?' Sampling budget reached.':''}`;
 if(visibilityResult.memberships&&(visibilityResult.layer!=='direct'||visibilityResult.shotRadius))
  get('region-summary').textContent='Sampled '+visibilityResult.layer+' coverage · '+regionView.isovist.viewpointCount+
   (regionView.isovist.viewpointCount===1?' viewpoint':' viewpoints')+' · '+regionView.edges.length+(regionView.edges.length===1?' route':' routes');
 get('region-edge-details').innerHTML=regionView.edges.map(e=>`<tr><td>${e.face.id}</td><td>${e.angle.toFixed(3)}°</td><td>${coord(e.point)}</td><td>${e.segments.length}</td></tr>`).join('');}
}
function stopVisibility(message='Analysis cancelled.'){
 visibilityGeneration++;if(visibilityWorker){visibilityWorker.terminate();visibilityWorker=null;}
 
 visibilityBusy=false;get('visibility-cancel').hidden=true;get('visibility-progress').hidden=true;get('visibility-run').disabled=false;
 if(message){visibilityError=message;get('visibility-summary').textContent=message;}
}
function visibilityRadiusInput(){const input=get('visibility-radius');return input.validity.badInput?NaN:input.value.trim()===''?null:input.valueAsNumber;}
function visibilityOptions(){
 const cover=PositionCover.active(get('visibility-classification').value);
 return {layer:cover?get('visibility-layer').value:'direct',shotRadius:cover?(projectileRadii[get('visibility-shot').value]||0)/100:0,frame:get('visibility-frame').value,connectStraightEdges:get('visibility-classification').value==='corners'||get('visibility-connect-edges').checked,structuralMerge:get('visibility-classification').value==='corners'&&get('visibility-chain').checked,radius:visibilityRadiusInput(),classification:get('visibility-classification').value,threshold:get('visibility-classification').value==='corners'?0:+get('visibility-threshold').value,minSize:+get('visibility-resolution').value};}
function updateClassificationControls(){
 const kind=get('visibility-classification').value;
 const guide=get('cover-guide');
 get('layer-control').hidden=get('radius-control').hidden=get('frame-control').hidden=guide.hidden=!PositionCover.active(kind);
 guide.textContent=(kind==='shared-face'?'Every point in a position sees at least one common face.':'One viewpoint inside each position sees its entire set of exposed faces.')+' Purple means multiple positions. Click to inspect one or combine all views.';
 if(get('visibility-layer').value!=='direct'){
   guide.textContent=(kind==='shared-face'?'Every point shares a route. ':'One viewpoint covers every route in the position. ')+
     'A bounce pairs the reflecting face with the next face. Visibility radius limits both legs together. Include all faces for perimeter bounces. Purple marks overlaps.';
 }
 get('visibility-connect-edges').disabled=get('visibility-classification').value==='corners';get('visibility-threshold').disabled=get('visibility-classification').value==='corners';get('visibility-chain').disabled=get('visibility-classification').value!=='corners';}
function visibilityRegionFeatures(region){if(visibilityResult.memberships)return CoverUI.features(visibilityResult,region);
 const signature=visibilityResult.signatures[region.signature];
 return visibilityResult.classification==='corners'?`${signature.length} corners${visibilityResult.structuralMerge?' across region':''}`:`${signature.length} exposed edges${visibilityResult.angleMerge?' across region':''}`;
}
function visibilityFeatureDetails(region){if(visibilityResult.memberships)return CoverUI.details(visibilityResult,region,coord);
 const result=visibilityResult,signature=result.signatures[region.signature];
 if(result.classification!=='corners')return signature.map(id=>`Edge ${result.faces[id].id}`).join(' · ');
 return (result.structuralMerge?'Corners visible somewhere in this chained region: ':'')+signature.map(token=>{const f=result.features[Number(token.slice(1))];return f.kind==='edge'?`Edge contact ${coord(f.point)} (${f.walls.length} touching walls; ${f.contact})`:`Corner ${coord(f.point)}`;}).join(' · ');
}
function visibilityStale(){return visibilityResult&&((visibilityResult.layer||'direct')!==visibilityOptions().layer||(visibilityResult.shotRadius||0)!==visibilityOptions().shotRadius||!!visibilityResult.memberships&&visibilityResult.frame!==get('visibility-frame').value||(visibilityResult.classification||'edges')!==visibilityOptions().classification||(visibilityResult.connectStraightEdges!==false)!==visibilityOptions().connectStraightEdges||!!visibilityResult.structuralMerge!==visibilityOptions().structuralMerge||visibilityResult.threshold!==visibilityOptions().threshold||visibilityResult.minSize!==visibilityOptions().minSize||(visibilityResult.radius??null)!==visibilityOptions().radius);}
function visibilitySummary(){
 if(visibilityBusy||visibilityError)return;
 if(!visibilityResult)get('visibility-summary').textContent='Run an analysis to create the overlay. Moving A/B or changing views will reuse the result.';
 else if(visibilityResult.memberships)get('visibility-summary').textContent=CoverUI.summary(visibilityResult)+(visibilityStale()?' Settings changed. Analyse again.':'');
 else get('visibility-summary').textContent=`${visibilityResult.regions.length.toLocaleString()} connected visibility regions · ${visibilityResult.samples.toLocaleString()} observation samples · ${visibilityResult.angleMerge?`angle-union chaining (${visibilityResult.baseRegionCount} → ${visibilityResult.regions.length} regions; ${visibilityResult.angleRejected} blocked merges)`:visibilityResult.classification==='corners'?(visibilityResult.structuralMerge?`edge-connected corner chaining (${visibilityResult.baseRegionCount.toLocaleString()} → ${visibilityResult.regions.length.toLocaleString()} regions)`:'corner identities only; touching locations ignored'):visibilityResult.threshold===0?'any exposed edge':`minimum exposure ${visibilityResult.threshold}°`} · radius ${visibilityResult.radius==null?'unlimited':visibilityResult.radius+' tiles'} · smallest cell ${visibilityResult.minSize} tile. Approximate adaptive decomposition.${visibilityStale()?' Settings changed: run again to update the overlay.':''}`;
}
async function runVisibility(){
 if(!get('visibility-radius').checkValidity()){visibilityError='Enter a non-negative radius in tiles, or leave it blank for unlimited.';get('visibility-summary').textContent=visibilityError;get('visibility-radius').reportValidity();return;}
 stopVisibility('');stopRegionInspection();stopCacheAll();resetCompare();visibilityError='';const generation=visibilityGeneration,revision=mapRevision,options=visibilityOptions();
 visibilityBusy=true;get('visibility-run').disabled=true;get('visibility-cancel').hidden=false;get('visibility-progress').hidden=false;get('visibility-progress').value=0;get('visibility-summary').textContent='Preparing visibility analysis…';
 const current=()=>generation===visibilityGeneration&&revision===mapRevision;
 const progress=state=>{if(!current())return;get('visibility-progress').value=state.fraction;get('visibility-summary').textContent=state.stage==='cover'?'Finding maximal positions…':state.stage==='chaining'?`Chaining compatible regions: ${Math.round(state.fraction*100)}% · ${state.merged.toLocaleString()} merges`:state.stage==='merging'?'Merging connected visibility regions…':`Analysing visibility: ${Math.round(state.fraction*100)}% · ${state.samples.toLocaleString()} observation samples`;};
 const complete=result=>{if(!current())return;stopVisibility('');visibilityResult=result;refreshRegionOptions();visibilityError='';get('visibility-overlay').disabled=false;get('visibility-overlay').checked=true;draw();save();};
 const fail=error=>{if(!current())return;stopVisibility('');visibilityError=String(error.message||error);get('visibility-summary').textContent=visibilityError;};
 try{
  if(typeof Worker==='function'){
   visibilityWorker=new Worker('visibility-worker.js');
   visibilityWorker.onmessage=e=>{if(e.data.type==='progress')progress(e.data.value);else if(e.data.type==='complete')complete(e.data.value);else fail(new Error(e.data.value));};
   visibilityWorker.onerror=e=>fail(new Error(e.message||'Visibility worker failed.'));
   visibilityWorker.postMessage({grid:data.grid,options});
  }else complete(await new VisibilityModel(data.grid,options.connectStraightEdges).analyse(options,progress,()=>!current()));
 }catch(error){fail(error);}
}
function visibilityOverlay(X,Y,s){
 if(!visibilityResult||!get('visibility-overlay').checked)return '';
 const alpha=+get('visibility-opacity').value/100;
 if(visibilityResult.memberships)return CoverUI.overlay(visibilityResult,X,Y,s,alpha,selectedRegion,compareMode()?compareIds:null,compareMode()&&!!compareViews,combined);
 let out=`<g id="ta-visibility-regions" pointer-events="none" opacity="${alpha}">`;
 for(const rect of visibilityResult.rectangles){const region=visibilityResult.regions[rect.region],hue=(rect.region*137.508)%360,compareIndex=compareMode()?compareIds.indexOf(rect.region):-1;
  out+=`<rect data-visibility-region="${rect.region}" x="${X(rect.x)}" y="${Y(rect.y)}" width="${rect.w*s}" height="${rect.h*s}" fill="${compareIndex===0?'#14b8a6':compareIndex===1?'#f59e0b':`hsl(${hue} 70% 55%)`}" fill-opacity="${compareMode()?(compareViews?0:compareIds.length?(compareIndex>=0?1:.05):1):(selectedRegion===null||selectedRegion===rect.region?1:.05)}" data-region-selected="${selectedRegion===rect.region}"><title>Region ${region.id+1}: ${visibilityRegionFeatures(region)} · ${region.area.toFixed(3)} square tiles</title></rect>`;
 }
 out+=`</g><g id="ta-visibility-boundaries" fill="none" stroke="var(--foreground)" stroke-opacity="${compareMode()&&compareViews?0:alpha*((compareMode()?compareIds.length:selectedRegion!==null) ? .07 : .9)}" stroke-width=".8" pointer-events="none">`;
 for(const [x1,y1,x2,y2]of visibilityResult.boundaries)out+=`<path d="M${X(x1)} ${Y(y1)}L${X(x2)} ${Y(y2)}"/>`;
 return out+'</g>';
}
function mapFromGrid(grid){
 const map=MapEditorModel.createMap(grid[0].length,grid.length);map.cells=grid.flatMap(row=>[...row].map(c=>c==='#'?1:c==='R'?8:0));return map;
}
function editorGrid(map){return MapEditorModel.analysisGrid(map);}
function parseMap(text){
 let value=mapText(text),grid;
 if(value.startsWith('{')||value.startsWith('[')){const parsed=JSON.parse(value);if(parsed&& !Array.isArray(parsed)&&!parsed.grid){const map=MapEditorModel.fromLevel(parsed);new VisibilityModel(editorGrid(map));return {grid:editorGrid(map),map};}grid=Array.isArray(parsed)?parsed:parsed.grid;}
 else{grid=value.split(/\r?\n/).map(row=>row.trim()).filter(Boolean);const legend=grid.findIndex(row=>row.startsWith('# wall;'));if(legend>=0)grid=grid.slice(0,legend);}
 new VisibilityModel(grid);return {grid,map:null};
}
function loadMap(input,bundled=false){
 const grid=Array.isArray(input)?input:input.grid;const nextAuthored=Array.isArray(input)?null:input.map;
 const model=new VisibilityModel(grid);let replacement;
 if(bundled)replacement=bundledData;
 else{const points=model.floor.map(([x,y])=>[x+.5,y+.5]);replacement={grid:model.grid,points,faces:model.faces,pairs:{},degree:points.map(()=>[0,0,0]),maxGain:1,pointIndex:Object.fromEntries(model.floor.map((p,i)=>[p.join(','),i])),examples:[`0,${Math.max(0,points.length-1)}`]};}
 stopVisibility('');blockGeneration++;cancelAllEdges();allEdgeJob=null;edgeCacheKey=null;edgeCache=[];blockStats=null;blockKey=null;visibilityResult=null;refreshRegionOptions();visibilityError='';mapRevision++;
 authoredMap=nextAuthored;data=replacement;updateShot();mapWidth=model.width;mapHeight=model.height;mapZoom=1;mapViewport.scrollLeft=mapViewport.scrollTop=0;
 refreshBounceEdges();for(const el of [a,b])el.innerHTML='';example.innerHTML='';
 data.points.forEach((p,i)=>{for(const el of [a,b])el.add(new Option(coord(p),i));});
 data.examples.forEach((key,i)=>{const [u,v]=key.split(',').map(Number);example.add(new Option(`${i+1}: ${coord(data.points[u])} ↔ ${coord(data.points[v])}`,key));});
 const indices=data.examples[0].split(',').map(Number);for(const [k,key]of ['a','b'].entries())setPosition(key,data.points[indices[k]]);
 blocks={a:positions.a.map(Math.floor),b:positions.b.map(Math.floor)};blocksReady=false;
 for(const value of ['reach','gain'])mode.querySelector(`option[value="${value}"]`).disabled=!bundled;
 get('title').textContent=bundled?'Tetris 3.0 — firing-angle atlas':`Map analyser — ${mapWidth} × ${mapHeight}`;
 get('visibility-overlay').checked=false;get('visibility-overlay').disabled=true;get('visibility-panel').open=true;
 mode.value='visibility';get('map-message').textContent=`Loaded ${mapWidth} × ${mapHeight} map with ${model.floor.length} passable tiles. Run Analyse visibility to compute its regions.`;
 resetRoutes();
}

function blockCentre(key){return blocks[key].map(v=>v+.5);}
function validBlock(p){return Array.isArray(p)&&p.length===2&&p.every(Number.isInteger)&&!solid(p[0],p[1]);}
function blockSamples(cell,n){
 const [x,y]=cell,points=[];
 for(let k=0;k<n;k++){const t=(k+.5)/n;points.push([x+t,y],[x+1,y+t],[x+t,y+1],[x,y+t]);}
 return points;
}
function blockJob(A,B,n){
 const same=A[0]===B[0]&&A[1]===B[1],aa=blockSamples(A,n),bb=blockSamples(B,n);
 const coincident=aa.reduce((count,a)=>count+bb.filter(b=>a[0]===b[0]&&a[1]===b[1]).length,0);
 return {aa,bb,n,same,coincident,total:aa.length*bb.length-coincident,done:0,cursor:0,direct:0,bounceOnly:0,connected:0,routes:0,bounceRoutes:0,groups:new Map(),aHits:Array(aa.length).fill(0),bHits:Array(bb.length).fill(0),complete:false};
}
function evaluateBlockPair(job,i,j){
 const A=job.aa[i],B=job.bb[j];
 if(A[0]===B[0]&&A[1]===B[1])return;
 const pp=paths(A,B),direct=pp.some(p=>!p.q);
 job.done++;
 if(pp.length){job.connected++;job.aHits[i]++;job.bHits[j]++;if(direct)job.direct++;else job.bounceOnly++;}
 for(const p of pp){
  job.routes++;if(p.q)job.bounceRoutes++;
  const key=p.q?p.face:'direct';
  if(!job.groups.has(key))job.groups.set(key,{key,count:0,min:Infinity,max:0,examples:[]});
  const group=job.groups.get(key);group.count++;group.min=Math.min(group.min,p.length);group.max=Math.max(group.max,p.length);
  // Keep a deterministic reservoir for display. Counts always include every route.
  const record={...p,A,B};
  if(group.examples.length<120)group.examples.push(record);
  else{const slot=((Math.imul(group.count,2654435761)>>>0)%group.count);if(slot<120)group.examples[slot]=record;}
 }
}
function blockRoutes(){
 if(!blockStats?.complete)return [];
 const groups=[...blockStats.groups.values()].filter(g=>route.value==='all'||g.key===route.value),out=[];
 const limit=groups.length?Math.max(1,Math.floor(120/groups.length)):0;
 for(const group of groups)out.push(...group.examples.slice(0,limit));
 return out.slice(0,120);
}
function updateBlockSummary(){
 if(!blockStats)return;
 const j=blockStats;get('progress').value=j.total?j.done/j.total:1;
 get('progress').hidden=j.complete;
 get('block-summary').textContent=j.complete?
 `${j.aa.length} × ${j.bb.length} sampled edge points · ${j.done.toLocaleString()} point pairs${j.coincident?` (${j.coincident} coincident pairs excluded)`:''}. Reachable: ${j.connected.toLocaleString()} / ${j.total.toLocaleString()} (${percent(j.connected,j.total)}). Direct: ${j.direct.toLocaleString()} (${percent(j.direct,j.total)}); bounce-only: ${j.bounceOnly.toLocaleString()} (${percent(j.bounceOnly,j.total)}); unreachable: ${(j.total-j.connected).toLocaleString()} (${percent(j.total-j.connected,j.total)}). ${j.routes.toLocaleString()} routes: ${j.direct.toLocaleString()} direct + ${j.bounceRoutes.toLocaleString()} one-bounce.`:
 `Evaluating ${j.done.toLocaleString()} / ${j.total.toLocaleString()} point pairs (${percent(j.done,j.total)})…`;
}
function startBlock(){
 const n=+get('density').value,key=JSON.stringify([blocks,n]);
 if(key===blockKey){draw();return;}
 blockKey=key;const generation=++blockGeneration,job=blockJob(blocks.a,blocks.b,n);blockStats=job;
 route.innerHTML='<option value="all">All route families</option>';route.disabled=true;get('block-details').innerHTML='';draw();updateBlockSummary();
 function chunk(){
  if(generation!==blockGeneration||mode.value!=='block')return;
  const until=performance.now()+10;
  while(job.cursor<job.aa.length*job.bb.length&&performance.now()<until){
   const k=job.cursor++;evaluateBlockPair(job,Math.floor(k/job.bb.length),k%job.bb.length);
  }
  updateBlockSummary();
  if(job.cursor<job.aa.length*job.bb.length)setTimeout(chunk,0);
  else{
   job.complete=true;route.disabled=false;
   for(const g of job.groups.values())route.add(new Option(`${g.key} · ${g.count} sample pairs`,g.key));
   get('block-details').innerHTML=[...job.groups.values()].map(g=>`<tr><td>${g.key}</td><td>${g.count.toLocaleString()}</td><td>${percent(g.count,job.total)}</td><td>${g.min.toFixed(3)}–${g.max.toFixed(3)}</td></tr>`).join('');
   updateBlockSummary();draw();
  }
 }
 setTimeout(chunk,0);
}

const solid=(x,y)=>x<0||y<0||x>=mapWidth||y>=mapHeight||data.grid[y][x]==='#';
function touching(v){return Math.abs(v-Math.round(v))>1e-8?[Math.floor(v)]:[Math.round(v)-1,Math.round(v)];}
function legal(p){return p.every(Number.isFinite)&&touching(p[0]).every(x=>touching(p[1]).every(y=>!solid(x,y)));}
function clear(A,B){
 if(shot)return shot.clear(A,B);
 const delta=[B[0]-A[0],B[1]-A[1]],cuts=[0,1];
 for(let ax=0;ax<2;ax++)if(Math.abs(delta[ax])>1e-10){
  for(let k=Math.floor(Math.min(A[ax],B[ax]));k<=Math.ceil(Math.max(A[ax],B[ax]));k++){
   const t=(k-A[ax])/delta[ax];if(t>1e-9&&t<1-1e-9)cuts.push(t);
  }
 }
 const sorted=[...new Set(cuts)].sort((x,y)=>x-y),samples=sorted.slice(1,-1);
 for(let k=1;k<sorted.length;k++)samples.push((sorted[k-1]+sorted[k])/2);
 return samples.every(t=>legal([A[0]+t*delta[0],A[1]+t*delta[1]]));
}
function paths(A,B){
 if(Math.hypot(B[0]-A[0],B[1]-A[1])<1e-8)return [];
 const result=[],add=(q,face)=>{const end=q||B;result.push({q,face,length:q?Math.hypot(q[0]-A[0],q[1]-A[1])+Math.hypot(B[0]-q[0],B[1]-q[1]):Math.hypot(B[0]-A[0],B[1]-A[1]),angle:(Math.atan2(end[1]-A[1],end[0]-A[0])*180/Math.PI+360)%360});};
 if(clear(A,B))add(null,'');
 for(const f of data.faces){
  const ax=f.axis,other=1-ax;
  const plane=shot?shot.plane(f):f.c;
  if((A[ax]-plane)*f.n<=0||(B[ax]-plane)*f.n<=0)continue;
  const mirror=[...B];mirror[ax]=2*plane-B[ax];
  const t=(plane-A[ax])/(mirror[ax]-A[ax]),q=[A[0]+t*(mirror[0]-A[0]),A[1]+t*(mirror[1]-A[1])];
  if(q[other]<=f.lo+1e-8||q[other]>=f.hi-1e-8)continue;
  if(Math.abs((B[0]-A[0])*(q[1]-A[1])-(B[1]-A[1])*(q[0]-A[0]))<1e-8)continue;
  if(clear(A,q)&&clear(q,B))add(q,f.id);
 }
 return result;
}
function endpoint(key){return mode.value==='block'?blockCentre(key):mode.value==='pair'?positions[key]:data.points[+get(key).value];}
function setPosition(key,p){
 positions[key]=[...p];const el=get(key),index=data.points.findIndex(v=>v[0]===p[0]&&v[1]===p[1]);
 let custom=el.querySelector('option[value="custom"]');
 if(index>=0){el.value=String(index);if(custom)custom.remove();}
 else{if(!custom){custom=new Option('', 'custom');el.add(custom);}custom.textContent=coord(p)+' · custom';el.value='custom';}
}
function snapForOverview(){for(const key of ['a','b']){const p=positions[key];get(key).value=String(data.pointIndex[`${Math.floor(p[0])},${Math.floor(p[1])}`]);}}

data.points.forEach((p,i)=>{for(const el of [a,b])el.add(new Option(coord(p),i));});
data.examples.forEach((key,i)=>{const [u,v]=key.split(',').map(Number);example.add(new Option(`${i+1}: ${coord(data.points[u])} ↔ ${coord(data.points[v])}`,key));});
function selected(){return paths(endpoint('a'),endpoint('b'));}
function save(){if(window.openai?.setWidgetState)window.openai.setWidgetState({modelContent:{a:coord(endpoint('a')),b:coord(endpoint('b')),view:mode.value},privateContent:{a:a.value,b:b.value,mode:mode.value,positions,blocks,density:get('density').value,bounceEdge:get('bounce-edge').value,edgePoints:get('edge-points').value,edgeStep:get('edge-step').value,edgeOpacityExponent:+get('edge-opacity').value,visibilityLayer:get('visibility-layer').value,visibilityShot:get('visibility-shot').value,
 visibilityFrame:get('visibility-frame').value,visibilityClassification:get('visibility-classification').value,visibilityConnectStraightEdges:get('visibility-connect-edges').checked,visibilityStructuralMerge:get('visibility-chain').checked,visibilityRadius:Number.isFinite(visibilityRadiusInput())&&visibilityRadiusInput()>=0?visibilityRadiusInput():null,mapZoom}}).catch(()=>{});}
function resetRoutes(){if(mode.value==='block'){startBlock();return;}blockGeneration++;blockKey=null;route.disabled=false;if(mode.value==='edge'||mode.value==='visibility'||compareMode()){draw();return;}route.innerHTML='<option value="all">All routes</option>';selected().forEach((p,i)=>route.add(new Option(`${i+1}: ${p.q?'bounce '+p.face:'direct'}`,i)));draw();}
function draw(){
shotSelect.parentElement.hidden=mode.value==='visibility'||compareMode();
const stats=shot&&data===bundledData&&['gain','reach'].includes(mode.value)
  ?(overview??=projectileOverview(data.points,paths)):data;
 get('pick-control').hidden=!visibilityResult?.memberships||mode.value!=='visibility';
 get('combined').hidden=!combined;
 get('map-legend').hidden=!!combined;
const width=drawingWidth(),s=(width-36)/mapWidth,top=28,height=top+mapHeight*s+20;
svg.setAttribute('viewBox',`0 0 ${width} ${height}`);svg.setAttribute('height',height);
const X=x=>28+x*s,Y=y=>top+y*s;
let out='<title>Computed paths and visibility regions on the current tile map</title>';
const i=+a.value,j=+b.value,A=endpoint('a'),B=endpoint('b'),pp=mode.value==='block'?blockRoutes():mode.value==='pair'?selected():[];
data.grid.forEach((row,y)=>[...row].forEach((c,x)=>{
let fill=c==='#'?'var(--bt-wall,var(--muted-foreground))':c==='R'?'var(--secondary)':'var(--bt-floor,var(--background))',opacity=1;
const k=data.pointIndex[`${x},${y}`];
if(k!==undefined&&mode.value==='gain'){fill='var(--viz-series-1)';opacity=.1+.85*stats.degree[k][1]/(stats.maxGain||1);}
if(k!==undefined&&mode.value==='reach'&&k!==i){const p=stats.pairs[`${Math.min(k,i)},${Math.max(k,i)}`]||[];if(p.length)fill=p.some(v=>v[0]===0)?'var(--viz-series-1)':'var(--viz-series-2)';opacity=p.length?.35:1;}
out+=`<rect x="${X(x)}" y="${Y(y)}" width="${s}" height="${s}" fill="${fill}" fill-opacity="${opacity}" stroke="var(--border)" stroke-width=".5"/>`;
if(!authoredMap&&c==='R'&&s>=16)out+=`<text x="${X(x+.5)}" y="${Y(y+.5)+4}" text-anchor="middle" fill="var(--foreground)" font-size="11">R</text>`;
if(mode.value==='gain'&&k!==undefined&&s>=21)out+=`<text x="${X(x+.5)}" y="${Y(y+.5)+4}" text-anchor="middle" fill="var(--foreground)" font-size="11">${stats.degree[k][1]}</text>`;
}));
if(authoredMap)for(const {x,y,tile,layer,slot=0,count=1}of MapEditorModel.nativeIndicators(authoredMap)){const t=MapEditorModel.TILES[tile],label=t.label||(tile===2?'P':t.name[0].toUpperCase());out+=`<g data-map-tile="${tile}"><title>${t.name} (${x+1}, ${y+1}) · visual indicator</title><rect x="${X(x)}" y="${Y(y+slot/count)}" width="${s}" height="${s/count}" fill="${t.color}" fill-opacity=".4"/>`;if(s*mapZoom/count>=12)out+=`<text x="${X(x+.5)}" y="${Y(y+(slot+.5)/count)}" dominant-baseline="central" text-anchor="middle" fill="var(--foreground)" font-size="${Math.min(11,s*.5/count)}">${label}</text>`;out+='</g>';}
out+=visibilityOverlay(X,Y,s);out+=regionViewOverlay(X,Y);out+=comparisonOverlay(X,Y);out+=selectedRegionOutline(X,Y);
 if(visibilityResult?.memberships&&selectedRegion!==null&&!compareMode()&&get('visibility-overlay').checked)
   out+=CoverUI.highlight(visibilityResult,selectedRegion,X,Y);
for(let x=0;x<mapWidth;x+=(width<500?4:2))out+=`<text x="${X(x+.5)}" y="18" text-anchor="middle" fill="var(--foreground)" font-size="12">${x+1}</text>`;
for(let y=0;y<mapHeight;y+=width<500?2:1)out+=`<text x="14" y="${Y(y+.5)+4}" text-anchor="middle" fill="var(--foreground)" font-size="12">${y+1}</text>`;
if(pairMode())pp.forEach((p,k)=>{
if(mode.value==='pair'&&route.value!=='all'&&+route.value!==k)return;
const pts=[p.A||A,...(p.q?[p.q]:[]),p.B||B].map(v=>`${X(v[0])},${Y(v[1])}`).join(' ');
out+=`<polyline points="${pts}" fill="none" stroke="var(--viz-series-${p.q?2:1})" stroke-width="${mode.value==='block'?1:2}" stroke-opacity="${mode.value==='block'?.2:.45}"/>`;
if(p.q&&mode.value!=='block')out+=`<rect x="${X(p.q[0])-3}" y="${Y(p.q[1])-3}" width="6" height="6" fill="var(--viz-series-2)"/><text x="${X(p.q[0])+5}" y="${Y(p.q[1])-5}" fill="var(--foreground)" font-size="12">${k+1}</text>`;
});
if(mode.value==='edge'){
 for(const p of edgeShots()){
  out+=`<polyline data-edge-trajectory="${p.point}" points="${X(p.A[0])},${Y(p.A[1])} ${X(p.q[0])},${Y(p.q[1])}" fill="none" stroke="var(--viz-series-1)" stroke-width="1" stroke-opacity="${edgeOpacity()}" pointer-events="none"/>`;
  out+=`<polyline data-edge-reflection="${p.point}" points="${X(p.q[0])},${Y(p.q[1])} ${X(p.B[0])},${Y(p.B[1])}" fill="none" stroke="var(--viz-series-2)" stroke-width="1" stroke-opacity="${edgeOpacity()}" pointer-events="none"/>`;
 }
 const edge=activeEdge();if(edge)for(let k=0;k<+get('edge-points').value;k++){
  const q=bounceSample(edge,(k+.5)/+get('edge-points').value);
  out+=`<circle data-edge-bounce="${k+1}" cx="${X(q[0])}" cy="${Y(q[1])}" r="2" fill="var(--foreground)" pointer-events="none"/>`;
 }
}
if(mode.value==='edge')for(const edge of bounceEdges){
 const f=edge.face,P=f.axis===0?[f.c,edge.lo]:[edge.lo,f.c],Q=f.axis===0?[f.c,edge.lo+1]:[edge.lo+1,f.c];
 out+=`<line data-bounce-edge="${edge.id}" x1="${X(P[0])}" y1="${Y(P[1])}" x2="${X(Q[0])}" y2="${Y(Q[1])}" stroke="transparent" stroke-width="8" style="cursor:pointer"><title>${edge.label}</title></line>`;
 if(edge.id===get('bounce-edge').value)out+=`<line data-selected-edge="${edge.id}" x1="${X(P[0])}" y1="${Y(P[1])}" x2="${X(Q[0])}" y2="${Y(Q[1])}" stroke="var(--viz-series-2)" stroke-width="3" pointer-events="none"/>`;
}
if(mode.value==='block')for(const key of ['a','b']){
 const cell=blocks[key],coverage=blockStats?.complete?blockStats.connected/blockStats.total:0;
 out+=`<g data-marker="${key}" tabindex="0" role="button" aria-label="Block ${key.toUpperCase()} ${coord(blockCentre(key))}. Drag or use arrow keys to move." style="cursor:grab;touch-action:none;outline:none"><rect data-block="${key}" x="${X(cell[0])}" y="${Y(cell[1])}" width="${s}" height="${s}" fill="var(--viz-series-1)" fill-opacity="${.08+.65*coverage}"/></g>`;
}
if(mode.value==='pair'||mode.value==='reach')for(const [p,label] of [[A,'A'],...(pairMode()?[[B,'B']]:[])])out+=`<g data-marker="${label.toLowerCase()}" ${pairMode()?`tabindex="0" role="button" aria-label="${mode.value==='block'?'Block':'Position'} ${label} ${coord(p)}. Use arrow keys to move." style="cursor:grab;touch-action:none"`:""}><circle cx="${X(p[0])}" cy="${Y(p[1])}" r="14" fill="transparent"/><circle cx="${X(p[0])}" cy="${Y(p[1])}" r="9" fill="var(--foreground)" stroke="var(--background)" stroke-width="1.5"/><text x="${X(p[0])}" y="${Y(p[1])+4}" text-anchor="middle" fill="var(--background)" font-size="12" style="user-select:none">${label}</text></g>`;
updateZoomDisplay();
const focused=document.activeElement?.dataset?.marker;
svg.innerHTML=out;
if(allEdgesSelected())ensureAllEdges(width,height);else cancelAllEdges();
svg.style.touchAction=pairMode()?'none':'auto';
if(focused)svg.querySelector(`[data-marker="${focused}"]`)?.focus({preventScroll:true});
get('drag-help').style.display=pairMode()?'':'none';
get('drag-help').textContent=mode.value==='block'?'Drag A or B to an open grid tile. Arrow keys move a block one tile. Blocks stay aligned to the grid.':'Drag A or B to any open-floor position. Arrow keys move a focused marker; Shift moves in smaller steps. Routes update live.';
for(const key of ['a','b'])get('label-'+key).textContent=(mode.value==='block'?'Block ':'Position ')+key.toUpperCase();
const exampleKey=pairMode()?data.points.findIndex(p=>p[0]===A[0]&&p[1]===A[1])+','+data.points.findIndex(p=>p[0]===B[0]&&p[1]===B[1]):'';
let customExample=example.querySelector('option[value="custom"]');
if(data.examples.includes(exampleKey)){example.value=exampleKey;if(customExample)customExample.remove();}
else if(pairMode()){if(!customExample){customExample=new Option('Custom pair','custom');example.add(customExample);}example.value='custom';}
get('map-legend').textContent=compareMode()?'Teal: P1 only · Orange: P2 only · Grey: shared LOS':mode.value==='visibility'?visibilityResult?.memberships?'Teal · one position   Brighter purple · more overlap   Grey · none   Pink · selected. Click an overlap to choose.':'Colours: connected visibility regions · Lines: region boundaries · R: passable roof':mode.value==='edge'?'Teal: incoming leg · Orange: reflected leg · Dots: fixed bounce positions · R: passable roof':'Teal: direct · Orange: one bounce · R: passable roof · Square: bounce point · Angles clockwise from east';
get('edge-controls').hidden=mode.value!=='edge';drawEdgeDetails();
get('block-legend').textContent='Teal tile shading: fraction of sampled edge-point pairs reachable directly or with one bounce. Lines show up to 120 representative sampled paths; the counts include every tested pair. A pair may appear in several route families.';
get('block-controls').hidden=mode.value!=='block';get('block-results').hidden=mode.value!=='block';
visibilitySummary();regionInspectionSummary();
get('status').textContent=compareMode()?'Compare sampled LOS isovists of two selected regions.':mode.value==='visibility'?(visibilityResult?.memberships?
    (combined?'Combined sampled views. Each position counts once.':selectedRegion===null?'Select a point to inspect its positions.':(visibilityResult.layer==='direct'?'Gold marks the defining edges. ':'Gold marks direct or reflecting faces. Cyan marks destinations. ')+CoverUI.details(visibilityResult,visibilityResult.regions[selectedRegion],coord)):
    visibilityResult?.structuralMerge?'Chained visibility positions; a region can include different corner sets belonging to connected wall structures.':'Direct visibility regions; colours identify connected exposure signatures. No ricochet paths are used.'):mode.value==='edge'?'Full wall-contact → selected bounce point → next wall-contact paths; one reflection, independent of A and B.':mode.value==='block'?`Block A ${coord(A)} ↔ Block B ${coord(B)} · one tile each · ${get('density').value} points per edge`:mode.value==='gain'?`Additional targets opened by one bounce: 0–${stats.maxGain} per position`:
mode.value==='reach'?`A ${coord(A)}: ${stats.degree[i][0]} direct targets + ${stats.degree[i][1]} bounce-only targets. Solid-fill categories: direct / bounce-only.`:
`A ${coord(A)} → B ${coord(B)}: ${Math.hypot(A[0]-B[0],A[1]-B[1])<1e-8?'same position':`${pp.filter(p=>!p.q).length} direct + ${pp.filter(p=>p.q).length} bounce routes`}`;
get('details').innerHTML=mode.value!=='pair'?'':pp.map((p,k)=>`<tr><td>${k+1} · ${p.q?p.face:'direct'}</td><td>${p.angle.toFixed(2)}°</td><td>${p.length.toFixed(3)}</td><td>${p.q?`(${(p.q[0]+.5).toFixed(3)}, ${(p.q[1]+.5).toFixed(3)})`:'—'}</td></tr>`).join('');
route.parentElement.style.display=pairMode()?'':'none';
get('details').closest('.table-responsive').style.display=mode.value==='pair'?'':'none';
example.parentElement.style.display=pairMode()?'':'none';
a.parentElement.style.display=mode.value==='gain'||mode.value==='edge'||mode.value==='visibility'||compareMode()?'none':'';
b.parentElement.style.display=pairMode()?'':'none';
inspector.paint(data,A,X,Y,s);
}
const initial=data.examples[0].split(',');a.value=initial[0];b.value=initial[1];
positions={a:[...data.points[+a.value]],b:[...data.points[+b.value]]};
blocks={a:positions.a.map(Math.floor),b:positions.b.map(Math.floor)};
function syncBlockSelectors(){for(const key of ['a','b'])get(key).value=String(data.pointIndex[blocks[key].join(',')]);}
function restore(v){
 if(v){
  for(const key of ['a','b']){const p=v.positions?.[key]||data.points[+v[key]];if(Array.isArray(p)&&p.length===2&&legal(p))setPosition(key,p);}
  for(const key of ['a','b'])if(validBlock(v.blocks?.[key]))blocks[key]=[...v.blocks[key]];
  if(validBlock(v.blocks?.a)&&validBlock(v.blocks?.b))blocksReady=true;
  if(['2','3','4','6','8','12','16'].includes(String(v.density)))get('density').value=String(v.density);
  mode.value=['pair','block','edge','visibility','compare','reach','gain','bounce'].includes(v.mode)?v.mode:'pair';
  get('bounce-edge').value=v.bounceEdge==='all'||bounceEdges.some(e=>e.id===v.bounceEdge)?v.bounceEdge:'';
  if(['1','2','4','8','12','16'].includes(String(v.edgePoints)))get('edge-points').value=String(v.edgePoints);
  if(['1','2','5','10'].includes(String(v.edgeStep)))get('edge-step').value=String(v.edgeStep);
  if(typeof v.edgeOpacityExponent==='number'&&Number.isFinite(v.edgeOpacityExponent))get('edge-opacity').value=Math.max(-10,Math.min(0,Math.round(v.edgeOpacityExponent)));
  else if(typeof v.edgeOpacity==='number'&&Number.isFinite(v.edgeOpacity))get('edge-opacity').value=Math.max(-10,Math.min(0,Math.round(Math.log10(Math.max(1e-10,v.edgeOpacity/100)))));
  if(typeof v.mapZoom==='number'&&Number.isFinite(v.mapZoom))mapZoom=Math.max(1,Math.min(8,Math.round(v.mapZoom*100)/100));
  for(const [id,value] of [['layer',v.visibilityLayer],['shot',v.visibilityShot],['frame',v.visibilityFrame]]){
    const select=get('visibility-'+id);
    if([...select.options].some(o=>o.value===value))select.value=value;
  }
  if(v.visibilityRadius===null)get('visibility-radius').value='';else if(typeof v.visibilityRadius==='number'&&Number.isFinite(v.visibilityRadius)&&v.visibilityRadius>=0)get('visibility-radius').value=String(v.visibilityRadius);
  if(typeof v.visibilityConnectStraightEdges==='boolean')get('visibility-connect-edges').checked=v.visibilityConnectStraightEdges;
  if(typeof v.visibilityStructuralMerge==='boolean')get('visibility-chain').checked=v.visibilityStructuralMerge;
  if(['edges','corners','angle-union','shared-face','witness'].includes(v.visibilityClassification))get('visibility-classification').value=v.visibilityClassification;
  if(mode.value==='block')syncBlockSelectors();else if(mode.value!=='pair')snapForOverview();
 }
 updateClassificationControls();updateOpacityLabel();resetRoutes();
}
restore(window.openai?.widgetState?.privateContent);
window.addEventListener('openai:set_globals',e=>{if(!drag)restore(e.detail?.globals?.widgetState?.privateContent);});
example.onchange=()=>{if(example.value==='custom')return;const indices=example.value.split(',');if(mode.value==='block'){['a','b'].forEach((key,k)=>blocks[key]=data.points[+indices[k]].map(Math.floor));syncBlockSelectors();}else{mode.value='pair';['a','b'].forEach((key,k)=>setPosition(key,data.points[+indices[k]]));}resetRoutes();save();};
for(const key of ['a','b'])get(key).onchange=()=>{if(get(key).value!=='custom'){if(mode.value==='block')blocks[key]=data.points[+get(key).value].map(Math.floor);else setPosition(key,data.points[+get(key).value]);}else if(mode.value==='block')syncBlockSelectors();resetRoutes();save();};
mode.onchange=()=>{if(inspector.enabled()){clearRegionSelection();get('visibility-overlay').checked=false;}if(combined)stopRegionInspection();resetCompare();if(compareMode()){clearRegionSelection();if(visibilityResult)get('visibility-overlay').checked=true;}if(mode.value==='visibility'||compareMode())get('visibility-panel').open=true;if(mode.value==='block'){if(!blocksReady){for(const key of ['a','b'])blocks[key]=positions[key].map(Math.floor);blocksReady=true;}syncBlockSelectors();}else if(mode.value!=='pair')snapForOverview();else for(const key of ['a','b'])setPosition(key,positions[key]);resetRoutes();save();};
get('density').onchange=()=>{resetRoutes();save();};
route.onchange=draw;
get('bounce-edge').onchange=()=>chooseEdge(get('bounce-edge').value);
get('edge-angles').ontoggle=drawEdgeDetails;
for(const id of ['edge-points','edge-step'])get(id).onchange=()=>{edgePage=0;draw();save();};
get('edge-prev').onclick=()=>{edgePage=Math.max(0,edgePage-1);drawEdgeDetails();};
get('edge-next').onclick=()=>{if(allEdgeJob?.complete)edgePage=Math.min(Math.ceil(allEdgeJob.total/100)-1,edgePage+1);drawEdgeDetails();};
get('edge-opacity').oninput=()=>{
 updateOpacityLabel();
 if(allEdgesSelected())paintAllEdges();else for(const el of svg.querySelectorAll('[data-edge-trajectory],[data-edge-reflection]'))el.setAttribute('stroke-opacity',edgeOpacity());
};
get('edge-opacity').onchange=save;
get('zoom-in').onclick=()=>{setMapZoom(mapZoom+.25);save();};
get('zoom-out').onclick=()=>{setMapZoom(mapZoom-.25);save();};
get('zoom-reset').onclick=resetMapZoom;
get('zoom').oninput=()=>setMapZoom(+get('zoom').value/100);
get('zoom').onchange=save;
get('map-pan').onclick=()=>{mapPanMode=!mapPanMode;updateZoomDisplay();};
mapViewport.addEventListener('wheel',e=>{
 e.preventDefault();const box=mapViewport.getBoundingClientRect(),delta=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?mapViewport.clientHeight:1);
 setMapZoom(mapZoom*Math.exp(-Math.max(-500,Math.min(500,delta))*.002),[e.clientX-box.left,e.clientY-box.top]);queueZoomSave();
},{passive:false});
mapViewport.addEventListener('keydown',e=>{
 if(e.target.closest('input,select,textarea,button'))return;
 if(e.key==='+'||e.key==='='){e.preventDefault();setMapZoom(mapZoom+.25);queueZoomSave();}
 else if(e.key==='-'||e.key==='_'){e.preventDefault();setMapZoom(mapZoom-.25);queueZoomSave();}
 else if(e.key==='0'){e.preventDefault();resetMapZoom();}
});
mapViewport.addEventListener('pointerdown',e=>{
 panIgnoreClick=false;if((e.button!==1&&!mapPanMode)||(e.button!==0&&e.button!==1))return;
 e.preventDefault();e.stopPropagation();panGesture={id:e.pointerId,x:e.clientX,y:e.clientY,left:mapViewport.scrollLeft,top:mapViewport.scrollTop};
 mapViewport.setPointerCapture(e.pointerId);svg.style.cursor='grabbing';
},true);
mapViewport.addEventListener('pointermove',e=>{
 if(!panGesture||e.pointerId!==panGesture.id)return;e.preventDefault();e.stopPropagation();
 mapViewport.scrollLeft=panGesture.left-(e.clientX-panGesture.x);mapViewport.scrollTop=panGesture.top-(e.clientY-panGesture.y);
},true);
function finishPan(e){
 if(!panGesture||e.pointerId!==panGesture.id)return;e.preventDefault();e.stopPropagation();panIgnoreClick=true;panGesture=null;
 if(mapViewport.hasPointerCapture(e.pointerId))mapViewport.releasePointerCapture(e.pointerId);updateZoomDisplay();
}
mapViewport.addEventListener('pointerup',finishPan,true);mapViewport.addEventListener('pointercancel',finishPan,true);
mapViewport.addEventListener('lostpointercapture',e=>{if(panGesture?.id===e.pointerId){panGesture=null;updateZoomDisplay();}});
mapViewport.addEventListener('click',e=>{if(panIgnoreClick){panIgnoreClick=false;e.preventDefault();e.stopPropagation();}},true);
get('visibility-region').onchange=()=>{if(get('visibility-region').value==='')clearRegionSelection();else selectVisibilityRegion(+get('visibility-region').value);};
get('region-clear').onclick=clearRegionSelection;
get('cache-all-regions').onclick=cacheAllRegions;
window.addEventListener('keydown',e=>{
 if(mode.value!=='visibility'||!visibilityResult||visibilityBusy||e.defaultPrevented||e.altKey||e.ctrlKey||e.metaKey||e.target.closest?.('input,select,textarea,[contenteditable=true]'))return;
 const delta={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];if(!delta)return;
 e.preventDefault();const id=directionalRegion(regionMidpoints,selectedRegion,delta,[mapWidth/2,mapHeight/2]);if(id!==null)selectVisibilityRegion(id);
});
 get('compare-run').onclick=runCompare;get('compare-clear').onclick=()=>{resetCompare();draw();};
get('visibility-run').onclick=runVisibility;
get('visibility-cancel').onclick=()=>stopVisibility();
get('visibility-overlay').onchange=draw;
get('visibility-opacity').oninput=draw;
function visibilityParametersChanged(){matrix?.changed();updateClassificationControls();if(visibilityBusy)stopVisibility('Parameters changed; run the analysis again.');visibilityError='';visibilitySummary();}
for(const id of ['visibility-classification','visibility-frame','visibility-layer','visibility-shot','visibility-chain','visibility-connect-edges','visibility-threshold','visibility-resolution'])get(id).onchange=visibilityParametersChanged;
get('visibility-radius').oninput=visibilityParametersChanged;get('visibility-radius').onchange=()=>{visibilityParametersChanged();if(get('visibility-radius').checkValidity())save();};
function exportCurrentMap(format='same'){return MapEditorModel.toLevel(authoredMap||mapFromGrid(data.grid),format);}
get('editor-open').onclick=event=>{
  const launch=window.parent.document.getElementById('switch');
  if(launch){event.preventDefault();launch.click();}
};
function downloadMap(level){const url=URL.createObjectURL(new Blob([JSON.stringify(level,null,2)],{type:'application/json'}));const link=document.createElement('a');link.href=url;link.download='level.json';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function downloadBinary(bytes){const url=URL.createObjectURL(new Blob([bytes],{type:'application/octet-stream'}));const link=document.createElement('a');link.href=url;link.download='map.tilemap';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
get('map-export').onclick=()=>{try{const format=get('export-format').value;if(format==='binary')downloadBinary(MapEditorModel.encodeNativeBinary(authoredMap||mapFromGrid(data.grid)));else downloadMap(exportCurrentMap(format));}catch(error){get('map-message').textContent=error.message;}};
get('map-load').onclick=()=>{try{loadMap(parseMap(get('map-input').value));}catch(error){get('map-message').textContent=error.message;}};
get('map-file').onchange=async()=>{const file=get('map-file').files[0];if(!file)return;try{if(matrix&&/\.btmatrix$/i.test(file.name)){await loadMatrix(file);return}if(file.size>8*1024*1024)throw new Error('Choose a map file smaller than 8 MB.');const bytes=new Uint8Array(await file.arrayBuffer());if(bytes[0]===230){const level=await MapEditorModel.readMapFile(file),map=MapEditorModel.fromLevel(level);loadMap({grid:editorGrid(map),map});get('map-input').value='';}else{const text=new TextDecoder().decode(bytes);const grid=parseMap(text);get('map-input').value=text;loadMap(grid);}}catch(error){get('map-message').textContent=error.message;}};
get('map-reset').onclick=()=>loadMap(bundledData.grid,true);
svg.addEventListener('click',e=>{const hit=e.target.closest('[data-bounce-edge]');if(hit&&mode.value==='edge')chooseEdge(hit.dataset.bounceEdge);});
svg.addEventListener('click',e=>{
 if(suppressRegionClick){suppressRegionClick=false;return;}if(inspector.enabled()){inspector.select(mapPoint(e));return;}
 if(!visibilityResult||!get('visibility-overlay').checked||e.target.closest('[data-marker],[data-bounce-edge]'))return;
 const p=mapPoint(e),r=visibilityResult,w=r.width*r.scale;
 if(p[0]<0||p[1]<0||p[0]>=r.width||p[1]>=r.height)return;
 const id=r.labels[Math.floor(p[1]*r.scale)*w+Math.floor(p[0]*r.scale)];if(id>=0){
  const select=compareMode()?selectCompareRegion:selectVisibilityRegion;
  if(!r.memberships)select(id);
  else {
    const whole=()=>selectZone(r.zoneByAtom[id]);
    if(!compareMode()&&get('pick-whole').checked&&r.memberships[id].length)whole();
    else CoverUI.choose(r,id,select,coord,compareMode()?null:whole);
  }
 }
});
svg.addEventListener('contextmenu',e=>{if(!compareMode())return;e.preventDefault();if(!mapPanMode)runCompare();});
 function mapPoint(e){const pt=new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM().inverse()),s=(drawingWidth()-36)/mapWidth;return [(pt.x-28)/s,(pt.y-28)/s];}
svg.addEventListener('pointerdown',e=>{
 if(!e.target.closest('[data-marker]'))suppressRegionClick=false;
 const marker=e.target.closest('[data-marker]');
 if(!pairMode()||!marker||drag||e.button!==0)return;
 e.preventDefault();suppressRegionClick=true;const key=marker.dataset.marker,p=mapPoint(e);
 drag={key,id:e.pointerId,offset:[endpoint(key)[0]-p[0],endpoint(key)[1]-p[1]]};
 svg.setPointerCapture(e.pointerId);marker.focus({preventScroll:true});
});
function movePointer(e){
 if(!drag||drag.id!==e.pointerId)return;
 const p=mapPoint(e).map((v,k)=>v+drag.offset[k]);
 if(mode.value==='block'){const cell=p.map(Math.floor);if(validBlock(cell)&&cell.some((v,k)=>v!==blocks[drag.key][k])){suppressRegionClick=true;blocks[drag.key]=cell;syncBlockSelectors();resetRoutes();}}else if(legal(p)){if(p.some((v,k)=>Math.abs(v-positions[drag.key][k])>1e-7))suppressRegionClick=true;setPosition(drag.key,p);resetRoutes();}
}
svg.addEventListener('pointermove',movePointer);
function finish(e){if(!drag||drag.id!==e.pointerId)return;drag=null;if(svg.hasPointerCapture(e.pointerId))svg.releasePointerCapture(e.pointerId);save();}
svg.addEventListener('pointerup',e=>{movePointer(e);finish(e);});
svg.addEventListener('pointercancel',finish);
svg.addEventListener('lostpointercapture',finish);
svg.addEventListener('keydown',e=>{
 const key=e.target.closest('[data-marker]')?.dataset.marker,delta={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
 if(!pairMode()||!key||!delta)return;
 e.preventDefault();if(mode.value==='block'){const cell=blocks[key].map((v,k)=>v+delta[k]);if(validBlock(cell)){blocks[key]=cell;syncBlockSelectors();resetRoutes();save();}return;}const step=e.shiftKey?.01:.05,p=positions[key].map((v,k)=>v+delta[k]*step);
 if(legal(p)){setPosition(key,p);resetRoutes();save();}
});

// Separate viewer uses structured clone, preserving typed visibility labels without storage quotas.
const viewerPage=document.body.dataset.viewer==='true';
const viewerWindows=new Map();
const settingIds=['visibility-classification','visibility-frame','visibility-layer','visibility-shot','visibility-threshold','visibility-resolution','visibility-radius','visibility-opacity'];
const launch=document.createElement('button');launch.id='ta-viewer-open';launch.type='button';launch.textContent='Open fullscreen viewer';
get('visibility-run').after(launch);
const launchStatus=document.createElement('span');launchStatus.id='ta-viewer-launch-status';launchStatus.setAttribute('role','status');launch.after(launchStatus);
launch.onclick=()=>{
 if(visibilityBusy||!visibilityResult||visibilityStale()){launchStatus.textContent=' Analyse visibility with the current settings before opening the viewer.';return;}
 const snapshot=structuredClone({grid:data.grid,map:authoredMap,result:visibilityResult,settings:Object.fromEntries(settingIds.map(id=>[id,get(id).value])),chain:get('visibility-chain').checked,connectStraightEdges:get('visibility-connect-edges').checked,overlay:get('visibility-overlay').checked,mode:compareMode()?'compare':'visibility',selectedRegion,zoneId:combined?.zone.id,pickWhole:get('pick-whole').checked,compareIds,compareShown:!!compareViews,cacheAllPinned,cacheEntries:[...regionViewCache.entries()]});
 const child=window.open(new URL('viewer.html',location.href),'_blank');
 if(!child){launchStatus.textContent=' Allow pop-ups to open the viewer.';return;}
 for(const win of viewerWindows.keys())if(win.closed)viewerWindows.delete(win);
 viewerWindows.set(child,snapshot);launchStatus.textContent=' Viewer opened. This configuration stays here.';
};
window.addEventListener('message',event=>{
 if(event.data?.type==='bt-viewer-ready'&&viewerWindows.has(event.source))event.source.postMessage({type:'bt-viewer-state',state:viewerWindows.get(event.source)},event.origin==='null'?'*':event.origin);
});
if(viewerPage){
 document.title='Map visibility viewer';document.body.classList.add('viewer');
 const style=document.createElement('style');style.textContent='.viewer{margin:0;padding:0;max-width:none;overflow:hidden}.viewer #tetris-atlas{margin:100px auto 0}.viewer #tetris-atlas> :not(#ta-map-viewport):not(#ta-viewer-toolbar){display:none!important}.viewer:not(.viewer-ready) #ta-map-viewport{visibility:hidden}.viewer #ta-viewer-toolbar{position:fixed;top:0;left:0;right:0;z-index:10;background:var(--background);padding:8px;display:flex;flex-wrap:wrap;align-items:center;gap:6px;border-bottom:1px solid var(--border)}.viewer button,.viewer select{font:inherit;padding:6px}.viewer #ta-viewer-note{flex-basis:100%;font-size:14px}.viewer #ta-mode{max-width:160px}';document.head.append(style);
 const bar=document.createElement('nav');bar.id='ta-viewer-toolbar';bar.setAttribute('aria-label','Viewer controls');root.prepend(bar);
 const configure=document.createElement('button');configure.textContent='Configure';configure.onclick=()=>{if(window.opener&&!window.opener.closed){window.opener.focus();window.close();}else location.href='explorer.html';};bar.append(configure);
 for(const option of [...mode.options])if(!['visibility','compare'].includes(option.value)){option.hidden=true;option.disabled=true;}
 mode.setAttribute('aria-label','Viewer mode');mode.querySelector('option[value=visibility]').textContent='Inspect';bar.append(mode,get('pick-control'),get('combined'));get('clear-combined').hidden=true;
 for(const id of ['compare-run','compare-clear','region-clear','cache-all-regions','cache-all-status','zoom-out','zoom-in','zoom-reset','map-pan'])bar.append(get(id));
 const fullscreen=document.createElement('button');fullscreen.textContent='Fullscreen';fullscreen.onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();}catch{note.textContent='Fullscreen unavailable. The viewer still fills this page.';}};bar.append(fullscreen);
 const note=document.createElement('div');note.id='ta-viewer-note';note.setAttribute('role','status');note.textContent='Open this viewer from the configuration page after analysing a map.';bar.append(note);
 const status=()=>{get('compare-run').hidden=get('compare-clear').hidden=!compareMode();get('region-clear').hidden=compareMode();if(received)note.textContent=compareMode()?get('compare-status').textContent:(combined?'Combined region':selectedRegion===null?'Click a position':'Position '+(selectedRegion+1))+' · Arrow keys: move by region centroid · Scroll: zoom · Middle-drag: pan.';};
 let received=false;
 new MutationObserver(status).observe(get('compare-status'),{childList:true,subtree:true,characterData:true});
 new MutationObserver(status).observe(get('region-summary'),{childList:true,subtree:true,characterData:true});
 mode.addEventListener('change',status);
 new MutationObserver(status).observe(get('combined'),{attributes:true,attributeFilter:['hidden']});
 const fit=()=>{const top=bar.offsetHeight;root.style.marginTop=top+'px';root.style.width=Math.max(100,Math.min(innerWidth,36+Math.max(1,innerHeight-top-48)*mapWidth/mapHeight))+'px';mapViewport.style.maxHeight=(innerHeight-top)+'px';draw();};
 window.addEventListener('resize',fit);new ResizeObserver(fit).observe(bar);
 window.addEventListener('message',async event=>{
  if(received||!window.opener||event.source!==window.opener||event.data?.type!=='bt-viewer-state')return;
  try{
   const state=event.data.state;loadMap({grid:state.grid,map:state.map});
   for(const id of settingIds)get(id).value=state.settings[id];get('visibility-chain').checked=state.chain;get('visibility-connect-edges').checked=state.connectStraightEdges;updateClassificationControls();
   visibilityResult=state.result;refreshRegionOptions();cacheAllPinned=!!state.cacheAllPinned;for(const [id,view] of state.cacheEntries||[])if(visibilityResult.regions[id])cacheRegionView(id,view);get('visibility-overlay').disabled=false;get('visibility-overlay').checked=true;
   get('pick-whole').checked=!!state.pickWhole;mode.value=state.mode;mode.onchange();received=true;document.body.classList.add('viewer-ready');status();fit();
   if(compareMode()){for(const id of state.compareIds)selectCompareRegion(id);if(state.compareShown)await runCompare();}
   else if(state.zoneId!=null)selectZone(state.zoneId);else if(state.selectedRegion!==null)await selectVisibilityRegion(state.selectedRegion);
  }catch(error){note.textContent='Could not restore viewer: '+error.message+'. Return to Configure and open it again.';}
 });
 mode.value='visibility';status();fit();
 if(window.opener)window.opener.postMessage({type:'bt-viewer-ready'},'*');
}

matrix=matrixPanel(get,visibilityStale,()=>exportCurrentMap('tilemap'));
    async function loadMatrix(file){
      const {input,r,rows}=await MatrixFile.unpack(file,parseMap);
      const shot=r.shotRadius?projectileRadii.findIndex(v=>v/100===r.shotRadius):'point';
      if(shot===-1)throw Error('Unsupported projectile radius.');
      loadMap(input);
      for(const [key,value] of Object.entries({classification:r.classification,layer:r.layer,frame:r.frame,
          resolution:r.minSize,threshold:r.threshold,radius:r.radius??'',shot}))get('visibility-'+key).value=value;
      get('visibility-connect-edges').checked=r.connectStraightEdges;
      updateClassificationControls();visibilityResult=r;refreshRegionOptions();
      get('visibility-overlay').disabled=false;get('visibility-overlay').checked=true;
      matrix.reset(r,rows);
      get('map-message').textContent='Loaded '+r.width+' × '+r.height+' map with position matrix.';
      draw();
    }
    window.btMap={
      loadMatrix,exportMatrix:matrix.exportFile,
      load(value){loadMap(parseMap(JSON.stringify(value)));},
      read:()=>exportCurrentMap('tilemap'),
      readFile:MapEditorModel.readMapFile,
      game:()=>exportCurrentMap('game'),
      binary:()=>MapEditorModel.encodeNativeBinary(authoredMap||mapFromGrid(data.grid)),
      report(){
        if(!visibilityResult||visibilityStale())throw Error('Run Analyse visibility before saving a report.');
        return {map:this.read(),settings:Object.fromEntries(settingIds.map(id=>[id,get(id).value])),result:visibilityResult};
      },
      palette(colors){
        document.documentElement.style.setProperty('--bt-wall',colors.map.wallFace);
        document.documentElement.style.setProperty('--bt-floor',colors.map.floor);
        draw();
      }
    };
    window.addEventListener('resize',updateZoomDisplay);
new ResizeObserver(draw).observe(root);
})();
