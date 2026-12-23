import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const src=['matrix','matrix-file','trajectory','bounce','position-cover','vendor/visibility-model']
  .map(name=>readFileSync(new URL('../map-analyser/'+name+'.js',import.meta.url),'utf8')).join('\n');
const {PositionMatrix:M,MatrixFile:F,VisibilityModel}=runInNewContext(src+
  '\n;({PositionMatrix,MatrixFile,VisibilityModel})',{performance,setTimeout,Blob,Response,
  CompressionStream,DecompressionStream,TextEncoder,TextDecoder});
const grid=['.......','.......','...#...','.......','.......'];
const model=new VisibilityModel(grid);
const cover=()=>model.analyse({classification:'witness',minSize:.125});
test('coverage distinguishes partial, full and single viewpoint coverage',()=>{
  assert.equal(M.coverage(1,4).fraction,.25);
  assert.equal(M.coverage(0xc3,4).fraction,1);
  assert.equal(M.coverage(0xc3,4).common,false);
  assert.equal(M.coverage(0xf000,4).common,true);
  assert.equal(M.crossfire(1,1<<15),22.5);
  assert.equal(M.crossfire(1,1<<8),180);
});
test('matrix stores direct and bank routes, applies total distance and skips blocked pairs',()=>{
  const r={grid:['.....','.....','.....'],width:5,height:3,scale:2,shotRadius:0,
    labels:new Int32Array(60).fill(-1),regions:[{},{}],memberships:[[0],[1]]};
  r.labels[22]=0;r.labels[26]=1;
  function lookup(options){
    const current={...r,...options},e=M.create(current);
    return M.lookup({...current,faces:new VisibilityModel(current.grid).faces},[e.row(0)],e.points,0,1);
  }
  const h=lookup({});
  assert.equal(h.direct,1);
  assert.equal(h.bounce,1);
  assert.equal(h.faces.length,4);
  assert.equal(h.min,2);
  assert.equal(h.max,5.5);
  assert.equal(lookup({radius:2.2}).bounce,0);
  assert.equal(lookup({radius:1.5}),null);
  assert.equal(lookup({grid:['..#..','..#..','..#..']}),null);
});
test('compressed matrix restores positions, missing rows, completed rows and resume geometry',async()=>{
  const r=await cover(),engine=M.create(r),rows=[engine.row(0),null,new Uint8Array()];
  const file=await F.pack({grid},r,rows);
  const restored=await F.unpack(file,JSON.parse);
  assert.deepEqual([...restored.r.labels],[...r.labels]);
  assert.deepEqual([...restored.r.zoneByAtom],[...r.zoneByAtom]);
  assert.equal(restored.r.minSize,.125);
  assert.equal(restored.r.classification,'witness');
  assert.equal(restored.rows[1],null);
  assert.equal(restored.rows[2].length,0);
  assert.deepEqual([...restored.rows[0]],[...rows[0]]);
  assert.deepEqual([...M.create(restored.r).row(1)],[...engine.row(1)]);
  await assert.rejects(F.unpack(file,()=>({grid:['..']})));
  await assert.rejects(F.unpack(file.slice(0,file.size-4),JSON.parse));
  await assert.rejects(F.unpack(await F.pack({grid},r,[new Uint8Array([255])]),JSON.parse));
});
