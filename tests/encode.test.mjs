import test from 'node:test';
import assert from 'node:assert/strict';
import {inflateSync} from 'node:zlib';
import Btnks from '../replay-player/encode.js';
import {decodeFrame} from '../replay-player/decode.js';
import createTAS from '../arena/tas.js';
import Arena from '../arena/simulation.js';

function sample(){
  return {index:0,timeMs:31,clockRaw:16777215,tanks:[
    {id:63,state:3,x:65535,y:258,vxRaw:-128,vyRaw:127,angleRaw:255}],
    paths:[{byteOffset:13,actorId:255,typeCode:15,teamCode:15,points:[
      {x:256,y:65535,timeRaw:0},{x:0,y:65534,timeRaw:255}]}]};
}

test('all wire fields round-trip at their limits, including signed velocities',()=>{
  const source=sample();
  assert.deepEqual(decodeFrame(Btnks.packFrame(source),0),source);
});

test('encoder rejects unrepresentable packet values instead of wrapping bytes',()=>{
  for(const change of [f=>f.tanks[0].id++,f=>f.tanks[0].x++,f=>f.tanks[0].vyRaw++,
      f=>f.paths[0].points.pop(),f=>f.paths[0].typeCode++,f=>f.paths[0].points[0].timeRaw=-1]){
    const frame=sample();
    change(frame);
    assert.throws(()=>Btnks.pack({frames:[frame],eventBuffer:[]}),/Snapshot 0/);
  }
  assert.throws(()=>Btnks.pack({frames:[sample(),sample()],eventBuffer:[]}),/Duplicate/);
});

test('legacy Arena exports initialize both teams before the first death and re-export consistently',()=>{
  const tanks=[{id:1,state:1,x:150,y:50,angleRaw:-25},{id:2,state:1,x:250,y:50,angleRaw:90}];
  const paths=tanks.map(({id})=>({...sample().paths[0],actorId:id,teamCode:id,typeCode:3}));
  const replay={arenaVersion:1,mapName:'Tower',matchLength:10000,replayHost:'You',
    frames:[{index:0,timeMs:0,tanks,paths}],
    eventBuffer:[
      {event:'welcome',timeOffset:0,data:{map:{map:[[0,0,0]]}}},
      {event:'tank info',timeOffset:0,data:{idPool:{You:1,Athena:2},tanks:{You:{team:'b'},Athena:{team:'r'}}}},
      ...Array.from({length:49},(_,i)=>({event:'death',timeOffset:100*(i+1),
        data:{username:'You',killer:'Athena',weapon:'Rapid'}}))
    ]};
  const original=structuredClone(replay);
  const packed=Btnks.pack(replay);
  assert.deepEqual(replay,original);
  const roster=new Map();
  for(const {event,data} of packed.eventBuffer){
    if(event==='welcome'){
      assert.equal(data.config.matchDarkMode,null);
      assert.equal(data.config.mode,'tdm');
      assert.equal(data.clock,10000);
      assert.deepEqual(data.mapNames,['Tower']);
      assert.ok(Array.isArray(data.powerups));
      assert.deepEqual(data.map.roof_spawns,[]);
    }else if(event==='tank info'){
      for(const [name,id] of Object.entries(data.idPool)){
        assert.equal(data.tankObjects[name].x,tanks[id-1].x);
        assert.equal(data.tanks[name].appearance.sticker,0);
        assert.equal(data.tanks[name].completedGame.kills,0);
        roster.set(name,data.tanks[name]);
      }
    }else if(event==='death'){
      assert.equal(roster.get(data.username).team,'b');
      assert.equal(roster.get(data.killer).team,'r');
      assert.equal(data.weapon,'ra');
    }
  }
  assert.equal(packed.eventBuffer.at(-1).data.kk,49);
  const {binaryBuffer,...meta}=packed;
  const frames=binaryBuffer.map(decodeFrame);
  assert.deepEqual(frames[0].paths.map(p=>p.teamCode),[0,1]);
  assert.deepEqual(Btnks.pack({...meta,frames}),packed);
});

test('Arena repairs legacy protection flags in roster and native packets',()=>{
  const replay={arenaVersion:1,arenaTeamCodes:'native',eventBuffer:[
    {event:'welcome',timeOffset:0,data:{config:{match_general_spawnProtect:4}}},
    {event:'tank info',timeOffset:0,data:{idPool:{You:1},tanks:{You:{team:'b'}},tankObjects:{You:{o:1}}}}
  ],frames:[1,0,1,1].map((state,i)=>({timeMs:i*33,paths:[],
    tanks:[{id:1,x:50,y:50,angleRaw:0,state,shield:false}]}))};
  for(const shield of [false,true]){
    replay.frames[2].tanks[0].shield=shield;
    const {binaryBuffer,eventBuffer}=Btnks.pack(replay);
    assert.equal(eventBuffer[0].data.config.match_general_spawnProtect,shield?4:0);
    assert.equal(eventBuffer[1].data.tankObjects.You.o,2);
    assert.deepEqual(binaryBuffer.map(({data,timeOffset},i)=>decodeFrame({data,timeOffset},i).tanks[0].state),
      [2,0,shield?1:2,2]);
  }
});

test('TAS export records the entire run, including partial shots, without moving the editor',async()=>{
  const tas=createTAS(Arena,{});
  tas.edit({x:1,y:0,aimAngle:-.45,fire:true},601);
  tas.seek(23);
  const before=structuredClone(tas.game);
  const data=await tas.replay('Tower');
  assert.deepEqual(tas.game,before);
  assert.equal(data.matchLength,5008);
  const file=await Btnks.encode(data);
  assert.equal(file.name,'Tower.btnks');
  const encoded=JSON.parse(inflateSync(await file.arrayBuffer()));
  assert.equal(encoded.replayVersion,'1.0.3');
  assert.equal(encoded.binaryBuffer.length,data.frames.length);
  const timing=({event,timeOffset})=>[event,timeOffset];
  assert.deepEqual(encoded.eventBuffer.map(timing),data.eventBuffer.map(timing));
  assert.equal(encoded.startTime,data.startTime);
  assert.equal(encoded.eventBuffer[0].data.config.mode,'tdm');
  assert.equal(encoded.eventBuffer.find(e=>e.event==='power up').data.key,'rapid');
  assert.ok(data.frames.some(f=>f.paths.length));
  for(const frame of data.frames){
    const raw=encoded.binaryBuffer[frame.index];
    const decoded=decodeFrame(raw,frame.index);
    assert.equal(decoded.cameraId,frame.cameraId);
    assert.deepEqual(decoded.tanks.map(({vxRaw,vyRaw,...rest})=>rest),frame.tanks);
    assert.deepEqual(decoded.paths.map(({byteOffset,...rest})=>rest),
      frame.paths.map(p=>({...p,teamCode:p.teamCode-1})));
    const native=decodeFrame({data:raw.data,timeOffset:raw.timeOffset},frame.index);
    assert.equal(native.paths.length,frame.paths.length);
    assert.equal(native.tanks.length,frame.tanks.length);
  }
});
