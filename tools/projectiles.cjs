// node tools/projectiles.cjs <replay folder> [report.json]
const fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib');
const {createHash}=require('node:crypto');
const {weapons}=require('../shared/projectiles.js');
const {decodeFrame}=require('../replay-player/decode.js');
const {sample,report}=require('../projectile-analyser/measure.js');
const [, ,dir,out]=process.argv;
if(!dir)throw Error('Provide a folder of .btnks replays.');
const samples=[],seen=new Set();
let duplicates=0,failed=0;
for(const file of fs.readdirSync(dir,{withFileTypes:true})){
  if(!file.isFile()||!/[.]btnks$/i.test(file.name))continue;
  try{
    const bytes=fs.readFileSync(path.join(dir,file.name));
    const hash=createHash('sha256').update(bytes).digest('hex');
    if(seen.has(hash)){duplicates++;continue}
    seen.add(hash);
    samples.push(sample(JSON.parse(zlib.inflateSync(bytes,{maxOutputLength:128*1024*1024})),decodeFrame));
  }catch(e){failed++;console.error('Skipped replay:',e.message.slice(0,100))}
}
const totals={replays:samples.length,duplicates,failed,trailer:samples.filter(s=>s.trailer).length};
for(const key of ['frames','skipped','paths'])totals[key]=samples.reduce((sum,r)=>sum+r[key],0);
const rows=report(samples).map(row=>({...row,weapon:weapons[row.code]||'Type '+row.code}));
console.log(totals);
for(const r of rows)if(r.primary)console.log(r.weapon,r.kind,r.files,r.count,r.edge,r.fit?.toFixed(3));
if(out)fs.writeFileSync(out,JSON.stringify({totals,rows},null,2)+'\n',{flag:'wx'});
