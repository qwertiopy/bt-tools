import test from 'node:test';
import assert from 'node:assert/strict';
import Arena from '../arena/simulation.js';
import createTAS from '../arena/tas.js';

const grid=()=>Array.from({length:11},()=>Array(12).fill(0));
function team(mode='coordinated',y=550,distance=400,settings={}){
  const arena=Arena.forMap({map:grid(),blue_spawns:[[750,y]],red_spawns:[[350,y],[250,y]]});
  const s=arena.create({redBots:2,coordination:{r:mode},followDistance:4,cycle:[[3]],attackRhythm:3,...settings});
  s.bots[1].x=750-distance;
  for(const bot of s.bots)bot.wait=1;
  const step=(n=1)=>{for(let i=0;i<n;i++)arena.step(s)};
  return {s,step,arena};
}

test('team focus is optional, scoped to bots and released on a team switch',()=>{
  const arena=Arena.forMap({map:grid(),blue_spawns:[[250,350],[750,350]],red_spawns:[[250,750],[750,750]]});
  const s=arena.create({role:'spectate',blueBots:2,redBots:2,coordination:{b:'coordinated'}});
  const [blue,red,b2,r2]=s.bots;
  assert.equal(blue.target,b2.target);
  assert.equal(red.target,blue);
  assert.equal(r2.target,b2);
  arena.command(s,'/switch '+blue.target.name);
  assert.equal(blue.target,r2);
  assert.equal(b2.target,r2);
  assert.throws(()=>arena.create({coordination:{b:'unknown'}}),/coordination/);
});

test('simultaneous allies add adjacent lanes and preserve the original rhythm',()=>{
  const {s,step}=team();
  step();
  assert.equal(s.shots.length,2);
  const offsets=s.shots.map(b=>400*b.dy/b.dx);
  assert.equal(offsets[0],0);
  assert.ok(Math.abs(Math.abs(offsets[1])-64.99)<1e-6);
  assert.ok(s.bots.every(bot=>bot.nextVolley===361));
});

test('the longer flight launches first even if the nearer bot is first on the roster',()=>{
  const {s,step}=team('coordinated',550,500);
  step();
  assert.equal(s.shots.length,1);
  assert.equal(s.shots[0].source,s.bots[1]);
  assert.equal(s.bots[0].nextVolley,undefined);
  step(24);
  assert.equal(s.shots.length,2);
  assert.ok(Math.abs(s.shots[0].impact.time-s.shots[1].impact.time)<=1);
  const solo=team('independent',550,500);
  solo.step();
  assert.equal(solo.s.shots.length,2);
});

test('a waiting bot rechecks range and releases the hold if its teammate is removed',()=>{
  const {s,step,arena}=team('coordinated',550,500,{maxAttackDistance:5});
  step();
  arena.command(s,'/kick '+s.bots[1].name);
  s.player.x=1000;
  step();
  assert.equal(s.shots.length,0);
  s.player.x=750;
  s.bots[0].wait=1;
  step();
  assert.equal(s.shots.length,1);
});

test('advanced pairs a direct shot with a verified bounce and respects the range cap',()=>{
  for(const maxAttackDistance of [4.1,8]){
    const {s,step}=team('advanced',150,400,{maxAttackDistance});
    step(25);
    assert.equal(s.shots.length,2);
    const bank=s.shots.filter(b=>b.dy*b.impact.dy<0);
    assert.equal(bank.length,Number(maxAttackDistance===8));
    if(bank.length){
      assert.equal(s.shots[0].impact.time,s.shots[1].impact.time);
      step(48);
      assert.equal(bank[0].bounces,1);
      assert.equal(s.score[1],1);
    }
  }
});

test('advanced bots bank off opposite walls when the direct line is blocked',()=>{
  const map=grid();
  map[5][5]=1;
  const arena=Arena.forMap({map,blue_spawns:[[950,550]],red_spawns:[[150,550],[150,350]]});
  const s=arena.create({redBots:2,coordination:{r:'advanced'},followDistance:8,cycle:[[3]],attackRhythm:5});
  for(const bot of s.bots)Object.assign(bot,{wait:1,y:550});
  arena.step(s);
  assert.equal(s.shots.length,2);
  assert.ok(s.shots[0].dy*s.shots[1].dy<0);
  assert.equal(s.shots[0].impact.time,s.shots[1].impact.time);
  const end=s.shots[0].impact.time;
  while(s.tick<end)arena.step(s);
  assert.ok(s.shots.every(b=>b.bounces===1));
  assert.equal(s.score[1],1);
});

test('identical five-shot corridor plans stagger without losing either bounce route',()=>{
  const arena=Arena.forMap({map:[Array(11).fill(0)],blue_spawns:[[950,50]],red_spawns:[[150,50],[250,50]]});
  const s=arena.create({redBots:2,coordination:{r:'advanced'},followDistance:8,cycle:[Array(5).fill(3)],delays:[0]});
  s.bots[1].x=150;
  arena.step(s);
  assert.equal(s.shots.length,5);
  for(let i=0;i<24;i++)arena.step(s);
  for(const bot of s.bots){
    const rounds=s.shots.filter(b=>b.source===bot);
    assert.equal(rounds.length,5);
    assert.ok(rounds.some(b=>b.dy<0&&b.impact.dy>0));
    assert.ok(rounds.some(b=>b.dy>0&&b.impact.dy<0));
  }
});

test('coordinated snipers commit to separate lines and never retarget a warmup',()=>{
  const {s,step}=team('coordinated',550,400,{cycle:[[7]]});
  step();
  const locks=s.bots.map(bot=>bot.lock);
  const angles=locks.map(lock=>lock.beams[0].dir.y);
  assert.notEqual(angles[0],angles[1]);
  s.player.y+=150;
  step(59);
  assert.deepEqual(s.bots.map(bot=>bot.lock.beams[0].dir.y),angles);
  step();
  assert.ok(locks.every(lock=>lock.time===0));
  assert.deepEqual(s.score,[0,0]);
});

test('advanced fire remains deterministic through TAS rewinds and respects five-shot rows',()=>{
  const {arena}=team('advanced',150);
  const tas=createTAS(arena,{coordination:{r:'advanced'},redBots:2,followDistance:4,
    attackRhythm:.1,cycle:[Array(5).fill(3)],respawn:.1,protection:0});
  const idle={x:0,y:0,aimAngle:0,fire:false};
  tas.edit(idle,24);
  for(const bot of tas.game.bots)assert.equal(tas.game.shots.filter(b=>b.source===bot).length,5);
  tas.edit(idle,260);
  const original=structuredClone(tas.game);
  tas.seek(120);
  tas.seek(284);
  assert.deepEqual(tas.game,original);
});
