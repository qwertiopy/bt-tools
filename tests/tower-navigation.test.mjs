import test from 'node:test';
import assert from 'node:assert/strict';
import Arena from '../arena/simulation.js';
import maps from '../arena/maps.js';
import matrix from '../arena/tower-matrix.js';
import positions from '../arena/firing-positions.js';

test('route geometry reuses exact endpoints and radius-adjusted matrix faces',()=>{
  const routes=positions.routes(Arena.map,Arena.navigation,5.5,725/120);
  const from={x:250,y:150},to={x:650,y:150};
  assert.equal(routes.direct(from,to).length,400);
  assert.strictEqual(routes.direct(from,to),routes.direct({...from},to));
  const banks=routes.stationary(from,to,true);
  assert.strictEqual(banks,routes.stationary({...from},to,true));
  const top=banks.find(b=>b.axis==='y'&&b.plane===105.5);
  assert.ok(top.low<top.high);
  assert.equal(top.length,Math.hypot(400,89));
  assert.equal(top.tick,Math.ceil((top.length-20)*120/725));
  assert.equal(top.preferred,true);
  const moved=routes.stationary({...from,x:251},to,true);
  assert.notEqual(moved.find(b=>b.axis==='y'&&b.plane===105.5).length,top.length);
});

test('custom map routes separate exposed runs, map edges and weapon travel times',()=>{
  const map=Array.from({length:6},()=>Array(9).fill(0));
  map[1][1]=map[1][2]=map[1][7]=1;
  const from={x:350,y:350},to={x:550,y:350};
  const rapid=positions.routes(map,null,5.5,725/120);
  const regular=positions.routes(map,null,5.5,425/120);
  assert.ok(rapid.direct(from,to).tick<regular.direct(from,to).tick);
  assert.ok(!rapid.stationary(from,to,false).some(b=>b.axis==='y'&&b.plane===205.5));
  assert.ok(rapid.stationary(from,to,true).some(b=>b.axis==='y'&&b.plane===594.5));
  assert.ok(!rapid.stationary(from,to,false).some(b=>b.axis==='y'&&b.plane===594.5));
});

test('wide route matrices keep reflections beyond the first 32 planes',()=>{
  for(const width of [40,250]){
    const map=Array.from({length:5},()=>Array(width).fill(0));
    for(let x=1;x<width;x+=2)map[1][x]=1;
    const routes=positions.routes(map,null,5.5,725/120);
    assert.ok(routes.planes.length>32);
    const banks=routes.stationary({x:150,y:350},{x:450,y:350},true);
    assert.ok(banks.some(b=>b.axis==='y'&&b.plane===494.5));
  }
});

test('Tower scores the extra firing access an exit gives to the enemy',()=>{
  const {exposureGain}=Arena.navigation;
  const shelter={x:250,y:150},exit={x:350,y:150},ally={x:1950,y:550};
  assert.equal(exposureGain(shelter,exit,[ally]),3);
  assert.equal(exposureGain(exit,shelter,[ally]),0);
  assert.equal(exposureGain(shelter,shelter,[ally]),0);
  assert.equal(exposureGain(shelter,exit,[]),0);
});

test('only matching geometry uses the Tower position matrix, including library copies',()=>{
  assert.equal(matrix.scale,8);
  assert.equal(matrix.count,102);
  assert.deepEqual(matrix.grid,Arena.map.map(row=>row.map(v=>v?'#':'.').join('')));
  const level=structuredClone(maps.Tower);
  for(const matches of [true,false]){
    if(!matches)level.map[1][2]=1;
    const sim=Arena.forMap(level),s=sim.create();
    sim.step(s);
    assert.equal(!!s.bots[0].navigation?.spot,matches);
  }
});

for(const code of [0,3])test('Tower '+(code?'Rapid':'Regular')+' moves into a shorter bank and hits through cover',()=>{
  const s=Arena.create({cycle:[[code]],followDistance:4,maxAttackDistance:4.5});
  s.player.x=1950;
  const bot=s.bots[0];
  Arena.step(s);
  const goal=bot.navigation.spot;
  assert.ok(goal.face>=0);
  const wall=matrix.faces[goal.face];
  assert.ok(wall);
  for(let i=1;i<60;i++)Arena.step(s);
  assert.ok(Math.hypot(bot.x-goal.x,bot.y-goal.y)<1e-5);
  assert.equal(s.shots.length,1);
  const shot=s.shots[0],axis=wall.axis?'y':'x';
  const plane=wall.c*100+wall.n*5.5;
  const target={x:s.player.x,y:s.player.y};
  target[axis]=2*plane-target[axis];
  assert.ok(Math.hypot(bot.x-target.x,bot.y-target.y)<=450);
  for(let i=0;i<120&&!shot.bounces;i++)Arena.step(s);
  assert.equal(shot.bounces,1);
  assert.ok(Math.abs(shot[axis]-plane)<7);
  for(let i=0;i<120&&!s.player.respawnTicks;i++)Arena.step(s);
  assert.equal(s.score[1],1);
});

test('navigation follows delayed sightings, invalidates on a new lane and survives TAS checkpoints',()=>{
  const s=Arena.create({reactionTime:100,attackRhythm:10,cycle:[[7]]});
  const bot=s.bots[0];
  for(let i=0;i<13;i++)Arena.step(s);
  assert.ok(!bot.navigation);
  Arena.step(s);
  const old=bot.navigation.spot;
  assert.ok(old);
  s.player.y=750;
  for(let i=0;i<13;i++)Arena.step(s);
  assert.deepEqual(bot.navigation.spot,old);
  Arena.step(s);
  assert.notDeepEqual(bot.navigation.spot,old);
  const copy=Arena.checkpoint(s);
  for(let i=0;i<180;i++){Arena.step(s);Arena.step(copy)}
  assert.deepEqual(s.bots[0],copy.bots[0]);
});
