import test from 'node:test';
import assert from 'node:assert/strict';
import Arena from '../arena/simulation.js';
import maps from '../arena/maps.js';
import matrix from '../arena/tower-matrix.js';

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
