// Accept copied BlockTanks assignments as data. Never run pasted JavaScript.
function mapText(text){
  if(text.length>8*1024*1024)throw Error('Map exceeds 8 MB.');
  return text.trim()
    .replace(/^(?:&#(?:x0*9|0*9);[ \t\r\n]*)+/i,'')
    .replace(/^(?:(?:let|const|var)\s+)?blockTanksMap\s*=\s*/,'')
    .replace(/(?:;\s*\\?|\\)\s*$/,'').trim();
}

function parseCopiedMap(text){
  let value;
  try{value=JSON.parse(mapText(text))}
  catch(e){
    if(!(e instanceof SyntaxError))throw e;
    throw Error('Paste the complete blockTanksMap assignment or its JSON object, without surrounding page code.');
  }
  if(!Array.isArray(value?.map)&&!Array.isArray(value?.layers))
    throw Error('Expected a BlockTanks map with a map or layers array.');
  return value;
}
