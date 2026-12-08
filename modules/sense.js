import { GameRules as SenseRoundRules } from "cs_script/point_script";
// A single offline session owns its bots. The host forwards existing engine events.
var senseLab = (() => {
  const data = typeof HUB_SENSE_DATA === "undefined" ? null : HUB_SENSE_DATA;
  const modes = [
    {id:"retake-a", ru:"Ретейк A", en:"Retake A"},
    {id:"retake-b", ru:"Ретейк B", en:"Retake B"},
    ...[1,2,3,4,5].map(n => ({id:"clutch-1v"+n, ru:"Клатч 1 в "+n, en:"Clutch 1v"+n})),
    {id:"entry", ru:"Первый контакт", en:"Entry"},
    {id:"defense", ru:"Удержание против двух волн", en:"Two-wave defense"},
    {id:"decisions", ru:"Решение о ротации", en:"Rotation decision"}
  ];
  const byId = new Map(modes.map(mode => [mode.id, mode]));
  const available = () => !!data && data.map === MAP_DATA.map;
  const bound = (n, min, max, fallback) =>
    Number.isFinite(n) ? Math.max(min, Math.min(max,n)) : fallback;
  const pose = key => data.points[key].pose;
  const v3 = row => ({x:row[0], y:row[1], z:row[2]});
  function seeded(seed) {
    let value = seed >>> 0;
    return () => {
      value = (Math.imul(value,1664525) + 1013904223) >>> 0;
      return value / 4294967296;
    };
  }
  function sampleKeys(pool, count, random, occupied) {
    const availableKeys = pool.slice();
    for (let i=availableKeys.length-1; i>0; i--) {
      const j = Math.floor(random()*(i+1));
      [availableKeys[i], availableKeys[j]] = [availableKeys[j], availableKeys[i]];
    }
    const keys = [];
    for (const key of availableKeys) {
      if (occupied.concat(keys).some(k => dist(v3(pose(k)),v3(pose(key)))<68)) continue;
      keys.push(key);
      if (keys.length === count) return keys;
    }
    throw Error("Insufficient separated Game Sense positions");
  }
  function scenario(mode, settings, seed) {
    const random = seeded(seed);
    const one = pool => pool[Math.floor(random()*pool.length)];
    const kind = mode.split("-")[0];
    let site = kind === "retake" ? mode.slice(-1).toUpperCase() : settings.site;
    if (site!=="A" && site!=="B") site = random()<.5 ? "A" : "B";
    const pool = data.sites[site];
    const goal = one(pool.secure);
    const plant = one(pool.plant);
    const opposite = site==="A" ? "B" : "A";
    const wrong = one(data.sites[opposite].secure);
    const start = kind==="defense" ? goal : kind==="decisions" ? data.decisionStart :
      one(kind==="retake" ? pool.retake : pool.assault);
    const fixedCount = kind==="clutch" ? Number(mode.slice(-1)) :
      kind==="retake" ? 3 : kind==="entry" ? 3 : 2;
    const count = kind==="retake" ? Math.round(bound(settings.opponents,1,5,fixedCount)) : fixedCount;
    const waves = [sampleKeys(kind==="defense" ? pool.attackers : pool.defenders,count,random,[start,goal])];
    if (kind==="defense") waves.push(sampleKeys(pool.attackers,2,random,[start,goal,...waves[0]]));
    const baseline = {retake:48, clutch:Math.max(28,24+count*9), entry:32, defense:55, decisions:46}[kind];
    const limit=bound(settings.timeLimit,12,120,baseline);
    return {mode,kind,site,wrongSite:opposite,goal,wrong,start,plant,waves,seed,radio:one(pool.radio),
      limit,openLimit:Math.min(16,limit*.5),kit:settings.kit!==false,
      side:["retake","defense","decisions"].includes(kind) ? "CT" : "T"};
  }
  function within(point,key,radius,zTolerance) {
    const target = pose(key);
    return Math.hypot(point.x-target[0],point.y-target[1])<=radius &&
      Math.abs(point.z-target[2])<=zTolerance;
  }
  function translated(s,ru,en) { return s.english ? en : ru; }
  function goalLabel(s) { return data.sites[s.plan.site].labels[s.plan.goal][s.english ? 1 : 0]; }
  function note(s,event,value) {
    s.observations.push({event,t:s.startT===null ? 0 : Math.max(0,Math.round((now()-s.startT)*100)/100),...value});
  }
  function ownerOfPawn(pawn) {
    return pawn && typeof pawn.GetPlayerController === "function" ? controllerOf(pawn) : undefined;
  }
  class SenseEncounter extends Prefire {
    constructor() { super({settings:{}}); this.last = undefined; }
    start(owner,inputMode,settings={}) {
      if (!available() || !owner?.IsValid() || !owner.IsConnected() || owner.IsBot() || prefire.s || nades.checking) return false;
      if (typeof aimLab!=="undefined" && aimLab.session) return false;
      if (this.s && this.s.owner!==owner) return false;
      let mode = inputMode;
      if (mode==="clutch") mode = "clutch-1v"+Math.round(bound(settings.opponents,1,5,1));
      if (!byId.has(mode)) return false;
      const seed = Number.isInteger(settings.seed) ? settings.seed>>>0 : Math.floor(Math.random()*4294967296);
      const plan = scenario(mode,settings,seed);
      this.stop();
      const team = plan.side==="CT" ? TEAM_CT : TEAM_T;
      this.s = {owner,slot:owner.GetPlayerSlot(),mode,plan,team,botTeam:team===TEAM_CT ? TEAM_T : TEAM_CT,
        settings:{weapon:"ak",gun:PLAYER_GUNS[settings.gun] ? settings.gun : "auto",hp:100,glow:false},
        initialBots:new Set(bots()),bots:[],targets:[],wave:0,phase:"gather",gatherAfter:now()+.45,
        prepareLimit:now()+16,lastRequest:-99,generation:0,english:settings.lang==="en" || settings.language==="en",
        kills:0,shots:0,hits:0,hs:0,startT:null,observations:[],bomb:null,defuser:null,
        waveKills:0,cue:false,lastHud:-99,outsideSince:null,wrongSince:null};
      this.s.closedListen=Instance.IsDedicatedServer()===false && this.s.initialBots.size===0 && humans().length===1;
      this.s.requestedBots=new Set();
      this.last = {owner,mode,settings:{...settings,seed}};
      if (this.retired) {
        this.s.phase="await_round";
        this.message(this.s,this.retired.privateRound?
          translated(this.s,"Начнём после старта нового локального раунда.","Starting on the next local round."):
          translated(this.s,"Ждём взрыва или обезвреживания предыдущей C4.","Waiting for the previous C4 to explode or be defused."));
      } else this.beginSetup(this.s);
      return true;
    }
    beginSetup(s) {
      s.phase="gather";s.gatherAfter=now()+.45;s.prepareLimit=now()+16;
      const setupTeam=s.plan.kind==="retake"?TEAM_T:s.team;
      if (s.owner.GetTeamNumber()!==setupTeam) s.owner.JoinTeam(setupTeam);
      this.message(s,translated(s,"Подготовка живых противников","Preparing live opponents"));
    }
    roundStarted() {
      if(typeof hubQaSenseNote==="function")hubQaSenseNote("round_start",{waiting:!!this.retired,privateRound:this.retired?.privateRound});
      this.retired=undefined;
      if (this.s?.phase==="await_round") {
        this.s.afterCharge=undefined;this.s.arming=undefined;
        this.beginSetup(this.s);
      }
    }
    retireBomb(s) {
      const localOwner=s.owner.IsValid() && s.owner.IsConnected() && humans().every(c=>c.GetPlayerSlot()===s.slot);
      const ownBots=bots().every(c=>c.GetPlayerSlot()===s.slot || s.bots.some(slot=>slot.c===c) || s.requestedBots.has(c));
      const foreignCharge=Entities.FindByClass("planted_c4").some(b=>b!==s.bomb && b.IsValid() && b.IsActive());
      this.retired={bomb:s.bomb,privateRound:localOwner&&ownBots&&!foreignCharge};
      if(typeof hubQaSenseNote==="function")hubQaSenseNote("retire",{privateRound:this.retired.privateRound,localOwner,ownBots,foreignCharge,humans:humans().length,allBots:bots().length,managed:s.bots.length});
      // CSRoundEndReason.DRAW. A draw resets the practice round without changing team scores.
      if(this.retired.privateRound) SenseRoundRules.TerminateRound(2,.15);
    }
    message(s,text) { hudSet(s.slot,byId.get(s.mode)[s.english?"en":"ru"],text); }
    stop(removeBomb=true) {
      const s=this.s;
      if (!s) return;
      this.s=undefined;
      if (removeBomb && s.bomb?.IsValid() && s.bomb.IsActive()) this.retireBomb(s);
      const ownerPawn=pawnOf(s.owner);
      if (s.grantedDrop?.IsValid() && !s.grantedDrop.GetOwner()) s.grantedDrop.Remove();
      if (s.setupWeapon?.IsValid()) {
        const holder=s.setupWeapon.GetOwner();
        if (!holder || holder===ownerPawn) {
          if (s.setupWeapon.GetPlantStartTime?.()!==undefined) s.setupWeapon.AbortPlant();
          if (!s.borrowedC4 && holder && ownerPawn.GetC4()===s.setupWeapon) ownerPawn.DestroyWeapon(s.setupWeapon);
          else if (!s.borrowedC4 && !holder) s.setupWeapon.Remove();
        }
      }
      for (const slot of s.bots) if (slot.c.IsValid() && slot.c.IsConnected()) kickBot(slot.c);
      if (s.closedListen && humans().every(c=>c.GetPlayerSlot()===s.slot))
        for (const c of s.requestedBots) if (c.IsValid() && c.IsConnected() && !s.bots.some(b=>b.c===c)) kickBot(c);
      if (s.owner.IsValid() && s.owner.IsConnected()) hudSet(s.slot,"");
    }
    restart() {
      const p=this.last;
      return !!p && p.owner.IsValid() && p.owner.IsConnected() && this.start(p.owner,p.mode,p.settings);
    }
    settleOwner(s,p) {
      if (p.IsNoclipping()) p.SetMoveType(MOVE_WALK);
      const start=pose(s.plan.start),target=pose(s.plan.goal);
      const facing=s.plan.kind==="defense" ? pose(s.plan.waves[0][0]) : target;
      const yaw=Math.atan2(facing[1]-start[1],facing[0]-start[0])*180/Math.PI;
      placePawn(p,v3(start),{pitch:0,yaw});
      p.DestroyWeapons();
      this.equipOwner(p);
    }
    prepare(s,t) {
      const expectedTeam=s.plan.kind==="retake" && !s.bomb ? TEAM_T : s.team;
      if (s.owner.GetTeamNumber()!==expectedTeam) return;
      const ownerPawn=pawnOf(s.owner);
      if (!ownerPawn || !ownerPawn.IsAlive()) {
        if (ownerPawn && t>=(s.resetOwnerAt??0)) {s.resetOwnerAt=t+1;ownerPawn.Reset();}
        return;
      }
      if (ownerPawn.GetTeamNumber && ownerPawn.GetTeamNumber()!==expectedTeam) return;
      const wave=s.plan.waves[s.wave];
      const present=bots();
      if (s.closedListen && s.botRequest && humans().length===1)
        for (const c of present) if (!s.initialBots.has(c)) s.requestedBots.add(c);
      for (const c of present) {
        if (s.bots.length>=wave.length) break;
        if (!s.initialBots.has(c) && c.GetTeamNumber()===s.botTeam && !s.bots.some(b=>b.c===c))
          s.bots.push({c,target:-1,done:false,pending:false});
      }
      if (s.bots.length<wave.length) {
        const pending=s.botRequest;
        if (pending && s.bots.length>pending.count) {
          s.botRequest=null;s.nextBotRequest=t+.18;return;
        }
        if (t>=(s.nextBotRequest??0) && (!pending || t>=pending.retry)) {
          s.botRequest={count:s.bots.length,retry:t+2.5};
          cmd(s.botTeam===TEAM_CT?"bot_add_ct":"bot_add_t");
          if(typeof hubQaSenseNote==="function")hubQaSenseNote("bot_request",{have:s.bots.length,want:wave.length,actual:present.length});
        }
        return;
      }
      for (const slot of s.bots) {
        const p=pawnOf(slot.c);
        if (!p || !p.IsAlive()) {
          if (p && t>=(slot.retry??0)) {slot.retry=t+.75;p.Reset();}
          return;
        }
      }
      if (s.plan.kind==="retake" && !s.bomb) {
        const mark=pose(s.plan.plant);
        if (s.arming?.pawn!==ownerPawn) {
          s.arming={pawn:ownerPawn,at:t};
          if (ownerPawn.IsNoclipping()) ownerPawn.SetMoveType(MOVE_WALK);
          placePawn(ownerPawn,v3(mark),{pitch:10,yaw:mark[4]});
          const held=ownerPawn.GetC4();
          if (!held || held!==s.setupWeapon) s.borrowedC4=!!held;
          if (!held) {
            const prior=new Set(Entities.FindByClass("weapon_c4"));
            ownerPawn.DestroyWeapons();
            ownerPawn.GiveNamedItem("weapon_knife",false);
            ownerPawn.GiveNamedItem("weapon_c4",true);
            s.grantedDrop=Entities.FindByClass("weapon_c4").find(w=>!prior.has(w) && !w.GetOwner());
          }
        }
        // On a live listen server the owner handle can appear after the weapon-spawn callback.
        const c4=ownerPawn.GetC4()??ownerPawn.FindWeapon("weapon_c4");
        if (!c4 || c4.GetOwner()!==ownerPawn) {
          if (s.afterCharge && t-s.arming.at>1.8) {
            if (s.grantedDrop?.IsValid() && !s.grantedDrop.GetOwner()) s.grantedDrop.Remove();
            s.grantedDrop=undefined;
            this.retired={bomb:s.afterCharge,privateRound:false};s.phase="await_round";
            this.message(s,translated(s,"C4 станет доступна в следующем штатном раунде.","C4 will be available after the next round starts."));
          }
          return;
        }
        if (!within(ownerPawn.GetAbsOrigin(),s.plan.plant,90,80)) placePawn(ownerPawn,v3(mark),{pitch:10,yaw:mark[4]});
        s.setupWeapon=c4;
        ownerPawn.SwitchToWeapon(c4);
        s.planter=ownerPawn;s.phase="plant";s.plantPlacementTime=t;s.lastPlantPosition=ownerPawn.GetAbsOrigin();
        if (!s.plantDeadline) s.plantDeadline=t+50;
        this.message(s,translated(s,"Установи настоящую C4 на "+s.plan.site+" обычной атакой. Затем играешь за CT.","Plant the C4 on "+s.plan.site+" with primary fire. Then play the CT retake."));
        return;
      }
      if (s.wave===0) this.settleOwner(s,ownerPawn);
      if (s.plan.kind==="retake") ownerPawn.SetHasDefuser(s.plan.kit);
      s.targets=wave.map(key=>pose(key).slice());
      const focus=v3(pose(s.plan.kind==="defense" ? s.plan.goal : s.plan.start));
      s.targets.forEach((target,i)=>{
        const slot=s.bots[i],p=pawnOf(slot.c);
        target[3]=0;
        target[4]=Math.atan2(focus.y-target[1],focus.x-target[0])*180/Math.PI;
        slot.pawn=p;slot.target=i;slot.done=false;slot.pending=false;slot.lastHitHead=false;
        this.place(slot,p);
        if (s.plan.kind==="defense") p.SetMoveType(MOVE_WALK);
      });
      s.phase="run";s.waveKills=0;
      if (s.startT===null) s.startT=t;
      note(s,"wave",{wave:s.wave+1,enemies:wave.length});
      this.progress(t);
    }
    tick(t) {
      const s=this.s;
      if (!s) return;
      if (!s.owner.IsValid() || !s.owner.IsConnected()) {this.stop();return;}
      if (s.phase==="await_round") return;
      if (s.phase==="plant") {
        if (t>s.plantDeadline) {this.end(false,"plant_timeout",false);return;}
        if (s.closedListen && !s.cohortClosed && t-s.plantPlacementTime>=.4) {
          s.cohortClosed=true;
          if (humans().length===1) for (const c of bots()) if (!s.initialBots.has(c)) s.requestedBots.add(c);
        }
        const p=pawnOf(s.owner);
        // The controller can switch teams before its native pawn is replaced or moved to a team spawn.
        const position=p?.IsAlive()?p.GetAbsOrigin():null;
        const spawnedAway=position && t-s.plantPlacementTime<2.5 && dist(position,s.lastPlantPosition)>200 &&
          !within(position,s.plan.plant,360,150);
        if (position) s.lastPlantPosition=position;
        if (!p?.IsAlive() || p!==s.planter || !s.setupWeapon?.IsValid() || (p.GetC4()??p.FindWeapon("weapon_c4"))!==s.setupWeapon || spawnedAway)
          this.rearmAfterReset(s,t);
        return;
      }
      if (s.phase==="gather" || s.phase==="switch") {
        if (t>s.prepareLimit) {this.end(false,"setup_failed",false);return;}
        if (t>=s.gatherAfter) this.prepare(s,t);
        return;
      }
      if (s.plan.kind!=="retake" && t-s.startT>=s.plan.limit) {this.end(false,"timeout");return;}
      if (s.plan.kind==="retake" && (!s.bomb?.IsValid() || s.bomb.IsExploded())) {
        this.end(false,s.bomb?.IsValid() ? "bomb_exploded" : "bomb_lost",!!s.bomb?.IsValid());return;
      }
      const pawn=pawnOf(s.owner);
      if (!pawn || !pawn.IsAlive()) {this.end(false,"owner_dead");return;}
      if (pawn.IsNoclipping() || s.owner.IsControllingBot()) {this.end(false,"invalid_movement",false);return;}
      if (s.bots.some(b=>!b.c.IsValid() || !b.c.IsConnected() || (!b.done && b.pawn && b.pawn.GetPlayerController()!==b.c))) {
        this.end(false,"opponent_changed",false);return;
      }
      const p=pawn.GetAbsOrigin(), kind=s.plan.kind, elapsed=t-s.startT;
      if (kind==="defense") {
        s.outsideSince=within(p,s.plan.goal,455,105) ? null : s.outsideSince??t;
        if (s.outsideSince!==null && t-s.outsideSince>=2) {this.end(false,"left_defense");return;}
      }
      if (s.phase==="between") {
        if (t>=s.gatherAfter) {
          if (t>s.prepareLimit) {this.end(false,"setup_failed",false);return;}
          this.prepare(s,t);
        }
      } else if (s.phase==="run") {
        const inZone=within(p,s.plan.goal,84,56);
        if (kind==="entry") {
          if (!s.kills && elapsed>=s.plan.openLimit) {this.end(false,"no_opening");return;}
          if (s.kills>0 && inZone) {this.end(true,"entry_space_taken");return;}
        } else if (kind==="decisions" && elapsed>=3) {
          if (!s.cue) {s.cue=true;note(s,"radio_call",{site:s.plan.site});}
          const other=data.sites[s.plan.wrongSite].secure;
          s.wrongSince=other.some(k=>within(p,k,105,56)) ? s.wrongSince??t : null;
          if (s.wrongSince!==null && t-s.wrongSince>=.5) {this.end(false,"wrong_rotation");return;}
          const correct=data.sites[s.plan.site].secure.some(k=>within(p,k,145,60));
          if (s.kills>0 && correct && pawn.IsInputPressed(1<<7)) {this.end(true,"rotation_confirmed");return;}
        } else if (kind==="defense" && s.wave===1 && s.waveKills===s.targets.length && elapsed>=18) {
          if (within(p,s.plan.goal,155,65)) {this.end(true,"site_held");return;}
        }
      }
      if (this.s===s && t-s.lastHud>=.25) this.progress(t);
    }
    instruction(s,t) {
      const r=s.plan,k=r.kind,goal=goalLabel(s);
      if (k==="retake") return translated(s,"Обезвредь C4 на "+r.site+" штатным E","Defuse the C4 on "+r.site+" with Use");
      if (k==="clutch") return translated(s,"Одна жизнь • устрани всех на "+r.site,"One life • eliminate everyone on "+r.site);
      if (k==="entry") return !s.kills ? translated(s,"Сделай первый фраг за "+r.openLimit+" с","Get an opening kill within "+r.openLimit+"s") :
        translated(s,"Войди в пространство • "+goal,"Take the space • "+goal);
      if (k==="decisions") return !s.cue ? translated(s,"Дождись радио. Определи площадку, сделай фраг и подтверди E.","Wait for intel. Read the site, get a kill, confirm with Use.") : r.radio[s.english?1:0];
      if (s.phase==="between") return translated(s,"Вторая волна через 3 с • оставайся на точке","Second wave in 3s • hold the site");
      if (s.wave===1 && s.waveKills===s.targets.length) return translated(s,"Вернись к зоне • "+goal,"Regroup at the zone • "+goal);
      return translated(s,"Держи "+r.site+", волна "+(s.wave+1)+"/2","Hold "+r.site+", wave "+(s.wave+1)+"/2");
    }
    progress(t) {
      const s=this.s;if (!s) return;
      s.lastHud=t;
      const p=pawnOf(s.owner), label=byId.get(s.mode)[s.english?"en":"ru"];
      const bearing=p && s.plan.kind!=="decisions" ? this.direction(p,s) : "";
      const deadline=s.bomb?.IsValid() ? s.bomb.GetExplodeTime() : s.startT+s.plan.limit;
      hudSet(s.slot,label+" · "+Math.max(0,Math.ceil((deadline??t)-t))+"s",this.instruction(s,t),
        translated(s,"Фраги ","Kills ")+s.kills+"   "+bearing);
    }
    direction(p,s) {
      const goal=s.bomb?.IsValid() ? s.bomb.GetAbsOrigin() : v3(pose(s.plan.goal)), pos=p.GetAbsOrigin(), yaw=p.GetEyeAngles().yaw;
      const straight=Math.atan2(goal.y-pos.y,goal.x-pos.x)*180/Math.PI;
      const offset=((straight-yaw+540)%360+360)%360-180;
      const arrow=Math.abs(offset)<23 ? "↑" : Math.abs(offset)>157 ? "↓" : offset>0 ? "←" : "→";
      return (s.bomb ? "C4 " : translated(s,"Зона ","Zone "))+arrow+" "+Math.round(dist2d(pos,goal))+" u";
    }
    onKill(victim,attacker) {
      const s=this.s;if (!s || !["run","between"].includes(s.phase)) return;
      if (ownerOfPawn(victim)===s.owner) {this.end(false,"owner_dead");return;}
      if (s.phase!=="run") return;
      const b=s.bots.find(slot=>slot.pawn===victim && !slot.done);
      if (!b) return;
      if (ownerOfPawn(attacker)!==s.owner) {this.end(false,"external_elimination",false);return;}
      b.done=true;s.kills++;s.waveKills++;
      if (b.lastHitHead) s.hs++;
      note(s,"kill",{wave:s.wave+1,target:b.target+1,hs:!!b.lastHitHead});
      if (s.plan.kind==="clutch" && s.waveKills===s.targets.length) {this.end(true,"clutch_won");return;}
      if (s.plan.kind==="defense" && !s.wave && s.waveKills===s.targets.length) {
        s.wave=1;s.phase="between";s.gatherAfter=now()+3;s.prepareLimit=now()+13;
      }
    }
    onReset(pawn) {
      const s=this.s;if (!s || ownerOfPawn(pawn)!==s.owner) return;
      if (s.plan.kind==="retake" && s.phase==="plant") {this.rearmAfterReset(s,now());return;}
      if (s.plan.kind==="retake" && (s.phase==="switch" || s.phase==="gather")) {s.gatherAfter=now()+.2;return;}
      if (["run","between"].includes(s.phase)) this.end(false,"owner_reset",false);
    }
    rearmAfterReset(s,t) {
      s.arming=undefined;s.phase="gather";s.gatherAfter=t+.2;s.prepareLimit=s.plantDeadline;
    }
    planted(e) {
      const s=this.s,b=e.plantedC4;
      if (!s || s.phase!=="plant" || !b?.IsValid() || (b.GetPlanter()??e.planter)!==s.planter) return;
      s.bomb=b;
      const correctSite=s.plan.site==="A" ? b.IsBombsiteA() : b.IsBombsiteB();
      if (!correctSite || !within(b.GetAbsOrigin(),s.plan.plant,78,60)) {this.end(false,"wrong_plant",false);return;}
      s.startT=now();s.phase="switch";s.gatherAfter=now()+.65;s.prepareLimit=now()+10;
      const blow=b.GetExplodeTime();
      note(s,"bomb_planted",{location:s.plan.plant,seconds:Number.isFinite(blow)?blow-s.startT:null});
      after(.06,()=>{if(this.s===s && s.phase==="switch")s.owner.JoinTeam(TEAM_CT);});
    }
    bombEvent(kind,e) {
      const s=this.s,b=e.plantedC4;
      if (this.retired?.bomb===b && (kind==="explode" || kind==="defuse")) {
        if (!this.retired.privateRound) {
          this.retired=undefined;
          if (s?.phase==="await_round") {s.afterCharge=b;this.beginSetup(s);}
        }
        return;
      }
      if (!s || !s.bomb || b!==s.bomb) return;
      if (kind==="explode") {this.end(false,"bomb_exploded");return;}
      if (s.phase!=="run") return;
      const who=b.GetDefuser()??e.defuser;
      if (kind==="begin") {s.defuser=who;if(ownerOfPawn(who)===s.owner) note(s,"defuse_start",{});return;}
      if (kind==="abort") {s.defuser=null;note(s,"defuse_interrupted",{});return;}
      const own=ownerOfPawn(who??s.defuser)===s.owner;
      this.end(own,own ? "bomb_defused" : "external_defuse",own);
    }
    end(success,reason,credit=true) {
      const s=this.s;if (!s) return;
      if(typeof hubQaSenseNote==="function")hubQaSenseNote("end",{mode:s.mode,phase:s.phase,reason,credit});
      const elapsed=s.startT===null ? 0 : Math.max(0,now()-s.startT);
      note(s,"outcome",{reason,seed:s.plan.seed,site:s.plan.site});
      const observations={reason,seed:s.plan.seed,site:s.plan.site,waves:s.observations.filter(e=>e.event==="wave").length,
        firstKillSeconds:s.observations.find(e=>e.event==="kill")?.t??null,plantLocation:s.bomb ? s.plan.plant : null,
        defuseAttempts:s.observations.filter(e=>e.event==="defuse_start").length,milestones:s.observations};
      const record={module:"sense",mode:s.mode,exerciseId:MAP_DATA.map+"/"+s.mode+"/"+s.plan.site,success,elapsed,kills:s.kills,shots:s.shots,hits:s.hits,hs:s.hs,observations};
      this.stop(!["bomb_defused","bomb_exploded","external_defuse"].includes(reason));
      if (credit) hubRecord(s.owner,record);
      const reasons={secured:["Зона закреплена","Zone secured"],clutch_won:["Клатч выигран","Clutch won"],entry_space_taken:["Пространство занято","Space taken"],site_held:["Обе волны отражены","Both waves stopped"],rotation_confirmed:["Ротация подтверждена","Rotation confirmed"],owner_dead:["Игрок погиб","Player died"],timeout:["Время истекло","Time expired"],no_opening:["Нет первого фрага вовремя","Opening kill missed"],left_defense:["Площадка оставлена","Site abandoned"],wrong_rotation:["Выбрана другая площадка","Wrong rotation"],setup_failed:["Не удалось подготовить ботов","Opponents could not be prepared"],external_elimination:["Вмешался другой участник","Another participant intervened"],invalid_movement:["Изменился режим игрока","Player movement mode changed"],opponent_changed:["Состав ботов изменился","Opponent assignment changed"],owner_reset:["Игрок возродился","Player respawned"]};
      const bombReasons={bomb_defused:["C4 обезврежена","C4 defused"],bomb_exploded:["C4 взорвалась","C4 exploded"],bomb_lost:["Заряд удалён","C4 removed"],external_defuse:["C4 обезвредил другой игрок","Another player defused"],wrong_plant:["Закладка вне указанной позиции","Plant outside the selected position"],plant_timeout:["Время на установку истекло","Plant setup timed out"]};
      const label=bombReasons[reason]??reasons[reason]??[reason,reason];
      if (s.owner.IsValid() && s.owner.IsConnected()) this.message(s,label[s.english?1:0]+" · "+elapsed.toFixed(1)+"s");
    }
  }
  const encounter=new SenseEncounter();
  Instance.OnRoundStart(()=>encounter.roundStarted());
  Instance.OnBombPlant(e=>encounter.planted(e));
  Instance.OnBombDefuseStart(e=>encounter.bombEvent("begin",e));
  Instance.OnBombDefuseAbort(e=>encounter.bombEvent("abort",e));
  Instance.OnBombDefuse(e=>encounter.bombEvent("defuse",e));
  Instance.OnBombExplode(e=>encounter.bombEvent("explode",e));
  return {modes,available,start:(c,m,settings)=>encounter.start(c,m,settings),stop:()=>encounter.stop(),restart:()=>encounter.restart(),
    owns:c=>encounter.isOwner(c),isOwner:c=>encounter.isOwner(c),get session(){return encounter.s;},
    events:{
      fire:e=>encounter.onShot(e?.weapon??e),
      damage:(e,a,h,w,d)=>e?.player ? encounter.onDamage(e.player,e.attacker,e.hitGroup,e.weapon,e.damageTypes) : encounter.onDamage(e,a,h,w,d),
      kill:(e,a)=>e?.player ? encounter.onKill(e.player,e.attacker) : encounter.onKill(e,a),
      reset:e=>encounter.onReset(e?.player??e),
      disconnect:e=>{if (encounter.s?.slot===(e?.playerSlot??e)) encounter.stop();}
    }
  };
})();
