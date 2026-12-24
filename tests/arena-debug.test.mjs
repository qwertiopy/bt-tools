import test from 'node:test';
import assert from 'node:assert/strict';
import performanceWindow from '../arena/debug.js';
import Arena from '../arena/simulation.js';

test('the default FPS counter measures real frames and excludes pauses',()=>{
  const label={textContent:'— FPS'};
  const frame=performanceWindow.fpsCounter(label);
  for(let i=0;i<=30;i++)frame(i*500/30,true);
  assert.equal(label.textContent,'60 FPS');
  frame(520,false);
  frame(6000,true);
  assert.equal(label.textContent,'60 FPS');
  for(let i=1;i<=60;i++)frame(6000+i*500/60,true);
  assert.equal(label.textContent,'120 FPS');
});

test('debug metrics use elapsed time, expire old samples and keep the peak until cleared',()=>{
  const history=performanceWindow();
  const frame={time:0,dt:150,ticks:2,sim:3,render:4,move:1,attack:.5,lookups:1,checks:0};
  history.push(frame);
  for(let i=1;i<=20;i++)history.push({...frame,time:1800+i*10,dt:10});
  const stats=history.read();
  assert.equal(stats.fps,100);
  assert.equal(stats.ticks,200);
  assert.equal(stats.peak,150);
  assert.equal(stats.p95,10);
  assert.equal(stats.lookups,100);
  assert.equal(stats.attack,.5);
  history.clear();
  assert.equal(history.read(),null);
});

test('profiling counts real steps and wall lookups without changing simulation or TAS state',()=>{
  const arena=Arena.forMap({map:Array.from({length:12},()=>Array(12).fill(0)),
    blue_spawns:[[650,550]],red_spawns:[[400,550]]});
  const game=arena.create({cycle:[[3,3,3,3,3]],delays:[0],followDistance:2.5});
  const copy=arena.checkpoint(game);
  const metrics={ticks:0,move:0,attack:0,lookups:0,checks:0};
  arena.setMetrics(metrics);
  for(let i=0;i<10;i++)arena.step(game);
  arena.setMetrics(null);
  for(let i=0;i<10;i++)arena.step(copy);
  assert.equal(metrics.ticks,10);
  assert.equal(metrics.lookups,1);
  assert.equal(metrics.checks,0);
  assert.ok(metrics.move>=0&&metrics.attack>=0);
  assert.deepEqual(arena.checkpoint(game),arena.checkpoint(copy));
});
