import test from 'node:test';
import assert from 'node:assert/strict';
import Arena from '../arena/simulation.js';

function tick(s,n,input={}){
  for(let i=0;i<n;i++)Arena.step(s,{x:0,y:0,...input});
}

test('movement matches the replay rate independently on both axes',()=>{
  for(const y of [0,1]){
    const s=Arena.create();
    s.player.x=550;
    s.player.y=150;
    tick(s,60,{x:1,y});
    assert.ok(Math.abs(s.player.x-673)<1e-6);
    assert.ok(Math.abs(s.player.y-(150+123*y))<1e-6);
  }
});

function lane(options){
  const s=Arena.create(options);
  Object.assign(s.player,{x:1800,y:450});
  Object.assign(s.bot,{x:2350,y:450});
  return s;
}

test('supplied map, cover, spawns and rapid pickups',()=>{
  const s=Arena.create();
  assert.equal(Arena.map.length,10);
  assert.ok(Arena.map.every(r=>r.length===25));
  assert.deepEqual([s.player.x,s.player.y,s.bot.x,s.bot.y],[150,250,2350,250]);
  assert.equal(s.pickups.length,12);
  tick(s,60);
  assert.equal(s.lock,null); // The starting lane is obstructed.
  tick(s,60,{x:1});
  assert.equal(s.dead,null);
  assert.ok(s.player.x<=273);
  assert.equal(s.ammo,12);
  tick(s,1,{fire:true});
  assert.equal(s.shots[0].code,3);
  assert.equal(s.ammo,11);
});

test('sniper predicts during observation then holds the line through charge',()=>{
  const s=lane();
  tick(s,30,{y:1});
  tick(s,30);
  assert.equal(s.lock.time,60);
  // Half the window was motionless, so the prediction adds another 61.5 units.
  const origin=s.lock.origin;
  assert.ok(Math.abs(s.lock.beams[0].dir.y/s.lock.beams[0].dir.x-(573-origin.y)/(1800-origin.x))<1e-6);
  tick(s,60);
  assert.deepEqual([s.bot.x,s.bot.y],[origin.x,origin.y]);
  assert.equal(s.lock.beams.length,0); // No last-second retarget after a dodge.
  assert.equal(s.dead,null);
  assert.equal(s.wait,60);
  tick(s,59);
  assert.equal(s.wait,1);
  tick(s,1);
  assert.equal(s.shots[0].code,0);
  tick(s,60);
  assert.equal(s.shots[1].code,3);
  tick(s,60);
  assert.equal(s.lock.time,60);
  assert.ok(s.bot.x<2350);
});

test('stationary player dies, waits five seconds and gets four seconds of protection',()=>{
  const s=lane();
  tick(s,120);
  assert.equal(s.dead,s.player);
  tick(s,599);
  assert.equal(s.wait,1);
  tick(s,1);
  assert.equal(s.dead,null);
  assert.equal(s.player.y,750);
  assert.equal(s.shield,480);
  Object.assign(s.player,{x:1800,y:450});
  tick(s,479);
  assert.equal(s.shield,1);
  assert.deepEqual(s.score,[0,1]);
  tick(s,1);
  assert.equal(s.shield,0);
});

test('regular rounds travel at 425 units per second and kill the bot after a dodge',()=>{
  const s=lane({respawn:1,protection:2});
  tick(s,1,{fire:true});
  tick(s,59);
  tick(s,60,{y:1});
  assert.ok(Math.abs(s.shots[0].x-2245)<1e-6);
  tick(s,30);
  assert.equal(s.dead,s.bot);
  assert.deepEqual(s.score,[1,0]);
  tick(s,s.wait);
  assert.equal(s.protectedTank,s.bot);
  assert.equal(s.shield,240);
  assert.equal(s.bot.y,750);
});

test('short rhythm preserves sniper timing, rapid and regular shots lead a moving player',()=>{
  const s=lane({attackRhythm:0.25});
  tick(s,30);
  assert.equal(s.lock.time,60);
  tick(s,60,{y:1});
  assert.equal(s.wait,60);
  for(const [index,speed] of [[1,425],[2,725]]){
    const g=lane();
    g.weaponIndex=index;
    g.player.x=2160;
    tick(g,60,{y:1});
    const shot=g.shots[0];
    assert.ok(shot.dy>0);
    const {x,y}=shot;
    tick(g,1,{y:1});
    assert.ok(Math.abs(Math.hypot(shot.x-x,shot.y-y)-speed/120)<1e-6);
    tick(g,120,{y:1});
    assert.equal(g.dead,g.player);
  }
});

test('a blocked regular shot banks around cover on the supplied map',()=>{
  const s=Arena.create({attackRhythm:6,followDistance:4});
  Object.assign(s.player,{x:1950,y:250});
  s.weaponIndex=1;
  tick(s,800);
  assert.equal(s.shots[0].bounces,1);
  tick(s,120);
  assert.equal(s.dead,s.player);
});

test('bot routes around walls, holds at five blocks and resumes after the player moves',()=>{
  const s=Arena.create({attackRhythm:10});
  const distance=()=>Math.hypot(s.player.x-s.bot.x,s.player.y-s.bot.y);
  for(let i=0;i<960;i++){
    tick(s,1);
    assert.ok(distance()>=500-1e-6);
    for(const x of [-26.999,26.999])for(const y of [-26.999,26.999]){
      assert.equal(Arena.map[Math.floor((s.bot.y+y)/100)][Math.floor((s.bot.x+x)/100)],0);
    }
  }
  assert.ok(distance()<500.001);
  const {x,y}=s.bot;
  tick(s,30,{x:1});
  assert.ok(s.bot.x>x);
  assert.ok(Math.abs(distance()-500)<0.01);
  tick(s,160,{y:1});
  assert.notDeepEqual([s.bot.x,s.bot.y],[x,y]);
});

test('dragging cancels a charge, keeps the last valid spot and starts a fresh route',()=>{
  const s=Arena.create();
  Object.assign(s.bot,{x:150,y:750});
  tick(s,60);
  assert.equal(s.lock.time,60);
  assert.ok(Arena.placeBot(s,{x:550,y:250}));
  assert.equal(s.lock,null);
  assert.equal(s.weaponIndex,0);
  for(const p of [s.player,{x:350,y:250},{x:-100,y:450}]){
    assert.equal(Arena.placeBot(s,p),false);
  }
  assert.deepEqual([s.bot.x,s.bot.y],[550,250]);
  tick(s,20);
  assert.ok(s.bot.x>550);
  assert.ok(Arena.placeBot(s,{x:2350,y:750}));
  tick(s,30);
  assert.notDeepEqual([s.bot.x,s.bot.y],[2350,750]);
});


test('both teams get one bounce for regular and rapid rounds',()=>{
  for(const code of [0,3])for(const side of ['player','bot']){
    const s=Arena.create();
    const shot={x:150,y:107,dx:0,dy:-1,code,source:s[side],bounces:0};
    s.shots.push(shot);
    tick(s,1);
    assert.equal(shot.bounces,1);
    assert.equal(s.shots.length,1);
    shot.y=893;
    tick(s,1);
    assert.equal(s.shots.length,0);
  }
});

test('custom distance and mixed volleys respect warmup, spread and cycle order',()=>{
  const s=lane({followDistance:4,cycle:[[7,0,3],[0,0,0,0,0],[3]]});
  tick(s,60);
  assert.equal(s.lock.beams.length,1);
  tick(s,59,{y:1});
  assert.equal(s.shots.length,0);
  tick(s,1,{y:1});
  assert.deepEqual(s.shots.map(b=>b.code),[0,3]);
  tick(s,60);
  assert.ok(Math.abs(Math.hypot(s.player.x-s.bot.x,s.player.y-s.bot.y)-400)<0.001);
  assert.equal(s.weaponIndex,1);
  assert.equal(s.shots.length,2);
  s.shots.length=0;
  tick(s,1);
  const fan=s.shots.slice();
  assert.equal(fan.length,5);
  assert.ok(fan.every(b=>b.code===0));
  assert.equal(new Set(fan.map(b=>b.dy)).size,5);
  tick(s,60);
  assert.equal(s.weaponIndex,2);
  s.shots.pop();
  tick(s,1);
  assert.equal(s.shots.at(-1).code,3);
  assert.equal(s.weaponIndex,0);
});

test('five simultaneous sniper hits only score once',()=>{
  const s=lane({cycle:[[7,7,7,7,7]],followDistance:5.5});
  tick(s,60);
  assert.equal(s.lock.beams.length,5);
  assert.equal(s.bot.x,2350);
  tick(s,60);
  assert.deepEqual(s.score,[0,1]);
});

test('five active rounds per tank, including ricochets, with no ammo loss at capacity',()=>{
  const s=lane({attackRhythm:0.1,cycle:[[3]]});
  s.ammo=12;
  for(const source of [s.player,s.bot]){
    for(let i=0;i<5;i++)s.shots.push({x:150,y:450,dx:1,dy:0,code:0,source,bounces:1});
  }
  tick(s,12,{fire:true});
  assert.equal(s.ammo,12);
  assert.equal(s.shots.length,10);
  s.shots.shift();
  tick(s,1,{fire:true});
  assert.equal(s.ammo,11);
  assert.equal(s.shots.filter(b=>b.source===s.player).length,5);
  assert.equal(s.shots.filter(b=>b.source===s.bot).length,5);
  s.shots.splice(s.shots.findIndex(b=>b.source===s.bot),1);
  tick(s,1);
  assert.equal(s.shots.at(-1).source,s.bot);
  assert.equal(s.shots.length,10);
  assert.throws(()=>Arena.create({cycle:[[0,0,0,7,3,3]]}),RangeError);
});

test('retreat slides along the edge until the configured distance is restored',()=>{
  const s=lane({attackRhythm:10});
  s.player.x=2100;
  for(let i=0;i<300;i++){
    tick(s,1);
    assert.ok(s.bot.x<=2373&&s.bot.y>=127&&s.bot.y<=873);
  }
  assert.ok(Math.abs(Math.hypot(s.bot.x-s.player.x,s.bot.y-s.player.y)-500)<0.001);
});

test('fully blocked volleys hold fire and resume when the lane opens',()=>{
  const s=Arena.create({followDistance:22,cycle:[[7,0,3],[0],[3],[7]]});
  tick(s,240);
  assert.equal(s.lock,null);
  assert.equal(s.shots.length,0);
  Object.assign(s.player,{x:1800,y:450});
  Object.assign(s.bot,{x:2350,y:450});
  s.timers.followDistance=5.5;
  tick(s,60);
  assert.equal(s.lock.time,60);
});

test('mixed attacks skip blocked lasers and validate every banked round independently',()=>{
  const s=Arena.create({followDistance:4,cycle:[[7,0,0,3,3]]});
  s.player.x=1950;
  tick(s,60);
  assert.equal(s.lock,null);
  assert.deepEqual(s.shots.map(b=>b.code),[0,0,3,3]);
  for(const shot of s.shots){
    const trial=Arena.create({followDistance:4,attackRhythm:10});
    trial.player.x=s.player.x;
    trial.shots=[{...shot,source:trial.bot}];
    tick(trial,300);
    assert.equal(trial.shots.length,0);
    assert.equal(trial.dead,trial.player);
  }
});

test('no shots into prolonged spawn protection',()=>{
  const s=lane({cycle:[[7,0,3]]});
  s.shield=1200;
  s.protectedTank=s.player;
  tick(s,60);
  assert.equal(s.lock,null);
  assert.equal(s.shots.length,0);
});

test('blocked sniper circles, reverses at the boundary and locks only after clearing cover',()=>{
  const s=Arena.create({cycle:[[7]],followDistance:4});
  Object.assign(s.player,{x:550,y:250});
  Object.assign(s.bot,{x:150,y:250});
  tick(s,60);
  assert.equal(s.lock,null);
  assert.equal(s.orbit,true);
  tick(s,60);
  assert.ok(s.bot.y<150);
  for(let i=0;i<360&&!s.lock;i++){
    tick(s,1);
    assert.ok(s.bot.y>=127);
    assert.ok(Math.abs(Math.hypot(s.bot.x-550,s.bot.y-250)-400)<0.01);
    assert.equal(s.shots.length,0);
  }
  assert.equal(s.turn,-1);
  assert.equal(s.orbit,false);
  assert.equal(s.lock.time,60);
  tick(s,60);
  assert.equal(s.dead,s.player);
});
