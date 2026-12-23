import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const api={File,Blob,TextEncoder,TextDecoder,structuredClone,DecompressionStream};
for(const path of ['shared/projectiles.js','shared/theme.js','replay-player/archive.js','theme-editor/package.js']){
  runInNewContext(readFileSync(new URL('../'+path,import.meta.url),'utf8'),api);
}
const preview=new Blob(['thumbnail']);
const manifest={version:1,name:'Mint',author:'Zoë',themeVersion:'v2',description:'海',colors:{map:{floor:'#123456'}}};

test('theme archive includes preview and preserves metadata, artwork and transforms',async()=>{
  const sprite={asset:'asset-7',rect:[2,3,4,5],anchor:[0.25,0.75],rotationOffset:15,scale:2,flipX:true,flipY:false};
  const file=new Blob(['artwork'],{type:'image/webp'});
  const archive=await api.themeArchive({manifest:{...manifest,sprites:{'map.wall':sprite}},
    assets:[{id:'asset-7',name:'Wall',file}]},preview);
  assert.equal(archive.name,'Mint.bttheme');
  const entries=await api.zipEntries(archive,{include:()=>true});
  assert.equal(await (await entries.find(e=>e.path==='preview.png').read()).text(),'thumbnail');
  const pack=await api.readThemeArchive(archive);
  for(const key of ['author','themeVersion','version','description','name'])assert.equal(pack.manifest[key],manifest[key]);
  assert.equal(pack.manifest.colors.map.floor,'#123456');
  assert.deepEqual(structuredClone(pack.manifest.sprites['map.wall']),sprite);
  assert.equal(pack.assets[0].file.type,file.type);
  assert.equal(await pack.assets[0].file.text(),'artwork');
  assert.equal(pack.assets[0].name,'Wall');
});

test('palette-only themes round trip and damaged files are rejected',async()=>{
  const archive=await api.themeArchive({manifest,assets:[]},preview);
  assert.equal((await api.readThemeArchive(archive)).assets.length,0);
  const bytes=new Uint8Array(await archive.arrayBuffer());
  bytes[41]^=1;
  await assert.rejects(api.readThemeArchive(new Blob([bytes])),/checksum/);
  await assert.rejects(api.readThemeArchive(archive.slice(0,-1)),/directory/);
  await assert.rejects(api.themeArchive({manifest:{...manifest,author:123},assets:[]},preview),/author/);
});
