// VSEM Prac 1.1.3, based on the local authoring bundle. Map data is inserted by build.mjs.
// Lineups: CS2-annotations (c) 2024 Rene Rebsdorf, MIT. Prefire routes: OpenPrefirePrac (c) 2024 lengran, MIT.

// src/main.ts
import { Instance as Instance3 } from "cs_script/point_script";

// src/game.ts
import { Instance, Console, Entities } from "cs_script/point_script";

// src/util.ts
function dist(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}
function dist2d(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}
function len2d(a) {
  return Math.hypot(a.x, a.y);
}
function angleDiff(a, b) {
  let d = (a - b) % 360;
  if (d > 180) d -= 360;
  if (d < -180) d += 360;
  return d;
}
function len(a) {
  return Math.hypot(a.x, a.y, a.z);
}
function round(n, digits = 2) {
  const k = 10 ** digits;
  return Math.round(n * k) / k;
}
function roundVec(a, digits = 2) {
  return { x: round(a.x, digits), y: round(a.y, digits), z: round(a.z, digits) };
}
function exactVec(v) {
  return {x:v.x,y:v.y,z:v.z};
}
function sanitize(text) {
  return text.replace(/[;"\r\n\t]/g, " ").replace(/\s+/g, " ").trim();
}
function chunk(text, max = 110) {
  const out = [];
  let rest = text.trim();
  while (rest.length > max) {
    let cut = rest.lastIndexOf(" ", max);
    if (cut < max / 2) cut = max;
    out.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest.length) out.push(rest);
  return out;
}
function parseCommand(text) {
  const t = text.trim();
  if (!/^[!./]/.test(t)) return void 0;
  const body = t.slice(1).trim();
  if (!body) return void 0;
  const sp = body.search(/\s/);
  const cmd2 = (sp < 0 ? body : body.slice(0, sp)).toLowerCase();
  const rest = sp < 0 ? "" : body.slice(sp + 1).trim();
  return { cmd: cmd2, args: rest ? rest.split(/\s+/) : [], rest };
}
function onOff(arg, current) {
  if (arg === void 0) return !current;
  const a = arg.toLowerCase();
  if (["on", "1", "вкл", "да", "yes", "true"].includes(a)) return true;
  if (["off", "0", "выкл", "нет", "no", "false"].includes(a)) return false;
  return !current;
}
function fmtTime(sec) {
  if (sec < 60) return `${sec.toFixed(2)} с`;
  const m = Math.floor(sec / 60);
  const s = sec - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, "0")}`;
}
function pickOrdered(items, count, rnd = Math.random) {
  const idx = items.map((_, i) => i);
  while (idx.length > count) idx.splice(Math.floor(rnd() * idx.length), 1);
  return idx.map((i) => items[i]);
}

// src/game.ts
var TICK = 1 / 64;
var timers = [];
var tickHandlers = [];
function now() {
  return Instance.GetGameTime();
}
function after(sec, fn) {
  timers.push({ at: now() + sec, fn });
}
function onTick(fn) {
  tickHandlers.push(fn);
}
function safe(fn, where) {
  try {
    fn();
  } catch (e) {
    Console.Log(`[vsem_prac] error in ${where}: ${e instanceof Error ? e.stack ?? e.message : String(e)}`);
  }
}
function startThink() {
  Instance.SetThink(() => {
    const t = now();
    const due = timers.filter((x) => x.at <= t);
    if (due.length) {
      timers = timers.filter((x) => x.at > t);
      for (const d of due) safe(d.fn, "timer");
    }
    for (const h of tickHandlers) safe(() => h(t), "tick");
    safe(() => expireLog(t), "log");
    Instance.SetNextThink(t + TICK);
  });
  Instance.SetNextThink(now() + TICK);
}
function resetRuntime() {
  timers = [];
  tickHandlers.length = 0;
  aimShown.clear();
}
function cmd(command) {
  Console.ServerCommand(command);
}
function log(text) {
  Console.Log(`[vsem_prac] ${text}`);
}
function placePawn(pawn,position,sight) {
  pawn.Teleport({position,angles:{pitch:0,yaw:sight.yaw,roll:0},velocity:{x:0,y:0,z:0}});
  pawn.SetEyeAngles({pitch:sight.pitch,yaw:sight.yaw,roll:0});
}
var LOG_LINES = 10;
var LOG_TTL = 25;
var logLines = [];
var logChanged = 0;
var logShown = false;
function say(text) {
  const clean = sanitize(text);
  Console.Log(`[vsem_prac] ${clean}`);
  for (const part of chunk(clean, 72)) logLines.push(part);
  if (logLines.length > LOG_LINES) logLines = logLines.slice(-LOG_LINES);
  logChanged = now();
  renderLog();
}
function clearLog() {
  logLines = [];
  renderLog();
}
function hudText(text) {
  return String(text ?? "").replace(/^\s*#(?=\d)/,"№ ").replace(/^\s*#/,"＃");
}
function renderLog() {
  if (!hasHud() || !hud) return;
  try {
    for (let i = 0; i < LOG_LINES; i++) {
      hud.SetDialogVariableString("VsemLog", `l${i}`, hudText(logLines[i]));
      hud.SetHasClass(`VsemL${i}`, "Empty", !logLines[i]);
    }
    const show = logLines.length > 0;
    if (show !== logShown) {
      hud.SetHasClass("VsemLog", "Hidden", !show);
      logShown = show;
    }
  } catch (e) {
    Console.Log(`[vsem_prac] HUD log error: ${String(e)}`);
  }
}
function expireLog(t) {
  if (logLines.length && t - logChanged > LOG_TTL) clearLog();
}
var hud;
var hudLooked = false;
function hasHud() {
  if (!hudLooked || !hud || !hud.IsValid()) {
    hudLooked = true;
    hud = Entities.FindByName("vsem_hud")[0];
  }
  return !!hud && hud.IsValid();
}
var aimShown = /* @__PURE__ */ new Map();
function hudAim(slot, text) {
  if (!hasHud() || !hud) return;
  if (aimShown.get(slot) === text) return;
  aimShown.set(slot, text);
  try {
    hud.SetDialogVariableStringForPlayer(slot, "VsemBox", "aim", hudText(text));
    hud.SetHasClassForPlayer(slot, "VsemAim", "Empty", !text);
  } catch (e) {
    log(`HUD error: ${String(e)}`);
  }
}
function hudSet(slot, title, line1 = "", line2 = "") {
  if (!hasHud() || !hud) return;
  try {
    hud.SetDialogVariableStringForPlayer(slot, "VsemBox", "title", hudText(title));
    hud.SetDialogVariableStringForPlayer(slot, "VsemBox", "line1", hudText(line1));
    hud.SetDialogVariableStringForPlayer(slot, "VsemBox", "line2", hudText(line2));
    hud.SetHasClassForPlayer(slot, "VsemBox", "Hidden", !title && !line1 && !line2);
  } catch (e) {
    log(`HUD error: ${String(e)}`);
  }
}
function humans() {
  return Instance.GetAllPlayerControllers().filter((c) => c.IsValid() && c.IsConnected() && !c.IsBot());
}
function bots() {
  return Instance.GetAllPlayerControllers().filter((c) => c.IsValid() && c.IsConnected() && c.IsBot());
}
function pawnOf(c) {
  if (!c || !c.IsValid()) return void 0;
  const p = c.GetPlayerPawn();
  return p && p.IsValid() ? p : void 0;
}
function controllerOf(p) {
  if (!p || !p.IsValid()) return void 0;
  return p.GetPlayerController() ?? p.GetOriginalPlayerController();
}
var kickedAt = new WeakMap();
function kickBot(c) {
  if (!c.IsValid()) return;
  const t = now();
  const last = kickedAt.get(c);
  if (last !== void 0 && t - last < 1) return;
  kickedAt.set(c, t);
  cmd(`bot_kick "${sanitize(c.GetPlayerName())}"`);
}
function loadSave() {
  try {
    return Instance.GetSaveData() ?? "";
  } catch {
    return null;
  }
}
function writeSave(data) {
  try {
    Instance.SetSaveData(data);
    return Instance.GetSaveData() === data;
  } catch (e) {
    log(`save failed: ${String(e)}`);
    return false;
  }
}

// src/constants.ts
var TEAM_SPECTATOR = 1;
var TEAM_T = 2;
var TEAM_CT = 3;
var MOVE_NONE = 0;
var MOVE_WALK = 1;
var MOVE_NOCLIP = 4;
var GRENADE_HE = 0;
var GRENADE_FLASH = 1;
var GRENADE_MOLOTOV = 2;
var GRENADE_INCENDIARY = 3;
var GRENADE_DECOY = 4;
var GRENADE_SMOKE = 5;
var HITGROUP_HEAD = 1;
var NADE_TO_ENUM = {
  he: GRENADE_HE,
  flash: GRENADE_FLASH,
  molotov: GRENADE_MOLOTOV,
  decoy: GRENADE_DECOY,
  smoke: GRENADE_SMOKE
};
function nadeFromEnum(t) {
  switch (t) {
    case GRENADE_HE:
      return "he";
    case GRENADE_FLASH:
      return "flash";
    case GRENADE_MOLOTOV:
    case GRENADE_INCENDIARY:
      return "molotov";
    case GRENADE_DECOY:
      return "decoy";
    default:
      return "smoke";
  }
}
function recipeGrenade(l) {
  if (l.type!=="molotov") return NADE_TO_ENUM[l.type];
  const exact=l.grenadeType ?? (l.user ? l.ref?.grenadeType : undefined);
  if (exact===GRENADE_INCENDIARY || exact===GRENADE_MOLOTOV) return exact;
  return l.side==="CT" ? GRENADE_INCENDIARY : GRENADE_MOLOTOV;
}
function nadeWeapon(kind, team, exact) {
  switch (kind) {
    case "he":
      return "weapon_hegrenade";
    case "flash":
      return "weapon_flashbang";
    case "molotov":
      return (exact===undefined ? team===TEAM_CT : exact===GRENADE_INCENDIARY) ? "weapon_incgrenade" : "weapon_molotov";
    case "decoy":
      return "weapon_decoy";
    default:
      return "weapon_smokegrenade";
  }
}
var NADE_RU = {
  smoke: "смок",
  flash: "флешка",
  he: "граната",
  molotov: "молотов",
  decoy: "декой"
};
function grenadeLabel(l) {
  if (l.type==="molotov") return recipeGrenade(l)===GRENADE_INCENDIARY ? "зажигательная CT" : "коктейль Молотова T";
  return NADE_RU[l.type];
}
var PROJECTILE_CLASSES = [
  "smokegrenade_projectile",
  "flashbang_projectile",
  "hegrenade_projectile",
  "molotov_projectile",
  "decoy_projectile",
  "inferno"
];
var BOT_WEAPONS = {
  ak: "weapon_ak47",
  m4: "weapon_m4a1_silencer",
  ump: "weapon_ump45",
  ssg: "weapon_ssg08",
  awp: "weapon_awp",
  deagle: "weapon_deagle"
};
var PLAYER_GUNS = {
  ak: "weapon_ak47",
  m4: "weapon_m4a1_silencer",
  m4a4: "weapon_m4a1",
  famas: "weapon_famas",
  galil: "weapon_galilar",
  awp: "weapon_awp",
  ssg: "weapon_ssg08",
  deagle: "weapon_deagle",
  usp: "weapon_usp_silencer",
  glock: "weapon_glock",
  p250: "weapon_p250"
};
var PRACTICE_COMMANDS = [
  "sv_cheats 1",
  "mp_limitteams 0",
  "mp_autoteambalance 0",
  "mp_ignore_round_win_conditions 1",
  "mp_roundtime 60",
  "mp_roundtime_defuse 60",
  "mp_roundtime_hostage 60",
  "mp_freezetime 0",
  "mp_buy_anywhere 1",
  "mp_buytime 99999",
  "mp_maxmoney 65535",
  "mp_startmoney 65535",
  "mp_afterroundmoney 65535",
  "mp_respawn_on_death_t 0",
  "mp_respawn_on_death_ct 0",
  "mp_death_drop_gun 0",
  "mp_death_drop_grenade 0",
  "mp_warmup_end",
  "bot_quota_mode normal",
  "bot_quota 0",
  "bot_kick",
  "bot_allow_grenades 0",
  "bot_allow_shotguns 0",
  "bot_chatter off",
  "sv_infinite_ammo 2",
  "ammo_grenade_limit_total 5",
  "sv_grenade_trajectory_prac_pipreview 1",
  "sv_grenade_trajectory_prac_trailtime 8"
];

// src/nades.ts
import { Instance as Instance2, Entities as Entities2, Console as Console2 } from "cs_script/point_script";
var LINEUP_RADIUS = 96;
// Player grenade release follows the jump input. These defaults were measured
// against CS2 client throws; ceilings, moving starts and crouches require a player.
var JUMP_RELEASE_SPEED = 218.869;
var JUMP_RELEASE_RISE = 26.5;
var REST_SPEED = 3;
var REST_TIME = 0.2;
var MAX_FLIGHT = 15;
var CHECK_TOLERANCE = 32;
var AIM_RADIUS = 64;
var POS_OK = 3;
var AIM_OK = 0.1;
var MOVING = 15;
function howText(l) {
  if(l.timeline){
    const actions=l.timeline.filter(a=>a.kind==="mouse-release"||a.keys?.length).map(a=>{
      const keys=a.kind==="mouse-release"?(a.button==="right"?"ПКМ ↑":"ЛКМ ↑"):a.keys.map(k=>k==="jump"?"SPACE":k.toUpperCase()).join("+");
      return keys+" "+a.ms+" мс";
    });
    return l.technique+" · "+actions.join(" → ");
  }
  if (l.input) {
    const keys = {forward:"W вперёд",back:"S назад",left:"A влево",right:"D вправо"};
    const step = (key, ms) => keys[key] ? keys[key] + (ms > 0 ? " " + String(ms/1000).replace(".", ",") + " с" : " одновременно с прыжком") : "";
    const pre = l.input.preMove ? step(l.input.preMove,l.input.preMoveMs) + ", остановиться" : "";
    const move = l.input.moveStopAfterMs!==undefined?step(l.input.move,l.input.moveStopAfterMs)+" от момента выпуска":step(l.input.move,l.input.moveMs);
    const button = {primary:"ЛКМ",secondary:"ПКМ",both:"ЛКМ + ПКМ"}[l.input.button || "primary"];
    return [l.input.crouch ? "присесть" : "", pre, move, l.jump ? "прыжок" : "", "бросок " + button].filter(Boolean).join(" · ");
  }
  if (l.step) return l.jump ? "шаг вперёд + прыжок + бросок" : "шаг вперёд + бросок";
  if (l.manualOnly && /присед|разбег|стрейф|шаг|пкм|обе кнопки|crouch|strafe|\brun\b|running|walk|middle|right.click/i.test(l.desc || "")) {
    const text=l.desc.toLowerCase();
    const button=/middle|обе кнопки/.test(text)?"ЛКМ + ПКМ":/right.click|пкм/.test(text)?"ПКМ":"ЛКМ";
    return [/crouch|присед/.test(text)&&!/stand up/.test(text)?"присесть":"",l.jump?"прыжок":"","бросок "+button].filter(Boolean).join(" · ");
  }
  return l.jump ? "прыжок + бросок" : "бросок с места";
}
function jitter(a, b) {
  return (a + Math.random() * (b - a)) * (Math.random() < 0.5 ? -1 : 1);
}
function arrows(dp, dy) {
  const out = [];
  if (Math.abs(dp) >= AIM_OK) out.push(`${dp > 0 ? "↑" : "↓"}${Math.abs(dp).toFixed(1)}°`);
  if (Math.abs(dy) >= AIM_OK) out.push(`${dy < 0 ? "←" : "→"}${Math.abs(dy).toFixed(1)}°`);
  return out.join(" ");
}
var Nades = class {
  constructor(store2) {
    this.store = store2;
    onTick((t) => {
      this.tick(t);
      this.aimTick(t);
    });
  }
  tracks = [];
  players = /* @__PURE__ */ new Map();
  checking = false;
  /** Set while the script spawns its own projectiles, so their throw events are ignored. */
  spawning = false;
  /** Slots of players for whom damage is disabled. */
  god = /* @__PURE__ */ new Set();
  lastAim = 0;
  st(slot) {
    let s = this.players.get(slot);
    if (!s) {
      s = { cur: -1 };
      this.players.set(slot, s);
    }
    return s;
  }
  get lineups() {
    return this.store.lineups;
  }
  // ------------------------------------------------------------ listing / teleport
  list(page = 1, experimental = false) {
    const per = 12;
    const all = this.lineups.filter(l => experimental ? !l.active && !l.user : l.active || l.user);
    if (!all.length && !experimental) return say("Проверенных и своих карточек пока нет. !pf — префаер · !nades exp — экспериментальные.");
    if (!all.length) return say("Нет карточек в этой категории. !menu — выбор упражнения.");
    const pages = Math.max(1, Math.ceil(all.length / per));
    const p = Math.min(Math.max(1, page), pages);
    const items = all.slice((p - 1) * per, p * per).map((l, i) => {
      const n = this.lineups.indexOf(l) + 1;
      const mark = l.ok === false || l.ref?.replayPending ? " ⚠ повтор" : l.active ? " ✓" : "";
      return `${n}. ${l.name}${mark}`;
    });
    clearLog();
    say(`${experimental ? "Экспериментальные · калибровка" : "Проверенные и свои"}: ${all.length}, стр. ${p}/${pages}`);
    for (let i = 0; i < items.length; i += 2) say(items.slice(i, i + 2).join(" · "));
    say(p < pages ? `Дальше: !nades ${experimental ? "exp " : ""}${p + 1} · встать: !n <номер>` : "Встать: !n <номер> · !nades exp — экспериментальные");
  }
  find(query) {
    const q = query.trim().toLowerCase();
    if (!q) return -1;
    const n = Number(q);
    if (Number.isInteger(n) && n >= 1 && n <= this.lineups.length) return n - 1;
    return this.lineups.findIndex((l) => l.name.toLowerCase().includes(q));
  }
  /** Puts the player on a lineup. `quiet` = HUD only, nothing in the log (used after !test). */
  goto(c, index, quiet = false) {
    const l = this.lineups[index];
    const pawn = pawnOf(c);
    if (!l || !pawn) return;
    const wasDead = !pawn.IsAlive();
    if (wasDead) pawn.Reset();
    const s = this.st(c.GetPlayerSlot());
    s.cur = index;
    s.airborne = false;
    const selection = s.selection = (s.selection ?? 0) + 1;
    const hard = this.store.settings.hard || ["practice","exam"].includes(s.hubUtilityMode);
    const aim = s.hubUtilityMode==="exam" ? pawn.GetEyeAngles() :
      hard ? { pitch: Math.max(-89, Math.min(89, l.ang.pitch + jitter(1, 2.5))), yaw: l.ang.yaw + jitter(1.5, 4) } : { pitch: l.ang.pitch, yaw: l.ang.yaw };
    const put = () => {
      if (!pawn.IsValid() || selection !== s.selection) return;
      placePawn(pawn,l.pos,aim);
    };
    put();
    if (wasDead) after(0.1, put);
    this.equip(pawn,l.type,recipeGrenade(l),{pos:l.pos,sight:aim});
    const how = howText(l);
    const state = (l.user ? " · своя" : l.active ? " ✓" : " · калибровка") + (l.ok===false || l.ref?.replayPending ? " · повтор требует записи" : "");
    const tip = l.desc || (hard ? "Прицел не выставлен: найди его, подсказка ниже" : "Прицел уже выставлен: не двигай мышь");
    if(s.hubUtilityMode==="exam"){
      hudSet(c.GetPlayerSlot(),hubCardTitle(c,l),hubLang(c,"Экзамен","Exam"),hubLang(c,"Выполните бросок самостоятельно.","Throw the grenade without assistance."));
      return;
    }
    if(typeof hubProfile==="function" && hubProfile(c).lang==="en"){
      const controls=l.input||{},parts=[controls.crouch?"Crouch":"Stand",controls.preMove?"Step "+controls.preMove:"",controls.move&&controls.move!=="none"?"Move "+controls.move:"",l.jump?"Jump":"",controls.button||"primary"].filter(Boolean);
      hudSet(c.GetPlayerSlot(),hubCardTitle(c,l),l.type.toUpperCase()+" · "+parts.join(" · "),hard?"Align the crosshair and throw.":"Crosshair placed. Follow the input sequence.");
      return;
    }
    if (!quiet) {
      say(`#${index + 1} ${l.name} — ${grenadeLabel(l)}, ${how}${state}`);
      if (l.desc) say(l.desc);
      if (l.find) say(`В матче: ${l.find}`);
    }
    hudSet(c.GetPlayerSlot(), `#${index + 1} ${l.name}${state}`, `${grenadeLabel(l)} · ${how}`, tip);
  }
  /** After a respawn: back to the lineup the player was practising, if any. */
  returnToCurrent(c) {
    const s = this.st(c.GetPlayerSlot());
    if (s.cur >= 0 && this.lineups[s.cur]) after(0.1, () => this.goto(c, s.cur));
  }
  step(c, delta) {
    const s = this.st(c.GetPlayerSlot());
    const cards = this.lineups;
    const current = cards[s.cur];
    const practice = current ? Boolean(current.active || current.user) : true;
    const candidates = cards.filter(l=>Boolean(l.active || l.user)===practice);
    if (!candidates.length) return this.list();
    const at = candidates.indexOf(current);
    const next = at < 0 ? (delta>0 ? 0 : candidates.length-1) : (at+delta+candidates.length)%candidates.length;
    this.goto(c,cards.indexOf(candidates[next]));
  }
  equip(pawn, kind, exact, restorePose) {
    const name = nadeWeapon(kind, pawn.GetTeamNumber(),exact);
    const c = controllerOf(pawn);
    if (!c) return;
    const slot = c.GetPlayerSlot();
    const state = this.st(slot);
    const request = state.equipRequest = (state.equipRequest ?? 0) + 1;
    for (const other of ["weapon_smokegrenade", "weapon_flashbang", "weapon_hegrenade", "weapon_molotov", "weapon_incgrenade", "weapon_decoy"]) {
      const w = other !== name && pawn.FindWeapon(other);
      if (w) pawn.DestroyWeapon(w);
    }
    if (!pawn.FindWeapon(name)) pawn.GiveNamedItem(name, true);
    const deploy = () => {
      const p = pawnOf(c);
    if (p !== pawn || !p.IsAlive() || state.equipRequest !== request || prefire.isOwner(c) || hubOwns(c)) return;
      if (p.GetActiveWeapon()?.GetClassName() === name) return;
      const w = p.FindWeapon(name);
      if (w) p.SwitchToWeapon(w);
    };
    deploy();
    after(0.12, deploy);
    after(0.45, deploy);
    if (kind==="molotov") after(0.5,()=>{
      if (!c.IsValid() || !c.IsConnected() || state.equipRequest!==request || prefire.isOwner(c) || hubOwns(c)) return;
      const current=pawnOf(c);
      if (!current || current.GetActiveWeapon()?.GetClassName()===name) return;
      const team=name==="weapon_incgrenade" ? TEAM_CT : TEAM_T;
      if (c.GetTeamNumber()===team) return;
      const pos=restorePose?.pos ?? current.GetAbsOrigin(), sight=restorePose?.sight ?? current.GetEyeAngles();
      c.JoinTeam(team);
      const restore=(attempt)=>{
        if (!c.IsValid() || !c.IsConnected() || state.equipRequest!==request || prefire.isOwner(c) || hubOwns(c)) return;
        const fresh=pawnOf(c);
        if (fresh && c.GetTeamNumber()===team && fresh.IsAlive()) {
          placePawn(fresh,pos,sight);
          this.equip(fresh,kind,exact);
        } else if (attempt<8) {
          if (fresh && c.GetTeamNumber()===team && !fresh.IsAlive()) fresh.Reset();
          after(0.12,()=>restore(attempt+1));
        }
      };
      after(0.12,()=>restore(0));
    });
  }
  // ------------------------------------------------------------ throw tracking
  onThrow(weapon, proj) {
    if (this.checking || this.spawning || !proj || this.synthetic.has(proj)) return;
    const pawn = proj.GetThrower() ?? weapon?.GetOwner();
    const c = controllerOf(pawn);
    if (!pawn || !c || c.IsBot()) return;
    const slot = c.GetPlayerSlot();
    const s = this.st(slot);
    const grenadeType = proj.GetGrenadeType();
    const kind = nadeFromEnum(grenadeType);
    const pos = pawn.GetAbsOrigin();
    const eye = pawn.GetEyeAngles();
    const jump = s.airborne === true;
    const selection = s.selection;
    s.equipRequest = (s.equipRequest ?? 0) + 1;
    const speed = Math.round(len2d(pawn.GetAbsVelocity()));
    const cur = s.cur >= 0 ? this.lineups[s.cur] : void 0;
    const input = cur?.input;
    const approach = input?.preMove ? 250 * (input.preMoveMs / 1000) : 0;
    const run = input?.move ? 250 * (input.moveMs / 1000) : 0;
    const releaseRadius = Math.max(LINEUP_RADIUS, 24 + approach + run);
    const release = cur?.releasePoint;
    const nearRelease = release && dist2d(release,pos)<52 && Math.abs(release.z-pos.z)<70;
    const nearStart = cur && dist2d(cur.pos,pos)<=releaseRadius && Math.abs(cur.pos.z-pos.z)<96;
    const lineup = cur && cur.type===kind && (nearRelease||nearStart) ? cur : void 0;
    const throwBlock = typeof hubUtilityBlock==="function" ? hubUtilityBlock(c,lineup) : undefined;
    const t = {
      kind, grenadeType, started: now(), playerRelease:true,
      pos: roundVec(pos),
      ang: { pitch: round(eye.pitch, 3), yaw: round(eye.yaw, 3) },
      jump,
      speed,
      p: exactVec(proj.GetAbsOrigin()),
      v: exactVec(proj.GetAbsVelocity()),
      av: exactVec(proj.GetAbsAngularVelocity()),
      lineupId: lineup?.id
    };
    s.last = t;
    if (len(t.v) < 1) {
      Instance2.QueueAfterThinks(() => {
        if (!proj.IsValid()) return;
        t.p = exactVec(proj.GetAbsOrigin());
        t.v = exactVec(proj.GetAbsVelocity());
        t.av = exactVec(proj.GetAbsAngularVelocity());
      });
    }
    this.track(proj, false, (land) => {
      if (!land || !c.IsValid() || !c.IsConnected()) return;
      t.land = roundVec(land);
      if (MAP_DATA.qa && lineup) log("VSEM_QA "+JSON.stringify({map:MAP_DATA.map,geometry:MAP_DATA.geometry,recipeHash:lineup.recipeHash,protocol:"upright-1",id:lineup.id,index:this.lineups.indexOf(lineup)+1,throwPos:t.pos,throwAng:t.ang,jumped:t.jump,speed:t.speed,p:t.p,v:t.v,av:t.av,land:t.land,err:dist(land,lineup.dest),duration:now()-t.started,grenadeType,expectedGrenadeType:recipeGrenade(lineup),precision:"full",method:"manual",eligible:grenadeType===recipeGrenade(lineup)}));
      this.report(c, t, lineup, throwBlock);
    });
    if (this.store.settings.refill) {
      after(0.6, () => {
        const p = pawnOf(c);
        if (p && p.IsAlive() && s.selection === selection && s.last === t && !prefire.isOwner(c) && !hubOwns(c)) this.equip(p,kind,lineup ? recipeGrenade(lineup) : grenadeType);
      });
    }
  }
  report(c, t, l, throwBlock) {
    const land = t.land;
    const english=hubProfile(c).lang==="en";
    if (l && t.grenadeType!==recipeGrenade(l)) {
      if(english){
        const item=recipeGrenade(l)===GRENADE_INCENDIARY?"CT incendiary":"T Molotov";
        hudSet(c.GetPlayerSlot(),hubCardTitle(c,l),"Wrong grenade",item);say("Repeat with the supplied "+item+".");return;
      }
      const item=recipeGrenade(l)===GRENADE_INCENDIARY ? "зажигательная граната CT" : "коктейль Молотова T";
      say(`${l.name}: для этой карточки нужна ${item}. Повтори бросок с выданной гранатой.`);
      hudSet(c.GetPlayerSlot(),l.name,"Другой тип гранаты",item);
      return;
    }
    if (!l || !l.dest) {
      const where = `${Math.round(land.x)} ${Math.round(land.y)} ${Math.round(land.z)}`;
      if(english){say((l?hubCardTitle(c,l):t.kind)+" · landed at "+where);return;}
      if (!l) say(`${NADE_RU[t.kind]} остановилась в ${where}. Понравилось — !save <название>`);
      else say(`${l.name}: остановилась в ${where}`);
      return;
    }
    const d = dist(land, l.dest);
    const thr = l.thr ?? 80;
    if (!this.checking && t.playerRelease && typeof hubUtilityResult==="function") hubUtilityResult(c,l,d,thr,throwBlock);
    if (d <= thr) {
      say(english?"✓ "+hubCardTitle(c,l)+" · within tolerance · "+Math.round(d)+" u":`✓ ${l.name}: ${t.kind === "flash" ? "точка вспышки в допуске" : "в цель"} (отклонение ${Math.round(d)})`);
      if (!l.ref || l.ref.replayPending || l.ok === false) {
        l.ref = { p: t.p, v: t.v, av: t.av, land, grenadeType:t.grenadeType };
        l.ok = true;
        l.miss = void 0;
        if(this.store.saveLineup(l))say(hubLang(c,"Эталон броска сохранён. После обновления карты используйте !check.","Release reference saved. Use !check after a map update."));
      }
      if(english)hudSet(c.GetPlayerSlot(),hubCardTitle(c,l),"✓ Within tolerance","Error "+Math.round(d)+" u / "+thr+" u");
      else hudSet(c.GetPlayerSlot(), l.name, t.kind === "flash" ? "Точка вспышки в допуске" : "✓ в цель", l.desc);
      return;
    }
    const why = this.diagnose(t, l);
    if(english){
      const result="Missed by "+Math.round(d-thr)+" u beyond tolerance";
      const aim=Math.hypot(t.ang.pitch-l.ang.pitch,angleDiff(t.ang.yaw,l.ang.yaw));
      hudSet(c.GetPlayerSlot(),hubCardTitle(c,l),result,"Release aim offset "+aim.toFixed(1)+"°");
      say(hubCardTitle(c,l)+" · "+result);return;
    }
    say(`✗ ${l.name}: мимо на ${Math.round(d - thr)} (до цели ${Math.round(d)})`);
    say(`Почему: ${why}`);
    hudSet(c.GetPlayerSlot(), l.name, `✗ мимо на ${Math.round(d - thr)}`, why);
  }
  /** Why a lineup throw missed: aim, spot, jump, movement, throw strength. */
  diagnose(t, l) {
    const out = [];
    const dp = t.ang.pitch - l.ang.pitch;
    const dy = angleDiff(t.ang.yaw, l.ang.yaw);
    const aim = [];
    if (Math.abs(dp) >= AIM_OK) aim.push(`${dp > 0 ? "ниже" : "выше"} на ${Math.abs(dp).toFixed(1)}°`);
    if (Math.abs(dy) >= AIM_OK) aim.push(`${dy > 0 ? "левее" : "правее"} на ${Math.abs(dy).toFixed(1)}°`);
    if (aim.length) out.push(`прицел ${aim.join(", ")}`);
    const moving = Boolean(l.input?.move || l.input?.preMove || l.step);
    const d = dist2d(t.pos, moving && l.releasePoint ? l.releasePoint : l.pos);
    if (moving && l.releasePoint && d>12) out.push(`точка выпуска отличается на ${Math.round(d)} ед.`);
    if (!moving && d >= POS_OK) out.push(`стоишь в ${Math.round(d)} от точки`);
    if (l.jump && !t.jump) out.push("не было прыжка");
    if (!l.jump && t.jump) out.push("лишний прыжок");
    if (!moving && t.speed > MOVING) out.push(`бросок в движении (${t.speed} ед/с)`);
    if (moving && t.speed < 1) out.push("начни движение до броска");
    const button = {primary:"ЛКМ",secondary:"ПКМ",both:"обе кнопки мыши"}[l.input?.button || "primary"];
    if (l.ref && len(l.ref.v) > 0 && len(t.v) / len(l.ref.v) < 0.85) out.push("проверь силу броска · " + button);
    if (out.length) return out.join(" · ");
    return `проверь кнопку броска (${button})${l.jump ? " и тайминг прыжка" : ""}`;
  }
  // ------------------------------------------------------------ aim helper
  aimTick(t) {
    if (t - this.lastAim < 0.1) return;
    this.lastAim = t;
    for (const c of humans()) hudAim(c.GetPlayerSlot(), this.aimText(c));
  }
  /** "● Готов: бросай" on the spot with the right aim, otherwise what to fix; "" away from the lineup. */
  aimText(c) {
    const s = this.players.get(c.GetPlayerSlot());
    if(s?.hubUtilityMode==="exam" || (typeof field!=="undefined" && !field.state(c).help))return "";
    if (!s || s.cur < 0 || this.checking) return "";
    const l = this.lineups[s.cur];
    const pawn = pawnOf(c);
    if (!l || !pawn || !pawn.IsAlive()) return "";
    const d = dist2d(pawn.GetAbsOrigin(), l.pos);
    if (d > AIM_RADIUS) return "";
    const eye = pawn.GetEyeAngles();
    const dp = eye.pitch - l.ang.pitch;
    const dy = angleDiff(eye.yaw, l.ang.yaw);
    const posOk = d <= POS_OK;
    const aimOk = Math.abs(dp) < AIM_OK && Math.abs(dy) < AIM_OK;
    if(hubProfile(c).lang==="en"){
      if(posOk&&aimOk)return "● Ready to throw";
      const point=posOk?"Position ✓":"Position "+Math.round(d)+" u away";
      return point+" · "+(aimOk?"aim ✓":this.store.settings.hard||s.hubUtilityMode==="practice"?"aim offset "+Math.hypot(dp,dy).toFixed(1)+"°":"aim "+arrows(dp,dy));
    }
    if (posOk && aimOk) return "● Готов: бросай";
    const point = posOk ? "Точка ✓" : `Точка: ${Math.round(d)} до места`;
    const aim = aimOk ? "прицел ✓" : this.store.settings.hard ? `ошибка прицела ${Math.hypot(dp, dy).toFixed(1)}°` : `прицел ${arrows(dp, dy)}`;
    return `${point} · ${aim}`;
  }
  spawn(fn) {
    this.spawning = true;
    try {
      return fn();
    } catch (e) {
      log(`spawn grenade failed: ${String(e)}`);
      return void 0;
    } finally {
      this.spawning = false;
    }
  }
  track(proj, removeOnLand, onLand) {
    this.tracks.push({ proj, last: proj.GetAbsOrigin(), rest: 0, born: now(), removeOnLand, onLand });
  }
  tick(t) {
    if (!this.tracks.length) return;
    const keep = [];
    for (const tr of this.tracks) {
      let landed;
      if (!tr.proj.IsValid()) {
        landed = tr.last;
      } else {
        tr.last = tr.proj.GetAbsOrigin();
        const speed = len(tr.proj.GetAbsVelocity());
        tr.rest = speed < REST_SPEED ? tr.rest + TICK : 0;
        if (tr.rest >= REST_TIME) landed = tr.last;
      }
      if (!landed && t - tr.born <= MAX_FLIGHT) {
        keep.push(tr);
        continue;
      }
      if (tr.removeOnLand && tr.proj.IsValid()) tr.proj.Remove();
      try {
        tr.onLand(landed);
      } catch (e) {
        log(`onLand: ${String(e)}`);
      }
    }
    this.tracks = keep;
  }
  // ------------------------------------------------------------ commands
  rethrow(c) {
    const s = this.st(c.GetPlayerSlot());
    const pawn = pawnOf(c);
    if (!s.last || !pawn) {
      say("Сначала брось гранату");
      return;
    }
    const t = s.last;
    const proj = this.spawn(
      () => Instance2.SpawnGrenadeProjectile({ type: t.grenadeType ?? NADE_TO_ENUM[t.kind], thrower: pawn, position: t.p, velocity: t.v, angularVelocity: t.av })
    );
    if (proj) this.track(proj, false, () => void 0);
  }
  back(c) {
    const s = this.st(c.GetPlayerSlot());
    const pawn = pawnOf(c);
    if (!s.last || !pawn) {
      say("Сначала брось гранату");
      return;
    }
    const t = s.last;
    placePawn(pawn,t.pos,t.ang);
    this.equip(pawn,t.kind,t.grenadeType,{pos:t.pos,sight:t.ang});
  }
  save(c, name) {
    const s = this.st(c.GetPlayerSlot());
    const t = s.last;
    if (!t || !t.land) {
      say("Сначала брось гранату и дождись, пока она остановится, потом !save <название>");
      return;
    }
    if (!name) {
      say("Укажи название: !save Окно с джампа");
      return;
    }
    const ref = { p: t.p, v: t.v, av: t.av, land: t.land, grenadeType:t.grenadeType };
    const baseId = `u${Date.now().toString(36)}`;
    let id=baseId, suffix=0;
    while (this.lineups.some(l=>l.id===id)) id = baseId + "-" + (++suffix);
    const l = {
      id,
      name: name.slice(0, 40),
      type: t.kind,
      grenadeType:t.grenadeType,
      jump: t.jump,
      desc: "",
      pos: t.pos,
      ang: t.ang,
      dest: t.land,
      thr: 60,
      user: true,
      ref,
      ok: true
    };
    if (!this.store.addUser(l)) return;
    s.cur = this.lineups.findIndex((x) => x.id === l.id);
    say(`Сохранено: #${s.cur + 1} ${l.name} (${grenadeLabel(l)}${l.jump ? ", прыжок" : ""})`);
  }
  remove(index) {
    const l = this.lineups[index];
    if (!l) return;
    if (!l.user) {
      say("Встроенные раскидки удалить нельзя, только свои");
      return;
    }
    if(!this.store.removeUser(l.id))return;
    for (const s of this.players.values()) s.cur = -1;
    say(`Удалено: ${l.name}`);
  }
  rename(index, name) {
    const l = this.lineups[index];
    if (!l || !name) return;
    if (!l.user) {
      say("Переименовать можно только свои раскидки");
      return;
    }
    l.name = name.slice(0, 40);
    if(!this.store.saveLineup(l))return;
    say(`Готово: #${index + 1} ${l.name}`);
  }
  clear() {
    if (this.checking || this.probes) return say("Дождись окончания проверки перед очисткой.");
    this.tracks.length = 0;
    let n = 0;
    for (const cls of PROJECTILE_CLASSES) {
      for (const e of Entities2.FindByClass(cls)) {
        e.Remove();
        n++;
      }
    }
    say(n ? `Убрано гранат и дыма: ${n}` : "Нечего убирать");
  }
  /** Re-simulates every lineup that has a reference throw and reports which ones moved. */
  check() {
    if (this.checking || this.probes) {
      say("Проверка уже идёт");
      return;
    }
    const pending=this.lineups.filter(l=>l.ref?.replayPending).length;
    const queue = this.lineups.filter((l) => l.ref && !l.ref.replayPending && [l.dest,l.ref.p,l.ref.v,l.ref.land].every(v => v && [v.x,v.y,v.z].every(Number.isFinite)) && len(l.ref.v)>1 && (l.type !== "molotov" || l.ref.grenadeType !== undefined));
    const missing = this.lineups.length - queue.length;
    if (!queue.length) {
      say(pending ? `У ${pending} карточек нужно обновить запись повтора. Выбери карточку и брось гранату в цель.` : "Нет эталонов. Брось раскидку точно в цель один раз — эталон сохранится сам");
      return;
    }
    this.checking = true;
    clearLog();
    say(`Проверяю ${queue.length} раскидок, это займёт около ${Math.ceil(queue.length * 3)} с...`);
    const broken = [];
    let ok = 0;
    const run = (i, retried=false) => {
      if (i >= queue.length) {
        this.checking = false;
        clearLog();
        say(`Повтор эталонов: ${ok}/${queue.length} совпали из ${this.lineups.length} карточек.${broken.length ? ` Требуют новой записи: ${broken.length}, детали в консоли` : ""}`);
        for (const issue of broken) log(issue);
        if (pending) say(`Для ${pending} проверенных бросков уточняется исходное состояние повтора.`);
        if (missing>pending) say(`Без эталона: ${missing-pending}. Брось их один раз точно — эталон сохранится`);
        return;
      }
      const l = queue[i];
      const ref = l.ref;
      const proj = this.spawn(
        () => Instance2.SpawnGrenadeProjectile({ type: ref.grenadeType ?? NADE_TO_ENUM[l.type], position: ref.p, velocity: ref.v, angularVelocity: ref.av })
      );
      if (!proj) {
        if (!retried) return after(0.25,()=>run(i,true));
        broken.push(`${l.name} (не запустилась)`);
        l.ok = false;
        this.store.saveLineup(l);
        after(0.1, () => run(i + 1));
        return;
      }
      this.track(proj, true, (land) => {
        const d = land ? dist(land, ref.land) : Infinity;
        const matches = !!land && d <= CHECK_TOLERANCE && dist(land,l.dest) <= (l.thr ?? 80);
        if (!matches && !retried) {
          log(`Повтор эталона ${l.id}: переношу проверку на следующий бросок`);
          return after(0.25,()=>run(i,true));
        }
        l.ok = matches;
        if (l.ok) ok++;
        else broken.push(land ? `${l.name}: эталон Δ${Math.round(d)}, цель Δ${Math.round(dist(land,l.dest))}` : `${l.name}: тайм-аут`);
        this.store.saveLineup(l);
        after(0.1, () => run(i + 1));
      });
    };
    run(0);
  }
  /**
   * Throws every lineup (or the given ones) from its spot with the engine's own throw physics and
   * reports which ones reach their target. Hits become reference throws for !check.
   */
  simulatedThrow(c, index, done) {
    const l = this.lineups[index];
    const p = pawnOf(c);
    if (!p || !l) return done({status:"unavailable", eligible:false});
    if (!p.IsAlive()) p.Reset();
    const ang = {pitch:l.ang.pitch, yaw:l.ang.yaw, roll:0};
    const zero = {x:0,y:0,z:0};
    const grenadeType = recipeGrenade(l);
    this.st(c.GetPlayerSlot()).airborne = false;
    placePawn(p,l.pos,ang);
    after(0.18, () => {
      const pawn = pawnOf(c);
      if (!pawn || !pawn.IsAlive()) return done({status:"unavailable",eligible:false});
      pawn.SetEyeAngles(ang);
      if (l.jump) {
        const base = pawn.GetAbsOrigin();
        pawn.Teleport({position:{...base,z:base.z+JUMP_RELEASE_RISE},velocity:{x:0,y:0,z:JUMP_RELEASE_SPEED}});
      }
      const cfg = {type:grenadeType,thrower:pawn,angularVelocity:{x:600,y:0,z:0}};
      const proj = this.spawn(() => Instance2.SpawnGrenadeProjectile(cfg));
      pawn.Teleport({position:l.pos,velocity:zero});
      if (!proj) return done({status:"spawn_failed",eligible:false});
      this.synthetic.add(proj);
      const fired = now();
      const capture = () => ({p:exactVec(proj.GetAbsOrigin()),v:exactVec(proj.GetAbsVelocity()),av:exactVec(proj.GetAbsAngularVelocity())});
      let initial = capture();
      if (len(initial.v)<1) Instance2.QueueAfterThinks(() => { if(proj.IsValid()) initial=capture(); });
      this.track(proj,true,land => {
        done({id:l.id,index:index+1,geometry:MAP_DATA.geometry,recipeHash:l.recipeHash,protocol:"upright-1",...initial,land:land ? roundVec(land) : null,err:land ? dist(land,l.dest) : null,duration:now()-fired,grenadeType,method:"simulation",model:"release-2",eligible:!l.jump && !l.manualOnly && len(initial.v)>1,status:land ? "landed" : "timeout"});
      });
    });
  }
  probes = 0;
  lastProbe = -10;
  synthetic = new WeakSet();
  probe(c, index) {
    const l = this.lineups[index];
    const emit = result => log("VSEM_QA "+JSON.stringify({map:MAP_DATA.map,id:l?.id,index:index+1,method:"simulation",...result}));
    if (!l || this.checking || prefire.s || this.probes >= 6 || now()-this.lastProbe < 0.35) return emit({status:"busy",eligible:false});
    this.lastProbe = now();
    this.probes++;
    this.simulatedThrow(c,index,result => {this.probes--; emit(result);});
  }
  selfTest(c, only) {
    const p = pawnOf(c);
    if (!p) return;
    if (this.checking || this.probes) return say("Проверка уже идёт");
    const list = only ?? this.lineups.map((_,i)=>i);
    const slot = c.GetPlayerSlot();
    const prev = this.st(slot).cur;
    const back = {pos:p.GetAbsOrigin(),ang:p.GetEyeAngles()};
    const hadGod = this.god.has(slot);
    this.checking = true;
    this.god.add(slot);
    let hits=0, missed=0, manual=0;
    const finish = () => {
      this.checking=false;
      if (!hadGod) this.god.delete(slot);
      say(`Автотест: в допуске ${hits}, мимо/ошибка ${missed}, нужна ручная проверка ${manual}. Всего ${list.length}.`);
      if (!c.IsValid() || !c.IsConnected()) return;
      if (list.length === 1) return this.goto(c,list[0],true);
      if (prev>=0 && this.lineups[prev]) return this.goto(c,prev,true);
      const pawn=pawnOf(c);
      if (pawn) {
        placePawn(pawn,back.pos,back.ang);
      }
    };
    const run = k => {
      if (k>=list.length || !c.IsValid() || !c.IsConnected()) return finish();
      const i=list[k],l=this.lineups[i];
      hudSet(slot,`Автотест ${k+1}/${list.length}`,`#${i+1} ${l.name}`);
      this.simulatedThrow(c,i,result => {
        if (MAP_DATA.qa) log("VSEM_QA "+JSON.stringify({id:l.id,index:i+1,method:"simulation",...result}));
        if (result.status !== "landed") {missed++; log(`test #${i+1} ${result.status}`);}
        else if (!result.eligible) {manual++;log(`test #${i+1}: требуется ручной бросок, расстояние симуляции ${Math.round(result.err)}`);}
        else if (result.err<=l.thr) {
          hits++;
          log(`test #${i+1} hit Δ${Math.round(result.err)}`);
          if (!l.ref) {
            l.ref={p:result.p,v:result.v,av:result.av,land:result.land,grenadeType:result.grenadeType};
            this.store.saveLineup(l);
          }
        } else {missed++;log(`test #${i+1} MISS Δ${Math.round(result.err)}`);}
        after(0.15,()=>run(k+1));
      });
    };
    run(0);
  }
  isGod(slot) {
    return this.god.has(slot);
  }
  toggleGod(c, on) {
    const slot = c.GetPlayerSlot();
    if (on) this.god.add(slot);
    else this.god.delete(slot);
    say(on ? "Бессмертие включено" : "Бессмертие выключено");
  }
};

const MAP_DATA = null; // Filled by build.mjs

// src/prefire.ts
var HOLD_RADIUS = 12;
var BOT_REQUEST_RETRY = 2.5;
function tpos(t) {
  return { x: t[0], y: t[1], z: t[2] };
}
var Prefire = class _Prefire {
  constructor(store2) {
    this.store = store2;
    onTick((t) => this.tick(t));
  }
  s;
  get routes() {
    return MAP_DATA.routes;
  }
  list() {
    const best = this.store.data.best;
    clearLog();
    say("Маршруты префаера:");
    this.routes.forEach((r, i) => {
      const b = best[_Prefire.key(r,{...this.store.settings,mode:"full"},r.targets)];
      say(`${i + 1}. ${r.name} [${r.side}]${b !== void 0 ? ` · рекорд ${fmtTime(b)}` : ""}`);
    });
    say("!pf <номер> старт · !r заново · !pf top · !pf help");
  }
  /** Record key: full / random subset, with or without HS-only. */
  static key(route, settings, targets) {
    const preset = [settings.mode,settings.diff,settings.shoot,settings.weapon,settings.glow,settings.hp,settings.hs,settings.gun];
    if(settings.roundsPerTarget)preset.push("ammo"+settings.roundsPerTarget);
    if(["dynamic","crouched"].includes(settings.variant))preset.push(settings.variant);
    const subset = settings.mode === "rand" ? targets.map(t=>route.targets.indexOf(t)).join(".") : "";
    return [MAP_DATA.map,route.id,route.revision,preset.join("."),subset].join("|");
  }
  /** Best five and last three runs of a route in the current settings. */
  top(route) {
    const set = this.store.settings;
    const r = route ?? this.s?.route;
    if (!r) {
      say("Укажи маршрут: !pf top 2");
      return;
    }
    const run = this.s?.route === r ? this.s : undefined;
    const settings = run?.settings ?? set;
    const mode = settings.mode, hs = settings.hs;
    if (!run && mode === "rand") return say("Для таблицы случайного набора начни этот маршрут.");
    const runs = this.store.data.runs[_Prefire.key(r, settings, run?.targets ?? r.targets)] ?? [];
    clearLog();
    say(`${r.name} · ${mode === "rand" ? "случайный режим" : "полный режим"}${hs ? " · только HS" : ""}`);
    if (!runs.length) {
      say("Пока нет прохождений");
      return;
    }
    const best = runs.slice().sort((a, b) => a - b).slice(0, 5);
    say(`Лучшие: ${best.map((t, i) => `${i + 1}) ${fmtTime(t)}`).join(" · ")}`);
    say(`Последние: ${runs.slice(-3).reverse().map(fmtTime).join(" · ")}`);
  }
  find(q) {
    const n = Number(q);
    if (Number.isInteger(n) && n >= 1 && n <= this.routes.length) return this.routes[n - 1];
    const ql = q.toLowerCase();
    return this.routes.find((r) => r.id === ql || r.name.toLowerCase().includes(ql));
  }
  isManagedBot(c) {
    return !!c && !!this.s && this.s.bots.some((b) => b.c === c);
  }
  isOwner(c) {
    return !!c && !!this.s && this.s.owner === c;
  }
  // ------------------------------------------------------------ lifecycle
  start(owner, route, overrides) {
    this.stop(false);
    const set = {...this.store.settings,...overrides};
    const team = route.side === "CT" ? TEAM_CT : TEAM_T;
    const all = route.targets;
    const targets = set.mode === "rand" ? pickOrdered(all, Math.max(route.bots, Math.round(all.length * route.ratio))) : all.slice();
    this.s = {
      route,
      settings:set, overrides,
      owner,
      team,
      botTeam: team === TEAM_T ? TEAM_CT : TEAM_T,
      targets,
      need: Math.min(route.bots, targets.length),
      next: 0,
      phase: "gather",
      startT: 0,
      kills: 0,
      hs: 0,
      shots: 0,
      hits: 0,
      generation: 0,
      invalid: false,
      lastRequest: -99,
      gatherAfter: now() + 0.5,
      bots: [],
      mode: set.mode,
      hsOnly: set.hs,
      lastKillT: 0,
      slowGap: 0,
      slowTarget: -1
    };
    cmd(`bot_difficulty ${Math.max(0, Math.min(3, set.diff))}`);
    cmd("bot_kick");
    if (owner.GetTeamNumber() !== team) owner.JoinTeam(team);
    say(`Префаер: ${route.name} — целей ${targets.length}${set.mode === "rand" ? " (случайные)" : ""}. Готовлю ботов...`);
    const run = this.s;
    after(0.6, () => { if (this.s === run && !run.generation) this.placeOwner(); });
  }
  stop(announce = true) {
    const s = this.s;
    if (!s) return;
    if(this===prefire && typeof prefireExt!=="undefined")prefireExt.fail?.(s,"stop");
    this.s = void 0;
    for (const b of s.bots) kickBot(b.c);
    if (s.owner.IsValid()) hudSet(s.owner.GetPlayerSlot(), "");
    if (announce) say("Префаер остановлен");
  }
  restart() {
    const s = this.s;
    if (!s) return;
    s.kills = 0;
    s.hs = 0;
    s.shots = 0;
    s.hits = 0;
    s.lastShot = undefined;
    s.pendingImpact = undefined;
    s.invalid = false;
    s.generation++;
    s.damageTaken=0;
    const set = s.settings = {...this.store.settings,...s.overrides};
    s.mode = set.mode;
    s.hsOnly = set.hs;
    const all = s.route.targets;
    s.targets = s.mode === "rand" ? pickOrdered(all, Math.max(s.route.bots, Math.round(all.length * s.route.ratio))) : all.slice();
    s.need = Math.min(s.route.bots, s.targets.length);
    s.bots = s.bots.filter(b => b.c.IsValid() && b.c.IsConnected());
    this.placeOwner();
    if (s.bots.length >= s.need) this.placeAll();
    else s.phase = "gather";
  }
  placeOwner() {
    const s = this.s;
    if (!s) return;
    const pawn = pawnOf(s.owner);
    if (!pawn) return;
    if (!pawn.IsAlive()) pawn.Reset();
    if (pawn.IsNoclipping()) pawn.SetMoveType(MOVE_WALK);
    const [x, y, z, pitch, yaw] = s.route.start;
    placePawn(pawn,{x,y,z},{pitch,yaw});
    this.equipOwner(pawn);
  }
  equipOwner(pawn) {
    const hp = this.s.settings.hp;
    pawn.SetMaxHealth(hp);
    pawn.SetHealth(hp);
    pawn.SetArmor(100);
    pawn.SetHasHelmet(true);
    const gun = this.s.settings.gun;
    const primary = PLAYER_GUNS[gun] ?? (this.s?.team === TEAM_CT ? "weapon_m4a1_silencer" : "weapon_ak47");
    if (!pawn.FindWeapon(primary)) {
      pawn.DestroyWeapons();
      pawn.GiveNamedItem("weapon_knife", false);
      pawn.GiveNamedItem(primary, true);
    }
    const w = pawn.FindWeapon(primary);
    if (w) pawn.SwitchToWeapon(w);
  }
  // ------------------------------------------------------------ bots
  requestBots(t, count) {
    const s = this.s;
    if (count <= 0 || t - s.lastRequest < BOT_REQUEST_RETRY) return;
    s.lastRequest = t;
    const add = s.botTeam === TEAM_CT ? "bot_add_ct" : "bot_add_t";
    for (let i = 0; i < count; i++) cmd(add);
  }
  missingSlot(b) {
    return !b.done && (!b.c.IsValid() || !b.c.IsConnected());
  }
  replaceController(c) {
    const s = this.s;
    if (c.GetTeamNumber() !== s.botTeam || this.isManagedBot(c)) return;
    const b = s.bots.find(slot => this.missingSlot(slot));
    if (!b) return;
    // Keep target and the slot object: an outstanding reassignment belongs to this slot.
    b.c = c;
    b.lastHitHead = false;
    b.pending = b.target >= 0;
    b.retryResetAt = 0;
    return b;
  }
  gather(t) {
    const s = this.s;
    s.bots = s.bots.filter((b) => b.c.IsValid() && b.c.IsConnected());
    for (const c of bots()) {
      if (s.bots.length >= s.need) break;
      if (s.bots.some((b) => b.c === c)) continue;
      if (c.GetTeamNumber() !== s.botTeam) continue;
      s.bots.push({ c, target: -1, pending: false, done: false, lastHitHead: false });
    }
    for (const c of bots()) {
      if (!s.bots.some((b) => b.c === c)) kickBot(c);
    }
    const missing = s.need - s.bots.length;
    if (missing > 0) {
      this.requestBots(t, missing);
      return;
    }
    this.placeAll();
  }
  placeAll() {
    const s = this.s;
    s.next = 0;
    for (const b of s.bots) {
      b.done = false;
      b.pending = false;
      b.lastHitHead = false;
      b.target = -1;
    }
    for (const b of s.bots) {
      if (s.next >= s.targets.length) {
        b.done = true;
        continue;
      }
      this.assign(b, s.next++);
    }
    s.phase = "run";
    s.startT = now();
    if(this===prefire&&typeof prefireExt!=="undefined")prefireExt.prepareAmmo?.(s);
    s.lastKillT = s.startT;
    s.slowGap = 0;
    s.slowTarget = -1;
    this.progress();
  }
  assign(b, target) {
    b.target = target;
    b.lastHitHead = false;
    const pawn = this.missingSlot(b) ? undefined : pawnOf(b.c);
    if (!pawn || !pawn.IsAlive()) {
      b.pending = true;
      b.retryResetAt = now() + 1;
      if (pawn) pawn.Reset();
      return;
    }
    this.place(b, pawn);
  }
  place(b, pawn) {
    const s = this.s;
    if (!s || b.target < 0) return;
    const t = s.targets[b.target];
    b.pending = false;
    placePawn(pawn,tpos(t),{pitch:t[3],yaw:t[4]});
    pawn.SetMoveType(MOVE_NONE);
    pawn.SetHealth(100);
    pawn.SetArmor(100);
    pawn.SetHasHelmet(true);
    const set = s.settings;
    const keys = Object.keys(BOT_WEAPONS);
    const key = set.weapon === "rand" ? keys[Math.floor(Math.random() * keys.length)] : set.weapon;
    const weapon = BOT_WEAPONS[key] ?? BOT_WEAPONS.ak;
    pawn.DestroyWeapons();
    pawn.GiveNamedItem(weapon, true);
    if (set.glow) pawn.Glow({ r: 255, g: 70, b: 70 });
    else if (pawn.IsGlowing()) pawn.Unglow();
  }
  hold(t = now()) {
    const s = this.s;
    if (s.bots.some(b => this.missingSlot(b))) {
      for (const c of bots()) this.replaceController(c);
      this.requestBots(t, s.bots.filter(b => this.missingSlot(b)).length);
    }
    for (const b of s.bots) {
      if (b.target < 0 || b.done || this.missingSlot(b)) continue;
      const pawn = pawnOf(b.c);
      if (!pawn) continue;
      if (b.pending) {
        if (pawn.IsAlive()) this.place(b, pawn);
        else if (t >= b.retryResetAt) {
          b.retryResetAt = t + 1;
          pawn.Reset();
        }
        continue;
      }
      if (!pawn.IsAlive()) continue;
      if(this===prefire && typeof prefireExt!=="undefined" && prefireExt.moving(s,b))continue;
      const want = tpos(s.targets[b.target]);
      if (dist(pawn.GetAbsOrigin(), want) > HOLD_RADIUS) pawn.Teleport({ position: want, velocity: { x: 0, y: 0, z: 0 } });
    }
  }
  lastHold = 0;
  tick(t) {
    const s = this.s;
    if (!s) return;
    if (!s.owner.IsValid() || !s.owner.IsConnected()) {
      this.stop(false);
      return;
    }
    if (s.phase === "gather") {
      if (t >= s.gatherAfter) this.gather(t);
    } else if (s.phase === "run" && t - this.lastHold > 0.25) {
      this.lastHold = t;
      this.hold(t);
      if (hasHud()) this.progress();
    }
  }
  progress() {
    const s = this.s;
    if (!s) return;
    // An unfinished slot also owns its next target during the respawn delay.
    const unfinishedSlots = s.bots.filter((b) => !b.done).length;
    const left = s.targets.length - s.next + unfinishedSlots;
    const time = s.phase === "run" ? fmtTime(now() - s.startT) : "";
    hudSet(s.owner.GetPlayerSlot(), hubLang(s.owner,"Префаер","Prefire")+" · "+hubRouteTitle(s.owner,s.route),
      hubLang(s.owner,"Осталось ","Remaining ")+left+hubLang(s.owner," из "," of ")+s.targets.length,time);
  }
  /** Diagnostics: where every bot is compared to its spot. */
  status() {
    const s = this.s;
    clearLog();
    if (!s) {
      say("Префаер не запущен. Список: !pf");
      return;
    }
    say(`${s.route.name}: фаза ${s.phase}, ботов ${s.bots.length}/${s.need}, следующая цель ${s.next + 1}/${s.targets.length}`);
    for (const b of s.bots.slice(0, 8)) {
      const pawn = pawnOf(b.c);
      const alive = !!pawn && pawn.IsAlive();
      const want = b.target >= 0 ? tpos(s.targets[b.target]) : undefined;
      const pos = pawn?.GetAbsOrigin();
      const where = want && pos ? `XY ${Math.round(dist2d(pos,want))}, ΔZ ${Math.round(pos.z-want.z)}` : "—";
      const stance = b.target>=0 && s.targets[b.target][5] ? (pawn?.IsDucked() ? ", присел" : ", ожидается присед, бот стоит") : "";
      const state = b.done ? "готов" : b.pending ? "ждёт респавна" : alive ? `цель #${b.target + 1}, сдвиг ${where}${stance}` : "мёртв";
      say(`${b.c.IsValid() && b.c.IsConnected() ? b.c.GetPlayerName() : "Ожидается новый бот"}: ${state}`);
    }
  }
  // ------------------------------------------------------------ events
  onReset(pawn) {
    const s = this.s;
    if (!s) return;
    const c = controllerOf(pawn);
    if (!c) return;
    if (c.IsBot()) {
      const b = s.bots.find((x) => x.c === c) ?? (s.phase === "run" && this.replaceController(c));
      if (!b) {
        if (s.phase !== "gather") kickBot(c);
        return;
      }
      const generation = s.generation;
      const target = b.target;
      if (b.pending) after(0.05, () => {
        if (this.s === s && s.phase === "run" && generation === s.generation &&
            b.c === c && c.IsValid() && c.IsConnected() && b.pending && b.target === target &&
            target >= 0 && pawnOf(c) === pawn && pawn.IsAlive()) {
          this.place(b, pawn);
        }
      });
      else if (b.done && s.phase === "run") pawn.Kill();
      return;
    }
    if (c === s.owner && s.phase === "dead") {
      after(0.1, () => { if(this.s===s && s.phase==="dead") this.restart(); });
    }
  }
  onKill(victim, attacker) {
    const s = this.s;
    if (!s) return;
    const vc = controllerOf(victim);
    if (!vc) return;
    if (vc === s.owner) {
      if (s.phase !== "run") return;
      if(this===prefire && typeof prefireExt!=="undefined")prefireExt.fail?.(s,"death");
      s.phase = "dead";
      say(`Погиб на ${s.kills}/${s.targets.length} за ${fmtTime(now() - s.startT)}. Заново через 1 с`);
      after(1, () => {
        const p = pawnOf(s.owner);
        if (this.s !== s || s.phase !== "dead") return;
        if (p && !p.IsAlive()) p.Reset();
        else this.restart();
      });
      return;
    }
    const b = s.bots.find((x) => x.c === vc);
    if (!b || s.phase !== "run" || b.pending || b.done || b.target < 0) return;
    const byOwner = !!attacker && controllerOf(attacker) === s.owner;
    if (byOwner) {
      s.kills++;
      if (b.lastHitHead) s.hs++;
      const t = now();
      if (t - s.lastKillT > s.slowGap) {
        s.slowGap = t - s.lastKillT;
        s.slowTarget = b.target;
      }
      s.lastKillT = t;
      this.reward();
    } else s.invalid = true;
    b.target = -1;
    if (s.next < s.targets.length) {
      const ti = s.next++;
      const generation = s.generation;
      after(0.3, () => {
        if (this.s === s && s.phase === "run" && s.generation===generation) this.assign(b, ti);
      });
    } else {
      b.done = true;
      b.target = -1;
    }
    if (!hasHud()) say(`▸ ${s.kills}/${s.targets.length}`);
    this.progress();
    if (s.bots.every((x) => x.done)) this.finish();
  }
  onDamage(victim, attacker, hitGroup, weapon, damageTypes) {
    const s = this.s;
    if (!s || s.phase !== "run" || !attacker) return;
    if (controllerOf(attacker) !== s.owner) return;
    const b = s.bots.find((x) => x.c === controllerOf(victim));
    if (!b || b.target<0 || b.done || b.pending) return;
    const ballistic = damageTypes === undefined ? !!weapon : Boolean(damageTypes & ((1 << 1) | (1 << 10)));
    if (ballistic) {
      const time = now();
      const shot = s.lastShot;
      if (shot && shot.time === time && (!weapon || shot.weapon === weapon)) {
        if (!shot.hit) { shot.hit = true; s.hits++; }
      } else {
        s.pendingImpact = {weapon,time};
      }
    }
    b.lastHitHead = hitGroup === HITGROUP_HEAD;
  }
  onShot(weapon) {
    const owner = weapon?.GetOwner();
    const s = this.s;
    if (!s || s.phase !== "run" || !owner) return;
    if (controllerOf(owner) === s.owner) {
      s.shots++;
      const time = now(), pending = s.pendingImpact;
      const hit = !!pending && pending.time===time && (!pending.weapon || pending.weapon===weapon);
      s.lastShot = {weapon,time,hit};
      s.pendingImpact = undefined;
      if (hit) s.hits++;
    }
  }
  /** true = cancel this damage: HS-only mode and the owner hit a bot anywhere but the head. */
  blockBodyShot(victim, attacker, hitGroup) {
    const s = this.s;
    if (!s || !s.hsOnly || !attacker || controllerOf(attacker) !== s.owner) return false;
    return this.isManagedBot(controllerOf(victim)) && hitGroup !== HITGROUP_HEAD;
  }
  /** true = cancel this damage (bots set not to shoot). */
  blockDamage(victim, attacker) {
    const s = this.s;
    if (!s || s.settings.shoot || !attacker) return false;
    return controllerOf(victim) === s.owner && this.isManagedBot(controllerOf(attacker));
  }
  reward() {
    const s = this.s;
    const pawn = pawnOf(s.owner);
    if (!pawn || !pawn.IsAlive()) return;
    pawn.SetArmor(100);
    const w = pawn.GetActiveWeapon();
    if (w && !s.settings.roundsPerTarget) {
      const max = w.GetData().GetMaxClipAmmo();
      if (max > 0) w.SetClipAmmo(max);
    }
  }
  finish() {
    const s = this.s;
    s.phase = "done";
    if (s.invalid || s.kills !== s.targets.length || !s.shots) {
      if(this===prefire && typeof prefireExt!=="undefined")prefireExt.fail?.(s,"uncredited");
      say(`Без зачёта: фраги игрока ${s.kills}/${s.targets.length}, выстрелы ${s.shots}. !r — повторить`);
      hudSet(s.owner.GetPlayerSlot(),s.route.name,"Без зачёта","!r — повторить");
      return;
    }
    const time = now() - s.startT;
    const acc = s.shots ? Math.round(s.hits / s.shots * 100) : 0;
    if (this===prefire && typeof hubRecord==="function") {
      const row={module:"prefire",mode:s.settings.variant||s.mode,exerciseId:s.route.id,
        revision:s.route.revision,success:true,elapsed:time,shots:s.shots,hits:s.hits,kills:s.kills,hs:s.hs,
        observations:{targets:s.targets.length,damageTaken:s.damageTaken||0,returnFire:s.settings.shoot,slowTarget:s.slowTarget+1,slowGap:s.slowGap}};
      if(typeof prefireExt!=="undefined")prefireExt.record(s,row);else hubRecord(s.owner,row);
    }
    const hs = s.kills ? Math.round(s.hs / s.kills * 100) : 0;
    const key = _Prefire.key(s.route, s.settings, s.targets);
    const record = this.store.setBest(key, time);
    this.store.addRun(key, time);
    const best = this.store.data.best[key];
    const kind = s.mode === "rand" ? " (случ.)" : "";
    say(`Готово: ${s.route.name}${kind} за ${fmtTime(time)} · точность ${acc}% · HS ${hs}%${record ? " · новый рекорд!" : ` · рекорд ${fmtTime(best)}`}`);
    if (s.slowTarget >= 0) say(`Дольше всего: цель #${s.slowTarget + 1}, ${fmtTime(s.slowGap)} после предыдущего фрага`);
    say("Ещё раз: !r · лучшие и последние: !pf top · другой маршрут: !pf");
    hudSet(s.owner.GetPlayerSlot(),hubRouteTitle(s.owner,s.route),hubLang(s.owner,"Готово за ","Finished in ")+fmtTime(time),
      hubLang(s.owner,"Точность ","Accuracy ")+acc+"% · HS "+hs+"%");
  }
};

// src/store.ts
var DEFAULT_SETTINGS = {
  mode: "full",
  diff: 2,
  shoot: true,
  weapon: "ak",
  glow: false,
  hp: 100,
  refill: true,
  hs: false,
  gun: "auto",
  hard: false
};
var MAX_RUNS = 30;
function emptySave() {
  return { v: 1, settings: { ...DEFAULT_SETTINGS }, user: [], refs: {}, best: {}, runs: {} };
}
function parseSave(raw) {
  if (!raw) return emptySave();
  try {
    const d = JSON.parse(raw);
    if (!d || d.v !== 1) return emptySave();
    return {
      ...d, v: 1,
      settings: { ...DEFAULT_SETTINGS, ...d.settings ?? {} },
      user: Array.isArray(d.user) ? d.user.filter((l) => l && l.pos && l.ang && l.name) : [],
      refs: d.refs && typeof d.refs === "object" ? d.refs : {},
      best: d.best && typeof d.best === "object" ? d.best : {},
      runs: d.runs && typeof d.runs === "object" ? d.runs : {},
      hub: d.hub && typeof d.hub === "object" && !Array.isArray(d.hub) ? d.hub : {}
    };
  } catch (e) {
    log(`save data unreadable, starting clean: ${String(e)}`);
    return emptySave();
  }
}
var LOCAL_SAVE_SCHEMA = "vsem.training-hub.local.v1";
function saveObject(value) {return !!value && typeof value==="object" && !Array.isArray(value);}
function isTrainingSave(d) {
  return saveObject(d) && d.v===1 && saveObject(d.settings) && Object.keys(DEFAULT_SETTINGS).some(k=>k in d.settings)
    && Array.isArray(d.user) && saveObject(d.refs) && saveObject(d.best) && saveObject(d.runs);
}
function openLocalSave(raw) {
  const fresh={schema:LOCAL_SAVE_SCHEMA,maps:{},shared:{}};
  if(raw==="")return fresh;
  let saved;
  try {saved=JSON.parse(raw);} catch {return null;}
  if(saved?.schema===LOCAL_SAVE_SCHEMA)
    return saveObject(saved.maps) && saveObject(saved.shared) &&
      (!(MAP_DATA.map in saved.maps) || isTrainingSave(saved.maps[MAP_DATA.map])) ? saved : null;
  if(!isTrainingSave(saved))return null;
  fresh.legacy=saved;
  for(const key of ["lang","role"])if(typeof saved.hub?.[key]==="string")fresh.shared[key]=saved.hub[key];
  return fresh;
}
function localMapSave(family) {
  const map=MAP_DATA.map;
  const saved=family.maps[map];
  const data=saved ? parseSave(JSON.stringify(saved)) : emptySave();
  const old=family.legacy;
  data.hub??={};
  if(!saved && isTrainingSave(old)){
    data.settings={...data.settings,...old.settings};
    for(const key of ["best","runs"])
      data[key]=Object.fromEntries(Object.entries(old[key]).filter(([name])=>name.split("|")[0]===map));
    data.refs=Object.fromEntries(Object.entries(old.refs).filter(([,r])=>r?.geometry===MAP_DATA.geometry));
    const previous=old.hub || {};
    data.hub.history=Array.isArray(previous.history)?previous.history.filter(r=>r?.map===map):[];
    data.hub.serial=Math.max(0,Number(previous.serial)||0,...data.hub.history.map(r=>Number(String(r.id).split("-").pop())||0));
    data.hub.favorites=Array.isArray(previous.favorites)?previous.favorites.filter(id=>MAP_DATA.lineups.some(l=>l.id===id)):[];
    if(previous.coach?.map===map)data.hub.coach=previous.coach;
  }
  for(const k of ["lang","role"])if(typeof family.shared[k]==="string")data.hub[k]=family.shared[k];
  return data;
}
var Store = class {
  data;
  lineups = [];
  constructor(raw = loadSave()) {
    this.local=typeof HUB_LOCAL_MAP_ROOT!=="undefined" && Boolean(HUB_LOCAL_MAP_ROOT);
    this.raw=raw;
    this.family=this.local ? openLocalSave(raw) : null;
    this.data=this.local ? (this.family ? localMapSave(this.family) : emptySave()) : parseSave(raw);
    this.rebuild();
  }
  get settings() {
    return this.data.settings;
  }
  rebuild() {
    const builtins = MAP_DATA.lineups.map((b) => {
      const r = this.data.refs[b.id];
      const same = r?.geometry && r.geometry === MAP_DATA.geometry && (!b.recipeHash || b.recipeHash===r.recipeHash) && (!b.ref || (b.referenceRevision ? r.referenceRevision===b.referenceRevision : r.precision==="full"));
      const ref = same ? (r.ref ?? b.ref) : b.ref;
      return { ...b, user: false, ref, ok:same ? r.ok : undefined, miss:same ? r.miss : undefined };
    });
    this.lineups = [...builtins, ...this.data.user.map((u) => ({ ...u, user: true }))];
  }
  /** Persist a change made to a lineup object from `lineups`. */
  saveLineup(l) {
    if (l.user) {
      const i = this.data.user.findIndex((u) => u.id === l.id);
      const copy = { ...l };
      if (i >= 0) this.data.user[i] = copy;
      else this.data.user.push(copy);
    } else {
      const previous=this.data.refs[l.id];
      if (previous && (previous.geometry!==MAP_DATA.geometry || previous.recipeHash!==l.recipeHash || previous.referenceRevision!==l.referenceRevision)) {
        const key=l.id+"@"+(previous.geometry || "legacy")+"@"+(previous.recipeHash || "legacy")+(previous.referenceRevision?"@"+previous.referenceRevision:"");
        this.data.refs[key]=previous;
      }
      this.data.refs[l.id] = { ref:l.ref, ok:l.ok, miss:l.miss, geometry:MAP_DATA.geometry, recipeHash:l.recipeHash,referenceRevision:l.referenceRevision,precision:"full" };
    }
    return this.flush();
  }
  addUser(l) {
    this.data.user.push({ ...l, user: true });
    if (!this.flush()) {
      this.data.user.pop();
      return false;
    }
    this.rebuild();
    return true;
  }
  removeUser(id) {
    const before = this.data.user;
    this.data.user = before.filter(u=>u.id!==id);
    if (this.data.user.length === before.length) return false;
    if(!this.flush()){this.data.user=before;return false;}
    this.rebuild();
    return true;
  }
  setBest(route, sec) {
    const old = this.data.best[route];
    if (old !== void 0 && old <= sec) return false;
    this.data.best[route] = Math.round(sec * 100) / 100;
    return this.flush();
  }
  /** Remembers a finished run (kept: the last MAX_RUNS). */
  addRun(key, sec) {
    const list = this.data.runs[key] ??= [];
    list.push(Math.round(sec * 100) / 100);
    if (list.length > MAX_RUNS) list.splice(0, list.length - MAX_RUNS);
    this.flush();
  }
  flush() {
    const english=this.data.hub?.lang==="en";
    if(this.raw===null || (this.local && !this.family)) {
      say(english?"Save protected: unreadable or unrelated local data. Back up save_local.txt with CS2 closed.":"Сохранение защищено: файл чужой или не читается. Закрой CS2 и сделай копию save_local.txt.");
      return false;
    }
    if(this.local && loadSave()!==this.raw){
      say(english?"Save changed since loading. Reload the map before saving.":"Сохранение изменилось после загрузки. Перезагрузи карту перед записью.");
      return false;
    }
    if(this.local){
      this.family.maps[MAP_DATA.map]=this.data;
      for(const k of ["lang","role"])if(typeof this.data.hub?.[k]==="string")this.family.shared[k]=this.data.hub[k];
    }
    const raw=JSON.stringify(this.local?this.family:this.data);
    if(this.local && raw.length>262144){
      let bytes=0;
      for(const ch of raw){
        const n=ch.codePointAt(0);
        bytes+=n<128?1:n<2048?2:n<65536?3:4;
        if(bytes>1048576){
          say(english?"Local save exceeds 1 MiB. The previous file is intact. Back it up with CS2 closed.":"Локальное сохранение больше 1 МиБ. Прежний файл сохранён. Сделай его копию при закрытой CS2.");
          return false;
        }
      }
    }
    if(writeSave(raw)){this.raw=raw;return true;}
    say(english?"Could not confirm the save. Check available space and the server save limit.":"CS2 не подтвердил запись. Проверь свободное место и лимит сохранения на сервере.");
    return false;
  }
  legacyUser(c,args) {
    if(c.GetPlayerSlot()!==0)return say("Перенос доступен владельцу локального сохранения.");
    const old=this.family?.legacy, entries=old?.user;
    if(!Array.isArray(entries) || !entries.length)return say("Старых пользовательских раскидок для переноса нет.");
    if(!args.length || args[0]==="list"){
      const start=Math.max(0,(Math.floor(Number(args[1])||1)-1)*5);
      say("Старые раскидки. На нужной карте введи !legacy <номер>. Страницы: !legacy list 2.");
      return entries.slice(start,start+5).forEach((l,i)=>say((start+i+1)+". "+(l?.name||"—")));
    }
    const n=Number(args[0]),l=entries[n-1];
    if(!Number.isInteger(n)||!l?.name||!l.pos||!l.ang||!l.id)return say("Укажи номер из !legacy.");
    const claims=this.family.legacyClaims??={};
    if(claims[n] || this.lineups.some(row=>row.id===l.id))return say("Эта запись уже перенесена или её ID занят.");
    claims[n]=MAP_DATA.map;
    const fav=old.hub?.favorites?.includes(l.id);
    if(fav)(this.data.hub.favorites??=[]).push(l.id);
    if(!this.addUser(l)){delete claims[n];if(fav)this.data.hub.favorites.pop();return;}
    say("Раскидка перенесена на "+MAP_DATA.title+": "+l.name);
  }
};

// src/main.ts
var VERSION = "2.1.0";
resetRuntime();
var store = new Store();
var nades = new Nades(store);
var prefire = new Prefire(store);
function applyPractice() {
  cmd(PRACTICE_COMMANDS[0]);
  after(0.25, () => {
    for (const c of PRACTICE_COMMANDS.slice(1)) cmd(c);
  });
}
function help() {
  clearLog();
  say(`vsem_prac ${VERSION} · команды:`);
  say("!menu меню · !start быстрый старт · !nades список · !n <номер> встать");
  say("!nades exp калибровка · !next / !prev смена карточки");
  say("!rt перебросить · !back на точку броска · !clear убрать дым");
  say("!save <название> свой бросок · !del <номер> · !rename");
  say("!hard экзамен: прицел не ставится сам · !test · !check");
  say("!pf маршруты · !pf <номер> старт · !r заново · !pf stop");
  say("!pf top рекорды · !pf help настройки · !fly · !god · !refill");
}
function prefireHelp() {
  const s = store.settings;
  clearLog();
  say("Настройки префаера:");
  say(`!pf mode full|rand — сейчас ${s.mode}`);
  say(`!pf diff 0-3 — сейчас ${s.diff}`);
  say(`!pf shoot on|off — сейчас ${s.shoot ? "on" : "off"}`);
  say(`!pf weapon ak|m4|ump|ssg|awp|deagle|rand — сейчас ${s.weapon}`);
  say(`!pf glow on|off — сейчас ${s.glow ? "on" : "off"}`);
  say(`!pf hp 1-500 — сейчас ${s.hp}`);
  say(`!pf hs on|off только в голову — сейчас ${s.hs ? "on" : "off"}`);
  say(`!pf gun auto|ak|m4|awp|deagle|usp… твоё оружие — сейчас ${s.gun}`);
}
function prefireCommand(c, args) {
  const s = store.settings;
  const [sub, val] = [args[0]?.toLowerCase(), args[1]?.toLowerCase()];
  if (!sub) return prefire.list();
  switch (sub) {
    case "stop":
    case "стоп":
      if (!prefire.s) return say("Префаер не запущен");
      return prefire.stop();
    case "top":
    case "рекорды": {
      if (!val) return prefire.top(void 0);
      const r = prefire.find(args.slice(1).join(" "));
      if (!r) return say("Нет такого маршрута. Список: !pf");
      return prefire.top(r);
    }
    case "status":
    case "статус":
      return prefire.status();
    case "help":
    case "помощь":
      return prefireHelp();
    case "mode":
      s.mode = val === "rand" || val === "random" ? "rand" : "full";
      break;
    case "diff": {
      const n = Number(val);
      if (!Number.isInteger(n) || n < 0 || n > 3) return say("Сложность: !pf diff 0..3");
      s.diff = n;
      if(!store.flush())return;
      if (!prefire.s) return say(`Сложность ${n} сохранена`);
      say(`Сложность ${n}, маршрут перезапущен`);
      return prefire.start(c, prefire.s.route);
    }
    case "shoot":
      s.shoot = onOff(val, s.shoot);
      break;
    case "glow":
    case "wh":
      s.glow = onOff(val, s.glow);
      break;
    case "weapon":
    case "bots": {
      const ok = ["ak", "m4", "ump", "ssg", "awp", "deagle", "rand"];
      if (!val || !ok.includes(val)) return say(`Оружие ботов: ${ok.join(" | ")}`);
      s.weapon = val;
      break;
    }
    case "hp": {
      const n = Number(val);
      if (!Number.isFinite(n) || n < 1) return say("Здоровье: !pf hp 1..500");
      s.hp = Math.min(500, Math.round(n));
      break;
    }
    case "hs":
    case "head":
      s.hs = onOff(val, s.hs);
      break;
    case "my":
    case "gun": {
      const ok = ["auto", ...Object.keys(PLAYER_GUNS)];
      if (!val || !ok.includes(val)) return say(`Твоё оружие: ${ok.join(" | ")}`);
      s.gun = val;
      break;
    }
    default: {
      const route = prefire.find(args.join(" "));
      if (!route) return say("Нет такого маршрута. Список: !pf");
      return prefire.start(c, route);
    }
  }
  if(!store.flush())return;
  say("Настройка сохранена" + (prefire.s ? ", применится с !r" : ""));
}
function handle(c, text) {
  const p = parseCommand(text);
  if (!p) return;
  const { cmd: name, args, rest } = p;
  nades.st(c.GetPlayerSlot()).used = true;
  if (typeof hubCommand==="function" && hubCommand(c,name,args,rest)) return;
  if (name === "menu" || name === "меню") return showMenu(c);
  if (menus.has(c.GetPlayerSlot())) closeMenu(c);
  if (name === "start" || name === "старт") return quickStart(c);
  if (prefire.isOwner(c) && prefire.s.phase==="run" && ["n","nade","smoke","tp","next","дальше","prev","назад","back","last","fly","noclip"].includes(name)) {
    return say("Сначала заверши или останови префаер: !pf stop");
  }
  switch (name) {
    case "legacy":
      return store.legacyUser(c,args);
    case "help":
    case "h":
    case "помощь":
    case "команды":
      return help();
    case "nades":
    case "smokes":
    case "list":
    case "раскидки":
      return args[0]?.toLowerCase()==="exp" ? nades.list(Number(args[1]) || 1,true) : nades.list(Number(args[0]) || 1);
    case "n":
    case "nade":
    case "smoke":
    case "tp": {
      if (!rest) return nades.list();
      const i = nades.find(rest);
      if (i < 0) return say("Не нашёл такую раскидку. Список: !nades");
      return nades.goto(c, i);
    }
    case "next":
    case "дальше":
      return nades.step(c, 1);
    case "prev":
    case "назад":
      return nades.step(c, -1);
    case "rt":
    case "rethrow":
      return nades.rethrow(c);
    case "back":
    case "last":
      return nades.back(c);
    case "save":
      return nades.save(c, rest);
    case "del":
    case "delete": {
      if (!rest) return say("Укажи номер своей раскидки: !del 25");
      const i = nades.find(rest);
      if (i < 0) return say("Нет такой раскидки. Список: !nades");
      return nades.remove(i);
    }
    case "rename": {
      const i = nades.find(args[0] ?? "");
      if (i < 0 || args.length < 2) return say("Формат: !rename <номер> <новое название>");
      return nades.rename(i, args.slice(1).join(" "));
    }
    case "hard":
    case "exam":
    case "экзамен": {
      store.settings.hard = onOff(args[0], store.settings.hard);
      store.flush();
      return say(
        store.settings.hard ? "Режим экзамена включён: прицел не ставится сам, найди его по ориентиру. Подсказка покажет ошибку в градусах" : "Режим экзамена выключен"
      );
    }
    case "check":
    case "проверка":
      return nades.check();
    case "probe":
      if (MAP_DATA.qa) return nades.probe(c,Number(args[0])-1);
      return;
    case "test":
    case "тест": {
      if (prefire.s) return say("Сначала останови префаер: !pf stop");
      if (!rest) return nades.selfTest(c);
      const i = nades.find(rest);
      if (i < 0) return say("Нет такой раскидки. Список: !nades");
      return nades.selfTest(c, [i]);
    }
    case "clear":
      return nades.clear();
    case "refill": {
      store.settings.refill = onOff(args[0], store.settings.refill);
      store.flush();
      return say(store.settings.refill ? "Гранаты выдаются после броска" : "Авто-выдача гранат выключена");
    }
    case "god": {
      nades.toggleGod(c, onOff(args[0], nades.isGod(c.GetPlayerSlot())));
      if (prefire.s && nades.isGod(c.GetPlayerSlot())) say("Но в префаере не действует: там есть !pf shoot off и !pf hp");
      return;
    }
    case "fly":
    case "noclip": {
      const pawn = pawnOf(c);
      if (!pawn) return;
      const fly = !pawn.IsNoclipping();
      pawn.SetMoveType(fly ? MOVE_NOCLIP : MOVE_WALK);
      return say(fly ? "Полёт включён" : "Полёт выключен");
    }
    case "pf":
    case "prefire":
    case "префаер":
      return prefireCommand(c, args);
    case "r":
    case "restart":
      if (prefire.s) return prefire.restart();
      return say("Сейчас нет маршрута префаера. Список: !pf");
    case "stop":
      if (!prefire.s) return say("Префаер не запущен");
      return prefire.stop();
    case "settings":
      return prefireHelp();
    default:
      return;
  }
}
Instance3.OnActivate(() => {
  applyPractice();
  startThink();
  log(`v${VERSION} loaded: ${store.lineups.length} lineups, ${prefire.routes.length} prefire routes`);
});
Instance3.OnScriptReload({
  after: () => {
    applyPractice();
    startThink();
  }
});
const menus = new Map();
function quickStart(c) {
  if (prefire.s || nades.checking) return say("Сначала заверши текущую тренировку.");
  const first = nades.lineups.findIndex(l=>l.active || l.user);
  if (first>=0) return nades.goto(c,first);
  if (prefire.routes.length) return prefire.start(c,prefire.routes[0]);
  return nades.list();
}
function closeMenu(c) {
  const slot=c.GetPlayerSlot();
  menus.delete(slot);
  if (!hasHud()) return;
  hud.SetInputCaptureEnabled(slot,false);
  hud.SetHasClassForPlayer(slot,"VsemStack","Closed",false);
  hud.SetHasClassForPlayer(slot,"VsemMenu","Closed",true);
}
function showMenu(c, screen="home", page=0) {
  if (typeof hubMenu==="function") return hubMenu(c,screen,page);
  if (prefire.s?.phase==="run" || nades.checking) return say("Меню доступно после тренировки. !pf stop останавливает маршрут.");
  if (!hasHud()) return say("В чат: !start — начать, !nades exp — карточки, !pf — маршруты.");
  const slot=c.GetPlayerSlot();
  const cards=nades.lineups;
  const verified=cards.filter(l=>l.active || l.user);
  const experimental=cards.filter(l=>!l.active && !l.user);
  const routes=prefire.routes;
  const rows=[];
  let title=MAP_DATA.title;
  let summary=`Проверенные и свои: ${verified.length} · На калибровке: ${experimental.length} · Маршруты: ${routes.length}`;
  if (screen==="home") {
    rows.push({label:"Быстрый старт · "+(verified.length ? "раскидка" : "префаер"),select:()=>quickStart(c)});
    if (verified.length) rows.push({label:"Раскидки и свои броски",select:()=>showMenu(c,"utility")});
    rows.push({label:`Префаер · ${routes.length} маршрутов`,select:()=>showMenu(c,"routes")});
    if (experimental.length) rows.push({label:`Экспериментальные раскидки · ${experimental.length}`,select:()=>showMenu(c,"experimental")});
  } else if (screen==="routes") {
    title="Префаер"; summary="Выбери маршрут. Повтор — !r, выход — !pf stop.";
    for (const [i,r] of routes.entries()) rows.push({label:`${i+1}. ${r.name} · ${r.side} · ${r.targets.length} поз.`,select:()=>prefire.start(c,r)});
  } else {
    const exp=screen==="experimental";
    title=exp ? "Экспериментальные раскидки" : "Проверенные и свои";
    summary=exp ? "Идёт калибровка. Выбери карточку, чтобы проверить бросок." : "Выбери карточку. Карта выставит точку и выдаст гранату.";
    for (const l of exp?experimental:verified) {
      const i=cards.indexOf(l);
      rows.push({label:`${i+1}. ${l.name} · ${grenadeLabel(l)}`,select:()=>nades.goto(c,i)});
    }
  }
  const pages=Math.max(1,Math.ceil(rows.length/4));
  page=Math.min(Math.max(0,page),pages-1);
  const visible=rows.slice(page*4,page*4+4);
  menus.set(slot,{screen,page,pages,visible});
  function text(id,value) {hud.SetDialogVariableStringForPlayer(slot,"VsemMenu",id,hudText(value));}
  function hidden(id,hide) {hud.SetHasClassForPlayer(slot,id,"Closed",hide);}
  text("heading",title);text("summary",summary);text("page",pages>1 ? `${page+1}/${pages}` : "");
  for(let i=0;i<4;i++){text("pick"+i,visible[i]?.label??"");hidden("VsemPick"+i,!visible[i]);}
  hidden("VsemPrev",page===0);hidden("VsemNext",page+1>=pages);hidden("VsemBack",screen==="home");
  hidden("VsemMenu",false);
  hud.SetInputCaptureEnabled(slot,true);
}
Instance3.OnCustomHudClicked(({player,layout,buttonId})=>{
  if (layout!==hud || !player?.IsValid()) return;
  const menu=menus.get(player.GetPlayerSlot());
  if (!menu) return;
  if (menu.hub && typeof hubClick==="function") return hubClick(player,menu,buttonId);
  if (buttonId==="VsemClose") return closeMenu(player);
  if (buttonId==="VsemBack") return showMenu(player);
  if (buttonId==="VsemNext") return showMenu(player,menu.screen,menu.page+1);
  if (buttonId==="VsemPrev") return showMenu(player,menu.screen,menu.page-1);
  const match=/^VsemPick([0-3])$/.exec(buttonId);
  if (!match || !menu.visible[Number(match[1])]) return;
  closeMenu(player);
  nades.st(player.GetPlayerSlot()).used = true;
  menu.visible[Number(match[1])].select();
});
Instance3.OnPlayerActivate(({ player }) => {
  if (!player || player.IsBot()) return;
  after(1.5, () => {
    if (!player.IsValid()) return;
    if (player.GetTeamNumber() <= TEAM_SPECTATOR) player.JoinTeam(TEAM_T);
    const s=nades.st(player.GetPlayerSlot());
    if (s.used) return;
    hudSet(player.GetPlayerSlot(), "VSEM Training Hub · "+MAP_DATA.title,
      hubLang(player,"Удерживайте Использовать + Перезарядка","Hold Use + Reload"),hubLang(player,"Открыть выбор тренировок","Open training selection"));
    if (!MAP_DATA.qa && !prefire.s) {
      if(typeof hubEnterRoom==="function" && HUB_ROOM){
        const enter=tries=>{
          if(!player.IsValid()||!player.IsConnected()||s.used||prefire.s||hubOwns(player))return;
          if(!hubEnterRoom(player)&&tries>0)after(.35,()=>enter(tries-1));
        };
        enter(12);
      }
      showMenu(player);
    }
  });
});
Instance3.OnPlayerChat(({ player, text }) => {
  if (!player || player.IsBot()) return;
  try {
    handle(player, text);
  } catch (e) {
    log(`command "${text}" failed: ${e instanceof Error ? e.stack ?? e.message : String(e)}`);
    say("Команда не сработала, подробности в консоли");
  }
});
Instance3.OnGrenadeThrow(({ weapon, projectile }) => {
  if (typeof hubOwns==="function" && projectile && hubOwns(controllerOf(projectile.GetThrower()))) return;
  if (projectile && prefire.isOwner(controllerOf(projectile.GetThrower()))) return;
  nades.onThrow(weapon, projectile);
});
function recordJump(pawn,airborne) {
  const c = controllerOf(pawn);
  if (c && !c.IsBot()) nades.st(c.GetPlayerSlot()).airborne = airborne;
}
Instance3.OnPlayerJump(({player})=>recordJump(player,true));
Instance3.OnPlayerLand(({player})=>recordJump(player,false));
function labEvent(type,event) {
  const labs=[typeof aimLab!=="undefined" && aimLab,typeof senseLab!=="undefined" && senseLab];
  for (const lab of labs) {
    if (!lab?.session || !lab.events?.[type]) continue;
    const result=lab.events[type](event);
    if (result!==undefined) return result;
  }
}
function hubOwns(c) {
  if (!c) return false;
  return !!((typeof aimLab!=="undefined" && aimLab.owns?.(c)) || (typeof senseLab!=="undefined" && senseLab.owns?.(c)));
}
Instance3.OnPlayerReset(({player})=>{
  recordJump(player,false);prefire.onReset(player);labEvent("reset",{player});
  const c=controllerOf(player);
  if(c&&!c.IsBot()&&HUB_ROOM&&hubState(c).inRoom)
    after(.25,()=>{if(c.IsValid()&&hubState(c).inRoom&&!prefire.s&&!hubOwns(c))hubEnterRoom(c);});
});
Instance3.OnPlayerDisconnect(({playerSlot})=>{
  if(typeof hubProgramSummary==="function" && hubProgramSummary(playerSlot,false) && playerSlot===0)store.flush();
  labEvent("disconnect",{playerSlot});
  nades.players.delete(playerSlot);
  menus.delete(playerSlot);
  if(typeof hubGuests!=="undefined")hubGuests.delete(playerSlot);
  if(typeof hubUI!=="undefined")hubUI.delete(playerSlot);
  nades.god.delete(playerSlot);
  aimShown.delete(playerSlot);
});
Instance3.OnPlayerKill(event => {
  const {player,attacker}=event;
  const wasLabOwner=hubOwns(controllerOf(player));
  labEvent("kill",event);
  prefire.onKill(player, attacker);
  const c = controllerOf(player);
  if (c && !c.IsBot() && !prefire.isOwner(c) && !wasLabOwner) {
    after(1.5, () => {
      const p = pawnOf(c);
      if (p && !p.IsAlive()) {
        p.Reset();
        nades.returnToCurrent(c);
      }
    });
  }
});
Instance3.OnModifyPlayerDamage(event => {
  const {player,attacker,hitGroup}=event;
  const modified=labEvent("modify",event);
  if(modified!==undefined)return modified;
  if(typeof prefireExt!=="undefined" && prefireExt.blockUnready?.(prefire.s,player))return {abort:true};
  const c = controllerOf(player);
  if (MAP_DATA.qa && nades.probes && c && !c.IsBot()) return {abort:true};
  if (c && !c.IsBot() && nades.isGod(c.GetPlayerSlot()) && !prefire.isOwner(c) && !hubOwns(c)) return { abort: true };
  if (prefire.blockDamage(player, attacker)) return { abort: true };
  if (prefire.blockBodyShot(player, attacker, hitGroup)) return { abort: true };
  return void 0;
});
Instance3.OnPlayerDamage(event => {
  labEvent("damage",event);
  const session=prefire.s;
  if(session?.phase==="run" && controllerOf(event.player)===session.owner && typeof event.damage==="number")
    session.damageTaken=(session.damageTaken||0)+event.damage;
  prefire.onDamage(event.player,event.attacker,event.hitGroup,event.weapon,event.damageTypes);
});
Instance3.OnGunFire(event => {if(typeof field!=="undefined")field.shoot(event.weapon);prefire.onShot(event.weapon);if(typeof prefireExt!=="undefined")prefireExt.fire(event.weapon);labEvent("fire",event);});
Instance3.OnGunReload(({weapon})=>{if(typeof prefireExt!=="undefined")prefireExt.reload?.(weapon);});
Instance3.OnBulletImpact(event=>labEvent("impact",event));
