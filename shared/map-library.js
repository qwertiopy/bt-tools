// Store each map separately so browsing the list never reads all the grids.
class MapLibrary extends HTMLElement{
  static async access(mode,operation){
    const db=await new Promise((resolve,reject)=>{
      const request=indexedDB.open('bt-map-library',1);
      request.onupgradeneeded=()=>request.result.createObjectStore('maps');
      request.onsuccess=()=>resolve(request.result);
      request.onerror=()=>reject(request.error);
    });
    try{
      return await new Promise((resolve,reject)=>{
        const tx=db.transaction('maps',mode);
        tx.onabort=()=>reject(tx.error);
        const request=operation(tx.objectStore('maps'));
        tx.oncomplete=()=>resolve(request.result);
      });
    }catch(error){
      if(error.name==='ConstraintError')throw Error('That name is taken. Choose another map name.');
      throw error;
    }finally{db.close()}
  }
  static store(name,value){
    return this.access('readwrite',store=>store.add(value,name));
  }
  static rename(name,next){
    return this.access('readwrite',store=>{
      const get=store.get(name);
      get.onsuccess=()=>{
        if(!get.result)return;
        // A duplicate aborts the transaction, keeping the original intact.
        store.add(get.result,next);
        store.delete(name);
      };
      return get;
    });
  }
  static async read(file){
    const model=MapEditorModel;
    return model.toLevel(model.fromLevel(await model.readMapFile(file)),'game');
  }
  connectedCallback(){
    this.innerHTML=`<button class="import-map">Import map</button>
      <input type="file" accept=".json,.map,.tilemap" hidden>
      <p role="status"></p><div class="map-list"></div>`;
    this.list=this.querySelector('.map-list');
    this.status=this.querySelector('p');
    const input=this.querySelector('input');
    this.querySelector('button').onclick=()=>input.click();
    input.onchange=async()=>{
      const [file]=input.files;
      input.value='';
      if(!file)return;
      try{
        const value=await MapLibrary.read(file);
        const name=prompt('Map name',file.name.replace(/\.[^.]+$/,''))?.trim();
        if(!name)return;
        await MapLibrary.store(name,value);
        await this.refresh();
      }catch(error){this.status.textContent=error.message}
    };
  }
  row(name,source,load,rename){
    const row=document.createElement('div');
    const label=document.createElement('div');
    label.textContent=name;
    const hint=document.createElement('small');
    hint.textContent=source;
    label.append(hint);
    row.append(label);
    const button=(title,action)=>{
      const b=document.createElement('button');
      b.textContent=title;
      b.onclick=async()=>{
        try{await action()}catch(error){this.status.textContent=error.message}
      };
      row.append(b);
    };
    if(rename)button('Rename',async()=>{
      const next=prompt('Map name',name)?.trim();
      if(!next||next===name)return;
      await rename(next);
      await this.refresh();
    });
    button(this.choose?'Select':'Practice',async()=>{
      const value=await load();
      if(this.choose)this.choose(value,name);
      else BT.send('arena',value,name);
    });
    this.list.append(row);
  }
  async refresh(){
    const current=this.refreshId=Symbol();
    this.list.replaceChildren();
    this.status.textContent='Imports stay in this browser. '+(this.choose?'Selecting a map restarts practice.':'Choose a map to start practice.');
    for(const [name,value] of Object.entries(ArenaMaps)){
      this.row(name,'Built-in · '+value.map[0].length+' × '+value.map.length,()=>value);
    }
    try{
      const names=await MapLibrary.access('readonly',store=>store.getAllKeys());
      if(current!==this.refreshId)return;
      for(const name of names){
        const load=()=>MapLibrary.access('readonly',store=>store.get(name));
        this.row(name,'Browser',load,next=>MapLibrary.rename(name,next));
      }
      const root=await rememberFolder();
      if(!root)return;
      if(!await folderPermission(root,'read'))throw Error('Reconnect your workspace under Tools to see its maps.');
      const folder=await root.getDirectoryHandle('Maps');
      for await(const file of folder.values()){
        if(file.kind!=='file'||!/[.](json|map|tilemap)$/i.test(file.name))continue;
        const key='map-name:'+root.name+'/'+file.name;
        const name=await preference(key)||file.name.replace(/\.[^.]+$/,'');
        if(current!==this.refreshId)return;
        this.row(name,'Workspace · '+file.name,async()=>MapLibrary.read(await file.getFile()),next=>preference(key,next));
      }
    }catch(error){
      if(current===this.refreshId&&error.name!=='NotFoundError')this.status.textContent=error.message;
    }
  }
}
customElements.define('map-library',MapLibrary);
if(document.getElementById('mapsTab')){
  const maps=document.querySelector('map-library');
  const replays=document.getElementById('replaySection');
  for(const id of ['mapsTab','replayTab']){
    document.getElementById(id).onclick=()=>{
      maps.hidden=id!=='mapsTab';
      replays.hidden=!maps.hidden;
      document.getElementById('mapsTab').setAttribute('aria-pressed',String(!maps.hidden));
      document.getElementById('replayTab').setAttribute('aria-pressed',String(maps.hidden));
      if(!maps.hidden)maps.refresh();
    };
  }
}
