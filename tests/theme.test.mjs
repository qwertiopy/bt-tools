import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const scripts=['shared/storage.js','shared/projectiles.js','shared/theme.js'].map(f=>readFileSync(new URL('../'+f,import.meta.url),'utf8')).join('\n');
function workspace(extra={}){
  const world={structuredClone,File,Blob,crypto,URL,...extra};
  runInNewContext(scripts,world);
  return world;
}

test('restored handles only prompt on user action and distinguish read from write',async()=>{
  const w=workspace();
  let state='prompt',requests=0;
  const dir={
    queryPermission:async({mode})=>mode==='read'?'granted':state,
    requestPermission:async({mode})=>{requests++;assert.equal(mode,'readwrite');return state='granted'}
  };
  assert.equal(await w.folderPermission(dir),false);
  assert.equal(await w.folderPermission(dir,'read'),true);
  assert.equal(requests,0);
  assert.equal(await w.folderPermission(dir,'readwrite',true),true);
  assert.equal(await w.folderPermission(dir,'readwrite',true),true);
  assert.equal(requests,1);
});

test('picker checks the requested mode, reports refusal and propagates cancellation',async()=>{
  const modes=[];
  const w=workspace({isSecureContext:true,showDirectoryPicker:async({mode})=>{
    modes.push(mode);
    return {name:'library',queryPermission:async opt=>opt.mode==='read'?'granted':'prompt',requestPermission:async()=>'denied'};
  }});
  assert.equal((await w.pickFolder('theme-import','read')).name,'library');
  await assert.rejects(w.pickLibrary(),/denied/);
  assert.deepEqual(modes,['read','readwrite']);
  w.showDirectoryPicker=async()=>{throw new DOMException('Cancelled','AbortError')};
  await assert.rejects(w.pickFolder('theme-export'),{name:'AbortError'});
  w.isSecureContext=false;
  await assert.rejects(w.pickFolder('theme-export'),/localhost/);
});

test('invalid theme folders and image paths are rejected before file access',async()=>{
  const w=workspace();
  for(const name of ['../outside','a/b','NUL','trailing.',''])assert.throws(()=>w.themeFolderName(name));
  const dir={getFileHandle:async name=>{
    assert.equal(name,'theme.json');
    return {getFile:async()=>new File([JSON.stringify({assets:[{file:'../test.png'}]})],name)};
  }};
  await assert.rejects(w.readThemeFolder(dir),/inside the theme folder/);
});

test('a broken sprite does not replace the current palette or image set',async()=>{
  const w=workspace({Image:class{naturalWidth=16;naturalHeight=16;async decode(){}}});
  const {manifest}=w.themeSnapshot();
  manifest.name='Night';
  manifest.colors.tank.blue='#123456';
  manifest.sprites['map.wall']={asset:'asset-1',rect:[0,0,16,16],anchor:[0.5,0.5],scale:1,rotationOffset:0};
  const assets=[{id:'asset-1',name:'Wall',file:new Blob(['data'],{type:'image/png'})}];
  await w.installTheme({manifest,assets});
  const saved=w.themeSnapshot();
  manifest.name='Broken';
  manifest.sprites['map.wall'].rect[2]=17;
  await assert.rejects(w.installTheme({manifest,assets}),/invalid crop/);
  assert.deepEqual(w.themeSnapshot().manifest,saved.manifest);
  assert.equal(w.themeSnapshot().assets[0].file,assets[0].file);
  await w.installTheme({manifest:{version:1,name:'Default'},assets:[]});
});
