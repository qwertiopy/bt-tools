importScripts('vendor/visibility-model.js','trajectory.js','bounce.js','matrix.js');
self.onmessage=({data:{result,ids}})=>{
  try{
    const engine=PositionMatrix.create(result);
    for(const id of ids){
      const row=engine.row(id);
      self.postMessage({id,row},[row.buffer]);
    }
    self.postMessage({done:true});
  }catch(error){self.postMessage({error:error.message})}
};
