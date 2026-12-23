import test from 'node:test';
import Arena from '../arena/simulation.js';
import recordArena from '../arena/recorder.js';
import ArenaReplays from '../shared/arena-replays.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { crc32, deflateRawSync, deflateSync, inflateSync } from 'node:zlib';

const html = readFileSync(new URL('../replay-player/index.html', import.meta.url), 'utf8');
const calls=[];
const context = new Proxy({}, { get: (_,key) => (...args) => {
  calls.push([key,...args]);
  if(key==='createLinearGradient')return {addColorStop:(...stop)=>calls.push(['stop',...stop])};
}});
const elements = { field: { getContext: () => context } };
const element = () => ({ getContext: () => context, addEventListener() {}, setAttribute() {}, replaceChildren() {}, append() {}, style: {} });
const viewer = {
  document: { getElementById: id => elements[id] ??= element(), addEventListener() {}, createElement: element, createElementNS: element },
  performance: { now: () => 0 },
  requestAnimationFrame() {}, CompressionStream, DecompressionStream, Response, Blob, File, TextEncoder, TextDecoder, crypto
};
for(const file of ['shared/storage.js','replay-player/archive.js','replay-player/decode.js','replay-player/encode.js','replay-player/mp4.js','shared/projectiles.js','shared/theme.js'])runInNewContext(readFileSync(new URL('../'+file,import.meta.url),'utf8'),viewer);
runInNewContext(readFileSync(new URL('../replay-player/viewer.js',import.meta.url),'utf8'),viewer);

test('Live Server can inject its reload script outside the player script', () => {
  assert.ok(html.indexOf('</body>') > html.indexOf('</script>'));
  assert.match(html, /<script src="viewer\.js(?:\?v=\d+)?"><\/script>\s*<\/body>/);
});

function replay(replayVersion) {
  const data = {
    replayVersion, mapName: 'Test', replayHost:'lordpearl',
    eventBuffer: [{ timeOffset: 0, event: 'welcome', data: { map: { map: [[1]] } } },
      { timeOffset: 0, event: 'tank info', data: { idPool: { lordpearl: 1 } } }],
    binaryBuffer: [
      { timeOffset: 1, data: [0,0,3,1,6,1,2,3,4,128,129,90,0,1,33,2,0,0,7,8,0,1,0,2,9,5] },
      { timeOffset: 2, data: [0,0,0,1,0] }
    ]
  };
  return new File([deflateSync(JSON.stringify(data))], 'Test.BTNKS');
}

test('file picker imports compressed snapshots, paths and decoded JSON', async () => {
  assert.match(html, /accept="\.btnks,\.json,\.zip"/);
  for (const version of ['1.0.2', '1.0.3']) {
    const file = replay(version);
    const decoded = await viewer.readReplay(file);
    const json = new File([JSON.stringify(decoded)], 'Test.json');
    const copy = structuredClone(await viewer.readReplay(json));
    assert.deepEqual(copy.frames[0].tanks[0], { id:1, state:2, x:259, y:516, vxRaw:0, vyRaw:1, angleRaw:90 });
    assert.deepEqual(copy.frames[0].paths[0].points[1], { x:258, y:9, timeRaw:5 });
    for (const input of [file, json]) {
      await elements.file.onchange({ target: { files: [input] } });
      assert.match(elements.status.textContent,/1 unsaved/);
      assert.equal(elements.mapName.textContent, 'Test');
    }
  }
});

test('player exports the original snapshot bytes, version, events and unknown records',async()=>{
  for(const version of ['1.0.2','1.0.3']){
    const original=JSON.parse(inflateSync(await replay(version).arrayBuffer()));
    original.aimBuffer=[{angle:90,timeOffset:3}];
    original.matchID='roundtrip';
    original.binaryBuffer.reverse();
    const input=new File([deflateSync(JSON.stringify(original))],'Original.btnks');
    const data=await viewer.readReplay(input);
    assert.equal(data.unknownFrames.length,1);
    viewer.setup(data,'Match.json');
    const result=await runInNewContext('Btnks.encode',viewer)(data,'Match.json');
    assert.equal(result.name,'Match.btnks');
    assert.deepEqual(JSON.parse(inflateSync(await result.arrayBuffer())),original);
    assert.deepEqual(await viewer.readReplay(result),await viewer.readReplay(input));
  }
});

test('weapon speeds carry through bounces and throws retain recorded timing', () => {
  for (const [typeCode, distance] of [[0,425],[3,725],[4,325],[5,725],[6,725],[8,725]]) {
    const points = [{x:0,y:0},{x:100,y:0},{x:100,y:800}];
    viewer.prepareShot({typeCode,points});
    assert.ok(Math.abs(viewer.shotAt(points,1000).y-(distance-100)) < 1e-6);
    assert.equal(viewer.shotAt(points,4000),undefined);
  }
  for (const typeCode of [1,9]) {
    const points = [{x:0,y:0,timeRaw:0},{x:20,y:0,timeRaw:30}];
    assert.equal(viewer.prepareShot({typeCode,points}),1000);
    assert.equal(viewer.shotAt(points,500).x,10);
  }
  assert.equal(viewer.prepareShot({typeCode:7,points:[]}),1000);
});

test('shot trail follows multiple bounces, skips duplicate points and stops at launch', () => {
  const points=[{x:0,y:0},{x:80,y:0},{x:80,y:0},{x:80,y:20},{x:100,y:20}];
  viewer.prepareShot({typeCode:0,points});
  function trail(distance){
    calls.length=0;
    viewer.drawTrail(points,viewer.shotAt(points,distance*10/4.25),'#ffdf89');
    return calls.filter(([key])=>key==='lineTo').map(([,x,y])=>[Math.round(x),Math.round(y)]);
  }
  assert.deepEqual(trail(110),[[80,20],[80,0],[50,0]]);
  const stops=calls.filter(([key])=>key==='stop').map(c=>c[2]);
  assert.equal(stops[1],stops[2]);
  assert.equal(stops.at(-1),'#ffdf8900');
  assert.deepEqual(trail(20),[[0,0]]);
  assert.deepEqual(trail(0),[]);
  assert.deepEqual(trail(110),[[80,20],[80,0],[50,0]]);
});

test('rocket impact, grenade fuse and bottle growth survive seeking', async () => {
  const data=await viewer.readReplay(replay('1.0.3'));
  data.matchLength=15000;
  data.frames[0].paths=[1,6,9].map(typeCode=>({
    typeCode, points:[{x:75,y:500,timeRaw:0},{x:800,y:500,timeRaw:30}]
  }));
  data.eventBuffer.push({timeOffset:1701,event:'new hazard',data:{
    shape:'circle',renderTypeValue:'bubble',path:[[0,800.5,500,0]]
  }});
  viewer.setup(data);
  function effects(ms){
    calls.length=0;
    viewer.seek(ms);
    return calls.filter(([key,,,size])=>key==='rect'||(key==='arc'&&size>=100))
      .map(call=>call.slice(0,5));
  }
  assert.deepEqual(effects(1000),[]);
  assert.deepEqual(effects(1001),[['rect',675,375,250,250]]);
  assert.deepEqual(effects(1500),[]);
  assert.deepEqual(effects(1501),[['rect',600,300,400,400]]);
  assert.deepEqual(effects(1701)[0],['arc',800.5,500,100,0]);
  assert.deepEqual(effects(11701),[['arc',800.5,500,225,0]]);
  assert.deepEqual(effects(11702),[]);
  assert.deepEqual(effects(6701),[['arc',800.5,500,162.5,0]]);
  data.eventBuffer.pop();
  viewer.setup(data);
  assert.deepEqual(effects(6501),[['arc',800,500,162.5,0]]);
});

test('sniper charges for 500 ms then fades for 500 ms', () => {
  for(const [age,strokes] of [[0,1],[499,1],[500,2],[999,2],[1000,0]]){
    calls.length=0;
    viewer.drawSniper([{x:1,y:2},{x:8,y:2}],age);
    assert.equal(calls.filter(([key])=>key==='stroke').length,strokes);
  }
});

test('camera follows recorder, holds through death, and seeks back to the explosion', async () => {
  const data=await viewer.readReplay(replay('1.0.3'));
  assert.equal(data.replayHost,'lordpearl');
  data.eventBuffer.push({timeOffset:101,event:'death',data:{username:'lordpearl'}});
  for(const [timeMs,x,state] of [[101,279,0],[901,990,1]]){
    data.frames.push({timeMs,tanks:[{id:1,x,y:516,state}],paths:[]});
  }
  viewer.setup(data);
  for(const [time,center,exploding] of [[51,269,false],[101,279,true],[800,279,false],[901,990,false],[151,279,true]]){
    calls.length=0;
    viewer.seek(time);
    assert.deepEqual(calls.find(([key])=>key==='translate'),['translate',880-center,495-516]);
    assert.equal(calls.some(([key,,,radius])=>key==='arc'&&radius>=22),exploding);
    if(time>=101&&time<901)assert.ok(!calls.some(([key,,,radius])=>key==='arc'&&radius===15));
  }
});

test('player seeks, changes speed, pauses at the end and restarts', async () => {
  const data = await viewer.readReplay(replay('1.0.3'));
  data.matchLength = 10000;
  viewer.setup(data);
  viewer.document.getElementById('speed').value = '2';
  elements.play.onclick();
  viewer.tick(1000);
  assert.equal(elements.time.textContent,'0:02 / 0:10');
  elements.forward.onclick();
  assert.equal(elements.scrub.value,7000);
  elements.forward.onclick();
  assert.equal(elements.play.title,'Play (Space)');
  elements.play.onclick();
  assert.equal(elements.scrub.value,0);
  elements.play.onclick();
  elements.next.onclick();
  assert.equal(elements.scrub.value,1);
});

test('arena checkpoints update one match and carry a live ricochet across saves',async()=>{
  const matches=new Map(),chunks=[];
  const storage={append(meta,chunk){
    matches.set(meta.id,structuredClone(meta));
    chunks.push(structuredClone(chunk));
  }};
  const arena=Arena.forMap({map:Array.from({length:10},()=>Array(14).fill(0)),
    blue_spawns:[[150,550]],red_spawns:[[1150,550]],power_up_spawns:[[150,550]]});
  const game=arena.create({attackRhythm:10,followDistance:10});
  const rec=recordArena(game,arena,'Test court',storage);
  rec.start(game.player);
  for(let i=1;i<=600;i++){
    const save=rec.step({x:0,y:0,fire:i===590,aimAngle:-Math.PI/2},game.player);
    if(save)await save;
  }
  await rec.save(game.player);
  assert.equal(chunks.length,1);
  const first=matches.get(rec.id);
  assert.equal(first.duration,5000);
  assert.equal(first.active.length,1);
  assert.equal(first.active[0].path.typeCode,3);
  for(let i=0;i<300;i++)rec.step({x:0,y:0},game.player);
  await rec.save(game.player);
  assert.equal(matches.size,1);
  const latest=matches.get(rec.id);
  assert.equal(latest.duration,7500);
  assert.equal(latest.active.length,0);
  const result=ArenaReplays.assemble(latest,chunks);
  assert.equal(result.frames[0].timeMs,0);
  assert.equal(result.frames.at(-1).timeMs,7500);
  assert.ok(result.frames.every((frame,i)=>frame.index===i&&(!i||frame.timeMs>result.frames[i-1].timeMs)));
  const shots=result.frames.flatMap(f=>f.paths);
  assert.equal(shots.length,1);
  assert.equal(shots[0].points.length,3);
  assert.ok(result.eventBuffer.some(e=>e.event==='power up gone'));
  const file=new File([JSON.stringify(result)],latest.name);
  viewer.setup(await viewer.readReplay(file));
  viewer.seek(5200);
  assert.equal(elements.mapName.textContent,'Test court');
  assert.equal(elements.scrub.max,7500);
  const next=recordArena(arena.create(),arena,'Test court',storage);
  assert.notEqual(next.id,rec.id);
});

test('arena replay preserves spectator cameras, roster changes, beams, eliminations and scores',async()=>{
  const arena=Arena.forMap({map:Array.from({length:9},()=>Array(9).fill(0)),
    blue_spawns:[[150,450]],red_spawns:[[750,450]]});
  const game=arena.create({role:'spectate',blueBots:1,redBots:1,followDistance:6});
  let replay;
  const rec=recordArena(game,arena,'Spectators',{append(meta,chunk){
    replay=ArenaReplays.assemble(meta,[chunk]);
  }});
  rec.start(null);
  for(let i=0;i<121;i++)rec.step({},game.bots[0]);
  arena.command(game,'/spawn Echo');
  for(let i=0;i<4;i++)rec.step({},game.bots[0]);
  await rec.save(game.bots[0]);
  assert.equal(replay.frames[0].cameraId,null);
  assert.equal(replay.frames.at(-1).cameraId,1);
  assert.equal(replay.frames.at(-1).tanks.length,3);
  assert.equal(replay.eventBuffer.filter(e=>e.event==='death').length,2);
  assert.equal(replay.frames.flatMap(f=>f.paths).filter(p=>p.typeCode===7).length,2);
  viewer.setup(await viewer.readReplay(new File([JSON.stringify(replay)],'arena.json')));
  calls.length=0;
  viewer.seek(0);
  assert.ok(calls.some(([op])=>op==='scale'));
  assert.equal(elements.blue.textContent,0);
  calls.length=0;
  viewer.seek(1000);
  assert.deepEqual(calls.find(([op])=>op==='translate'),['translate',730,45]);
  assert.equal(elements.blue.textContent,1);
  assert.equal(elements.red.textContent,1);
});

test('reports corrupt files and unsupported versions', async () => {
  await assert.rejects(viewer.readReplay(new File(['{}'], 'bad.btnks')), /Cannot read/);
  await assert.rejects(viewer.readReplay(replay('2.0')), /Unsupported replay version/);
});

test('map sprites clip to each tile and missing assets retain procedural shading', () => {
  const {sprites, assets} = runInNewContext('({sprites:theme.sprites, assets:themeAssets})', viewer);
  const sprite = {asset:'tiles', rect:[8,0,8,8], anchor:[0.5,0.5], scale:2, rotationOffset:90};
  assets.set('tiles', {image:'sheet'});
  sprites['map.floor'] = sprite;
  sprites['map.wall'] = {...sprite, asset:'missing'};
  try {
    calls.length = 0;
    viewer.drawMap([[1,0]]);
    assert.deepEqual(calls.filter(([op]) => op==='fillRect'), [
      ['fillRect',0,0,200,100], ['fillRect',1,1,98,98],
      ['fillRect',1,1,98,88], ['fillRect',1,1,98,4]
    ]);
    assert.deepEqual(calls.filter(([op]) => op==='drawImage'), [
      ['drawImage','sheet',8,0,8,8,-4,-4,8,8]
    ]);
    sprites['map.wall'] = {...sprite, rect:[0,0,8,8]};
    calls.length = 0;
    viewer.drawMap([[0],[1]]);
    const ops = name => calls.filter(([op]) => op===name);
    assert.deepEqual(ops('rect'), [['rect',0,0,100,100],['rect',0,100,100,100]]);
    assert.equal(ops('clip').length, 2);
    assert.deepEqual(ops('translate'), [['translate',50,50],['translate',50,150]]);
    assert.deepEqual(ops('drawImage').map(call => call[2]), [8,0]);
    assert.equal(ops('save').length, ops('restore').length);
  } finally {
    delete sprites['map.floor'];
    delete sprites['map.wall'];
    assets.delete('tiles');
  }
});

test('folder copies preserve existing files and skip identical reimports', async () => {
  const files=new Map([['match.btnks',new File(['abc'],'match.btnks')]]);
  const folder={
    async getFileHandle(name,options){
      if(!files.has(name)&&!options?.create)throw new DOMException('Missing','NotFoundError');
      return {
        getFile:()=>files.get(name),
        createWritable(){
          const parts=[];
          return new WritableStream({
            write:part=>parts.push(part),
            close:()=>files.set(name,new File(parts,name))
          });
        }
      };
    }
  };
  const incoming=new File(['xyz'],'match.btnks');
  for(let i=0;i<2;i++)assert.equal(await viewer.copyToFolder(folder,incoming),'match (2).btnks');
  assert.equal(files.size,2);
  assert.equal(await files.get('match.btnks').text(),'abc');
  assert.equal(await files.get('match (2).btnks').text(),'xyz');
});

test('ZIP import flattens nested paths, checks CRC and rejects unrelated JSON', async () => {
  const name=Buffer.from('nested/Test.btnks');
  const bytes=Buffer.from(await replay('1.0.3').arrayBuffer());
  const compressed=deflateRawSync(bytes);
  const header=Buffer.alloc(30),dir=Buffer.alloc(46),footer=Buffer.alloc(22);
  header.writeUInt32LE(0x04034b50);
  header.writeUInt16LE(8,8);
  header.writeUInt32LE(crc32(bytes),14);
  header.writeUInt32LE(compressed.length,18);
  header.writeUInt32LE(bytes.length,22);
  header.writeUInt16LE(name.length,26);
  dir.writeUInt32LE(0x02014b50);
  header.copy(dir,6,4);
  footer.writeUInt32LE(0x06054b50);
  footer.writeUInt16LE(1,8);
  footer.writeUInt16LE(1,10);
  footer.writeUInt32LE(dir.length+name.length,12);
  footer.writeUInt32LE(header.length+name.length+compressed.length,16);
  const archive=()=>new File([header,name,compressed,dir,name,footer],'matches.zip');
  const [entry]=await viewer.zipEntries(archive());
  assert.equal(entry.name,'Test.btnks');
  assert.deepEqual(Buffer.from(await (await entry.read()).arrayBuffer()),bytes);
  await viewer.openReplays([archive(),new File(['null'],'metadata.json')]);
  assert.match(elements.status.textContent,/1 unsaved.*Invalid replay JSON/);
  dir[16]^=1;
  const [bad]=await viewer.zipEntries(archive());
  await assert.rejects(bad.read(),/checksum/);
});

test('library download preserves original compressed bytes and replay map export uses game JSON', async () => {
  const original=new File([replay('1.0.3')],'Byte check.btnks'),downloads=[],nodes=[];
  const create=viewer.document.createElement;
  viewer.BT={download:file=>downloads.push(file)};
  try{
    await viewer.openReplays([original]);
    viewer.document.createElement=()=>{const node=element();nodes.push(node);return node};
    elements.filter.value=original.name;
    viewer.renderLibrary();
    const button=nodes.find(node=>node.title==='Download original '+original.name);
    await button.onclick();
    assert.equal(downloads[0].name,original.name);
    assert.deepEqual(await downloads[0].arrayBuffer(),await original.arrayBuffer());
    elements.mapAction.value='download';
    elements.mapAction.onchange();
    assert.equal(downloads[1].name,'Test.json');
    assert.deepEqual(JSON.parse(await downloads[1].text()),{map:[[1]]});
  }finally{
    viewer.document.createElement=create;
    delete viewer.BT;
  }
});

test('MP4 tables reference the encoded bytes and count every frame', async () => {
  const samples=[{key:true,bytes:Uint8Array.of(9,8,7)},{key:false,bytes:Uint8Array.of(6,5)}];
  const file=viewer.mp4Video(samples,{codec:'vp09.00.31.08'},1280,720,30);
  assert.equal(file.type,'video/mp4');
  const bytes=Buffer.from(await file.arrayBuffer());
  const offset=bytes.readUInt32BE(bytes.indexOf('stco')+12);
  assert.equal(offset,bytes.indexOf('mdat')+4);
  assert.deepEqual([...bytes.subarray(offset,offset+5)],[9,8,7,6,5]);
  assert.equal(bytes.readUInt32BE(bytes.indexOf('stsz')+12),2);
  assert.equal(bytes.readUInt32BE(bytes.indexOf('stss')+8),1);
});
