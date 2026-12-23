import {readFile,writeFile} from 'node:fs/promises';
import {basename} from 'node:path';
import Btnks from '../replay-player/encode.js';

const [input,flag,output,...rest]=process.argv.slice(2);
try{
  if(!input||!input.toLowerCase().endsWith('.json')||rest.length||
     (flag!==undefined&&(flag!=='-o'||!output?.toLowerCase().endsWith('.btnks'))))
    throw Error('Usage: node tools/encoder.mjs replay.json [-o replay.btnks]');
  const destination=output??input.replace(/\.json$/i,'.btnks');
  const data=JSON.parse(await readFile(input,'utf8'));
  const file=await Btnks.encode(data,basename(destination));
  await writeFile(destination,new Uint8Array(await file.arrayBuffer()),{flag:'wx'});
  console.log('Saved '+destination);
}catch(error){
  console.error('Encode failed: '+error.message);
  process.exitCode=1;
}
