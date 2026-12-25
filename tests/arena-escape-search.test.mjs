import test from 'node:test';
import assert from 'node:assert/strict';
import search from '../arena/escape-search.js';
import profiles from '../arena/profiles.js';
import Arena from '../arena/simulation.js';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const makeModel=(changes={})=>search.model({
  start:{x:8,y:8,shield:0},velocity:[0,0],reaction:0,horizon:10,step:1,
  width:16,height:16,half:0,move(p,x,y){p.x+=x;p.y+=y},
  forecast:shot=>shot,beamGap:(line,p)=>Math.abs(p.x-line.origin.x),...changes
});
const point=(x,y)=>({points:[{x,y}],offset:0,reach:.25});

test('first-frame masks follow projectile age across launches, shields and live offsets',()=>{
  const points=Array.from({length:12},(_,i)=>({x:8+Math.abs(5-i),y:8}));
  function cuts(offset,delay,reach=1.25,x=8,shield=0){
    const model=makeModel({start:{x,y:8,shield}});
    model.live.bullet({points,offset,reach},delay);
    return model.live.events;
  }
  const base=cuts(0,0),late=cuts(0,2),live=cuts(1,0);
  assert.strictEqual(late[8][0],base[6][0]);
  assert.strictEqual(live[5][0],base[6][0]);
  assert.equal(cuts(0,0,1.25,8,7)[6],undefined);
  assert.notEqual(cuts(0,0,.25)[6][0].mask,base[6][0].mask);
  assert.equal(cuts(0,0,1.25,9)[6][0].mask,base[6][0].mask>>1n);
  // A later launch can reach cells outside the first launch's movement cone.
  assert.equal(base[2],undefined);
  assert.ok(late[4]);
});

test('cached masks match strict hitboxes on fractional grids and reflected paths',()=>{
  const points=Array.from({length:36},(_,i)=>({x:50+Math.abs(i-16)*1.75,y:48+i*.4}));
  for(const delay of [5,0,3])for(const offset of [0,4]){
    const m=makeModel({start:{x:50,y:50},step:2.05,horizon:30,width:100,height:100});
    m.live.bullet({points,reach:4.1,offset},delay);
    for(let t=1;t<=30;t++){
      const q=t>delay&&points[offset+t-delay-1];
      const cut=m.live.events[t]?.[0];
      for(let j=-t;j<=t;j++)for(let i=-t;i<=t;i++){
        const hit=!!q&&Math.abs(50+i*2.05-q.x)<4.1&&Math.abs(50+j*2.05-q.y)<4.1;
        const removed=!!cut&&cut.lo<=j+30&&cut.hi>=j+30&&!!(cut.mask&(1n<<BigInt(i+30)));
        assert.equal(removed,hit);
      }
    }
  }
});

test('denial timing uses the actual heading in every octant',()=>{
  for(const [speed,degrees,peek,exit] of [[725,0,10,30],[425,0,18,30],
    [725,30,12,24],[425,30,21,31],[725,45,15,15],[425,45,25,26]]){
    for(const sign of [-1,1])for(let i=0;i<4;i++){
      const a=(90*i+sign*degrees)*Math.PI/180;
      const interval=mode=>search.denialTicks(Math.cos(a),Math.sin(a),speed/120,246/120,65,mode);
      assert.equal(interval(true),peek);
      assert.equal(interval(false),exit);
    }
  }
});

test('straight held lines match the limiting cadence on both sides at every tenth degree',()=>{
  for(const speed of [425/120,725/120])for(let i=0;i<=900;i++){
    const angle=i*Math.PI/1800,x=Math.cos(angle),y=Math.sin(angle);
    const gap=search.denialTicks(x,y,speed,2.05,65,false);
    const first={tick:0,x:0,y:0,vx:x*speed,vy:y*speed,reach:32.5};
    const held=tick=>[1,-1].every(side=>search.holdsLine(first,{...first,tick},
      {x:x*600,y:y*600},0,2.05,side));
    assert.ok(held(gap));
    assert.ok(!held(gap+1));
  }
});

test('every movement row matches explicit nine-way movement, including wall slides and turns',()=>{
  const model=makeModel({walls:[{x:61,y:60}]});
  const path=Array.from({length:10},(_,i)=>({x:4+Math.abs(i-5),y:8}));
  model.live.bullet({points:[{x:99,y:99},...path],reach:1.2,offset:1});
  model.live.beam({x:6},{},6);
  const extra=model.hazards();
  extra.bullet(point(8,10),4);
  let cells=new Set([8*17+8]);
  const open=(x,y)=>x>=0&&y>=0&&x<=16&&y<=16&&!(x>11&&y>10);
  model.simulate([extra.events],(t,strips,r)=>{
    const next=new Set();
    for(const cell of cells){
      const x=cell%17,y=Math.floor(cell/17);
      for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++){
        const u=open(x+dx,y)?x+dx:x,v=open(u,y+dy)?y+dy:y;
        if(Math.abs(u-path[t-1].x)<1.2&&Math.abs(v-8)<1.2)continue;
        if(t===6&&u===6||t===5&&u===8&&v===10)continue;
        next.add(v*17+u);
      }
    }
    const actual=new Set();
    for(const {lo,hi,mask} of strips)for(let j=lo;j<=hi;j++)
      for(let i=0;i<=2*r;i++)if(mask&(1n<<BigInt(i)))actual.add((8+j-r)*17+8+i-r);
    assert.deepEqual(actual,next,'tick '+t);
    cells=next;
  });
});

test('reaction movement, committed locks, protection and delayed impacts use game ticks',()=>{
  const model=makeModel({start:{x:8,y:8,shield:3,lock:{time:1}},reaction:3,velocity:[1,0]});
  model.live.bullet(point(8,8));
  model.live.beam({x:9},{},2);
  assert.deepEqual([...model.simulate().slice(0,6)],[1,1,1,1,9,25]);
  const delayed=model.hazards();
  delayed.bullet(point(10,8),2);
  assert.equal(model.simulate([delayed.events])[3],0);
  model.live.beam({x:10},{},3);
  assert.equal(model.simulate()[4],0);
});

test('Advanced removes duplicate pokes from planned and live fire but keeps new lanes',()=>{
  const model=makeModel();
  function option(x,cost=.05){
    const hazard=model.hazards();
    hazard.bullet(point(x,8),2);
    return {model,events:()=>hazard.events,ammo:1,cost};
  }
  const first=option(8),same=option(8),other=option(9);
  assert.deepEqual(search.choose([[first],[same,other]]),[first,other]);
  model.live.bullet(point(8,8),2);
  assert.deepEqual(search.choose([[same,other]]),[other]);
  assert.deepEqual(search.choose([[{...other,requires:first}]]),[]);
  assert.deepEqual(search.choose([[option(9,100)]]),[]);
});

test('a single predicted finishing shot takes priority over an allied full wall',()=>{
  const model=makeModel({reaction:2});
  const hit=model.hazards();
  hit.bullet(point(8,8));
  const shot={model,events:()=>hit.events,ammo:1,cost:1,plan:{time:1,rounds:[{impact:{}}]}};
  const wall={...shot,ammo:5,plan:{time:1,rounds:Array(5).fill({impact:{}})}};
  assert.deepEqual(search.choose([[wall],[shot]]),[shot]);
  model.live.bullet(point(8,8));
  assert.deepEqual(search.choose([[wall],[shot]]),[]);
});

test('wide movement grids count every position across bit boundaries',()=>{
  const model=makeModel({start:{x:500,y:500},width:1000,height:1000,horizon:360});
  const area=model.simulate();
  for(let t=0;t<=360;t++)assert.equal(area[t],(2*t+1)**2);
});

test('a shot aimed beyond a closed passage adds no pressure',()=>{
  const model=makeModel({walls:[{x:60,y:8}]});
  const shot=model.hazards();
  shot.bullet(point(13,8),8);
  assert.deepEqual(model.evaluate([],[{events:()=>shot.events}]),[0]);
});

test('starter roster is used on first launch and saved preferences survive a reload',()=>{
  const data=new Map();
  const localStorage={getItem:key=>data.get(key),setItem:(key,value)=>data.set(key,value)};
  const source=readFileSync(new URL('../arena/profiles.js',import.meta.url),'utf8');
  const load=()=>runInNewContext(source+'\nBotProfiles',{localStorage});
  const fresh=structuredClone(load().load());
  assert.deepEqual(fresh.profiles.map(p=>p.name),['Ares','Athena','Echo','Apollo','Kevin','Pike','Rook','Zephyr']);
  assert.deepEqual(fresh.profiles[0].traits.delays,[0,0,0,0,0]);
  assert.deepEqual(fresh.profiles[1].traits.cycle,[[3,3,3,3,3]]);
  assert.equal(fresh.profiles[4].traits.reactionTime,500);
  fresh.profiles[0].name='Saved';
  fresh.profiles[0].traits.planner={humanMs:50,syncMs:0,bank:3};
  fresh.planner={humanMs:175};
  load().save(fresh);
  const restored=structuredClone(load().load());
  assert.equal(restored.profiles[0].name,'Saved');
  const game=Arena.create({...restored,slots:{r:[0,5]},redBots:2});
  assert.deepEqual(game.bots.map(b=>b.planner.humanMs),[50,175]);
  assert.deepEqual(game.bots.map(b=>b.syncTicks),[0,24]);
  const pack=profiles.pack({shared:restored,profiles:restored.profiles});
  assert.equal(pack.profiles[0].traits.planner.bank,3);
  assert.equal(pack.shared.planner.humanMs,175);
  assert.throws(()=>profiles.preferences({ammo:-1}),/Invalid preference/);
  assert.throws(()=>profiles.preferences({banks:2.5}),/Invalid preference/);
});
