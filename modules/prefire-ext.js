// Optional extensions for the stock Prefire instance. The Game Sense lab owns another instance.
var prefireExt = (() => {
  let run, chain, crouchLease;
  const recorded=new WeakMap();
  const magazineGuns=new Set(Object.values(PLAYER_GUNS));
  const STEP=12, MIN_TRAVEL=38;
  const point=(x,y,z)=>({x,y,z});
  const lift=(p,h)=>point(p.x,p.y,p.z+h);
  const vector=(p,x,y)=>point(p.x+x,p.y+y,p.z);
  const norm=(x,y)=>Math.hypot(x,y);
  const span=(a,b)=>norm(a.x-b.x,a.y-b.y);
  const safeOwner=c=>c?.IsValid() && c.IsConnected();
  const bearing=(angle)=>((angle+180)%360+360)%360-180;
  const rounded=n=>Math.round(n*10)/10;
  function tracking(s) {
    if (run?.session===s && run.generation===s.generation) return run;
    if (run?.ammo) restoreAmmo(run);
    run={session:s,generation:s.generation,angles:new Map(),motion:new Map(),lastView:-1,lastSample:-1,
      lastMoving:-Infinity,lastSpeed:0,speeds:[],stoppedShots:0,movingShots:0,airShots:0,
      standingShots:0,shotsMeasured:0,crouchConfirmed:new Set(),crouchBlocked:0};
    return run;
  }
  function restoreAmmo(r) {
    const a=r?.ammo;
    if (!a || a.restored) return;
    a.restored=true;
    const owner=safeOwner(r.session.owner)?pawnOf(r.session.owner):null;
    for (const [weapon,before] of a.previous) {
      if (!owner || !weapon.IsValid() || weapon.GetOwner()!==owner) continue;
      weapon.SetClipAmmo(before.clip);
      weapon.SetReserveAmmo(before.reserve);
    }
  }
  function prepareAmmo(s,weapon,fromShot=false) {
    const per=s?.settings.roundsPerTarget;
    if (s?.phase!=="run" || !Number.isInteger(per) || per<=0) return;
    const r=tracking(s),p=pawnOf(s.owner);
    if (!p?.IsAlive()) return;
    const a=r.ammo??={total:per*s.targets.length,used:0,discarded:0,previous:new Map(),first:true,restored:false};
    if (a.restored) return;
    const gun=weapon??p.GetActiveWeapon();
    if (!gun || gun.GetOwner()!==p || gun.GetData().GetMaxClipAmmo()<=0) return;
    if (a.reload && a.reload.gun!==p.GetActiveWeapon()) a.reload=undefined;
    if (!a.previous.has(gun)) a.previous.set(gun,{clip:gun.GetClipAmmo(),reserve:gun.GetReserveAmmo()});
    const data=gun.GetData(),nativeClip=gun.GetClipAmmo();
    if (a.reload?.gun===gun && nativeClip>a.reload.clip) {
      a.discarded+=a.reload.clip;
      a.reload=undefined;
    }
    const remain=Math.max(0,a.total-a.used-a.discarded);
    const clip=Math.min(remain,a.first&&!fromShot?data.GetMaxClipAmmo():gun.GetClipAmmo());
    // March 2026 CS2 exposes reserve magazines for all guns in the Hub loadout.
    const magazine=magazineGuns.has(gun.GetClassName());
    const reserve=Math.min(data.GetMaxReserveAmmo(),magazine?Math.ceil((remain-clip)/data.GetMaxClipAmmo()):remain-clip);
    a.first=false;
    if (gun.GetClipAmmo()!==clip) gun.SetClipAmmo(clip);
    if (gun.GetReserveAmmo()!==reserve) gun.SetReserveAmmo(reserve);
    return a;
  }
  function reload(weapon) {
    const s=prefire.s,p=weapon?.GetOwner();
    if (s?.phase!=="run" || !s.settings.roundsPerTarget || !p || controllerOf(p)!==s.owner || !magazineGuns.has(weapon.GetClassName())) return;
    const a=prepareAmmo(s,weapon,true),clip=weapon.GetClipAmmo();
    if (a && a.total-a.used-a.discarded>clip && clip>0) a.reload={gun:weapon,clip};
  }
  function debitAmmo(s,weapon) {
    const a=prepareAmmo(s,weapon,true);
    if (!a) return;
    if (a.reload?.gun===weapon) a.reload=undefined;
    a.used++;
    if (a.used+a.discarded<a.total) return;
    weapon.SetClipAmmo(0);weapon.SetReserveAmmo(0);
    if (a.used+a.discarded!==a.total) return;
    const generation=s.generation;
    // Damage and the native kill event for this projectile can follow OnGunFire in the same tick.
    after(.09,()=>{
      if (prefire.s!==s || s.phase!=="run" || s.generation!==generation || s.kills>=s.targets.length) return;
      fail(s,"ammo_exhausted");
      prefire.stop(false);
      say("Патроны закончились · "+s.kills+"/"+s.targets.length);
    });
  }
  function angleState(r,index) {
    if (!r.angles.has(index)) r.angles.set(index,{index,exposed:false,seen:false,checked:false,lost:false,
      pendingSince:null,open:false,lastClear:0,checkedThisExposure:false,unexaminedPasses:0,firstSeen:null,firstCheck:null});
    return r.angles.get(index);
  }
  function floorAt(pawn,p) {
    const result=Instance.TracePlayer({player:pawn,start:lift(p,17.8),end:lift(p,-23),isDucked:false});
    if (result.startedInSolid || !result.didHit || result.normal.z<.72) return null;
    return lift(result.end,.16);
  }
  function sweep(pawn,from,to) {
    const r=Instance.TracePlayer({player:pawn,start:from,end:to,isDucked:false});
    return !r.startedInSolid && r.fraction>=.995;
  }
  function side(pawn,origin,dir,limit) {
    let last=origin;
    const points=[origin];
    for(let d=STEP;d<=limit;d+=STEP) {
      const projected=floorAt(pawn,vector(point(origin.x,origin.y,last.z),dir.x*d,dir.y*d));
      if (!projected || Math.abs(projected.z-last.z)>7 || !sweep(pawn,lift(last,1.1),lift(projected,1.1))) break;
      points.push(projected);last=projected;
    }
    return points;
  }
  function makeLane(pawn,target) {
    const origin=floorAt(pawn,tpos(target));
    if (!origin || span(pawn.GetAbsOrigin(),origin)>26) return null;
    const yaw=target[4]*Math.PI/180;
    let best=null;
    for(const turn of [Math.PI/2,Math.PI/3,2*Math.PI/3,0]) {
      const dir={x:Math.cos(yaw+turn),y:Math.sin(yaw+turn)};
      const left=side(pawn,origin,{x:-dir.x,y:-dir.y},84),right=side(pawn,origin,dir,84);
      const length=STEP*(left.length+right.length-2);
      if (length>=MIN_TRAVEL && (!best || length>best.length)) {
        const nodes=left.slice(1).reverse().concat(right);
        best={length,nodes,origin,dir};
      }
      if (length>=120) break;
    }
    return best;
  }
  function retire(m,pawn) {
    m.active=false;
    if (pawn?.IsValid() && pawn.IsAlive()) {
      pawn.Teleport({velocity:point(0,0,0)});
      pawn.SetMoveType(MOVE_NONE);
    }
  }
  function prepareMotion(r,b,pawn) {
    const key=b.target;
    let m=r.motion.get(key);
    if (m && m.pawn===pawn) return m;
    const lane=makeLane(pawn,r.session.targets[key]);
    m={pawn,lane,active:!!lane,tried:true,travel:0,maxDisplacement:0,reversals:0,blocked:false,last:pawn.GetAbsOrigin(),
      direction:1,progressAt:now(),best:Infinity};
    r.motion.set(key,m);
    if (lane) {
      m.direction=span(lane.origin,lane.nodes.at(-1))>=span(lane.origin,lane.nodes[0]) ? 1 : -1;
      pawn.SetMoveType(MOVE_WALK);
    }
    return m;
  }
  function moveSlot(r,b,pawn,t) {
    const m=prepareMotion(r,b,pawn);
    if (!m.active) return;
    const p=pawn.GetAbsOrigin(),lane=m.lane;
    const fromStart=span(p,lane.origin);
    m.maxDisplacement=Math.max(m.maxDisplacement,fromStart);
    m.travel+=span(p,m.last);m.last=p;
    const offset=Math.abs((p.x-lane.origin.x)*lane.dir.y-(p.y-lane.origin.y)*lane.dir.x);
    const near=lane.nodes.reduce((best,n)=>span(p,n)<span(p,best)?n:best,lane.nodes[0]);
    if (offset>17 || span(p,near)>26 || Math.abs(p.z-near.z)>18) {
      m.blocked=true;retire(m,pawn);return;
    }
    let goal=m.direction>0 ? lane.nodes.at(-1) : lane.nodes[0];
    let d=span(p,goal);
    if (d<8) {
      m.direction*=-1;m.reversals++;m.progressAt=t;m.best=Infinity;
      goal=m.direction>0 ? lane.nodes.at(-1) : lane.nodes[0];d=span(p,goal);
    }
    if (d+3<m.best) {m.best=d;m.progressAt=t;}
    if (t-m.progressAt>.72) {m.blocked=true;retire(m,pawn);return;}
    const scale=Math.min(95,Math.max(32,d*6))/Math.max(.1,d);
    const vel=pawn.GetAbsVelocity();
    pawn.Teleport({velocity:point((goal.x-p.x)*scale,(goal.y-p.y)*scale,vel.z)});
  }
  function hasLine(eye,ownerPawn,bot,aim) {
    const trace=Instance.TraceLine({start:eye,end:aim,ignoreEntity:ownerPawn,traceHitboxes:true});
    return trace.hitEntity===bot;
  }
  function observe(r,b,pawn,ownerPawn,t) {
    const w=angleState(r,b.target),eye=ownerPawn.GetEyePosition(),targetEye=pawn.GetEyePosition();
    const head=lift(targetEye,1),chest=lift(targetEye,-15);
    const aimed=hasLine(eye,ownerPawn,pawn,head) ? head : hasLine(eye,ownerPawn,pawn,chest) ? chest : null;
    if (!aimed) {
      w.pendingSince=null;
      if (w.open && t-w.lastClear>.26) {
        if (!w.checkedThisExposure) {w.unexaminedPasses++;w.lost=true;}
        w.open=false;w.checkedThisExposure=false;
      }
      return;
    }
    if (w.pendingSince===null) w.pendingSince=t;
    w.lastClear=t;
    const dx=aimed.x-eye.x,dy=aimed.y-eye.y,dz=aimed.z-eye.z;
    const angles=ownerPawn.GetEyeAngles();
    const yaw=Math.abs(bearing(Math.atan2(dy,dx)*180/Math.PI-angles.yaw));
    const pitch=Math.abs(bearing(-Math.atan2(dz,norm(dx,dy))*180/Math.PI-angles.pitch));
    const inView=yaw<=50 && pitch<=35;
    const checkCone=Math.max(2.2,Math.min(8,Math.atan2(14,Math.max(1,norm(dx,dy)))*180/Math.PI));
    if (t-w.pendingSince>=.075 || (yaw<=checkCone && pitch<=checkCone)) {w.open=true;w.exposed=true;}
    if (w.open && inView) {w.seen=true;if(w.firstSeen===null)w.firstSeen=rounded(t-r.session.startT);}
    if (w.open && yaw<=checkCone && pitch<=checkCone) {
      w.checked=true;w.checkedThisExposure=true;if(w.firstCheck===null)w.firstCheck=rounded(t-r.session.startT);
    }
  }
  function releaseCrouch(s) {
    if (!crouchLease || (s && crouchLease.s!==s)) return;
    const prior=crouchLease.prior;
    Console.SetConvar("bot_crouch",prior);
    if (Console.GetConvarBoolean("bot_crouch")===prior) crouchLease=undefined;
  }
  function crouch(s,r) {
    if (s.settings.variant!=="crouched") return;
    const present=bots();
    if (!present.length || present.some(c=>!s.bots.some(b=>b.c===c))) {releaseCrouch(s);return;}
    if (!crouchLease) {
      const prior=Console.GetConvarBoolean("bot_crouch");
      if (typeof prior!=="boolean") return;
      crouchLease={s,prior};
      Console.SetConvar("bot_crouch",true);
    }
    for (const b of s.bots) if (!b.done && !b.pending && b.target>=0 && pawnOf(b.c)?.IsDucked()) r.crouchConfirmed.add(b.target);
  }
  function blockUnready(s,pawn) {
    if (!s || s.phase!=="run" || s.settings.variant!=="crouched" || !pawn) return false;
    const b=s.bots.find(b=>!b.done && !b.pending && b.target>=0 && pawnOf(b.c)===pawn);
    if (!b) return false;
    const r=tracking(s);
    if (crouchLease?.s===s && pawn.IsDucked()) {r.crouchConfirmed.add(b.target);return false;}
    r.crouchBlocked++;
    return true;
  }
  function tick(t) {
    const s=prefire.s;
    if (run?.ammo && (run.session!==s || s?.phase!=="run" || run.generation!==s.generation)) restoreAmmo(run);
    if (crouchLease && (crouchLease.s!==s || s?.phase!=="run" || s.settings.variant!=="crouched")) releaseCrouch();
    if (chain && s!==chain.current) chain=undefined;
    if (!s || s.phase!=="run" || !safeOwner(s.owner)) {
      if (chain && s?.phase==="done" && (s.invalid || s.kills!==s.targets.length || !s.shots)) chain=undefined;
      return;
    }
    const r=tracking(s);
    const ownerPawn=pawnOf(s.owner);
    if (!ownerPawn?.IsAlive()) return;
    prepareAmmo(s);
    if (t-r.lastSample>=.03) {
      const v=ownerPawn.GetAbsVelocity();r.lastSpeed=norm(v.x,v.y);
      if (r.lastSpeed>45) r.lastMoving=t;
      r.lastSample=t;
      if (s.settings.variant==="dynamic") {
        let builtLane=false;
        for(const b of s.bots) {
          const p=pawnOf(b.c);
          if (b.done || b.pending || b.target<0 || !p?.IsAlive()) continue;
          if (r.motion.get(b.target)?.pawn!==p) {
            if (builtLane) continue;
            builtLane=true;
          }
          moveSlot(r,b,p,t);
        }
      }
    }
    if (t-r.lastView>=.09) {
      r.lastView=t;
      crouch(s,r);
      for(const b of s.bots) {
        const p=pawnOf(b.c);
        if (!b.done && !b.pending && b.target>=0 && p?.IsAlive()) observe(r,b,p,ownerPawn,t);
      }
    }
  }
  function moving(s,b) {
    if (s.settings.variant!=="dynamic" || s.phase!=="run" || b.target<0 || b.pending || b.done) return false;
    const state=run?.session===s && run.generation===s.generation && run.motion.get(b.target);
    // If a native collision stopped the run outside its origin, preserve that position.
    return !!state && (state.active || state.blocked);
  }
  function fire(weapon) {
    const s=prefire.s,p=weapon?.GetOwner();
    if (!s || s.phase!=="run" || !p || controllerOf(p)!==s.owner) return;
    debitAmmo(s,weapon);
    const r=tracking(s),v=p.GetAbsVelocity(),speed=norm(v.x,v.y);
    r.shotsMeasured++;r.speeds.push(speed);
    if (!p.GetGroundEntity()) r.airShots++;
    else if (speed<=15) {
      r.standingShots++;
      if (now()-r.lastMoving<=.28) r.stoppedShots++;
    } else r.movingShots++;
  }
  function observations(s) {
    const r=tracking(s),angles=[...r.angles.values()],motion=[...r.motion.values()];
    const speeds=r.speeds.slice().sort((a,b)=>a-b);
    const source=prefire.routes.find(route=>route.id===s.route.id)?.targets??s.route.targets;
    return {
      ...(r.ammo?{ammoBudget:r.ammo.total,ammoSpent:r.ammo.used,ammoDiscarded:r.ammo.discarded,
        ammoRemaining:Math.max(0,r.ammo.total-r.ammo.used-r.ammo.discarded)}:{}),
      assignedAngles:s.targets.length,encounteredAngles:angles.filter(v=>v.exposed).length,
      inViewAngles:angles.filter(v=>v.seen).length,checkedAngles:angles.filter(v=>v.checked).length,
      missedAngles:angles.filter(v=>v.exposed && !v.checked).length,
      missedPasses:angles.reduce((n,v)=>n+v.unexaminedPasses,0),
      missedSourceTargets:angles.filter(v=>v.exposed&&!v.checked).map(v=>source.indexOf(s.targets[v.index])+1).filter(id=>id>0),
      unseenAngles:s.targets.length-angles.filter(v=>v.exposed).length,
      shotsMeasured:r.shotsMeasured,groundedStationaryShots:r.standingShots,movingShots:r.movingShots,
      airborneShots:r.airShots,stoppedBeforeShot:r.stoppedShots,
      medianShotSpeed:speeds.length ? rounded((speeds[(speeds.length-1)>>1]+speeds[speeds.length>>1])/2) : null,
      movingTargets:motion.filter(m=>m.maxDisplacement>=12).length,
      stationaryFallbacks:motion.filter(m=>!m.lane || m.blocked).length,
      longestTargetTravel:rounded(motion.reduce((n,m)=>Math.max(n,m.maxDisplacement),0)),
      completePatrolReversals:motion.reduce((n,m)=>n+m.reversals,0),
      crouchConfirmedTargets:r.crouchConfirmed.size,blockedBeforeCrouch:r.crouchBlocked};
  }
  function launch(c) {
    const route=c.routes[c.legs.length];
    c.handoff=true;
    try {prefire.start(c.owner,route,{...c.options,variant:"map-chain",mode:"full"});}
    finally {c.handoff=false;}
    c.current=prefire.s;c.recorded=false;
  }
  function startChain(owner,firstId,options={}) {
    if (!safeOwner(owner) || (prefire.s && prefire.s.owner!==owner)) return false;
    const all=prefire.routes.slice();
    const index=firstId==null ? 0 : all.findIndex(route=>route.id===firstId);
    if (!all.length || index<0) return false;
    chain={owner,routes:all.slice(index).concat(all.slice(0,index)),options:{...options},legs:[],current:null};
    launch(chain);return true;
  }
  function record(s,row) {
    releaseCrouch(s);
    if (run?.session===s) restoreAmmo(run);
    if (recorded.get(s)===s.generation) return;
    recorded.set(s,s.generation);
    row.observations={...row.observations,...observations(s)};
    const c=chain;
    if (!c || c.current!==s || row.success!==true) {hubRecord(s.owner,row);return;}
    if (c.recorded) return;
    c.recorded=true;
    c.legs.push({route:s.route.id,kills:row.kills,shots:row.shots,hits:row.hits,hs:row.hs,elapsed:row.elapsed,
      observations:row.observations});
    if (c.legs.length<c.routes.length) {
      const next=c.routes[c.legs.length];
      say("Маршрут "+c.legs.length+"/"+c.routes.length+" завершён · "+next.name);
      after(.85,()=>{if (chain===c && prefire.s===s && s.phase==="done" && safeOwner(c.owner)) launch(c);});
      return;
    }
    chain=undefined;
    finishChain(c,true,"completed");
  }
  function finishChain(c,success,reason) {
    const sum=key=>c.legs.reduce((n,l)=>n+(l[key]||0),0);
    const totals={};
    for(const key of ["assignedAngles","encounteredAngles","inViewAngles","checkedAngles","missedAngles","unseenAngles",
      "missedPasses","shotsMeasured","groundedStationaryShots","movingShots","airborneShots","stoppedBeforeShot"])
      totals[key]=c.legs.reduce((n,l)=>n+(l.observations[key]||0),0);
    if(c.legs.some(l=>l.observations.ammoBudget!==undefined))
      for(const key of ["ammoBudget","ammoSpent","ammoDiscarded","ammoRemaining"])totals[key]=c.legs.reduce((n,l)=>n+(l.observations[key]||0),0);
    hubRecord(c.owner,{module:"prefire",mode:"map-chain",exerciseId:MAP_DATA.map+"/full-map",success,
      elapsed:sum("elapsed"),kills:sum("kills"),shots:sum("shots"),hits:sum("hits"),hs:sum("hs"),
      observations:{...totals,reason,routeCount:c.routes.length,completedRoutes:c.legs.filter(l=>!l.failed).map(l=>({route:l.route,kills:l.kills,
        elapsed:rounded(l.elapsed),missedAngles:l.observations.missedAngles})),incompleteRoute:c.legs.find(l=>l.failed)?.route??null}});
  }
  function fail(s,reason) {
    releaseCrouch(s);
    if (run?.session===s) restoreAmmo(run);
    if (!s || !safeOwner(s.owner)) return;
    const c=chain?.current===s ? chain : null;
    if (c?.handoff) return;
    if (c?.recorded && reason==="stop") {
      // A player cancelled during the short interval between completed routes.
      chain=undefined;finishChain(c,false,"stop_between_routes");return;
    }
    if (!["run","dead","done"].includes(s.phase) || recorded.get(s)===s.generation) return;
    recorded.set(s,s.generation);
    const details={...observations(s),reason,assignedTargets:s.targets.length,remainingTargets:Math.max(0,s.targets.length-s.kills)};
    const score={elapsed:Math.max(0,now()-s.startT),kills:s.kills,hits:s.hits,shots:s.shots,hs:s.hs,observations:details};
    if (!c) {
      hubRecord(s.owner,{module:"prefire",mode:s.settings.variant||s.mode,exerciseId:s.route.id,revision:s.route.revision,
        success:false,...score});return;
    }
    chain=undefined;c.legs.push({route:s.route.id,failed:true,...score});finishChain(c,false,reason);
    if (reason==="death") {
      const generation=s.generation;
      after(0,()=>{if(prefire.s===s && s.phase==="dead" && s.generation===generation)prefire.stop(false);});
    }
  }
  onTick(tick);
  return {moving,fire,reload,observations,record,fail,blockUnready,startChain,prepareAmmo,get chain(){return chain;}};
})();
