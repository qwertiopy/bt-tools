import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const src=['position-cover','vendor/visibility-model','cover-ui'].map(name=>
  readFileSync(new URL('../map-analyser/'+name+'.js',import.meta.url),'utf8')).join('\n');
const {VisibilityModel,PositionCover,CoverUI}=runInNewContext(src+'\n;({VisibilityModel,PositionCover,CoverUI})',{setTimeout,performance});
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
