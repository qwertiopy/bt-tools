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
  assert.equal(new Set(tower.tanks.map(t=>t.x+','+t.y)).size,9);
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

test('players can drive through a charging opponent and drag bots onto their tank',()=>{
  const s=openArena.create({followDistance:1,cycle:[[7]],delays:[0]});
  const bot=s.bots[0];
  bot.x=450;
  advanceGroup(s,1);
  assert.equal(bot.lock.time,60);
  for(let i=0;i<55;i++)openArena.step(s,{x:-1,y:0});
  assert.ok(s.player.x<bot.x);
  assert.ok(openArena.placeBot(s,s.player));
  assert.equal(bot.x,s.player.x);
  bot.orbit=true;
  advanceGroup(s,1);
  assert.ok(Number.isFinite(bot.x)&&Number.isFinite(bot.y));
});

test('one round penetrates stacked enemies, a shield and another enemy before bouncing',()=>{
  for(const code of [0,3]){
    const s=group({botCount:4,attackRhythm:10,dodge:false});
    s.bots.forEach((bot,i)=>Object.assign(bot,{x:[700,700,700,850][i],y:550}));
    s.bots[0].shield=300;
    const shot={source:s.player,x:670,y:550,dx:1,dy:0,code,bounces:0};
    s.shots.push(shot);
    advanceGroup(s,1);
    assert.deepEqual(s.score,[2,0]);
    assert.equal(s.shots[0],shot);
    advanceGroup(s,125);
    assert.equal(shot.bounces,1);
    assert.equal(s.shots[0],shot);
    assert.deepEqual(s.bots.map(b=>b.deaths),[0,1,1,1]);
    assert.deepEqual(s.score,[3,0]);
  }
});

test('a dead shooter can score on a ricochet and gets credit for the trade',()=>{
  for(const code of [0,3]){
    const s=openArena.create({attackRhythm:10,dodge:false,followDistance:4});
    const bot=s.bots[0],deaths=[];
    s.onDeath=(victim,killer)=>deaths.push([victim.name,killer.name]);
    const round={source:bot,x:100,y:550,dx:-1,dy:0,code,bounces:0};
    const lethal={source:s.player,x:155,y:550,dx:-1,dy:0,code:0,bounces:0};
    s.shots.push(round,lethal);
    advanceGroup(s,1);
    assert.ok(bot.respawnTicks);
    assert.ok(round.x<100);
    assert.ok(s.shots.includes(round));
    advanceGroup(s,185);
    assert.equal(round.bounces,1);
    assert.ok(s.player.respawnTicks&&bot.respawnTicks);
    assert.deepEqual(s.score,[1,1]);
    assert.deepEqual(deaths,[[bot.name,'You'],['You',bot.name]]);
    advanceGroup(s,260);
    assert.ok(!s.shots.includes(round));
  }
});

test('overlapping fire from different enemies scores once through an instant respawn',()=>{
  for(const reverse of [false,true]){
    const s=group({respawn:0,protection:0,attackRhythm:10,dodge:false});
    const deaths=[];
    s.onDeath=(victim,killer)=>deaths.push([victim.name,killer.name]);
    const rounds=s.bots.slice(0,2).map((source,i)=>({
      source,x:550,y:550,dx:i?1:-1,dy:0,code:3,bounces:0
    }));
    if(reverse)rounds.reverse();
    s.shots.push(...rounds);
    advanceGroup(s,5);
    assert.equal(s.player.deaths,1);
    assert.deepEqual(s.score,[0,1]);
    assert.equal(s.events.length,1);
    assert.equal(deaths.length,1);
    assert.equal(s.shots.length,2);
    // Fresh fire remains lethal without spawn protection.
    s.shots.push({source:s.bots[2],x:550,y:550,dx:0,dy:1,code:0,bounces:0});
    advanceGroup(s,1);
    assert.equal(s.player.deaths,2);
  }
});

test('a penetrating shot can score again after separating and bouncing back',()=>{
  const s=group({respawn:0,protection:0,attackRhythm:10,dodge:false});
  const shot={source:s.bots[0],x:550,y:550,dx:1,dy:0,code:3,bounces:0};
  s.shots.push(shot);
  advanceGroup(s,185);
  assert.equal(shot.bounces,1);
  assert.equal(s.player.deaths,2);
});

test('simultaneous lethal rounds score for both sides in either processing order',()=>{
  for(const reverse of [true,false]){
    const s=openArena.create({attackRhythm:10,dodge:false,followDistance:4});
    const bot=s.bots[0];
    s.shots.push({source:s.player,x:155,y:550,dx:-1,dy:0,code:0,bounces:0},
      {source:bot,x:545,y:550,dx:1,dy:0,code:3,bounces:0});
    if(reverse)s.shots.reverse();
    advanceGroup(s,1);
    assert.deepEqual(s.score,[1,1]);
    assert.equal(s.shots.length,2);
  }
});

test('duel survivors can dodge enemy rounds during the shooter’s respawn',()=>{
  for(const human of [true,false]){
    const s=openArena.create({followDistance:4});
    const [bot]=s.bots;
    const source=human?bot:s.player,target=human?s.player:bot;
    source.respawnTicks=300;
    const dx=human?1:-1;
    s.shots.push({source,x:target.x-dx*300,y:550,dx,dy:0,code:3,bounces:0});
    for(let i=0;i<60;i++)openArena.step(s,{x:0,y:1});
    assert.ok(Math.abs(target.y-550)>32.5);
    assert.deepEqual(s.score,[0,0]);
  }
});

test('surviving rounds count toward the shooter’s limit after respawn',()=>{
  const s=openArena.create({attackRhythm:10,dodge:false,followDistance:4});
  s.player.respawnTicks=1;
  for(let i=0;i<5;i++)s.shots.push({source:s.player,x:100,y:50+i*50,dx:1,dy:0,code:0,bounces:0});
  advanceGroup(s,1);
  openArena.step(s,{x:0,y:0,fire:true});
  assert.equal(s.shots.length,5);
  assert.equal(s.reload,0);
});

test('duel hits keep the bullet moving during respawn until its last wall contact',()=>{
  const s=openArena.create({attackRhythm:10,dodge:false,followDistance:4});
  const shot={source:s.player,x:175,y:550,dx:-1,dy:0,code:3,bounces:0};
  s.shots.push(shot);
  advanceGroup(s,1);
  assert.equal(s.shots[0],shot);
  assert.equal(s.bots[0].deaths,1);
  advanceGroup(s,30);
  assert.equal(shot.bounces,1);
  advanceGroup(s,200);
  assert.equal(s.shots.length,0);
  assert.deepEqual(s.score,[1,0]);
});

test('a sniper crosses a protected tank and hits every exposed enemy before a wall',()=>{
  const grid=Array.from({length:11},()=>Array(11).fill(0));
  grid[5][9]=1;
  const sim=Arena.forMap({map:grid,blue_spawns:[[150,550]],red_spawns:[[450,550],[650,550],[750,550],[1050,550]]});
  const s=sim.create({role:'spectate',blueBots:1,redBots:4,cycle:[[7]],attackRhythm:10,followDistance:3,dodge:false});
  s.bots[0].wait=1;
  sim.step(s);
  s.bots[1].shield=100;
  for(let i=0;i<60;i++)sim.step(s);
  assert.deepEqual(s.bots.map(t=>t.deaths),[0,0,1,1,0]);
  assert.deepEqual(s.score,[2,0]);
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

test('attack range includes the predicted intercept and accepts the exact boundary',()=>{
  for(const code of [0,3,7])for(const distance of [3.99,4]){
    const s=openArena.create({followDistance:4,cycle:[[code]],delays:[0],maxAttackDistance:distance});
    advanceGroup(s,1);
    assert.equal(!!s.bots[0].lock,code===7&&distance===4);
    assert.equal(s.shots.length,Number(code!==7&&distance===4));
  }
  const moving=openArena.create({followDistance:4,cycle:[[0]],delays:[0],maxAttackDistance:4.05});
  openArena.step(moving,{x:1,y:0});
  assert.equal(moving.shots.length,0);
});

test('range includes both legs of a bank and limits the outer lanes of a fan',()=>{
  for(const maxAttackDistance of [4.5,5]){
    // Check the first opportunity, before the bot can walk into a shorter bank.
    const s=Arena.create({followDistance:4,cycle:[[0]],delays:[0],maxAttackDistance});
    s.player.x=1950;
    tick(s,1);
    assert.equal(s.shots.length,Number(maxAttackDistance===5));
  }
  const s=openArena.create({followDistance:1.5,cycle:[Array(5).fill(0)],delays:[0],maxAttackDistance:1.5});
  s.bots[0].x=400;
  advanceGroup(s,1);
  assert.equal(s.shots.length,5);
  // The front of each predicted tank is 150 - 27 - 5.5 units away.
  const contact=s.shots.map(shot=>117.5/shot.dx);
  assert.ok(contact.every(d=>d<=150.00001));
  assert.ok(Math.max(...contact)>124);
});

test('two zero-delay rows share a fan or fire singly when only one slot is free',()=>{
  for(const code of [0,3]){
    const s=openArena.create({followDistance:4,attackRhythm:.1,cycle:[[code],[code]],delays:[0,0]});
    advanceGroup(s,1);
    assert.equal(s.shots.length,2);
    const angles=s.shots.map(b=>Math.atan2(b.dy,b.dx));
    const speed=code===3?725:425;
    const retreat=400+380*246/(speed*s.shots[0].dx-246);
    assert.ok(Math.abs(angles[1]+angles[0])<1e-8);
    assert.ok(2*retreat*Math.tan(angles[1])<65&&angles[1]>.03);
    for(const before of [2,4]){
      advanceGroup(s,11);
      assert.equal(s.shots.length,before);
      advanceGroup(s,1);
      assert.equal(s.shots.length,Math.min(5,before+2));
    }
    assert.equal(s.bots[0].weaponIndex,1);
    s.shots.shift();
    advanceGroup(s,11);
    assert.equal(s.shots.length,4);
    advanceGroup(s,1);
    assert.equal(s.shots.length,5);
    assert.equal(s.bots[0].weaponIndex,0);
  }
});

test('the next grouped volley accounts for the extra flight time of its outside lane',()=>{
  const s=openArena.create({role:'spectate',blueBots:1,redBots:1,dodge:false,
    followDistance:4,attackRhythm:.1,cycle:[[3],[3]],delays:[0,0]});
  s.bots[1].wait=500;
  advanceGroup(s,13);
  const [inner,outer]=s.shots.slice(2).map(b=>Math.abs(400*b.dy/b.dx)).sort((a,b)=>a-b);
  assert.ok(inner>32.495);
  const extra=Math.hypot(400,outer)-Math.hypot(400,inner);
  const first=800*Math.abs(s.shots[0].dy/s.shots[0].dx);
  assert.ok(outer-inner>35&&outer-inner+extra*246/725<=first+.001);
});

test('short row delays respect the rhythm and longer waits are not added to it',()=>{
  for(const delay of [0,.05,.1,.15]){
    const s=openArena.create({followDistance:4,attackRhythm:.1,cycle:[[3]],delays:[delay]});
    const interval=Math.max(12,delay*120);
    advanceGroup(s,Math.max(1,delay*120));
    assert.equal(s.shots.length,1);
    advanceGroup(s,interval-1);
    assert.equal(s.shots.length,1);
    advanceGroup(s,1);
    assert.equal(s.shots.length,2);
    const gap=Math.abs(400*s.shots[1].dy/s.shots[1].dx);
    const used=gap+246*(interval/120+(Math.hypot(400,gap)-400)/725);
    assert.ok(Math.abs(used-64.99)<.001);
  }
});

test('row delays preserve whole volleys and respect sniper cooldown',()=>{
  const s=openArena.create({followDistance:5,cycle:[[0],[3],[0,0,0,0]],delays:[.1,null,0]});
  s.player.x=650;
  advanceGroup(s,11);
  assert.equal(s.shots.length,0);
  advanceGroup(s,1);
  assert.equal(s.shots.length,1);
  advanceGroup(s,59);
  assert.equal(s.shots.length,1);
  advanceGroup(s,1);
  assert.deepEqual(s.shots.map(b=>b.code),[0,3]);
  advanceGroup(s,1);
  assert.equal(s.shots.length,2);
  s.shots.shift();
  advanceGroup(s,58);
  assert.equal(s.shots.length,1);
  advanceGroup(s,1);
  assert.equal(s.shots.length,5);
  const sniper=openArena.create({followDistance:4,cycle:[[7],[0]],delays:[0,0]});
  advanceGroup(sniper,1);
  assert.equal(sniper.bots[0].lock.time,60);
  sniper.player.y+=100;
  advanceGroup(sniper,60);
  assert.equal(sniper.shots.length,0);
  assert.equal(sniper.bots[0].wait,60);
});

test('follow-up fire covers the forced sidestep without leaving a tank-sized gap',()=>{
  for(const code of [0,3]){
    const s=openArena.create({role:'spectate',blueBots:1,redBots:1,cycle:[[code]],attackRhythm:.1,followDistance:4});
    const [shooter,target]=s.bots;
    shooter.wait=1;
    target.wait=500;
    advanceGroup(s,13);
    const [first,next]=s.shots;
    assert.equal(s.shots.length,2);
    const crossing=shot=>shot.y+(target.x-shot.x)*shot.dy/shot.dx;
    const gap=crossing(next)-crossing(first);
    assert.ok(gap*(target.y-550)>0);
    assert.ok(Math.abs(gap)>32.5&&Math.abs(gap)<65);
  }
});

test('rapid follow-ups maximize spacing at the intercept after paying for travel time',()=>{
  for(const distance of [250,400,650])for(const ticks of [12,18,24,30]){
    const s=openArena.create({followDistance:distance/100,attackRhythm:.1,cycle:[[3],[3]],delays:[1/120,ticks/120]});
    s.player.x=150+distance;
    advanceGroup(s,1+ticks);
    const [first,next]=s.shots;
    assert.equal(s.shots.length,2);
    const gap=Math.abs(distance*next.dy/next.dx);
    const extraFlight=(Math.hypot(distance,gap)-distance)/725;
    const used=gap+246*(ticks/120+extraFlight);
    assert.ok(Math.abs(first.dy)<1e-8);
    assert.ok(used<=64.99+1e-6&&used>64.989,JSON.stringify({distance,ticks,gap,used}));
  }
});

test('a third rapid shot can extend the opposite edge of the first live round',()=>{
  const s=openArena.create({followDistance:4,cycle:[[3]],attackRhythm:.1});
  advanceGroup(s,36);
  const [first,second,third]=s.shots.map(b=>400*b.dy/b.dx);
  assert.ok(Math.abs(first)<1e-8);
  assert.ok(second*third<0);
  assert.ok(Math.abs(Math.abs(second)-39.72)<.01);
  assert.ok(Math.abs(Math.abs(third)-15.69)<.01);
});

test('mixed rounds cover the escape from the fastest shot in either cycle order',()=>{
  for(const row of [[0,3],[3,0]]){
    const s=openArena.create({role:'spectate',blueBots:1,redBots:1,cycle:[row],followDistance:4});
    s.bots[0].wait=1;
    advanceGroup(s,1);
    assert.deepEqual(s.shots.map(b=>b.code),row);
    const fast=s.shots.find(b=>b.code===3),slow=s.shots.find(b=>b.code===0);
    assert.ok(Math.abs(fast.dy)<1e-6);
    const offset=Math.abs(400*slow.dy/slow.dx);
    assert.ok(offset>32.5&&offset<65);
  }
});

test('extra mixed rounds extend the escape side without doubling back over rapid fire',()=>{
  for(const row of [[0,0,0,0,3],[0,0,0,3,3],[0,0,3,3,3]]){
    const s=openArena.create({role:'spectate',blueBots:1,redBots:1,cycle:[row],followDistance:4});
    s.bots[0].wait=1;
    advanceGroup(s,1);
    const lanes=s.shots.map(b=>400*b.dy/b.dx).sort((a,b)=>a-b);
    assert.equal(lanes.length,5);
    for(let i=1;i<lanes.length;i++){
      const gap=lanes[i]-lanes[i-1];
      assert.ok(Math.abs(gap-64.99)<1e-6);
    }
  }
});

test('volley spacing covers adjacent escape lanes at both short and long range',()=>{
  for(const distance of [300,900])for(const code of [0,3,7]){
    const s=openArena.create({role:'spectate',blueBots:1,redBots:1,cycle:[Array(5).fill(code)],followDistance:distance/100});
    const [bot,target]=s.bots;
    bot.x=50;
    target.x=50+distance;
    bot.sample.x=target.x;
    target.sample.x=bot.x;
    bot.wait=1;
    advanceGroup(s,1);
    const lanes=code===7?bot.lock.beams.map(({dir})=>distance*dir.y/dir.x):s.shots.map(b=>distance*b.dy/b.dx);
    assert.equal(lanes.length,5);
    assert.ok(Math.abs(lanes[2])<1e-6);
    for(let i=1;i<lanes.length;i++){
      const gap=lanes[i]-lanes[i-1];
      if(code===7)assert.ok(Math.abs(gap-58.99)<1e-6);
      else if(code===3&&distance===300)assert.ok(gap>46&&gap<53);
      else{
        const speed=code===3?725:425;
        const retreat=distance+(distance-20)*246/(speed-246);
        assert.ok(gap>25&&gap*retreat/distance<65);
      }
    }
  }
});

test('a wall on one side shifts a full fan toward the open side',()=>{
  const sim=Arena.forMap({map:Array.from({length:10},()=>Array(12).fill(0)),
    blue_spawns:[[150,50]],red_spawns:[[950,50]]});
  const s=sim.create({role:'spectate',blueBots:1,redBots:1,cycle:[[7,7,7,7,7]],followDistance:8});
  s.bots[0].wait=1;
  sim.step(s);
  const lanes=s.bots[0].lock.beams.map(({dir})=>800*dir.y/dir.x);
  assert.equal(lanes.length,5);
  assert.ok(lanes[0]>-80&&lanes[0]<0);
  assert.ok(Math.abs(lanes[4]-lanes[0]-4*58.99)<.01);
});

test('a configured five-round row waits for all paths and keeps its place in the cycle',()=>{
  const sim=Arena.forMap({map:[Array(11).fill(0)],blue_spawns:[[950,50]],red_spawns:[[150,50]]});
  for(const row of [[0,0,0,0,0],[3,3,3,3,3],[0,0,0,3,3]]){
    const s=sim.create({followDistance:8,maxAttackDistance:8,cycle:[row,[3]],delays:[0,0]});
    // The direct lanes fit but the necessary banks exceed the range limit.
    sim.step(s);
    assert.equal(s.shots.length,0);
    assert.equal(s.bots[0].weaponIndex,0);
    s.timers.maxAttackDistance=9;
    sim.step(s);
    assert.deepEqual(s.shots.map(b=>b.code),row);
    assert.equal(s.bots[0].weaponIndex,1);
  }
});

test('five separate zero-delay rows can still fire when only one slot is free',()=>{
  const s=openArena.create({followDistance:4,cycle:Array.from({length:5},()=>[3]),delays:Array(5).fill(0)});
  for(let i=0;i<4;i++)s.shots.push({source:s.bots[0],x:100,y:50+i*60,dx:1,dy:0,code:0,bounces:0});
  advanceGroup(s,1);
  assert.equal(s.shots.length,5);
  assert.equal(s.shots.at(-1).code,3);
  assert.equal(s.bots[0].weaponIndex,1);
});

test('a complete five-shot sniper row stays committed through the charge',()=>{
  const s=openArena.create({followDistance:4,cycle:[[7,0,0,3,3]],delays:[0],maxAttackDistance:5.5});
  advanceGroup(s,1);
  assert.equal(s.bots[0].lock.beams.length,1);
  assert.equal(s.shots.length,0);
  s.player.x=950;
  advanceGroup(s,60);
  assert.deepEqual(s.shots.map(b=>b.code),[0,0,3,3]);
});

test('five-round volleys fill a tight lane then bank off both edges',()=>{
  const sim=Arena.forMap({map:[Array(11).fill(0)],blue_spawns:[[950,50]],red_spawns:[[150,50]]});
  for(const row of [[0,0,0,0,0],[3,3,3,3,3],[0,0,0,3,3],[0,3,3,3,3]]){
    const s=sim.create({followDistance:8,cycle:[row]});
    s.bots[0].wait=1;
    sim.step(s);
    assert.deepEqual(s.shots.map(b=>b.code),row);
    const routes=[];
    for(const shot of s.shots){
      const trial=sim.create({followDistance:8,attackRhythm:10});
      const round={...shot,source:trial.bots[0]};
      trial.shots=[round];
      for(let i=0;i<300&&!trial.player.respawnTicks&&trial.shots.length;i++)sim.step(trial);
      assert.ok(trial.player.respawnTicks>0);
      routes.push(round.bounces?Math.sign(shot.dy):0);
    }
    assert.equal(routes.filter(side=>!side).length,2);
    assert.ok(routes.includes(-1)&&routes.includes(1));
  }
});

test('a blocked centre splits five rounds between valid upper and lower banks',()=>{
  const grid=Array.from({length:5},(_,y)=>Array.from({length:11},(_,x)=>
    Number(y===0||y===4||y===2&&x>=4&&x<=6)));
  const sim=Arena.forMap({map:grid,blue_spawns:[[950,250]],red_spawns:[[150,250]]});
  for(const code of [0,3]){
    const s=sim.create({followDistance:8,cycle:[Array(5).fill(code)]});
    s.bots[0].wait=1;
    sim.step(s);
    assert.equal(s.shots.length,5);
    assert.equal(new Set(s.shots.map(b=>Math.sign(b.dy))).size,2);
    const coverage=new Map();
    for(const shot of s.shots){
      // Unfold each bank onto its intended intercept plane, then put a
      // real tank at that point and run the unmodified live collision loop.
      const dy=Math.sign(shot.dy)*289;
      const offset=(800*shot.dy-dy*shot.dx)/(800*shot.dx+dy*shot.dy);
      const trial=sim.create({followDistance:8,attackRhythm:10});
      trial.player.x-=dy*offset;
      trial.player.y-=800*offset;
      const round={...shot,source:trial.bots[0]};
      trial.shots=[round];
      for(let i=0;i<320&&!trial.player.respawnTicks&&trial.shots.length;i++)sim.step(trial);
      assert.equal(round.bounces,1);
      assert.ok(trial.player.respawnTicks>0);
      const previous=coverage.get(dy);
      const lane=offset*Math.hypot(800,dy);
      if(previous!==undefined)assert.ok(lane>previous&&lane-previous<65);
      coverage.set(dy,lane);
    }
  }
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
  assert.equal(openArena.placeBot(s,first,second),true);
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

test('bots anticipate a ricochet even with a nearby teammate',()=>{
  const s=group({attackRhythm:10});
  const [,target,other]=s.bots;
  Object.assign(other,{x:950,y:495});
  const shot={x:1040,y:550,dx:1,dy:0,code:3,bounces:0,source:s.player};
  s.shots.push(shot);
  advanceGroup(s,1);
  assert.equal(shot.bounces,0);
  assert.ok(Math.abs(shot.x-1040-725/120)<1e-6);
  assert.equal(target.dodging,true);
  assert.notEqual(target.y,550);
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

test('reaction delays aim and firing without adding delay to each cycle row',()=>{
  const s=lane({reactionTime:100,attackRhythm:.1,cycle:[[3]],delays:[0],followDistance:5.5});
  tick(s,1);
  s.player.y+=80;
  tick(s,11);
  assert.equal(s.shots.length,0);
  tick(s,1);
  assert.equal(s.shots.length,1);
  const bot=s.bots[0];
  const angle=Math.atan2(450-bot.y,1800-bot.x);
  assert.ok(Math.abs(s.shots[0].dy-Math.sin(angle))<1e-6);
  tick(s,11);
  assert.equal(s.shots.length,1);
  tick(s,1);
  assert.equal(s.shots.length,2);
  assert.ok(s.shots[1].dy>0);
});

test('reaction delays each new bullet and sniper warning by 12 ticks at 100 ms',()=>{
  const s=group({reactionTime:100,attackRhythm:10});
  openArena.step(s,{x:0,y:0,aimAngle:0,fire:true});
  advanceGroup(s,11);
  assert.equal(s.bots[1].dodging,false);
  advanceGroup(s,1);
  assert.equal(s.bots[1].dodging,true);
  const duel=openArena.create({role:'spectate',blueBots:1,redBots:1,followDistance:4,cycle:[[7]],reactionTime:100});
  const [shooter,target]=duel.bots;
  target.wait=200;
  advanceGroup(duel,71);
  assert.equal(shooter.lock.time,49);
  assert.equal(target.dodging,false);
  advanceGroup(duel,1);
  assert.equal(target.dodging,true);
  advanceGroup(duel,48);
  assert.equal(shooter.lock.time,0);
});

test('fake ping delays player controls together and never delays bots',()=>{
  const s=lane({fakePing:100,cycle:[[3]],delays:[0],followDistance:5.5});
  const input={x:1,y:0,fire:true,aimAngle:Math.PI/2};
  Arena.step(s,input);
  Object.assign(input,{x:0,fire:false,aimAngle:0});
  tick(s,11);
  assert.equal(s.player.x,1800);
  assert.ok(s.shots.length>0&&s.shots.every(shot=>shot.source!==s.player));
  tick(s,1);
  assert.equal(s.player.x,1802.05);
  assert.equal(s.player.angleRaw,45);
  assert.ok(s.shots.some(shot=>shot.source===s.player&&shot.dy>0));
});

test('queued clicks do not survive death or handing control to a bot',()=>{
  for(const die of [true,false]){
    const s=lane({fakePing:100,respawn:0,attackRhythm:10});
    tick(s,1,{fire:true});
    if(die){
      s.shots.push({source:s.bots[0],x:s.player.x,y:s.player.y,dx:1,dy:0,code:0,bounces:0});
      tick(s,2);
      assert.equal(s.player.deaths,1);
    }else{
      Arena.command(s,'/spectate '+s.bots[0].name);
      Arena.command(s,'/spectate me');
    }
    tick(s,15);
    assert.ok(s.shots.every(shot=>shot.source!==s.player));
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
  // Moving behind cover forces a new angle. Allow time to reach the new lane.
  tick(s,60);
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
  for(const p of [{x:350,y:250},{x:-100,y:450}]){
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

test('a five-shot row with a blocked laser holds the whole attack',()=>{
  const s=Arena.create({followDistance:4,cycle:[[7,0,0,3,3],[0]]});
  s.player.x=1950;
  tick(s,60);
  assert.equal(s.bots[0].lock,null);
  assert.equal(s.bots[0].weaponIndex,0);
  assert.equal(s.shots.length,0);
});

test('mixed attacks validate every banked round independently',()=>{
  const s=Arena.create({followDistance:4,cycle:[[0,0,3,3]]});
  s.player.x=1950;
  tick(s,60);
  assert.equal(s.bots[0].lock,null);
  assert.deepEqual(s.shots.map(b=>b.code),[0,0,3,3]);
  // Rapid rounds cover the original spot. The slower banks must catch
  // a diagonal sidestep that clears both rapid rounds.
  for(const shot of s.shots)for(const dodge of [false,true]){
    const trial=Arena.create({followDistance:4,attackRhythm:10});
    trial.player.x=s.player.x;
    trial.shots=[{...shot,source:trial.bots[0]}];
    if(dodge)tick(trial,32,{x:-1,y:-1});
    tick(trial,500);
    assert.equal(trial.shots.length,0);
    assert.equal(trial.player.respawnTicks>0,dodge?shot.code===0:shot.code===3);
  }
});

test('no shots into prolonged spawn protection',()=>{
  const s=lane({cycle:[[7,0,3]]});
  s.player.shield=1200;
  tick(s,60);
  assert.equal(s.bots[0].lock,null);
  assert.equal(s.shots.length,0);
});

test('Tower sniper routes to a direct firing position and locks only after clearing cover',()=>{
  const s=Arena.create({cycle:[[7]],followDistance:4});
  Object.assign(s.player,{x:550,y:250});
  Object.assign(s.bots[0],{x:150,y:250});
  const bot=s.bots[0];
  tick(s,1);
  const goal=bot.navigation.spot;
  assert.equal(goal.face,-1);
  assert.ok(goal.source&&goal.target);
  tick(s,59);
  assert.equal(bot.lock,null);
  for(let i=0;i<360&&!bot.lock;i++){
    const {x,y}=bot;
    tick(s,1);
    assert.ok(Math.max(Math.abs(x-bot.x),Math.abs(y-bot.y))<=2.05+1e-7);
    for(const dx of [-26.999,26.999])for(const dy of [-26.999,26.999])
      assert.equal(Arena.map[Math.floor((bot.y+dy)/100)][Math.floor((bot.x+dx)/100)],0);
    assert.equal(s.shots.length,0);
  }
  assert.ok(Math.hypot(bot.x-goal.x,bot.y-goal.y)<1e-6);
  assert.ok(Math.abs(Math.hypot(bot.x-550,bot.y-250)-400)<0.01);
  assert.equal(s.bots[0].orbit,false);
  assert.equal(s.bots[0].lock.time,60);
  tick(s,60);
  assert.ok(s.player.respawnTicks>0);
});
