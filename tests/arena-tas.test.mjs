import test from 'node:test';
import assert from 'node:assert/strict';
import Arena from '../arena/simulation.js';
import createTAS from '../arena/tas.js';

const idle={x:0,y:0,fire:false,aimAngle:0};
const east={...idle,x:1};
const fire={...idle,fire:true};

test('TAS only accepts a human team and keeps practice separate',()=>{
  assert.throws(()=>createTAS(Arena,{role:'spectate',blueBots:1,redBots:1}),/team/);
  const practice=Arena.create({role:'r',blueBots:1,redBots:0});
  const tas=createTAS(Arena,practice.timers);
  tas.edit(fire);
  assert.equal(tas.game.player.team,'r');
  assert.equal(tas.game.shots.length,1);
  assert.equal(practice.shots.length,0);
  assert.equal(practice.tick,0);
});

test('replace a single frame without changing later inputs, insert, delete and undo',()=>{
  const tas=createTAS(Arena,{});
  tas.edit(east,10);
  tas.edit(fire);
  tas.seek(3);
  const x=tas.game.player.x;
  tas.edit(idle);
  assert.equal(tas.game.player.x,x);
  assert.equal(tas.length,11);
  assert.deepEqual(tas.selected(),east);
  tas.edit(idle,2,true);
  assert.equal(tas.length,13);
  tas.edit(null,3);
  assert.equal(tas.length,10);
  tas.seek(9);
  assert.deepEqual(tas.selected(),fire);
  tas.undo();
  tas.undo();
  tas.undo();
  assert.equal(tas.length,11);
  assert.equal(tas.game.tick,3);
  assert.deepEqual(tas.selected(),east);
  tas.seek(11);
  assert.equal(tas.advance(),false);
  assert.equal(tas.game.shots.length,1);
});

test('checkpoints restore bot fire, dodge, ping, reload and scoring after rewinds and edits',()=>{
  const arena=Arena.forMap({map:Array.from({length:13},()=>Array(19).fill(0)),
    blue_spawns:[[550,650]],red_spawns:[[950,650],[1050,950]]});
  const options={reactionTime:50,fakePing:75,cycle:[[3],[3],[7]],attackRhythm:.1,
    redBots:2,respawn:.1,protection:.25,followDistance:4};
  const tas=createTAS(arena,options);
  const inputs=Array.from({length:480},(_,i)=>({...fire,aimAngle:i/120,y:i%80<40?1:-1}));
  const append=tas.record();
  inputs.forEach(append);
  const expected=()=>{
    const game=arena.create(options);
    for(const input of inputs)arena.step(game,input);
    assert.deepEqual(tas.game,game);
  };
  expected();
  for(const frame of [243,121,0,120,359]){
    tas.seek(frame);
    tas.seek(inputs.length);
    expected();
  }
  tas.seek(121);
  tas.edit(east,30);
  inputs.fill(east,121,151);
  tas.seek(inputs.length);
  expected();
  tas.undo();
  tas.undo();
  assert.equal(tas.length,0);
  assert.equal(tas.game.tick,0);
});

test('input files round-trip, reject invalid commands and support undo after loading',()=>{
  const tas=createTAS(Arena,{});
  tas.edit(east,130);
  tas.edit(fire);
  const saved=tas.serialize();
  tas.edit(idle,40);
  const current=tas.serialize();
  assert.throws(()=>tas.load(saved.replace('"x":1','"x":2')),/Invalid/);
  assert.equal(tas.serialize(),current);
  tas.load(saved);
  assert.equal(tas.game.tick,0);
  tas.seek(tas.length);
  assert.deepEqual(JSON.parse(tas.serialize()),JSON.parse(saved));
  const reference=createTAS(Arena,{});
  reference.edit(east,130);
  reference.edit(fire);
  assert.deepEqual(tas.game,reference.game);
  tas.undo();
  assert.equal(tas.serialize(),current);
});

test('recording appends from the end even after seeking and snapshots mutable inputs',()=>{
  const tas=createTAS(Arena,{});
  tas.edit(east,3);
  tas.seek(1);
  const append=tas.record(),input={...fire};
  append(input);
  input.fire=false;
  append(input);
  tas.seek(3);
  assert.deepEqual(tas.selected(),fire);
  tas.advance();
  assert.deepEqual(tas.selected(),idle);
  tas.undo();
  assert.equal(tas.length,3);
  assert.throws(()=>tas.seek(4),RangeError);
  assert.throws(()=>tas.edit(idle,0),RangeError);
});
