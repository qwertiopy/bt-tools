const get=id=>document.getElementById(id);
const format=n=>n.toLocaleString('en');
let worker,reportData;
function render(){
  if(!reportData)return;
  const {totals:t,rows}=reportData;
  get('summary').textContent=format(t.replays)+' replays · '+format(t.paths)+' paths · '+t.duplicates+
    ' duplicates · '+t.failed+' unreadable files · '+format(t.skipped)+' skipped frames';
  const body=document.querySelector('tbody');
  body.replaceChildren();
  const scale=Number(get('units').value);
  for(const row of rows.filter(r=>r.primary)){
    const tr=body.insertRow();
    const distance=k=>row.radius==null?'—':(row.radius*k/scale).toFixed(scale===1?1:3);
    for(const value of [row.weapon,row.kind==='end'?'Endpoint':'Bounce',format(row.files),format(row.count),distance(1),distance(2)]){
      tr.insertCell().textContent=value;
    }
  }
  if(!body.rows.length){
    const cell=body.insertRow().insertCell();
    cell.colSpan=6;cell.textContent='No usable wall contacts in this selection.';
  }
  get('save').disabled=false;
}
function finish(message){
  worker?.terminate();
  worker=null;
  get('status').textContent=message;
  get('cancel').hidden=get('progress').hidden=true;
  for(const id of ['library','folder','pick'])get(id).disabled=false;
}
function scan(files,label){
  if(!files.length)return finish('No .btnks files found. Choose a replay folder or select individual files.');
  try{
    worker=new Worker('worker.js?v=7');
    for(const id of ['library','folder','pick'])get(id).disabled=true;
    get('cancel').hidden=get('progress').hidden=false;
    get('progress').max=files.length;
    get('progress').value=0;
    get('status').textContent='Reading replays…';
    worker.onmessage=({data})=>{
      if(data.done){
        get('progress').value=data.done;
        get('status').textContent='Processed '+format(data.done)+' of '+format(files.length);
        return;
      }
      if(!data.totals.replays)return finish('No readable replays. '+(data.totals.lastError||''));
      get('source').textContent=label;
      reportData=data;
      render();
      finish('Scan complete.');
    };
    worker.onerror=()=>finish('Could not run the analyser. Open BT Tools on localhost or HTTPS.');
    worker.postMessage(files);
  }catch(e){finish(e.message)}
}
async function openFolder(library){
  try{
    const root=library?await rememberFolder():await pickFolder('projectile-analysis','read');
    if(!root)return finish('No workspace connected. Choose a folder or select .btnks files.');
    await folderPermission(root,'read',true);
    const folders=[root],files=[];
    try{folders.push(await root.getDirectoryHandle('Replays'))}
    catch(e){if(e.name!=='NotFoundError')throw e}
    for(const folder of folders)for await(const item of folder.values()){
      if(item.kind==='file'&&/[.]btnks$/i.test(item.name))files.push(item);
    }
    scan(files,root.name);
  }catch(e){if(e.name!=='AbortError')finish(e.message)}
}
get('library').onclick=()=>openFolder(true);
get('folder').onclick=()=>openFolder(false);
get('pick').onclick=()=>get('files').click();
get('files').onchange=e=>{
  const files=Array.from(e.target.files).filter(file=>/[.]btnks$/i.test(file.name));
  e.target.value='';
  scan(files,'Selected files');
};
get('cancel').onclick=()=>finish('Scan stopped. Previous results kept.');
get('units').onchange=render;
get('save').onclick=()=>BT.download(new File([JSON.stringify(reportData,null,2)],'projectile-analysis.json',{type:'application/json'}));
BT.recent('projectiles','Launch');
BTPage.waitFor(fetch('downloads-report.json?v=7').then(r=>r.json()).then(data=>{
  if(worker||reportData)return;
  reportData=data;
  get('source').textContent='Reference scan · Downloads';
  render();
}).catch(()=>{get('status').textContent='Scan a folder or select .btnks files to begin.'}));
