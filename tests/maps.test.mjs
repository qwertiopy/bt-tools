import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {Script,runInNewContext} from 'node:vm';
const read=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8').replace(/\r\n/g,'\n');

const model=runInNewContext(read('map-analyser/vendor/map-model.js')+'\nMapEditorModel',{structuredClone,TextEncoder,TextDecoder});
const convert=runInNewContext(read('map-editor/vendor/mapConverter.js')+'\nfromBlockTanksToTilemap',{TileMap:{rotation_types:{UP:0}}});
const parseCopy=runInNewContext(read('shared/map-text.js')+'\nparseCopiedMap');

test('copied page assignment imports as JSON with HTML tab and stray trailing slash',()=>{
  const source=read('tests/fixtures/blocktanks-31x31.json').trim();
  for(const text of [source,'&#x9;\t\tlet blockTanksMap = '+source+';\\','const blockTanksMap='+source+';']){
    const game=parseCopy(text);
    assert.deepEqual(JSON.parse(JSON.stringify(game)),JSON.parse(source));
    const doc=convert(game);
    assert.deepEqual([doc.width,doc.height],[31,31]);
    assert.equal(doc.layers[1][1][1],'roof');
    assert.equal(doc.layers[6][1][1],'weapon');
    assert.equal(model.analysisGrid(model.fromLevel(game)).length,31);
  }
});
test('paste rejects page code, unrelated JSON and incomplete assignments',()=>{
  for(const text of ['let blockTanksMap = {"map":[]}; alert(1)','let blockTanksMap = {"map":','{}','<script>let blockTanksMap={}</script>'])
    assert.throws(()=>parseCopy(text));
});

test('analyser links to the full editor without carrying the old embedded editor',()=>{
  for(const name of ['explorer','viewer']){
    const source=read('map-analyser/vendor/'+name+'.html');
    assert.match(source,/id="ta-editor-open" href="\.\.\/\.\.\/map-editor\/"/);
    assert.doesNotMatch(source,/editorDocument|ta-editor-dialog|ta-editor-frame/);
  }
});

test('vendored map tools match the imported snapshot and parse without the sibling repos',()=>{
  for(const [name,sha] of Object.entries(JSON.parse(read('tools/map-sources.json')).outputs)){
    const text=read(name);
    assert.equal(createHash('sha256').update(text).digest('hex'),sha,name);
    if(name.endsWith('.js'))new Script(text,{filename:name});
  }
});
test('game maps and layered editor files pass through the analyser',()=>{
  const sample={map:Array.from({length:10},(_,y)=>Array.from({length:14},(_,x)=>!x||!y||x===13||y===9?1:0)),
    portals:[[550,550,2,1],[650,550,2,1]],roof_spawns:[[350,350]],red_spawns:[[350,350]],
    ffa_spawns:[[350,350]],force_field_spawns:[[850,550,250]],control_points:[[950,550,600,100]]};
  const game=process.env.BT_TEST_MAP?JSON.parse(process.env.BT_TEST_MAP):sample;
  const native=convert(game);
  native.rotations[6][5][5]=3;
  assert.equal(native.rotations[0][5][5],0);
  assert.equal(native.rotations[6][4][5],0);
  const doc=JSON.parse(JSON.stringify(native));
  const roundtrip=model.toLevel(model.fromLevel(doc),'tilemap');
  assert.deepEqual(JSON.parse(JSON.stringify(roundtrip)),doc);
  assert.deepEqual(Array.from(model.analysisGrid(model.fromLevel(game))),Array.from(model.analysisGrid(model.fromLevel(doc))));
});
