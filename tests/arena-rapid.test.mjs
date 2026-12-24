import test from 'node:test';
import assert from 'node:assert/strict';
import Arena from '../arena/simulation.js';
import fan from '../arena/rapid-fan.js';
import {verify,verifyCell} from '../tools/verify-rapid.mjs';
import profiles from '../arena/profiles.js';

const sim=Arena.forMap({map:Array.from({length:21},()=>Array(21).fill(0)),
  blue_spawns:[[1050,1050]],red_spawns:[[800,1050]]});

test('rapid lookup covers entire bins including fractional movement and angle seams',()=>{
  for(const fractional of [false,true]){
    for(const [angle,d] of [[.5,151],[12.5,251],[26.5,315],[44.5,399],[17.5,501],[.5,605]]){
      const wall=fan.lookup(angle*Math.PI/180,d,fractional,true);
      assert.ok(wall);
      assert.ok(verifyCell(angle,.5,d,1,wall.angles,wall.tick,fractional));
      for(const turn of [90,180,270])for(const sign of [-1,1])
        assert.deepEqual(fan.lookup((turn+sign*angle)*Math.PI/180,d,fractional,true),wall);
    }
    assert.equal(fan.lookup(0,3000.01,fractional),undefined);
  }
});

test('unobstructed stacked shooters use the precomputed wall without a live escape search',()=>{
  const search=fan.guarantees;
  fan.guarantees=()=>assert.fail('unexpected trajectory search');
  try{
    for(const [bearing,distance] of [[0,250],[28.3,252],[38.8,400],[0,600]]){
      const a=bearing*Math.PI/180;
      const game=sim.create({redBots:3,coordination:{r:'advanced'},cycle:[Array(5).fill(3)],
        delays:[0],followDistance:distance/100});
      for(const bot of game.bots){
        bot.x=game.player.x-distance*Math.cos(a);
        bot.y=game.player.y-distance*Math.sin(a);
      }
      sim.step(game);
      const angles=game.shots.map(b=>Math.atan2(b.dy,b.dx)-a).sort((x,y)=>x-y);
      const wall=fan.lookup(a,distance);
      assert.equal(angles.length,wall.angles.length);
      angles.forEach((offset,i)=>assert.ok(Math.abs(offset-wall.angles[i])<1e-8));
    }
  }finally{fan.guarantees=search}
});

function duel(distance=250){
  const list=profiles.defaults();
  list[1]={name:'Athena',traits:{followDistance:2.5,maxAttackDistance:3.5,
    attackRhythm:.1,dodge:true,cycle:[[3,3,3,3,3]],delays:[0]}};
  const s=sim.create({profiles:list,slots:{r:[1]}});
  s.bots[0].x=s.player.x-distance;
  sim.step(s);
  assert.equal(s.shots.length,5);
  // Isolate this volley, even if a round eventually leaves the map.
  s.bots[0].wait=1200;
  return s;
}

test('retreating diagonally then straight back cannot slip through the rapid fan',()=>{
  for(const side of [-1,1]){
    const s=duel();
    for(let i=0;i<72&&!s.score[1];i++)sim.step(s,{x:1,y:i<20?side:0});
    assert.equal(s.score[1],1);
  }
});

test('human cones project the average velocity for 200 ms independently of fake ping',()=>{
  for(const code of [0,3,7])for(const fakePing of [0,50]){
    const s=sim.create({followDistance:2.5,cycle:[Array(3).fill(code)],attackRhythm:.1,fakePing});
    // Six moving ticks out of twelve, then 24 ticks at half speed.
    for(let i=0;i<12;i++)sim.step(s,{x:0,y:Number(fakePing?i<6:i>=6)});
    const [bot]=s.bots,centre=code===7?bot.lock.beams[1].dir:{x:s.shots[1].dx,y:s.shots[1].dy};
    const y=s.player.y+24*2.05/2;
    assert.ok(Math.abs((s.player.x-bot.x)*centre.y-(y-bot.y)*centre.x)<1e-6);
  }
});

test('bot cones use the target profile reaction and stop leading at impact',()=>{
  for(const ms of [0,100,1000]){
    const roster=profiles.defaults();
    roster[0].traits={followDistance:2.5,attackRhythm:10,dodge:true,cycle:[[3]],reactionTime:ms};
    const s=sim.create({role:'spectate',blueBots:1,redBots:1,profiles:roster,
      followDistance:2.5,cycle:[Array(3).fill(3)],attackRhythm:.1});
    const [target,bot]=s.bots;
    for(let i=0;i<12;i++){
      if(i)target.y+=1;
      sim.step(s);
    }
    const shot=s.shots[1];
    const vx=(target.x-1050)/12,vy=(target.y-1050)/12;
    let ticks=0;
    while(ticks<ms*.12&&20+ticks*725/120<Math.hypot(target.x+vx*ticks-bot.x,target.y+vy*ticks-bot.y))ticks++;
    assert.ok(Math.abs((target.x+vx*ticks-bot.x)*shot.dy-(target.y+vy*ticks-bot.y)*shot.dx)<1e-6);
  }
});

test('failed range checks preserve the full movement sample for a retry',()=>{
  const s=sim.create({followDistance:2.5,cycle:[Array(3).fill(3)],delays:[0],maxAttackDistance:1});
  for(let i=0;i<11;i++)sim.step(s,{x:0,y:Number(i<6)});
  const [bot]=s.bots;
  assert.equal(s.shots.length,0);
  assert.equal(bot.sample.ticks,11);
  bot.traits.maxAttackDistance=4;
  sim.step(s);
  assert.equal(s.shots.length,3);
  const centre=s.shots[1];
  assert.ok(Math.abs((s.player.x-bot.x)*centre.dy-(s.player.y+24.6-bot.y)*centre.dx)<1e-6);
});

test('a wall stops the reaction projection on the blocked axis',()=>{
  const map=Array.from({length:21},()=>Array(21).fill(0));
  map[10][11]=1;
  const arena=Arena.forMap({map,blue_spawns:[[1050,1050]],red_spawns:[[800,950]]});
  const s=arena.create({followDistance:2.5,cycle:[[7,7,7]],delays:[0]});
  arena.step(s,{x:1,y:0});
  const [bot]=s.bots,dir=bot.lock.beams[1].dir;
  const projected=bot.x+(1050-bot.y)*dir.x/dir.y;
  assert.ok(projected<=1073&&projected>1073-2.05);
});

test('centered fan covers every bearing at the cutoff and fractional dodges at 2.5 blocks',()=>{
  assert.equal(fan.limit,316);
  verify(316,316);
  // Rounding a fractional trajectory to its nearest cell costs half a step.
  verify(250,250,246/240);
});

test('stationary targets receive at least the certified width through 3.16 blocks',()=>{
  for(const d of [250,300,314,315.8,316,317])for(const deg of [-154,-90,-26.7,0,22.2,26.84,45,62,123]){
    const angle=deg*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle);
    const game=sim.create({followDistance:2.5,maxAttackDistance:6,cycle:[[3,3,3,3,3]],delays:[0]});
    const bot=game.bots[0],player=game.player;
    const before=d+2.05/Math.max(Math.abs(c),Math.abs(s));
    bot.x=player.x-before*c;
    bot.y=player.y-before*s;
    sim.step(game);
    assert.equal(game.shots.length,5);
    assert.ok(Math.abs(Math.hypot(player.x-bot.x,player.y-bot.y)-d)<1e-6);
    const offsets=fan.offsets(angle,d);
    if(d>316){
      const shot=game.shots[2];
      assert.ok(Math.abs(shot.dy*c-shot.dx*s)<1e-8);
      continue;
    }
    game.shots.forEach(({dx,dy},i)=>{
      const gap=Math.atan2(dy*c-dx*s,dx*c+dy*s);
      if(i===2)assert.ok(Math.abs(gap)<1e-8);
      else assert.ok(gap/offsets[i]>=1-1e-8);
    });
  }
});

// At 3.17 blocks these five legal input sequences require five distinct
// off-centre rays. A sixth bullet would be needed to keep one on target.
test('no five-shot centered fan can cover every dodge at 3.17 blocks',()=>{
  const bearing=-25.945*Math.PI/180;
  const paths=[
    [[-1,-1,110]],
    [[1,-1,80],[1,1,5],[-1,1,1],[-1,-1,24]],
    [[1,-1,40],[1,0,1],[1,1,28],[-1,1,1],[-1,-1,40]],
    [[0,-1,1],[1,-1,17],[1,1,44],[-1,1,1],[-1,-1,2],[-1,0,1],[-1,-1,44]],
    [[1,1,110]]
  ];
  // Intersect each tick's circle of reachable bullet positions with all
  // four sides of the expanded tank box. Enclose every hit in one interval.
  const intervals=paths.map(path=>{
    let x=317*Math.cos(bearing),y=317*Math.sin(bearing),tick=0;
    const angles=[];
    for(const [dx,dy,n] of path)for(let i=0;i<n;i++){
      x+=dx*2.05;
      y+=dy*2.05;
      const r=20+(++tick)*725/120;
      for(const sign of [-1,1])for(const side of [-1,1]){
        const u=x+sign*32.5,v=y+sign*32.5;
        const ry=side*Math.sqrt(r*r-u*u),rx=side*Math.sqrt(r*r-v*v);
        if(Math.abs(ry-y)<=32.500001)angles.push(Math.atan2(ry,u)-bearing);
        if(Math.abs(rx-x)<=32.500001)angles.push(Math.atan2(v,rx)-bearing);
      }
    }
    assert.equal(tick,110);
    assert.ok(angles.length);
    // After this point even the fastest diagonal retreat cannot catch up.
    assert.ok(20+tick*725/120>317+Math.SQRT2*(tick*2.05+32.5));
    return [Math.min(...angles),Math.max(...angles)];
  });
  intervals.forEach(([lo,hi],i)=>{
    assert.ok(lo>1e-7||hi< -1e-7);
    if(i)assert.ok(lo>intervals[i-1][1]+1e-7);
  });
});
