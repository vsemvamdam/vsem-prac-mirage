const hubUI=new Map(),hubSchedules=new Map();
const hubMaps={mirage:"3842955447",dust2:"3852238881",inferno:"3852238214",ancient:"3852238337",anubis:"3852238522"};
const hubRoles=["universal","entry","awper","support","lurker","anchor","rifler"];
const hubDurations=[5,15,30,60,90];
const hubRolesText=["Universal","Entry Fragger","AWPer","Support","Lurker","Anchor","Rifler"];
const hubKinds=["smoke","flash","he","molotov","decoy"];
const hubLevels=["Beginner","Intermediate","Advanced","Elite","Pro"];
const hubProfiles=[
  {diff:0,shoot:false,hp:160,weapon:"ump",glow:true,roundsPerTarget:0},
  {diff:1,shoot:true,hp:140,weapon:"ump",glow:true,roundsPerTarget:0},
  {diff:2,shoot:true,hp:100,weapon:"m4",glow:false,roundsPerTarget:0},
  {diff:3,shoot:true,hp:80,weapon:"ak",glow:false,roundsPerTarget:5},
  {diff:3,shoot:true,hp:60,weapon:"rand",glow:false,roundsPerTarget:3}
];
function hubState(c){
  const slot=c.GetPlayerSlot();
  if(!hubUI.has(slot))hubUI.set(slot,{filter:"all",search:"",utilityMode:"learn",variant:"standard",days:7});
  return hubUI.get(slot);
}
function hubLang(c,ru,en){return hubProfile(c).lang==="en"?en:ru;}
function hubMapTitle(map){return map==="dust2"?"Dust II":map[0].toUpperCase()+map.slice(1);}
function hubEnterRoom(c, prepared=false) {
  if(!HUB_ROOM)return false;
  if(!prepared)return roomVisibility.enter(c,()=>hubEnterRoom(c,true));
  const pawn=pawnOf(c);if(!pawn?.IsAlive())return false;
  const [x,y,z,pitch,yaw]=HUB_ROOM.start;
  const floor=Instance.TraceLine({start:{x,y,z:z+12},end:{x,y,z:z-40},ignorePlayers:true});
  if(!floor.didHit||floor.startedInSolid||floor.normal.z<.7||floor.hitEntity?.GetEntityName()!=="vsem_hub_shell")return false;
  const feet={x,y,z:floor.end.z+2};
  if(Instance.TracePlayer({start:feet,player:pawn,isDucked:false}).startedInSolid)return false;
  if(pawn.IsNoclipping())pawn.SetMoveType(MOVE_WALK);
  placePawn(pawn,feet,{pitch,yaw});hubState(c).inRoom=true;
  hudSet(c.GetPlayerSlot(),"VSEM Training Hub",hubLang(c,"E у станции — выбор упражнения","Use a station to choose a drill"),hubLang(c,"Использовать + Перезарядка — меню","Use + Reload opens the hub"));
  return true;
}
function hubModule(kind){return kind==="aim"?(typeof aimLab!=="undefined"&&aimLab):(typeof senseLab!=="undefined"&&senseLab);}
function hubModulesStop(c) {
  if(typeof field!=="undefined")field.leave(c);
  if(prefire.isOwner(c))prefire.stop(false);
  for(const k of ["aim","sense"]){const lab=hubModule(k);if(lab?.session && lab.owns?.(c))lab.stop();}
  const ns=nades.st(c.GetPlayerSlot());
  if(ns.hubUtilityMode==="exam")cmd("sv_grenade_trajectory_prac_pipreview 1");
  ns.hubUtilityMode="learn";
  ns.cur=-1;ns.selection=(ns.selection||0)+1;ns.equipRequest=(ns.equipRequest||0)+1;
}
function hubCardTitle(c,l){
  if(hubProfile(c).lang==="ru"||l.user)return l.name;
  return (typeof HUB_LABELS!=="undefined" && HUB_LABELS[l.id]?.en)||l.name;
}
function hubRouteTitle(c,r){
  return hubProfile(c).lang==="ru"?r.name:r.id.split("_").map(w=>w==="to"?"→":w.length<3?w.toUpperCase():w[0].toUpperCase()+w.slice(1)).join(" ");
}
function hubStart(c,kind,id,settings={}) {
  if(nades.checking){say(hubLang(c,"Дождитесь окончания проверки броска.","Wait for the current validation to finish."));return false;}
  const owned=[prefire.s,hubModule("aim")?.session,hubModule("sense")?.session].find(s=>s?.owner && s.owner!==c);
  if(owned){say(hubLang(c,"Сейчас тренируется другой игрок.","Another player is using the training session."));return false;}
  hubState(c).inRoom=false;
  if(kind==="utility"){
    const i=nades.lineups.findIndex(l=>l.id===id);
    if(i<0)return false;
    hubModulesStop(c);
    const state=nades.st(c.GetPlayerSlot()),mode=settings.mode||hubState(c).utilityMode;
    state.hubUtilityMode=mode;state.hubSelectedAt=now();
    if(mode==="exam")cmd("sv_grenade_trajectory_prac_pipreview 0");
    nades.goto(c,i);return true;
  }
  if(kind==="prefire"){
    const r=prefire.routes.find(r=>r.id===id);if(!r)return false;
    hubModulesStop(c);
    const variant=settings.variant||hubState(c).variant;
    const options={...store.settings,mode:variant==="random"?"rand":"full",variant, ...settings};
    if(variant==="whole")return prefireExt.startChain(c,r.id,options);
    if(variant==="crosshair")options.hs=true;
    const route=hubRouteVariant(r,variant,hubState(c).segment||0);
    prefire.start(c,route,options);return true;
  }
  const lab=hubModule(kind);
  if(kind==="sense"&&id.includes("/")){
    const [map,mode,site]=id.split("/");
    if(map!==MAP_DATA.map||!["A","B"].includes(site))return false;
    id=mode;settings={...settings,site};
  }
  if(kind==="aim" && id.includes(".")){
    const [mode,arena]=id.split(".");id=mode;settings={...settings,arena};
  }
  if(!["aim","sense"].includes(kind)||!lab?.available()||!lab.modes.some(x=>x.id===id))return false;
  hubModulesStop(c);return lab.start(c,id,{...hubProfile(c)[kind],lang:hubProfile(c).lang,...settings});
}
function hubRouteVariant(route,mode,segment) {
  if(!["segment","entry","offangle"].includes(mode))return route;
  let targets=route.targets,start=route.start;
  if(mode==="entry")targets=targets.slice(0,Math.min(9,targets.length));
  if(mode==="segment"){
    const offset=Math.max(0,Math.min(2,segment));
    const begin=Math.floor(targets.length*offset/3),end=Math.floor(targets.length*(offset+1)/3);
    targets=targets.slice(begin,end);
    if(offset&&route.guide?.length){
      const waypoint=route.guide[Math.min(route.guide.length-1,Math.floor(route.guide.length*offset/3))];
      start=[...waypoint,...route.start.slice(3)];
    }
  }
  if(mode==="offangle"){
    const guide=route.guide?.length?route.guide:[route.start];
    const rank=targets.map((p,i)=>({i,d:Math.min(...guide.map(q=>Math.hypot(p[0]-q[0],p[1]-q[1])))}));
    const keep=new Set(rank.sort((a,b)=>b.d-a.d).slice(0,Math.max(3,Math.ceil(rank.length/3))).map(x=>x.i));
    targets=targets.filter((_,i)=>keep.has(i));
  }
  return {...route,id:route.id,targets,start,bots:Math.min(route.bots,targets.length),revision:route.revision+"/"+mode+"/"+segment};
}
function hubDay(){
  const t=hubEpoch();return t?Math.floor(t/86400000):0;
}
function hubRecommended(c){
  const history=hubProfile(c).history;
  const recent=history.slice(-18);
  const miss=[...recent].reverse().find(r=>!r.success&&r.exerciseId);
  if(miss && (miss.module==="utility"||miss.module==="prefire"))return {kind:miss.module,id:miss.exerciseId};
  const card=nades.lineups.filter(l=>l.active)[hubDay()%Math.max(1,nades.lineups.filter(l=>l.active).length)];
  return card?{kind:"utility",id:card.id}:{kind:"prefire",id:prefire.routes[0].id};
}
function hubDaily(c){
  const routes=prefire.routes;
  return {kind:"prefire",id:routes[hubDay()%routes.length].id};
}
function hubDrills(c) {
  const p=hubProfile(c),option=hubRecommended(c),r=prefire.routes;
  const list=[option,{kind:"prefire",id:r[hubDay()%r.length].id}];
  const aim=hubModule("aim"),sense=hubModule("sense");
  if(aim?.available()&&aim.modes.length){
    const wanted={awper:"awp",rifler:"burst",entry:"flick",support:"tracking",anchor:"spray",lurker:"one"}[p.role]||"static";
    list.push({kind:"aim",id:(aim.modes.find(m=>m.id.includes(wanted))||aim.modes[0]).id});
  }
  if(sense?.available()&&sense.modes.length){
    const wanted=p.role==="anchor"?"def":p.role==="entry"?"entry":"retake";
    list.push({kind:"sense",id:(sense.modes.find(m=>m.id.includes(wanted))||sense.modes[0]).id});
  }
  return list;
}
let hubProgramSerial=0;
function hubProgramCloseBlock(s,outcome) {
  if(!s.block || s.block.outcome)return;
  s.block.outcome=outcome;
  if(outcome==="success" || outcome==="failure")s.results++;
  if(outcome==="success")s.successes++;
  if(outcome==="expired")s.expired++;
  if(outcome==="cancelled")s.cancelled++;
}
function hubProgramSummary(slot,natural) {
  const s=hubSchedules.get(slot);if(!s)return;
  hubProgramCloseBlock(s,natural?"expired":"cancelled");
  hubSchedules.delete(slot);
  const elapsed=Math.max(0,now()-s.started);
  const summary={schema:2,at:hubEpoch(),minutes:s.minutes,role:s.role,elapsed:round(elapsed),completed:natural,
    attempts:s.step,startedBlocks:s.step,results:s.results,successes:s.successes,expired:s.expired,cancelled:s.cancelled};
  const history=s.profile.programs;history.push(summary);if(history.length>90)history.shift();
  return summary;
}
function hubProgramReport(c,r) {
  if(r.schema!==2)return [hubLang(c,"Сохранённые результаты","Recorded results")+" "+r.attempts,
                            hubLang(c,"Успехи","Successes")+" "+r.successes];
  return [hubLang(c,"Блоки","Blocks")+" "+r.startedBlocks+" · "+hubLang(c,"результаты","results")+" "+r.results+" · "+hubLang(c,"успехи","successes")+" "+r.successes,
          hubLang(c,"Истекло","Timed out")+" "+r.expired+" · "+hubLang(c,"отменено","cancelled")+" "+r.cancelled];
}
function hubEndProgram(c,natural) {
  const slot=c.GetPlayerSlot(),summary=hubProgramSummary(slot,natural);if(!summary)return;
  hubPersist(c);hubModulesStop(c);
  hudSet(slot,hubLang(c,natural?"Программа завершена":"Программа остановлена",natural?"Program finished":"Program stopped")+" · "+fmtTime(summary.elapsed),...hubProgramReport(c,summary));
}
function hubProgramStep(c,s) {
  if(hubSchedules.get(c.GetPlayerSlot())!==s)return;
  hubProgramCloseBlock(s,"expired");
  if(now()>=s.end || (s.once && s.step>=s.list.length && s.step>0)){hubEndProgram(c,true);return;}
  // Starting the next drill can synchronously emit the old Prefire stop record.
  s.block=undefined;s.part=undefined;
  const part=s.list[s.step%s.list.length];
  if(!part || !pawnOf(c) || !hubStart(c,part.kind,part.id)){hubEndProgram(c,false);return;}
  s.step++;s.part=part;
  const wholeMap=part.kind==="prefire" && prefireExt.chain?.owner===c;
  s.block={token:++hubProgramSerial,firstSerial:s.profile.serial||0,resultId:wholeMap?MAP_DATA.map+"/full-map":part.id};
  s.blockEnd=Math.min(s.end,now()+Math.max(30,Math.min(180,s.minutes*60/s.list.length)));
}
function hubProgram(c,minutes,list,once=false) {
  if(!hubDurations.includes(minutes))return;
  hubEndProgram(c,false);
  const profile=hubProfile(c);
  const s={owner:c,profile,minutes,role:profile.role,started:now(),end:now()+minutes*60,list:list||hubDrills(c),once,
    step:0,results:0,successes:0,expired:0,cancelled:0};
  hubSchedules.set(c.GetPlayerSlot(),s);hubProgramStep(c,s);
}
function hubUtilityBlock(c,lineup) {
  const s=hubSchedules.get(c.GetPlayerSlot());
  return s?.part?.kind==="utility" && s.part.id===lineup?.id && !s.block.outcome?s.block.token:undefined;
}
function hubProgramResult(c,result,throwBlock) {
  const s=hubSchedules.get(c.GetPlayerSlot()),block=s?.block;
  if(!block || block.outcome || s.part.kind!==result.module)return;
  if(result.module==="utility" && throwBlock!==block.token)return;
  if(block.resultId!==result.exerciseId&&block.resultId!==result.mode)return;
  if(result.id?.startsWith(MAP_DATA.map+"-") && Number(result.id.slice(MAP_DATA.map.length+1))<=block.firstSerial)return;
  const stopped=["stop","stop_between_routes"].includes(result.observations?.reason);
  hubProgramCloseBlock(s,stopped?"cancelled":result.success?"success":"failure");
  after(.8,()=>{if(s.block===block)hubProgramStep(c,s);});
}
function hubProgramDeadline(c,s,t) {
  const block=s.block;
  if(!block || block.deadlineQueued || t<s.blockEnd || (block.outcome && t<s.end))return;
  // Give the other entity thinks in this same server tick their final scoring opportunity.
  block.deadlineQueued=true;
  Instance.QueueAfterThinks(()=>{
    if(hubSchedules.get(c.GetPlayerSlot())!==s || s.block!==block)return;
    block.deadlineQueued=false;
    if(now()>=s.end)hubEndProgram(c,true);
    else if(!block.outcome)hubProgramStep(c,s);
  });
}
let nextHubInput=0;
const hubVariantLabels=[
  ["standard","Полный маршрут","Full route"],["random","Случайный набор","Random subset"],
  ["entry","Первый контакт","Entry fragger"],["crosshair","Только в голову","Crosshair placement"],
  ["offangle","Дальние углы","Off-angles"],["segment","Участок маршрута","Route segment"]
];
function hubMenu(c,screen="home",page=0){
  if(!hasHud())return say(hubLang(c,"Откройте список через !help в игровом чате.","Type !help in game chat to see training commands."));
  const slot=c.GetPlayerSlot(),p=hubProfile(c),state=hubState(c),rows=[];
  const tr=(ru,en)=>hubLang(c,ru,en),go=s=>showMenu(c,s);
  const row=(label,fn,detail="")=>rows.push({label,select:fn,detail});
  const link=(label,s,detail="")=>row(label,()=>go(s),detail);
  const active=[prefire.s,hubModule("aim")?.session,hubModule("sense")?.session].find(s=>s?.owner===c);
  const play=(kind,id,options)=>hubStart(c,kind,id,options);
  let title="VSEM Training Hub",summary=hubMapTitle(MAP_DATA.map),back="home";
  if(screen==="home"){
    if(active||hubSchedules.has(slot))row(tr("Текущая тренировка","Current session"),()=>go("current"));
    row(tr("Быстрая тренировка","Quick training"),()=>{const d=hubRecommended(c);play(d.kind,d.id);},tr("Начать упражнение","Start a drill"));
    link("Utility Lab","utility",tr("Гранаты и инстасмоки","Grenades and spawn smokes"));
    link("Prefire Lab","prefire",tr("Углы и маршруты","Angles and routes"));
    for(const kind of ["aim","sense"]){const lab=hubModule(kind);if(lab?.available())link(kind==="aim"?"Aim Lab":"Game Sense Lab",kind);}
    link(tr("Программы и тренер","Programs and coach"),"programs");
    link(tr("Статистика и рекорды","Stats and records"),"stats");
    link(tr("Карты и настройки","Maps and settings"),"settings");
    link(tr("Как тренироваться","How to train"),"help");
    if(HUB_ROOM)row(tr("Войти в тренировочный зал","Enter the training room"),()=>{hubEndProgram(c,false);hubModulesStop(c);hubEnterRoom(c);});
    if(nades.lineups.some(l=>!l.active&&!l.user))link(tr("Экспериментальные раскидки","Experimental lineups"),"experimental");
  }else if(screen==="current"){
    title=tr("Текущая тренировка","Current session");
    row(tr("Продолжить","Continue"),()=>{});
    if(active)row(tr("Начать заново","Restart"),()=>{if(prefire.isOwner(c))prefire.restart();else for(const k of ["aim","sense"]){const l=hubModule(k);if(l?.owns(c))l.restart();}});
    row(tr("Закончить тренировку","End session"),()=>{hubEndProgram(c,false);hubModulesStop(c);go("home");});
  }else if(screen==="utility"){
    title="Utility Lab";summary=tr("Выберите способ тренировки","Choose a training mode");
    if(typeof field!=="undefined")link(tr("Панели на карте","World panels"),"world",tr("Выбор выстрелом · зелёные позиции","Shoot to select · green throw positions"));
    for(const [id,ru,en] of [["learn","Обучение с подсказкой","Guided practice"],["practice","Самостоятельный повтор","Independent practice"],["exam","Экзамен без подсказок","Unassisted exam"]])
      row(tr(ru,en),()=>{state.utilityMode=id;go("cards");});
    row(tr("Инстасмоки со спавнов","Spawn smokes"),()=>{state.filter="spawn";state.search="";go("cards");});
    row(tr("Избранные","Favorites"),()=>{state.filter="favorites";state.search="";go("cards");});
    link(tr("Фильтры и поиск","Filters and search"),"filters");
    row(tr("Сохранить свой бросок","Save my last throw"),()=>nades.save(c,tr("Мой бросок ","My throw ")+(store.data.user.length+1)));
  }else if(screen.startsWith("world") && typeof field!=="undefined"){
    const s=field.state(c);
    title="VSEM PRAC  /  "+hubMapTitle(MAP_DATA.map);back=screen==="world"?"utility":"world";
    if(screen==="world"){
      summary=tr("Выберите режим, затем стреляйте по кнопкам панели.","Choose a mode, then shoot the panel buttons.");
      for(const mode of field.modes)row(mode.toUpperCase(),()=>{
        if(["Execute","Retake"].includes(mode)){s.requested=mode;go("worldSequence");}
        else field.start(c,mode);
      });
      link(tr("Перейти к панели","Visit a station"),"worldStations");
      link(tr("Библиотека режима","Mode library"),"worldLibrary");
      link(tr("Фильтры","Filters"),"worldFilters");
      link(tr("Мои результаты","My results"),"worldStats");
      row(s.help?tr("Отключить ориентиры","Hide guides"):tr("Включить ориентиры","Show guides"),()=>{field.setHelp(c,!s.help);go("world");});
      if(s.active){
        row(tr("Следующая раскидка","Next lineup"),()=>field.next(c));
        row(tr("Повторить","Repeat"),()=>field.select(c,nades.lineups[nades.st(slot).cur]));
      }
    }else if(screen==="worldSequence"){
      for(const group of Object.keys(FIELD_CONFIG.sequences).filter(k=>k.endsWith(s.requested)))
        row(group,()=>{if(field.start(c,s.requested,s.requested,group))field.next(c);},FIELD_CONFIG.sequences[group].length+" steps");
    }else if(screen==="worldStations"){
      for(const station of FIELD_CONFIG.stations)row(station.zone,()=>field.start(c,s.mode,station.zone,s.sequence));
    }else if(screen==="worldLibrary"){
      title=s.mode.toUpperCase();
      for(const l of field.cards(c,null,true)){
        const detail=[l.type.toUpperCase(),field.side(l),field.zone(l),l.source?.player].filter(Boolean).join("  ·  ");
        row(hubCardTitle(c,l),()=>{if(s.active||field.start(c,s.mode))field.select(c,l);},detail);
      }
    }else if(screen==="worldFilters"){
      const values={side:["*","T","CT"],type:["*",...hubKinds],zone:["*","T-Spawn","CT-Spawn","A-Site","B-Site","Mid"],difficulty:["*","I","II","III"]};
      const names={side:tr("Сторона","Side"),type:tr("Граната","Grenade"),zone:tr("Зона","Zone"),difficulty:tr("Сложность","Difficulty")};
      for(const [key,limits] of Object.entries(values))row(names[key]+"  ·  "+s.filter[key],()=>{
        s.filter[key]=limits[(limits.indexOf(s.filter[key])+1)%limits.length];s.page=0;field.refresh();go("worldFilters");
      });
      row(tr("Сбросить фильтры","Clear filters"),()=>{for(const k in values)s.filter[k]="*";s.page=0;field.refresh();go("worldFilters");});
    }else if(screen==="worldStats"){
      const stats=hubProfile(c).fieldTotals||{};
      const totals=Object.values(stats).reduce((a,r)=>[a[0]+r.hits,a[1]+r.tries],[0,0]);
        summary=tr("Попадания / попытки","Hits / attempts")+"  "+totals.join(" / ")+"   "+(totals[1]?Math.round(100*totals[0]/totals[1]):0)+"% · "+tr("Промахи","Misses")+" "+(totals[1]-totals[0]);
        const tabs=[["all","Все","All"],["learned","Изученные","Learned"],["problem","Проблемные","Needs practice"],["pads","По спавнам","By spawn"]];
        const tab=s.statsView||"all";
        for(const [key,ru,en] of tabs)row((tab===key?"● ":"")+tr(ru,en),()=>{s.statsView=key;go("worldStats");});
      const results=Object.entries(stats).sort((a,b)=>a[1].hits/a[1].tries-b[1].hits/b[1].tries);
        const byPad=new Map();
      for(const [id,r] of results){
        const card=nades.lineups.find(l=>l.id===id);if(!card)continue;
          if(tab==="pads"){
            const pad=field.pad(card);if(!pad)continue;
            const group=byPad.get(pad.label)||{hits:0,tries:0};group.hits+=r.hits;group.tries+=r.tries;byPad.set(pad.label,group);continue;
          }
          if(tab==="learned"&&(r.hits<3||r.hits/r.tries<.8)||tab==="problem"&&r.hits/r.tries>=.6)continue;
        row(hubCardTitle(c,card),()=>{state.card=id;go("card");},[field.pad(card)?.label,r.hits+"/"+r.tries,Math.round(100*r.hits/r.tries)+"%"].filter(Boolean).join("  ·  "));
      }
        for(const [label,r] of byPad)row(label,()=>field.start(c,"Instant Training",label.split(" ")[0]+"-Spawn"),r.hits+"/"+r.tries+"  ·  "+Math.round(100*r.hits/r.tries)+"%");
    }
  }else if(screen==="filters"){
    title=tr("Фильтры гранат","Grenade filters");back="utility";
    summary=tr("Поиск по имени в чате: !find текст","Search by name in game chat: !find text");
    for(const [id,ru,en] of [["all","Все","All"],["smoke","Смоки","Smokes"],["flash","Флешки","Flashes"],["he","Осколочные","HE grenades"],["molotov","Зажигательные","Incendiaries"],["T","За атаку","T side"],["CT","За защиту","CT side"],["retake","Ретейк","Retake"],["execute","Командный выход","Site execute"],["defense","Защита","Defense"],["own","Мои броски","My throws"]])
      row(tr(ru,en),()=>{state.filter=id;state.search="";go("cards");});
  }else if(screen==="cards"||screen==="experimental"){
    back="utility";title=screen==="experimental"?tr("Экспериментальные раскидки","Experimental lineups"):tr("Каталог гранат","Grenade library");
    const items=nades.lineups.filter(l=>{
      if(screen==="experimental")return !l.active&&!l.user;
      if(!l.active&&!l.user)return false;
      const meta=HUB_LABELS[l.id]||{};
      const f=state.filter;
      if(state.search && !(l.name+" "+(meta.en||"")).toLowerCase().includes(state.search.toLowerCase()))return false;
      return f==="all"||f===l.type||f==="own"&&l.user||f==="spawn"&&meta.tags?.includes("spawn")||
        f==="favorites"&&p.favorites.includes(l.id)||meta.side===f||meta.tags?.includes(f);
    });
    summary=tr("Найдено упражнений","Matching drills")+" "+items.length;
    for(const l of items)row(hubCardTitle(c,l),()=>{state.card=l.id;go("card");},l.type.toUpperCase());
    if(!items.length)link(tr("Изменить фильтры","Change filters"),"filters");
  }else if(screen==="card"){
    back="cards";const l=nades.lineups.find(q=>q.id===state.card);if(!l)return go("cards");
    const meta=HUB_LABELS[l.id]||{};
      title=hubCardTitle(c,l);summary=[l.type.toUpperCase(),meta.side,meta.difficulty,("±"+(l.thr||80)),l.source?.player,l.source?.round?"R"+l.source.round:""].filter(Boolean).join("  ·  ");
    row(tr("Начать бросок","Start throw"),()=>play("utility",l.id));
    row(tr("Показать траекторию","Show trajectory"),()=>{if(play("utility",l.id))after(.65,()=>{if(nades.st(slot).cur===nades.lineups.indexOf(l))nades.rethrow(c);});});
    row(p.favorites.includes(l.id)?tr("Убрать из избранного","Remove favorite"):tr("В избранное","Add favorite"),()=>{
      if(p.favorites.includes(l.id))p.favorites=p.favorites.filter(k=>k!==l.id);else p.favorites.push(l.id);
      hubPersist(c);go("card");});
  }else if(screen==="prefire"){
    title="Prefire Lab";summary=hubLevels[p.level??2];
    link(tr("Выбрать маршрут","Choose route"),"routes");
    link(tr("Режим упражнения","Drill mode"),"variants");link(tr("Сложность","Difficulty"),"difficulty");
    row(tr("Ответный огонь","Return fire")+" · "+(store.settings.shoot?"ON":"OFF"),()=>{store.settings.shoot=!store.settings.shoot;hubPersist(c);go("prefire");});
    row(tr("Оружие игрока","Player weapon")+" · "+store.settings.gun.toUpperCase(),()=>go("weapons"));
  }else if(screen==="variants"){
    title=tr("Режим префаера","Prefire mode");back="prefire";
    const variants=typeof prefireExt==="undefined"?hubVariantLabels:[...hubVariantLabels,["dynamic","Движущиеся противники","Moving enemies"],["whole","Все маршруты карты","Whole map"]];
    if(typeof prefireExt!=="undefined"&&prefireExt.blockUnready)variants.push(["crouched","Все противники сидят","All opponents crouched"]);
    for(const [id,ru,en] of variants)row(tr(ru,en),()=>{state.variant=id;go(id==="segment"?"segments":"routes");});
  }else if(screen==="segments"){
    title=tr("Участок","Segment");back="variants";
    for(let i=0;i<3;i++)row(tr(["Вход","Середина","Завершение"][i],["Entry","Middle","Finish"][i]),()=>{state.segment=i;go("routes");});
  }else if(screen==="routes"){
    title=tr("Маршруты префаера","Prefire routes");back="prefire";summary=tr("Режим","Mode")+" · "+state.variant;
    for(const r of prefire.routes)row(hubRouteTitle(c,r),()=>play("prefire",r.id),r.side+"  ·  "+r.targets.length);
  }else if(screen==="difficulty"){
    title=tr("Сложность префаера","Prefire difficulty");back="prefire";
    hubLevels.forEach((name,i)=>{const v=hubProfiles[i];row(name,()=>{p.level=i;Object.assign(store.settings,v);hubPersist(c);go("prefire");},"HP "+v.hp+"  ·  "+v.weapon.toUpperCase());});
  }else if(screen==="weapons"){
    title=tr("Оружие","Weapon");back="prefire";
    for(const gun of ["ak","m4","awp","ssg","deagle","glock","usp","p250"])row(gun.toUpperCase(),()=>{store.settings.gun=gun;hubPersist(c);go("prefire");});
  }else if(screen==="aim"||screen==="sense"){
    const lab=hubModule(screen);if(!lab?.available())return go("home");
    title=screen==="aim"?"Aim Lab":"Game Sense Lab";
    for(const m of lab.modes)row(tr(m.ru,m.en),()=>play(screen,m.id));
    if(screen==="aim")link(tr("Параметры арены","Arena settings"),"aimsettings");
  }else if(screen==="aimsettings"){
    title=tr("Параметры арены","Arena settings");back="aim";const opt=p.aim??={};
    for(const [key,ru,en,values] of [["duration","Длительность","Duration",[45,30,60,90,120]],["targets","Количество целей","Target count",[1,2,3,4,5]],["speed","Скорость","Speed",[108,60,140,180]],["weapon","Оружие","Weapon",["ak","m4","awp","usp"]],["headshotOnly","Только в голову","Headshots only",[false,true]],["distance","Дистанция","Distance",[320,185,480,740]],["direction","Направление","Direction",["any","left","right"]],["size","Размер","Size",["full","medium","small"]],["armor","Броня","Armor",[true,false]],["infiniteAmmo","Боезапас без лимита","Infinite ammo",[true,false]],["difficulty","Сложность","Difficulty",[2,3,4,5,1]],["arena","Арена","Arena",HUB_AIM_DATA.arenas.map(a=>a.id)]]){
      const idx=values.indexOf(opt[key]);
      row(tr(ru,en)+" · "+String(opt[key]??values[0]),()=>{opt[key]=values[(Math.max(0,idx)+1)%values.length];hubPersist(c);go("aimsettings");});}
  }else if(screen==="programs"){
    title=tr("Программы","Training programs");summary=hubRolesText[hubRoles.indexOf(p.role)];
    const rec=hubRecommended(c),day=hubDaily(c);
    row(tr("По моим результатам","Based on my results"),()=>play(rec.kind,rec.id));
    row(tr("Испытание дня","Daily challenge"),()=>play(day.kind,day.id));
    if(p.coach?.map===MAP_DATA.map)row(tr("Программа из моей демки","My demo plan"),()=>hubProgram(c,15,p.coach.list,true),p.coach.list.length+" "+tr("упражнений","drills"));
    for(const mins of hubDurations)row(tr(["Разминка","Перед FACEIT","Ежедневная","Продвинутая","Профессиональная"][hubDurations.indexOf(mins)],["Warm-up","Pre-FACEIT","Daily practice","Advanced","Pro practice"][hubDurations.indexOf(mins)])+" · "+mins+" min",()=>hubProgram(c,mins));
    link(tr("Специализация","Role"),"roles");
    link(tr("Отчёты программ","Program reports"),"programhistory");
  }else if(screen==="programhistory"){
    title=tr("Отчёты программ","Program reports");back="programs";
    for(const r of p.programs.slice().reverse())row(r.minutes+" min · "+r.role,()=>{state.programReport=r;go("programreport");},fmtTime(r.elapsed)+" · "+tr("успехи ","successes ")+r.successes);
    if(!rows.length)summary=tr("Пока нет завершённых программ.","No programs recorded yet.");
  }else if(screen==="programreport"){
    const r=state.programReport;if(!r)return go("programhistory");
    title=tr("Отчёт программы","Program report")+" · "+fmtTime(r.elapsed);back="programhistory";
    summary=hubProgramReport(c,r).join(" · ");
    link(tr("К отчётам","Program history"),"programhistory");
  }else if(screen==="roles"){
    title=tr("Специализация","Role");back="programs";
    hubRoles.forEach((r,i)=>row(hubRolesText[i],()=>{p.role=r;hubPersist(c);go("programs");}));
  }else if(screen==="stats"){
    title=tr("Статистика","Statistics");const recent=hubWindow(p,state.days),score=hubScores(recent),prev=hubScores(hubWindow(p,state.days,true));
    summary="VSEM Skill Rating "+(score.overall??"—")+" / 100  ·  "+score.coverage+"/8  ·  "+recent.length+" "+tr("попыток","attempts");
    row(tr("Период","Period")+" · "+state.days+" d",()=>{state.days=({7:30,30:90,90:7})[state.days];go("stats");});
    link(tr("Навыки","Skill breakdown"),"skills");link(tr("История","History"),"history");link(tr("Личные рекорды","Personal records"),"records");
    row(tr("Предыдущий период","Previous period")+" · "+(prev.overall??"—"),()=>go("skills"));
  }else if(screen==="skills"){
    title=tr("Профиль навыков","Skill profile");back="stats";
    const s=hubScores(hubWindow(p,state.days));summary=tr("Среднее по измеренным навыкам. Прочерк — мало данных.","Mean of measured skills. A dash indicates insufficient data.");
    for(const [k,v] of Object.entries(s.skills))row(k[0].toUpperCase()+k.slice(1)+"  "+(v??"—"),()=>go("history"));
  }else if(screen==="history"||screen==="records"){
    title=screen==="records"?tr("Личные рекорды","Personal records"):tr("История","History");back="stats";
    let list=hubWindow(p,state.days).slice().reverse();
    if(screen==="records")list=hubBest(list);
    for(const r of list){
      const o=r.observations||{};
      const metric=r.module==="utility"&&Number.isFinite(o.error)?"Δ "+o.error+" u":r.module==="aim"&&Number.isFinite(o.value)?o.value+" "+(o.unit==="count"?"":o.unit):fmtTime(r.elapsed);
      row(r.module+" · "+r.exerciseId,()=>r.mode==="map-chain"?play("prefire",prefire.routes[0].id,{variant:"whole"}):play(r.module,r.exerciseId,{variant:r.mode}),metric+(r.success?"  ✓":"  ×"));
    }
    if(!list.length)summary=tr("В этом периоде ещё нет результатов.","No results in this period yet.");
  }else if(screen==="settings"){
    title=tr("Настройки","Settings");
    row("Язык / Language · "+p.lang.toUpperCase(),()=>{p.lang=p.lang==="ru"?"en":"ru";hubPersist(c);go("settings");});
    link(tr("Выбор карты","Choose map"),"maps");link(tr("Специализация","Role"),"roles");link(tr("Сложность префаера","Prefire difficulty"),"difficulty");
  }else if(screen==="maps"){
    title=tr("Выбор карты","Choose map");back="settings";
    summary=tr("Переход загружает другую карту. Прогресс хранится в профиле текущей карты.","Switching loads another map. Each map has its own saved profile.");
    for(const [m,id] of Object.entries(hubMaps))row(hubMapTitle(m),()=>{
      if(m===MAP_DATA.map)return go("home");
      hubEndProgram(c,false);hubModulesStop(c);
      cmd(HUB_LOCAL_MAP_ROOT?"exec vsem_hub_local/"+m:"host_workshop_map "+id);
    });
  }else if(screen==="help"){
    title=tr("Управление","Controls");summary=tr("В игре удерживайте E + R, чтобы открыть центр. Клавиши соответствуют действиям «Использовать» и «Перезарядка».","Hold Use + Reload in game to open the hub. The default keys are E + R.");
    link("Utility Lab","utility");link("Prefire Lab","prefire");link(tr("Настройки","Settings"),"settings");
  }else return go("home");
  const pages=Math.max(1,Math.ceil(rows.length/6));page=Math.max(0,Math.min(page,pages-1));
  const visible=rows.slice(page*6,page*6+6);
  menus.set(slot,{hub:true,screen,page,pages,visible,back});
  const text=(key,value)=>hud.SetDialogVariableStringForPlayer(slot,"VsemMenu",key,hudText(value));
  const hidden=(id,b)=>hud.SetHasClassForPlayer(slot,id,"Closed",b);
  text("heading",title);text("summary",summary);text("page",pages>1?(page+1)+" / "+pages:"");
  text("back",tr("Назад","Back"));text("previous","←");text("next","→");text("close",tr("В игру","Play"));
  for(let i=0;i<6;i++){text("pick"+i,visible[i]?.label||"");text("detail"+i,visible[i]?.detail||"");hidden("VsemPick"+i,!visible[i]);}
  hidden("VsemPrev",page===0);hidden("VsemNext",page+1>=pages);hidden("VsemBack",screen==="home");
  hidden("VsemStack",true);hidden("VsemMenu",false);hud.SetInputCaptureEnabled(slot,true);
}
function hubClick(c,menu,id){
  if(id==="VsemClose")return closeMenu(c);
  if(id==="VsemBack")return showMenu(c,menu.back);
  if(id==="VsemNext"||id==="VsemPrev")return showMenu(c,menu.screen,menu.page+(id==="VsemNext"?1:-1));
  const m=/^VsemPick([0-5])$/.exec(id);if(!m||!menu.visible[+m[1]])return;
  closeMenu(c);nades.st(c.GetPlayerSlot()).used=true;menu.visible[+m[1]].select();
}
function hubCommand(c,name,args,rest){
  if(name==="plan"){
    const [map,...tokens]=args;
    const list=hubDecodePlan(map,tokens);
    if(!list){say(hubLang(c,"План не совпал с версией упражнений или картой.","This plan needs a matching map and drill revision."));return true;}
    hubProfile(c).coach={map,list};hubPersist(c);showMenu(c,"programs");return true;
  }
  if(name==="find"){const s=hubState(c);s.search=rest;s.filter="all";showMenu(c,"cards");return true;}
  if(name==="hub"){
    if(args[0]==="play"&&args[1]&&args[2]){
      closeMenu(c);
      if(!hubStart(c,args[1],args[2]))say(hubLang(c,"Упражнение недоступно на этой карте.","This exercise is unavailable on this map."));
    }else showMenu(c);
    return true;
  }
  if(["pf","n","nade","tp","start","next","prev","back","last","r"].includes(name)){
    hubState(c).inRoom=false;
    if(typeof field!=="undefined"&&field.state(c).active&&["pf","n","nade","tp","start"].includes(name))field.leave(c);
    if(hubOwns(c))hubModulesStop(c);
  }
  return false;
}
function hubDecodePlan(map,tokens){
  if(map!==MAP_DATA.map||!tokens.length||tokens.length>5)return null;
  const list=[];
  for(const token of tokens){
    if(/^[as]/.test(token)){
      const m=/^([as])([a-z0-9_-]+)@([A-Za-z0-9_-]+)$/.exec(token);if(!m)return null;
      const kind=m[1]==="a"?"aim":"sense",lab=hubModule(kind);
      const revision=kind==="aim"?HUB_AIM_DATA?.protocol:HUB_SENSE_DATA?.revision;
      if(!lab?.available()||String(revision)!==m[3]||!lab.modes.some(v=>v.id===m[2])||list.some(v=>v.kind===kind&&v.id===m[2]))return null;
      list.push({kind,id:m[2]});continue;
    }
    if(!/^[pu][0-9a-f]{10}$/.test(token))return null;
    const utility=token[0]==="u",rev=token.slice(1);
    const matches=utility?nades.lineups.filter(l=>l.active&&l.recipeHash?.startsWith(rev)):prefire.routes.filter(r=>r.revision.startsWith(rev));
    if(matches.length!==1||list.some(x=>x.id===matches[0].id))return null;
    list.push({kind:utility?"utility":"prefire",id:matches[0].id});
  }
  return list;
}
onTick(t=>{
  for(const s of hubSchedules.values())hubProgramDeadline(s.owner,s,t);
  if(t<nextHubInput)return;nextHubInput=t+.08;
  for(const c of humans()){
    const slot=c.GetPlayerSlot(),p=pawnOf(c),state=hubState(c);
    const use=p?.IsInputPressed?.(1<<7),held=use && p?.IsInputPressed?.(1<<10);
    if(use&&!state.useHeld&&!held&&!menus.has(slot)&&state.inRoom&&HUB_ROOM){
      const origin=p.GetAbsOrigin();
      const station=HUB_ROOM.stations.find(q=>Math.hypot(origin.x-q.pos[0],origin.y-q.pos[1],origin.z-q.pos[2])<=q.radius);
      if(station)showMenu(c,station.screen);
    }
    state.useHeld=use;
    if(held){
      if(state.holdSince===undefined)state.holdSince=t;
      if(!state.opened && t-state.holdSince>=.55){state.opened=true;showMenu(c);}
    } else {state.holdSince=undefined;state.opened=false;}
  }
});
