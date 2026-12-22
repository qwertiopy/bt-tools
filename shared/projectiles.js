// Projectile hitbox radii, in replay units (100 units per block).
const weapons=Object.freeze(['Regular','Grenade','Flashbang','Rapid','Bomb','Shotgun','Rocket','Sniper','Minigun','Bottle']);
// Grenade and bottle are provisional. Flashbang retains the throwable estimate.
const projectileRadii=Object.freeze([5.5,6,6,5.5,22.5,5.5,7.5,2.5,5.5,6]);
// Client make_server_bullet sets sprite dimensions, independently of wall contact.
function projectileRadius(code,config){
  const size=config?.match_bomb_size;
  if(code===4&&Number.isFinite(size)&&size>0)return size*50;
  return projectileRadii[code]??8;
}
const spriteWidths=Object.freeze([11,30,30,11,null,11,30,null,8,50]);
function projectileArtSize(code,config){
  if(code===4)return projectileRadius(code,config)*2+3;
  if(code===7)return projectileRadius(code)*2; // Separate laser renderer.
  return spriteWidths[code]??11;
}
const spriteRadii=Object.freeze(weapons.map((_,code)=>projectileArtSize(code)/2));
function isThrowable(code){return code===1||code===2||code===9}
function projectileName(code){return weapons[code]||'Type '+code}
function projectileOptions(select,includePoint=false,radii=projectileRadii){
  for(const [code,radius] of radii.entries()){
    select.add(new Option(projectileName(code)+' · '+radius+' u radius',String(code)));
  }
  if(includePoint)select.add(new Option('Point · 0 u radius','point'));
}
if(typeof module!=='undefined')module.exports={weapons,projectileRadii,projectileRadius,projectileArtSize,spriteRadii};
