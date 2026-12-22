importScripts('visibility-model.js');importScripts('../position-cover.js');
self.onmessage=async e=>{try{const m=new VisibilityModel(e.data.grid,e.data.result.connectStraightEdges),views=e.data.cached;for(let i=0;i<2;i++)if(!views[i])views[i]=await m.inspectRegion(e.data.result,e.data.ids[i]);self.postMessage({views});}catch(error){self.postMessage({error:error.message});}};
