import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import Arena from '../arena/simulation.js';
import profiles from '../arena/profiles.js';

const map=Arena.forMap({map:Array.from({length:11},()=>Array(11).fill(0)),
  blue_spawns:[[550,550]],red_spawns:[[150,550],[950,550]]});
function roster(){
  const slots=profiles.defaults();
  slots[1]={name:'Nova Prime',traits:{followDistance:4,attackRhythm:.25,dodge:false,cycle:[[3]]}};
  return slots;
}
test('lineup rows preserve spawn order and three copies per side spawn separately',()=>{
  assert.deepEqual(profiles.lineupRows([2,2,0,2]),[
    {start:0,index:2,count:2},{start:2,index:0,count:1},{start:3,index:2,count:1}
  ]);
  const slots={b:[0,0,0],r:[1,1,1]};
  const s=map.create({...profiles.starter(),role:'spectate',blueBots:3,redBots:3,slots});
  for(const [team,name] of [['b','Ares'],['r','Athena']]){
    const rows=profiles.lineupRows(s.timers.slots[team]);
    assert.equal(rows.length,1);
    assert.equal(rows[0].count,3);
    assert.deepEqual(s.bots.filter(bot=>bot.team===team).map(bot=>bot.name),[name,name+' #2',name+' #3']);
  }
});

test('custom bots inherit shared reaction time unless explicitly overridden, including on spawn',()=>{
  const profiles=roster();
  profiles[2].traits={...profiles[1].traits,reactionTime:0};
  const s=map.create({profiles,reactionTime:150,redBots:2});
  map.command(s,'/spawn Echo');
  assert.deepEqual(s.bots.map(bot=>bot.reaction),[18,18,0]);
  tick(s,1);
  assert.equal(s.bots[1].sample.ticks,0);
  assert.equal(s.bots[2].sample.ticks,1);
});

function tick(s,n){
  for(let i=0;i<n;i++)map.step(s);
}

test('eight profiles and shared behaviour survive reload and reject ambiguous names',()=>{
  const data=new Map();
  const localStorage={getItem:key=>data.get(key),setItem:(key,value)=>data.set(key,value)};
  const source=readFileSync(new URL('../arena/profiles.js',import.meta.url),'utf8');
  const reload=()=>runInNewContext(source+'\nBotProfiles',{localStorage});
  const settings={profiles:roster(),cycle:[[7],[0]],dodge:true,followDistance:6,attackRhythm:.5};
  reload().save(settings);
  assert.deepEqual(structuredClone(reload().load()),settings);
  assert.equal(settings.profiles.length,8);
  Object.assign(settings,{fakePing:90,reactionTime:180,maxAttackDistance:8,delays:[null,0]});
  Object.assign(settings.profiles[1].traits,{reactionTime:0,maxAttackDistance:3.75,delays:[.25]});
  reload().save(settings);
  assert.deepEqual(structuredClone(reload().load()),settings);
  for(const changes of [{fakePing:-1},{reactionTime:5001},{delays:[0]},{delays:[-1,null]},{maxAttackDistance:-2}]){
    assert.throws(()=>reload().save({...settings,...changes}));
  }
  for(const name of ['  ATLAS ','me','You',' ','Nova #2']){
    settings.profiles[1].name=name;
    assert.throws(()=>reload().save(settings),/name/);
  }
  assert.equal(reload().load().profiles[1].name,'Nova Prime');
});

test('saved slots allow repeats, renamed profiles and a ninth bot on one side',()=>{
  const data=new Map();
  const localStorage={getItem:key=>data.get(key),setItem:(key,value)=>data.set(key,value)};
  const source=readFileSync(new URL('../arena/profiles.js',import.meta.url),'utf8');
  const reload=()=>runInNewContext(source+'\nBotProfiles',{localStorage});
  const list=roster();
  list.push({name:'Jupiter',traits:list[1].traits});
  const settings={profiles:list,cycle:[[0]],dodge:true,followDistance:5,attackRhythm:.5,
    role:'spectate',blueBots:1,redBots:9,coordination:{b:'advanced',r:'coordinated'},slots:{b:[8],r:[1,8,8,0,2,3,4,5,6]}};
  reload().save(settings);
  const saved=structuredClone(reload().load());
  assert.deepEqual(saved,settings);
  saved.profiles[8].name='Saturn';
  const s=map.create(saved);
  assert.deepEqual(s.bots.slice(0,4).map(b=>b.name),['Saturn','Nova Prime','Saturn #2','Saturn #3']);
  assert.equal(s.bots[3].traits.dodge,false);
  map.command(s,'/spawn Saturn');
  assert.equal(s.bots.at(-1).name,'Saturn #4');
  assert.equal(s.bots.at(-1).team,'b');
});

test('new slots prefer unused profiles while preserving assigned slots',()=>{
  assert.deepEqual(profiles.lineup({profiles:roster(),blueBots:2,redBots:2,slots:{r:[0]}}),
    {b:[1,2],r:[0,3]});
});

test('Athena fires all five rapid lanes at her 2.5-block follow and attack limit',()=>{
  const list=roster();
  list[1]={name:'Athena',traits:{followDistance:2.5,maxAttackDistance:2.5,
    attackRhythm:.1,dodge:true,cycle:[[3,3,3,3,3]],delays:[0]}};
  for(let x=-1;x<=1;x++)for(let y=-1;y<=1;y++){
    const s=map.create({profiles:list,slots:{r:[1]},respawn:0,protection:4});
    s.bots[0].x=300;
    map.step(s);
    assert.equal(s.shots.length,5);
    assert.ok(s.shots.every(b=>b.code===3&&b.source.name==='Athena'));
    const angles=s.shots.map(b=>Math.atan2(b.dy,b.dx)*180/Math.PI);
    assert.ok(angles[3]>10.8&&angles[3]<11);
    for(let i=0;i<5;i++)assert.ok(Math.abs(angles[i]-angles[3]*(i-2))<1e-6);
    for(let i=0;i<75&&!s.score[1];i++)map.step(s,{x,y});
    assert.equal(s.score[1],1);
  }
});

test('a named spawn uses its own aim rhythm, cycle, distance and dodge setting',()=>{
  const s=map.create({profiles:roster(),followDistance:4});
  map.command(s,'/SpAwN   nova   PRIME');
  const [atlas,nova]=s.bots;
  assert.equal(nova.name,'Nova Prime');
  assert.equal(nova.traits.dodge,false);
  assert.equal(atlas.traits.dodge,true);
  assert.equal(nova.wait,30);
  assert.equal(atlas.wait,60);
  tick(s,30);
  assert.equal(s.shots[0].source,nova);
  assert.equal(s.shots[0].code,3);
  assert.equal(nova.x,950);
  map.command(s,'/spawn Nova Prime');
  const copy=s.bots.at(-1);
  assert.equal(copy.name,'Nova Prime #2');
  assert.deepEqual(copy.traits,nova.traits);
  assert.equal(copy.wait,30);
  assert.equal(map.command(s,'/spectate nova prime #2').focus,copy);
  map.command(s,'/spectate me');
  map.command(s,'/kick Nova Prime #2');
  assert.ok(s.bots.includes(nova));
  assert.ok(!s.bots.includes(copy));
  map.command(s,'/kick Nova Prime');
  assert.equal(s.shots.length,0);
  map.command(s,'/spawn Nova Prime');
  assert.deepEqual(s.bots[1].traits,roster()[1].traits);
});

test('summon avoids tanks, team switches clear stale targets, and kick preserves scores',()=>{
  const s=map.create({redBots:2,profiles:roster()});
  const [atlas,nova]=s.bots;
  map.command(s,'/summon nova prime');
  const distance=Math.hypot(nova.x-s.player.x,nova.y-s.player.y);
  assert.equal(distance,100);
  map.command(s,'/switch Nova Prime');
  assert.equal(nova.team,'b');
  assert.equal(nova.target,atlas);
  map.command(s,'/switch me');
  assert.equal(s.player.team,'r');
  assert.equal(atlas.target,nova);
  map.command(s,'/kick Nova Prime');
  assert.equal(atlas.target,null);
  tick(s,120);
  assert.deepEqual(s.score,[0,0]);
  assert.throws(()=>map.command(s,'/kick me'),/Only bots/);
  assert.throws(()=>map.command(s,'/summon missing'),/No such/);
  assert.throws(()=>map.command(s,'/spawn'),/Usage/);
  assert.match(map.command(s,'/bots').message,/Nova Prime/);
});

test('spectating takes over the existing tank and kicking the camera target returns to full map',()=>{
  const s=map.create(),human=s.player;
  const {focus}=map.command(s,'/spectate Atlas');
  assert.equal(s.player,null);
  assert.equal(s.bots.length,2);
  assert.equal(s.tanks.length,2);
  assert.equal(focus.name,'Atlas');
  tick(s,60);
  assert.ok(human.lock);
  assert.equal(map.command(s,'/kick Atlas',focus).focus,null);
  tick(s,61);
  map.command(s,'/spectate me');
  assert.equal(s.player,human);
  assert.equal(s.bots.length,0);
  tick(s,2);
  assert.deepEqual(s.score,[0,0]);
});

test('full spectator teams have unique names and enforce capacity',()=>{
  const s=map.create({role:'spectate',blueBots:8,redBots:8});
  assert.equal(new Set(s.bots.map(b=>b.name)).size,16);
  assert.equal(map.command(s,'/spectate Atlas #2').focus,s.bots[8]);
  assert.throws(()=>map.command(s,'/switch Atlas'),/full/);
  assert.throws(()=>map.command(s,'/spectate me'),/No such/);
  map.command(s,'/kick Atlas');
  map.command(s,'/spawn Atlas');
  assert.equal(s.bots.at(-1).team,'b');
  assert.equal(s.bots.length,16);
});
