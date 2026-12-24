import test from 'node:test';
import assert from 'node:assert/strict';
import Arena from '../arena/simulation.js';
import profiles from '../arena/profiles.js';
import createTAS from '../arena/tas.js';
import {upperStep} from '../tools/verify-rapid.mjs';

const grid=()=>Array.from({length:11},()=>Array(12).fill(0));
// Independent open-space oracle. Expand every surviving row to nine
// neighbours, then mask out the actual launched rays at this tick.
function assertSealed(s){
  let rows=[1n];
  for(let t=1;t<=300;t++){
    const next=Array(2*t+1).fill(0n);
    rows.forEach((row,i)=>{
      const mask=row|(row<<1n)|(row<<2n);
      for(let j=i;j<i+3;j++)next[j]|=mask;
    });
    for(const b of s.shots){
      assert.equal(b.code,3);
      const x=t+(b.x+t*b.dx*725/120-s.player.x)/2.05;
      const y=t+(b.y+t*b.dy*725/120-s.player.y)/2.05;
      const r=32.5/2.05;
      const left=Math.max(0,Math.floor(x-r)+1),right=Math.min(2*t,Math.ceil(x+r)-1);
      if(right<left)continue;
      const keep=~(((1n<<BigInt(right-left+1))-1n)<<BigInt(left));
      for(let i=Math.max(0,Math.floor(y-r)+1);i<=2*t&&i<y+r;i++)next[i]&=keep;
    }
    if(!next.some(Boolean))return;
    rows=next;
  }
  assert.fail('a first-frame dodge survives the wall');
}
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
  // Overlap must survive a retreat all the way to the later crossing.
  const gap=Math.abs(offsets[1]);
  const retreat=400+380*246/(725*s.shots[1].dx-246);
  assert.ok(gap>40&&gap*retreat/400<65);
  assert.ok(s.bots.every(bot=>bot.nextVolley===361));
});

test('a direct follow-up uses the solo timing solver in both team modes',()=>{
  for(const size of [1,2])for(const delay of [12,18,24]){
    function fire(mode){
      const solo=mode==='independent';
      const {s,step}=team(mode,550,400,{cycle:[Array(size).fill(3)],attackRhythm:delay/120});
      if(!solo)s.bots[0].traits.attackRhythm=3;
      s.bots[1].wait=solo?999:delay+1;
      step(delay+1);
      assert.equal(s.shots.length,2*size);
      assert.equal(s.shots.at(-1).source,s.bots[Number(!solo)]);
      return s.shots.map(({dx,dy})=>[dx,dy]);
    }
    const baseline=fire('independent');
    assert.deepEqual(fire('coordinated'),baseline);
    assert.deepEqual(fire('advanced'),baseline);
  }
});

test('advanced crossfire keeps a valid close five-rapid fan centred',()=>{
  const {s,step}=team('advanced',150,300,{followDistance:3,cycle:[Array(5).fill(3)]});
  s.bots[0].x=450;
  step();
  assert.equal(s.shots.length,5);
  assert.ok(s.shots.every(shot=>!shot.impact.bank));
  assert.equal(s.shots[2].dy,0);
  assertSealed(s);
});

function stacked(mode,distance,humanMs=200){
  const arena=Arena.forMap({map:Array.from({length:15},()=>Array(18).fill(0)),
    blue_spawns:[[950,750]],red_spawns:[[150,750],[250,750],[350,750]]});
  const s=arena.create({redBots:3,coordination:{r:mode},followDistance:distance/100,planner:{humanMs},
    cycle:[Array(5).fill(3)],delays:[0],attackRhythm:.1});
  for(const bot of s.bots)bot.x=950-distance;
  arena.step(s);
  return {arena,s};
}

test('a six-shot wall at four blocks straddles the centre and saves the third bot',()=>{
  for(const mode of ['coordinated','advanced']){
    const {s,arena}=stacked(mode,400,0);
    const counts=()=>s.bots.map(bot=>s.shots.filter(b=>b.source===bot).length);
    assert.deepEqual(counts(),[5,1,0]);
    const offsets=s.shots.map(b=>400*b.dy/b.dx);
    assert.ok(offsets[5]>offsets[4]);
    assert.ok(Math.abs(offsets[0]+offsets[5])<1e-6);
    assert.ok(offsets[2]<0&&offsets[3]>0);
    assertSealed(s);
    assert.equal(s.bots[1].nextVolley,13);
    assert.equal(s.bots[2].nextVolley,undefined);
    const copy=arena.checkpoint(s);
    for(let i=0;i<30;i++){arena.step(s);arena.step(copy)}
    assert.deepEqual(counts(),[5,1,0]);
    assert.deepEqual(copy,s);
  }
  assert.equal(stacked('independent',400).s.shots.length,15);
});

test('stacked teammates cover all keyboard escapes as the reachable dodge grows',()=>{
  for(const [distance,count] of [[250,5],[400,6],[600,9],[800,13]]){
    const {s}=stacked('advanced',distance);
    const offsets=s.shots.map(b=>distance*b.dy/b.dx).sort((a,b)=>a-b);
    assert.equal(offsets.length,count);
    assert.ok(Math.abs(offsets[0]+offsets.at(-1))<1e-6);
    if(distance===800)assert.ok(s.bots.every(bot=>s.shots.some(b=>b.source===bot)));
    assertSealed(s);
  }
});

test('axis-aligned walls are within 0.001 degree of the maximum equal step',()=>{
  for(const distance of [250,300,316,350,400]){
    const {s}=stacked('advanced',distance);
    const angles=s.shots.map(b=>Math.atan2(b.dy,b.dx)*180/Math.PI).sort((a,b)=>a-b);
    const gap=angles[1]-angles[0];
    for(let i=1;i<angles.length;i++)assert.ok(Math.abs(angles[i]-angles[i-1]-gap)<1e-8);
    assertSealed(s);
    assert.equal(upperStep(distance,angles.length,gap+.001),0);
  }
  assert.equal(upperStep(400,5),0);
});

test('a fast moving target cannot reverse out of a close solo or team wall',()=>{
  for(const mode of ['independent','coordinated','advanced']){
    const {s,arena}=team(mode,550,250,{followDistance:2.5,cycle:[Array(5).fill(3)]});
    s.bots[0].x=500;
    s.bots[0].wait=12;
    s.bots[1].wait=999;
    for(let t=0;t<12;t++)arena.step(s,{x:0,y:1});
    assert.equal(s.shots.length,5);
    assertSealed(s);
    for(let t=0;t<100&&!s.score[1];t++)arena.step(s,{x:1,y:-1});
    assert.equal(s.score[1],1);
  }
});

test('offset teammates close the retreat gap, even with 3 + 2 individually configured rounds',()=>{
  for(const mode of ['coordinated','advanced']){
    const {s,step}=team(mode,550,400,{cycle:[Array(5).fill(3)]});
    s.bots[1].y+=30;
    step();
    assertSealed(s);
    const close=team(mode,550,250,{followDistance:2.5,cycle:[[3,3,3],[3,3]]});
    close.s.bots[0].x=500;
    close.s.bots[1].weaponIndex=1;
    close.step();
    assert.equal(close.s.shots.length,5);
    assertSealed(close.s);
  }
});

test('projectiles released after a coordinated sniper charge publish their impact',()=>{
  const {s,step}=team('coordinated',550,400,{cycle:[[7,3]]});
  s.bots[1].wait=999;
  step(61);
  assert.equal(s.shots.length,1);
  assert.ok(s.shots[0].impact.time>s.tick);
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

test('advanced compares real escape coverage for banks and respects per-bot penalties and range',()=>{
  for(const [maxAttackDistance,bank,expected] of [[7.1,0,0],[8,0,1],[8,80,0]]){
    const {s,step}=team('advanced',175,700,{followDistance:7,maxAttackDistance,planner:{humanMs:50,bank}});
    s.bots[0].x=50;
    step(25);
    assert.equal(s.shots.length,2);
    const bounced=s.shots.filter(b=>b.dy*b.impact.dy<0);
    assert.equal(bounced.length,expected);
    if(expected){
      step(48);
      assert.equal(bounced[0].bounces,1);
    }
  }
});

test('a first-frame proof takes priority over the expected human delay',()=>{
  const {arena,s}=stacked('advanced',400);
  for(let t=0;t<30;t++)arena.step(s);
  assert.equal(s.shots.length,6);
  assert.equal(s.bots.filter(b=>b.nextVolley).length,2);
});

test('Athena respects a flexible four-shot wall from Ares even off axis',()=>{
  for(const offset of [0,40]){
    const {s,step}=team('advanced',550,500,profiles.starter());
    s.bots[0].traits.cycle.pop();
    s.bots[0].traits.delays.pop();
    s.bots[0].x=250;
    s.bots[1].y+=offset;
    s.bots[1].wait=28;
    step();
    assert.equal(s.shots.length,4);
    step(64);
    assert.ok(s.shots.every(b=>b.source===s.bots[0]));
    assert.equal(s.bots[1].nextVolley,undefined);
  }
});

test('a retreat keeps a live wall relevant beyond its predicted impact',()=>{
  const {s,arena,step}=team('coordinated',550,400,{cycle:[Array(5).fill(3)]});
  s.bots[1].wait=36;
  step();
  const impact=s.shots[2].impact.time;
  while(s.tick<impact+10)arena.step(s,{x:1,y:0});
  assert.ok(s.shots[2].x<s.player.x);
  assert.equal(s.shots.length,5);
  assert.equal(s.bots[1].nextVolley,undefined);
});

test('losing an outer shot preserves coverage but a real centre gap permits a new wall',()=>{
  for(const mode of ['advanced','coordinated'])for(const missing of [0,2]){
    const {s,step}=team(mode,550,400,{cycle:[Array(5).fill(3)]});
    s.bots[1].wait=35;
    step();
    s.shots.splice(missing,1);
    step(40);
    const fired=s.shots.filter(b=>b.source===s.bots[1]);
    assert.equal(fired.length,missing===2?5:0);
  }
});

test('a team remembers a spent wall without spending the next volley or refreshing its timer',()=>{
  for(const mode of ['advanced','coordinated']){
    const {s,step}=team(mode,550,400,{cycle:[Array(5).fill(3)],maxAttackDistance:6});
    s.bots[1].wait=75;
    step();
    assert.equal(s.shots.length,5);
    s.shots.length=0;
    step(85);
    assert.equal(s.bots[1].nextVolley,undefined,mode);
    step(55);
    assert.equal(s.shots.length,5);
    assert.ok(s.shots.every(b=>b.source===s.bots[1]));
  }
});

test('a player dodging out and cutting back does not draw the same wall twice',()=>{
  for(const mode of ['coordinated','advanced'])for(const wallMemoryMs of [0,500]){
    const {s,step,arena}=team(mode,550,400,{
      cycle:[Array(5).fill(3)],maxAttackDistance:6,planner:{wallMemoryMs}
    });
    s.bots[1].wait=105;
    step();
    assert.equal(s.shots.length,5);
    for(let i=0;i<112;i++)arena.step(s,{x:0,y:i<70?1:-1});
    assert.equal(s.player.deaths,0);
    assert.equal(s.shots.filter(b=>b.source===s.bots[1]).length,wallMemoryMs?0:5,mode);
  }
});

test('advanced can replace a remembered direct wall with a different bank angle',()=>{
  const {s,step}=team('advanced',550,400,{cycle:[Array(5).fill(3)]});
  s.bots[1].wait=75;
  step();
  assert.equal(s.attackHistory.length,1);
  s.shots.length=0;
  step(75);
  assert.equal(s.shots.length,5);
  assert.ok(s.shots.every(b=>b.impact.bank));
});

test('wall memory allows a new life, crossfire, independent bots and a zero setting',()=>{
  for(const kind of ['respawn','crossfire','independent','disabled']){
    const {s,step}=team(kind==='independent'?kind:'coordinated',550,400,{
      cycle:[Array(5).fill(3)],planner:{wallMemoryMs:kind==='disabled'?0:500}
    });
    s.bots[1].wait=8;
    if(kind==='crossfire')Object.assign(s.bots[1],{x:750,y:150});
    step();
    s.shots.length=0;
    if(kind==='respawn')s.player.deaths++;
    step(10);
    assert.equal(s.shots.length,5,kind);
  }
});

test('advanced chooses the shortest useful prefix of optional rows',()=>{
  const {s,step}=team('advanced',550,400,{cycle:Array.from({length:5},()=>[3]),delays:Array(5).fill(0),planner:{humanMs:500}});
  s.bots[1].wait=999;
  step();
  assert.equal(s.shots.length,1);
  assert.equal(s.bots[0].weaponIndex,1);
});

function cornerTeam(settings={},vertical=false){
  const map=Array.from({length:14},()=>Array(14).fill(0));
  const xy=(x,y)=>vertical?[y,x]:[x,y];
  const [i,j]=xy(7,5);
  map[j][i]=1;
  const arena=Arena.forMap({map,blue_spawns:[xy(850,550)],red_spawns:[xy(250,550),xy(250,450),xy(250,650)]});
  const s=arena.create({redBots:3,coordination:{r:'advanced'},followDistance:6,
    maxAttackDistance:6,cycle:[[3]],attackRhythm:5,...settings});
  const [x,y]=xy(250,550);
  for(const bot of s.bots)Object.assign(bot,{x,y,wait:1});
  return {arena,s};
}

test('Advanced saves the third volley until the corner needs renewal',()=>{
  for(const vertical of [false,true])for(const n of [1,5]){
    const {s,arena}=cornerTeam({cycle:[Array(n).fill(3)]},vertical);
    arena.step(s);
    assert.equal(s.shots.length,2*n);
    assert.equal(new Set(s.shots.map(b=>b.source)).size,2);
    const lateral=b=>vertical?b.dx:b.dy;
    for(const side of [-1,1]){
      const wing=s.shots.filter(b=>side*lateral(b)>0).sort((a,b)=>side*(lateral(a)-lateral(b)));
      assert.equal(wing.length,n);
      const slope=Math.abs(lateral(wing[0])/(vertical?wing[0].dy:wing[0].dx));
      assert.ok(slope>=55.5/444.5&&slope<55.5/444.5+.002);
    }
    while(s.tick<30)arena.step(s);
    assert.equal(s.shots.length,2*n);
    arena.step(s);
    assert.equal(s.shots.length,3*n);
    assert.equal(new Set(s.shots.map(b=>b.source)).size,3);
    while(s.tick<98)arena.step(s);
    assert.ok(s.shots.every(b=>!b.bounces));
    assert.deepEqual(s.score,[0,0]);
  }
});

test('corner replacements follow the selected denial interval and respect ammo and rhythm',()=>{
  for(const [code,denyPeeks,rhythm,gap] of [[3,1,0,10],[0,1,0,18],[3,0,0,30],[0,0,0,30],[3,1,15,15]]){
    const {s,arena}=cornerTeam({redBots:2,cycle:[[code]],planner:{denyPeeks},attackRhythm:rhythm/120});
    for(let t=0;t<=5*gap;t++){
      arena.step(s);
      assert.equal(s.shots.length,2*Math.min(5,1+Math.floor(t/gap)),[code,denyPeeks,rhythm,t].join('/'));
    }
  }
});

function peekTeam(positions){
  const match=cornerTeam({redBots:positions.length,planner:{denyPeeks:1},maxAttackDistance:9,attackRhythm:0});
  match.s.bots.forEach((bot,i)=>{
    const [x,y]=positions[i];
    Object.assign(bot,{x,y,traits:{...bot.traits,followDistance:Math.hypot(x-850,y-550)/100}});
  });
  return match;
}

test('Advanced commits mixed sniper rounds at planning time and preserves them through a checkpoint',()=>{
  const {s,arena}=team('advanced',550,400,{cycle:[[7,3]],attackRhythm:0,maxAttackDistance:4.1});
  s.bots[1].wait=999;
  arena.step(s);
  const bot=s.bots[0],round=bot.lock.rounds[0];
  assert.equal(round.source,bot);
  const copy=arena.checkpoint(s);
  for(const game of [s,copy]){
    game.player.y+=180;
    for(let i=0;i<60;i++)arena.step(game);
    assert.equal(game.shots.length,1);
    assert.equal(game.shots[0].source,game.bots[0]);
    assert.equal(game.shots[0].dy,0);
    assert.equal(game.score[1],0);
  }
  assert.equal(s.shots[0],round);
  assert.deepEqual(s,copy);
});

test('opposite immediate dodges do not create a one-tick double pin',()=>{
  const {s,arena}=peekTeam([[338,521],[338,521],[335,521]]);
  s.shots.push({source:s.player,x:336.5,y:440,dx:0,dy:1,bounces:0,code:3});
  arena.step(s);
  assert.ok(s.bots.every(b=>b.dodging));
  assert.equal(new Set(s.cornerHistory.map(h=>h.corner)).size,2);
  assert.equal(s.shots.filter(b=>b.source.team==='r').length,2);
  for(let t=1;t<15;t++)arena.step(s);
  for(const corner of new Set(s.cornerHistory.map(h=>h.corner))){
    const ticks=s.cornerHistory.filter(h=>h.corner===corner).map(h=>h.arrival).sort((a,b)=>a-b);
    for(let i=1;i<ticks.length;i++)assert.ok(ticks[i]-ticks[i-1]>5);
  }
});

test('shared corners are reserved once even when range splits the targets',()=>{
  const map=Array.from({length:14},()=>Array(14).fill(0));
  map[5][7]=1;
  const a=Arena.forMap({map,blue_spawns:[[850,520],[850,580]],red_spawns:[[250,520],[250,450],[250,580],[250,650]]});
  const s=a.create({redBots:4,blueBots:1,coordination:{r:'advanced'},followDistance:6,cycle:[[3]],
    attackRhythm:0,maxAttackDistance:6.01,planner:{denyPeeks:1}});
  const red=s.bots.filter(b=>b.team==='r');
  s.bots[0].wait=999;
  red.forEach((b,i)=>Object.assign(b,{x:250,y:i<2?520:580}));
  a.step(s);
  assert.equal(new Set(red.map(b=>b.target)).size,2);
  assert.equal(s.shots.length,2);
  assert.equal(new Set(s.cornerHistory.map(h=>h.corner)).size,2);
  for(let i=0;i<7;i++)a.step(s);
  assert.equal(s.shots.length,2);
});

test('three equivalent shooters retain two ready renewals on the sixth pair',()=>{
  const {s,arena}=peekTeam([[250,550],[250,550],[250,550]]);
  for(let t=1;t<=51;t++){
    arena.step(s);
    assert.equal(s.shots.length,2*Math.ceil(t/10),'tick '+t);
  }
  assert.deepEqual(s.bots.map(b=>s.shots.filter(o=>o.source===b).length),[4,4,4]);
});

test('a five-shot centre excludes near-identical pokes in every roster order',()=>{
  for(const sizes of [[1,1,5],[5,1,1],[1,5,1]]){
    const a=Arena.forMap({map:grid(),blue_spawns:[[850,550]],red_spawns:[[250,550],[250,450],[250,650]]});
    const s=a.create({redBots:3,coordination:{r:'advanced'},followDistance:6,cycle:[[3]],
      attackRhythm:0,maxAttackDistance:6.02,planner:{humanMs:0,banks:0}});
    s.bots.forEach((b,i)=>Object.assign(b,{x:250,y:550,traits:{...b.traits,cycle:[Array(sizes[i]).fill(3)]}}));
    a.step(s);
    assert.equal(s.shots.length,5);
    assert.ok(s.shots.every(b=>b.source===s.bots[sizes.indexOf(5)]));
  }
});

test('peek openers arrive first and cheaper simultaneous upkeep is priced through the last bounce',()=>{
  const fast=[350,505],cheap=[300,600];
  for(const order of [[fast,fast,cheap],[cheap,fast,fast]]){
    const {arena,s}=peekTeam(order);
    arena.step(s);
    assert.equal(s.shots.length,3);
    const lane=s.cornerHistory.filter(h=>h.corner==='700/500/-1').sort((a,b)=>a.arrival-b.arrival);
    assert.equal(lane.length,2);
    assert.equal(lane[0].source.x,fast[0]);
    assert.equal(lane[1].source.x,cheap[0]);
    assert.ok(lane[0].arrival<lane[1].arrival);
    assert.ok(lane[0].slotTicks>lane[1].slotTicks);
    // Independently measure when the live simulation returns each slot.
    for(const bot of s.bots)bot.wait=999;
    const shots=lane.map(h=>s.shots.find(b=>b.source===h.source));
    for(let t=1;t<=lane[0].slotTicks;t++){
      arena.step(s);
      shots.forEach((b,i)=>assert.equal(s.shots.includes(b),t<lane[i].slotTicks));
    }
  }
});

test('fast shots bridge a later reservation and then the cheaper shooter maintains it',()=>{
  const {arena,s}=peekTeam([[450,500],[450,500],[300,600],[300,600]]);
  arena.step(s);
  const lane=()=>s.cornerHistory.filter(h=>h.corner==='700/500/-1').sort((a,b)=>a.arrival-b.arrival);
  assert.equal(lane().length,2);
  assert.ok(lane()[1].arrival-lane()[0].arrival>2*lane()[0].interval);
  while(s.tick<24)arena.step(s);
  const history=lane();
  assert.deepEqual(history.map(h=>h.source.x),[450,450,450,300,300,300]);
  for(let i=1;i<history.length;i++){
    const a=history[i-1],b=history[i];
    assert.ok(b.arrival-a.arrival>0&&b.arrival-a.arrival<=Math.min(a.interval,b.interval)+1e-8);
  }
});

test('a replacement shooter accounts for its own distance to the corner',()=>{
  for(const delta of [-32,32]){
    const {s,arena}=cornerTeam();
    const b=s.bots[2];
    // Force a replacement rather than letting the closer bot open the lane.
    b.wait=2;
    b.x+=delta;
    b.traits={...b.traits,followDistance:(600-delta)/100,maxAttackDistance:7};
    while(s.shots.length<3&&s.tick<45)arena.step(s);
    assert.equal(s.shots.length,3);
    assert.equal(s.shots[2].source,b);
    assert.ok(delta<0?s.tick<31:s.tick>31);
    const [first,,next]=s.cornerHistory;
    const gap=next.arrival-first.arrival;
    assert.ok(gap>29&&gap<=30);
  }
});

test('zero rhythm aims at the sighting and one tick tracks a reversal after waiting',()=>{
  for(const mode of ['advanced','independent'])for(const reactionTime of [0,25])for(const ticks of [0,1,12]){
    const {s,arena}=team(mode,550,400,{reactionTime,attackRhythm:ticks/120,dodge:false});
    const [bot,other]=s.bots;
    other.wait=999;
    bot.wait=12+reactionTime*.12;
    while(s.tick<12+reactionTime*.12)arena.step(s,{x:0,y:s.tick===11?-1:1});
    const p=bot.sighting||s.player;
    const direct=(p.y-bot.y)/Math.hypot(p.x-bot.x,p.y-bot.y);
    assert.equal(s.shots.length,1);
    const dy=s.shots[0].dy;
    if(ticks===0)assert.ok(Math.abs(dy-direct)<1e-9);
    else if(ticks===1)assert.ok(dy<0);
    else assert.ok(dy>direct);
  }
});

test('corner prefires respect range, predicted movement, protection, cost and opt-out',()=>{
  for(const options of [{maxAttackDistance:5},{planner:{humanMs:1500}},{planner:{ammo:100}},
    {planner:{containment:0}},{coordination:{r:'coordinated'}},{shield:200}]){
    const {s,arena}=cornerTeam(options);
    s.player.shield=options.shield||0;
    arena.step(s);
    assert.equal(s.shots.length,0,JSON.stringify(options));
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

test('one complete corridor volley covers both banks and suppresses a redundant volley',()=>{
  const arena=Arena.forMap({map:[Array(11).fill(0)],blue_spawns:[[950,50]],red_spawns:[[150,50],[250,50]]});
  const s=arena.create({redBots:2,coordination:{r:'advanced'},followDistance:8,cycle:[Array(5).fill(3)],delays:[0]});
  s.bots[1].x=150;
  arena.step(s);
  assert.equal(s.shots.length,5);
  for(let i=0;i<24;i++)arena.step(s);
  assert.equal(s.shots.length,5);
  assert.equal(new Set(s.shots.map(b=>b.source)).size,1);
  assert.ok(s.shots.some(b=>b.dy<0&&b.impact.dy>0));
  assert.ok(s.shots.some(b=>b.dy>0&&b.impact.dy<0));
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
  assert.deepEqual(tas.game.bots.map(bot=>tas.game.shots.filter(b=>b.source===bot).length).sort(),[0,5]);
  tas.edit(idle,260);
  const original=structuredClone(tas.game);
  tas.seek(120);
  tas.seek(284);
  assert.deepEqual(tas.game,original);
});
