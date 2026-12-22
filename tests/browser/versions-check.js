async function check(){
  const kind='test-'+crypto.randomUUID();
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=16;
  const image=await new Promise(resolve=>canvas.toBlob(resolve));
  const file=new File([image],'sprite.png',{type:'image/png'});
  const asset=await decodeAsset(file,'asset-1','Sprite');
  themeAssets.set(asset.id,asset);
  theme.sprites['map.wall']={asset:asset.id,rect:[0,0,16,16],scale:1,anchor:[.5,.5],rotationOffset:0};
  const versions=editorVersions(kind,()=>({name:theme.name,value:themeSnapshot()}),({value})=>installTheme(value));
  await versions.start(false);
  const root=document.querySelector('bt-versions').shadowRoot;
  const expect=(ok,message)=>{if(!ok)throw Error(message)};
  expect(await versions.save('With sprite'),'Could not write named version');
  await versions.save();
  await installTheme({manifest:defaultTheme,assets:[]});
  for(let n=0;n<33;n++){
    theme.name='Draft '+n;
    expect(await versions.save(),'Could not save draft '+n);
  }
  const wait=async predicate=>{
    for(let n=0;n<100;n++){
      if(predicate())return;
      await new Promise(resolve=>setTimeout(resolve,30));
    }
    throw Error('Timed out waiting for history');
  };
  root.querySelector('#summary').click();
  await wait(()=>root.querySelector('article'));
  expect(root.querySelectorAll('article').length===31,'Unexpected retention count');
  const named=root.querySelector('article:last-child');
  expect(named.textContent.includes('With sprite'),'Named version was lost');
  named.querySelector('button').click();
  await wait(()=>!root.querySelector('dialog').open);
  expect(theme.sprites['map.wall']?.asset==='asset-1'&&themeAssets.get('asset-1')?.image.naturalWidth===16,'Sprite recovery failed');
  root.querySelector('#summary').click();
  await wait(()=>root.querySelector('article').textContent.includes('Default'));
  expect(root.querySelector('article:nth-child(2)').textContent.includes('Draft 32'),'Previous draft lost');
  root.querySelector('#close').click();
  indexedDB.deleteDatabase('bt-versions-'+kind);
}
const result=document.querySelector('p');
check().then(()=>result.textContent='Passed · 30 autosaves, named version, sprite recovery and pre-restore backup.').catch(e=>result.textContent='Failed · '+e.message);
