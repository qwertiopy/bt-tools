function bounceInspector(get,svg,mode,mapPoint,draw,coord){
  const controls=get('bounce-controls'),layer=get('bounce-layer'),range=get('bounce-range');
  const enabled=()=>mode.value==='bounce';
  let grid,model,engine,source,target,view,key;
  layer.onchange=draw;
  range.oninput=draw;
  function hover(p){
    const group=svg.querySelector('#ta-bounce-rays');
    if(!group)return;
    target=p;
    const paths=engine.routes(source,p).filter(path=>layer.value==='combined'||
      !!path.q===(layer.value==='reflected')).sort((a,b)=>a.length-b.length);
    const xy=q=>q.join(',');
    let out='';
    for(const path of paths){
      const color=path.q?'#ffc65e':'#78ffe0';
      out+='<polyline points="'+[source,...(path.q?[path.q]:[]),p].map(xy).join(' ')+
        '" fill="none" stroke="'+color+'" stroke-width=".045"/>';
      if(path.q)out+='<circle cx="'+path.q[0]+'" cy="'+path.q[1]+'" r=".085" fill="'+color+'"/>';
    }
    if(engine.valid(p))out+='<circle cx="'+p[0]+'" cy="'+p[1]+'" r=".085" fill="white"/>';
    group.innerHTML=out;
    get('status').textContent='From '+coord(source)+(p?' to '+coord(p)+' · '+paths.length+(paths.length===1?' route':' routes'):' · Hover over a target');
    get('details').innerHTML=paths.map(({q,face,angle,length})=>
      '<tr><td>'+(q?model.faces[face].id:'Direct')+'</td><td>'+angle.toFixed(2)+'°</td><td>'+
      length.toFixed(3)+'</td><td>'+(q?coord(q):'—')+'</td></tr>').join('');
    get('details').closest('.table-responsive').style.display=paths.length?'':'none';
  }
  svg.addEventListener('pointermove',e=>{
    if(enabled()&&source&&!e.buttons)hover(mapPoint(e));
  });
  function select(p){
    if(!engine?.valid(p))return;
    source=p;target=null;view=null;draw();
  }
  function paint(data,A,X,Y,s){
    controls.hidden=!enabled();
    if(!enabled())return;
    get('a').parentElement.style.display='none';
    get('map-legend').textContent=(layer.value==='reflected'?'':'Mint · direct   ')+
      (layer.value==='direct'?'':'Amber · reflected   Gold · reflecting span   ')+'Angles clockwise from east';
    svg.style.cursor='crosshair';
    if(grid!==data.grid){
      grid=data.grid;model=new VisibilityModel(grid);source=A;target=null;key=null;
    }
    const radius=(projectileRadii[get('projectile').value]||0)/100;
    const next=[radius,range.value,layer.value].join('/');
    if(key!==next){
      key=next;engine=Bounce.create(model,radius,range.value===''?null:Math.max(0,+range.value));view=null;
    }
    if(!range.checkValidity()||!engine.valid(source)){
      get('bounce-windows').parentElement.hidden=true;
      if(!range.checkValidity()){
        get('status').textContent='Enter a non-negative distance or leave the limit blank.';
        return;
      }
      get('status').textContent='Click open floor with room for the projectile.';
      get('bounce-windows').textContent='';
      return;
    }
    view??=engine.view(source,layer.value);
    const area=(polys,colour)=>'<path d="'+polys.map(poly=>'M'+poly.map(p=>p.join(' ')).join('L')+'Z').join(' ')+
      '" fill="'+colour+'" fill-opacity=".34"/>';
    let out=area(view.reflected,'#ffae39')+area(view.direct,'#37ecc3');
    for(const {a,b} of view.reflectors)out+='<path d="M'+a.join(' ')+'L'+b.join(' ')+'" stroke="#ffcf68" stroke-width=".075"/>';
    out+='<circle cx="'+source[0]+'" cy="'+source[1]+'" r=".13" fill="#68ffce" stroke="#122129" stroke-width=".05"/>';
    svg.insertAdjacentHTML('beforeend','<g transform="translate('+X(0)+' '+Y(0)+') scale('+s+')" pointer-events="none">'+out+'<g id="ta-bounce-rays"></g></g>');
    const deg=a=>(a*180/Math.PI).toFixed(2)+'°';
    get('bounce-windows').innerHTML=view.reflectors.map(({id,lo,hi})=>
      '<div>'+model.faces[id].id+' · '+deg(lo)+' – '+deg(hi)+' ('+deg(hi-lo)+')</div>').join('');
    get('bounce-windows').parentElement.hidden=!view.reflectors.length;
    hover(target);
  }
  return {enabled,paint,select};
}
