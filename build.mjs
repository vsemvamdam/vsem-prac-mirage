import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const id = process.argv[2];
if (!id || !/^[a-z0-9_]+$/.test(id)) throw Error('Usage: node build.mjs mirage');
const read = path => readFileSync(path, 'utf8').replace(/^\uFEFF/, '');
const data = JSON.parse(read(join(root, 'data', id + '.json')));
const map = data.map ?? data.mapId;
const title = data.title ?? data.displayName;
const qa = process.argv.slice(3).includes('--qa');
const verificationFile = join(root,'data',id+'.verified.json');
const verification = existsSync(verificationFile) ? JSON.parse(read(verificationFile)) : {lineups:{}};
const extraFile=join(root,'hub-data',map+'.extra.json');
const fieldFile=join(root,'hub-data',map+'.field.json');
const field=existsSync(fieldFile)?JSON.parse(read(fieldFile)):null;
if(field){
  const observations=JSON.parse(read(join(root,'hub-data',map+'.pro.json')));
  const matchFile=join(root,'hub-data',map+'.match.json');
  if(existsSync(matchFile))observations.push(...JSON.parse(read(matchFile)));
  const guidesFile=join(root,'hub-data',map+'.guides.json');
  if(existsSync(guidesFile))observations.push(...JSON.parse(read(guidesFile)));
  const known=new Map(data.lineups.map(l=>[l.id,l]));
  for(const observation of observations){
    if(observation.relatedRecipe){
      const card=known.get(observation.relatedRecipe);
      if(!card)throw Error('Unknown source match '+observation.relatedRecipe);
      (card.relatedSources??=[]).push(observation.source);
    }else{
      const pad=field.pads.find(p=>p.num!=null&&p.side===observation.side&&Math.hypot(p.origin.x-observation.pos.x,p.origin.y-observation.pos.y)<3);
      if(pad)observation.name=observation.nameEn=observation.destination+' · '+pad.side+' '+(pad.priority?'R':'')+pad.num;
      (data.fieldObservations??=[]).push(observation);
    }
  }
}
const extra=existsSync(extraFile)?JSON.parse(read(extraFile)):null;
if(extra){
  if(extra.geometry!==verification.geometry||extra.verification?.protocol!==verification.protocol||
     extra.verification.geometry!==verification.geometry)throw Error('Extra catalog requires the current verified geometry');
  for(const id of Object.keys(extra.verification.lineups))if(Object.hasOwn(verification.lineups,id))throw Error('Repeated verified recipe '+id);
  data.lineups.push(...extra.lineups);
  Object.assign(verification.lineups,extra.verification?.lineups||extra.verification);
}
data.lineups.push(...(data.fieldObservations||[]));
const gameResults=join(root,'hub-data',map+'.field-verified.json');
let currentResults,aliases={};
if(field&&existsSync(gameResults)){
  const results=JSON.parse(read(gameResults));
  requireThat(results.geometry===verification.geometry,'field verification geometry');
  currentResults=results.lineups;
  aliases=results.aliases||{};
  Object.assign(verification.lineups,results.lineups);
}
if (id !== map || !title?.trim()) throw Error('Check map ID and title in ' + id);
function requireThat(test, what) {
  if (!test) throw Error(id + ': invalid ' + what);
}
const finite = Number.isFinite;
const point = p => p && ['x','y','z'].every(k => finite(p[k]));
const tuple = t => Array.isArray(t) && t.length >= 5 && t.slice(0,5).every(finite);
function validateList(list, check, type) {
  requireThat(Array.isArray(list) && list.length, type + ' catalog');
  const ids = new Set();
  for (const entry of list) {
    requireThat(typeof entry.id === 'string' && entry.id && !ids.has(entry.id) && entry.name?.trim(), type + ' ID/name ' + entry.id);
    ids.add(entry.id);
    check(entry);
  }
}
validateList(data.lineups, l => {
  requireThat(point(l.pos) && point(l.dest) && finite(l.ang?.pitch) && finite(l.ang?.yaw), 'positions on ' + l.id);
  requireThat(typeof l.jump === 'boolean' && finite(l.thr) && l.thr > 0 && ['smoke','flash','he','molotov','decoy'].includes(l.type), 'throw on ' + l.id);
  l.manualOnly = Boolean(l.manualOnly || l.step || l.type !== 'smoke' || /стрейф|разбег|шаг|присед|пкм|обе кнопки|strafe|running|runthrow|walk|crouch|right.click|middle.click|w.throw|w.jump/i.test([l.name,l.desc,l.find].join(' ')));
  delete l.ref;
  l.active = false;
  const result = verification.lineups[l.id];
  // Existing reports may predate the player-release timing fix. Keep their
  // jump recipes available in the workshop while collecting two client runs.
  if (result && verification.protocol==='upright-1' && l.recipeHash && result.recipeHash===l.recipeHash && result.repeats>=2 && (!l.jump || result.method==='manual')) {
    requireThat(typeof verification.geometry === 'string' && verification.geometry.trim(), 'geometry provenance');
    const ref = result.ref;
    requireThat(point(ref?.p) && point(ref?.v) && point(ref?.land) && Math.hypot(ref.v.x,ref.v.y,ref.v.z)>1 && Math.hypot(ref.land.x-l.dest.x,ref.land.y-l.dest.y,ref.land.z-l.dest.z)<=l.thr, 'validated reference on ' + l.id);
    requireThat(result.method === 'manual' || (result.method === 'simulation' && !l.manualOnly && result.repeats >= 2), 'verification method on '+l.id);
    l.ref = ref;
    if(finite(result.flightSeconds))l.flightSeconds=result.flightSeconds;
    if(result.releasePos&&(l.step||l.input?.move||l.input?.preMove)&&!l.releasePoint)l.releasePoint=result.releasePos;
    l.referenceRevision=createHash('sha256').update(JSON.stringify(ref)).digest('hex').slice(0,16);
    l.active = true;
  }
}, 'lineup');
if(field&&!qa&&process.env.VSEM_FIELD_CANDIDATES!=='1'&&!currentResults)throw Error('Missing field verification for '+map);
if(currentResults && !qa && process.env.VSEM_FIELD_CANDIDATES!=='1'){
  const byID=new Map(data.lineups.map(l=>[l.id,l]));
  for(const [alias,id] of Object.entries(aliases)){
    const source=byID.get(alias)?.source,card=byID.get(id);
    if(card&&source)(card.relatedSources??=[]).push(source);
  }
  data.lineups=data.lineups.filter(l=>!aliases[l.id]&&l.active&&currentResults[l.id]?.recipeHash===l.recipeHash);
  const released=new Set(data.lineups.map(l=>l.id));
  for(const [name,ids] of Object.entries(field.sequences))field.sequences[name]=ids.filter(id=>released.has(id));
  for(const [fake,actual] of [['A','B'],['B','A']]){
    const decoy=field.sequences[fake+' Execute'].find(id=>byID.get(id)?.type==='smoke');
    const finish=field.sequences[actual+' Execute'];
    if(decoy&&finish.length)field.sequences[fake+' Fake → '+actual+' Execute']=[decoy,...finish];
  }
}
validateList(data.routes, r => {
  requireThat(['CT','T'].includes(r.side) && tuple(r.start) && Array.isArray(r.targets) && r.targets.every(tuple), 'route ' + r.id);
  requireThat(Number.isInteger(r.bots) && r.bots > 0 && r.bots <= r.targets.length && r.ratio > 0 && r.ratio <= 1, 'bot counts on ' + r.id);
  r.revision = createHash('sha256').update(JSON.stringify([r.start,r.targets,r.bots,r.ratio])).digest('hex').slice(0,12);
}, 'route');
const header = 'const MAP_DATA = null; // Filled by build.mjs';
const engine = read(join(root,'engine.js'));
requireThat(engine.split(header).length === 2,'map template');
const notices = ['CS2-annotations.txt','OpenPrefirePrac.txt'].map(name=>read(join(root,'licenses',name))).join('\n\n');
const moduleData = kind => {
  const file = join(root, 'hub-data', map+'.'+kind+'.json');
  return existsSync(file) ? JSON.parse(read(file)) : null;
};
const modules = ['progress','prefire-ext','aim','sense','room-visibility','hub',...(field?['field']:[])];
if(field && data.lineups.some(l=>l.sightline))modules.push('sightlines');
const moduleFiles=modules.map(name=>join(root,'modules',name+'.js'));
const roomFile=join(root,'rooms',map+'.json');
const labels=Object.fromEntries(data.lineups.filter(l=>l.nameEn).map(l=>{
  const native=l.nameEn,side=l.side||"",b=l.input||{},rank=Number(Boolean(l.jump))+Number(Boolean(b.move&&b.move!=="none"||b.preMove||b.crouch));
  const tags=[];
  if(/retake/i.test(native))tags.push("retake");
  if(side==="CT")tags.push("defense");
  if(side==="T")tags.push("execute");
  if(/(?:instant|spawn \d)/i.test(native))tags.push("spawn");
  return [l.id,{en:native,side,tags,difficulty:["I","II","III"][Math.min(rank,2)]}];
}));
const script = ['/*\n'+notices+'\n*/',
  'const FIELD_CONFIG = '+JSON.stringify(field)+';',
  'const HUB_LOCAL_MAP_ROOT = '+JSON.stringify(process.env.VSEM_HUB_LOCAL_MAP_ROOT||'')+';',
  'const HUB_AIM_DATA = '+JSON.stringify(moduleData('aim'))+';',
  'const HUB_SENSE_DATA = '+JSON.stringify(moduleData('sense'))+';',
  'const HUB_LABELS = '+JSON.stringify({...labels,...moduleData('labels'),...extra?.labels})+';',
  'const HUB_ROOM = '+JSON.stringify(existsSync(roomFile)?JSON.parse(read(roomFile)):null)+';',
  engine.replace(header, () => 'const MAP_DATA = '+JSON.stringify({map,title,qa,geometry:verification.geometry ?? '',lineups:data.lineups,routes:data.routes})+';'),
  ...moduleFiles.map(read)].join('\n');
const out = process.env.VSEM_BUILD_DIR?join(process.env.VSEM_BUILD_DIR,id):join(root,qa ? 'qa' : 'dist',id);
mkdirSync(join(out,'scripts'),{recursive:true});
cpSync(join(root,'ui'),out,{recursive:true});
if (existsSync(join(root,'licenses'))) cpSync(join(root,'licenses'),join(out,'licenses'),{recursive:true});
const file = join(out,'scripts','vsem_prac.js');
writeFileSync(file+'.tmp',script);
renameSync(file+'.tmp',file);
console.log(basename(out)+': '+data.lineups.length+' lineups, '+data.routes.length+' routes, script sha256 '+createHash('sha256').update(script).digest('hex'));
