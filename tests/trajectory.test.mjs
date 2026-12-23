import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import geometry from '../map-analyser/trajectory.js';
import settings from '../shared/projectiles.js';
const {projectileGeometry,projectileOverview}=geometry;
const grid=['#####','#...#','#.#.#','#...#','#####'];
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,a+' vs '+b);

test('all weapon radii move the impact plane and the first contact together',()=>{
  assert.deepEqual(settings.projectileRadii,[5.5,6,6,5.5,22.5,5.5,7.5,2.5,5.5,6]);
  for(const radius of settings.projectileRadii){
    const r=radius/100,g=projectileGeometry(grid,r);
    const face={axis:0,c:1,n:1};
    close(g.plane(face),1+r);
    const q=g.edgePoint({face,lo:1},.5);
    close(q[0],1+r);
    close(g.ray(q,[1,0])[0],4-r);
    close(g.ray([1.5,1.5],[0,-1])[1],1+r);
    assert.ok(g.clear(q,[3.5,1.5]));
    assert.ok(!g.clear([1.5,2.5],[3.5,2.5]));
  }
});

test('corner clearance uses a circular sweep and passable roofs',()=>{
  const bullet=projectileGeometry(grid,.055),bomb=projectileGeometry(grid,.225);
  const a=[1.5,2.3],b=[2.3,1.5];
  assert.ok(bullet.clear(a,b));
  assert.ok(!bomb.clear(a,b));
  assert.ok(!bomb.clear(b,a));
  const diag=Math.SQRT1_2,hit=bomb.ray([1.5,1.5],[diag,diag]);
  close(hit[0],2-.225*diag);close(hit[1],hit[0]);
  assert.ok(bomb.clear([1.5,1.5],[1.84,1.84]));
  assert.ok(!bomb.clear([1.5,1.5],[1.85,1.85]));
  assert.ok(projectileGeometry(['.R.'],.225).clear([.5,.5],[2.5,.5]));
});

test('overview counts direct and bounce-only pairs symmetrically',()=>{
  const result=projectileOverview([[0],[1],[2]],([i],[j])=>i===0?[{q:j===1?null:[1,1]}]:[]);
  assert.deepEqual(result.degree,[[1,1,2],[1,0,1],[0,1,1]]);
  assert.equal(result.maxGain,1);
});

test('shared theme and playback drawing use world diameters and honour art scale',()=>{
  const arcs=[],widths=[],scales=[];
  const ctx={beginPath(){},fill(){},fillRect(){},arc(x,y,r){this.r=r},stroke(){widths.push(this.lineWidth);arcs.push(this.r)},
    save(){},restore(){},translate(){},rotate(){},moveTo(){},lineTo(){},drawImage(){},scale(x,y){scales.push([x,y])}};
  const w={ctx,structuredClone};
  for(const f of ['projectiles','theme'])runInNewContext(readFileSync(new URL('../shared/'+f+'.js',import.meta.url),'utf8'),w);
  for(const code of [0,1,2,3,4,5,6,8,9])w.paintProjectile(code,0,0,0,null,true);
  w.paintProjectile(4,0,0,0,{match_bomb_size:.6},true);
  const expected=[5.5,15,15,5.5,24,5.5,15,4,25,31.5];
  assert.deepEqual(arcs,expected);
  assert.deepEqual(scales,expected.map(r=>[r,r]));
  widths.length=scales.length=0;
  w.paintBeam({x:0,y:0},{x:100,y:0});
  assert.deepEqual(widths,[5,2]);
  runInNewContext("themeAssets.set('a',{image:{}});theme.sprites['projectile.4']={asset:'a',rect:[0,0,90,30],scale:2,anchor:[.5,.5],rotationOffset:0}",w);
  w.paintProjectile(4,0,0,0,null,true);
  assert.equal(arcs.at(-1),24);
  assert.deepEqual(scales,[[48/45,48/45]]);
});

test('arena bullets use the firing team colour and leave unassigned artwork unchanged',()=>{
  const colours=[];
  const ctx={beginPath(){},arc(){},save(){},restore(){},translate(){},rotate(){},scale(){},
    fill(){colours.push(this.fillStyle)}};
  const w={ctx,structuredClone};
  for(const f of ['projectiles','theme'])runInNewContext(readFileSync(new URL('../shared/'+f+'.js',import.meta.url),'utf8'),w);
  for(const code of [0,3]){
    for(const team of ['r','b',undefined])w.paintProjectile(code,0,0,0,null,false,team);
  }
  assert.deepEqual(colours.filter((_,i)=>i%2===0),['#ff796e','#64baff','#ffdf89','#ff796e','#64baff','#ffdf89']);
});

test('client sprite sizes stay separate from projectile hitboxes',()=>{
  const {projectileArtSize,projectileRadius,weapons}=settings;
  assert.equal(weapons[2],'Flashbang');
  assert.deepEqual(weapons.map((_,i)=>projectileArtSize(i)),[11,30,30,11,48,11,30,5,8,50]);
  assert.equal(projectileRadius(9),6);
  assert.equal(projectileArtSize(4,{match_bomb_size:.6}),63);
  assert.equal(projectileRadius(4,{match_bomb_size:.6}),30);
  assert.equal(projectileRadius(4,{match_bomb_size:-1}),22.5);
});
