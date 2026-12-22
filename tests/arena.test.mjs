import test from 'node:test';
import assert from 'node:assert/strict';
import Arena from '../arena/simulation.js';
import maps from '../arena/maps.js';

const Smog=Arena.forMap(maps.Smog);

test('Smog uses its authored starts and pickups',()=>{
  const s=Smog.create();
  assert.equal(Smog.map.length,25);
  assert.ok(Smog.map.every(row=>row.length===39));
  assert.deepEqual([s.player.x,s.player.y,s.bots[0].x,s.bots[0].y],[150,2350,3750,150]);
  assert.equal(s.pickups.length,16);
  for(const [x,y] of [...maps.Smog.blue_spawns,...maps.Smog.red_spawns,...maps.Smog.power_up_spawns])
    assert.equal(Smog.map[Math.floor(y/100)][Math.floor(x/100)],0);
});

test('custom maps keep open edges solid and reject unusable starts',()=>{
  const custom=Arena.forMap({map:[[0,0,0],[1,1,1]]});
  const s=custom.create();
  assert.deepEqual([s.player.x,s.bots[0].x],[50,250]);
  for(let i=0;i<60;i++)custom.step(s,{x:-1,y:0});
  assert.ok(s.player.x>=27&&s.bots[0].x<=273);
  assert.throws(()=>Arena.forMap({map:[[0]]}),/separate/);
  assert.throws(()=>Arena.forMap({map:[[1]]}),/room/);
});

test('a tank can respawn when the opponent occupies its only marker',()=>{
  const arena=Arena.forMap({map:[[0,0,0]],ffa_spawns:[[150,50],[250,50]]});
  const s=arena.create();
  assert.equal(s.player.x,150);
  s.player.respawnTicks=1;
  s.bots[0].x=150;
  arena.step(s,{});
  assert.equal(s.player.respawnTicks,0);
  assert.equal(s.bots[0].respawnTicks,0);
  assert.notEqual(s.player.x,s.bots[0].x);
});

test('multiple opponents use distinct team starts and respect map capacity',()=>{
  const s=Smog.create({botCount:8});
  assert.deepEqual(s.bots.map(b=>[b.x,b.y]),maps.Smog.red_spawns);
  for(const botCount of [0,1.5,9])assert.throws(()=>Arena.create({botCount}),RangeError);
  const tiny=Arena.forMap({map:[[0,0,0]]});
  assert.equal(tiny.maxBots,2);
  assert.throws(()=>tiny.create({botCount:3}),RangeError);
  const tower=Arena.create({botCount:8,attackRhythm:10});
  for(let i=0;i<240;i++){
    tick(tower,1);
    const tanks=[tower.player,...tower.bots];
    for(const [j,tank] of tanks.entries()){
      for(const other of tanks.slice(j+1)){
        assert.ok(Math.abs(tank.x-other.x)>=54||Math.abs(tank.y-other.y)>=54);
      }
    }
  }
});

const openArena=Arena.forMap({map:Array.from({length:11},()=>Array(11).fill(0)),
  blue_spawns:[[550,550]],red_spawns:[[150,550],[950,550],[550,150]]});
function group(options={}){
  return openArena.create({botCount:3,followDistance:4,...options});
}
function advanceGroup(s,n){
  for(let i=0;i<n;i++)openArena.step(s,{x:0,y:0});
}
test('team sizes count bots separately from the player and respect map capacity',()=>{
  const s=Smog.create({role:'r',blueBots:8,redBots:7});
  assert.equal(s.player.team,'r');
  assert.equal(s.bots.length,15);
  for(const team of ['b','r']){
    const tanks=s.tanks.filter(t=>t.team===team);
    assert.equal(tanks.length,8);
    const starts=team==='b'?maps.Smog.blue_spawns:maps.Smog.red_spawns;
    assert.deepEqual(tanks.map(t=>[t.x,t.y]),starts);
  }
  assert.throws(()=>Arena.create({role:'spectate',blueBots:0,redBots:1}),/each team/i);
  assert.throws(()=>Arena.create({role:'r',blueBots:1,redBots:9}),RangeError);
  const small=Arena.forMap({map:[[0,0,0]]});
  assert.throws(()=>small.create({blueBots:1,redBots:2}),/fits/);
  assert.equal(small.create({role:'spectate',blueBots:1,redBots:2}).tanks.length,3);
});

test('red player rounds pass through allies, score for Red and revive Blue at its own start',()=>{
  const s=openArena.create({role:'r',redBots:1,blueBots:1,followDistance:4,attackRhythm:10,respawn:.5});
  const [enemy,ally]=s.bots;
  assert.equal(ally.target,enemy);
  assert.equal(enemy.target,s.player);
  s.shots.push({x:ally.x,y:ally.y,dx:1,dy:0,code:0,bounces:0,source:s.player});
  advanceGroup(s,1);
  assert.equal(ally.respawnTicks,0);
  assert.equal(s.shots.length,1);
  Object.assign(s.shots[0],{x:enemy.x,y:enemy.y});
  advanceGroup(s,1);
  assert.deepEqual(s.score,[0,1]);
  assert.equal(s.events.at(-1).team,'r');
  advanceGroup(s,60);
  assert.equal(enemy.shield,480);
  assert.equal(enemy.respawnTicks,0);
  assert.ok(enemy.x>500);
});

test('spectators have no tank or input and simultaneous sniper hits score on both teams',()=>{
  const s=openArena.create({role:'spectate',blueBots:1,redBots:1,followDistance:4,cycle:[[7]]});
  assert.equal(s.player,null);
  assert.equal(s.tanks.length,2);
  for(let i=0;i<60;i++)openArena.step(s,{x:1,y:1,fire:true});
  assert.equal(s.shots.length,0);
  assert.ok(s.bots.every(bot=>bot.lock.time===60&&bot.target.team!==bot.team));
  advanceGroup(s,60);
  assert.deepEqual(s.score,[1,1]);
  assert.ok(s.bots.every(bot=>bot.respawnTicks===600));
  advanceGroup(s,600);
  assert.ok(s.bots.every(bot=>bot.shield===480&&!bot.respawnTicks));
});

test('bots sidestep on the first sniper warmup tick in either team order',()=>{
  for(const index of [0,1]){
    const s=openArena.create({role:'spectate',blueBots:1,redBots:1,followDistance:4,cycle:[[7]]});
    const shooter=s.bots[index],target=s.bots[1-index];
    target.wait=200;
    advanceGroup(s,59);
    assert.equal(target.dodging,false);
    assert.equal(target.y,550);
    advanceGroup(s,1);
    assert.equal(shooter.lock.time,60);
    assert.equal(target.dodging,true);
    assert.ok(Math.abs(Math.abs(target.y-550)-2.05)<1e-6);
    advanceGroup(s,60);
    assert.equal(shooter.lock.beams.length,0);
    assert.deepEqual(s.score,[0,0]);
  }
});

test('a warmup replaces pursuit without granting a second movement step',()=>{
  const s=openArena.create({role:'spectate',blueBots:1,redBots:1,followDistance:4});
  const [shooter,target]=s.bots;
  target.traits={...target.traits,followDistance:1};
  shooter.wait=1;
  target.wait=200;
  const {x,y}=target;
  advanceGroup(s,1);
  assert.equal(target.dodging,true);
  assert.ok(Math.abs(target.x-x)<=2.05001&&Math.abs(target.y-y)<=2.05001);
  assert.notEqual(target.y,y);
});

test('a committed sniper holds aim through firing then dodges the remaining enemy charge',()=>{
  const s=openArena.create({role:'spectate',blueBots:1,redBots:2,followDistance:4,cycle:[[7]]});
  const [blue,left,right]=s.bots;
  blue.target=right;
  blue.wait=1;
  left.wait=31;
  right.wait=200;
  right.traits={...right.traits,dodge:false};
  advanceGroup(s,1);
  const original=blue.lock,aim={...original.beams[0].dir};
  advanceGroup(s,30);
  assert.equal(left.lock.time,60);
  assert.equal(blue.lock,original);
  assert.deepEqual(blue.lock.beams[0].dir,aim);
  assert.equal(blue.dodging,false);
  advanceGroup(s,30);
  assert.equal(blue.lock.time,0);
  assert.deepEqual([blue.x,blue.y],[550,550]);
  assert.equal(right.respawnTicks,600);
  advanceGroup(s,1);
  assert.equal(blue.dodging,true);
  assert.notEqual(blue.y,550);
  advanceGroup(s,29);
  assert.deepEqual(s.score,[1,0]);
});

test('sniper evasion respects disabled profiles, teammates and the beam endpoint',()=>{
  const grid=Array.from({length:9},()=>Array(14).fill(0));
  grid[4][8]=1;
  const arena=Arena.forMap({map:grid,blue_spawns:[[150,450],[350,450]],red_spawns:[[550,450],[1050,450]]});
  const s=arena.create({role:'spectate',blueBots:2,redBots:2,followDistance:4,cycle:[[7]]});
  const [shooter,target,ally,behind]=s.bots;
  shooter.wait=1;
  for(const bot of [target,ally,behind])bot.wait=200;
  target.traits={...target.traits,dodge:false};
  ally.traits={...ally.traits,followDistance:2};
  behind.traits={...behind.traits,followDistance:7};
  arena.step(s);
  assert.equal(shooter.lock.time,60);
  assert.ok(shooter.lock.beams[0].end.x<behind.x);
  for(const bot of [target,ally,behind])assert.equal(bot.dodging,false);
});

test('the fight continues while the player respawns and bots dodge only enemy fire',()=>{
  const s=openArena.create({role:'b',blueBots:1,redBots:1,attackRhythm:10,followDistance:4});
  const [ally,enemy]=s.bots;
  Object.assign(ally,{x:550,y:150});
  Object.assign(enemy,{x:950,y:150});
  const shot={x:750,y:150,dx:-1,dy:0,code:3,bounces:0,source:enemy};
  s.shots.push(shot,{...shot,x:s.player.x,y:s.player.y});
  advanceGroup(s,1);
  assert.equal(ally.dodging,true);
  assert.equal(enemy.dodging,false);
  assert.ok(s.player.respawnTicks);
  const wait=ally.wait;
  advanceGroup(s,2);
  assert.equal(enemy.target,ally);
  assert.equal(ally.wait,wait-2);
  assert.equal(s.player.respawnTicks,598);
});

test('dragging only cancels the selected bot charge and simultaneous beams score once',()=>{
  const s=group();
  advanceGroup(s,60);
  assert.ok(s.bots.every(b=>b.lock.time===60));
  const [first,second,third]=s.bots;
  assert.equal(openArena.placeBot(s,first,second),false);
  assert.ok(openArena.placeBot(s,{x:900,y:700},second));
  assert.equal(second.lock,null);
  assert.equal(first.lock.time,60);
  assert.equal(third.lock.time,60);
  advanceGroup(s,60);
  assert.deepEqual(s.score,[0,1]);
  assert.equal(s.player.respawnTicks,600);
});

test('each bot owns its five-shot allowance and ignores teammates',()=>{
  const s=group({cycle:[[0,0,0,0,0]],attackRhythm:.1});
  advanceGroup(s,24);
  for(const bot of s.bots)assert.equal(s.shots.filter(shot=>shot.source===bot).length,5);
  const [a,b]=s.bots;
  Object.assign(s.shots.find(shot=>shot.source===a),{x:b.x,y:b.y});
  advanceGroup(s,1);
  assert.equal(b.respawnTicks,0);
});

test('two bots can die together while a third keeps moving and shooting',()=>{
  const s=group({respawn:1,protection:2,cycle:[[0]]});
  const [a,b,c]=s.bots;
  const hit=bot=>({source:s.player,x:bot.x,y:bot.y,dx:1,dy:0,code:0,bounces:0});
  s.shots.push(hit(a),hit(b));
  c.y=50;
  advanceGroup(s,1);
  assert.deepEqual(s.score,[2,0]);
  assert.deepEqual(s.bots.map(bot=>bot.respawnTicks),[120,120,0]);
  advanceGroup(s,60);
  assert.ok(c.y>100);
  assert.ok(s.shots.some(shot=>shot.source===c));
  advanceGroup(s,60);
  assert.deepEqual(s.bots.map(bot=>bot.shield),[240,240,0]);
  s.shots.push(hit(b));
  advanceGroup(s,1);
  assert.deepEqual(s.score,[2,0]);
});

test('bots sidestep regular and rapid rounds at movement speed, then resume pursuit',()=>{
  for(const rapid of [false,true]){
    const s=group({attackRhythm:10}),bot=s.bots[1];
    if(rapid)s.ammo=12;
    openArena.step(s,{x:0,y:0,aimAngle:0,fire:true});
    assert.equal(bot.dodging,true);
    assert.ok(Math.abs(bot.y-550)>0&&Math.abs(bot.y-550)<=2.05001);
    assert.ok(Math.abs(s.shots[0].x-570-(rapid?725:425)/120)<1e-6);
    let sidestepped=false;
    for(let i=0;i<130;i++){
      const {x,y}=bot;
      advanceGroup(s,1);
      assert.ok(Math.abs(bot.x-x)<=2.05001&&Math.abs(bot.y-y)<=2.05001);
      if(Math.abs(bot.y-550)>32.5)sidestepped=true;
    }
    assert.ok(sidestepped);
    assert.equal(bot.dodging,false);
    assert.deepEqual(s.score,[0,0]);
    assert.ok(Math.abs(Math.hypot(bot.x-550,bot.y-550)-400)<.01);
  }
});

test('bots anticipate a ricochet and avoid the teammate blocking one escape',()=>{
  const s=group({attackRhythm:10});
  const [,target,other]=s.bots;
  Object.assign(other,{x:950,y:495});
  const shot={x:1040,y:550,dx:1,dy:0,code:3,bounces:0,source:s.player};
  s.shots.push(shot);
  advanceGroup(s,1);
  assert.equal(shot.bounces,0);
  assert.ok(Math.abs(shot.x-1040-725/120)<1e-6);
  assert.equal(target.dodging,true);
  assert.ok(target.y>550);
  advanceGroup(s,40);
  assert.equal(shot.bounces,1);
  assert.deepEqual(s.score,[0,0]);
});

test('a shot on the tick a sniper would start charging triggers a continuous dodge first',()=>{
  const s=lane({followDistance:5.5}),bot=s.bots[0];
  tick(s,59);
  tick(s,1,{fire:true,aimAngle:0});
  assert.equal(bot.lock,null);
  assert.equal(bot.weaponIndex,0);
  assert.equal(bot.dodging,true);
  assert.notEqual(bot.y,450);
  tick(s,15);
  assert.ok(Math.abs(bot.y-450)>32.5);
  tick(s,1);
  assert.equal(bot.lock.time,60);
});

test('an incoming shot cannot interrupt a committed sniper, even on its firing tick',()=>{
  const s=lane({followDistance:5.5}),bot=s.bots[0];
  tick(s,60);
  const lock=bot.lock;
  const aim={...lock.beams[0].dir};
  tick(s,1,{fire:true,aimAngle:0});
  tick(s,58,{y:1});
  assert.equal(bot.lock,lock);
  assert.equal(lock.time,1);
  assert.deepEqual(lock.beams[0].dir,aim);
  tick(s,1);
  assert.equal(lock.time,0);
  assert.equal(bot.dodging,false);
  assert.deepEqual([bot.x,bot.y],[2350,450]);
  assert.equal(bot.wait,60);
  tick(s,1);
  assert.equal(bot.dodging,true);
  assert.notEqual(bot.y,450);
});

test('a distant ricochet is detected before the first movement of a new shot',()=>{
  const s=group({attackRhythm:10});
  // Shoot left, away from the right-hand bot. The return crosses its lane.
  Object.assign(s.bots[0],{x:150,y:350});
  openArena.step(s,{x:0,y:0,aimAngle:Math.PI,fire:true});
  assert.equal(s.shots[0].bounces,0);
  assert.equal(s.bots[1].dodging,true);
  assert.notEqual(s.bots[1].y,550);
});

test('dodging leaves safe lanes, spawn protection and disabled bots alone',()=>{
  for(const reason of ['miss','shield','disabled']){
    const s=group({dodge:reason!=='disabled'}),bot=s.bots[1];
    if(reason==='shield')bot.shield=120;
    s.shots.push({x:810,y:reason==='miss'?590:550,dx:1,dy:0,code:3,bounces:0,source:s.player});
    advanceGroup(s,10);
    assert.equal(bot.dodging,false);
    assert.deepEqual([bot.x,bot.y],[950,550]);
  }
});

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
  Object.assign(s.bots[0],{x:2350,y:450});
  return s;
}

test('Tower is the default with cover, spawns and rapid pickups',()=>{
  const s=Arena.create();
  assert.equal(Arena.map.length,10);
  assert.ok(Arena.map.every(r=>r.length===25));
  assert.deepEqual([s.player.x,s.player.y,s.bots[0].x,s.bots[0].y],[150,250,2350,250]);
  assert.equal(s.pickups.length,12);
  tick(s,60);
  assert.equal(s.bots[0].lock,null); // The starting lane is obstructed.
  tick(s,60,{x:1});
  assert.equal(s.player.respawnTicks,0);
  assert.equal(s.bots[0].respawnTicks,0);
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
  assert.equal(s.bots[0].lock.time,60);
  // Half the window was motionless, so the prediction adds another 61.5 units.
  const origin=s.bots[0].lock.origin;
  assert.ok(Math.abs(s.bots[0].lock.beams[0].dir.y/s.bots[0].lock.beams[0].dir.x-(573-origin.y)/(1800-origin.x))<1e-6);
  tick(s,60);
  assert.deepEqual([s.bots[0].x,s.bots[0].y],[origin.x,origin.y]);
  assert.equal(s.bots[0].lock.beams.length,0); // No last-second retarget after a dodge.
  assert.equal(s.player.respawnTicks,0);
  assert.equal(s.bots[0].respawnTicks,0);
  assert.equal(s.bots[0].wait,60);
  tick(s,59);
  assert.equal(s.bots[0].wait,1);
  tick(s,1);
  assert.equal(s.shots[0].code,0);
  tick(s,60);
  assert.equal(s.shots[1].code,3);
  tick(s,60);
  assert.equal(s.bots[0].lock.time,60);
  assert.ok(s.bots[0].x<2350);
});

test('stationary player dies, waits five seconds and gets four seconds of protection',()=>{
  const s=lane();
  tick(s,120);
  assert.ok(s.player.respawnTicks>0);
  tick(s,599);
  assert.equal(s.player.respawnTicks,1);
  tick(s,1);
  assert.equal(s.player.respawnTicks,0);
  assert.equal(s.bots[0].respawnTicks,0);
  assert.equal(s.player.y,750);
  assert.equal(s.player.shield,480);
  Object.assign(s.player,{x:1800,y:450});
  tick(s,479);
  assert.equal(s.player.shield,1);
  assert.deepEqual(s.score,[0,1]);
  tick(s,1);
  assert.equal(s.player.shield,0);
});

test('regular rounds travel at 425 units per second and hit a non-evading bot',()=>{
  const s=lane({respawn:1,protection:2,dodge:false});
  tick(s,1,{fire:true});
  tick(s,59);
  tick(s,60,{y:1});
  assert.ok(Math.abs(s.shots[0].x-2245)<1e-6);
  tick(s,30);
  assert.ok(s.bots[0].respawnTicks>0);
  assert.deepEqual(s.score,[1,0]);
  tick(s,s.bots[0].respawnTicks);
  assert.equal(s.bots[0].shield,240);
  assert.equal(s.bots[0].y,750);
});

test('short rhythm preserves sniper timing, rapid and regular shots lead a moving player',()=>{
  const s=lane({attackRhythm:0.25});
  tick(s,30);
  assert.equal(s.bots[0].lock.time,60);
  tick(s,60,{y:1});
  assert.equal(s.bots[0].wait,60);
  for(const [index,speed] of [[1,425],[2,725]]){
    const g=lane();
    g.bots[0].weaponIndex=index;
    g.player.x=2160;
    tick(g,60,{y:1});
    const shot=g.shots[0];
    assert.ok(shot.dy>0);
    const {x,y}=shot;
    tick(g,1,{y:1});
    assert.ok(Math.abs(Math.hypot(shot.x-x,shot.y-y)-speed/120)<1e-6);
    tick(g,120,{y:1});
    assert.ok(g.player.respawnTicks>0);
  }
});

test('a blocked regular shot banks around cover on the supplied map',()=>{
  const s=Arena.create({attackRhythm:6,followDistance:4});
  Object.assign(s.player,{x:1950,y:250});
  s.bots[0].weaponIndex=1;
  tick(s,800);
  assert.equal(s.shots[0].bounces,1);
  tick(s,120);
  assert.ok(s.player.respawnTicks>0);
});

test('bot routes around walls, holds at five blocks and resumes after the player moves',()=>{
  const s=Arena.create({attackRhythm:10});
  const distance=()=>Math.hypot(s.player.x-s.bots[0].x,s.player.y-s.bots[0].y);
  for(let i=0;i<960;i++){
    tick(s,1);
    assert.ok(distance()>=500-1e-6);
    for(const x of [-26.999,26.999])for(const y of [-26.999,26.999]){
      assert.equal(Arena.map[Math.floor((s.bots[0].y+y)/100)][Math.floor((s.bots[0].x+x)/100)],0);
    }
  }
  assert.ok(distance()<500.001);
  const {x,y}=s.bots[0];
  tick(s,30,{x:1});
  assert.ok(s.bots[0].x>x);
  assert.ok(Math.abs(distance()-500)<0.01);
  tick(s,160,{y:1});
  assert.notDeepEqual([s.bots[0].x,s.bots[0].y],[x,y]);
});

test('dragging cancels a charge, keeps the last valid spot and starts a fresh route',()=>{
  const s=Arena.create();
  Object.assign(s.bots[0],{x:150,y:750});
  tick(s,60);
  assert.equal(s.bots[0].lock.time,60);
  assert.ok(Arena.placeBot(s,{x:550,y:250}));
  assert.equal(s.bots[0].lock,null);
  assert.equal(s.bots[0].weaponIndex,0);
  for(const p of [s.player,{x:350,y:250},{x:-100,y:450}]){
    assert.equal(Arena.placeBot(s,p),false);
  }
  assert.deepEqual([s.bots[0].x,s.bots[0].y],[550,250]);
  tick(s,20);
  assert.ok(s.bots[0].x>550);
  assert.ok(Arena.placeBot(s,{x:2350,y:750}));
  tick(s,30);
  assert.notDeepEqual([s.bots[0].x,s.bots[0].y],[2350,750]);
});


test('both teams get one bounce for regular and rapid rounds',()=>{
  for(const code of [0,3])for(const side of ['player','bot']){
    const s=Arena.create();
    const shot={x:150,y:107,dx:0,dy:-1,code,source:side==='bot'?s.bots[0]:s.player,bounces:0};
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
  assert.equal(s.bots[0].lock.beams.length,1);
  tick(s,59,{y:1});
  assert.equal(s.shots.length,0);
  tick(s,1,{y:1});
  assert.deepEqual(s.shots.map(b=>b.code),[0,3]);
  tick(s,60);
  assert.ok(Math.abs(Math.hypot(s.player.x-s.bots[0].x,s.player.y-s.bots[0].y)-400)<0.001);
  assert.equal(s.bots[0].weaponIndex,1);
  assert.equal(s.shots.length,2);
  s.shots.length=0;
  tick(s,1);
  const fan=s.shots.slice();
  assert.equal(fan.length,5);
  assert.ok(fan.every(b=>b.code===0));
  assert.equal(new Set(fan.map(b=>b.dy)).size,5);
  tick(s,60);
  assert.equal(s.bots[0].weaponIndex,2);
  s.shots.pop();
  tick(s,1);
  assert.equal(s.shots.at(-1).code,3);
  assert.equal(s.bots[0].weaponIndex,0);
});

test('five simultaneous sniper hits only score once',()=>{
  const s=lane({cycle:[[7,7,7,7,7]],followDistance:5.5});
  tick(s,60);
  assert.equal(s.bots[0].lock.beams.length,5);
  assert.equal(s.bots[0].x,2350);
  tick(s,60);
  assert.deepEqual(s.score,[0,1]);
});

test('five active rounds per tank, including ricochets, with no ammo loss at capacity',()=>{
  const s=lane({attackRhythm:0.1,cycle:[[3]]});
  s.ammo=12;
  for(const source of [s.player,s.bots[0]]){
    for(let i=0;i<5;i++)s.shots.push({x:150,y:450,dx:1,dy:0,code:0,source,bounces:1});
  }
  tick(s,12,{fire:true});
  assert.equal(s.ammo,12);
  assert.equal(s.shots.length,10);
  s.shots.shift();
  tick(s,1,{fire:true});
  assert.equal(s.ammo,11);
  assert.equal(s.shots.filter(b=>b.source===s.player).length,5);
  assert.equal(s.shots.filter(b=>b.source===s.bots[0]).length,5);
  s.shots.splice(s.shots.findIndex(b=>b.source===s.bots[0]),1);
  tick(s,1);
  assert.equal(s.shots.at(-1).source,s.bots[0]);
  assert.equal(s.shots.length,10);
  assert.throws(()=>Arena.create({cycle:[[0,0,0,7,3,3]]}),RangeError);
});

test('retreat slides along the edge until the configured distance is restored',()=>{
  const s=lane({attackRhythm:10});
  s.player.x=2100;
  for(let i=0;i<300;i++){
    tick(s,1);
    assert.ok(s.bots[0].x<=2373&&s.bots[0].y>=127&&s.bots[0].y<=873);
  }
  assert.ok(Math.abs(Math.hypot(s.bots[0].x-s.player.x,s.bots[0].y-s.player.y)-500)<0.001);
});

test('fully blocked volleys hold fire and resume when the lane opens',()=>{
  const s=Arena.create({followDistance:22,cycle:[[7,0,3],[0],[3],[7]]});
  tick(s,240);
  assert.equal(s.bots[0].lock,null);
  assert.equal(s.shots.length,0);
  Object.assign(s.player,{x:1800,y:450});
  Object.assign(s.bots[0],{x:2350,y:450});
  s.timers.followDistance=5.5;
  tick(s,60);
  assert.equal(s.bots[0].lock.time,60);
});

test('mixed attacks skip blocked lasers and validate every banked round independently',()=>{
  const s=Arena.create({followDistance:4,cycle:[[7,0,0,3,3]]});
  s.player.x=1950;
  tick(s,60);
  assert.equal(s.bots[0].lock,null);
  assert.deepEqual(s.shots.map(b=>b.code),[0,0,3,3]);
  for(const shot of s.shots){
    const trial=Arena.create({followDistance:4,attackRhythm:10});
    trial.player.x=s.player.x;
    trial.shots=[{...shot,source:trial.bots[0]}];
    tick(trial,300);
    assert.equal(trial.shots.length,0);
    assert.ok(trial.player.respawnTicks>0);
  }
});

test('no shots into prolonged spawn protection',()=>{
  const s=lane({cycle:[[7,0,3]]});
  s.player.shield=1200;
  tick(s,60);
  assert.equal(s.bots[0].lock,null);
  assert.equal(s.shots.length,0);
});

test('blocked sniper circles, reverses at the boundary and locks only after clearing cover',()=>{
  const s=Arena.create({cycle:[[7]],followDistance:4});
  Object.assign(s.player,{x:550,y:250});
  Object.assign(s.bots[0],{x:150,y:250});
  tick(s,60);
  assert.equal(s.bots[0].lock,null);
  assert.equal(s.bots[0].orbit,true);
  tick(s,60);
  assert.ok(s.bots[0].y<150);
  for(let i=0;i<360&&!s.bots[0].lock;i++){
    tick(s,1);
    assert.ok(s.bots[0].y>=127);
    assert.ok(Math.abs(Math.hypot(s.bots[0].x-550,s.bots[0].y-250)-400)<0.01);
    assert.equal(s.shots.length,0);
  }
  assert.equal(s.bots[0].turn,-1);
  assert.equal(s.bots[0].orbit,false);
  assert.equal(s.bots[0].lock.time,60);
  tick(s,60);
  assert.ok(s.player.respawnTicks>0);
});
