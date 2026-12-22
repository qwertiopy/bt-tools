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
  for(const name of ['  ATLAS ','me','You',' ','Nova #2']){
    settings.profiles[1].name=name;
    assert.throws(()=>reload().save(settings),/name/);
  }
  assert.equal(reload().load().profiles[1].name,'Nova Prime');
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
  assert.throws(()=>map.command(s,'/spawn Nova Prime'),/already/);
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
