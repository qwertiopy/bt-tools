// Labels identify elementary regions. Resolve all memberships before drawing
// or selecting a position, including in the fullscreen comparison viewer.
const CoverUI=(()=>{
  const parts=(r,id)=>id<r.faces.length?[id]:Bounce.parts(id,r.faces.length);
  function features(r,region){
    const n=r.signatures[region.signature].length;
    return n+' '+(r.classification==='shared-face'?'shared':'witness')+(r.layer&&r.layer!=='direct'?' route':' edge')+(n===1?'':'s');
  }
  function details(r,region,coord){
    const ids=r.signatures[region.signature].map(id=>parts(r,id).map(i=>r.faces[i].id).join(' → '));
    const description=r.classification==='shared-face'?'Visible throughout':'Witness '+coord(region.representative);
    return description+' · '+(ids.join(', ')||'No qualifying edges');
  }
  function summary(r){
    return (r.layer==='reflected'?'One bounce · ':r.layer==='combined'?'Direct and one bounce · ':'')+(r.classification==='shared-face'?'Shared exposure':'Common witness')+' · '+r.regions.length+
      ' positions · Up to '+r.maxDepth+' per point · '+r.overlapArea.toFixed(2)+' tiles² overlap · '+
      r.uncoveredArea.toFixed(2)+' tiles² unclassified. Sampled at up to 1/'+r.scale+' tile resolution.';
  }
  function midpoints(r){
    const sums=r.regions.map(()=>[0,0,0]);
    for(const rect of r.rectangles){
      const area=rect.w*rect.h;
      for(const id of r.memberships[rect.region]){
        const t=sums[id];
        t[0]+=(rect.x+rect.w/2)*area;
        t[1]+=(rect.y+rect.h/2)*area;
        t[2]+=area;
      }
    }
    return sums.map(([x,y,a])=>[x/a,y/a]);
  }
  function overlay(r,X,Y,s,alpha,selected,compare,shown,combined){
    const focused=combined||(compare?compare.length>0:selected!==null);
    let out='<g id="ta-visibility-regions" pointer-events="none" opacity="'+alpha+'">';
    const fills=r.memberships.map(ids=>{
      const first=compare&&ids.includes(compare[0]),second=compare&&ids.includes(compare[1]);
      const marked=compare?first||second:ids.includes(selected);

      const depth=(ids.length-2)/Math.max(1,r.maxDepth-2);
      let fill=ids.length>1?'hsl('+(258+37*depth)+' 88% '+(55+30*depth)+'%)':ids.length?'#2dd4bf':'#64748b';
      if(marked)fill=compare?(first&&second?'#cbd5e1':first?'#14b8a6':'#f59e0b'):'#f472b6';
      return 'fill="'+fill+'" fill-opacity="'+(shown?0:focused&&!marked ? .05 : 1)+'"';
    });
    for(const b of r.rectangles)out+='<rect x="'+X(b.x)+'" y="'+Y(b.y)+'" width="'+b.w*s+'" height="'+b.h*s+'" '+fills[b.region]+'/>';
    out+='</g><g pointer-events="none" stroke="var(--foreground)" stroke-opacity="'+(shown?0:alpha*(focused ? .07 : .9))+'" stroke-width=".8">';
    for(const [x,y,u,v] of r.boundaries)out+='<path d="M'+X(x)+' '+Y(y)+'L'+X(u)+' '+Y(v)+'"/>';
    return out+'</g>'+(combined?RegionView.overlay(r,combined,X,Y,alpha):'');
  }
  function choose(r,atom,select,coord,whole){
    const ids=r.memberships[atom];
    if(ids.length===1)return select(ids[0]);
    const dialog=document.createElement('dialog');
    dialog.className='position-picker';
    const title=document.createElement('strong');
    title.textContent=ids.length?ids.length+' positions here':'No qualifying face here';
    dialog.setAttribute('aria-label',title.textContent);
    dialog.append(title);
    if(ids.length&&whole){
      const button=document.createElement('button');
      button.textContent='Whole region · Combine all '+ids.length+' views';
      button.onclick=()=>{dialog.close();whole()};
      dialog.append(button);
    }
    for(const id of ids){
      const region=r.regions[id],button=document.createElement('button');
      button.textContent='Position '+(id+1)+' · '+features(r,region)+' · '+region.area.toFixed(2)+' tiles²';
      const info=document.createElement('small');
      info.textContent=details(r,region,coord);
      button.append(info);
      button.onclick=()=>{dialog.close();select(id)};
      dialog.append(button);
    }
    const close=document.createElement('button');
    close.textContent='Close';
    close.onclick=()=>dialog.close();
    dialog.append(close);
    dialog.onclose=()=>dialog.remove();
    document.body.append(dialog);
    dialog.showModal();
  }
  function highlight(r,id,X,Y){
    const region=r.regions[id];
    let out='<g pointer-events="none" stroke="#ffcf68" stroke-width="3">';
    for(const token of r.signatures[region.signature])for(const index of parts(r,token)){
      const face=r.faces[index];
      const point=v=>face.axis?[X(v),Y(face.c)]:[X(face.c),Y(v)];
      out+='<path stroke="'+(token>=r.faces.length&&index===token%r.faces.length?'#79e6ff':'#ffcf68')+'" d="M'+point(face.lo).join(' ')+'L'+point(face.hi).join(' ')+'"/>';
    }
    if(r.classification==='witness'){
      const [x,y]=region.representative;
      out+='<circle cx="'+X(x)+'" cy="'+Y(y)+'" r="4" fill="#ffcf68" stroke="#171a21" stroke-width="1.5"/>';
    }
    return out+'</g>';
  }
  return {features,details,summary,midpoints,overlay,choose,highlight};
})();
