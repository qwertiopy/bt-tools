const sim=Arena.forMap({map:Array.from({length:11},()=>Array(11).fill(0)),blue_spawns:[[550,550]],red_spawns:[[150,550]]});
for(const i of [0,1]){
 const s=sim.create({role:'spectate',blueBots:1,redBots:1,followDistance:4,cycle:[[7]]});
 const shooter=s.bots[i],target=s.bots[1-i];target.wait=200;
 for(let t=1;t<=120;t++){
 sim.step(s,{x:0,y:0});
 if([59,60,120].includes(t))document.body.append('Tick '+t+' charge '+shooter.lock?.time+' y '+target.y+' dodge '+target.dodging+' score '+s.score,document.createElement('br'));
 }
}