import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {deflateSync} from 'node:zlib';
import {webcrypto} from 'node:crypto';
import measurements from '../projectile-analyser/measure.js';
import decoder from '../replay-player/decode.js';

const grid=[[1,1,1],[1,0,1],[1,1,1]];
const shot=[{x:135,y:120},{x:194,y:150},{x:135,y:180}];
const packet={timeOffset:0,data:[0,0,0,0,0,1,0,3,...shot.flatMap(({x,y})=>[0,0,x,y,0])]};
const replay={replayVersion:'1.0.2',eventBuffer:[{event:'welcome',timeOffset:0,data:{map:{map:grid}}}],binaryBuffer:[packet]};
test('reflection geometry rejects corners, missing walls and non-reflections',()=>{
  const count=(points,map=grid)=>{
    const hits=[];
    measurements.contacts(map,points,(kind,gap)=>hits.push([kind,gap]));
    return hits.filter(([kind])=>kind==='bounce');
  };
  assert.deepEqual(count(shot),[['bounce',6]]);
  assert.deepEqual(count(shot.map(({x,y})=>({x:y,y:x}))),[['bounce',6]]);
  assert.deepEqual(count(shot.map(p=>({...p,y:p.y-40}))),[]);
  assert.deepEqual(count(shot,[[1,1,1],[1,0,0],[1,1,1]]),[]);
  assert.deepEqual(count([...shot.slice(0,2),{x:260,y:180}]),[]);
});
test('signed floor correction and sparse evidence',()=>{
  const a=measurements.sample(replay,decoder.decodeFrame);
  assert.equal(a.groups['0-bounce'].hist[5],1);
  assert.equal(measurements.report([a])[0].radius,null);
  const left={...packet,data:packet.data.slice(0,8).concat(shot.flatMap(({x,y})=>[0,0,299-x,y,0]))};
  const b=measurements.sample({...replay,binaryBuffer:[left]},decoder.decodeFrame);
  assert.equal(b.groups['0-bounce'].hist[5],1);
});
test('trailer detection validates the whole replay',()=>{
  const frames=Array.from({length:45},()=>({timeOffset:0,data:[0,0,0,0,0,120]}));
  const parse=()=>measurements.sample({...replay,binaryBuffer:frames},decoder.decodeFrame);
  assert.equal(parse().trailer,true);
  frames[33].data.push(80);
  assert.throws(parse,/Inconsistent/);
});
test('worker processes compressed files, skips duplicates and recovers from malformed files',async()=>{
  let output;
  const ctx={Blob,DecompressionStream,crypto:webcrypto,importScripts(){},postMessage:m=>output=m};
  for(const path of ['shared/projectiles.js','shared/storage.js','replay-player/archive.js','replay-player/decode.js','projectile-analyser/measure.js','projectile-analyser/worker.js']){
    runInNewContext(readFileSync(new URL('../'+path,import.meta.url),'utf8'),ctx);
  }
  const file=new Blob([deflateSync(JSON.stringify(replay))]);
  await ctx.onmessage({data:[file,file,new Blob(['broken'])]});
  assert.equal(output.totals.replays,1);
  assert.equal(output.totals.duplicates,1);
  assert.equal(output.totals.failed,1);
  assert.equal(output.rows[0].weapon,'Regular');
  assert.equal(output.rows[0].count,1);
});

test('a linear penetration model recovers its grazing radius',()=>{
  const groups={'0-bounce':{hist:{2:5,5:5},n:10,x:5,y:40,xx:3.125,xy:17.5}};
  const [row]=measurements.report(Array.from({length:5},()=>({groups})));
  assert.equal(row.radius,6);
  assert.equal(row.count,50);
  assert.equal(row.fitCount,50);
});

test('reference results render in units and blocks and can be rescanned',async()=>{
  const elements={units:{value:'1'}};
  const get=id=>elements[id]??={};
  const table={replaceChildren(){this.rows=[]},insertRow(){
    const row={cells:[],insertCell(){const cell={};this.cells.push(cell);return cell}};
    this.rows.push(row);return row;
  }};
  const src=file=>readFileSync(new URL('../projectile-analyser/'+file,import.meta.url),'utf8');
  let ready,request;
  const ctx={document:{getElementById:get,querySelector:()=>table},
    BT:{recent(){}},BTPage:{waitFor(job){ready=job}},
    fetch:async file=>({json:()=>JSON.parse(src(file.split('?')[0]))}),
    Worker:class{postMessage(files){request=files}terminate(){}}
  };
  runInNewContext(src('app.js'),ctx);
  await ready;
  assert.equal(table.rows.length,10);
  assert.equal(table.rows[0].cells[4].textContent,'5.6');
  get('units').value='100';
  get('units').onchange();
  assert.equal(table.rows[0].cells[4].textContent,'0.056');
  const file={name:'test.btnks'};
  get('files').onchange({target:{files:[file]}});
  assert.equal(request[0],file);
  get('cancel').onclick();
  assert.equal(get('pick').disabled,false);
});
