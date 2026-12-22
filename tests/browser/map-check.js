const statusLine=document.querySelector('p');
async function check(){
  const [edit,analyse]=await Promise.all([...document.querySelectorAll('iframe')].map(async frame=>{
    for(let i=0;i<200;i++){
      if(frame.contentWindow.btMap)return frame.contentWindow.btMap;
      await new Promise(resolve=>setTimeout(resolve,60));
    }
    throw Error(frame.title+' did not initialise');
  }));
  const [editor,analyser]=Array.from(document.querySelectorAll('iframe'),frame=>frame.contentDocument);
  const bounds=node=>JSON.stringify(node.getBoundingClientRect());
  const tool=editor.querySelector('#afoc-tool-sidebar button.action:not([disabled])');
  const before=bounds(tool);
  tool.dispatchEvent(new PointerEvent('pointerover',{bubbles:true,pointerType:'mouse'}));
  await new Promise(resolve=>setTimeout(resolve,300));
  const tip=editor.querySelector('.bt-tip');
  if(!tip.offsetWidth||getComputedStyle(tip).pointerEvents!=='none'||bounds(tool)!==before)
    throw Error('Editor hint moved or obstructed the toolbar');
  tool.dispatchEvent(new PointerEvent('pointerout',{bubbles:true}));
  const buttons=Array.from(analyser.querySelectorAll('.file-actions button'));
  const layout=buttons.map(bounds).join();
  for(const button of buttons){
    button.click();
    if(buttons.map(bounds).join()!==layout||analyser.querySelectorAll('.file-panel:not([hidden])').length!==1)
      throw Error('File actions moved or opened multiple panels');
  }
  buttons[1].click();
  const map=edit.read();
  map.layers[0][4][3]='wall';
  map.layers[1][5][5]='roof';
  map.layers[3][5][5]='ffaSpawn';
  map.rotations[3][5][5]=2;
  edit.load(map);
  await edit.synced();
  analyse.load(edit.read());
  edit.load(analyse.read());
  await edit.synced();
  if(JSON.stringify(edit.read())!==JSON.stringify(map))throw Error('Layered map changed during transfer.');
  const native=await analyse.readFile(new File([edit.binary()],'editor.tilemap'));
  analyse.load(native);
  edit.load(await edit.readFile(new File([analyse.binary()],'analyser.tilemap')));
  await edit.synced();
  for(const key of ['layers','rotations','attributes','editorInfo']){
    if(JSON.stringify(edit.read()[key])!==JSON.stringify(map[key]))throw Error('Native file changed '+key);
  }
  analyse.load(await analyse.readFile(new File([JSON.stringify(edit.game())],'editor.json')));
  edit.load(await edit.readFile(new File([JSON.stringify(analyse.game())],'analyser.json')));
  await edit.synced();
  if(edit.read().layers[0][4][3]!=='wall')throw Error('Game JSON lost terrain');
  const raw=await (await fetch('../fixtures/blocktanks-31x31.json')).text();
  const game=parseCopiedMap('&#x9;\tlet blockTanksMap = '+raw.trim()+';\\');
  for(const tool of [edit,analyse]){
    tool.load(game);
    await tool.synced?.();
    const exported=tool.game();
    for(const key of Object.keys(game)){
      if(JSON.stringify(game[key])!==JSON.stringify(exported[key]))throw Error('Pasted map changed '+key);
    }
  }
  statusLine.textContent='Passed · Stable tooltips and file buttons, layered handoff, native tilemap, game JSON and pasted 31 × 31 map round trips.';
}
check().catch(e=>statusLine.textContent='Failed · '+e.message);
