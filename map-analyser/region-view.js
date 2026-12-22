const RegionView=(()=>{
  function colour(count,total){
    const t=total===1?1:(count-1)/(total-1);
    const stops=[[80,142,255],[31,220,184],[255,210,78]];
    const i=t<.5?0:1;
    return stops[i].map((v,k)=>Math.round(v+(stops[i+1][k]-v)*(2*t-i)));
  }

  function accumulate(counts,pixels){
    for(let i=0;i<counts.length;i++)if(pixels[4*i+3]>=128)counts[i]++;
  }

  // Union the sampled sight polygons in a fresh mask for each position.
  function raster(r,total){
    const canvas=document.createElement('canvas');
    const scale=Math.min(64,1600/Math.max(r.width,r.height));
    const w=canvas.width=Math.ceil(r.width*scale),h=canvas.height=Math.ceil(r.height*scale);
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    const counts=new Uint32Array(w*h);
    ctx.scale(w/r.width,h/r.height);
    return {
      add(view){
        ctx.clearRect(0,0,r.width,r.height);
        ctx.beginPath();
        for(const polygon of view.isovist.polygons){
          ctx.moveTo(...polygon[0]);
          for(let i=1;i<polygon.length;i++)ctx.lineTo(...polygon[i]);
          ctx.closePath();
        }
        ctx.fill('nonzero');
        accumulate(counts,ctx.getImageData(0,0,w,h).data);
      },
      finish(){
        const image=ctx.createImageData(w,h);
        const palette=Array.from({length:total},(_,i)=>[...colour(i+1,total),255]);
        for(let i=0;i<counts.length;i++)if(counts[i])image.data.set(palette[counts[i]-1],4*i);
        ctx.putImageData(image,0,0);
        return canvas.toDataURL();
      }
    };
  }

  function legend(el,zone){
    const total=zone.ids.length;
    el.replaceChildren('Visible from');
    for(let n=1;n<=total;n++){
      const label=document.createElement('span');
      label.style.setProperty('--swatch','rgb('+colour(n,total).join(',')+')');
      label.textContent=n===total&&total>1?'All ('+total+')':String(n);
      el.append(label);
    }
    el.append(' · Pink outline · '+zone.area.toFixed(2)+' tiles²');
    el.title='Positions '+zone.ids.map(id=>id+1).join(', ');
  }

  async function build(state,r,grid,cache,save,el,redraw){
    const {zone,controller}=state,signal=controller.signal;
    const missing=zone.ids.filter(id=>!cache.has(id));
    let done=0,worker;
    const progress=()=>{el.textContent='Combining views · '+done+' / '+zone.ids.length};
    const fail=error=>{
      if(signal.aborted)return;
      worker?.terminate();
      el.textContent='Could not combine views. '+error.message;
    };
    try{
      progress();
      const mask=raster(r,zone.ids.length);
      function add(view){
        mask.add(view);
        done++;
        progress();
        if(done===zone.ids.length){
          worker?.terminate();
          state.image=mask.finish();
          legend(el,zone);
          redraw();
        }
      }
      const cached=zone.ids.map(id=>cache.get(id)).filter(Boolean);
      for(const view of cached){
        await new Promise(resolve=>setTimeout(resolve,0));
        if(signal.aborted)return;
        add(view);
      }
      if(!missing.length)return;
      if(typeof Worker==='undefined'){
        const model=new VisibilityModel(grid,r.connectStraightEdges);
        for(const id of missing){
          const view=await model.inspectRegion(r,id,()=>{},()=>signal.aborted);
          if(signal.aborted)return;
          save(id,view);
          add(view);
        }
        return;
      }
      worker=new Worker('cacheAll-worker.js');
      signal.addEventListener('abort',()=>worker.terminate(),{once:true});
      worker.onerror=fail;
      worker.onmessage=({data})=>{
        if(signal.aborted)return;
        try{
          if(data.type==='region'){
            save(data.id,data.view);
            add(data.view);
          }else if(data.type!=='done')fail(Error(data.error));
        }catch(error){fail(error)}
      };
      worker.postMessage({grid,result:r,ids:missing});
    }catch(error){fail(error)}
  }

  function overlay(r,state,X,Y,opacity){
    const width=r.width*r.scale;
    const inside=(x,y)=>x>=0&&x<width&&y>=0&&r.zoneByAtom[r.labels[y*width+x]]===state.zone.id;
    let d='';
    for(const [a,b,c,e] of r.boundaries){
      const x=Math.round(a*r.scale),y=Math.round(b*r.scale);
      if(inside(x,y)!==(a===c?inside(x-1,y):inside(x,y-1)))d+='M'+X(a)+' '+Y(b)+'L'+X(c)+' '+Y(e);
    }
    const image=state.image?'<image href="'+state.image+'" x="'+X(0)+'" y="'+Y(0)+'" width="'+(X(r.width)-X(0))+'" height="'+(Y(r.height)-Y(0))+'" preserveAspectRatio="none" style="image-rendering:pixelated" opacity="'+opacity+'"/>':'';
    return '<g pointer-events="none">'+image+'<path d="'+d+'" fill="none" stroke="#ff71b6" stroke-width="3"/></g>';
  }
  return {build,overlay,colour,accumulate};
})();
