import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import profiles from '../arena/profiles.js';

const context={BotProfiles:profiles,Blob,File,TextDecoder,TextEncoder,DecompressionStream};
for(const path of ['replay-player/archive.js','arena/profile-file.js']){
  runInNewContext(readFileSync(new URL('../'+path,import.meta.url),'utf8'),context);
}
const file=runInNewContext('BotProfileFile',context);
function draft(){
  const shared={reactionTime:200,followDistance:4,attackRhythm:.5,dodge:true,cycle:[[7],[0],[3]],fakePing:100};
  const bots=profiles.defaults();
  bots.push({name:'Athena',traits:{followDistance:2.5,maxAttackDistance:3.16,dodge:false,
    attackRhythm:.1,cycle:[[3,3,3,3,3],[7,0]],delays:[0,null],reactionTime:null}});
  return {profiles:bots,shared:{...shared,profiles:bots},slots:{b:[1],r:[8,8]}};
}

test('corner denial preferences and zero or one tick survive profile export',async()=>{
  for(const denyPeeks of [0,1]){
    const source=draft(),traits=source.profiles[8].traits;
    traits.attackRhythm=denyPeeks/120;
    traits.planner={denyPeeks,cornerPush:1};
    const data=await file.read(await file.write(source,8));
    assert.equal(data.profiles[0].traits.attackRhythm,traits.attackRhythm);
    assert.equal(data.profiles[0].traits.planner.denyPeeks,denyPeeks);
    assert.equal(data.profiles[0].traits.planner.cornerPush,1);
  }
  assert.equal(profiles.preferences().denyPeeks,0);
  assert.throws(()=>profiles.preferences({denyPeeks:2}),/Invalid preference/);
  assert.equal(profiles.preferences().cornerPush,0);
});

test('selected profile export preserves attack rows and excludes other profiles and player settings',async()=>{
  const source=draft();
  const archive=await file.write(source,8);
  assert.equal(archive.name,'Bot - Athena.btbots');
  const data=structuredClone(await file.read(archive));
  assert.deepEqual(data.profiles,source.profiles.slice(8));
  assert.ok(!('fakePing' in data.shared||'profiles' in data.shared||'slots' in data));
  const target=draft();
  target.shared.reactionTime=0;
  const before=structuredClone(target);
  const merged=profiles.merge(target,data);
  assert.deepEqual(target,before);
  assert.equal(merged.renamed,1);
  assert.equal(merged.profiles.at(-1).name,'Athena (2)');
  assert.equal(merged.profiles.at(-1).traits.reactionTime,200);
  assert.equal(profiles.merge({...target,profiles:merged.profiles},data).skipped,1);
});

test('collection import keeps identical profiles, copies inherited behaviour and preserves explicit zero',async()=>{
  const source=draft();
  source.profiles[8].traits.reactionTime=0;
  const archive=await file.write(source);
  const data=await file.read(archive);
  assert.equal(data.profiles.length,9);
  assert.equal(profiles.merge(source,data).skipped,9);
  const local=draft();
  local.shared.followDistance=8;
  const merged=profiles.merge(local,data);
  assert.equal(merged.profiles[9].traits.followDistance,4);
  assert.equal(merged.profiles[9].traits.reactionTime,200);
  assert.equal(merged.profiles.at(-1).traits.reactionTime,0);
  assert.equal(local.shared.followDistance,8);
});

test('invalid or damaged bot packs cannot partially replace a roster',async()=>{
  const target=draft(),before=structuredClone(target);
  const archive=await file.write(target);
  const data=await file.read(archive);
  data.profiles[8].traits.cycle[0].push(3);
  assert.throws(()=>profiles.merge(target,data),/behaviour/);
  assert.throws(()=>profiles.merge(target,{version:2}),/Unsupported/);
  assert.deepEqual(target,before);
  const bytes=new Uint8Array(await archive.arrayBuffer());
  bytes[50]^=1;
  await assert.rejects(file.read(new Blob([bytes])),/checksum/);
  await assert.rejects(file.read(archive.slice(0,-10)),/directory/);
});
