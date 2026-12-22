const MapEditorModel=(()=>{const TILES = [
 {name:'Empty', color:'#20242b'}, {name:'Wall', color:'#a5aebc'},
 {name:'Player', color:'#6daaff'}, {name:'g-bot', color:'#ec7f86'},
 {name:'j-bot', color:'#eabd70'}, {name:'h-bot', color:'#ba91e5'},
 {name:'Ice',color:'#99e5f5'}, {name:'Fence',color:'#b69571'}, {name:'Roof',color:'#a6bcd5'}, {name:'Weapon spawn',color:'#f4ca62'}, {name:'Spawn',color:'#7de4ac'}, {name:'Red spawn',color:'#f08080'}, {name:'Blue spawn',color:'#7baaff'}, {name:'Water',color:'#548ac4'}, {name:'Bush',color:'#83ad69'}
];
function createMap(width=64,height=32) {
 if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||width>128||height>128) throw Error('Use whole dimensions between 1 and 128.');
 const map={width,height,cells:Array(width*height).fill(0),base:{player:{maximumProjectileCount:50},enemySpawnRate:1,minimumEnemySpawnDistanceBlocks:0,maximumEnemySpawnDistanceBlocks:1000}};
 map.cells[Math.min(1,height-1)*width+Math.min(1,width-1)]=2; return map;
}
function put(map,x,y,tile) {
 if(x<0||y<0||x>=map.width||y>=map.height)return;
 if(tile===2)map.cells=map.cells.map(v=>v===2?0:v);
 map.cells[y*map.width+x]=tile;
}
function line(x0,y0,x1,y1,paint) {
 const dx=Math.abs(x1-x0),dy=-Math.abs(y1-y0),sx=x0<x1?1:-1,sy=y0<y1?1:-1;let err=dx+dy;
 for(;;){paint(x0,y0);if(x0===x1&&y0===y1)break;const e=2*err;if(e>=dy){err+=dy;x0+=sx;}if(e<=dx){err+=dx;y0+=sy;}}
}
function fill(map,x,y,tile){
 if(x<0||y<0||x>=map.width||y>=map.height)return;
 if(tile===2){put(map,x,y,tile);return;}
 const old=map.cells[y*map.width+x];if(old===tile)return;
 const todo=[[x,y]];while(todo.length){const [a,b]=todo.pop();if(a<0||b<0||a>=map.width||b>=map.height||map.cells[b*map.width+a]!==old)continue;put(map,a,b,tile);todo.push([a+1,b],[a-1,b],[a,b+1],[a,b-1]);}
}
function toLevel(map){
 const level=structuredClone(map.base);delete level.seed;
 level.walls=[];level.enemySpawns=[];level.editor={width:map.width,height:map.height};
 level.player={...level.player};delete level.playerSpawn;
 const p=map.cells.indexOf(2);delete level.player.spawn;if(p>=0)level.player.spawn={x:p%map.width,y:Math.floor(p/map.width)};
 level.blocktanks={...(level.blocktanks||{}),version:1,tiles:[]};
 for(let y=0;y<map.height;y++)for(let x=0;x<map.width;x++){
  const tile=map.cells[y*map.width+x];
  if(tile===1){const start=x;while(x+1<map.width&&map.cells[y*map.width+x+1]===1)x++;level.walls.push({x:start,y,width:x-start+1,height:1,color:'slategray'});}
  else if(tile>=3&&tile<=5)level.enemySpawns.push({x,y,type:TILES[tile].name});
  else if(tile>=6)level.blocktanks.tiles.push({x,y,type:TILES[tile].name});
 }return level;
}
function fromLevel(level){
 if(!level||typeof level!=='object'||Array.isArray(level))throw Error('Expected a level JSON object.');
 if(level.seed!==undefined)throw Error('This is a procedural level. Create a new map to draw an authored level.');
 const walls=level.walls??[],spawns=level.enemySpawns??[],p=level.player?.spawn??level.playerSpawn;
 if(!Array.isArray(walls)||!Array.isArray(spawns))throw Error('Invalid walls or spawns.');
 const markers=level.blocktanks?.tiles??[];if(!Array.isArray(markers))throw Error('Invalid BlockTanks markers.');
 const points=[...walls,...spawns,...markers,...(p?[p]:[])];
 for(const m of markers)if(!TILES.slice(6).some(t=>t.name===m.type))throw Error('Unsupported BlockTanks marker: '+m.type);
 for(const v of points)if(!v||typeof v!=='object'||!Number.isInteger(v.x)||!Number.isInteger(v.y)||v.x<0||v.y<0||v.x>127||v.y>127)throw Error('The pixel editor supports non-negative whole-cell coordinates up to 127.');
 for(const w of walls)if(!Number.isInteger(w.width)||!Number.isInteger(w.height)||w.width<1||w.height<1)throw Error('Walls must have positive whole-cell dimensions.');
 for(const s of spawns)if(!TILES.slice(3,6).some(t=>t.name===(s.type||'g-bot')))throw Error('Unsupported enemy type.');
 const width=level.editor?.width??Math.max(2,...points.map(v=>v.x+(v.width??1)));
 const height=level.editor?.height??Math.max(2,...points.map(v=>v.y+(v.height??1)));
 const map=createMap(width,height);map.cells.fill(0);map.base=structuredClone(level);
 for(const v of points)if(v.x+(v.width??1)>width||v.y+(v.height??1)>height)throw Error('Map content lies outside its dimensions.');
 for(const w of walls)for(let y=w.y;y<w.y+w.height;y++)for(let x=w.x;x<w.x+w.width;x++)put(map,x,y,1);
 for(const s of spawns){if(map.cells[s.y*width+s.x])throw Error('Overlapping tiles cannot be edited losslessly.');put(map,s.x,s.y,TILES.findIndex(t=>t.name===(s.type||'g-bot')));}
 for(const m of markers){if(map.cells[m.y*width+m.x])throw Error('Overlapping markers cannot be edited losslessly.');put(map,m.x,m.y,TILES.findIndex(t=>t.name===m.type));}
 if(p){if(map.cells[p.y*width+p.x])throw Error('Player overlaps another tile.');put(map,p.x,p.y,2);}return map;
}


// Compatibility with the supplied BlockTanks editor/converter (TileMap v4).
const nativeLayers=['Terrain','Roofs','Team spawns','FFA spawns','Control points','Flags','Weapons / portals'];
const nativeBase=['base','wall','fence','ice','bounce','blueWall','redWall','blueWallPale','redWallPale'];
const nativeGroups={roof_spawns:['roof',1],red_spawns:['redSpawn',2],blue_spawns:['blueSpawn',2],ffa_spawns:['ffaSpawn',3],control_points:['controlPoint',4],red_flag_spawns:['redFlag',5],blue_flag_spawns:['blueFlag',5],power_up_spawns:['weapon',6],force_field_spawns:['forceField',6],portals:['portal1',6]};
const nativeWeapons=['rapid','bomb','flashbang','rocket','grenade','sniper','shotgun','minigun','bottlebomb'];
const nativeSpecs=[['wall','Wall',0,'#a5aebc'],['fence','Fence',0,'#b69571'],['ice','Ice',0,'#99e5f5'],['roof','Roof',1,'#a6bcd5'],['weapon','Weapon spawn',6,'#f4ca62'],['ffaSpawn','Spawn',3,'#7de4ac'],['redSpawn','Red spawn',2,'#f08080'],['blueSpawn','Blue spawn',2,'#7baaff'],['bounce','Bouncy block',0,'#ba88e9'],['blueWall','Blue wall',0,'#3571ce'],['redWall','Red wall',0,'#ce4949'],['blueWallPale','Pale blue wall',0,'#a0bcdf'],['redWallPale','Pale red wall',0,'#dfa0a0'],['controlPoint','Control point',4,'#c5b56e'],['forceField','Force field',6,'#77ddce'],['redFlag','Red flag',5,'#ef6060'],['blueFlag','Blue flag',5,'#609aef'],...nativeWeapons.map(id=>[id,id[0].toUpperCase()+id.slice(1)+' spawn',6,'#e7be66']),...['','Frequent','Fixed'].flatMap(mode=>Array.from({length:8},(_,i)=>['portal'+mode+(i+1),`${mode||'Rare'} portal ${i+1}`,6,['#ef7676','#7baaff','#b68be3','#eda15b','#7fc187','#73d5cc','#e999c9','#b3b8c1'][i]]))];
for(const [id,name,layer,color]of nativeSpecs){let tile=TILES.find(t=>t.name===name);if(!tile){tile={name,color};TILES.push(tile);}Object.assign(tile,{nativeId:id,layer,label:id.startsWith('portal')?(id.includes('Frequent')?'PF':id.includes('Fixed')?'PX':'P')+id.at(-1):id==='forceField'?'FF':id==='controlPoint'?'CP':id==='roof'?'R':name.split(' ').map(v=>v[0]).join('').slice(0,3).toUpperCase()});}
const nativeIndex=id=>{if(id==='base'||id==='blank')return 0;const i=TILES.findIndex(t=>t.nativeId===id);if(i<0)throw Error('Unsupported native tile: '+id);return i;};
const legacyFromLevel=fromLevel,legacyToLevel=toLevel,legacyPut=put;
const clone=v=>structuredClone(v);
function blankNative(width,height){createMap(width,height);return {version:4,width,height,layerCount:7,layers:Array.from({length:7},(_,l)=>Array.from({length:height},()=>Array(width).fill(l?'blank':'base'))),attributes:[],rotations:Array.from({length:7},()=>Array.from({length:height},()=>Array(width).fill(0))),editorInfo:{emptyTypes:['base',...Array(6).fill('blank')],tileSize:50,clearOnErase:true,immutableGrid:Array.from({length:height},()=>Array(width).fill(false))}};}
function validateNative(doc){
 if(!doc||![3,4].includes(doc.version))throw Error('Use native TileMap version 3 or 4.');createMap(doc.width,doc.height);
 if(!Array.isArray(doc.layers)||doc.layers.length!==doc.layerCount||doc.layerCount<1||doc.layerCount>32)throw Error('Invalid native layer count.');
 const grid=(g,valid)=>Array.isArray(g)&&g.length===doc.height&&g.every(r=>Array.isArray(r)&&r.length===doc.width&&r.every(valid));
 for(const layer of doc.layers)if(!grid(layer,id=>typeof id==='string'))throw Error('Invalid native layer dimensions.');else for(const row of layer)for(const id of row)nativeIndex(id);
 if(!Array.isArray(doc.attributes))throw Error('Invalid native attributes.');
 for(const a of doc.attributes)if(!a||!Number.isInteger(a.x)||!Number.isInteger(a.y)||!Number.isInteger(a.layer)||a.x<0||a.y<0||a.x>=doc.width||a.y>=doc.height||a.layer<0||a.layer>=doc.layerCount||!a.data||typeof a.data!=='object')throw Error('Invalid native attribute location.');
 if(doc.version===3&&!doc.rotations)doc.rotations=Array.from({length:doc.layerCount},()=>Array.from({length:doc.height},()=>Array(doc.width).fill(0)));
 if(!Array.isArray(doc.rotations)||doc.rotations.length!==doc.layerCount||!doc.rotations.every(g=>grid(g,n=>Number.isInteger(n)&&n>=0&&n<=3)))throw Error('Invalid native rotations.');
 if(!doc.editorInfo||!Array.isArray(doc.editorInfo.emptyTypes)||doc.editorInfo.emptyTypes.length!==doc.layerCount||!grid(doc.editorInfo.immutableGrid,n=>typeof n==='boolean'))throw Error('Invalid native editor metadata.');
 doc.version=4;return doc;
}
function selectNativeLayer(map,layer){if(!map.native)return;map.activeLayer=Math.max(0,Math.min(map.native.layerCount-1,layer));map.cells=map.native.layers[map.activeLayer].flat().map(nativeIndex);}
function nativeFromGame(input){
 if(!Array.isArray(input.map)||!input.map.length||!Array.isArray(input.map[0]))throw Error('Expected a BlockTanks map grid.');
 const height=input.map.length,width=input.map[0].length,doc=blankNative(width,height);
 for(let y=0;y<height;y++){if(!Array.isArray(input.map[y])||input.map[y].length!==width)throw Error('Native game map must be rectangular.');for(let x=0;x<width;x++){const v=input.map[y][x];if(!Number.isInteger(v)||v<0||v>=nativeBase.length)throw Error('Unsupported native terrain value: '+v);doc.layers[0][y][x]=nativeBase[v];}}
 const positive=n=>Number.isFinite(n)&&n>=0;
 for(const [key,[id,layer]]of Object.entries(nativeGroups)){
  const entries=input[key]??[];if(!Array.isArray(entries))throw Error('Invalid '+key);
  for(const entry of entries){if(!Array.isArray(entry))throw Error('Invalid '+key+' position.');const x=(entry[0]-50)/100,y=(entry[1]-50)/100;if(!Number.isInteger(x)||!Number.isInteger(y)||x<0||y<0||x>=width||y>=height)throw Error(key+' requires in-bounds cell centres (100 × cell + 50 pixels).');
   let type=id,data;
   if(key==='portals'){if(!Number.isInteger(entry[2])||entry[2]<1||entry[2]>8||![undefined,0,1,2].includes(entry[3]))throw Error('Invalid portal channel or frequency.');type='portal'+(entry[3]===1?'Fixed':entry[3]===2?'Frequent':'')+entry[2];}
   if(key==='power_up_spawns'&&entry[2]){if(!nativeWeapons.includes(entry[2]))throw Error('Unsupported weapon spawn: '+entry[2]);type=entry[2];}
   if(key==='force_field_spawns'){if(!positive(entry[2]))throw Error('Invalid force field radius.');data={radius:entry[2]/100};}
   if(key==='control_points'){if(!positive(entry[2])||!positive(entry[3]))throw Error('Invalid control point range or radius.');data={range:entry[2]/100,radius:entry[3]/100};}
   if(doc.layers[layer][y][x]!=='blank')throw Error('Multiple native objects occupy the same layer/cell.');doc.layers[layer][y][x]=type;if(data)doc.attributes.push({x,y,layer,data});
  }
 }return doc;
}
function gameFromNative(map){
 if(map.format==='game'&&!map.nativeChanged)return clone(map.gameBase);
 const doc=map.native,output={...(map.gameBase?clone(map.gameBase):{}),map:[]};for(const key of Object.keys(nativeGroups))output[key]=[];
 for(let y=0;y<doc.height;y++)output.map.push(Array.from({length:doc.width},(_,x)=>{const id=doc.layers[0][y][x],value=nativeBase.indexOf(id);if(value<0)throw Error('This tile cannot be represented in game terrain: '+id);return value;}));
 for(let l=1;l<doc.layerCount;l++)for(let y=0;y<doc.height;y++)for(let x=0;x<doc.width;x++){
  const id=doc.layers[l][y][x];if(id==='blank'||id==='base')continue;const attrs=doc.attributes.find(a=>a.layer===l&&a.x===x&&a.y===y)?.data??{},xy=[x*100+50,y*100+50];const portal=/^portal(Fixed|Frequent)?([1-8])$/.exec(id);
  if(portal){const p=[...xy,+portal[2]];if(portal[1])p.push(portal[1]==='Fixed'?1:2);output.portals.push(p);continue;}
  if(id==='forceField'){output.force_field_spawns.push([...xy,(attrs.radius??2)*100]);continue;}
  if(id==='controlPoint'){output.control_points.push([...xy,(attrs.range??5)*100,(attrs.radius??1)*100]);continue;}
  if(nativeWeapons.includes(id)){output.power_up_spawns.push([...xy,id]);continue;}
  const key=Object.keys(nativeGroups).find(k=>nativeGroups[k][0]===id);if(!key)throw Error('This tile cannot be represented in game JSON: '+id);output[key].push(xy);
 }return output;
}
function toNative(map){
 if(map.native)return clone(map.native);const doc=blankNative(map.width,map.height);
 for(let y=0;y<map.height;y++)for(let x=0;x<map.width;x++){const tile=map.cells[y*map.width+x];if(!tile)continue;const t=TILES[tile];if(!t.nativeId)throw Error(t.name+' has no native BlockTanks equivalent. Remove it or export the existing level format.');doc.layers[t.layer][y][x]=t.nativeId;if(t.nativeId==='controlPoint'||t.nativeId==='forceField')doc.attributes.push({x,y,layer:t.layer,data:t.nativeId==='controlPoint'?{range:5,radius:1}:{radius:2}});}
 return doc;
}
fromLevel=function(level){
 if(level?.layers||level?.map){const format=level.layers?'tilemap':'game',native=validateNative(level.layers?clone(level):nativeFromGame(level));const map={width:native.width,height:native.height,cells:[],base:{},native,format,gameBase:format==='game'?clone(level):null,nativeChanged:false,activeLayer:0};selectNativeLayer(map,0);return map;}
 return legacyFromLevel(level);
};
toLevel=function(map,format='same'){
 if(format==='same')format=map.native?map.format:'legacy';
 if(format==='legacy'){if(map.native)throw Error('Layered maps require a native export to retain overlapping objects.');return legacyToLevel(map);}
 const native=toNative(map);if(format==='tilemap')return native;if(format==='game')return gameFromNative(map.native?map:{...map,native,nativeChanged:true});throw Error('Unsupported map export format.');
};
put=function(map,x,y,tile){
 if(!map.native)return legacyPut(map,x,y,tile);if(x<0||y<0||x>=map.width||y>=map.height)return;
 const layer=map.activeLayer,t=TILES[tile],id=tile===0?map.native.editorInfo.emptyTypes[layer]:t?.nativeId;
 if(!id)throw Error('Choose a native BlockTanks tile for this layered map.');if(tile&&t.layer!==layer)return;
 const before=map.native.layers[layer][y][x];if(before===id)return;map.native.layers[layer][y][x]=id;map.native.rotations[layer][y][x]=0;map.native.attributes=map.native.attributes.filter(a=>!(a.layer===layer&&a.x===x&&a.y===y));
 if(id==='forceField'||id==='controlPoint')map.native.attributes.push({x,y,layer,data:id==='forceField'?{radius:2}:{range:5,radius:1}});
 map.nativeChanged=true;map.cells[y*map.width+x]=tile;
};
function analysisGrid(map){if(!map.native)return Array.from({length:map.height},(_,y)=>map.cells.slice(y*map.width,(y+1)*map.width).map(t=>t===1?'#':t===8?'R':'.').join(''));return Array.from({length:map.height},(_,y)=>Array.from({length:map.width},(_,x)=>map.native.layers[0][y][x]==='wall'?'#':map.native.layers[1]?.[y]?.[x]==='roof'?'R':'.').join(''));}
function nativeIndicators(map){const out=[];if(map.native){for(let l=0;l<map.native.layerCount;l++)for(let y=0;y<map.height;y++)for(let x=0;x<map.width;x++){const id=map.native.layers[l][y][x];if(id==='wall'||id==='base'||id==='blank')continue;out.push({x,y,tile:nativeIndex(id),layer:l});}}else for(let y=0;y<map.height;y++)for(let x=0;x<map.width;x++){const tile=map.cells[y*map.width+x];if(tile>=2)out.push({x,y,tile});}if(map.native){const counts=new Map(),slots=new Map();for(const t of out){const key=t.y*map.width+t.x;counts.set(key,(counts.get(key)||0)+1);}for(const t of out){const key=t.y*map.width+t.x;t.count=counts.get(key);t.slot=slots.get(key)||0;slots.set(key,t.slot+1);}}return out;}
// Native binary codec: same header, big-endian dimensions, packed tile IDs and JSON sections as TileMap.export/loadMap.
const nativeHeader=[230,51,45,63,52,51,58,49,59,7,1,24],nativeFooter=[55,51,56,48];
function decodeNativeBinary(bytes){
 let cursor=0;const take=n=>{if(cursor+n>bytes.length)throw Error('Truncated native map.');const v=bytes.slice(cursor,cursor+n);cursor+=n;return v;},number=n=>take(n).reduce((a,b)=>a*256+b,0),text=()=>{const start=cursor;while(cursor<bytes.length&&bytes[cursor]!==0)cursor++;if(cursor===bytes.length)throw Error('Truncated native text section.');const s=new TextDecoder().decode(bytes.slice(start,cursor));cursor++;return s;};
 if(!nativeHeader.every(v=>v===number(1)))throw Error('Invalid native map header.');const version=number(1);if(![3,4].includes(version))throw Error('Unsupported native map version.');const flags=number(1);if(flags>1)throw Error('Unsupported native map flags.');const tileset=flags?JSON.parse(text()):undefined,count=number(2);if(!count||count>1024)throw Error('Invalid native tile dictionary.');const dictionary=Array.from({length:count},text),bits=Math.max(1,Math.ceil(Math.log2(count))),width=number(2),height=number(2),layerCount=number(2);createMap(width,height);if(layerCount<1||layerCount>32)throw Error('Invalid native layer count.');
 const packed=take(Math.ceil(width*height*layerCount*bits/8));let bit=0;const layers=Array.from({length:layerCount},()=>Array.from({length:height},()=>Array.from({length:width},()=>{let value=0;for(let j=0;j<bits;j++,bit++)value=value*2+((packed[bit>>3]>>(7-(bit%8)))&1);if(value>=count)throw Error('Invalid native tile index.');return dictionary[value];})));
 const attributes=JSON.parse(text()),editorInfo=JSON.parse(text()),rotations=version===4?JSON.parse(text()):Array.from({length:layerCount},()=>Array.from({length:height},()=>Array(width).fill(0)));
 if(!nativeFooter.every(v=>v===number(1))||cursor!==bytes.length)throw Error('Invalid native map footer.');return validateNative({version:4,width,height,layerCount,layers,attributes,editorInfo,rotations,...(tileset?{tileset}:{})});
}
function encodeNativeBinary(map){
 const doc=validateNative(toNative(map)),bytes=[...nativeHeader,4,doc.tileset?1:0],encoder=new TextEncoder(),number=(v,n)=>{for(let b=n-1;b>=0;b--)bytes.push((v>>(8*b))&255);},text=s=>{for(const byte of encoder.encode(s))bytes.push(byte);bytes.push(0);};if(doc.tileset)text(JSON.stringify(doc.tileset));const dictionary=[...new Set(doc.layers.flat(2))];number(dictionary.length,2);dictionary.forEach(text);number(doc.width,2);number(doc.height,2);number(doc.layerCount,2);const bits=Math.max(1,Math.ceil(Math.log2(dictionary.length))),ids=new Map(dictionary.map((id,i)=>[id,i]));let byte=0,used=0;
 for(const id of doc.layers.flat(2)){const value=ids.get(id);for(let b=bits-1;b>=0;b--){byte=(byte<<1)|((value>>b)&1);if(++used===8){bytes.push(byte);used=byte=0;}}}if(used)bytes.push(byte<<(8-used));text(JSON.stringify(doc.attributes));text(JSON.stringify(doc.editorInfo));text(JSON.stringify(doc.rotations));bytes.push(...nativeFooter);return new Uint8Array(bytes);
}
async function readMapFile(file){if(file.size>8*1024*1024)throw Error('Map files must be smaller than 8 MB.');const bytes=new Uint8Array(await file.arrayBuffer());if(bytes[0]===nativeHeader[0])return decodeNativeBinary(bytes);return JSON.parse(new TextDecoder().decode(bytes));}

const legacyFill=fill;
fill=function(map,x,y,tile){
 if(!map.native)return legacyFill(map,x,y,tile);
 if(x<0||y<0||x>=map.width||y>=map.height||tile&&TILES[tile]?.layer!==map.activeLayer)return;
 const old=map.cells[y*map.width+x];if(old===tile)return;const seen=new Set(),todo=[[x,y]];
 while(todo.length){const [a,b]=todo.pop(),k=b*map.width+a;if(a<0||b<0||a>=map.width||b>=map.height||seen.has(k)||map.cells[k]!==old)continue;seen.add(k);put(map,a,b,tile);todo.push([a+1,b],[a-1,b],[a,b+1],[a,b-1]);}
};

return {TILES,createMap,put,toLevel,fromLevel,analysisGrid,nativeIndicators,readMapFile,encodeNativeBinary};})();
