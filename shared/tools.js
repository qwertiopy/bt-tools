// All paths resolve from the same origin, including subdirectory deployments.
const BT=(()=>{
  const base=new URL('../',document.currentScript.src);
  const routes={arena:['Practice arena','arena/'],editor:['Map editor','map-editor/'],analyser:['Map analyser','map-analyser/'],
    player:['Replay player','replay-player/'],library:['Replay library','replay-player/#library'],projectiles:['Projectile analyser','projectile-analyser/'],theme:['Theme editor','theme-editor/']};
  const url=id=>new URL(routes[id][1],base);
  const host=document.querySelector('bt-tools').attachShadow({mode:'open'});
  host.innerHTML=`<link rel="stylesheet" href="${base}shared/motion.css"><style>
    :host{font:14px system-ui;display:inline-flex}
    button,a{font:inherit;color:#dce6f2;background:var(--control,#202b38);border:1px solid #344252;border-radius:var(--radius,8px);padding:8px 12px;cursor:pointer;text-decoration:none}
    button:hover,a:hover{background:#304453;color:#83ebcc}
    dialog{background:#111923;color:white;border:1px solid #344252;border-radius:16px;width:min(380px,80vw);padding:22px}
    dialog::backdrop{background:#03080cbc}header{display:flex;align-items:center;justify-content:space-between}
    nav{display:grid;gap:6px;margin:16px 0}p{line-height:1.6;color:#afbfce}strong{font-size:18px}#info{color:#81e1c5;min-height:1.6em;overflow-wrap:anywhere}
    a[aria-current]{color:#81e1c5;border-color:#518779}
    a[aria-current]::after{content:"Current";float:right;font-size:12px}
  </style>
  <button id="toggle" aria-haspopup="dialog">Tools ▾</button>
  <dialog aria-label="Tools and settings"><header><strong>BT Tools</strong><button id="close" aria-label="Close">✕</button></header>
  <nav><a href="${base}">Home</a>${Object.keys(routes).map(id=>'<a href="'+url(id)+'">'+routes[id][0]+'</a>').join('')}</nav>
  <strong>Workspace settings</strong>
  <p>Choose a local folder for Maps, Replays, Themes, Analysis and Exports. Existing files stay in place.</p>
  <p id="info" role="status"></p><button id="choose">Choose folder</button> <button id="grant" hidden>Reconnect</button></dialog>`;
  const get=id=>host.getElementById(id),dialog=host.querySelector('dialog');
  let root;
  async function settings(){
    dialog.showModal();
    try{
      root=await rememberFolder();
      const ready=await folderPermission(root);
      get('grant').hidden=!root||ready;
      get('info').textContent=root?root.name+(ready?' · Connected':' · Access required'):'Using browser downloads';
    }catch(e){get('info').textContent=e.message}
  }
  for(const link of host.querySelectorAll('nav a')){
    const target=new URL(link.href);
    const current=!target.hash&&target.pathname===location.pathname.replace(/index[.]html$/,'');
    if(current)link.setAttribute('aria-current','page');
    link.onclick=e=>{
      if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;
      if(current)e.preventDefault();
      dialog.close();
    };
  }
  get('toggle').onclick=settings;
  get('close').onclick=()=>dialog.close();
  async function connect(pick){
    try{
      if(pick)root=await pickLibrary();
      else await folderPermission(root,'readwrite',true);
      for(const dir of ['Maps','Replays','Themes','Analysis','Exports'])await root.getDirectoryHandle(dir,{create:true});
      get('info').textContent=root.name+' · Connected';
      get('grant').hidden=true;
      window.dispatchEvent(new Event('workspacechange'));
    }catch(e){if(e.name!=='AbortError')get('info').textContent=e.message}
  }
  get('choose').onclick=()=>connect(true);
  get('grant').onclick=()=>connect(false);

  function download(file){
    const a=document.createElement('a');
    a.href=URL.createObjectURL(file);
    a.download=file.name;
    a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  }
  async function save(dir,file){
    const folder=await rememberFolder().catch(()=>null);
    if(!folder){
      download(file);
      return {message:'Download started'};
    }
    await folderPermission(folder,'readwrite',true);
    const name=await copyToFolder(await folder.getDirectoryHandle(dir,{create:true}),file);
    return {message:'Saved to '+dir+' / '+name,name};
  }
  function recent(id,name,detail={}){
    try{
      const items=JSON.parse(localStorage.getItem('bt-recent')||'[]');
      const list=items.filter(item=>item.id!==id||item.name!==name);
      localStorage.setItem('bt-recent',JSON.stringify([{id,name,...detail},...list].slice(0,5)));
    }catch{} // Storage may be disabled.
  }
  function send(id,value,name){
    // A cancelled navigation must never replace a later, unrelated map.
    const dest=url(id);
    const token=crypto.randomUUID();
    dest.searchParams.set('transfer',token);
    sessionStorage.setItem('bt-transfer',JSON.stringify({token,value,name}));
    BTPage.navigate(dest);
  }
  function receive(){
    const dest=new URL(location.href);
    const token=dest.searchParams.get('transfer');
    if(!token)return history.state?.btAnalysis;
    const pending=JSON.parse(sessionStorage.getItem('bt-transfer'));
    if(pending?.token!==token)throw Error('Map transfer expired. Go back and open the map again.');
    const {value,name}=pending;
    const state={...history.state};
    // Editor drafts have their own version history. The analyser needs a
    // copy on this history entry when back/forward cannot restore the page.
    if(document.body.dataset.tool==='analyser')state.btAnalysis={value,name};
    dest.searchParams.delete('transfer');
    history.replaceState(state,'',dest);
    sessionStorage.removeItem('bt-transfer');
    return {value,name};
  }
  function renderRecent(){
    const list=document.getElementById('recent');
    if(!list)return;
    list.replaceChildren();
    try{
      for(const item of JSON.parse(localStorage.getItem('bt-recent')||'[]')){
        if(!Object.hasOwn(routes,item.id))continue;
        const link=document.createElement('a'),dest=url(item.id);
        if(item.file)dest.searchParams.set('file',item.file);
        link.href=dest;link.textContent=item.file?item.name+' · '+routes[item.id][0]:routes[item.id][0];list.append(link);
      }
    }catch{}
    list.parentElement.hidden=!list.childElementCount;
  }
  renderRecent();
  window.addEventListener('pageshow',renderRecent);
  window.addEventListener('storage',renderRecent);
  return {save,download,send,receive,recent};
})();
