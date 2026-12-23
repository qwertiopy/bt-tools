import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import Arena from '../arena/simulation.js';

const source=['trajectory','bounce','position-cover','cover-ui','vendor/visibility-model']
  .map(name=>readFileSync(new URL('../map-analyser/'+name+'.js',import.meta.url),'utf8')).join('\n');
const {Bounce,VisibilityModel,CoverUI}=runInNewContext(source+'\n;({Bounce,VisibilityModel,CoverUI})',{setTimeout,performance});
const room=new VisibilityModel(['.....','.....','.....']);
const close=(x,y)=>assert.ok(Math.abs(x-y)<1e-7,x+' vs '+y);

test('finite mirrors give all four routes, with clockwise aim and combined path limit',()=>{
  const p=[1,1],q=[3,1];
  const paths=Bounce.create(room).routes(p,q);
  assert.equal(paths.length,5);
  const top=paths.find(r=>r.q?.[1]===0);
  close(top.angle,315);
  close(top.q[0],2);
  close(top.length,Math.sqrt(8));
  assert.equal(Bounce.create(room,0,2.82).routes(p,q).length,1);
  assert.equal(Bounce.create(room,0,2.83).routes(p,q).length,2);
  assert.equal(Bounce.create(room,0,0).view(p).polygons.length,0);
  const shot=Bounce.create(room,.055).routes(p,q).find(r=>r.q?.[1]===.055);
  close(shot.length,Math.hypot(2,1.89));
});

test('regular and rapid bank angles reach the target in the Arena simulation',()=>{
  const sim=Arena.forMap({map:room.grid.map(row=>Array(row.length).fill(0)),blue_spawns:[[100,100]]});
  for(const ammo of [0,1])for(const path of Bounce.create(room,.055).routes([1,1],[3,1])){
    if(!path.q)continue;
    const game=sim.create({botCount:2});
    for(const bot of game.bots)bot.respawnTicks=500;
    game.ammo=ammo;
    sim.step(game,{x:0,y:0,fire:true,aimAngle:path.angle*Math.PI/180});
    let reached=false;
    for(let tick=0;tick<200&&game.shots.length;tick++){
      const shot=game.shots[0];
      if(shot.bounces===1&&Math.hypot(shot.x-300,shot.y-100)<12){reached=true;break}
      sim.step(game);
    }
    assert.ok(reached,'missed '+path.angle+'°');
  }
});

test('direct and reflected angle partitions each cover a full turn in a room',()=>{
  const e=Bounce.create(room),p=[1.27,1.13];
  const direct=e.view(p,'direct'),reflected=e.view(p,'reflected');
  for(const layer of [direct,reflected])close([...layer.widths.values()].reduce((a,b)=>a+b),2*Math.PI);
  assert.equal(direct.widths.size,4);
  assert.equal(reflected.widths.size,12);
  assert.equal(e.view(p).widths.size,16);
  assert.equal(e.signature(p,'reflected',90),'');
  assert.equal(Bounce.create(room,0,1.5).signature(p,'reflected',0),'');
  assert.ok(Bounce.create(room,0,1.5).view(p,'reflected').polygons.length);
});

function inside([x,y],poly){
  let odd=false;
  for(let i=0,j=poly.length-1;i<poly.length;j=i++){
    const [a,b]=poly[i],[c,d]=poly[j];
    if((b>y)!==(d>y)&&x<a+(c-a)*(y-b)/(d-b))odd=!odd;
  }
  return odd;
}
test('reflected shading agrees with target tracing around blockers and rounded corners',()=>{
  const model=new VisibilityModel(['..........','..#....#..','....#.....','..#..##...','..........']);
  for(const radius of [0,.055])for(const range of [null,4]){
    const e=Bounce.create(model,radius,range);
    for(const [i,j] of model.floor.slice(0,12)){
      const p=[i+.42,j+.56],view=e.view(p);
      for(const [x,y] of model.floor){
        const t=[x+.33,y+.42],paths=e.routes(p,t);
        assert.equal(view.reflected.some(poly=>inside(t,poly)),paths.some(path=>path.q),'reflected '+p+' to '+t);
        assert.equal(view.direct.some(poly=>inside(t,poly)),paths.some(path=>!path.q),'direct '+p+' to '+t);
      }
    }
  }
});
for(const classification of ['shared-face','witness'])for(const layer of ['reflected','combined']){
  test(classification+' preserves ordered '+layer+' signatures, region views and perimeter filtering',async()=>{
    const options={classification,layer,frame:'include',minSize:.5,shotRadius:.055};
    const r=await room.analyse(options);
    assert.equal(r.regions.length,1);
    const region=r.regions[0],ids=r.signatures[region.signature];
    assert.equal(ids.length,layer==='combined'?16:12);
    assert.match(CoverUI.details(r,region,String),/V\d+ → V\d+/);
    const view=await room.inspectRegion(r,0);
    assert.ok(view.isovist.polygons.length);
    assert.equal(view.edges.length,ids.length);
    assert.ok(view.edges.every(e=>e.segments.length));
    const empty=await room.analyse({...options,frame:'exclude'});
    assert.equal(empty.regions.length,0);
    assert.equal(empty.uncoveredArea,15);
  });
}
