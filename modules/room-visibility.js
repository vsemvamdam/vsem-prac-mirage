// The loaded Mirage level owns this additive spawn group. Other map groups are untouched.
const roomVisibility = (() => {
  if (!HUB_ROOM) return {enter: () => false};
  const pending = new Map();
  const group = "vsem_hub_room";
  let shell, transition, requestedAt = 0, emptySince, nextCheck = 0, firstCheck, retryAfter = 0;

  function currentShell() {
    if (!shell?.IsValid()) {
      const found = Instance.FindEntityByName("vsem_hub_shell");
      shell = found?.GetClassName() === "func_brush" ? found : undefined;
    }
    return shell;
  }

  function near(entity) {
    if (!entity?.IsValid()) return false;
    const p = entity.GetAbsOrigin();
    const [x,y,z] = HUB_ROOM.start;
    // The radius encloses the far corners. Protect the headroom and a margin below the floor.
    return p.z >= z-110 && p.z <= z+250 && Math.hypot(p.x-x,p.y-y) <= HUB_ROOM.radius+64;
  }

  function occupied() {
    return Instance.GetAllPlayerControllers().some(c => {
      if (!c.IsValid() || !c.IsConnected()) return false;
      const p = c.GetPlayerPawn();
      if (p?.IsAlive()) return near(p);
      const observer = c.GetObserverPawn();
      return observer?.IsValid() && (near(observer) || near(observer.GetObserverTarget()));
    });
  }

  function requestGroup(load, t) {
    transition = load ? "loading" : "unloading";
    requestedAt = t;
    Console.ServerCommand((load ? "spawn_group_load " : "spawn_group_unload ") + group);
  }

  function readyFor(p) {
    const brush = currentShell();
    if (!brush || transition === "unloading") return false;
    const [x,y,z] = HUB_ROOM.start;
    const f = Instance.TraceLine({start:{x,y,z:z+12},end:{x,y,z:z-40},ignorePlayers:true});
    if (f.hitEntity !== brush || !f.didHit || f.startedInSolid || f.normal.z < .7) return false;
    const hull = Instance.TracePlayer({start:{x,y,z:f.end.z+2},player:p,isDucked:false});
    return !hull.startedInSolid;
  }

  function update(t) {
    if (t < nextCheck) return;
    if (firstCheck === undefined) firstCheck = t;
    const present = !!currentShell();
    if (transition && (present === (transition === "loading") || t-requestedAt > 2)) {
      if (present !== (transition === "loading")) retryAfter = t + 1;
      transition = undefined;
    }
    for (const [slot, entry] of pending) {
      const {c,p,selection,place,expires} = entry;
      if (t > expires || !c.IsValid() || !c.IsConnected() || !p.IsValid() || !p.IsAlive() ||
          c.GetPlayerPawn() !== p || nades.st(slot).selection !== selection || prefire.isOwner(c) || hubOwns(c)) {
        pending.delete(slot);
      } else if (readyFor(p)) {
        pending.delete(slot);
        place();
      }
    }
    const needed = pending.size > 0 || occupied();
    if (needed) emptySince = undefined;
    else if (emptySince === undefined) emptySince = t;
    if (!transition && t >= retryAfter && t-firstCheck >= .75) {
      if (needed && !present) requestGroup(true,t);
      if (!needed && present && t-emptySince >= 2) requestGroup(false,t);
    }
    nextCheck = t + (pending.size || transition ? .06 : .5);
  }

  function enter(c, place) {
    if (!c?.IsValid() || !c.IsConnected()) return false;
    const p = c.GetPlayerPawn();
    if (!p?.IsValid() || !p.IsAlive()) return false;
    const slot = c.GetPlayerSlot();
    emptySince = undefined;
    pending.delete(slot);
    if (readyFor(p)) return place();
    const t = now();
    pending.set(slot,{c,p,selection:nades.st(slot).selection,place,expires:t+4});
    nextCheck = t;
    return true;
  }

  onTick(update);
  return {enter};
})();
