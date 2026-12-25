import test from 'node:test';
import assert from 'node:assert/strict';
import Arena from '../arena/simulation.js';
import search from '../arena/escape-search.js';
import pressure from '../arena/position-pressure.js';

const start={x:8,y:8,shield:0};
function comparison(position,counter,ready=0){
  // Two equal exits. The left one is covered from allied fire and
  // offers a return angle. On the right only our ally has a shot.
  const weapon={code:3,ready:0,locked:0,warmup:0,limit:500};
  const ally={...weapon,point:{x:15,y:12,shield:0}};
  const tactics=pressure({start,position,counter,charge:60,speeds:{3:725},
    opponent:{...weapon,ready},allies:[ally],zone:p=>Math.sign(p.x-8),
    access:(p,q)=>(p===ally.point?q.x>8:p.x<8)?{length:100,ticks:10,coverage:1}:null});
  const model=search.model({start,tactics,step:1,velocity:[0,0],reaction:0,horizon:2,
    width:16,height:16,half:0,move(){},forecast:b=>b});
  const measure=[0,0,1],base=model.assess([],2,measure);
  function block(mask){
    const left=model.assess([[,,[{lo:0,hi:4,mask}]]],2,measure);
    assert.equal(left.area[2],15);
    assert.equal(left.samples[2].exits,1);
    return model.reduction(base,left,2);
  }
  assert.equal(base.samples[2].exits,2);
  return [block(3n),block(24n)];
}
test('equal-area shots favour sealing the sheltered exit and leaving the exposed exit open',()=>{
  const [shelter,open]=comparison(1,0);
  assert.ok(shelter>open);
});
test('return fire changes equal-area choices only when the weapon can be used',()=>{
  const [armed,open]=comparison(0,1);
  assert.ok(armed>open);
  assert.deepEqual(comparison(0,1,3),[.4,.4]);
  assert.deepEqual(comparison(0,0),[.4,.4]);
});
test('Tower separates disconnected equal memberships and validates return routes',()=>{
  const {zone,region,access}=Arena.navigation;
  const p={x:200,y:225},q={x:225,y:250};
  assert.equal(zone(p),zone(q));
  assert.notEqual(region(p),region(q));
  const target={x:1950,y:550},bank={x:350,y:150};
  const route=access(bank,target,3,2400);
  assert.equal(route.bank,true);
  assert.ok(route.ticks>0);
  assert.equal(access(bank,target,3,route.length-1),undefined);
  assert.equal(access(bank,target,7,2400),undefined);
  assert.equal(access({x:450,y:150},target,3,2400),undefined);
  assert.equal(access({x:550,y:150},target,3,2400).bank,false);
});
test('a Tower return angle changes the opening to an exit prefire with a projected follow-up',()=>{
  function opening(counterValue){
    const s=Arena.create({coordination:{r:'advanced'},followDistance:Math.hypot(600,100)/100,
      cycle:[[3]],delays:[0],attackRhythm:.1,planner:{humanMs:0,positionValue:50,counterValue}});
    Object.assign(s.player,{x:1950,y:350});
    Object.assign(s.bots[0],{x:1350,y:450,wait:1});
    const stats={ticks:0,attack:0,move:0,lookups:0,checks:0};
    Arena.setMetrics(stats);
    try{Arena.step(s)}finally{Arena.setMetrics(null)}
    assert.equal(s.shots.length,1);
    return {shot:s.shots[0],forecast:stats.tempo};
  }
  const normal=opening(0),aware=opening(60);
  assert.notEqual(aware.shot.dy,normal.shot.dy);
  assert.equal(aware.shot.impact.bank,false);
  assert.match(aware.forecast,/in 12 ticks · exit prefire/);
});
test('a sniper can hold for a dangerous return shot, but respects reload, protection and spent slots',()=>{
  const arena=Arena.forMap({map:Array.from({length:10},()=>Array(12).fill(0)),
    blue_spawns:[[550,450]],red_spawns:[[350,450]]});
  function charge({counterValue=100,reload=0,shield=0,occupied=false}={}){
    const s=arena.create({coordination:{r:'advanced'},followDistance:2,cycle:[[7]],
      attackRhythm:0,planner:{humanMs:500,counterValue}});
    s.reload=reload;
    s.bots[0].shield=shield;
    if(occupied)for(let i=0;i<5;i++)
      s.shots.push({source:s.player,x:550,y:300,dx:1,dy:0,code:0,bounces:0});
    arena.step(s);
    return s.bots[0].lock?.time;
  }
  assert.equal(charge(),undefined);
  assert.equal(charge({counterValue:0}),60);
  assert.equal(charge({reload:61}),60);
  assert.equal(charge({shield:61}),60);
  assert.equal(charge({occupied:true}),60);
});
