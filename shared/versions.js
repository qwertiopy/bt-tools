// One database per editor, scoped to this browser origin. Metadata is small
// enough to list without decoding maps or loading the theme's sprite sheets.
const versionMotionURL=new URL('motion.css',document.currentScript.src).href;
function editorVersions(kind,capture,apply){
  const host=document.querySelector('bt-versions').attachShadow({mode:'open'});
  host.innerHTML=`<link rel="stylesheet" href="${versionMotionURL}"><style>
    :host{display:inline-flex;align-items:center;font:14px system-ui;color:var(--ink,#edf4fc)}
    *{box-sizing:border-box}
    button,input{font:inherit;background:var(--control,#202b38);border:1px solid #344252;color:inherit;padding:8px 12px;border-radius:var(--radius,8px)}
    button{cursor:pointer}button:hover{color:var(--mint,#74e4c2);border-color:var(--mint,#74e4c2)}
    button:disabled{opacity:.55;cursor:wait}small,p{color:var(--muted,#a6b6c8);font-size:13px}
    #summary{display:flex;align-items:center;gap:7px}
    #summary:before{content:"";width:7px;height:7px;border-radius:50%;background:var(--dot,#8494a9)}
    #state{width:130px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-left:10px;font-size:12px}
    dialog{background:#111923;color:inherit;width:min(540px,94vw);max-height:85dvh;border:1px solid #344252;border-radius:16px;padding:20px}
    dialog::backdrop{background:#03080ccc}
    header,form,article{display:flex;align-items:center;gap:10px}
    strong,article div,input{flex:1;min-width:0;overflow-wrap:anywhere}
    input{background:var(--bg,#0c1016)}
    strong{font-size:19px}small{display:block;margin-top:4px}
    form button{background:var(--mint,#74e4c2);color:#0b191e;font-weight:600}
    form button:hover{color:#0b191e;background:#98f1d9}
    article{padding:12px 0;border-top:1px solid var(--edge,#2b3644)}
    section{height:min(42dvh,350px);overflow:auto;scrollbar-gutter:stable}
    #message{min-height:1.5em;color:var(--mint,#74e4c2)}
    @media(max-width:1080px){#state{display:none}}
    @media(max-width:520px){button,input{font-size:12px;padding:7px}dialog{padding:14px}article{gap:5px}}
  </style>
  <button id="summary" aria-haspopup="dialog" disabled>History</button><small id="state" role="status"></small>
  <dialog aria-label="Version history">
    <header><strong>Version history</strong><button id="close">Close</button></header>
    <p>This browser keeps the last 30 automatic versions across all ${kind}s. Named versions stay until you delete them. Restoring creates a new draft and leaves disk files alone.</p>
    <form><input aria-label="Version name" placeholder="Version name" maxlength="80" required><button>Save version</button></form>
    <p id="message" role="status"></p><section></section>
  </dialog>`;
  const find=selector=>host.querySelector(selector);
  const dialog=find('dialog'),list=find('section'),summary=find('#summary'),message=find('#message');
  let db,restoring=false,timer,sequence=0;
  // Pin this navigation entry to its own edits, even when other tabs save.
  let session=history.state?.btSession;
  const assetKeys=new WeakMap();
  function state(text,color='#74e4c2'){
    find('#state').textContent=text;
    summary.title=text;
    summary.style.setProperty('--dot',color);
  }
  function error(e){
    state('Autosave unavailable','#ff907e');
    message.textContent=e.message+' Save a copy to disk to keep your work.';
    summary.title=message.textContent;
  }
  function transaction(mode,run){
    return new Promise((resolve,reject)=>{
      const tx=db.transaction(['index','data','images'],mode);
      const stores=['index','data','images'].map(key=>tx.objectStore(key));
      let result;
      tx.oncomplete=()=>resolve(result);
      tx.onabort=()=>reject(tx.error||Error('Version storage failed.'));
      try{run(...stores,value=>{result=value})}
      catch(e){tx.abort();reject(e)}
    });
  }
  function entries(){
    return transaction('readonly',(index,data,images,done)=>{
      index.getAll().onsuccess=e=>done(e.target.result.reverse());
    });
  }
  function read(id){
    return transaction('readonly',(index,data,images,done)=>{
      data.get(id).onsuccess=e=>{
        const snapshot=e.target.result;
        if(!snapshot)return;
        for(const asset of snapshot.value.assets||[]){
          images.get(asset.key).onsuccess=event=>{
            asset.file=event.target.result;
            if(asset.file)assetKeys.set(asset.file,asset.key);
          };
        }
        done(snapshot);
      };
    });
  }
  // Update the list, payload and referenced image blobs atomically so a
  // failed write cannot evict the last working draft.
  function update(snapshot,label='',remove=null){
    return transaction('readwrite',(index,data,images,done)=>{
      const keys=[];
      if(snapshot){
        for(const asset of snapshot.value.assets||[]){
          const file=asset.file;
          if(!assetKeys.has(file))assetKeys.set(file,crypto.randomUUID());
          asset.key=assetKeys.get(file);
          delete asset.file;
          keys.push(asset.key);
          images.getKey(asset.key).onsuccess=e=>{
            if(e.target.result===undefined)images.put(file,asset.key);
          };
        }
        const row={time:Date.now(),name:snapshot.name,label,keys,session};
        index.add(row).onsuccess=e=>{
          const id=e.target.result;
          data.put(snapshot,id);
          done(id);
        };
      }
      index.getAll().onsuccess=e=>{
        const live=new Set(),unused=new Set();
        let autos=0;
        for(const row of e.target.result.reverse()){
          if(row.id===remove||(!row.label&&++autos>30)){
            index.delete(row.id);data.delete(row.id);
            row.keys.forEach(key=>unused.add(key));
          }else row.keys.forEach(key=>live.add(key));
        }
        for(const key of unused)if(!live.has(key))images.delete(key);
      };
    });
  }
  async function save(label=''){
    clearTimeout(timer);timer=null;
    if(!db)return;
    const request=++sequence;
    state('Saving…','#ffb46e');
    try{
      if(!session){
        session=crypto.randomUUID();
        try{history.replaceState({...history.state,btSession:session},'')}catch{}
      }
      const id=await update(capture(),label);
      if(request===sequence){
        state('Saved locally');
      }
      return id;
    }catch(e){error(e)}
  }
  function changed(delay=0){
    if(restoring||!db)return;
    if(!delay)return save();
    clearTimeout(timer);state('Saving…','#ffb46e');
    timer=setTimeout(()=>save(),delay);
  }
  function flush(){if(timer)return save()}
  window.addEventListener('pagehide',flush);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)flush()});
  async function restore(id){
    const snapshot=await read(id);
    if(!snapshot)throw Error('This version is no longer available.');
    if(!await save())return;
    restoring=true;
    try{await apply(snapshot)}finally{restoring=false}
    if(await save())dialog.close();
  }
  async function render(){
    const rows=await entries();
    list.replaceChildren();
    if(!rows.length)list.textContent='Start editing to create your first autosave.';
    for(const row of rows){
      const item=document.createElement('article'),info=document.createElement('div'),time=document.createElement('small');
      info.textContent=row.label||row.name;
      time.textContent=(row.label?row.name:'Autosave')+' · '+new Date(row.time).toLocaleString();
      info.append(time);item.append(info);
      const button=(title,action)=>{
        const node=document.createElement('button');
        node.textContent=title;
        node.onclick=async()=>{
          dialog.inert=true;
          try{await action()}catch(e){message.textContent=e.message}
          finally{dialog.inert=false}
        };
        item.append(node);
      };
      button('Restore',()=>restore(row.id));
      if(row.label)button('Delete',async()=>{
        if(confirm('Delete version “'+row.label+'”?')){
          await update(null,'',row.id);await render();
        }
      });
      list.append(item);
    }
  }
  summary.onclick=async()=>{
    dialog.showModal();message.textContent='';
    try{await flush();await render()}catch(e){error(e)}
  };
  find('#close').onclick=()=>dialog.close();
  find('form').onsubmit=async e=>{
    e.preventDefault();
    const input=find('input'),name=input.value.trim();
    if(!name)return;
    if(await save(name)){
      input.value='';message.textContent='Version saved';
      await render().catch(error);
    }
  };
  async function start(resume=true,explicitFile=false){
    try{
      db=await new Promise((resolve,reject)=>{
        const req=indexedDB.open('bt-versions-'+kind,1);
        req.onupgradeneeded=()=>{
          req.result.createObjectStore('index',{keyPath:'id',autoIncrement:true});
          req.result.createObjectStore('data');
          req.result.createObjectStore('images');
        };
        req.onsuccess=()=>resolve(req.result);
        req.onerror=()=>reject(req.error);
      });
      db.onversionchange=()=>{db.close();db=null;summary.disabled=true;state('Reload to enable history','#ffb46e')};
      summary.disabled=false;
      state('Autosave on');
      if(!resume)return false;
      const rows=await entries();
      const row=(session&&rows.find(r=>r.session===session))||(!explicitFile&&rows[0]);
      if(!row)return false;
      const snapshot=await read(row.id);
      if(!snapshot)return false;
      restoring=true;
      try{await apply(snapshot)}finally{restoring=false}
      state('Draft restored');
      return true;
    }catch(e){error(e);return false}
  }
  return {start,changed,save,flush};
}
