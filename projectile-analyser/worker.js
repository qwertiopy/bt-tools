importScripts('../shared/projectiles.js?v=7','../shared/storage.js','../replay-player/archive.js','../replay-player/decode.js?v=6','measure.js');

onmessage=async({data:files})=>{
  const samples=[],seen=new Set();
  const totals={replays:0,duplicates:0,failed:0,trailer:0,frames:0,skipped:0,paths:0};
  for(const item of files){
    try{
      const file=item.kind==='file'?await item.getFile():item;
      if(file.size>128*1024*1024)throw Error('File too large');
      const fingerprint=await fileHash(file);
      if(seen.has(fingerprint))totals.duplicates++;
      else{
        seen.add(fingerprint);
        const input=file.stream().pipeThrough(new DecompressionStream('deflate'));
        const data=JSON.parse(await (await limitedBlob(input,128*1024*1024)).text());
        const result=sample(data);
        samples.push(result);
        totals.replays++;
        if(result.trailer)totals.trailer++;
        for(const key of ['frames','skipped','paths'])totals[key]+=result[key];
      }
    }catch(e){
      totals.failed++;
      totals.lastError=e.message.slice(0,120);
    }
    postMessage({done:totals.replays+totals.duplicates+totals.failed});
  }
  const rows=report(samples).map(row=>({...row,weapon:weapons[row.code]||'Type '+row.code}));
  if(totals.replays)delete totals.lastError;
  postMessage({totals,rows});
};
