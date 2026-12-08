// HUB_AIM_DATA is the builder's per-map catalog. Event subscriptions belong to the shared adapter.
var aimLab = (() => {
  const drills = [
    ["static","Точные выстрелы","Static Aim","targetKills","Поразите неподвижные цели.","Eliminate stationary targets."],
    ["moving","Движущиеся цели","Moving Targets","movingKills","Поражайте ботов на поперечной дорожке.","Eliminate targets crossing the lane."],
    ["flick","Широкие переводы","Flick Shots","flickKills","Переводите прицел к следующей удалённой цели.","Snap to the next widely spaced target."],
    ["micro","Микропереводы","Micro Flicks","microHits","Один точный выстрел на каждую короткую смену позиции.","Hit each short target displacement."],
    ["tracking","Сопровождение","Tracking","timeOnHitboxPct","Ведите прицел за ботом. Стрелять необязательно.","Keep your crosshair on the moving bot. Firing is optional."],
    ["reaction","Время реакции","Reaction Time","medianFirstHitMs","Дождитесь появления и попадите первым выстрелом.","Wait for the reveal and hit with your first shot."],
    ["one_tap","Одиночный выстрел","One Tap","spacedHeadHits","Попадайте в голову одиночными с паузой от 260 мс.","Hit the head with single shots at least 260 ms apart."],
    ["burst","Короткие очереди","Burst Fire","accurateBursts","2–4 пули, минимум два попадания. Сделайте паузу 250 мс.","Fire 2–4 rounds with at least two hits. Pause 250 ms."],
    ["spray","Контроль отдачи","Spray Control","controlledSprays","Очередь от 6 пуль. Удержите половину пуль на цели.","Fire 6+ rounds. Land at least half the spray."],
    ["transfer","Перенос очереди","Spray Transfer","sameBurstTransfers","Попадите по двум разным ботам одной очередью.","Hit two different bots in one uninterrupted burst."],
    ["counter_strafe","Контр-стрейф","Counter-Strafe","stoppedHits","Разгонитесь вбок, нажмите противоположное направление и попадите после остановки.","Strafe, press the opposite key and hit after stopping."],
    ["wide_peek","Широкий выход","Wide Peek","widePeekHits","Выйдите из-за укрытия до отмеченной ширины и попадите.","Swing wide from cover and hit at the marked width."],
    ["jiggle","Короткий выход","Jiggle Peek","completedJiggles","Откройте угол, попадите и сразу вернитесь за укрытие.","Expose the angle, land a hit and return behind cover."],
    ["awp","Стрельба из AWP","AWP Training","scopedKills","Уничтожайте цели из AWP с оптическим прицелом.","Eliminate targets while scoped with the AWP."],
    ["pistol","Пистолетные серии","Pistol Training","pistolFirstHits","Попадите первым пистолетным выстрелом по каждой новой цели.","Hit each new target with the first pistol shot."],
    ["deathmatch","Дезматч с ботами","Bot Deathmatch","duelKills","Уничтожайте вооружённых ботов с активным ИИ. После смерти вы вернётесь в бой.","Fight armed, mobile AI bots. Deaths respawn you."]
  ];
  const modes = drills.map(([id,ru,en,metric]) => ({id,ru,en,metric}));
  const guns = {ak:"weapon_ak47",m4:"weapon_m4a1_silencer",awp:"weapon_awp",deagle:"weapon_deagle",usp:"weapon_usp_silencer",glock:"weapon_glock",p250:"weapon_p250"};
  const clamp=(v,lo,hi,def)=>Number.isFinite(Number(v))?Math.max(lo,Math.min(hi,Number(v))):def;
  const vector=a=>({x:a[0],y:a[1],z:a[2]});
  const yaw=(a,b)=>Math.atan2(b.y-a.y,b.x-a.x)*180/Math.PI;
  const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
  const round=n=>Math.round(n*100)/100;
  const median=values=>{if(!values.length)return null;const s=values.slice().sort((a,b)=>a-b);return round((s[(s.length-1)>>1]+s[s.length>>1])/2);};
  const angleDistance=(a,b)=>Math.abs((a-b+540)%360-180);
  const isPeek=m=>m==="wide_peek"||m==="jiggle";
  const moving=m=>m==="moving"||m==="tracking";
  const armoredHp=m=>["micro","tracking","one_tap","burst","spray","transfer","counter_strafe","wide_peek","jiggle","pistol"].includes(m)?2000:100;
  const zero={x:0,y:0,z:0};
  let session,previous;

  function available(){return typeof HUB_AIM_DATA!=="undefined" && HUB_AIM_DATA?.map===MAP_DATA.map && HUB_AIM_DATA.arenas?.length>0;}
  function pickSettings(mode,raw){
    const level=Math.round(clamp(raw.difficulty,1,5,2));
    const fallbackGun=mode==="awp"?"awp":mode==="pistol"?"usp":"ak";
    let gun=Object.hasOwn(guns,raw.weapon)?raw.weapon:fallbackGun;
    if(mode==="awp" || mode==="pistol"&&!["usp","glock","deagle","p250"].includes(gun))gun=fallbackGun;
    const solo=["micro","tracking","flick","reaction","one_tap","burst","spray","counter_strafe","wide_peek","jiggle","pistol"];
    const count=solo.includes(mode)?1:mode==="transfer"?2:Math.round(clamp(raw.targets,1,mode==="deathmatch"?5:3,mode==="deathmatch"?3:1));
    return {difficulty:level,weapon:gun,targets:count,duration:clamp(raw.duration,5,300,45),
      speed:clamp(raw.speed,35,240,60+24*level),distance:clamp(raw.distance,160,760,mode==="awp"?740:320),
      direction:["left","right","any"].includes(raw.direction)?raw.direction:"any",
      size:["small","medium","full"].includes(raw.size)?raw.size:level===5?"small":level>=3?"medium":"full",headshotOnly:raw.headshotOnly===true,
      armor:raw.armor!==false,infiniteAmmo:raw.infiniteAmmo!==false,arena:raw.arena||"site_a"};
  }
  function closestLanes(arena,config,mode){
    let options=arena.lanes.slice().sort((a,b)=>Math.abs(a.range-config.distance)-Math.abs(b.range-config.distance));
    const ranged=options.filter(l=>l.range===options[0].range);
    const anchor=ranged[Math.floor(ranged.length/2)].deg;
    if(config.direction!=="any"){
      const side=options.filter(l=>((l.deg-anchor+540)%360-180)*(config.direction==="left"?1:-1)>=0);
      if(side.length>=config.targets)options=side;
    }
    const chosen=options.filter(l=>l.range===options[0].range);
    const good=chosen.slice();
    for(const l of options){
      if(good.includes(l))continue;
      const farEnough=good.some(g=>angleDistance(g.deg,l.deg)>=35);
      if(good.length>=Math.max(2,config.targets)&& (mode!=="flick"||good.some(g=>good.some(f=>angleDistance(f.deg,g.deg)>=35))))break;
      if(farEnough||good.length<config.targets)good.push(l);
    }
    return {lanes:good,heading:config.direction==="any"?good[0].deg:anchor};
  }
  function owns(controller){return !!session && controller===session.owner;}
  function member(pawn){return session?.bots.find(b=>b.pawn===pawn && b.visible);}
  function english(s){return typeof hubProfile==="function" && hubProfile(s.owner).lang==="en";}
  function text(s,ru,en){return s.en?en:ru;}
  function overlay(s,t){
    if(t<s.nextHud)return;
    s.nextHud=t+.23;
    const drill=drills.find(d=>d[0]===s.mode);
    const tips=drill[s.en?5:4],title=drill[s.en?2:1];
    if(s.phase!=="run"){hudSet(s.owner.GetPlayerSlot(),title,text(s,"Готовлю арену","Preparing arena"),tips);return;}
    const left=Math.max(0,Math.ceil(s.end-t)),value=metric(s);
    const label=text(s,"Зачёт","Score");
    let feedback=s.feedback||tips;
    if(s.mode==="tracking")feedback=text(s,"Прицел на цели","On target")+" "+Math.round(100*s.tracked/Math.max(.0001,s.trackingTime))+"%";
    if(s.mode==="counter_strafe")feedback=text(s,"Скорость","Speed")+" "+Math.round(s.speed)+" u/s · "+(s.stoppedAt>t-.35?text(s,"остановка","stopped"):tips);
    if(isPeek(s.mode)){
      const offset=Math.round(Math.max(0,s.peekOffset||0)),target=Math.round(s.cover.width*(s.mode==="wide_peek"?.75:1));
      feedback=(s.wasVisible?text(s,"Цель видна","Target visible"):text(s,"За укрытием","In cover"))+" · "+offset+"/"+target+" u · "+tips;
    }
    if(s.mode==="spray" && s.pattern.length)feedback=text(s,"След пуль","Impact drift")+" "+s.pattern.slice(-12).join(" ")+" · "+tips;
    hudSet(s.owner.GetPlayerSlot(),title+" · "+left+" s",label+" "+(value??"—")+" · "+s.hits+"/"+s.shots,feedback);
  }
  function equip(p,gun){
    let w=p.FindWeapon(gun);
    if(!w){
      const pistol=["weapon_usp_silencer","weapon_glock","weapon_deagle","weapon_p250"].includes(gun);
      const previous=p.FindWeaponBySlot(pistol?1:0);if(previous)p.DestroyWeapon(previous);
      p.GiveNamedItem(gun,true);w=p.FindWeapon(gun);
    }
    if(w)p.SwitchToWeapon(w);
  }
  function stationOwner(s){
    const p=pawnOf(s.owner);if(!p?.IsAlive())return false;
    const start=vector(s.cover?s.cover.hidden:s.arena.start);
    const facing=vector(s.cover?s.cover.target:s.lanes[0].path[2]);
    placePawn(p,start,{pitch:0,yaw:s.cover?yaw(start,facing):s.heading});p.SetMoveType(MOVE_WALK);
    p.SetMaxHealth(100);p.SetHealth(100);p.SetArmor(100);p.SetHasHelmet(true);
    equip(p,guns[s.settings.weapon]);s.ammoLeft=null;
    s.ownerPawn=p;s.wasVisible=false;s.peekHit=false;s.peekStarted=null;
    return true;
  }
  function start(c,mode,settings={}){
    if(!available()||!c?.IsValid()||!c.IsConnected()||!modes.some(m=>m.id===mode))return false;
    if(session&&session.owner!==c)return false;
    if(prefire.s)return false;
    if(typeof senseLab!=="undefined"&&senseLab?.session)return false;
    if(session)stop();
    const config=pickSettings(mode,settings||{}),arena=HUB_AIM_DATA.arenas.find(a=>a.id===config.arena)||HUB_AIM_DATA.arenas[0];
    const covers=HUB_AIM_DATA.covers.filter(v=>mode==="jiggle"?v.width<=64:v.width>=80);
    const cover=isPeek(mode)?covers.find(k=>k.arena===arena.id)||covers[0]:undefined;
    const {lanes,heading}=closestLanes(arena,config,mode);
    const s={owner:c,mode,settings:config,arena,lanes,heading,cover,bots:[],initial:new Set(bots()),team:c.GetTeamNumber()===TEAM_CT?TEAM_T:TEAM_CT,
      created:now(),phase:"gather",nextHud:0,nextScan:0,sequence:0,nextLane:0,buckets:[],shots:0,hits:0,kills:0,hs:0,
      score:0,deaths:0,lastShot:-100,firstHits:[],exposures:0,premature:0,expired:0,ranges:new Set(),tracked:0,trackingTime:0,trackingAt:null,
      lastInput:0,strafeAt:-9,reversedAt:-9,stoppedAt:-9,speed:0,scopedAt:null,scopeLast:-9,scopeTimes:[],
      movementShots:0,observedDamage:0,pattern:[],batch:null};
    s.en=english(s);session=s;previous={c,mode,settings:{...config}};
    if(c.GetTeamNumber()<TEAM_T)c.JoinTeam(TEAM_T);
    const p=pawnOf(c);if(p&&!p.IsAlive())p.Reset();
    if(!stationOwner(s))s.ownerPawn=null;
    s.nextRequest=now()+.5;overlay(s,now());return true;
  }
  function cleanup(s){
    // Remove only bots obtained after start; the operator and pre-existing bots are excluded.
    for(const b of s.bots)if(b.c.IsValid() && b.c.IsConnected()){
      if(b.pawn?.IsValid()){b.pawn.SetModelScale(1);b.pawn.SetMoveType(MOVE_WALK);}
      kickBot(b.c);
    }
  }
  function stop(){if(!session)return false;const old=session;session=undefined;cleanup(old);return true;}
  function restart(){return previous?.c?.IsValid()?start(previous.c,previous.mode,previous.settings):false;}
  function park(s,b){
    b.visible=false;
    if(!b.pawn?.IsValid()||!b.pawn.IsAlive())return;
    const from=s.ownerPawn?.GetAbsOrigin()||vector(s.arena.start);
    const candidates=HUB_AIM_DATA.arenas.slice().sort((a,k)=>distance(from,vector(k.start))-distance(from,vector(a.start)));
    const eye=s.ownerPawn?.GetEyePosition()||{...from,z:from.z+64};
    const alternative=candidates.find(a=>{
      const end=vector(a.start);end.z+=64;
      return Instance.TraceLine({start:eye,end,ignorePlayers:true}).didHit;
    })||candidates[0];
    b.pawn.SetMoveType(MOVE_NONE);b.pawn.Teleport({position:vector(alternative.start),velocity:zero});
  }
  function schedule(s,b,t,delay){
    park(s,b);b.at=t+delay;b.pending=true;b.shots=0;
  }
  function selectLane(s,b){
    let allowed=s.lanes.filter(l=>s.bots.every(other=>other===b||!other.visible|| (distance(vector(other.position),vector(l.path[2]))>55)));
    if(!allowed.length)allowed=s.lanes;
    if(s.mode==="flick"&&b.lane){
      const previous=b.lane;
      allowed=allowed.slice().sort((x,y)=>angleDistance(y.deg,previous.deg)-angleDistance(x.deg,previous.deg));
      return allowed[0];
    }
    if(s.mode==="micro"&&b.lane)return b.lane;
    return allowed[s.nextLane++%allowed.length];
  }
  function reveal(s,b,t){
    const p=pawnOf(b.c);if(!p)return;
    if(!p.IsAlive()){if(t>=(b.resetAfter||0)){b.resetAfter=t+.75;p.Reset();}return;}
    b.pawn=p;b.lane=selectLane(s,b);
    const path=b.lane.path,center=path[2],tip=(b.microSide=!b.microSide)?path[1]:path[3];
    const point=s.cover?s.cover.target:s.mode==="micro"?center.map((n,i)=>(n+tip[i])/2):center;
    const target=vector(point),owner=s.ownerPawn?.GetAbsOrigin()||vector(s.arena.start);
    placePawn(p,target,{pitch:0,yaw:yaw(target,owner)});
    p.SetModelScale({small:.74,medium:.89,full:1}[s.settings.size]);
    p.SetMoveType(s.mode==="deathmatch"?MOVE_WALK:MOVE_NONE);
    const hp=armoredHp(s.mode);p.SetMaxHealth(hp);p.SetHealth(hp);p.SetArmor(s.settings.armor?100:0);p.SetHasHelmet(s.settings.armor);
    if(s.mode==="deathmatch")equip(p,"weapon_ak47");
    b.position=point;b.revealed=t;b.visible=true;b.pending=false;b.shots=0;b.life=++s.sequence;s.exposures++;
    s.ranges.add(Math.round(Math.hypot(target.x-owner.x,target.y-owner.y)));
  }
  function fill(s,t){
    s.bots=s.bots.filter(b=>b.c.IsValid()&&b.c.IsConnected());
    const population=bots().filter(c=>c!==s.owner && !s.initial.has(c) && c.GetTeamNumber()===s.team);
    for(const c of population){
      if(s.bots.some(b=>b.c===c))continue;
      if(s.bots.length>=s.settings.targets){kickBot(c);continue;}
      const b={c,pawn:pawnOf(c),visible:false,pending:true,at:t,resetAfter:0};
      s.bots.push(b);schedule(s,b,t,s.mode==="reaction"?.55+Math.random()*1.35:0);
    }
    if(s.bots.length<s.settings.targets && t>=s.nextRequest){cmd(s.team===TEAM_CT?"bot_add_ct":"bot_add_t");s.nextRequest=t+1;}
  }
  function closeBurst(s){
    const b=s.batch;if(!b)return;
    if(s.mode==="burst"&&b.shots>=2&&b.shots<=4&&b.hits>=2)s.score++;
    if(s.mode==="spray"&&b.shots>=6&&b.hits*2>=b.shots)s.score++;
    s.batch=null;
  }
  function metric(s){
    if(s.mode==="tracking")return s.trackingTime?round(100*s.tracked/s.trackingTime):null;
    if(s.mode==="reaction")return median(s.firstHits);
    return s.score;
  }
  function finish(s,t){
    closeBurst(s);
    const value=metric(s),elapsed=Math.max(0,Math.min(t,s.end)-s.started);
    const ok=s.mode==="tracking"?s.trackingTime>=1 && value>=20:s.mode==="reaction"?s.firstHits.length>0:s.score>0;
    const o={metric:modes.find(m=>m.id===s.mode).metric,value,unit:s.mode==="tracking"?"percent":s.mode==="reaction"?"ms":"count",
      arena:s.cover?s.cover.arena:s.arena.id,settings:s.settings,exposures:s.exposures,deaths:s.deaths,
      minRange:s.ranges.size?Math.min(...s.ranges):null,maxRange:s.ranges.size?Math.max(...s.ranges):null,
      accuracyPct:s.shots?round(100*s.hits/s.shots):null,damageEvents:s.observedDamage};
    if(s.mode==="tracking")Object.assign(o,{onTargetSeconds:round(s.tracked),sampledSeconds:round(s.trackingTime)});
    if(s.mode==="reaction")Object.assign(o,{firstShotHits:s.firstHits.length,earlyShots:s.premature,expiredWindows:s.expired});
    if(s.mode==="counter_strafe")o.shotsWhileMoving=s.movementShots;
    if(s.mode==="awp")o.medianScopeToShotMs=median(s.scopeTimes);
    if(s.mode==="spray")o.lastBulletDrift=s.pattern.slice(-12);
    if(s.cover)o.coverWidth=s.cover.width;
    const result={module:"aim",mode:s.mode,exerciseId:s.mode+"."+o.arena,revision:HUB_AIM_DATA.protocol,elapsed:round(elapsed),shots:s.shots,hits:s.hits,kills:s.kills,hs:s.hs,success:ok,observations:o};
    session=undefined;cleanup(s);
    hubRecord(s.owner,result);hudSet(s.owner.GetPlayerSlot(),text(s,"Aim · результат","Aim · result"),o.metric+" "+(value??"—"),text(s,"Попадания","Hits")+" "+s.hits+"/"+s.shots);
  }
  function moveBot(s,b,t){
    const path=b.lane.path,travel=(t-b.revealed)*s.settings.speed/24;
    // Start at the lane centre; interpolate all five floor-tested segments.
    const shifted=(travel+2)%8,f=shifted<=4?shifted:8-shifted;
    const index=Math.min(3,Math.floor(f)),fraction=f-index;
    const point=path[index].map((n,i)=>n+(path[index+1][i]-n)*fraction);
    b.position=point;b.pawn.Move({position:vector(point)});
  }
  function crosshair(p,range){
    const angle=p.GetEyeAngles(),k=Math.PI/180,cp=Math.cos(angle.pitch*k),origin=p.GetEyePosition();
    const end={x:origin.x+cp*Math.cos(angle.yaw*k)*range,y:origin.y+cp*Math.sin(angle.yaw*k)*range,z:origin.z-Math.sin(angle.pitch*k)*range};
    return Instance.TraceLine({start:origin,end,ignoreEntity:p,traceHitboxes:true});
  }
  function peekState(s,p,t){
    const b=s.bots.find(x=>x.visible);if(!b)return;
    const eye=p.GetEyePosition(),target=b.pawn.GetEyePosition();
    const line=Instance.TraceLine({start:eye,end:target,ignorePlayers:true});
    const visible=!line.didHit&&!line.startedInSolid;
    if(visible&&!s.wasVisible){s.peekStarted=t;s.peekHit=false;}
    if(!visible&&s.wasVisible){
      if(s.mode==="jiggle" && s.peekHit && s.peekStarted!==null && t-s.peekStarted<=.85){
        s.score++;s.feedback=text(s,"Возврат за укрытие засчитан","Cover return counted");
      }
      s.peekStarted=null;s.peekHit=false;
    }
    const a=vector(s.cover.hidden),o=vector(s.cover.open),q=p.GetAbsOrigin();
    const dx=o.x-a.x,dy=o.y-a.y,len=Math.hypot(dx,dy);
    s.peekOffset=((q.x-a.x)*dx+(q.y-a.y)*dy)/len;
    s.wasVisible=visible;
  }
  function samplePlayer(s,p,t){
    const v=p.GetAbsVelocity();s.speed=Math.hypot(v.x,v.y);
    if(s.mode==="counter_strafe"){
      const left=p.IsInputPressed(4),right=p.IsInputPressed(8),direction=left===right?0:left?-1:1;
      if(direction && direction!==s.lastKey && direction===-s.lastInput && t-s.strafeAt<.42)s.reversedAt=t;
      s.lastKey=direction;
      if(s.speed>=75 && direction){s.lastInput=direction;s.strafeAt=t;}
      if(s.speed<=22&&t-s.reversedAt<.25)s.stoppedAt=t;
    }
    const scoped=p.IsScoped();if(scoped){if(s.scopedAt===null)s.scopedAt=t;s.scopeLast=t;}
    else if(t-s.scopeLast>.07)s.scopedAt=null;
    if(isPeek(s.mode))peekState(s,p,t);
    if(s.mode==="tracking"){
      const b=s.bots.find(x=>x.visible);if(!b){s.trackingAt=null;return;}
      const dt=s.trackingAt===null?0:Math.min(.1,t-s.trackingAt);s.trackingAt=t;
      const trace=crosshair(p,1400),inRegion=regionAccept(s,trace.hitGroup);
      s.trackingTime+=dt;if(trace.hitEntity===b.pawn&&inRegion)s.tracked+=dt;
    }
  }
  function tick(t){
    const s=session;if(!s)return;
    if(!s.owner.IsValid()||!s.owner.IsConnected()){stop();return;}
    if(t>=s.nextScan){fill(s,t);s.nextScan=t+.2;}
    const p=pawnOf(s.owner);
    if(!p?.IsAlive()){
      if(p&&t>=(s.ownerResetAfter||0)){s.ownerResetAfter=t+1;p.Reset();}
      if(s.phase!=="run"&&t-s.created>18){say(text(s,"Не удалось подготовить игрока","Player unavailable"));stop();}
      return;
    }
    if(s.ownerPawn!==p || s.replaceOwner){stationOwner(s);s.replaceOwner=false;}
    if(s.phase==="gather"){
      if(s.bots.length<s.settings.targets){
        if(t-s.created>18){say(text(s,"Не удалось собрать ботов","Bots unavailable"));stop();}else overlay(s,t);
        return;
      }
      if(!s.bots.every(b=>{const pawn=pawnOf(b.c);if(pawn&&!pawn.IsAlive()&&t>=b.resetAfter){b.resetAfter=t+.6;pawn.Reset();}return pawn?.IsAlive();})){
        if(t-s.created>18)stop();return;
      }
      s.phase="run";s.started=t;s.end=t+s.settings.duration;
      if(s.mode==="reaction")s.bots.forEach(b=>schedule(s,b,t,.55+Math.random()*1.35));
    }
    flush(s,t);
    for(const b of s.bots){
      if(b.visible && (!b.pawn?.IsValid() || !b.pawn.IsAlive()))schedule(s,b,t,s.mode==="deathmatch"?.9:.35);
      if(s.mode==="reaction"&&b.visible&&t-b.revealed>1.8-.22*s.settings.difficulty){
        s.expired++;schedule(s,b,t,.65+Math.random()*1.35);
      }
      if(b.pending&&t>=b.at)reveal(s,b,t);
      if(b.visible&&moving(s.mode))moveBot(s,b,t);
    }
    if(t>=s.end){finish(s,t);return;}
    if(!s.settings.infiniteAmmo && s.ammoLeft!==null){
      const gun=p.FindWeapon(guns[s.settings.weapon]);
      if(gun){
        if(gun.GetClipAmmo()>s.ammoLeft)gun.SetClipAmmo(s.ammoLeft);
        const remaining=Math.max(0,s.ammoLeft-gun.GetClipAmmo());
        if(gun.GetReserveAmmo()>remaining)gun.SetReserveAmmo(remaining);
      }
    }
    if(s.batch&&t-s.batch.last>.25)closeBurst(s);
    samplePlayer(s,p,t);overlay(s,t);
  }
  function sameGun(s,weapon){
    return weapon?.IsValid() && weapon.GetOwner()===s.ownerPawn && weapon.GetClassName()===guns[s.settings.weapon];
  }
  function group(s,w){
    const t=now();let g=s.buckets.find(e=>e.time===t && e.weapon===w);
    if(!g){g={time:t,weapon:w,fire:0,damage:[],kills:[],impacts:[]};s.buckets.push(g);}
    return g;
  }
  function regionAccept(s,hit){
    return !(s.settings.headshotOnly||s.mode==="one_tap")||hit===1;
  }
  function fire({weapon}){
    const s=session;if(!s||s.phase!=="run"||!sameGun(s,weapon))return;
    const g=group(s,weapon);g.fire++;
    const p=s.ownerPawn;
    const eye=p.GetEyeAngles();g.speed=Math.hypot(p.GetAbsVelocity().x,p.GetAbsVelocity().y);
    g.stoppedAt=s.stoppedAt;g.scoped=p.IsScoped()||g.time-s.scopeLast<.055;g.scopeSince=s.scopedAt;
    g.peekVisible=s.wasVisible;g.peekOffset=s.peekOffset||0;g.viewYaw=eye.yaw;
    g.targets=s.bots.filter(b=>b.visible&&b.pawn?.IsValid()).map(b=>({b,life:b.life,first:b.shots===0,revealed:b.revealed}));
    if(g.targets.length){
      const origin=p.GetEyePosition(),k=Math.PI/180,cp=Math.cos(eye.pitch*k);
      const axis={x:cp*Math.cos(eye.yaw*k),y:cp*Math.sin(eye.yaw*k),z:-Math.sin(eye.pitch*k)};
      g.aimOffset=Math.min(...g.targets.map(({b})=>{
        const pos=b.pawn.GetAbsOrigin(),dx=pos.x-origin.x,dy=pos.y-origin.y;
        const dz=pos.z+(s.settings.headshotOnly||s.mode==="one_tap"?64:48)*b.pawn.GetModelScale()-origin.z;
        const dot=(axis.x*dx+axis.y*dy+axis.z*dz)/Math.max(.001,Math.hypot(dx,dy,dz));
        return Math.acos(Math.max(-1,Math.min(1,dot)))/k;
      }));
    }
    for(const x of g.targets)x.b.shots++;
    if(s.settings.infiniteAmmo){
      const data=weapon.GetData();weapon.SetClipAmmo(data.GetMaxClipAmmo());weapon.SetReserveAmmo(data.GetMaxReserveAmmo());
    }else s.ammoLeft=s.ammoLeft===null?weapon.GetClipAmmo()+weapon.GetReserveAmmo():Math.max(0,s.ammoLeft-1);
  }
  function damage(event){
    const s=session;if(!s||s.phase!=="run"||!sameGun(s,event.weapon)||event.attacker!==s.ownerPawn||!(event.damageTypes&(2|1024))||!(event.damage>0))return;
    const b=member(event.player);if(!b)return;
    group(s,event.weapon).damage.push({b,life:b.life,head:event.hitGroup===1});
  }
  function impact({weapon,position}){
    const s=session;if(!s||s.phase!=="run"||s.mode!=="spray"||!sameGun(s,weapon)||!position)return;
    group(s,weapon).impacts.push({...position});
  }
  function kill({player,attacker,weapon}){
    const s=session;if(!s||s.phase!=="run")return;
    if(player===s.ownerPawn){s.deaths++;s.replaceOwner=true;s.ownerResetAfter=now()+.75;return;}
    const b=member(player);if(!b)return;
    if(attacker===s.ownerPawn && sameGun(s,weapon))group(s,weapon).kills.push({b,life:b.life});
    // Keep this target active until all damage/fire callbacks for the same server tick have arrived.
  }
  function modify(e){
    const s=session;if(!s)return;
    const b=s.bots.find(x=>x.pawn===e.player);
    if(b){
      if(s.phase!=="run"||!b.visible||e.attacker!==s.ownerPawn||!sameGun(s,e.weapon)||!regionAccept(s,e.hitGroup))return {abort:true};
      return;
    }
    if(e.player===s.ownerPawn&&s.mode!=="deathmatch")return {abort:true};
    if(e.attacker===s.ownerPawn && e.player!==s.ownerPawn)return {abort:true};
    if(e.player===s.ownerPawn&&s.mode==="deathmatch"&& !s.bots.some(x=>x.pawn===e.attacker && x.visible))return {abort:true};
  }
  function reset({player}){
    const s=session;if(!s)return;
    if(controllerOf(player)===s.owner){s.replaceOwner=true;return;}
    const b=s.bots.find(b=>b.c===controllerOf(player));
    if(b){b.pawn=player;b.visible=false;b.pending=true;b.at=Math.max(b.at||0,now()+.06);}
  }
  function disconnect({playerSlot}){
    if(session?.owner?.IsValid() && session.owner.GetPlayerSlot()===playerSlot)stop();
  }
  function cycle(s,b,t,delay=.16){schedule(s,b,t,delay);}
  function evaluate(s,g){
    if(!g.fire)return; // Never translate a damage/impact callback or a scripted kill into a shot.
    s.shots+=g.fire;s.observedDamage+=g.damage.length;
    const hit=g.damage.length>0;if(hit)s.hits++;
    if(!hit&&g.aimOffset!==undefined){
      s.feedback=text(s,"При выстреле","At shot")+" "+Math.round(g.speed)+" u/s · "+
        text(s,"до центра цели","off target centre")+" "+round(g.aimOffset)+"°";
    }
    if(!s.batch||g.time-s.batch.last>.25){closeBurst(s);s.batch={shots:0,hits:0,last:g.time,previous:null};}
    const burst=s.batch;burst.shots+=g.fire;if(hit)burst.hits++;
    if(g.speed>22)s.movementShots++;
    const gap=g.time-s.lastShot;s.lastShot=g.time;burst.last=g.time;
    const registered=new Set();
    for(const k of g.kills){
      const record=g.damage.find(d=>d.life===k.life);
      if(!record||registered.has(k.life))continue;
      registered.add(k.life);s.kills++;if(record.head)s.hs++;
      if(["static","moving","flick","deathmatch"].includes(s.mode))s.score++;
      if(s.mode==="awp"&&g.scoped){s.score++;if(g.scopeSince!==null)s.scopeTimes.push(round(1000*(g.time-g.scopeSince)));}
    }
    if(s.mode==="reaction"&&!g.targets?.length)s.premature++;
    for(const target of g.targets||[]){
      const {b,life}=target,contact=g.damage.find(d=>d.life===life);if(!contact)continue;
      const stillCurrent=()=>b.visible&&b.life===life;
      if(s.mode==="reaction"&&target.first){s.firstHits.push(round((g.time-target.revealed)*1000));s.score++;}
      if(s.mode==="micro"){s.score++;if(stillCurrent())cycle(s,b,g.time);}
      if(s.mode==="pistol"){if(target.first)s.score++;if(stillCurrent())cycle(s,b,g.time);}
      if(s.mode==="one_tap"&&contact.head&&gap>=.26)s.score++;
      if(s.mode==="counter_strafe"&&g.speed<=22&&g.time-g.stoppedAt<.3){s.score++;s.stoppedAt=-9;s.reversedAt=-9;}
      if(s.mode==="transfer"){
        if(burst.previous!==null&&burst.previous!==b.c)s.score++;
        burst.previous=b.c;
      }
      if(s.mode==="wide_peek"&&g.peekVisible&&g.peekOffset>=s.cover.width*.75){s.score++;stationOwner(s);}
      if(s.mode==="jiggle"&&g.peekVisible&&s.peekStarted!==null)s.peekHit=true;
    }
    if(s.mode==="reaction"&&g.targets?.length){
      const b=g.targets[0].b;if(b.visible&&b.life===g.targets[0].life)cycle(s,b,g.time,.65+Math.random()*1.35);
    }
    if(s.mode==="spray"&&g.impacts.length&&g.targets?.length){
      const b=g.targets[0].b,point=g.impacts[0],center=vector(b.position);
      const dy=point.z-(center.z+48),r=g.viewYaw*Math.PI/180;
      const dx=-(point.x-center.x)*Math.sin(r)+(point.y-center.y)*Math.cos(r);
      const marker=hit?"●":Math.abs(dx)>Math.abs(dy)?dx>0?"←":"→":dy>0?"↑":"↓";
      s.pattern.push(marker);if(s.pattern.length>16)s.pattern.shift();
    }
  }
  function flush(s,t){
    const due=s.buckets.filter(g=>g.time<t);s.buckets=s.buckets.filter(g=>g.time>=t);
    for(const g of due)evaluate(s,g);
  }
  onTick(tick);
  return {available,start,stop,restart,owns,modes,get session(){return session;},events:{fire,damage,impact,kill,modify,reset,disconnect}};
})();
