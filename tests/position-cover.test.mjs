import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const src=['position-cover','vendor/visibility-model','region-view','cover-ui'].map(name=>
  readFileSync(new URL('../map-analyser/'+name+'.js',import.meta.url),'utf8')).join('\n');
const {VisibilityModel,PositionCover,RegionView,CoverUI}=runInNewContext(src+'\n;({VisibilityModel,PositionCover,RegionView,CoverUI})',{setTimeout,performance});
const square=['.......','.......','.......','...#...','.......','.......','.......'];
function ids(r,x,y){
  return r.memberships[r.labels[Math.floor(y*r.scale)*r.width*r.scale+Math.floor(x*r.scale)]];
}
for(const classification of ['shared-face','witness']){
  const shared=classification==='shared-face';
  test(classification+' reproduces the four isolated-square positions and their overlap',async()=>{
    const model=new VisibilityModel(square);
    const r=await model.analyse({classification});
    assert.equal(r.regions.length,4);
    assert.equal(r.maxDepth,2);
    assert.equal(r.zones.length,8);
    assert.equal(r.zones.reduce((sum,z)=>sum+z.area,0),48);
    for(const zone of r.zones){
      assert.equal(zone.area,(zone.ids.length===2)===shared?9:3);
    }
    assert.equal(r.overlapArea,shared?36:12);
    assert.equal(r.uncoveredArea,0);
    assert.equal(ids(r,3.5,1.5).length,shared?1:2);
    assert.equal(ids(r,5.5,1.5).length,shared?2:1);
    for(const region of r.regions){
      assert.equal(region.area,shared?21:15);
      assert.ok(ids(r,...region.representative).includes(region.id));
      assert.equal(r.signatures[region.signature].length,shared?1:2);
    }
    assert.equal(CoverUI.midpoints(r).length,4);
    const view=await model.inspectRegion(structuredClone(r),0);
    assert.ok(view.isovist.viewpointCount>0);
    assert.ok(view.edges.every(edge=>ids(r,...edge.point).includes(0)));
  });
  test(classification+' matches exhaustive connected subsets, including contained and duplicate candidates',async()=>{
    // A chain with no single witness for all three faces, and a disconnected copy.
    const signatures=[[0],[0,1],[1],[1,2],[2],[0,1],[0,1,2]];
    const regions=signatures.map((_,id)=>({id,signature:id,area:1,representative:[id+.5,.5],
      neighbours:[id-1,id+1].filter(n=>id<6&&n>=0&&n<6)}));
    const base={width:7,height:1,scale:1,faces:[0,1,2],signatures,regions,boundaries:[]};
    const r=await PositionCover.build(base,{classification,frame:'include'},()=>{},()=>false);
    const groups=[];
    for(let start=0;start<6;start++)for(let end=start;end<6;end++){
      const slice=signatures.slice(start,end+1);
      const valid=shared?slice[0].some(f=>slice.every(a=>a.includes(f))):
        slice.some(a=>slice.flat().every(f=>a.includes(f)));
      if(valid)groups.push([start,end]);
    }
    const maximal=groups.filter(([a,b])=>!groups.some(([c,d])=>c<=a&&d>=b&&d-c>b-a));
    maximal.push([6,6]);
    const expected=maximal.map(([a,b])=>Array.from({length:b-a+1},(_,i)=>a+i).join(',')).sort();
    const actual=Array.from(r.regions,p=>regions.filter(a=>r.memberships[a.id].includes(p.id)).map(a=>a.id).join(',')).sort();
    assert.deepEqual(actual,expected);
  });
}
test('a membership region merges adjacent atoms but excludes a disconnected match',async()=>{
  // The extra face 2 adds no maximal position. Face 1 separates two patches of 0.
  const signatures=[[0],[0,2],[0,1],[0],[1]];
  const regions=signatures.map((_,id)=>({id,area:1,signature:id,representative:[id+.5,.5],
    neighbours:[[1],[0,2],[1,3,4],[2],[2]][id]}));
  const base={width:4,height:2,scale:1,labels:[0,1,2,3,-1,-1,4,-1],regions,signatures,
    faces:[0,1,2],boundaries:[[1,0,1,1],[2,0,2,1],[3,0,3,1],[2,1,3,1]]};
  const r=await PositionCover.build(base,{classification:'shared-face',frame:'include'},()=>{},()=>false);
  const [a,b,c,d]=Array.from(r.zoneByAtom);
  assert.equal(a,b);
  assert.notEqual(a,d);
  assert.deepEqual(r.zones[a].ids,r.zones[d].ids);
  assert.equal(r.zones[a].area,2);
  assert.equal(r.zones[c].ids.length,2);
  assert.deepEqual(r.boundaries,base.boundaries.slice(1));
  const identity=x=>x;
  const overlay=RegionView.overlay(r,{zone:r.zones[a]},identity,identity,.5);
  assert.match(overlay,/d="M2 0L2 1"/);
  assert.doesNotMatch(overlay,/M3 0/);
});

test('combined visibility counts a mask once per position and dims unrelated fills',()=>{
  const counts=new Uint32Array(3);
  for(const alpha of [[255,128,0],[255,127,0]]){
    RegionView.accumulate(counts,alpha.flatMap(a=>[0,0,0,a]));
  }
  assert.deepEqual([...counts],[2,1,0]);
  assert.deepEqual(Array.from(RegionView.colour(1,3)),[80,142,255]);
  assert.deepEqual(Array.from(RegionView.colour(3,3)),[255,210,78]);
  const r={memberships:[[0],[1]],maxDepth:1,boundaries:[],
    rectangles:[0,1].map(region=>({region,x:region,y:0,w:1,h:1}))};
  const svg=CoverUI.overlay(r,x=>x,y=>y,1,.5,0,null,false,null);
  assert.match(svg,/fill-opacity="1".*fill-opacity="0.05"/);
});

test('frame choice, empty exposure and cancellation are explicit',async()=>{
  const model=new VisibilityModel(['#####','#...#','#...#','#####']);
  const shared=await model.analyse({classification:'shared-face'});
  assert.equal(shared.uncoveredArea,6);
  assert.equal(shared.regions.length,0);
  const all=await model.analyse({classification:'shared-face',frame:'include'});
  assert.equal(all.regions.length,1);
  assert.equal(all.signatures[0].length,4);
  const witness=await model.analyse({classification:'witness',radius:0});
  assert.equal(witness.regions.length,1);
  assert.equal(witness.signatures[0].length,0);
  await assert.rejects(model.analyse({classification:'witness'},()=>{},()=>true),/cancelled/);
});
