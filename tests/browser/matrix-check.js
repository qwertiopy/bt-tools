async function check(){
  const frame=document.querySelector('iframe'),api=frame.contentWindow.btMap;
  const get=id=>frame.contentDocument.getElementById('ta-'+id);
  const wait=async predicate=>{
    const start=performance.now();
    while(!predicate()){
      if(performance.now()-start>30000)throw Error(get('visibility-summary').textContent+' '+get('matrix').innerText);
      await new Promise(resolve=>setTimeout(resolve,50));
    }
  };
  api.load(ArenaMaps.Tower);
  if(get('visibility-classification').value!=='witness'||+get('visibility-resolution').value!==.125)
    throw Error('Wrong analysis defaults');
  get('visibility-run').click();
  const panel=get('matrix'),[selected,all,pause]=panel.querySelectorAll('button');
  await wait(()=>!panel.hidden);
  const progress=panel.querySelector('progress'),result=panel.querySelector('output');
  selected.click();
  await wait(()=>pause.hidden&&progress.value>0);
  const partial=await api.exportMatrix(),before=result.textContent;
  api.load(ArenaMaps.Smog);
  if(!panel.hidden)throw Error('Stale rows');
  await api.loadMatrix(partial);
  if(progress.value>=1||result.textContent!==before||!before.includes('Direct'))throw Error('Failed partial import');
  all.click();
  await wait(()=>pause.hidden&&progress.value===1);
  const full=await api.exportMatrix();
  await api.loadMatrix(full);
  if(progress.value!==1||result.textContent!==before)throw Error('Failed full import');
  return 'Passed · Tower · '+full.size+' bytes · '+panel.querySelector('[role=status]').textContent;
}
window.addEventListener('load',async()=>{
  try{document.querySelector('p').textContent=await check()}
  catch(error){document.querySelector('p').textContent='Failed · '+error.message}
});
