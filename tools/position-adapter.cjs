// Keep the sibling analyser untouched. Apply the same hooks to both entry points
// and the model shared by the page and all four workers.
module.exports=function adaptPositions(page){
  function patch(from,to){
    if(!page.includes(from))throw Error('Review position adapter near '+from);
    page=page.replace(from,()=>to);
  }
  const option='<option value="angle-union">Angle union (experimental)</option>';
  patch(option,option+'<option value="shared-face">A · Shared exposure</option><option value="witness">B · Common witness</option>');
  patch('<label class="form-label"><input type="checkbox" id="ta-visibility-chain"',`<label class="form-label" hidden id="ta-frame-control">Map frame<select class="form-select" id="ta-visibility-frame"><option value="exclude">Ignore perimeter faces</option><option value="include">Include all faces</option></select></label>
<div class="text-small" hidden id="ta-cover-guide"></div>
<label class="form-label"><input type="checkbox" id="ta-visibility-chain"`);
  patch('const radius=this.radiusLimit(options.radius)',`if(PositionCover.active(options.classification)){
      const base=await this.analyse({...options,classification:'edges'},progress,cancelled);
      return PositionCover.build({...base,grid:this.grid},options,progress,cancelled);
    }
    const radius=this.radiusLimit(options.radius)`);
  patch("angleMode=result.classification==='angle-union'","angleMode=result.classification==='angle-union'||!!result.memberships");
  patch('const contains=p=>{\n      if(p[0]<=0',`const belongs=id=>result.memberships?result.memberships[id]?.includes(regionId):id===regionId;
    const contains=p=>{
      if(p[0]<=0`);
  patch('result.labels[y*width+x]===regionId','belongs(result.labels[y*width+x])');
  patch('result.labels[k]===regionId','belongs(result.labels[k])');
  patch('if(!angleMode&&',`if(result.memberships){
        const atom=result.labels[Math.floor(p[1]*scale)*width+Math.floor(p[0]*scale)];
        if(result.atomSignatures[atom]!==ids.join(',')){cache.set(key,null);return null;}
      }
      if(!angleMode&&`);
  patch('function visibilityOptions(){return {',"function visibilityOptions(){return {frame:get('visibility-frame').value,");
  patch("function updateClassificationControls(){",`function updateClassificationControls(){
 const kind=get('visibility-classification').value;
 const guide=get('cover-guide');
 get('frame-control').hidden=guide.hidden=!PositionCover.active(kind);
 guide.textContent=(kind==='shared-face'?'Every point in a position sees at least one common face.':'One viewpoint inside each position sees its entire set of exposed faces.')+' Purple means multiple positions. Click to inspect one or combine all views.';
 `);
  patch('function visibilityRegionFeatures(region){','function visibilityRegionFeatures(region){if(visibilityResult.memberships)return CoverUI.features(visibilityResult,region);');
  patch('function visibilityFeatureDetails(region){','function visibilityFeatureDetails(region){if(visibilityResult.memberships)return CoverUI.details(visibilityResult,region,coord);');
  patch('function visibilityStale(){return visibilityResult&&(',`function visibilityStale(){return visibilityResult&&(!!visibilityResult.memberships&&visibilityResult.frame!==get('visibility-frame').value||`);
  patch("else get('visibility-summary').textContent=",`else if(visibilityResult.memberships)get('visibility-summary').textContent=CoverUI.summary(visibilityResult)+(visibilityStale()?' Settings changed. Analyse again.':'');
 else get('visibility-summary').textContent=`);
  patch("['edges','corners','angle-union'].includes(v.visibilityClassification)","['edges','corners','angle-union','shared-face','witness'].includes(v.visibilityClassification)");
  patch("['visibility-classification','visibility-chain'","['visibility-classification','visibility-frame','visibility-chain'");
  patch("const settingIds=['visibility-classification',","const settingIds=['visibility-classification','visibility-frame',");
  patch('function buildRegionMidpoints(result){','function buildRegionMidpoints(result){if(result?.memberships)return CoverUI.midpoints(result);');
  patch(' const alpha=+get(\'visibility-opacity\').value/100;let out=',` const alpha=+get('visibility-opacity').value/100;
 if(visibilityResult.memberships)return CoverUI.overlay(visibilityResult,X,Y,s,alpha,selectedRegion,compareMode()?compareIds:null,compareMode()&&!!compareViews,combined);
 let out=`);
  patch('  if(x1===x2?(at(x-1,y)',`  if(r.memberships){
   const inside=id=>!!r.memberships[id]?.includes(selectedRegion);
   if(inside(at(x,y))!==inside(at(x1===x2?x-1:x,x1===x2?y:y-1)))d+='M'+X(x1)+' '+Y(y1)+'L'+X(x2)+' '+Y(y2);
   continue;
  }
  if(x1===x2?(at(x-1,y)`);
  patch('if(id>=0){if(compareMode())selectCompareRegion(id);else selectVisibilityRegion(id);}',`if(id>=0){
  const select=compareMode()?selectCompareRegion:selectVisibilityRegion;
  if(!r.memberships)select(id);
  else {
    const whole=()=>selectZone(r.zoneByAtom[id]);
    if(!compareMode()&&get('pick-whole').checked&&r.memberships[id].length)whole();
    else CoverUI.choose(r,id,select,coord,compareMode()?null:whole);
  }
 }`);
  patch("'Colours: connected visibility regions · Lines: region boundaries · R: passable roof'",`visibilityResult?.memberships?'Teal · one position   Brighter purple · more overlap   Grey · none   Pink · selected. Click an overlap to choose.':'Colours: connected visibility regions · Lines: region boundaries · R: passable roof'`);
  patch("state.stage==='chaining'?", "state.stage==='cover'?'Finding maximal positions…':state.stage==='chaining'?");
  patch('out+=selectedRegionOutline(X,Y);',`out+=selectedRegionOutline(X,Y);
 if(visibilityResult?.memberships&&selectedRegion!==null&&!compareMode()&&get('visibility-overlay').checked)
   out+=CoverUI.highlight(visibilityResult,selectedRegion,X,Y);`);
  patch("?(visibilityResult?.structuralMerge?",`?(visibilityResult?.memberships?
    (selectedRegion===null?'Select a point to inspect its positions.':(visibilityResult.layer==='direct'?'Gold marks the defining edges. ':'Gold marks direct or reflecting faces. Cyan marks destinations. ')+CoverUI.details(visibilityResult,visibilityResult.regions[selectedRegion],coord)):
    visibilityResult?.structuralMerge?`);
  patch('<label class="form-label" id="ta-region-select-label">',`<label hidden id="ta-pick-control" class="form-label"><input type="checkbox" id="ta-pick-whole"> Select whole regions</label>
<label class="form-label" id="ta-region-select-label">`);
  patch('<div class="text-small" id="ta-map-legend">',`<div id="ta-combined" hidden><div id="ta-count-key" role="status"></div><button type="button" id="ta-clear-combined">Clear selection</button></div>
<div class="text-small" id="ta-map-legend">`);
  patch('let selectedRegion=null,',`let combined=null;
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
let selectedRegion=null,`);
  patch('function stopRegionInspection(){','function stopRegionInspection(){combined?.controller.abort();combined=null;');
  patch('function draw(){',`function draw(){
 get('pick-control').hidden=!visibilityResult?.memberships||mode.value!=='visibility';
 get('combined').hidden=!combined;
 get('map-legend').hidden=!!combined;`);
  patch('mode.onchange=()=>{resetCompare();','mode.onchange=()=>{if(combined)stopRegionInspection();resetCompare();');
  patch("bar.append(mode);","bar.append(mode,get('pick-control'),get('combined'));get('clear-combined').hidden=true;");
  patch("'Single position'","'Inspect'");
  patch("mode.addEventListener('change',status);",`mode.addEventListener('change',status);
 new MutationObserver(status).observe(get('combined'),{attributes:true,attributeFilter:['hidden']});`);
  patch("selectedRegion===null?'Click a position'","combined?'Combined region':selectedRegion===null?'Click a position'");
  patch("selectedRegion===null?'Select a point to inspect its positions.'","combined?'Combined sampled views. Each position counts once.':selectedRegion===null?'Select a point to inspect its positions.'");
  patch('selectedRegion,compareIds,compareShown:',"selectedRegion,zoneId:combined?.zone.id,pickWhole:get('pick-whole').checked,compareIds,compareShown:");
  patch('mode.value=state.mode;', "get('pick-whole').checked=!!state.pickWhole;mode.value=state.mode;");
  patch('else if(state.selectedRegion!==null)','else if(state.zoneId!=null)selectZone(state.zoneId);else if(state.selectedRegion!==null)');
  patch('selectedRegion===rect.region?1:.2','selectedRegion===rect.region?1:.05');
  patch('compareIndex>=0?1:.18','compareIndex>=0?1:.05');
  patch('compareMode()&&compareViews?0:alpha*.9','compareMode()&&compareViews?0:alpha*((compareMode()?compareIds.length:selectedRegion!==null) ? .07 : .9)');
  patch('<option value="pair">Position pair</option>','<option value="pair">Position pair</option><option value="bounce">Bounce isovist</option>');
  patch('<div id="ta-block-controls"',`<div hidden id="ta-bounce-controls">
<label class="form-label">Show<select class="form-select" id="ta-bounce-layer"><option value="combined">Direct and reflected</option><option value="direct">Direct only</option><option value="reflected">One bounce only</option></select></label>
<label class="form-label">Max attack distance (tiles)<input class="form-select" type="number" min="0" step="any" placeholder="Unlimited" id="ta-bounce-range"></label>
<p class="text-small">Click to place the shooter. Hover over a target for routes and distances below the map. Projectile sets the radius for a single reflection.</p>
<details><summary>Firing angles by wall</summary><div id="ta-bounce-windows"></div></details></div>
<div id="ta-block-controls"`);
  patch('const pairMode=',`projectileOptions(get('visibility-shot'),true);
get('visibility-shot').value='point';
const inspector=bounceInspector(get,svg,mode,mapPoint,draw,coord);
const pairMode=`);
  patch("b.parentElement.style.display=pairMode()?'':'none';","b.parentElement.style.display=pairMode()?'':'none';\ninspector.paint(data,A,X,Y,s);");
  patch('if(suppressRegionClick){suppressRegionClick=false;return;}','if(suppressRegionClick){suppressRegionClick=false;return;}if(inspector.enabled()){inspector.select(mapPoint(e));return;}');
  patch("mode.onchange=()=>{if(combined)", "mode.onchange=()=>{if(inspector.enabled()){clearRegionSelection();get('visibility-overlay').checked=false;}if(combined)");
  patch("'compare','reach','gain'].includes(v.mode)","'compare','reach','gain','bounce'].includes(v.mode)");
  patch('<label class="form-label" hidden id="ta-frame-control">',`<label class="form-label" hidden id="ta-layer-control">Exposure<select id="ta-visibility-layer" class="form-select"><option value="direct">Direct</option><option value="reflected">One bounce</option><option value="combined">Direct and one bounce</option></select></label>
<label class="form-label" hidden id="ta-radius-control">Projectile radius<select id="ta-visibility-shot" class="form-select"></select></label>
<label class="form-label" hidden id="ta-frame-control">`);
  patch("get('frame-control').hidden=guide.hidden=", "get('layer-control').hidden=get('radius-control').hidden=get('frame-control').hidden=guide.hidden=");
  patch("get('visibility-connect-edges').disabled=",`if(get('visibility-layer').value!=='direct'){
   guide.textContent=(kind==='shared-face'?'Every point shares a route. ':'One viewpoint covers every route in the position. ')+
     'A bounce pairs the reflecting face with the next face. Visibility radius limits both legs together. Include all faces for perimeter bounces. Purple marks overlaps.';
 }
 get('visibility-connect-edges').disabled=`);
  patch("function visibilityOptions(){return {",`function visibilityOptions(){
 const cover=PositionCover.active(get('visibility-classification').value);
 return {layer:cover?get('visibility-layer').value:'direct',shotRadius:cover?(projectileRadii[get('visibility-shot').value]||0)/100:0,`);
  patch("!!visibilityResult.memberships&&visibilityResult.frame", "(visibilityResult.layer||'direct')!==visibilityOptions().layer||(visibilityResult.shotRadius||0)!==visibilityOptions().shotRadius||!!visibilityResult.memberships&&visibilityResult.frame");
  for(const prefix of ["for(const id of [","const settingIds=["])
    patch(prefix+"'visibility-classification','visibility-frame',",prefix+"'visibility-classification','visibility-frame','visibility-layer','visibility-shot',");
  patch("const base=await this.analyse({...options,classification:'edges'}",`const bank=options.layer&&options.layer!=='direct'||options.shotRadius?
        Bounce.create(this,options.shotRadius,options.radius):null;
      const base=await this.analyse({...options,bank,classification:'edges'}`);
  patch('this.signature(p,threshold,classification,radius)',"options.bank?options.bank.signature(p,options.layer||'direct',threshold):this.signature(p,threshold,classification,radius)");
  patch('const region=result.regions[regionId];if(!region)',`if(result.memberships&&(result.layer!=='direct'||result.shotRadius))
      return Bounce.inspect(this,result,regionId,progress,cancelled);
    const region=result.regions[regionId];if(!region)`);
  patch("get('region-edge-details').innerHTML=regionView.edges.map",`if(visibilityResult.memberships&&(visibilityResult.layer!=='direct'||visibilityResult.shotRadius))
  get('region-summary').textContent='Sampled '+visibilityResult.layer+' coverage · '+regionView.isovist.viewpointCount+
   (regionView.isovist.viewpointCount===1?' viewpoint':' viewpoints')+' · '+regionView.edges.length+(regionView.edges.length===1?' route':' routes');
 get('region-edge-details').innerHTML=regionView.edges.map`);
  patch("visibilityClassification:get('visibility-classification').value,",`visibilityLayer:get('visibility-layer').value,visibilityShot:get('visibility-shot').value,
 visibilityFrame:get('visibility-frame').value,visibilityClassification:get('visibility-classification').value,`);
  patch("if(v.visibilityRadius===null)",`for(const [id,value] of [['layer',v.visibilityLayer],['shot',v.visibilityShot],['frame',v.visibilityFrame]]){
    const select=get('visibility-'+id);
    if([...select.options].some(o=>o.value===value))select.value=value;
  }
  if(v.visibilityRadius===null)`);
  patch('<option value="witness">','<option value="witness" selected>');
  patch('<option value="0.25" selected>','<option value="0.25">');
  patch('<option value="0.125">','<option value="0.125" selected>');
  patch('let combined=null;', 'let matrix,combined=null;');
  patch('function refreshRegionOptions(){','function refreshRegionOptions(){matrix?.reset(visibilityResult);');
  patch('function compareSummary(){','function compareSummary(){matrix?.pair(compareIds);');
  patch('function visibilityParametersChanged(){','function visibilityParametersChanged(){matrix?.changed();');
  patch('accept=".txt,.json,.tilemap,.map,','accept=".btmatrix,.txt,.json,.tilemap,.map,');
  patch("if(!file)return;try{if(file.size>8*1024*1024)", "if(!file)return;try{if(matrix&&/\\.btmatrix$/i.test(file.name)){await loadMatrix(file);return}if(file.size>8*1024*1024)");
  return page;
};
