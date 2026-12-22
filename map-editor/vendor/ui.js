
/* Edge DevTools Local Overrides: Neonflower-style UI on the native BlockTanks editor.
   All editing persists through the game's existing TileMap object and Save dialog. */
(()=>{
'use strict';
if(window.__afocBTLoaded)return;window.__afocBTLoaded=true;
const L={roof:1,blueSpawn:2,redSpawn:2,ffaSpawn:3,controlPoint:4,redFlag:5,blueFlag:5,forceField:6,weapon:6,rapid:6,bomb:6,flashbang:6,rocket:6,grenade:6,sniper:6,shotgun:6,minigun:6,bottlebomb:6};
const T=[['base','Floor','#20242b'],['wall','Wall','#a5aebc'],['fence','Fence','#a99a80'],['ice','Ice','#84c4de'],['bounce','Bounce','#9e80cf'],['blueWall','Blue wall','#5f91c9'],['redWall','Red wall','#cb6772'],['blueWallPale','Pale blue wall','#9cbbe0'],['redWallPale','Pale red wall','#d6a1a6'],['roof','Roof','#566373'],['blueSpawn','Blue spawn','#5a97e5'],['redSpawn','Red spawn','#e06167'],['ffaSpawn','FFA spawn','#e9d87e'],['controlPoint','Control point','#efc866'],['redFlag','Red flag','#c95761'],['blueFlag','Blue flag','#467cc8'],['weapon','Weapon','#dfa548'],['rapid','Rapid','#d7ab44'],['bomb','Bomb','#db8b54'],['flashbang','Flashbang','#eacb77'],['rocket','Rocket','#b57952'],['grenade','Grenade','#a9c46e'],['sniper','Sniper','#7cbf9a'],['shotgun','Shotgun','#c59163'],['minigun','Minigun','#ae9ac9'],['bottlebomb','Bottlebomb','#a6d5bd'],['forceField','Force field','#6ab8be']];
// Native portal IDs use eight channels and three activation frequencies.
const PORTAL_COLORS=['#ef7676','#7baaff','#b68be3','#eda15b','#7fc187','#73d5cc','#e999c9','#b3b8c1'];
for(const mode of ['', 'Frequent', 'Fixed'])for(let channel=1;channel<=8;channel++){
 const id='portal'+mode+channel;L[id]=6;T.push([id,(mode||'Rare')+' portal '+channel,PORTAL_COLORS[channel-1]]);
}
const portalLabel=id=>{const match=/^portal(Fixed|Frequent)?([1-8])$/.exec(id);return match?(match[1]==='Fixed'?'PX':match[1]==='Frequent'?'PF':'P')+match[2]:null;};
const COLORS=Object.fromEntries(T.map(a=>[a[0],a[2]])),NAMES=Object.fromEntries(T.map(a=>[a[0],a[1]]));
const TOOLS={pencil:'Pencil',eraser:'Eraser',fill:'Fill',line:'Line',rectangle:'Rectangle',ellipse:'Ellipse',picker:'Pick tile',select:'Select',pan:'Pan'};
const KEYS={b:'pencil',e:'eraser',f:'fill',l:'line',r:'rectangle',o:'ellipse',i:'picker',m:'select',h:'pan'};
const $=id=>document.getElementById(id),clone=x=>structuredClone(x),layer=id=>L[id]??0;
let m,canvas,ctx,vp,tool='pencil',tile='wall',zoom=16,ox=0,oy=0,gesture=null,selection=null,clip=null,space=false,hover={x:1,y:1},dirty=false;
let undo=[],redo=[],queue=Promise.resolve();
const inside=(x,y)=>x>=0&&y>=0&&x<m.width&&y<m.height,edge=(x,y)=>x===0||y===0||x===m.width-1||y===m.height-1;
const snap=()=>clone(m);
function normalize(a){
 for(let y=0;y<a.height;y++)for(let x=0;x<a.width;x++)if(x===0||y===0||x===a.width-1||y===a.height-1){
  a.layers[0][y][x]='wall';for(let l=1;l<7;l++)a.layers[l][y][x]='blank';if(a.rotations)for(let l=0;l<7;l++)a.rotations[l][y][x]=0;if(a.editorInfo?.immutableGrid)a.editorInfo.immutableGrid[y][x]=true;
 }
 a.attributes=a.attributes.filter(p=>p.x>0&&p.y>0&&p.x<a.width-1&&p.y<a.height-1);
}
function verify(a){
 if(!a||!Number.isInteger(a.width)||!Number.isInteger(a.height)||a.width<5||a.height<5||a.width>75||a.height>75||a.layers?.length!==7)throw Error('Expected a 5–75 x 5–75, seven-layer map');
 const allowed=new Set(window.tileset.map(t=>t.id));
 for(const lay of a.layers){if(lay.length!==a.height)throw Error('Invalid layer height');for(const row of lay)if(row.length!==a.width||row.some(id=>!allowed.has(id)))throw Error('Unsupported tile ID or row width');}
 if(!Array.isArray(a.attributes))throw Error('Missing attributes');metadata(a);
}
function metadata(a){
 if(a.version!==undefined&&![3,4].includes(a.version))throw Error('Unsupported native TileMap version');a.version=4;a.layerCount=7;
 a.rotations??=Array.from({length:7},()=>Array.from({length:a.height},()=>Array(a.width).fill(0)));
 a.editorInfo??={};a.editorInfo.emptyTypes??=['base',...Array(6).fill('blank')];a.editorInfo.tileSize??=50;a.editorInfo.clearOnErase??=true;
 a.editorInfo.immutableGrid??=Array.from({length:a.height},()=>Array(a.width).fill(false));
 const grid=(rows,test)=>Array.isArray(rows)&&rows.length===a.height&&rows.every(row=>Array.isArray(row)&&row.length===a.width&&row.every(test));
 if(!Array.isArray(a.editorInfo.emptyTypes)||a.editorInfo.emptyTypes.length!==7)throw Error('Invalid native layer metadata');
 if(a.rotations.length!==7||!a.rotations.every(rows=>grid(rows,n=>Number.isInteger(n)&&n>=0&&n<=3)))throw Error('Invalid native rotations');
 if(!grid(a.editorInfo.immutableGrid,n=>typeof n==='boolean'))throw Error('Invalid native locked-cell grid');
 for(const attr of a.attributes)if(!attr||!Number.isInteger(attr.x)||!Number.isInteger(attr.y)||!Number.isInteger(attr.layer)||attr.x<0||attr.y<0||attr.x>=a.width||attr.y>=a.height||attr.layer<0||attr.layer>=7||!attr.data||typeof attr.data!=='object')throw Error('Invalid native attributes');
}
function bt(a=m){return {...clone(a.gameExtras||{}),...window.fromTilemapToBlockTanks({width:a.width,height:a.height,layers:a.layers,attributes:a.attributes})};}
function layered(a=m){const result=clone(a);delete result.gameExtras;return result;}
function download(name,obj){
 const blob=obj instanceof Uint8Array?new Blob([obj],{type:'application/octet-stream'}):new Blob([JSON.stringify(obj,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');
 a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),12000);
}
async function sync(a){
 window.map.setAllImmutable(false);
 if(window.map.getWidth()!==a.width||window.map.getHeight()!==a.height)window.map.resize(a.width,a.height);
 const old=await TileMap.loadMap(window.map.export());
 // First clear changed tiles; then write all nonblank tiles, preserving layer order.
 for(let l=0;l<7;l++)for(let y=0;y<a.height;y++)for(let x=0;x<a.width;x++){
  if(old.layers[l][y][x]!==a.layers[l][y][x])window.map.setTile(x,y,l,l===0?'base':'blank');
 }
 for(let l=0;l<7;l++)for(let y=0;y<a.height;y++)for(let x=0;x<a.width;x++){
  const id=a.layers[l][y][x];if(id!==(l===0?'base':'blank'))window.map.setTile(x,y,l,id);
 }
 for(const p of old.attributes||[])try{window.map.clearAttribute(p.x,p.y,p.layer,TileMap.action_types.NONE);}catch(_){}
 for(const p of a.attributes)window.map.setAttribute(p.x,p.y,p.layer,clone(p.data),TileMap.action_types.NONE);
 if(typeof window.map.setTileRotation==='function')for(let l=0;l<7;l++)for(let y=0;y<a.height;y++)for(let x=0;x<a.width;x++)window.map.setTileRotation(x,y,l,a.rotations[l][y][x],TileMap.action_types.NONE);
 if(typeof window.map.setImmutable==='function')for(let y=0;y<a.height;y++)for(let x=0;x<a.width;x++)window.map.setImmutable(x,y,a.editorInfo.immutableGrid[y][x]);
 window.createMapBorder();window.map.initializeHistory();
 const actual=await TileMap.loadMap(window.map.export());
 if(JSON.stringify(actual.layers)!==JSON.stringify(a.layers))throw Error('Native tile rules changed an overlapping tile. Export a backup before reloading.');
 const attrs=value=>JSON.stringify((value||[]).map(p=>({x:p.x,y:p.y,layer:p.layer,data:p.data})).sort((p,q)=>p.layer-q.layer||p.y-q.y||p.x-q.x));
 if(attrs(actual.attributes)!==attrs(a.attributes))throw Error('Native attributes did not round-trip.');
 if(actual.rotations&&JSON.stringify(actual.rotations)!==JSON.stringify(a.rotations))throw Error('Native rotations did not round-trip.');
 if(actual.editorInfo?.immutableGrid&&JSON.stringify(actual.editorInfo.immutableGrid)!==JSON.stringify(a.editorInfo.immutableGrid))throw Error('Native locked-cell metadata did not round-trip.');
 window.SAVE=true;
}
function schedule(){
 window.btMap?.changed?.();

 const a=snap();
 queue=queue.catch(e=>console.error('Previous sync failed:',e)).then(()=>sync(a));
 queue.catch(e=>{syncError=e;console.error('Sync failed:',e);stat('Sync failed. Export a backup and reload before saving.',true);});
}
function commit(before){
 normalize(m);if(JSON.stringify(before)===JSON.stringify(m)){draw();return;}
 undo.push(before);if(undo.length>60)undo.shift();redo=[];dirty=true;schedule();draw();
}
function hist(isUndo){
 cancel();const src=isUndo?undo:redo,dst=isUndo?redo:undo;if(!src.length)return;
 dst.push(snap());m=src.pop();selection=null;dirty=true;schedule();draw();
}
function paint(x,y,id){
 if(!inside(x,y)||edge(x,y))return;
 if(id==='base'){
  for(let l=0;l<7;l++){m.layers[l][y][x]=l===0?'base':'blank';m.rotations[l][y][x]=0;}
  m.attributes=m.attributes.filter(p=>p.x!==x||p.y!==y);return;
 }
 const l=layer(id);
 if(m.layers[l][y][x]===id)return;
 const rule=window.tileset.find(t=>t.id===id)?.erases;
 for(let other=0;other<7;other++)if(other!==l){
  const erase=rule==='*'||Array.isArray(rule)&&(rule.includes(m.layers[other][y][x])||rule.includes(other));
  const fallback=rule===undefined&&((l===0&&id==='wall')||(l>0&&other===0&&['wall','blueWall','redWall','blueWallPale','redWallPale'].includes(m.layers[0][y][x])));
  if(erase||fallback){m.layers[other][y][x]=other?'blank':'base';m.rotations[other][y][x]=0;m.attributes=m.attributes.filter(p=>p.x!==x||p.y!==y||p.layer!==other);}
 }
 m.layers[l][y][x]=id;m.rotations[l][y][x]=0;
 m.attributes=m.attributes.filter(p=>p.x!==x||p.y!==y||p.layer!==l);
 if(id==='controlPoint')m.attributes.push({x,y,layer:l,data:{range:5,radius:5}});
 if(id==='forceField')m.attributes.push({x,y,layer:l,data:{radius:1}});
}
function visible(x,y){
 const mode=$('afoc-mode').value;
 for(let l=6;l>=0;l--){
  if((l===2&&mode==='ffa')||(l===3&&mode!=='ffa')||(l===4&&mode!=='cp')||(l===5&&mode!=='ctf'))continue;
  const id=m.layers[l][y][x];if(id!=='blank'&&id!=='base')return id;
 }
 return 'base';
}
function draw(){
 if(!canvas||!m)return;
 const w=vp.clientWidth,h=vp.clientHeight,d=devicePixelRatio||1;
 if(canvas.width!==Math.round(w*d)||canvas.height!==Math.round(h*d)){canvas.width=Math.round(w*d);canvas.height=Math.round(h*d);}
 ctx.setTransform(d,0,0,d,0,0);ctx.clearRect(0,0,w,h);ctx.save();ctx.translate(ox,oy);ctx.scale(zoom,zoom);
 ctx.fillStyle=COLORS.base;ctx.fillRect(0,0,m.width,m.height);
 for(let y=0;y<m.height;y++)for(let x=0;x<m.width;x++){
  const id=visible(x,y);if(id==='base')continue;
  ctx.fillStyle=COLORS[id]||'#9ca3af';ctx.fillRect(x,y,1,1);
  if(layer(id)>1&&zoom>=15){ctx.fillStyle='#111825';ctx.font='bold .5px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(portalLabel(id)||(id.endsWith('Spawn')?'S':id==='controlPoint'?'C':id==='forceField'?'F':'W'),x+.5,y+.5);}
 }
 if($('afoc-grid').checked&&zoom>=8){ctx.strokeStyle='#ffffff1a';ctx.lineWidth=1/zoom;ctx.beginPath();
  for(let x=0;x<=m.width;x++){ctx.moveTo(x,0);ctx.lineTo(x,m.height);}
  for(let y=0;y<=m.height;y++){ctx.moveTo(0,y);ctx.lineTo(m.width,y);}ctx.stroke();
 }
 ctx.strokeStyle='#59616d';ctx.lineWidth=1/zoom;ctx.strokeRect(0,0,m.width,m.height);
 if(selection){ctx.strokeStyle='#9ac3ff';ctx.lineWidth=1.5/zoom;ctx.setLineDash([5/zoom,3/zoom]);ctx.strokeRect(selection.x,selection.y,selection.w,selection.h);ctx.setLineDash([]);}
 ctx.restore();
 document.querySelectorAll('#afoc-ui [data-tool]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.tool===tool));
 document.querySelectorAll('#afoc-ui [data-tile]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.tile===tile));
 $('afoc-undo').disabled=!undo.length;$('afoc-redo').disabled=!redo.length;canvas.style.cursor=space||tool==='pan'?'grab':'crosshair';refreshControls();
}
function fit(){
 const narrow=vp.clientWidth<700;
 const left=narrow?$('afoc-tool-sidebar').offsetWidth+26:80;
 const width=vp.clientWidth-left-(narrow?10:80);
 zoom=Math.max(1,Math.min(width/m.width,(vp.clientHeight-152)/m.height,40));
 ox=left+(width-m.width*zoom)/2;oy=(vp.clientHeight-m.height*zoom)/2;draw();
}
function scale(f,p={x:vp.clientWidth/2,y:vp.clientHeight/2}){const z=Math.max(1,Math.min(80,zoom*f));ox=p.x-(p.x-ox)*z/zoom;oy=p.y-(p.y-oy)*z/zoom;zoom=z;draw();}
const local=e=>{const r=canvas.getBoundingClientRect();return{x:e.clientX-r.left,y:e.clientY-r.top};};
const point=e=>{const p=local(e);return{x:Math.floor((p.x-ox)/zoom),y:Math.floor((p.y-oy)/zoom)};};
const bounds=(a,b)=>({x:Math.min(a.x,b.x),y:Math.min(a.y,b.y),w:Math.abs(a.x-b.x)+1,h:Math.abs(a.y-b.y)+1});
function brush(x,y,id){
 const n=id==='base'?1:Math.max(1,Math.min(16,Number($('afoc-size').value)||1));
 for(let j=0;j<n;j++)for(let i=0;i<n;i++)paint(x+i-Math.floor((n-1)/2),y+j-Math.floor((n-1)/2),id);
}
function segment(x0,y0,x1,y1,fn){
 const dx=Math.abs(x1-x0),dy=-Math.abs(y1-y0),sx=x0<x1?1:-1,sy=y0<y1?1:-1;let err=dx+dy;
 for(;;){fn(x0,y0);if(x0===x1&&y0===y1)break;const e=2*err;if(e>=dy){err+=dy;x0+=sx;}if(e<=dx){err+=dx;y0+=sy;}}
}
function flood(x,y,id){
 const l=layer(id),old=m.layers[l][y][x],want=id==='base'?'base':id;if(old===want)return;
 const todo=[[x,y]],seen=new Set();
 while(todo.length){const [a,b]=todo.pop(),k=b*m.width+a;if(!inside(a,b)||edge(a,b)||seen.has(k)||m.layers[l][b][a]!==old)continue;
  seen.add(k);paint(a,b,id);todo.push([a+1,b],[a-1,b],[a,b+1],[a,b-1]);
 }
}
function selectionContains(p){return selection&&p.x>=selection.x&&p.x<selection.x+selection.w&&p.y>=selection.y&&p.y<selection.y+selection.h;}
function copy(){
 if(!selection)return;
 clip={w:selection.w,h:selection.h,cells:[],attrs:[],rotations:[]};
 for(let j=0;j<selection.h;j++)for(let i=0;i<selection.w;i++){clip.cells.push(m.layers.map(a=>a[selection.y+j][selection.x+i]));clip.rotations.push(m.rotations.map(a=>a[selection.y+j][selection.x+i]));}
 clip.attrs=m.attributes.filter(a=>a.x>=selection.x&&a.x<selection.x+selection.w&&a.y>=selection.y&&a.y<selection.y+selection.h).map(a=>({...clone(a),x:a.x-selection.x,y:a.y-selection.y}));
 stat('Selection copied');draw();
}
function eraseSelected(){if(!selection)return;for(let y=selection.y;y<selection.y+selection.h;y++)for(let x=selection.x;x<selection.x+selection.w;x++)paint(x,y,'base');}
function stamp(c,x,y){
 for(let j=0;j<c.h;j++)for(let i=0;i<c.w;i++){
  const tx=x+i,ty=y+j;if(!inside(tx,ty)||edge(tx,ty))continue;
  paint(tx,ty,'base');
  for(const id of c.cells[j*c.w+i])if(id!=='base'&&id!=='blank')paint(tx,ty,id);for(let l=0;l<7;l++)m.rotations[l][ty][tx]=c.rotations?.[j*c.w+i]?.[l]??0;
 }
 for(const a of c.attrs){const tx=x+a.x,ty=y+a.y;if(!inside(tx,ty)||edge(tx,ty))continue;
  m.attributes=m.attributes.filter(p=>p.x!==tx||p.y!==ty||p.layer!==a.layer);m.attributes.push({...clone(a),x:tx,y:ty});
 }
}
function preview(g,p){
 m=clone(g.before);
 if(g.kind==='move'){
  selection=g.original;eraseSelected();
  const x=Math.max(1,Math.min(m.width-1-g.clip.w,g.original.x+p.x-g.start.x)),y=Math.max(1,Math.min(m.height-1-g.clip.h,g.original.y+p.y-g.start.y));
  stamp(g.clip,x,y);selection={x,y,w:g.clip.w,h:g.clip.h};return;
 }
 if(g.kind==='line')segment(g.start.x,g.start.y,p.x,p.y,(x,y)=>brush(x,y,g.id));
 if(g.kind==='rectangle'||g.kind==='ellipse'){
  const b=bounds(g.start,p),solid=$('afoc-solid').checked;
  for(let y=b.y;y<b.y+b.h;y++)for(let x=b.x;x<b.x+b.w;x++){
   let hit;
   if(g.kind==='rectangle')hit=solid||x===b.x||y===b.y||x===b.x+b.w-1||y===b.y+b.h-1;
   else{const rx=b.w/2,ry=b.h/2,cx=b.x+rx-.5,cy=b.y+ry-.5,insideOval=(xx,yy)=>((xx-cx)/rx)**2+((yy-cy)/ry)**2<=1;
    hit=insideOval(x,y)&&(solid||!insideOval(x+1,y)||!insideOval(x-1,y)||!insideOval(x,y+1)||!insideOval(x,y-1));
   }
   if(hit)brush(x,y,g.id);
  }
 }
}
function cancel(){if(gesture?.before)m=gesture.before;gesture=null;draw();}
function toolSet(id){cancel();tool=id;selection=null;draw();}
function installInput(){
 canvas.oncontextmenu=e=>e.preventDefault();
 canvas.onpointerdown=e=>{
  if(gesture||![0,1,2].includes(e.button))return;e.preventDefault();canvas.focus();canvas.setPointerCapture(e.pointerId);
  const p=point(e);hover=p;
  if(space||tool==='pan'||e.button===1){gesture={kind:'pan',start:local(e),ox,oy};return;}
  if(!inside(p.x,p.y))return;
  if(tool==='picker'&&e.button!==2){tile=visible(p.x,p.y);$('afoc-tile-name').textContent=NAMES[tile];draw();return;}
  const kind=e.button===2?'eraser':tool,id=kind==='eraser'?'base':tile,before=snap();
  gesture={kind,id,start:p,last:p,before};
  if(kind==='fill'){flood(p.x,p.y,id);gesture=null;commit(before);}
  else if(kind==='select'){if(selectionContains(p)){copy();gesture.clip=clone(clip);gesture.original={...selection};gesture.kind='move';}else selection={...p,w:1,h:1};}
  else if(kind==='pencil'||kind==='eraser')brush(p.x,p.y,id);
  draw();
 };
 canvas.onpointermove=e=>{
  const p=point(e);hover=p;
  if(!gesture)return;const g=gesture;
  if(g.kind==='pan'){const q=local(e);ox=g.ox+q.x-g.start.x;oy=g.oy+q.y-g.start.y;}
  else if(g.kind==='pencil'||g.kind==='eraser')segment(g.last.x,g.last.y,p.x,p.y,(x,y)=>brush(x,y,g.id));
  else if(g.kind==='select')selection=bounds(g.start,{x:Math.max(0,Math.min(m.width-1,p.x)),y:Math.max(0,Math.min(m.height-1,p.y))});
  else preview(g,p);
  g.last=p;draw();
 };
 canvas.onpointerup=e=>{if(!gesture)return;const g=gesture;gesture=null;if(canvas.hasPointerCapture(e.pointerId))canvas.releasePointerCapture(e.pointerId);
  if(g.before&&g.kind!=='select')commit(g.before);draw();};
 canvas.onpointercancel=cancel;canvas.onlostpointercapture=()=>{if(gesture)cancel();};
 canvas.addEventListener('wheel',e=>{e.preventDefault();if(!gesture)scale(e.deltaY<0?1.15:1/1.15,local(e));},{passive:false});
 window.addEventListener('keydown',e=>{
  if(e.target.closest('input,textarea,select,dialog,[contenteditable="true"]')||openPanel||document.querySelector('#afoc-ui dialog[open],.prompt[style*="block"]'))return;
  // Keep native button activation; editor shortcuts still work after toolbar clicks.
  if(e.target.closest('button')&&(e.key===' '||e.key==='Enter'))return;
  const k=e.key.toLowerCase(),mod=e.ctrlKey||e.metaKey;
  if(k===' '){e.preventDefault();space=true;draw();return;}
  if(k==='escape'){cancel();selection=null;draw();return;}
  if(gesture)return;
  if(mod&&['z','y','c','v','s'].includes(k)){
   e.preventDefault();e.stopImmediatePropagation();
   if(k==='z')hist(!e.shiftKey);if(k==='y')hist(false);if(k==='c')copy();
   if(k==='v'&&clip){const before=snap(),x=Math.max(1,Math.min(m.width-1-clip.w,hover.x)),y=Math.max(1,Math.min(m.height-1-clip.h,hover.y));
    stamp(clip,x,y);selection={x,y,w:clip.w,h:clip.h};commit(before);
   }
   if(k==='s')$('afoc-save').click();return;
  }
  if(KEYS[k]){e.preventDefault();e.stopImmediatePropagation();toolSet(KEYS[k]);}
  if((k==='delete'||k==='backspace')&&selection){e.preventDefault();const before=snap();eraseSelected();selection=null;commit(before);}
 },true);
 window.addEventListener('keyup',e=>{if(e.key===' '){space=false;draw();}},true);
 window.addEventListener('blur',()=>{space=false;cancel();});
}
function createMap(width,height){if(!Number.isInteger(width)||!Number.isInteger(height)||width<5||height<5||width>75||height>75)throw Error('Native dimensions must be whole numbers from 5 to 75');}
function toNative(a){return layered(a);}
function validateNative(a){if(![3,4].includes(a.version))throw Error('Unsupported native TileMap version');verify(a);return a;}
const nativeHeader=[230,51,45,63,52,51,58,49,59,7,1,24],nativeFooter=[55,51,56,48];
function decodeNativeBinary(bytes){
 let cursor=0;const take=n=>{if(cursor+n>bytes.length)throw Error('Truncated native map.');const v=bytes.slice(cursor,cursor+n);cursor+=n;return v;},number=n=>take(n).reduce((a,b)=>a*256+b,0),text=()=>{const start=cursor;while(cursor<bytes.length&&bytes[cursor]!==0)cursor++;if(cursor===bytes.length)throw Error('Truncated native text section.');const s=new TextDecoder().decode(bytes.slice(start,cursor));cursor++;return s;};
 if(!nativeHeader.every(v=>v===number(1)))throw Error('Invalid native map header.');const version=number(1);if(![3,4].includes(version))throw Error('Unsupported native map version.');const flags=number(1);if(flags>1)throw Error('Unsupported native map flags.');const tileset=flags?JSON.parse(text()):undefined,count=number(2);if(!count||count>1024)throw Error('Invalid native tile dictionary.');const dictionary=Array.from({length:count},text),bits=Math.max(1,Math.ceil(Math.log2(count))),width=number(2),height=number(2),layerCount=number(2);createMap(width,height);if(layerCount<1||layerCount>32)throw Error('Invalid native layer count.');
 const packed=take(Math.ceil(width*height*layerCount*bits/8));let bit=0;const layers=Array.from({length:layerCount},()=>Array.from({length:height},()=>Array.from({length:width},()=>{let value=0;for(let j=0;j<bits;j++,bit++)value=value*2+((packed[bit>>3]>>(7-(bit%8)))&1);if(value>=count)throw Error('Invalid native tile index.');return dictionary[value];})));
 const attributes=JSON.parse(text()),editorInfo=JSON.parse(text()),rotations=version===4?JSON.parse(text()):Array.from({length:layerCount},()=>Array.from({length:height},()=>Array(width).fill(0)));
 if(!nativeFooter.every(v=>v===number(1))||cursor!==bytes.length)throw Error('Invalid native map footer.');return validateNative({version:4,width,height,layerCount,layers,attributes,editorInfo,rotations,...(tileset?{tileset}:{})});
}
function encodeNativeBinary(map=m){
 const doc=validateNative(toNative(map)),bytes=[...nativeHeader,4,doc.tileset?1:0],encoder=new TextEncoder(),number=(v,n)=>{for(let b=n-1;b>=0;b--)bytes.push((v>>(8*b))&255);},text=s=>{for(const byte of encoder.encode(s))bytes.push(byte);bytes.push(0);};if(doc.tileset)text(JSON.stringify(doc.tileset));const dictionary=[...new Set(doc.layers.flat(2))];number(dictionary.length,2);dictionary.forEach(text);number(doc.width,2);number(doc.height,2);number(doc.layerCount,2);const bits=Math.max(1,Math.ceil(Math.log2(dictionary.length))),ids=new Map(dictionary.map((id,i)=>[id,i]));let byte=0,used=0;
 for(const id of doc.layers.flat(2)){const value=ids.get(id);for(let b=bits-1;b>=0;b--){byte=(byte<<1)|((value>>b)&1);if(++used===8){bytes.push(byte);used=byte=0;}}}if(used)bytes.push(byte<<(8-used));text(JSON.stringify(doc.attributes));text(JSON.stringify(doc.editorInfo));text(JSON.stringify(doc.rotations));bytes.push(...nativeFooter);return new Uint8Array(bytes);
}

function gameToNative(value){
 if(!value||!Array.isArray(value.map)||!value.map.length||!Array.isArray(value.map[0]))throw Error('Expected native game JSON, layered JSON or an editor file');
 const height=value.map.length,width=value.map[0].length;createMap(width,height);
 if(!value.map.every(row=>Array.isArray(row)&&row.length===width&&row.every(v=>Number.isInteger(v)&&v>=0&&v<=8)))throw Error('Invalid native terrain grid');
 const keys=['roof_spawns','red_spawns','blue_spawns','ffa_spawns','control_points','red_flag_spawns','blue_flag_spawns','power_up_spawns','force_field_spawns','portals'];
 for(const key of keys){if(value[key]!==undefined&&!Array.isArray(value[key]))throw Error('Invalid '+key);for(const entry of value[key]||[]){const x=(entry[0]-50)/100,y=(entry[1]-50)/100;if(!Array.isArray(entry)||!Number.isInteger(x)||!Number.isInteger(y)||x<0||y<0||x>=width||y>=height)throw Error('Invalid cell-centre pixel coordinates in '+key);if(key==='force_field_spawns'&&(!Number.isFinite(entry[2])||entry[2]<0))throw Error('Invalid force-field radius');if(key==='control_points'&&(!Number.isFinite(entry[2])||!Number.isFinite(entry[3])||entry[2]<0||entry[3]<0))throw Error('Invalid control-point range/radius');if(key==='portals'&&(!Number.isInteger(entry[2])||entry[2]<1||entry[2]>8||![undefined,0,1,2].includes(entry[3])))throw Error('Invalid portal channel or frequency');}}
 const result=clone(window.fromBlockTanksToTilemap(value));result.gameExtras=Object.fromEntries(Object.entries(value).filter(([key])=>key!=='map'&&!keys.includes(key)));verify(result);return result;
}
async function importFile(f){
 if(f.size>8*1024*1024)throw Error('Map file exceeds 8 MB');
 const bytes=new Uint8Array(await f.arrayBuffer());let next;
 if(bytes[0]===230)next=decodeNativeBinary(bytes);
 else{const value=JSON.parse(new TextDecoder().decode(bytes));next=value.layers?clone(value):gameToNative(value);verify(next);}
 normalize(next);
 if(!confirm('Import this '+next.width+' × '+next.height+' map? An existing-map layered JSON backup will download first.'))return;
 download('blocktanks-before-import.json',layered());
 const before=snap();m=next;selection=null;commit(before);fit();window.btMap?.opened?.(f.name);stat('Imported '+f.name+'; verify before saving');
}
// Small controls remain mounted; only their relevant context is visible.
const GLYPHS={resize:'M4 9V4h5M4 4l6 6M20 15v5h-5M20 20l-6-6',settings:'M12 3v2m0 14v2M3 12h2m14 0h2M5.6 5.6l1.5 1.5m9.8 9.8 1.5 1.5m0-12.8-1.5 1.5M7.1 16.9l-1.5 1.5M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8',menu:'M4 6h16M4 12h16M4 18h16',undo:'M9 5 4 10l5 5M4 10h10a6 6 0 0 1 0 12',redo:'m15 5 5 5-5 5M20 10H10a6 6 0 0 0 0 12',save:'M5 3h12l4 4v14H3V3h2M7 3v6h10V3M7 21v-8h10v8',pencil:'m4 16-1 5 5-1L20 8l-4-4L4 16m10-10 4 4',eraser:'m3 14 10-11 8 8-9 10H9l-6-7m5-5 8 8M12 21h10',fill:'m5 10 7-7 9 9-9 9-9-9 2-2m0 0h14M8 2l7 7M3 18v3',line:'M4 20 20 4',rectangle:'M4 4h16v16H4z',ellipse:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18',picker:'m3 21 3-7L17 3l4 4L10 18l-7 3m11-15 4 4',select:'M4 8V4h4m8 0h4v4m0 8v4h-4m-8 0H4v-4',pan:'M9 11V5a2 2 0 0 1 4 0v6-8a2 2 0 0 1 4 0v9-5a2 2 0 0 1 4 0v9l-4 6h-7l-7-8a2 2 0 0 1 3-2l3 3',tiles:'M3 3h7v7H3zm11 0h7v7h-7zM3 14h7v7H3zm11 0h7v7h-7z',view:'M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7m10-3a3 3 0 1 0 0 6 3 3 0 0 0 0-6',minus:'M5 12h14',plus:'M5 12h14M12 5v14',fit:'M9 3H3v6m12-6h6v6M3 15v6h6m6 0h6v-6',close:'m6 6 12 12M6 18 18 6'};
const glyph=name=>`<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${GLYPHS[name]||GLYPHS.tiles}"/></svg>`;
function action(id,label,art,attrs=''){return `<button type="button" id="afoc-${id}" class="action" aria-label="${label}" ${attrs}>${glyph(art)}<span class="caption">${label}</span></button>`;}
let openPanel=null,panelTrigger=null,paletteGroup='terrain',statusTimer,syncError=null;
function stat(message,error=false){
 if(syncError&&!error)return;
 clearTimeout(statusTimer);const el=$('afoc-status');el.textContent=message;el.hidden=!message;el.classList.toggle('error',error);el.setAttribute('role',error?'alert':'status');
 if(!error)statusTimer=setTimeout(()=>{el.hidden=true;},3200);
}
// Align every popover to its own trigger; flip/clamp when viewport space is limited.
function positionPanel(){
 if(!openPanel||!panelTrigger)return;
 const panel=$(openPanel),root=$('afoc-ui');
 if(!panel||panel.hidden)return;
 const base=root.getBoundingClientRect(),r=panelTrigger.getBoundingClientRect();
 const margin=8,gap=10,width=base.width,height=base.height;
 panel.style.right='auto';panel.style.bottom='auto';panel.style.transform='none';
 panel.style.maxWidth=Math.max(0,width-margin*2)+'px';
 panel.style.maxHeight=Math.max(0,height-margin*2)+'px';
 if(openPanel==='afoc-palette-panel')refreshPalette();
 const pw=panel.offsetWidth,ph=panel.offsetHeight;
 let x,y;
 const rail=panelTrigger.closest('#afoc-tool-sidebar');
 const leftDock=panelTrigger.closest('#afoc-tile-dock');
 const bottomRight=panelTrigger.closest('.bottom-right');
 if(leftDock){
  x=$('afoc-tool-sidebar').getBoundingClientRect().right-base.left+gap;
  y=Math.min(r.top,root.querySelector('.bottom-right').getBoundingClientRect().top)-base.top-ph-gap;
 }else if(rail){
  x=(rail?Math.max(r.right,rail.getBoundingClientRect().right):r.right)-base.left+gap;
  y=r.top-base.top+r.height/2-ph/2;
  if(x+pw>width-margin)x=r.left-base.left-pw-gap;
 }else if(bottomRight){
  x=r.right-base.left-pw;
  y=r.top-base.top-ph-gap;
  if(y<margin)y=r.bottom-base.top+gap;
 }else{
  x=r.right-base.left-pw;
  y=r.bottom-base.top+gap;
  if(y+ph>height-margin)y=r.top-base.top-ph-gap;
 }
 panel.style.left=Math.max(margin,Math.min(x,width-margin-pw))+'px';
 panel.style.top=Math.max(margin,Math.min(y,height-margin-ph))+'px';
}
function positionToolOptions(){
 const panel=$('afoc-context');
 if(!panel||panel.hidden)return;
 const shapeTool=['line','rectangle','ellipse'].includes(tool);
 const trigger=shapeTool?$('afoc-shapes'):$('afoc-tool-'+tool);
 if(!trigger)return;
 const root=$('afoc-ui').getBoundingClientRect(),r=trigger.getBoundingClientRect();
 const rail=$('afoc-tool-sidebar').getBoundingClientRect();
 const gap=10,margin=8,width=root.width,height=root.height;
 panel.style.right='auto';panel.style.bottom='auto';panel.style.transform='none';
 const pw=panel.offsetWidth,ph=panel.offsetHeight;
 let x=Math.max(r.right,rail.right)-root.left+gap;
 if(x+pw>width-margin)x=r.left-root.left-pw-gap;
 let y=r.top-root.top+(r.height-ph)/2;
 panel.style.left=Math.max(margin,Math.min(x,width-margin-pw))+'px';
 panel.style.top=Math.max(margin,Math.min(y,height-margin-ph))+'px';
}
function closePanel(restore=false){
 if(!openPanel)return false;
 $(openPanel).hidden=true;panelTrigger?.setAttribute('aria-expanded','false');const trigger=panelTrigger;openPanel=null;panelTrigger=null;if(restore)trigger?.focus();return true;
}
function togglePanel(id,trigger){
 const same=openPanel===id;closePanel();if(same)return;
 if(id==='afoc-resize-panel'){$('afoc-resize-width').value=m.width;$('afoc-resize-height').value=m.height;}
 if(id==='afoc-palette-panel')$('afoc-palette-name').textContent=NAMES[tile];
 cancel();openPanel=id;panelTrigger=trigger;$(id).hidden=false;trigger.setAttribute('aria-expanded','true');positionPanel();
 (id==='afoc-resize-panel'?$('afoc-resize-width'):id==='afoc-mode-panel'?$('afoc-mode'):$(id).querySelector('button,input,select'))?.focus();
}
function tileGroup(id){return layer(id)>=2&&layer(id)<=5?'spawns':layer(id)===6?'weapons':'terrain';}
function tileAllowed(id){const mode=$('afoc-mode').value;return id==='ffaSpawn'?mode==='ffa':['redSpawn','blueSpawn'].includes(id)?mode!=='ffa':id==='controlPoint'?mode==='cp':['redFlag','blueFlag'].includes(id)?mode==='ctf':true;}
function previewTile(id){if(portalLabel(id))return `<span class="tile-preview" style="background:${COLORS[id]};color:#102030;font:bold 8px system-ui;display:flex;align-items:center;justify-content:center">${portalLabel(id)}</span>`;
 const label={roof:'R',blueSpawn:'B',redSpawn:'R',ffaSpawn:'S',controlPoint:'C',redFlag:'⚑',blueFlag:'⚑',weapon:'!',rapid:'Ra',bomb:'Bo',flashbang:'Fl',rocket:'Ro',grenade:'Gr',sniper:'Sn',shotgun:'Sh',minigun:'Mi',bottlebomb:'BB',forceField:'FF',fence:'≡',ice:'◇',bounce:'↗'}[id]||'';
 return `<span aria-hidden="true" class="tile-preview" style="background:${COLORS[id]}">${label}</span>`;
}
function refreshPalette(){
 const panel=$('afoc-palette-panel'),grid=$('afoc-palette');
 const buttons=[...grid.querySelectorAll('[data-tile]')];
 const coarse=matchMedia('(pointer:coarse)').matches,cell=coarse?44:34,gap=3;
 // Five fixed columns; reserve whole rows and scroll only the tile collection.
 // Category tabs and the label remain outside the scrolling area.
 const largest=Math.max(1,buttons.filter(b=>tileGroup(b.dataset.tile)===paletteGroup&&tileAllowed(b.dataset.tile)).length);
 const maxRows=Math.max(1,Math.min(5,Math.floor((innerHeight-140-100+gap)/(cell+gap))));
 const columns=5;
 const rows=Math.min(maxRows,Math.ceil(largest/columns));
 buttons.forEach(b=>{b.hidden=tileGroup(b.dataset.tile)!==paletteGroup||!tileAllowed(b.dataset.tile);});
 const left=$('afoc-tool-sidebar').getBoundingClientRect().right+10;
 panel.style.width=Math.min(columns*cell+(columns-1)*gap+26,innerWidth-left-8)+'px';
 grid.style.gridTemplateColumns=`repeat(${columns},minmax(0,1fr))`;
 grid.style.height=(rows*cell+(rows-1)*gap)+'px';
 document.querySelectorAll('#afoc-palette-panel [data-group]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.group===paletteGroup));
}
let railCollapsed=false,railCenter=null;
function positionRail(){
 const rail=$('afoc-tool-sidebar');
 rail.classList.toggle('collapsed',railCollapsed);
 const height=rail.offsetHeight,low=70,high=Math.max(low,innerHeight-70-height);
 rail.style.top=Math.max(low,Math.min((railCenter??innerHeight/2)-height/2,high))+'px';
 rail.style.transform='none';
}
function installRailDrag(){
 const rail=$('afoc-tool-sidebar');let drag=null,suppressClick=false;
 rail.addEventListener('pointerdown',e=>{
  if(e.button!==0)return;
  suppressClick=false;
  const r=rail.getBoundingClientRect();
  drag={id:e.pointerId,x:e.clientX,y:e.clientY,center:r.top+r.height/2,moved:false};
 });
 rail.addEventListener('pointermove',e=>{
  if(!drag||drag.id!==e.pointerId)return;
  if(!drag.moved&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<6)return;
  drag.moved=true;rail.setPointerCapture(e.pointerId);rail.classList.add('dragging');
  railCenter=drag.center+e.clientY-drag.y;positionRail();
  const r=rail.getBoundingClientRect();railCenter=r.top+r.height/2;
  // Rebase after clamping, so reversing direction responds immediately.
  drag.center=railCenter;drag.y=e.clientY;
  positionToolOptions();positionPanel();e.preventDefault();
 });
 const finish=e=>{if(!drag||drag.id!==e.pointerId)return;suppressClick=drag.moved;drag=null;rail.classList.remove('dragging');if(rail.hasPointerCapture(e.pointerId))rail.releasePointerCapture(e.pointerId);};
 rail.addEventListener('pointerup',finish);rail.addEventListener('pointercancel',finish);
 rail.addEventListener('click',e=>{
  if(suppressClick){suppressClick=false;e.preventDefault();e.stopImmediatePropagation();return;}
  if(railCollapsed){railCollapsed=false;positionRail();positionToolOptions();positionPanel();e.preventDefault();e.stopImmediatePropagation();}
 },true);
 rail.addEventListener('dblclick',e=>{
  if(!e.target.closest('button[aria-pressed="true"]'))return;
  closePanel();railCollapsed=true;positionRail();positionToolOptions();e.preventDefault();
 });
 // Keyboard equivalent for the pointer gesture; Enter on the remaining tool expands.
 rail.addEventListener('keydown',e=>{if(e.key==='Escape'&&!openPanel){railCollapsed=!railCollapsed;positionRail();positionToolOptions();e.preventDefault();e.stopPropagation();}});
}
function refreshControls(){
 $('bt-dimensions').textContent=m.width+' × '+m.height+' tiles';
 $('afoc-context').dataset.label=TOOLS[tool]||tool;

 const shaped=['line','rectangle','ellipse'].includes(tool),brushTool=['pencil','line','rectangle','ellipse'].includes(tool);
 $('afoc-brush-options').hidden=!brushTool;$('afoc-shape-options').hidden=!['rectangle','ellipse'].includes(tool);
 const selectionOptions=tool==='select'&&!!(selection||clip);
 $('afoc-selection-actions').hidden=!selectionOptions;$('afoc-context').hidden=!(brushTool||selectionOptions);
 $('afoc-copy').hidden=!selection;$('afoc-delete').hidden=!selection;$('afoc-paste').hidden=!clip;
 $('afoc-copy').disabled=!selection;$('afoc-delete').disabled=!selection;$('afoc-paste').disabled=!clip;
 $('afoc-shapes').setAttribute('aria-pressed',shaped);$('afoc-shapes').querySelector('svg').outerHTML=glyph(shaped?tool:'rectangle');
 $('afoc-tile-preview').innerHTML=previewTile(tile);$('afoc-tile-toggle').setAttribute('aria-label','Tile: '+NAMES[tile]);$('afoc-tile-name').textContent='Tile: '+NAMES[tile];
 $('afoc-dirty').hidden=!dirty;$('afoc-save').setAttribute('aria-label',dirty?'Save map locally — local changes':'Save map locally');
 $('afoc-mode-name').textContent=$('afoc-mode').selectedOptions[0]?.textContent||'FFA';
 positionRail();
 refreshPalette();
 positionToolOptions();
}
function pasteSelection(){
 if(!clip)return;const before=snap(),x=Math.max(1,Math.min(m.width-1-clip.w,hover.x)),y=Math.max(1,Math.min(m.height-1-clip.h,hover.y));
 stamp(clip,x,y);selection={x,y,w:clip.w,h:clip.h};commit(before);
}
function deleteSelection(){if(!selection)return;const before=snap();eraseSelected();selection=null;commit(before);}
function showEditorDialog(id){closePanel();cancel();$(id).showModal();}

function resizeMap(){
 const w=Number($('afoc-resize-width').value),h=Number($('afoc-resize-height').value);
 if(!Number.isInteger(w)||!Number.isInteger(h)||w<5||w>75||h<5||h>75){
  stat('Map dimensions must be whole numbers from 5 to 75.',true);return;
 }
 if(w===m.width&&h===m.height){closePanel();return;}
 if((w<m.width||h<m.height)&&!confirm('Shrinking crops tiles beyond the new right or bottom edge. Resize anyway?'))return;
 const before=snap(),oldW=m.width,oldH=m.height;
 const next=clone(m);
 next.width=w;next.height=h;
 next.layers=m.layers.map((rows,l)=>Array.from({length:h},(_,y)=>Array.from({length:w},(_,x)=>rows[y]?.[x]??(l===0?'base':'blank'))));
 next.rotations=m.rotations.map(rows=>Array.from({length:h},(_,y)=>Array.from({length:w},(_,x)=>rows[y]?.[x]??0)));next.editorInfo.immutableGrid=Array.from({length:h},(_,y)=>Array.from({length:w},(_,x)=>m.editorInfo.immutableGrid[y]?.[x]??false));
 next.attributes=m.attributes.filter(a=>a.x>=0&&a.y>=0&&a.x<w&&a.y<h);
 // Remove former immutable outer edges only when they become interior.
 for(let y=0;y<Math.min(oldH,h);y++)for(let x=0;x<Math.min(oldW,w);x++){
  if(((x===oldW-1&&w>oldW)||(y===oldH-1&&h>oldH))&&x>0&&y>0&&x<w-1&&y<h-1){
   for(let l=0;l<7;l++){next.layers[l][y][x]=l===0?'base':'blank';next.rotations[l][y][x]=0;}next.editorInfo.immutableGrid[y][x]=false;
   next.attributes=next.attributes.filter(a=>a.x!==x||a.y!==y);
  }
 }
 m=next;selection=null;commit(before);closePanel();canvas.focus();fit();
 stat('Map resized to '+w+' × '+h+'. Undo restores the previous size.');
}
function fresh(){
 const w=Number($('afoc-width').value),h=Number($('afoc-height').value);
 if(!Number.isInteger(w)||!Number.isInteger(h)||w<5||w>75||h<5||h>75)return;
 const json={map:Array.from({length:h},(_,y)=>Array.from({length:w},(_,x)=>(!x||!y||x===w-1||y===h-1)?1:0)),roof_spawns:[],power_up_spawns:[],red_spawns:[],blue_spawns:[],ffa_spawns:[],control_points:[],red_flag_spawns:[],blue_flag_spawns:[],force_field_spawns:[],portals:[]};
 const before=snap();m=clone(window.fromBlockTanksToTilemap(json));verify(m);selection=null;commit(before);fit();$('afoc-new-dialog').close();window.btMap?.opened?.('Untitled');stat('New map created. Undo restores the previous map.');
}
function setup(){
 const ui=document.createElement('div');ui.id='afoc-ui';
 const toggle=panel=>`aria-expanded="false" aria-controls="afoc-${panel}-panel"`;
 const closeButton=()=>`<button type="button" class="action close" aria-label="Close panel" data-close-panel>${glyph('close')}</button>`;
 ui.innerHTML=`<div id="bt-dimensions"></div><section id="afoc-viewport"><canvas id="afoc-canvas" tabindex="0" aria-label="Map canvas"></canvas></section>
 <div class="floating top-left" role="toolbar" aria-label="Map actions">${action('undo','Undo · Ctrl+Z','undo')}${action('redo','Redo · Ctrl+Y','redo')}${action('save','Save map locally · Ctrl+S','save')}</div>
 <div class="floating top-right"><button type="button" id="afoc-mode-toggle" class="action text-action" aria-label="Map type" ${toggle('mode')}><span id="afoc-mode-name">FFA</span><span class="caption">Map type</span></button>${action('resize-toggle','Resize map','resize',toggle('resize'))}${action('menu','Settings','settings',toggle('menu'))}</div>
 <aside id="afoc-tool-sidebar" aria-label="Drawing tools sidebar"><div id="afoc-tools" role="toolbar" aria-label="Drawing tools"></div></aside><div id="afoc-tile-dock" class="floating bottom-left"></div>
 <div id="afoc-context" class="floating" aria-label="Tool options"><label id="afoc-brush-options">Size <input aria-label="Brush size" id="afoc-size" type="number" min="1" max="16" value="1"></label><label id="afoc-shape-options" hidden><input id="afoc-solid" type="checkbox">Filled</label><div id="afoc-selection-actions" hidden><button type="button" id="afoc-copy">Copy</button><button type="button" id="afoc-paste">Paste</button><button type="button" id="afoc-delete">Delete</button></div></div>
 <div class="floating bottom-right" role="toolbar" aria-label="View controls">${action('view','View options','view',toggle('view'))}${action('out','Zoom out','minus')}${action('fit','Fit map','fit')}${action('in','Zoom in','plus')}</div>
 <section id="afoc-menu-panel" class="popover" aria-label="Map menu" hidden><header><h2>Map</h2>${closeButton()}</header><button type="button" class="menu-item" id="afoc-new">New map…</button><button type="button" class="menu-item" id="afoc-import">Import map…</button><button type="button" class="menu-item" id="afoc-export">Export JSON</button><button type="button" class="menu-item" id="afoc-export-layered">Export layered JSON</button><button type="button" class="menu-item" id="afoc-export-native">Export native editor file</button><button type="button" class="menu-item" id="afoc-help">Keyboard shortcuts</button></section>
 <section id="afoc-shapes-panel" class="popover" aria-label="Shapes" hidden><header><h2>Shapes</h2>${closeButton()}</header><div class="shape-row" id="afoc-shape-tools"></div></section>
 <section id="afoc-palette-panel" class="popover" aria-label="Tiles" hidden><header><h2>Tiles</h2>${closeButton()}</header><div id="afoc-palette" role="group" aria-label="Available tiles"></div><div id="afoc-palette-name" aria-live="polite">Wall</div><div class="tabs" role="group" aria-label="Tile categories"><button type="button" data-group="terrain">Terrain</button><button type="button" data-group="spawns">Spawns</button><button type="button" data-group="weapons">Weapons</button></div></section>
 <section id="afoc-mode-panel" class="popover" aria-label="Map type" hidden><header><h2>Map type</h2>${closeButton()}</header><label for="afoc-mode">Game mode</label><select id="afoc-mode" aria-label="Map type"><option value="ffa">FFA</option><option value="tdm">Teams</option><option value="cp">Payload</option><option value="ctf">CTF</option></select></section>
  <section id="afoc-resize-panel" class="popover" aria-label="Resize map" hidden><header><h2>Resize map</h2>${closeButton()}</header><form id="afoc-resize-form"><div class="dimensions"><label>Width <input id="afoc-resize-width" aria-label="Resize width" type="number" min="5" max="75" step="1" required></label><label>Height <input id="afoc-resize-height" aria-label="Resize height" type="number" min="5" max="75" step="1" required></label></div><p>Anchor: top-left. Shrinking crops right and bottom tiles; Undo restores them.</p><button type="submit" class="text-action" id="afoc-resize">Resize map</button></form></section>
 <section id="afoc-view-panel" class="popover" aria-label="View options" hidden><header><h2>View</h2>${closeButton()}</header><label><input id="afoc-grid" type="checkbox" checked>Grid</label></section>
 <div id="afoc-status" role="status" aria-live="polite" hidden></div><input id="afoc-file" type="file" accept=".json,.tilemap,.map,application/json,application/octet-stream" hidden>
 <dialog id="afoc-new-dialog" aria-labelledby="afoc-new-title"><form id="afoc-new-form"><h2 id="afoc-new-title">New map</h2><div class="dimensions"><label>Width <input id="afoc-width" type="number" min="5" max="75" required></label><label>Height <input id="afoc-height" type="number" min="5" max="75" required></label></div><p>Replaces the current canvas with an empty map. You can undo this change.</p><footer><button type="button" data-close-dialog>Cancel</button><button type="submit" class="primary">Create map</button></footer></form></dialog>
 <dialog id="afoc-help-dialog" aria-labelledby="afoc-help-title"><h2 id="afoc-help-title">Keyboard shortcuts</h2><dl><dt>Pencil / Eraser / Fill</dt><dd>B / E / F</dd><dt>Line / Rectangle / Ellipse</dt><dd>L / R / O</dd><dt>Pick / Select / Pan</dt><dd>I / M / H</dd><dt>Temporary pan</dt><dd>Space or middle drag</dd><dt>Zoom</dt><dd>Mouse wheel</dd><dt>Undo / Redo</dt><dd>Ctrl+Z / Ctrl+Y</dd><dt>Copy / Paste</dt><dd>Ctrl+C / Ctrl+V</dd><dt>Delete selection</dt><dd>Delete</dd><dt>Save</dt><dd>Ctrl+S</dd></dl><footer><button type="button" data-close-dialog>Close</button></footer></dialog>`;
 document.body.appendChild(ui);document.body.classList.add('afoc-active');
 $('afoc-save').insertAdjacentHTML('beforeend','<span id="afoc-dirty" hidden aria-hidden="true"></span>');
 canvas=$('afoc-canvas');ctx=canvas.getContext('2d');vp=$('afoc-viewport');
 for(const id of ['pencil','eraser','fill','shapes','select','picker','pan']){
  if(id==='shapes')$('afoc-tools').insertAdjacentHTML('beforeend',action(id,'Shapes · L / R / O','rectangle',toggle('shapes')));
  else{const key=Object.keys(KEYS).find(k=>KEYS[k]===id);$('afoc-tools').insertAdjacentHTML('beforeend',action('tool-'+id,TOOLS[id]+' · '+key.toUpperCase(),id,`data-tool="${id}" aria-pressed="false"`));}
 }
 $('afoc-tile-dock').insertAdjacentHTML('beforeend',`<button type="button" id="afoc-tile-toggle" class="action" aria-label="Tile: Wall" ${toggle('palette')}><span id="afoc-tile-preview"></span><span id="afoc-tile-name" class="caption">Tile: Wall</span></button>`);
 for(const id of ['line','rectangle','ellipse'])$('afoc-shape-tools').insertAdjacentHTML('beforeend',action('tool-'+id,TOOLS[id],id,`data-tool="${id}" aria-pressed="false"`));
 ui.querySelectorAll('[data-tool]').forEach(b=>b.onclick=()=>{if(tool!==b.dataset.tool)toolSet(b.dataset.tool);closePanel();canvas.focus();});
 const supported=new Set(window.tileset.map(t=>t.id));
 for(const [id,name] of T)if(supported.has(id)){
  const b=document.createElement('button');b.type='button';b.className='action';b.dataset.tile=id;b.setAttribute('aria-label',name);b.innerHTML=previewTile(id);
  b.onmouseenter=b.onfocus=()=>{$('afoc-palette-name').textContent=name;};
  b.onclick=()=>{tile=id;toolSet('pencil');closePanel();canvas.focus();};$('afoc-palette').append(b);
 }
 ui.querySelectorAll('[data-group]').forEach(b=>b.onclick=()=>{paletteGroup=b.dataset.group;refreshPalette();positionPanel();$('afoc-palette-name').textContent=NAMES[tile]||'';$('afoc-palette').scrollTop=0;});
 for(const [button,panel] of [['menu','menu'],['shapes','shapes'],['tile-toggle','palette'],['mode-toggle','mode'],['resize-toggle','resize'],['view','view']])$('afoc-'+button).onclick=e=>togglePanel('afoc-'+panel+'-panel',e.currentTarget);
 ui.querySelectorAll('[data-close-panel]').forEach(b=>b.onclick=()=>closePanel(true));
 ui.querySelectorAll('[data-close-dialog]').forEach(b=>b.onclick=()=>b.closest('dialog').close());
 ui.querySelectorAll('dialog').forEach(d=>d.addEventListener('close',()=>canvas.focus()));
 // Consume dismissal presses: closing a panel must never paint through it.
 document.addEventListener('pointerdown',e=>{if(openPanel&&!$(openPanel).contains(e.target)&&!panelTrigger.contains(e.target)&&!e.target.closest('[aria-controls]')){closePanel(true);e.preventDefault();e.stopImmediatePropagation();}},true);
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&openPanel){closePanel(true);e.preventDefault();e.stopImmediatePropagation();}},true);
 $('afoc-undo').onclick=()=>hist(true);$('afoc-redo').onclick=()=>hist(false);
 $('afoc-copy').onclick=()=>{copy();draw();};$('afoc-paste').onclick=pasteSelection;$('afoc-delete').onclick=deleteSelection;
 $('afoc-in').onclick=()=>scale(1.25);$('afoc-out').onclick=()=>scale(.8);$('afoc-fit').onclick=fit;$('afoc-grid').onchange=draw;
 $('afoc-new').onclick=()=>{$('afoc-width').value=m.width;$('afoc-height').value=m.height;showEditorDialog('afoc-new-dialog');};
 $('afoc-new-form').onsubmit=e=>{e.preventDefault();fresh();};
 $('afoc-resize-form').onsubmit=e=>{e.preventDefault();resizeMap();};
 $('afoc-import').onclick=()=>{closePanel();$('afoc-file').click();};
 $('afoc-file').onchange=async()=>{const f=$('afoc-file').files[0];$('afoc-file').value='';if(!f)return;try{await importFile(f);}catch(e){console.error(e);stat(e.message,true);}};
 $('afoc-export').onclick=()=>{closePanel();try{download('blocktanks-map.json',bt());stat('Exported map JSON');}catch(e){stat(e.message,true);}};
 $('afoc-export-layered').onclick=()=>{closePanel();download('blocktanks-editor.json',layered());};
 $('afoc-export-native').onclick=()=>{closePanel();try{download('blocktanks-editor.tilemap',encodeNativeBinary());}catch(e){stat(e.message,true);}};
 $('afoc-save').onclick=async()=>{closePanel();cancel();try{await queue;if(syncError)throw syncError;if(typeof window.showPrompt!=='function')throw Error('Missing native Save prompt');window.showPrompt('saveMenu');}catch(e){stat('Cannot save: '+e.message,true);}};
 $('afoc-help').onclick=()=>showEditorDialog('afoc-help-dialog');
 $('afoc-mode').value=localStorage.getItem('editingMode')||'ffa';if(!$('afoc-mode').value)$('afoc-mode').value='ffa';
 $('afoc-mode').onchange=()=>{try{window.switchMode($('afoc-mode').value);}catch(e){console.warn(e);}if(!tileAllowed(tile))tile='wall';closePanel();canvas.focus();draw();};
 installRailDrag();
 window.addEventListener('resize',()=>{positionRail();positionPanel();positionToolOptions();});
 const panelObserver=new ResizeObserver(()=>{if(openPanel)positionPanel();});
 ui.querySelectorAll('.popover').forEach(panel=>panelObserver.observe(panel));
 window.btMap={
    load(value){
      const next=value.layers?clone(value):gameToNative(value);
      verify(next);normalize(next);
      const before=snap();m=next;selection=null;commit(before);fit();
    },
    read:()=>layered(),
    readFile:async file=>{
      const bytes=new Uint8Array(await file.arrayBuffer());
      return bytes[0]===230?decodeNativeBinary(bytes):JSON.parse(new TextDecoder().decode(bytes));
    },
    game:()=>bt(),
    binary:()=>encodeNativeBinary(),
    snapshot:()=>snap(),
    synced:()=>queue,
    saved(value){if(JSON.stringify(value)===JSON.stringify(layered())){dirty=false;draw();}},
    palette(colors){Object.assign(COLORS,{base:colors.map.floor,wall:colors.map.wallFace,redWall:colors.tank.red,blueWall:colors.tank.blue});draw();}
  };
  installInput();new ResizeObserver(draw).observe(vp);fit();
}

async function start(){
 for(let i=0;i<80;i++){try{
  if(typeof window.map?.export==='function'&&typeof TileMap?.loadMap==='function'&&window.tileset&&window.fromBlockTanksToTilemap){
   const initial=await TileMap.loadMap(window.map.export());if(initial.layers?.length===7){m=clone(initial);verify(m);setup();return;}
  }
 }catch(e){if(i===79)console.error(e);}await new Promise(r=>setTimeout(r,100));}
 console.error('BlockTanks native editor failed to initialise; override UI was not installed');
}
start();
})();
