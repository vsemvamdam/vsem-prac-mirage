// World controls live in the additive vsem_field spawn group.
const field = (() => {
  const modes = ["Free Practice","Learn","Test","Pro Utility","Instant Training","Execute","Retake"];
  const entityCache = new Map(), visible = new Map(), frames = new Map(), pads = new Map(), nativePads=[];
  const destinationZones=new WeakMap();
  let owner, board, nextTick = 0, nextScan = 0, spotsKey, aimKey, initialized = false;
  const rad = Math.PI/180;
  const add = (a,b,k=1) => ({x:a.x+k*b.x,y:a.y+k*b.y,z:a.z+k*b.z});
  const lift = (p,z) => ({x:p.x,y:p.y,z:p.z+z});
  const dot = (a,b) => a.x*b.x+a.y*b.y+a.z*b.z;
  const delta = (a,b) => ({x:a.x-b.x,y:a.y-b.y,z:a.z-b.z});
  const direction = a => ({x:Math.cos(a.pitch*rad)*Math.cos(a.yaw*rad),y:Math.cos(a.pitch*rad)*Math.sin(a.yaw*rad),z:-Math.sin(a.pitch*rad)});
  const trace = (start,end) => Instance.TraceLine({start,end,ignorePlayers:true});
  function entity(key){
    let e=entityCache.get(key);
    if(!e?.IsValid()){e=Instance.FindEntityByName("vf_"+key);if(e)entityCache.set(key,e);}
    return e;
  }
  function hide(key){
    if(!visible.has(key))return;
    entity(key)?.FireInput({input:"Disable"});visible.delete(key);
  }
  function put(key,pos,angles,message){
    const signature=[pos.x,pos.y,pos.z,angles.pitch,angles.yaw,angles.roll,message].join("|");
    if(signature===visible.get(key))return;
    const e=entity(key);if(!e)return;
    e.Teleport({position:pos,angles});
    if(message!==undefined)e.FireInput({input:"SetMessage",value:message});
    if(!visible.has(key))e.FireInput({input:"Enable"});
    visible.set(key,signature);
  }
  const upright={pitch:0,yaw:0,roll:90};
  function clear(){
    for(const key of [...visible.keys()])hide(key);
    aimKey=undefined;spotsKey=undefined;board=undefined;
  }
  function initialize(){
    if(!entity("board"))return false;
    if(initialized)return true;
    const native={T:Entities.FindByClass("info_player_terrorist"),CT:Entities.FindByClass("info_player_counterterrorist")};
    for(const p of FIELD_CONFIG.pads){
      if(native[p.side].some(e=>dist(e.GetAbsOrigin(),p.origin)<1)){
        const label=p.side+" "+(p.priority>1?"R"+p.priority+"·":p.priority?"R":"")+p.num;
        nativePads.push({...p,label});
        for(const l of nades.lineups){
          const zOk=p.floor?Math.abs(l.pos.z-p.floor.z)<7:Math.abs(l.pos.z-p.origin.z)<70;
          if((l.side||HUB_LABELS[l.id]?.side)===p.side && dist2d(l.pos,p.origin)<3 && zOk && p.num!=null)pads.set(l.id,{...p,label});
        }
      }
    }
    initialized=true;return true;
  }
  function state(c){
    const s=hubState(c);
    return s.field??={mode:"Learn",page:0,filter:{side:"*",type:"*",zone:"*",difficulty:"*"},help:true,active:false};
  }
  function leave(c){
    const s=state(c);s.active=false;s.near=null;s.sequence=null;s.selected=null;
    if(owner===c){clear();owner=undefined;}
  }
  function rig(station){
    if(frames.has(station.zone))return frames.get(station.zone);
    let best=null;
    // Fit the entire board in open space. A centre ray alone misses corners at doorways.
    for(const [dx,dy] of [[0,0],[36,0],[-36,0],[0,36],[0,-36],[55,55],[-55,55],[55,-55],[-55,-55]]){
    let stand=station.pos;
    if(dx||dy){
      const high=add(lift(station.pos,35),{x:dx,y:dy,z:0}),floor=trace(high,lift(high,-90));
      if(floor.startedInSolid||!floor.didHit)continue;
      stand=lift(floor.end,.08);
    }
    const eye=lift(stand,64);
    for(const turn of [0,45,-45,90,-90,135,-135,180]){
      const yaw=station.yaw+turn;
      const f=direction({yaw,pitch:0}),right={x:f.y,y:-f.x,z:0};
      let room=103;
      for(const x of [-57,0,57])for(const z of [-38,0,39]){
        const end=lift(add(add(eye,f,103),right,x),z),hit=trace(eye,end);
        if(hit.startedInSolid)room=0;
        else if(hit.didHit)room=Math.min(room,Math.max(0,dot(delta(hit.end,eye),f)-5));
      }
      if(!best || room>best.room)best={right,f,yaw,room,stand,center:add(eye,f,room)};
      if(room===103)break;
    }
    if(best?.room>=85)break;
    }
    if(best.room<60)return;
    frames.set(station.zone,best);return best;
  }
  function destinationZone(l){
    if(destinationZones.has(l))return destinationZones.get(l);
    const nearest=FIELD_CONFIG.stations.filter(s=>["A-Site","B-Site","Mid"].includes(s.zone))
      .sort((a,b)=>dist(a.pos,l.dest)-dist(b.pos,l.dest))[0];
    destinationZones.set(l,nearest?.zone);
    return nearest?.zone;
  }
  function zone(l){
    const spawn=pads.get(l.id);
    return l.fieldZone||(spawn?spawn.side+"-Spawn":destinationZone(l));
  }
  const side=l=>l.side||HUB_LABELS[l.id]?.side;
  const difficulty=l=>({simple:"I",easy:"I",medium:"II",moderate:"II",complex:"III",hard:"III"}[l.sourceDifficulty])||HUB_LABELS[l.id]?.difficulty||({beginner:"I",intermediate:"II",advanced:"III"}[l.difficulty])||"I";
  const matches=(a,b)=>a==="*"||a===b;
  function cards(c,station,group){
    const s=state(c),filter=s.filter;
    const choices=nades.lineups.filter(l=>{
      const pro=l.source||l.relatedSources?.length;
      if(s.mode==="Pro Utility"?!pro:(!l.active&&!l.user))return false;
      if(!matches(filter.side,side(l))||!matches(filter.type,l.type)||!matches(filter.difficulty,difficulty(l)))return false;
      if(!matches(filter.zone,zone(l))&&filter.zone!==destinationZone(l))return false;
      if(s.mode==="Instant Training" && (!pads.has(l.id)||l.type!=="smoke"))return false;
      if(s.mode==="Execute"||s.mode==="Retake")return (FIELD_CONFIG.sequences[s.sequence]||[]).includes(l.id);
      if(!station)return true;
      const k=station.zone,meta=HUB_LABELS[l.id]?.tags||[];
      if(k.endsWith("-Spawn")){
        const team=k.split("-")[0];
        return pads.get(l.id)?.side===team || s.mode!=="Instant Training"&&side(l)===team&&dist2d(l.pos,station.pos)<750;
      }
      if(k==="Retake")return meta.includes("retake")||FIELD_CONFIG.sequences["A Retake"].includes(l.id)||FIELD_CONFIG.sequences["B Retake"].includes(l.id);
      if(k==="Execute")return side(l)==="T"&&meta.includes("execute");
      if(k==="Anti-Rush")return side(l)==="CT" && ["smoke","he","molotov","flash"].includes(l.type);
      if(k==="Mid Control")return destinationZone(l)==="Mid"||/window|catwalk|connector|top mid/i.test(l.destination||l.nameEn||HUB_LABELS[l.id]?.en||"");
      return destinationZone(l)===k||dist(l.pos,station.pos)<240;
    });
    const list=s.sequence && ["Execute","Retake"].includes(s.mode)?choices.sort((a,b)=>FIELD_CONFIG.sequences[s.sequence].indexOf(a.id)-FIELD_CONFIG.sequences[s.sequence].indexOf(b.id)):choices;
    if(!group)return list;
    if(s.mode==="Instant Training"||station?.zone.endsWith("-Spawn")){
      return list.sort((a,b)=>(pads.get(a.id)?.priority||0)-(pads.get(b.id)?.priority||0)||(pads.get(a.id)?.num||0)-(pads.get(b.id)?.num||0));
    }
    return list;
  }
  function start(c,mode,stationName,sequence){
    const filter=state(c).filter,defaultZone=filter.zone!=="*"?filter.zone:filter.side==="CT"?"CT-Spawn":"T-Spawn";
    const station=FIELD_CONFIG.stations.find(z=>z.zone===(stationName||defaultZone))||FIELD_CONFIG.stations[0];
    if(humans().some(other=>other!==c && (prefire.isOwner(other)||hubOwns(other))) || (owner&&owner!==c&&owner.IsConnected()))return false;
    hubEndProgram(c,false);hubModulesStop(c);
    const s=state(c);s.mode=mode;s.active=true;s.page=0;s.near=null;s.selected=null;s.padSelected=null;
    s.sequence=sequence||(mode==="Execute"?"A Execute":mode==="Retake"?"A Retake":null);
    hubState(c).inRoom=false;owner=c;spotsKey=undefined;aimKey=undefined;
    const pawn=pawnOf(c);if(!pawn)return false;
    const frame=rig(station);
    placePawn(pawn,frame?.stand||station.pos,{pitch:0,yaw:frame?.yaw??station.yaw});
    s.station=station.zone;
    // A ranged weapon is needed even when the player came from a grenade-only exercise.
    const pistol=["weapon_glock","weapon_usp_silencer","weapon_hkp2000"].map(n=>pawn.FindWeapon(n)).find(Boolean)||pawn.GiveNamedItem("weapon_deagle",true)||pawn.FindWeapon("weapon_deagle");
    if(pistol)pawn.SwitchToWeapon(pistol);
    hudSet(c.GetPlayerSlot(),mode.toUpperCase(),"VSEM  /  "+station.zone,hubLang(c,"Выстрел — выбор. R с гранатой — повтор. E на метке — смена броска.","Shoot to choose. Reload with a grenade to retry. Use at a marker to cycle."));
    s.entered=now();return true;
  }
  function select(c,l,walk=false){
    if(!l)return;
    const s=state(c),ns=nades.st(c.GetPlayerSlot()),p=pawnOf(c),i=nades.lineups.indexOf(l);
    if(!p || i<0)return;
    ns.hubUtilityMode=s.mode==="Test"?"exam":"learn";ns.hubSelectedAt=now();
    if(ns.hubUtilityMode==="exam")cmd("sv_grenade_trajectory_prac_pipreview 0");
    if(walk){
      ns.selection=(ns.selection||0)+1;ns.cur=i;ns.airborne=false;nades.equip(p,l.type,recipeGrenade(l));
    }else nades.goto(c,i,true);
    s.selected=l.id;s.near=l.id;s.padSelected=pads.get(l.id)?.label;aimKey=undefined;
    const src=l.source||l.relatedSources?.[0],place=l.destination||hubCardTitle(c,l);
    const move=l.releasePoint?Math.round(dist2d(l.pos,l.releasePoint)):null;
    const movement=move>0?" · "+move+" u":"";
    if(s.mode!=="Test"&&s.help){
      hudSet(c.GetPlayerSlot(),hubCardTitle(c,l),grenadeLabel(l)+" → "+place,howText(l)+movement);
      if(src){
        const alive=src.aliveAtThrow,context=alive?.own===1&&alive.opponents>0?"1v"+alive.opponents:"";
        say([src.player,src.team,src.match||src.event,"R"+src.round,context].filter(Boolean).join(" · ")+(l.active?"":" · калибровка"));
      }
    }else if(s.mode!=="Test")hudSet(c.GetPlayerSlot(),hubCardTitle(c,l),"","");
    if(!walk && s.mode==="Learn"&&l.ref&&!l.ref.replayPending){
      const selection=ns.selection;after(.65,()=>{if(ns.selection===selection&&c.IsValid()&&s.mode==="Learn"&&s.help)demo(c,l);});
    }
  }
  function demo(c,l){
    if(!l?.ref||l.ref.replayPending||l.ok===false)return;
    const ref=l.ref,p=pawnOf(c);if(!p)return;
    const g=nades.spawn(()=>Instance.SpawnGrenadeProjectile({type:ref.grenadeType??recipeGrenade(l),position:ref.p,velocity:ref.v,angularVelocity:ref.av}));
    if(g)nades.synthetic.add(g);
  }
  function setHelp(c,on){
    const s=state(c);s.help=on;aimKey=undefined;spotsKey=undefined;
    const l=nades.lineups[nades.st(c.GetPlayerSlot()).cur];
    if(!on){hudSet(c.GetPlayerSlot(),l?hubCardTitle(c,l):s.mode,"","");return;}
    if(l&&s.mode!=="Test")hudSet(c.GetPlayerSlot(),hubCardTitle(c,l),grenadeLabel(l)+" → "+(l.destination||hubCardTitle(c,l)),howText(l));
  }
  function anchor(l,p){
    const duck=l.input?.crouch??(/crouch|присед/i.test(l.desc||"")&&!/stand up/i.test(l.desc||""));
    const eye=p && dist2d(p.GetAbsOrigin(),l.pos)<1 && Math.abs(p.GetAbsOrigin().z-l.pos.z)<2 && p.IsDucked()===duck ?
      p.GetEyePosition():lift(l.pos,duck?46:64);
    const f=direction(l.ang),end=add(eye,f,5000),hit=trace(eye,end);
    const surface=dist(eye,hit.end);
    const d=hit.didHit&&!hit.startedInSolid?Math.max(.5,surface-Math.max(.45,Math.min(16,surface*.012))):1600;
    return {point:add(eye,f,d),distance:d};
  }
  function target(l,p,enabled){
    const key=enabled&&l?l.id+"|"+l.recipeHash:null;
    if(aimKey===key)return;
    for(let i=0;i<5;i++)hide("aim"+i);
    for(let i=0;i<7;i++)hide("stride"+i);
    hide("release");hide("origin");aimKey=key;
    if(!key)return;
    const a=anchor(l,p),i=[55,210,720,2100].filter(threshold=>a.distance>threshold).length;
    put("aim"+i,a.point,{pitch:0,yaw:l.ang.yaw-90,roll:-l.ang.pitch});
    put("origin",lift(l.pos,2),upright,"⊥");
    if(l.releasePoint && dist2d(l.pos,l.releasePoint)>1){
      const d=dist2d(l.pos,l.releasePoint),yaw=Math.atan2(l.releasePoint.y-l.pos.y,l.releasePoint.x-l.pos.x)/rad;
      put("release",lift(l.releasePoint,3),upright,"◆  RELEASE");
      put("origin",lift(l.pos,4),upright,"⊥  "+Math.round(d)+" u  /  "+Math.round(yaw)+"°");
      for(const [i,xy] of (l.runPath||[]).entries()){
        const z=l.pos.z+(l.releasePoint.z-l.pos.z)*(i+1)/8;
        const high={...xy,z:z+45},hit=trace(high,lift(high,-120));
        if(hit.didHit&&!hit.startedInSolid)put("stride"+i,lift(hit.end,3),upright,"◆");
      }
    }
  }
  function refreshSpots(c,on){
    const s=state(c),key=[on,s.mode,s.sequence,...Object.values(s.filter),nades.lineups.length].join("|");
    if(spotsKey===key)return;
    spotsKey=key;
    const available=on?cards(c):[],spots=[];
    for(const l of available)if(!spots.some(p=>dist(p,l.pos)<2))spots.push(l.pos);
    for(const k of [...visible.keys()])if(k.startsWith("spot"))hide(k);
    spots.forEach((p,i)=>put("spot"+i,lift(p,.45),{pitch:0,yaw:45,roll:0}));
  }
  function buttonAt(eye,ray,frame,grid=false){
    const denominator=dot(ray,frame.f);if(denominator<=.01)return;
    const t=dot(delta(frame.center,eye),frame.f)/denominator;
    if(t<1||t>430)return;
    const impact=add(eye,ray,t),rel=delta(impact,frame.center),x=dot(rel,frame.right),z=rel.z;
    if(Math.abs(x)>54)return;
    if(z>=-35&&z<=-24.5){const i=Math.floor((x+54)/22);if(i>=0&&i<5&&(x+54)%22<=20)return {id:"key"+i,impact};}
    for(let i=0;i<4;i++)if(Math.abs(z-(19-i*12))<=5.3){
      if(!grid)return {id:"row"+i,impact};
      const col=Math.floor((x+54)/21.6);
      if(col<5&&Math.abs(x-(-43.2+col*21.6))<9.8)return {id:"pad"+(i*5+col),impact};
    }
  }
  function shoot(weapon){
    if(!board || !owner?.IsValid() || !weapon?.IsValid() || menus.has(owner.GetPlayerSlot()))return;
    const p=pawnOf(owner);if(!p||weapon.GetOwner()!==p)return;
    const eye=p.GetEyePosition(),hit=buttonAt(eye,direction(p.GetEyeAngles()),board.frame,board.grid);if(!hit)return;
    const obstruction=trace(eye,hit.impact);
    if(obstruction.startedInSolid || (obstruction.didHit&&dist(eye,obstruction.end)+1<dist(eye,hit.impact)))return;
    const s=state(owner),t=now();if(t<(s.nextShot||0))return;s.nextShot=t+.22;
    const capacity=weapon.GetData().GetMaxClipAmmo();
    if(capacity>0)weapon.SetClipAmmo(capacity);
    const list=board.list;
    const choose=index=>{
      const item=list[index];if(!item)return;
      if(!board.overview)return select(owner,item);
      const recipe=cards(owner).find(l=>pads.get(l.id)?.label===item.label);
      if(recipe)return select(owner,recipe);
      const ground=trace(lift(item.origin,2),lift(item.origin,-128));
      const floor=item.floor||(ground.didHit&&!ground.startedInSolid?lift(ground.end,.04):item.origin);
      nades.st(owner.GetPlayerSlot()).cur=-1;
      s.selected=null;s.near=null;s.padSelected=item.label;
      placePawn(p,floor,p.GetEyeAngles());
      hudSet(owner.GetPlayerSlot(),item.label,hubLang(owner,"Позиция появления","Spawn position"),hubLang(owner,"Для этой позиции пока нет проверенной раскидки.","This position has no verified lineup yet."));
    };
    if(hit.id.startsWith("pad"))choose(Number(hit.id.slice(3)));
    else if(hit.id.startsWith("row"))select(owner,list[s.page*4+Number(hit.id.slice(3))]);
    else switch(hit.id){
      case "key0":s.page=(s.page+board.pages-1)%board.pages;break;
      case "key1":s.page=(s.page+1)%board.pages;break;
      case "key2":if(list.length)choose(Math.floor(Math.random()*list.length));break;
      case "key3":setHelp(owner,!s.help);break;
      case "key4":select(owner,nades.lineups[nades.st(owner.GetPlayerSlot()).cur]);break;
    }
  }
  const padKeys=Array.from({length:20},(_,i)=>"pad"+i);
  const panelKeys=["board","grid","title",...padKeys,...Array.from({length:4},(_,i)=>"row"+i),...Array.from({length:5},(_,i)=>"key"+i)];
  function panel(c,station){
    const frame=station&&rig(station);if(!frame){panelKeys.forEach(hide);board=null;return;}
    const s=state(c);if(board?.station!==station)s.page=0;
    const panelKey=[s.mode,s.sequence,s.page,s.help,s.selected,s.padSelected,...Object.values(s.filter),nades.lineups.length,hubProfile(c).lang].join("|");
    if(board?.station===station&&board.panelKey===panelKey)return;
    let list=cards(c,station,true),pages=Math.max(1,Math.ceil(list.length/4)),heading=station.zone.toUpperCase();
    const spawnSide=station.zone.endsWith("-Spawn")?station.zone.split("-")[0]:null;
    const navigation=spawnSide&&s.mode==="Instant Training";
    const grid=spawnSide&&(navigation||list.length>0&&list.every(l=>pads.has(l.id)));
    let overview=false;
    if(grid){
      const groups=new Map();
      for(const l of list){
        const name=l.destination||FIELD_CONFIG.destinations?.[l.id]||hubCardTitle(c,l);
        if(!groups.has(name))groups.set(name,[]);
        groups.get(name).push(l);
      }
      const sheets=[];
      for(const [name,items] of groups){
        const lanes=[];
        for(const l of items){
          let lane=lanes.find(row=>row.length<20&&!row.some(x=>pads.get(x.id).label===pads.get(l.id).label));
          if(!lane){lane=[];lanes.push(lane);}lane.push(l);
        }
        lanes.forEach((items,i)=>sheets.push({name:name+(i?" · "+(i+1):""),items}));
      }
      if(navigation){
        const positions=nativePads.filter(p=>p.side===spawnSide).sort((a,b)=>a.priority-b.priority||a.num-b.num);
        for(let i=0;i<positions.length;i+=20)sheets.push({name:spawnSide+" / SPAWNS",items:positions.slice(i,i+20),overview:true});
      }
      if(!sheets.length)sheets.push({name:heading,items:[],overview:true});
      pages=sheets.length;s.page=Math.min(s.page,pages-1);list=sheets[s.page].items;heading=sheets[s.page].name.toUpperCase();overview=Boolean(sheets[s.page].overview);
    }
    s.page=Math.min(s.page,pages-1);
    const face={pitch:0,yaw:frame.yaw-90,roll:90};
    const at=(x,z)=>lift(add(add(frame.center,frame.right,x),frame.f,-.55),z);
    hide(grid?"board":"grid");put(grid?"grid":"board",frame.center,{...face,roll:0});
    put("title",at(0,32),face,"VSEM   /   "+heading+"     "+(s.page+1)+"·"+pages);
    if(grid){
      for(let i=0;i<4;i++)hide("row"+i);
      padKeys.forEach((key,i)=>{
        const l=list[i];if(!l){hide(key);return;}
        const p=overview?l:pads.get(l.id);
        const number=(p.priority>1?"R"+p.priority+"·":p.priority?"R":"")+p.num;
        put(key,at(-43.2+i%5*21.6,19-Math.floor(i/5)*12),face,((overview?s.padSelected===p.label:s.selected===l.id)?"● ":"")+number);
      });
    }else padKeys.forEach(hide);
    for(let i=0;!grid&&i<4;i++){
      const l=list[s.page*4+i];if(!l){if(i===0)put("row0",at(0,19),face,hubLang(c,"Нет бросков по фильтру","No matching lineups"));else hide("row"+i);continue;}
      const name=l.destination||hubCardTitle(c,l),prefix=pads.get(l.id)?.label||l.type.toUpperCase();
      put("row"+i,at(0,19-i*12),face,(s.selected===l.id?"● ":"")+prefix+"   "+(name.length>27?name.slice(0,25)+"…":name));
    }
    ["‹","›","RANDOM",s.help?"HELP ✓":"HELP","RETRY"].forEach((t,i)=>put("key"+i,at(-44+22*i,-30),face,t));
    board={station,frame,list,pages,grid,overview,panelKey};
  }
  function tick(t){
    if(t<nextTick)return;nextTick=t+.16;
    const users=humans();
    if(owner&&!users.includes(owner)){clear();owner=undefined;}
    const c=owner||users[0];if(!c)return;
    const s=state(c),ns=nades.st(c.GetPlayerSlot()),p=pawnOf(c),l=nades.lineups[ns.cur];
    if(!p?.IsAlive()||prefire.s||hubOwns(c)||hubState(c).inRoom ||(!s.active&&!l)){if(visible.size)clear();return;}
    if(t<nextScan&&!initialized)return;
    if(!initialize()){nextScan=t+1;return;}
    const exam=ns.hubUtilityMode==="exam"||s.active&&s.mode==="Test";
    const help=s.help&&!exam&&(s.active||users.length===1);
    target(l,p,help);refreshSpots(c,help&&s.active);
    if(!s.active)return;
    const origin=p.GetAbsOrigin();
    FIELD_CONFIG.stations.forEach((z,i)=>put("station"+i,lift(z.pos,22),upright,z.zone.toUpperCase()));
    const chosen=FIELD_CONFIG.stations.find(z=>z.zone===s.station);
    const nearest=chosen&&dist(origin,rig(chosen)?.stand||chosen.pos)<75?chosen:[...FIELD_CONFIG.stations].sort((a,b)=>dist(a.pos,origin)-dist(b.pos,origin))[0];
    panel(c,dist(nearest.pos,origin)<310?nearest:null);
    const use=p.IsInputPressed(1<<7),reload=p.IsInputPressed(1<<10);
    if(!menus.has(c.GetPlayerSlot())&&!use&&reload&&!s.reloadHeld&&l&&p.GetActiveWeapon()?.GetClassName()===nadeWeapon(l.type,p.GetTeamNumber(),recipeGrenade(l)))select(c,l);
    if(s.mode==="Free Practice"&&t>s.entered+.8){
      const options=cards(c).filter(q=>dist(q.pos,origin)<32).sort((a,b)=>dist(a.pos,origin)-dist(b.pos,origin));
      let near=options.find(q=>q.id===s.selected)||options[0];
      if(near&&use&&!reload&&!s.useHeld&&!menus.has(c.GetPlayerSlot()))near=options[(options.indexOf(near)+1)%options.length];
      if(near&&s.near!==near.id)select(c,near,true);
      if(!near)s.near=null;
    }
    if(["Execute","Retake","Instant Training"].includes(s.mode)&&s.selected&&use&&!reload&&!s.useHeld&&!menus.has(c.GetPlayerSlot()))field.next(c);
    s.useHeld=use;s.reloadHeld=reload;
  }
  onTick(tick);
  return {modes,state,start,select,leave,shoot,cards,anchor,buttonAt,demo,zone,side,difficulty,setHelp,
    next(c){const s=state(c),list=cards(c,null,true),i=list.findIndex(l=>l.id===s.selected);if(list.length)select(c,list[(i+1)%list.length]);},
    pad(l){initialize();return pads.get(l.id);},refresh(){spotsKey=undefined;aimKey=undefined;},tick};
})();
