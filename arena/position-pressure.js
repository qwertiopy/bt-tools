// Value an opponent's reachable alternatives. Geometry is cached per
// observation, readiness and protection are evaluated at each arrival tick.
function positionPressure({start,opponent,allies,others=[],access,zone,speeds,charge,position,counter}){
  const origin=zone?.(start),cache=new Map();
  function lane(p,q,weapon){
    const route=access(p,q,weapon.code,weapon.limit);
    if(!route)return;
    const flight=weapon.code===7?0:route.ticks??Math.max(1,Math.ceil((route.length-20)*120/speeds[weapon.code]));
    return {time:flight+weapon.warmup,
      weight:(route.bank ? .75 : 1)*(.75+.25*route.coverage)};
  }
  function inspect(point){
    const id=zone?.(point);
    return {id,exit:id!==origin,lanes:allies.map(ally=>({ally}))};
  }
  function value(point,t){
    const key=point.x+'/'+point.y;
    if(!cache.has(key))cache.set(key,inspect(point));
    const {id,exit,lanes}=cache.get(key);
    let support=0,risk=0,earliest=Infinity;
    for(const entry of lanes){
      const {ally}=entry;
      if(position&&ally.ready<=t){
        if(entry.back===undefined)entry.back=lane(ally.point,point,ally)||null;
        const {back}=entry;
        if(back&&t+back.time>=start.shield)support+=back.weight/(1+back.time/charge);
      }
      // Count only shots the opponent can initiate from this cell now.
      // A protected teammate is vulnerable if protection ends in flight.
      if(!counter||opponent.ready>t)continue;
      if(entry.out===undefined)entry.out=lane(point,ally.point,opponent)||null;
      const {out}=entry;
      if(!out||out.time+t<ally.point.shield)continue;
      const exposed=out.time+t<=ally.locked;
      const danger=out.weight*(exposed?2:1)/(1+out.time/charge);
      risk=Math.max(risk,danger);
      earliest=Math.min(earliest,t+out.time);
    }
    // Cover is worth most when nobody can punish the exit. An opponent
    // only needs one good return angle, even if it exposes multiple allies.
    return {id,exit,risk,earliest,cover:1/(1+support)};
  }
  // A sniper cannot move during warmup. A return shot can invalidate the
  // charge even when its own target would have no escape at release.
  function chargeRisk(shooter,delay){
    if(!counter)return 0;
    let risk=0;
    for(const enemy of [opponent,...others]){
      if(enemy.ready+enemy.warmup>=delay+charge)continue;
      const path=lane(enemy===opponent?start:enemy.point,shooter,enemy);
      if(!path)continue;
      const hit=Math.max(delay,enemy.ready)+path.time;
      if(hit<delay+charge&&hit>=shooter.shield)risk=Math.max(risk,path.weight);
    }
    return risk*counter;
  }
  return {value,position,counter,chargeRisk};
}
if(typeof module!=='undefined')module.exports=positionPressure;
