// Read sibling working files only. No source build, checkout, or network required.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'..');
const read=file=>fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n');
const hash=text=>crypto.createHash('sha256').update(text).digest('hex');
const manifest=path.join(__dirname,'map-sources.json');
const old=fs.existsSync(manifest)?JSON.parse(read(manifest)):{outputs:{}};
const next={sources:{},outputs:{}},files=new Map();
function source(repo){
  const cwd=path.resolve(root,'..',repo);
  const revision=execFileSync('git',['--no-optional-locks','rev-parse','HEAD'],{cwd,encoding:'utf8'}).trim();
  const record=next.sources[repo]={revision,files:{}};
  return name=>{
    const content=read(path.join(cwd,name));
    record.files[name]=hash(content);
    return content;
  };
}
function output(name,body){
  const file=path.join(root,name);
  if(files.has(file)&&files.get(file)!==body)throw Error('Inconsistent shared output: '+name);
  if(fs.existsSync(file)&&hash(read(file))!==old.outputs[name]&&read(file)!==body)
    throw Error('Local edits in '+name+'. Move them into the adapter before importing.');
  next.outputs[name]=hash(body);
  files.set(file,body);
}
function edit(text,pattern,value){
  if(!pattern.test(text))throw Error('Upstream changed. Review adapter for '+pattern);
  return text.replace(pattern,()=>value);
}
// The sibling repositories deliver standalone HTML. Keep each script in its
// original position so synchronous dependencies and DOM setup remain ordered.
function externalize(page,directory,name,transform=code=>({code,dependencies:[]})){
  const chunks=[...page.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  if(chunks.length!==1)throw Error('Expected one inline entry in '+name);
  const {code,dependencies}=transform(chunks[0][1].trim()+'\n');
  output(directory+name,code);
  const scripts=[...dependencies,name==='viewer.js'?name+'?v=2':name].map(src=>'<script src="'+src+'"></script>').join('\n');
  return page.replace(chunks[0][0],()=>scripts);
}
function analyserScripts(code){
  const dependencies=['../matrix.js','../matrix-file.js','../matrix-ui.js','../bounce.js','../bounce-ui.js','../position-cover.js','../cover-ui.js','../region-view.js'];
  function extract(pattern,name,replacement=''){
    const match=code.match(pattern);
    if(!match)throw Error('Missing analyser source for '+name);
    output('map-analyser/vendor/'+name,match[0].trim()+'\n');
    dependencies.push(name);
    code=edit(code,pattern,replacement);
  }
  extract(/^let data=\{.*\};$/m,'atlas-data.js');
  extract(/const MapEditorModel=[\s\S]*?(?=let authoredMap=null)/,'map-model.js');
  extract(/\/\/ VISIBILITY_ENGINE_START[\s\S]*?\/\/ VISIBILITY_ENGINE_END/,'visibility-model.js');
  // Classic workers load the same model as the page. No Blob scripts or eval.
  const workers=/const code=VisibilityModel\.toString\(\)\+\x60;([^\x60]+)\x60;\s*(\w+URL)=URL\.createObjectURL\(new Blob\(\[code\],\{type:'text\/javascript'\}\)\);(\w+Worker)=new Worker\(\2\);/g;
  const urls=[];
  code=code.replace(workers,(_,handler,url,worker)=>{
    const file=worker.replace(/Worker$/,'-worker.js');
    output('map-analyser/vendor/'+file,"importScripts('visibility-model.js');importScripts('../position-cover.js');importScripts('../trajectory.js','../bounce.js');\n"+handler+'\n');
    urls.push(url);
    return worker+"=new Worker('"+file+"');";
  });
  if(urls.length!==4)throw Error('Review analyser worker definitions');
  for(const url of urls){
    code=code.replace(','+url+'=null','')
      .replace('if('+url+'){URL.revokeObjectURL('+url+');'+url+'=null;}','');
  }
  dependencies.push('../../shared/projectiles.js?v=7','../trajectory.js');
  // Offset only projectile routes. The visibility model continues to use
  // the original wall faces and line-of-sight radius.
  code=edit(code,/const bounceEdges=\[\];/,`const bounceEdges=[];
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
};`);
  code=edit(code,/data=replacement;/,'data=replacement;updateShot();');
  code=edit(code,/function clear\(A,B\)\{/,'function clear(A,B){\n if(shot)return shot.clear(A,B);');
  code=edit(code,/function rayToWall\(q,d\)\{/,'function rayToWall(q,d){\n if(shot)return shot.ray(q,d);');
  code=edit(code,/const q=\[\];q\[ax\]=f.c;.*?;/,'const q=bounceSample(edge,(i+.5)/n);');
  code=edit(code,/const q=\[\];q\[edge.face.axis\]=edge.face.c;.*?;/,
    "const q=bounceSample(edge,(k+.5)/+get('edge-points').value);");
  const reflection=/  if\(\(A\[ax\]-f\.c\)[\s\S]*?const t=\(f\.c-A\[ax\]\).*?;/;
  const original=code.match(reflection)?.[0];
  code=edit(code,reflection,'  const plane=shot?shot.plane(f):f.c;\n'+original?.replaceAll('f.c','plane'));
  const drawing=/function draw\(\)\{[\s\S]*?example\.parentElement\.style\.display/;
  const draw=code.match(drawing)?.[0];
  code=edit(code,drawing,draw?.replaceAll('data.degree','stats.degree')
    .replaceAll('data.maxGain','stats.maxGain').replaceAll('data.pairs','stats.pairs')
    .replace('/stats.maxGain;', '/(stats.maxGain||1);')
    .replace('function draw(){',`function draw(){
shotSelect.parentElement.hidden=mode.value==='visibility'||compareMode();
const stats=shot&&data===bundledData&&['gain','reach'].includes(mode.value)
  ?(overview??=projectileOverview(data.points,paths)):data;`));
  return {code,dependencies};
}
const editor=source('blocktanks map editor');
output('map-editor/vendor/tilemap.min.js',editor('native-reference/tilemap.min.js'));
// The native converter fills the rotation matrix with shared rows. Each
// editable cell must be independent when the editor syncs an individual tile.
const converter=edit(editor('native-reference/mapConverter.js'),/rotations\.fill\(layer\);/,
  'rotations=Array.from({length:layerCount},()=>Array.from({length:height},()=>row.slice()));');
output('map-editor/vendor/mapConverter.js',converter);
output('map-editor/vendor/ui.css',editor('src/ui.css'));
let ui=editor('src/ui.js').replaceAll('Save to BlockTanks','Save map locally');
const blank=ui.match(/const json=(\{map:Array\.from.*?\});/)[1];
let host=editor('test/native-host.html').replaceAll('../native-reference/','');
host=edit(host,/const gameJSON=[\s\S]*?window\.map=Object/, 'const w=24,h=14;const doc=fromBlockTanksToTilemap('+blank+');\nwindow.map=Object');
host=edit(host,/window\.showPrompt=[\s\S]*?<\/body>/,'window.showPrompt=()=>parent.document.getElementById("saveMap").click();</script><link rel="stylesheet" href="ui.css"><script src="ui.js"></script></body>');
host=edit(host,/<style>body/,'<style>html{background:#0c1016;color-scheme:dark}body');
host=edit(host,/<script src="ui.js">/,'<link rel="stylesheet" href="../editor.css"><script src="../hints.js"></script><script src="ui.js?v=3">');
output('map-editor/vendor/editor.html',externalize(host,'map-editor/vendor/','host.js'));
ui=edit(ui,/function schedule\(\)\{/, `function schedule(){
 window.btMap?.changed?.();
`);
ui=edit(ui,/stat\('Imported '\+f.name/, "window.btMap?.opened?.(f.name);stat('Imported '+f.name");
ui=edit(ui,/stat\('New map created\./,"window.btMap?.opened?.('Untitled');stat('New map created.");
ui=edit(ui,/<section id="afoc-viewport">/,'<div id="bt-dimensions"></div><section id="afoc-viewport">');
ui=edit(ui,/function refreshControls\(\)\{/, `function refreshControls(){
 $('bt-dimensions').textContent=m.width+' × '+m.height+' tiles';
 $('afoc-context').dataset.label=TOOLS[tool]||tool;
`);
ui=edit(ui,/function fit\(\)\{zoom=.*?draw\(\);\}/,`function fit(){
 const narrow=vp.clientWidth<700;
 const left=narrow?$('afoc-tool-sidebar').offsetWidth+26:80;
 const width=vp.clientWidth-left-(narrow?10:80);
 zoom=Math.max(1,Math.min(width/m.width,(vp.clientHeight-152)/m.height,40));
 ox=left+(width-m.width*zoom)/2;oy=(vp.clientHeight-m.height*zoom)/2;draw();
}`);
ui=edit(ui,/const largest=Math.max\(1,\.\.\.\['terrain'.*?;/,
 'const largest=Math.max(1,buttons.filter(b=>tileGroup(b.dataset.tile)===paletteGroup&&tileAllowed(b.dataset.tile)).length);');
ui=edit(ui,/ installInput\(\);new ResizeObserver/,String.raw` window.btMap={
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
  installInput();new ResizeObserver`);
// Our host creates the native map synchronously before loading the UI.
ui=edit(ui,/if\(document.readyState==='complete'\)setTimeout\(start,100\);else window.addEventListener\('load',.*?;\s*$/m,
  "start();");
output('map-editor/vendor/ui.js',ui);
const analyser=source('bt map analyser');
for(const name of ['explorer.html','viewer.html']){
  let page=require('./position-adapter.cjs')(analyser('outputs/'+name));
  // Route the current layered map through the shared handoff. Drop the old
  // srcdoc bundle and its message handlers from both analyser entry points.
  page=edit(page,/<dialog id="ta-editor-dialog".*?<\/dialog>/,'');
  page=edit(page,/^const editorDocument=.*;$/m,'');
  page=edit(page,/get\('editor-open'\)\.onclick=[\s\S]*?(?=function downloadMap\()/,
    `get('editor-open').onclick=event=>{
  const launch=window.parent.document.getElementById('switch');
  if(launch){event.preventDefault();launch.click();}
};
`);
  page=edit(page,/<button type="button" id="ta-editor-open">Edit map<\/button>/,
    '<a id="ta-editor-open" href="../../map-editor/" target="_top">Full editor</a>');
  page=edit(page,/<body/,'<link rel="stylesheet" href="../analyser.css?v=2"><body');
  page=edit(page,/<\/div>\s*<div hidden id="ta-bounce-controls"/,
    '<label class="form-label shot-model">Projectile<select id="ta-projectile" class="form-select"></select></label></div>\n<div hidden id="ta-bounce-controls"');
  if(name==='explorer.html'){
    page=edit(page,/<script>\s*\(\(\)=>\{/,'<script src="../../shared/map-text.js"></script>\n<script src="../layout.js"></script>\n<script>\n(()=>{');
    page=edit(page,/let value=text\.trim\(\),grid;/,'let value=mapText(text),grid;');
    page=edit(page,/Paste a rectangular grid/,'Paste a blockTanksMap assignment, JSON or a rectangular grid');
    // Keep the SVG, trajectory canvas and all hit tests on the same scale.
    page=page.replaceAll('root.clientWidth','drawingWidth()');
    page=edit(page,/function updateZoomDisplay\(\)\{/, `function drawingWidth(){
  return Math.floor(Math.min(mapViewport.getBoundingClientRect().width,36+Math.max(225,innerHeight*.7-48)*mapWidth/mapHeight));
}
function updateZoomDisplay(){`);
    // Account for the centred stage's margin when zooming tall maps.
    page=edit(page,/\(mapViewport.scrollLeft\+point\[0\]\)\/mapZoom/,
      '(point[0]+mapViewport.getBoundingClientRect().left-mapStage.getBoundingClientRect().left)/mapZoom');
    page=edit(page,/window\.addEventListener\('resize',updateZoomDisplay\);/,`matrix=matrixPanel(get,visibilityStale,()=>exportCurrentMap('tilemap'));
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
    window.addEventListener('resize',updateZoomDisplay);`);
    page=edit(page,/let fill=c==='#'.*?opacity=1;/,"let fill=c==='#'?'var(--bt-wall,var(--muted-foreground))':c==='R'?'var(--secondary)':'var(--bt-floor,var(--background))',opacity=1;");
  }
  output('map-analyser/vendor/'+name,externalize(page,'map-analyser/vendor/',name.replace('.html','.js'),analyserScripts));
}
const result=JSON.stringify(next,null,2)+'\n';
if(process.argv[2]==='--update'){
  for(const [file,content] of files){
    fs.mkdirSync(path.dirname(file),{recursive:true});
    if(!fs.existsSync(file)||read(file)!==content)fs.writeFileSync(file,content);
  }
  fs.writeFileSync(manifest,result);
  console.log('Imported '+files.size+' files into BT Tools.');
}else if(!fs.existsSync(manifest)||result!==read(manifest)||[...files.keys()].some(file=>!fs.existsSync(file))){
  console.error('Map snapshot differs. Review sibling changes before running with --update.');
  process.exitCode=1;
}else console.log('Map snapshot matches both working trees.');

