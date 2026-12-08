// The Workshop save belongs to this addon. Guests keep a session-only profile.
const hubGuests=new Map();
function hubProfile(c) {
  const slot=c.GetPlayerSlot();
  let profile;
  if(slot===0)profile=store.data.hub??={};
  else {if(!hubGuests.has(slot))hubGuests.set(slot,{});profile=hubGuests.get(slot);}
  profile.schema=1;
  if(!Array.isArray(profile.history))profile.history=[];
  if(!Array.isArray(profile.favorites))profile.favorites=[];
  if(!Array.isArray(profile.programs))profile.programs=[];
  profile.lang=profile.lang==="en"?"en":"ru";
  profile.role=profile.role||"universal";
  return profile;
}
function hubPersist(c) {
  if(c.GetPlayerSlot()!==0)return true;
  return store.flush();
}
function hubEpoch() {
  try {const t=Date.now();return Number.isFinite(t)&&t>1600000000000?t:null;} catch {return null;}
}
function hubRecord(c,result,throwBlock) {
  if(!c?.IsValid() || c.IsBot())return;
  const profile=hubProfile(c);
  profile.serial=(profile.serial||0)+1;
  const row={id:MAP_DATA.map+"-"+profile.serial,at:hubEpoch(),map:MAP_DATA.map,module:result.module,
    mode:result.mode,exerciseId:result.exerciseId||result.mode,success:result.success===true,elapsed:Math.max(0,Number(result.elapsed)||0)};
  for(const key of ["shots","hits","kills","hs","revision"])if(result[key]!==undefined)row[key]=result[key];
  row.observations=result.observations||{};
  profile.history.push(row);
  if(profile.history.length>700)profile.history.splice(0,profile.history.length-700);
  hubPersist(c);
  if(typeof hubProgramResult==="function")hubProgramResult(c,row,throwBlock);
  log("HUB_RESULT "+JSON.stringify(row));
  return row;
}
function hubUtilityResult(c,lineup,error,tolerance,throwBlock) {
  if(typeof field!=="undefined"){
    const totals=hubProfile(c).fieldTotals??={};
    const r=totals[lineup.id]??={hits:0,tries:0};
    r.tries++;if(error<=tolerance)r.hits++;
  }
  const state=nades.st(c.GetPlayerSlot());
  hubRecord(c,{module:"utility",mode:state.hubUtilityMode||"learn",exerciseId:lineup.id,success:error<=tolerance,
    elapsed:Math.max(0,now()-(state.hubSelectedAt??now())),revision:lineup.recipeHash,
    observations:{error:round(error),tolerance}},throwBlock);
}
const hubClamp=n=>Math.max(0,Math.min(100,n));
const hubMean=list=>list.length?list.reduce((a,b)=>a+b,0)/list.length:null;
function hubScores(rows) {
  const samples={aim:[],movement:[],reaction:[],utility:[],positioning:[],prefire:[],sense:[],consistency:[]};
  for(const r of rows) {
    const obs=r.observations||{};
    if(r.shots>0 && r.hits!==undefined)samples.aim.push(hubClamp(100*r.hits/r.shots));
    if(obs.stoppedShots!==undefined && r.shots>0)samples.movement.push(hubClamp(100*obs.stoppedShots/r.shots));
    if(obs.shotsMeasured>0 && Number.isFinite(obs.groundedStationaryShots))samples.movement.push(hubClamp(100*obs.groundedStationaryShots/obs.shotsMeasured));
    if(r.mode==="counter_strafe"&&r.shots>0&&Number.isFinite(obs.value))samples.movement.push(hubClamp(100*obs.value/r.shots));
    const rt=obs.reactionMs??obs.firstHitMs??(r.mode==="reaction"&&obs.unit==="ms"?obs.value:null);
    if(rt>0)samples.reaction.push(hubClamp(100*(900-rt)/720));
    if(r.module==="utility")samples.utility.push(r.success?100:0);
    if(r.module==="prefire"){
      if(obs.targets>0)samples.prefire.push(hubClamp(100*r.kills/obs.targets));
      if(Number.isFinite(obs.damageTaken)&&obs.returnFire===true)samples.positioning.push(hubClamp(100-obs.damageTaken));
    }
    if(r.module==="sense")samples.sense.push(r.success?100:0);
  }
  const recent=rows.filter(r=>r.module==="utility" && Number.isFinite(r.observations?.error)&&r.observations?.tolerance>0);
  const groups={};
  for(const r of recent)(groups[r.exerciseId]??=[]).push(hubClamp(100*r.observations.error/r.observations.tolerance));
  for(const vals of Object.values(groups)){
    if(vals.length<3)continue;
    const mean=hubMean(vals),sd=Math.sqrt(hubMean(vals.map(v=>(v-mean)**2)));
    samples.consistency.push(hubClamp(100-2*sd));
  }
  const skills={};
  for(const [k,vals] of Object.entries(samples))skills[k]=vals.length?Math.round(hubMean(vals)):null;
  const known=Object.values(skills).filter(Number.isFinite);
  return {skills,overall:known.length?Math.round(hubMean(known)):null,coverage:known.length,count:rows.length};
}
function hubWindow(profile,days,prior=false) {
  const end=hubEpoch();if(!end)return [];
  const width=days*86400000,hi=end-(prior?width:0),lo=hi-width;
  return profile.history.filter(row=>row.at>lo&&row.at<=hi);
}
function hubBest(rows){
  const best=new Map();
  for(const r of rows){
    if(!r.success)continue;
    const o=r.observations||{},a=r.module==="aim";
    const key=[r.map,r.module,r.mode,r.exerciseId,r.revision||"",a?JSON.stringify(o.settings||{}):""].join("|");
    const metric=r.module==="utility"?o.error:a?o.value:r.elapsed;
    if(!Number.isFinite(metric))continue;
    const rank=a&&o.unit!=="ms"?-metric:metric,prev=best.get(key);
    if(!prev||rank<prev.rank)best.set(key,{rank,r});
  }
  return Array.from(best.values(),x=>x.r);
}
