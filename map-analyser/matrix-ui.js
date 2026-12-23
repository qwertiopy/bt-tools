function matrixPanel(get,stale,readMap){
  const panel=document.createElement('details');
  panel.id='ta-matrix';
  panel.innerHTML=`<summary>Position compatibility</summary>
    <p class="text-small">Choose two positions in Position compare or enter their numbers. Each row tests direct and one-bounce shots against all other positions using up to four samples per position. Coverage is an estimate.</p>
    <div class="matrix-pair"><label>From<input type="number" min="1" value="1"></label>
    <label>Target<input type="number" min="1" value="2"></label>
    <label>Ally<input type="number" min="1" placeholder="Optional"></label></div>
    <div class="matrix-actions"><button>Build selected</button><button>Build all</button><button>Pause</button><button>Export map + matrix</button></div>
    <progress max="1" value="0"></progress><div role="status"></div><output></output>`;
  get('visibility-summary').after(panel);
  const [from,to,ally]=panel.querySelectorAll('input');
  const [selected,all,pause,save]=panel.querySelectorAll('button');
  const progress=panel.querySelector('progress'),status=panel.querySelector('[role=status]'),output=panel.querySelector('output');
  let r,worker,rows=[],points=[],count=0,bytes=0,last='',message='';
  const id=el=>el.valueAsNumber-1;
  const pct=n=>Math.round(n*100)+'%';
  function info(){
    const a=id(from),b=id(to),c=id(ally);
    if(!points[a]||!points[b]||a===b||ally.value&&(!points[c]||c===b||c===a))
      return 'Choose different position numbers between 1 and '+points.length+'.';
    const describe=(source,target)=>{
      const h=PositionMatrix.lookup(r,rows,points,source,target);
      const name=(source+1)+' → '+(target+1)+' · ';
      if(h===undefined)return name+'Row pending';
      if(!h)return name+'No sampled path';
      const faces=h.faces.map(i=>r.faces[i].id).join(', ');
      const angles=Array.from({length:16},(_,i)=>i).filter(i=>h.directions&(1<<i)).map(i=>i*22.5+'°');
      return name+pct(h.fraction)+' covered · '+(h.common?'Common firing point':h.fraction===1?'Full coverage':'Partial coverage')+
        '\nDirect '+pct(h.directCoverage.fraction)+' · Bounce '+pct(h.bounceCoverage.fraction)+
        '\n'+h.min.toFixed(2)+'–'+h.max.toFixed(2)+' tiles'+(faces?'\nReflectors '+faces:'')+
        '\nIncoming directions ≈ '+angles.join(', ');
    };
    let text=describe(a,b)+'\n\n'+describe(b,a);
    if(points[c]){
      text+='\n\n'+describe(c,b);
      const x=PositionMatrix.lookup(r,rows,points,a,b),y=PositionMatrix.lookup(r,rows,points,c,b);
      if(x&&y)text+='\nPotential crossfire ≈ '+PositionMatrix.crossfire(x.directions,y.directions)+'° across target samples';
    }
    return text;
  }
  function render(){
    const changed=r&&stale();
    selected.disabled=all.disabled=!!worker||changed||count===points.length;
    pause.hidden=!worker;
    save.disabled=!count||changed;
    progress.value=count/(points.length||1);
    status.textContent=changed?'Settings changed. Analyse again.':message||
      count+' / '+points.length+' rows · '+(bytes/1048576).toFixed(2)+' MiB before compression'+
      (count>=16&&count<points.length?' · Full rows ≈ '+(bytes*points.length/count/1048576).toFixed(1)+' MiB uncompressed':'');
    output.textContent=r&&!changed?info():'';
  }
  function stop(text=''){
    worker?.terminate();worker=null;message=text;render();
  }
  function reset(result,stored){
    r=result?.memberships&&result.regions.length?result:null;
    panel.hidden=!r;
    rows=stored||[];points=r?PositionMatrix.samples(r):[];
    count=rows.filter(Boolean).length;
    bytes=rows.reduce((n,row)=>n+(row?.length||0),0);
    last='';from.value=1;to.value=2;ally.value='';
    for(const el of [from,to,ally])el.max=points.length;
    panel.open=!!stored;
    stop();
  }
  function build(every){
    if(worker||!r||stale())return;
    if(!every&&(!points[id(from)]||!points[id(to)]||id(from)===id(to)||
       ally.value&&(!points[id(ally)]||[id(from),id(to)].includes(id(ally)))))return;
    const wanted=every?points.map((_,i)=>i):[id(from),id(to),id(ally)];
    const ids=[...new Set(wanted)].filter(i=>points[i]&&!rows[i]);
    if(!ids.length){render();return}
    message='';
    const active=worker=new Worker('../matrix-worker.js');
    worker.onerror=e=>stop(e.message||'Could not build matrix.');
    worker.onmessage=({data})=>{
      if(active!==worker)return;
      if(data.error||data.done){stop(data.error);return}
      if(bytes+data.row.length>1024**3){stop('Storage limit reached. Export completed rows.');return}
      rows[data.id]=data.row;
      bytes+=data.row.length;count++;
      if(count%16===0||!every)render();
    };
    const {grid,labels,width,height,scale,regions,memberships,shotRadius,radius,connectStraightEdges}=r;
    worker.postMessage({result:{grid,labels,width,height,scale,regions,memberships,shotRadius,radius,connectStraightEdges},ids});
    render();
  }
  async function exportFile(){
    if(!count||!r||stale())throw Error('Build a position matrix with the current settings first.');
    return MatrixFile.pack(readMap(),r,rows.slice());
  }
  save.onclick=async()=>{
    try{
      const file=await exportFile(),link=document.createElement('a');
      link.href=URL.createObjectURL(file);link.download='positions.btmatrix';link.click();
      setTimeout(()=>URL.revokeObjectURL(link.href),30000);
    }catch(error){message=error.message;render()}
  };
  pause.onclick=()=>stop();
  selected.onclick=()=>build(false);all.onclick=()=>build(true);
  panel.oninput=()=>{message='';render()};
  reset(null);
  function pair(ids){
    if(!r||last===ids.join(','))return;
    last=ids.join(',');
    if(ids.length>=1)from.value=ids[0]+1;
    if(ids.length===2){to.value=ids[1]+1;panel.open=true}
    render();
  }
  return {reset,pair,exportFile,changed(){if(worker&&stale())stop();else render()}};
}
