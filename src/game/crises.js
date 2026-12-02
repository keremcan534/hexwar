// DÜNYA KRİZLERİ (TASARIM §19, 2026-11-28).
//
// Kerem: "dünyada canlılık katacak krizler yeri ... rastgele çıkar, ya çözülür
// ya da savaş patlatır ... Vic2'deki gibi katılanlar, karşı çıkanlar ve
// çözümler."
//
// Kriz YENİ BİR HALK SİSTEMİ DEĞİLDİR. Halkın iç hareketi movements.js'tedir
// (ulus × halk); kriz o hareketin BAŞKA BİR DEVLETİN DAVASI olmasıdır:
//
//   kıvılcım   ayda bir, dünyanın durumundan (hareket, soydaş, zulüm, sarsılma)
//   açılış     ısısı eşiği aşan kıvılcım krizin kendi zarıyla açılır
//   taraflar   davacı + destekçiler ↔ ev sahibi + destekçiler (Vic2)
//   masa       talep, karşı öneri, arabulucu; dört haftada bir terazi
//   hesaplaşma gerilim 100'de ya da 26. haftada: savaş ya da geri adım
//
// Bütün sonuçlar mevcut kapılardan geçer (releasePeople, grantHomeRule,
// claimAtPeace, takePeople/addCulture, setForcedAssimilation, declareWar):
// kriz toprağı ve insanı kendisi taşımaz, oyunun kurallarına devreder.
//
// ZAR: krizin kendi akışı (`seed-crises-turn`); tur zarına dokunmaz. Kapalı
// kolda (`CRISIS_ARMS=none`) dünya krizlerden önceki oyunla bayt bayt aynıdır.
//
// Katman: game. DOM yok; ekran crisisView'u okur.

import { makeRng } from '../core/rng.js';
import {
  COSTS, COUNTERS, CRISIS, CRISIS_ARMS_ENV, CRISIS_KINDS, HARSH_AI, LADDERS, MIDDLE, RESOLUTIONS, SPARK,
} from './crisisDefs.js';
import { atWar, declareWar, hostile, nationStrength, overlordOf, relation, warBlockers } from './diplomacy.js';
import {
  deed, defendersOf, minorityPledge, napOf, noteDiplomacy, propagandaOn, regardOf, removeTreaty,
} from './relations.js';
import { warReadiness } from './pacts.js';
import { DEMAND, MINORITY, PROPAGANDA } from './dipDefs.js';
import { scoreboard } from './hegemony.js';
import { capitalProvinceOf, invalidateWarCosts, realmShare } from './peace.js';
import { addInfamy, provinceAnnexInfamy } from './infamy.js';
import { TIER, announce } from './chronicle.js';
import { addTimedModifier } from './modifiers.js';
import { CULTURE, isAccepted, isHomeRule, nationalismEra } from './culture.js';
import { faltering, grantHomeRule, nationalitiesStance } from './movements.js';
import { releasePeople, releaseProvincesOf } from './nationBirth.js';
import {
  addCulture, deportDestinations, deportInfamy, forcedAssimilation, setForcedAssimilation, settleMajority, takePeople,
} from './culturePolicy.js';
import { landmassOf } from '../world/provinceGraph.js';

const turnOf = (game) => game.turns?.turn ?? game.world.turn ?? 0;
const playerOf = (game) => game.turns?.playerNation ?? -1;
const round1 = (v) => Math.round(v * 10) / 10;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const peopleName = (world, id) => world.cultures?.[id]?.name ?? 'a people';
const nameOf = (world, id) => world.nations[id]?.name ?? '?';

/* --------------------------------------------------------------------------
   DURUM
   -------------------------------------------------------------------------- */

/** Kol kapalı mı (Node ortam değişkeni ya da dünya bayrağı). */
export function crisesEnabled(world) {
  const arms = world?.crisisArms ?? CRISIS_ARMS_ENV;
  return arms !== 'none';
}

/** Dünyanın kriz kaydı (kayda girer; düz veri). */
export function crisisState(world) {
  world.crises ??= { nextId: 1, open: [], history: [], flashpoints: [], cooldown: {}, tension: 0, stats: {} };
  const st = world.crises;
  st.open ??= [];
  st.history ??= [];
  st.flashpoints ??= [];
  st.cooldown ??= {};
  st.stats ??= {};
  return st;
}

export function crisisById(world, id) {
  const st = world.crises;
  if (!st) return null;
  return st.open.find((c) => c.id === id) ?? st.history.find((c) => c.id === id) ?? null;
}

function count(st, key, n = 1) {
  st.stats[key] = (st.stats[key] ?? 0) + n;
}

/** Bu ulus açık bir krizin ev sahibi ya da davacısı mı? */
function leadsCrisis(st, id) {
  return st.open.some((c) => c.host === id || c.backer === id);
}

/** İttifak ya da vassal bağı (movements.bound ile aynı tanım). */
function bound(world, a, b, turn) {
  const ties = (n, pid) => (n?.treaties ?? []).some((t) =>
    (t.type === 'ALLIANCE' || t.type === 'VASSALIZE') && t.partner === pid && (t.until ?? Infinity) > turn);
  return ties(world.nations[a], b) || ties(world.nations[b], a);
}

function atWarWithAnyone(world, id) {
  for (const other of world.nations) {
    if (other.alive && other.id !== id && hostile(world, id, other.id)) return true;
  }
  return false;
}

/** Oyuncu bu ulusu elle mi yönetiyor (diplomasi devredilmemiş)? */
function playerHands(game, id) {
  if (id !== playerOf(game)) return false;
  return !game.world.nations[id]?.delegation?.diplomacy;
}

function greatPowerIds(world) {
  return scoreboard(world).slice(0, CRISIS.GREAT_POWERS).map((row) => row.nation.id);
}

/** Province'ler `nationId`ye sınır mı? */
function borders(world, provinces, nationId) {
  for (const province of provinces) {
    for (const id of province.neighbors ?? []) {
      if (world.provinces?.[id]?.owner === nationId) return true;
    }
  }
  return false;
}

function peopleIn(province, cultureId) {
  const row = province.cultures?.find((item) => item.id === cultureId);
  if (row) return (province.econ?.population ?? 0) * row.share;
  return province.culture === cultureId ? (province.econ?.population ?? 0) : 0;
}

/** Halkın ulus içindeki payı (0-1). */
export function peopleShare(world, nation, cultureId) {
  let total = 0;
  let theirs = 0;
  for (const province of world.provinces ?? []) {
    if (province.owner !== nation.id || !province.econ) continue;
    total += Math.max(0, province.econ.population ?? 0);
    theirs += peopleIn(province, cultureId);
  }
  return total > 0 ? theirs / total : 0;
}

/* --------------------------------------------------------------------------
   TARAFLAR VE GÜÇ
   -------------------------------------------------------------------------- */

export function sideIds(crisis, side) {
  return side === 'pro' ? [crisis.backer, ...crisis.pro] : [crisis.host, ...crisis.con];
}

function strengthOf(world, cache, id) {
  if (!cache.has(id)) {
    const nation = world.nations[id];
    cache.set(id, nation?.alive ? nationStrength(world, nation) : 0);
  }
  return cache.get(id);
}

/** Tarafın gücü: lider tam, destekçiler SUPPORTER_WEIGHT ağırlıkla. */
export function sideStrength(world, crisis, side, cache = new Map()) {
  const [lead, ...rest] = sideIds(crisis, side);
  let sum = strengthOf(world, cache, lead);
  for (const id of rest) sum += CRISIS.SUPPORTER_WEIGHT * strengthOf(world, cache, id);
  return sum;
}

function balance(world, crisis, cache) {
  const pro = sideStrength(world, crisis, 'pro', cache);
  const con = sideStrength(world, crisis, 'con', cache);
  return { pro, con, ratio: pro / Math.max(1, con) };
}

/** Krizin soydaş devleti: davacı soydaşsa o, yoksa destekçilerden ya da dünyadan biri. */
export function crisisKin(world, crisis) {
  const c = crisis.culture;
  const backer = world.nations[crisis.backer];
  if (backer?.alive && backer.culture === c) return backer;
  const land = releaseProvincesOf(world, world.nations[crisis.host], c);
  const kin = world.nations.filter((n) => n.alive && n.id !== crisis.host && n.culture === c
    && !atWar(world, n.id, crisis.host));
  kin.sort((a, b) => (crisis.pro.includes(b.id) - crisis.pro.includes(a.id))
    || (borders(world, land, b.id) - borders(world, land, a.id)) || a.id - b.id);
  return kin[0] ?? null;
}

/* --------------------------------------------------------------------------
   ÇÖZÜMLERİN PLANI — kim, neyi, nereye
   -------------------------------------------------------------------------- */

/** Kümelerin `kinId`ye bitişik bağlı parçası, sınırdan içeri BFS sırasıyla. */
function connectedTo(world, provinces, kinId) {
  const set = new Set(provinces.map((p) => p.id));
  const seen = new Set();
  const queue = [];
  for (const province of provinces) {
    if ((province.neighbors ?? []).some((id) => world.provinces?.[id]?.owner === kinId)) {
      seen.add(province.id);
      queue.push(province);
    }
  }
  for (let i = 0; i < queue.length; i++) {
    for (const id of queue[i].neighbors ?? []) {
      if (!set.has(id) || seen.has(id)) continue;
      seen.add(id);
      queue.push(world.provinces[id]);
    }
  }
  return queue;
}

/** Ev sahibinin tebaa halkları: çoğunluk olduğu province'i olan, ana halk olmayan. */
function peoplesOf(world, host, { all = false } = {}) {
  const ids = new Set();
  for (const province of world.provinces ?? []) {
    if (province.owner !== host.id || !province.econ || province.culture < 0 || province.culture === host.culture) continue;
    ids.add(province.culture);
  }
  return [...ids].filter((c) => all || !isAccepted(host, c) || isHomeRule(host, c)).sort((a, b) => a - b)
    .filter((c) => releaseProvincesOf(world, host, c).length > 0);
}

/** Başka kıtadaki iskân yeri: ev sahibinin, sonra karşı tarafın ve arabulucunun öbür kara kütlesi. */
function resettleTargets(world, crisis) {
  const host = world.nations[crisis.host];
  const home = releaseProvincesOf(world, host, crisis.culture);
  if (!home.length) return [];
  const masses = new Set(home.map((p) => landmassOf(world, p.center)));
  const sponsors = [crisis.host, ...crisis.con, ...(crisis.mediator != null ? [crisis.mediator] : [])];
  for (const id of sponsors) {
    const targets = (world.provinces ?? []).filter((p) => p.owner === id && p.econ && p.center
      && !masses.has(landmassOf(world, p.center)) && p !== capitalProvinceOf(world, id));
    if (targets.length) {
      return targets.sort((a, b) => (b.econ.population ?? 0) - (a.econ.population ?? 0) || a.id - b.id).slice(0, 4);
    }
  }
  return [];
}

/**
 * Çözümün planı: ev sahibinin kaybettiği (`lost`), kazandığı (`gained`)
 * province'ler ve taşınacak halk. Engeller `blockers`ta (ekran ve YZ aynı listeyi okur).
 */
export function planOf(world, crisis, id) {
  const host = world.nations[crisis.host];
  const c = crisis.culture;
  const out = { id, lost: [], gained: [], toKin: [], released: [], cultures: [], kin: null, blockers: [] };
  if (!host?.alive) return { ...out, blockers: ['The state is no more.'] };
  const land = c != null && c >= 0 ? releaseProvincesOf(world, host, c) : [];
  const kin = crisisKin(world, crisis);
  out.kin = kin?.id ?? null;
  const needKin = () => { if (!kin) out.blockers.push(`No state of the ${peopleName(world, c)} to take them.`); return Boolean(kin); };
  switch (id) {
    case 'release': {
      if (!land.length) out.blockers.push('They are the majority in none of our provinces.');
      out.released = land;
      out.cultures = [c];
      break;
    }
    case 'cede': {
      if (!needKin()) break;
      out.toKin = connectedTo(world, land, kin.id);
      if (!out.toKin.length) out.blockers.push(`None of their provinces borders ${kin.name}.`);
      break;
    }
    case 'partition': {
      if (!needKin()) break;
      const near = connectedTo(world, land, kin.id);
      if (!near.length) out.blockers.push(`None of their provinces borders ${kin.name}.`);
      else if (land.length < 2) out.blockers.push('Too little land to divide.');
      else {
        out.toKin = near.slice(0, Math.max(1, Math.floor(land.length / 2)));
        const kept = new Set(out.toKin.map((p) => p.id));
        out.released = land.filter((p) => !kept.has(p.id));
        out.cultures = [c];
      }
      break;
    }
    case 'redraw': {
      if (!needKin()) break;
      out.toKin = connectedTo(world, land, kin.id);
      const theirs = releaseProvincesOf(world, kin, host.culture);
      out.gained = connectedTo(world, theirs, host.id);
      if (!out.toKin.length && !out.gained.length) out.blockers.push('No border province belongs to the other side by its people.');
      break;
    }
    case 'exchange': {
      if (!needKin()) break;
      if (peopleShare(world, host, c) <= 0) out.blockers.push('None of them live in our lands.');
      break;
    }
    case 'homeRule': {
      if (c == null || c < 0) out.blockers.push('No single people to grant it to.');
      else if (isHomeRule(host, c)) out.blockers.push('They already govern themselves.');
      else if (!land.length) out.blockers.push('They are the majority in none of our provinces.');
      break;
    }
    case 'resettle': {
      if (!resettleTargets(world, crisis).length) out.blockers.push('No one on either side holds land on another continent.');
      break;
    }
    case 'disperse': {
      if (peopleShare(world, host, c) <= 0) out.blockers.push('None of them live in our lands.');
      else if (!deportDestinations(world, host, c).length) out.blockers.push('No state will take them.');
      break;
    }
    case 'erase': {
      if (isAccepted(host, c)) out.blockers.push('They are citizens: revoke their rights first.');
      else if (forcedAssimilation(host, c)) out.blockers.push('They are already being assimilated by force.');
      break;
    }
    case 'breakup':
    case 'dismantle': {
      const peoples = peoplesOf(world, host, { all: id === 'dismantle' });
      if (peoples.length < 2) out.blockers.push('Fewer than two peoples hold land of their own in it.');
      if (id === 'dismantle' && !faltering(host, world.turn ?? 0, world)) out.blockers.push('Only a faltering state can be dismantled.');
      out.cultures = peoples;
      for (const people of peoples) out.released.push(...releaseProvincesOf(world, host, people));
      break;
    }
    case 'standFirm':
      break;
    default:
      out.blockers.push('Unknown settlement.');
  }
  out.lost = [...out.toKin, ...out.released];
  return out;
}

/**
 * Ev sahibinin bu çözümde kaybettiği (0-1): toprak için realm payı (kazandığı
 * düşülür), toprak dışı çözümler için halkın payıyla küçük bir bedel.
 */
export function stakeOf(world, crisis, id, plan = planOf(world, crisis, id)) {
  const host = world.nations[crisis.host];
  if (!host?.alive) return 0;
  const share = crisis.culture >= 0 ? peopleShare(world, host, crisis.culture) : 0;
  let land = 0;
  for (const province of plan.lost) land += realmShare(world, province);
  for (const province of plan.gained) land -= realmShare(world, province) * 0.5;
  if (id === 'homeRule') return 0.04 + 0.5 * share;
  if (id === 'exchange') return 0.03 + 0.3 * share;
  if (id === 'resettle') return 0.02 + 0.4 * share;
  return Math.max(0, land);
}

/** Davacının merdiveni: türün sırasıyla, yalnız uygulanabilir olanlar. */
export function ladderOf(world, crisis) {
  return (LADDERS[crisis.kind] ?? LADDERS.liberation).filter((id) => !planOf(world, crisis, id).blockers.length);
}

/** Ev sahibinin karşı önerileri (davacının talebinden hafif olanlar). */
export function countersOf(world, crisis) {
  const give = RESOLUTIONS[crisis.demand]?.give ?? 1;
  return COUNTERS.filter((id) => RESOLUTIONS[id].give < give && !planOf(world, crisis, id).blockers.length);
}

/* --------------------------------------------------------------------------
   TERAZİ — ev sahibi ve davacı (pacts.demandVerdict dilinde parçalar)
   -------------------------------------------------------------------------- */

function verdictOf(parts) {
  let sum = 0;
  for (const part of parts) sum += part.value;
  return { yes: sum >= 0, sum, parts };
}

/** Ev sahibi bu çözümü kabul eder mi? */
export function hostVerdict(world, crisis, id, cache = new Map(), { showdown = false } = {}) {
  const host = world.nations[crisis.host];
  const turn = world.turn ?? 0;
  const parts = [];
  const push = (label, value) => { if (Math.abs(value) >= 0.005) parts.push({ label, value }); };
  const { ratio } = balance(world, crisis, cache);
  push(ratio >= 1 ? 'Their side is stronger' : 'Our side is stronger', Math.log2(Math.max(1e-6, ratio)));
  const stake = stakeOf(world, crisis, id);
  push(`At stake: ${Math.round(stake * 100)}% of the realm`, -4 * stake);
  push('Our will', -2 * ((host.warSupport ?? 0.5) - 0.4));
  push('War-weariness', host.politics?.exhaustion ?? 0);
  if (faltering(host, turn, world)) push('The state is faltering', 0.5);
  const stance = nationalitiesStance(host);
  if (stance === 'accommodate') push('Nationalities policy: Accommodate', 0.4);
  if (stance === 'repress') push('Nationalities policy: Repress', -0.4);
  push(`Relations with ${nameOf(world, crisis.backer)}`, regardOf(world, host.id, crisis.backer, turn) / 50);
  push('Tension', 0.5 * crisis.tension / 100);
  if (crisis.mediation === id && crisis.mediator != null) push(`${nameOf(world, crisis.mediator)} proposes it`, 0.5);
  if (showdown) push('War is at the door', 0.5);
  return verdictOf(parts);
}

/** Davacı bu çözümle yetinir mi? */
export function backerVerdict(world, crisis, id, cache = new Map()) {
  const turn = world.turn ?? 0;
  const parts = [];
  const push = (label, value) => { if (Math.abs(value) >= 0.005) parts.push({ label, value }); };
  const want = RESOLUTIONS[crisis.demand]?.give ?? 1;
  const give = RESOLUTIONS[id]?.give ?? 0;
  push('A settlement without war', 0.5);
  push('Falls short of our demand', -4 * Math.max(0, want - give));
  const { ratio } = balance(world, crisis, cache);
  push(ratio >= 1 ? 'Our side is stronger' : 'Their side is stronger', -Math.log2(Math.max(1e-6, ratio)));
  push('Tension', 0.5 * crisis.tension / 100);
  if (crisis.mediation === id && crisis.mediator != null) push(`${nameOf(world, crisis.mediator)} proposes it`, 0.5);
  push(`Relations with ${nameOf(world, crisis.host)}`, regardOf(world, crisis.backer, crisis.host, turn) / 50);
  return verdictOf(parts);
}

/* --------------------------------------------------------------------------
   KIVILCIM — ayda bir, dünyanın durumundan
   -------------------------------------------------------------------------- */

function scanFlashpoints(game, turn) {
  const world = game.world;
  const st = crisisState(world);
  const owners = new Map();
  for (const province of world.provinces ?? []) {
    if (!province.econ || province.owner < 0) continue;
    let row = owners.get(province.owner);
    if (!row) owners.set(province.owner, row = { total: 0, people: new Map(), majority: new Map() });
    const pop = Math.max(0, province.econ.population ?? 0);
    row.total += pop;
    const rows = province.cultures?.length ? province.cultures
      : (province.culture >= 0 ? [{ id: province.culture, share: 1 }] : []);
    for (const r of rows) row.people.set(r.id, (row.people.get(r.id) ?? 0) + pop * r.share);
    if (province.culture >= 0) {
      const list = row.majority.get(province.culture) ?? [];
      list.push(province);
      row.majority.set(province.culture, list);
    }
  }
  const kinOf = new Map();
  for (const nation of world.nations) {
    if (!nation.alive) continue;
    const list = kinOf.get(nation.culture) ?? [];
    list.push(nation);
    kinOf.set(nation.culture, list);
  }
  const era = nationalismEra(turn, world) / 1.5;
  const scores = new Map();
  for (const host of world.nations) {
    if (!host.alive) continue;
    const row = owners.get(host.id);
    if (!row || row.total <= 0) continue;
    const shaken = faltering(host, turn, world);
    const stance = nationalitiesStance(host);
    const capital = capitalProvinceOf(world, host.id);
    let advanced = 0;
    let peoples = 0;
    let face = null;
    for (const [c, majority] of row.majority) {
      if (c === host.culture) continue;
      const land = majority.filter((p) => p !== capital);
      if (!land.length) continue;
      peoples++;
      const state = host.movements?.[c];
      const progress = state?.progress ?? 0;
      if (!isAccepted(host, c) && progress >= 50) {
        advanced++;
        if (!face || progress > face.progress) face = { c, progress };
      }
      const oppressed = forcedAssimilation(host, c) || (host.policies?.intake ?? []).includes(c)
        || (host.revoked ?? []).includes(c);
      if (progress < SPARK.MIN_PROGRESS && !state?.crisis && !oppressed) continue;
      const kin = (kinOf.get(c) ?? []).filter((n) => n.id !== host.id);
      const adjacent = kin.some((k) => borders(world, land, k.id));
      const share = (row.people.get(c) ?? 0) / row.total;
      let score = (SPARK.MOVEMENT * progress + (state?.crisis ? SPARK.DEMAND_CRISIS : 0)
        + (kin.length ? (adjacent ? SPARK.KIN_ADJACENT : SPARK.KIN_FAR) : 0)
        + (oppressed ? SPARK.OPPRESSION : 0) + (stance === 'repress' ? SPARK.REPRESS : 0)
        + (shaken ? SPARK.FALTERING : 0) + Math.min(SPARK.SHARE_CAP, share * SPARK.SHARE)) * era;
      // Dış el (TASARIM §21): propaganda kıvılcımı besler, azınlık antlaşması söndürür.
      if (propagandaOn(world, host.id, c) >= 0) score += PROPAGANDA.SPARK * era;
      if (minorityPledge(world, host.id, c, turn)) score *= MINORITY.SPARK;
      const kind = oppressed ? 'oppression' : adjacent ? 'irredenta' : 'liberation';
      scores.set(`${host.id}:${c}`, { host: host.id, culture: c, kind, score: Math.min(100, score) });
    }
    if (advanced >= 2 && shaken && peoples >= 3 && face) {
      const score = Math.min(100, (SPARK.EMPIRE_BASE + SPARK.EMPIRE_MOVEMENT * advanced + SPARK.FALTERING) * era);
      scores.set(`${host.id}:empire`, { host: host.id, culture: face.c, kind: 'breakup', score });
    }
  }
  const before = new Map(st.flashpoints.map((f) => [f.key, f]));
  const next = [];
  for (const [key, s] of scores) {
    const old = before.get(key)?.heat ?? 0;
    next.push({ key, ...s, score: round1(s.score), heat: round1(old + (s.score - old) * CRISIS.HEAT_PULL) });
    before.delete(key);
  }
  for (const [key, old] of before) {
    const heat = round1(old.heat * (1 - CRISIS.HEAT_PULL));
    if (heat >= 2 && world.nations[old.host]?.alive) next.push({ ...old, key, score: 0, heat });
  }
  next.sort((a, b) => b.heat - a.heat || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  st.flashpoints = next.slice(0, 60);
  return { kinOf };
}

/* --------------------------------------------------------------------------
   AÇILIŞ
   -------------------------------------------------------------------------- */

/**
 * Davacı ve (varsa) soydaş. Güçlü soydaş davayı kendisi açar; ev sahibinin
 * yarısından zayıf soydaş bir büyük güç hamisinin arkasına geçer (Vic2: krizin
 * bir büyük gücü olmalı). Hamisiz zayıf soydaş yine kendisi açar. Yokken
 * hesaplaşmaların 24/28'inde davacı tarafı karşı tarafın 0.9 katından zayıftı:
 * küçük soydaşlar imparatorluklara tek başına dava açıp geri adım atıyordu
 * (160×96, 30 yıl; ölçüldü).
 */
function pickBacker(world, host, fp, ctx, turn, cache) {
  const st = crisisState(world);
  const free = (n) => n?.alive && n.id !== host.id && !hostile(world, n.id, host.id)
    && !bound(world, n.id, host.id, turn) && !leadsCrisis(st, n.id);
  // Davayı açan, sonunda savaşabilecek olandır: ateşkes, pakt ya da hazırlıksızlık
  // hesaplaşmada savaşı kapatıyor, kriz hep geri adımla bitiyordu (30 yılda 9/22
  // hesaplaşma "hazır değil" ya da "engelli"; ölçüldü). Soydaş yine destekçi olabilir.
  const able = (n) => !napOf(n, host.id, turn) && (relation(world, n.id, host.id)?.truceUntil ?? 0) <= turn
    && !warReadiness(world, n).reasons.some((r) => !/political power/i.test(r));
  const land = releaseProvincesOf(world, host, fp.culture);
  let kin = null;
  if (fp.kind !== 'breakup') {
    // Azınlık antlaşmasıyla söz veren soydaş davayı açmaz (TASARIM §21).
    const pledged = (n) => (n.treaties ?? []).some((t) => t.type === 'MINORITY' && t.role === 'kin'
      && t.partner === host.id && t.culture === fp.culture && (t.until ?? Infinity) > turn);
    const list = (ctx.kinOf.get(fp.culture) ?? []).filter((n) => free(n) && !pledged(n));
    list.sort((a, b) => (borders(world, land, b.id) - borders(world, land, a.id))
      || (strengthOf(world, cache, b.id) - strengthOf(world, cache, a.id)) || a.id - b.id);
    kin = list[0] ?? null;
    if (kin && able(kin) && strengthOf(world, cache, kin.id) >= CRISIS.KIN_LEADS * strengthOf(world, cache, host.id)) return { backer: kin, kin: null };
  }
  const patrons = greatPowerIds(world).map((id) => world.nations[id]).filter((gp) => free(gp) && gp !== kin && able(gp)
    && (gp.rivalId === host.id || host.rivalId === gp.id || regardOf(world, gp.id, host.id, turn) <= -15
      || (kin && regardOf(world, gp.id, kin.id, turn) >= 15)));
  patrons.sort((a, b) => ((b.rivalId === host.id || host.rivalId === b.id) - (a.rivalId === host.id || host.rivalId === a.id))
    || (regardOf(world, a.id, host.id, turn) - regardOf(world, a.id, kin?.id ?? host.id, turn))
      - (regardOf(world, b.id, host.id, turn) - regardOf(world, b.id, kin?.id ?? host.id, turn)) || a.id - b.id);
  if (patrons[0]) return { backer: patrons[0], kin };
  return kin && able(kin) ? { backer: kin, kin: null } : null;
}

function openCrises(game, turn, rng, ctx, cache) {
  const world = game.world;
  const st = crisisState(world);
  if (turn < CRISIS.GRACE) return;
  let opened = 0;
  for (const fp of st.flashpoints) {
    if (opened >= CRISIS.OPEN_PER_SCAN || st.open.length >= CRISIS.MAX_OPEN) break;
    if (fp.heat < CRISIS.OPEN_HEAT) break;
    if ((st.cooldown[fp.key] ?? -Infinity) > turn || (st.cooldown[`host:${fp.host}`] ?? -Infinity) > turn) continue;
    const host = world.nations[fp.host];
    if (!host?.alive || leadsCrisis(st, host.id) || atWarWithAnyone(world, host.id)) continue;
    const roll = rng();
    if (roll >= CRISIS.OPEN_CHANCE * (fp.heat - CRISIS.OPEN_HEAT) / (100 - CRISIS.OPEN_HEAT)) continue;
    if (openCrisis(game, fp, turn, ctx, cache)) opened++;
  }
}

function openCrisis(game, fp, turn, ctx, cache) {
  const world = game.world;
  const st = crisisState(world);
  const host = world.nations[fp.host];
  const pick = pickBacker(world, host, fp, ctx, turn, cache);
  if (!pick) return false;
  const backer = pick.backer;
  let kind = fp.kind;
  if (kind === 'irredenta' && backer.culture !== fp.culture && !pick.kin) kind = 'liberation';
  const crisis = {
    id: st.nextId,
    kind,
    key: fp.key,
    host: host.id,
    culture: fp.culture,
    backer: backer.id,
    openedAt: turn,
    endsAt: turn + CRISIS.LENGTH,
    stage: 'joining',
    tension: round1(fp.heat * CRISIS.TENSION_START),
    heat: fp.heat,
    demand: null,
    offer: null,
    mediator: null,
    mediation: null,
    pro: pick.kin ? [pick.kin.id] : [],
    con: [],
    conceded: 0,
    log: [],
  };
  // Hamisinin arkasına geçen soydaş da söz verir: savaşamayacaksa saflarda sayılmaz.
  crisis.pro = crisis.pro.filter((id) => !pledgeBlockers(world, crisis, id, 'pro', turn).length);
  const ladder = ladderOf(world, crisis);
  if (!ladder.length) return false;
  // Umutsuz dava açılmaz: katılımlar dahil davacı tarafı karşı tarafın MIN_OPEN_RATIO
  // katına varmıyorsa kıvılcım içten yanmaya devam eder (bir yıl yeniden denenmez).
  // Yokken hesaplaşmaların 26/32 ve 26/36'sında oran 0.9'un altındaydı: küçük soydaşlar
  // dava açıp geri adım atıyor, sayı 30 yılda 48-50'ye çıkıyordu (ölçüldü).
  const picks = joinPicks(game, crisis, cache);
  const trial = { ...crisis, pro: [...crisis.pro, ...picks.pro], con: [...crisis.con, ...picks.con] };
  if (balance(world, trial, cache).ratio < CRISIS.MIN_OPEN_RATIO) {
    st.cooldown[fp.key] = turn + CRISIS.WEAK_RETRY;
    count(st, 'weakSkipped');
    return false;
  }
  st.nextId++;
  st.cooldown[fp.key] = turn + CRISIS.COOLDOWN;
  for (const side of ['pro', 'con']) for (const id of picks[side]) joinSide(game, crisis, id, side);
  const { ratio } = balance(world, crisis, cache);
  const index = ratio >= 2 ? 0 : ratio >= 1.2 ? 1 : 2;
  crisis.demand = ladder[Math.min(ladder.length - 1, index)];
  st.open.push(crisis);
  count(st, 'opened');
  count(st, `kind:${kind}`);
  const people = peopleName(world, crisis.culture);
  // Açılış satırı kaydın başına: katılımlar (aiJoin) talepten önce yazıldı.
  crisis.log.unshift({ turn, text: `${backer.name} takes up the cause of the ${people} in ${host.name} and demands: ${RESOLUTIONS[crisis.demand].name}.` });
  noteDiplomacy(game, {
    tier: 2, title: `Crisis: ${backer.name} challenges ${host.name} over the ${people}`,
    detail: `${CRISIS_KINDS[kind].name}. Demand on the table: ${RESOLUTIONS[crisis.demand].name}.`,
    actors: [backer.id, host.id], at: crisisTile(world, crisis), key: `crisis:${crisis.id}`,
  });
  tellOpened(game, crisis);
  return true;
}

function note(crisis, turn, text) {
  crisis.log.push({ turn, text });
  if (crisis.log.length > 14) crisis.log.splice(0, crisis.log.length - 14);
}

/** Krizin haritadaki yeri: halkın en kalabalık province'i, yoksa ev sahibinin başkenti. */
export function crisisTile(world, crisis) {
  const host = world.nations[crisis.host];
  const land = host ? releaseProvincesOf(world, host, crisis.culture) : [];
  const best = [...land].sort((a, b) => (b.econ?.population ?? 0) - (a.econ?.population ?? 0) || a.id - b.id)[0];
  const tile = best?.center ?? host?.capital ?? null;
  return tile ? { q: tile.q, r: tile.r } : null;
}

export const crisisNoticeKey = (id) => `world-crisis-${id}`;

function tellOpened(game, crisis) {
  const world = game.world;
  const player = playerOf(game);
  if (player < 0) return;
  const me = world.nations[player];
  if (!me?.alive) return;
  const people = peopleName(world, crisis.culture);
  const host = world.nations[crisis.host];
  const backer = world.nations[crisis.backer];
  const demand = RESOLUTIONS[crisis.demand].name;
  if (crisis.host === player) {
    announce(game, me, {
      kind: 'CRISIS', tier: TIER.MAJOR, key: crisisNoticeKey(crisis.id), ttl: 0, halt: true, urgent: true,
      leader: backer.id, tile: crisisTile(world, crisis),
      title: `${backer.name} demands: ${demand}`,
      detail: `They take up the cause of the ${people}. Accept, offer something less, or stand firm. In ${CRISIS.LENGTH} weeks it comes to war or they back down. Open the Crises screen (globe, top right).`,
    });
  } else if (crisis.backer === player) {
    announce(game, me, {
      kind: 'CRISIS', tier: TIER.MAJOR, key: crisisNoticeKey(crisis.id), ttl: 0, halt: true,
      leader: host.id, tile: crisisTile(world, crisis),
      title: `Our kin in ${host.name} call on us`,
      detail: `The ${people} want us to press their cause. We demand: ${demand}. Change the demand, settle, back down or, at the showdown, go to war. Open the Crises screen (globe, top right).`,
    });
  } else if ((world.contacts?.[player]?.[crisis.host] ?? 0) > 0 || (world.contacts?.[player]?.[crisis.backer] ?? 0) > 0) {
    announce(game, me, {
      kind: 'DIPLOMACY', tier: TIER.IMPORTANT, key: crisisNoticeKey(crisis.id),
      tile: crisisTile(world, crisis),
      title: `Crisis next door: ${backer.name} challenges ${host.name}`,
      detail: `Over the ${people}. We may back either side or mediate on the Crises screen.`,
    });
  }
}

/* --------------------------------------------------------------------------
   KATILMA — YZ kendi saflarını seçer (Vic2)
   -------------------------------------------------------------------------- */

function subjectShares(world) {
  const total = new Map();
  const foreign = new Map();
  for (const province of world.provinces ?? []) {
    if (province.owner < 0 || !province.econ) continue;
    const owner = world.nations[province.owner];
    const pop = Math.max(0, province.econ.population ?? 0);
    total.set(owner.id, (total.get(owner.id) ?? 0) + pop);
    const rows = province.cultures?.length ? province.cultures : [{ id: province.culture, share: 1 }];
    for (const row of rows) {
      if (row.id !== owner.culture && !isAccepted(owner, row.id)) foreign.set(owner.id, (foreign.get(owner.id) ?? 0) + pop * row.share);
    }
  }
  const out = new Map();
  for (const [id, sum] of total) out.set(id, sum > 0 ? (foreign.get(id) ?? 0) / sum : 0);
  return out;
}

/** Bir ulusun krizdeki eğilimi: + davacı, − ev sahibi. `bound` bağlı mı. */
export function leanOf(world, crisis, nation, { gps, shares, hostBonds, backerBonds } = {}) {
  const turn = world.turn ?? 0;
  const host = world.nations[crisis.host];
  const backer = world.nations[crisis.backer];
  const parts = [];
  const push = (label, value) => parts.push({ label, value });
  let isBound = false;
  if (hostBonds?.has(nation.id)) { push(`Bound to ${host.name}`, -3); isBound = true; }
  if (backerBonds?.has(nation.id)) { push(`Bound to ${backer.name}`, 3); isBound = true; }
  if (nation.rivalId === host.id) push(`Rival of ${host.name}`, 2);
  if (nation.rivalId === backer.id) push(`Rival of ${backer.name}`, -2);
  if (host.rivalId === nation.id) push(`${host.name} named them rival`, 1);
  if (backer.rivalId === nation.id) push(`${backer.name} named them rival`, -1);
  if (nation.culture === crisis.culture) push(`Kin of the ${peopleName(world, crisis.culture)}`, 2);
  if (nation.culture === host.culture) push(`Kin of ${host.name}`, -1.5);
  if (atWar(world, nation.id, host.id)) push(`At war with ${host.name}`, 1.5);
  if (atWar(world, nation.id, backer.id)) push(`At war with ${backer.name}`, -1.5);
  const gp = gps?.has(nation.id) ?? false;
  if (gp) {
    push('Regard for each side', (regardOf(world, nation.id, backer.id, turn) - regardOf(world, nation.id, host.id, turn)) / 40);
    if (crisis.kind !== 'irredenta' && (shares?.get(nation.id) ?? 0) >= 0.25) push('An empire of many peoples itself', -0.8);
  }
  let lean = 0;
  for (const part of parts) lean += part.value;
  return { lean, parts, bound: isBound, gp };
}

function aiJoin(game, crisis, cache) {
  const picks = joinPicks(game, crisis, cache);
  for (const side of ['pro', 'con']) {
    for (const id of picks[side]) joinSide(game, crisis, id, side);
  }
}

/** YZ'nin bu hafta katılacakları (yan etkisiz: açılış önce tartar, sonra uygular). */
function joinPicks(game, crisis, cache) {
  const world = game.world;
  const turn = turnOf(game);
  const player = playerOf(game);
  const taken = new Set([crisis.host, crisis.backer, ...crisis.pro, ...crisis.con]);
  if (crisis.mediator != null) taken.add(crisis.mediator);
  const ctx = {
    gps: new Set(greatPowerIds(world)),
    shares: subjectShares(world),
    hostBonds: new Set(defendersOf(world, crisis.host, null, turn).map((row) => row.id)),
    backerBonds: new Set(defendersOf(world, crisis.backer, null, turn).map((row) => row.id)),
  };
  const picks = { pro: [], con: [] };
  for (const nation of world.nations) {
    if (!nation.alive || taken.has(nation.id) || nation.id === player) continue;
    if (overlordOf(world, nation.id, turn) === crisis.host) ctx.hostBonds.add(nation.id);
    if (overlordOf(world, nation.id, turn) === crisis.backer) ctx.backerBonds.add(nation.id);
    const { lean, bound: isBound, gp } = leanOf(world, crisis, nation, ctx);
    const contact = (world.contacts?.[nation.id]?.[crisis.host] ?? 0) > 0
      || (world.contacts?.[nation.id]?.[crisis.backer] ?? 0) > 0;
    if (!isBound && !gp && !contact) continue;
    const need = isBound ? CRISIS.JOIN_LEAN : gp ? CRISIS.GP_LEAN : CRISIS.JOIN_LEAN;
    if (Math.abs(lean) < need) continue;
    const side = lean > 0 ? 'pro' : 'con';
    // Kendi tarafının liderine düşman olan katılmaz.
    const lead = side === 'pro' ? crisis.backer : crisis.host;
    if (hostile(world, nation.id, lead)) continue;
    if (pledgeBlockers(world, crisis, nation.id, side, turn).length) continue;
    picks[side].push({ id: nation.id, s: strengthOf(world, cache, nation.id), lean });
  }
  const out = { pro: [], con: [] };
  for (const side of ['pro', 'con']) {
    picks[side].sort((a, b) => b.s - a.s || a.id - b.id);
    const room = Math.max(0, CRISIS.MAX_SUPPORTERS - crisis[side].length);
    out[side] = picks[side].slice(0, room).map((pick) => pick.id);
  }
  return out;
}

function joinSide(game, crisis, id, side) {
  const world = game.world;
  const turn = turnOf(game);
  crisis[side].push(id);
  const friend = side === 'pro' ? crisis.backer : crisis.host;
  const foe = side === 'pro' ? crisis.host : crisis.backer;
  deed(world, friend, id, 'crisis_for', turn);
  deed(world, foe, id, 'crisis_against', turn);
  note(crisis, turn, `${nameOf(world, id)} stands with ${nameOf(world, friend)}.`);
  const player = playerOf(game);
  if ((friend === player || foe === player) && id !== player) {
    announce(game, world.nations[player], {
      kind: 'DIPLOMACY', tier: TIER.IMPORTANT, key: `crisis-join-${crisis.id}-${id}`,
      title: `${nameOf(world, id)} sides ${friend === player ? 'with us' : 'against us'}`,
      detail: `In the crisis over the ${peopleName(world, crisis.culture)}.`,
    });
  }
}

/** Tarafsız büyük güç arabuluculuğa girer: iki lidere de iyi bakan, savaşta olmayan. */
function aiMediate(game, crisis) {
  const world = game.world;
  const turn = turnOf(game);
  if (crisis.mediator != null) return;
  const player = playerOf(game);
  const taken = new Set([crisis.host, crisis.backer, ...crisis.pro, ...crisis.con, player]);
  let best = null;
  for (const id of greatPowerIds(world)) {
    if (taken.has(id) || atWarWithAnyone(world, id)) continue;
    const warmth = Math.min(regardOf(world, id, crisis.host, turn), regardOf(world, id, crisis.backer, turn));
    if (warmth < 10) continue;
    if (!best || warmth > best.warmth || (warmth === best.warmth && id < best.id)) best = { id, warmth };
  }
  if (!best) return;
  const give = RESOLUTIONS[crisis.demand]?.give ?? 1;
  const option = (MIDDLE[crisis.kind] ?? []).find((id) => RESOLUTIONS[id].give < give
    && !planOf(world, crisis, id).blockers.length);
  if (!option) return;
  crisis.mediator = best.id;
  crisis.mediation = option;
  note(crisis, turn, `${nameOf(world, best.id)} offers to mediate: ${RESOLUTIONS[option].name}.`);
}

/* --------------------------------------------------------------------------
   HAFTALIK
   -------------------------------------------------------------------------- */

export function runCrises(game) {
  const world = game.world;
  if (!crisesEnabled(world)) return;
  const turn = turnOf(game);
  const st = crisisState(world);
  const cache = new Map();
  if (turn % CRISIS.SCAN_EVERY === CRISIS.SCAN_OFFSET) {
    const ctx = scanFlashpoints(game, turn);
    openCrises(game, turn, makeRng(`${world.seed}-crises-${turn}`), ctx, cache);
  }
  for (const crisis of [...st.open]) stepCrisis(game, crisis, turn, cache);
  st.tension = worldTension(st);
}

/** Dünya gerginliği 0-100: en sıcak kıvılcımlar ve açık krizler (küre bunu okur). */
export function worldTension(st) {
  const top = (st.flashpoints ?? []).slice(0, 5);
  const heat = top.length ? top.reduce((sum, f) => sum + f.heat, 0) / top.length : 0;
  let value = 0.3 * heat;
  for (const crisis of st.open ?? []) value += 20 + 0.15 * crisis.tension;
  return round1(clamp(value, 0, 100));
}

function stillValid(world, crisis, turn) {
  const host = world.nations[crisis.host];
  const backer = world.nations[crisis.backer];
  if (!host?.alive || !backer?.alive) return 'gone';
  if (hostile(world, host.id, backer.id)) return 'overtaken';
  if (bound(world, host.id, backer.id, turn)) return 'reconciled';
  if (crisis.kind !== 'breakup' && !releaseProvincesOf(world, host, crisis.culture).length
    && peopleShare(world, host, crisis.culture) < 0.005) return 'moot';
  return null;
}

function stepCrisis(game, crisis, turn, cache) {
  const world = game.world;
  const invalid = stillValid(world, crisis, turn);
  if (invalid) {
    close(game, crisis, invalid === 'overtaken' ? 'overtaken' : 'fizzled', null, { reason: invalid });
    return;
  }
  const supporters = crisis.pro.length + crisis.con.length;
  const rate = CRISIS.TENSION_BASE + CRISIS.TENSION_PER_SUPPORTER * supporters
    + (crisis.mediator != null ? CRISIS.TENSION_MEDIATOR : 0);
  crisis.tension = round1(clamp(crisis.tension + rate, 0, 100));
  if (crisis.stage === 'showdown') {
    if (turn >= (crisis.showdownEnds ?? turn)) backDown(game, crisis, 'timeout');
    return;
  }
  const age = turn - crisis.openedAt;
  if (age === CRISIS.JOIN_WEEKS / 2 || age === CRISIS.JOIN_WEEKS) aiJoin(game, crisis, cache);
  if (age >= CRISIS.JOIN_WEEKS && crisis.stage === 'joining') {
    crisis.stage = 'talks';
    aiMediate(game, crisis);
  }
  if (crisis.stage === 'talks' && (age - CRISIS.JOIN_WEEKS) % CRISIS.REVIEW === 0) {
    negotiate(game, crisis, cache);
    if (crisis.closed) return;
  }
  if (crisis.tension >= 100 || turn >= crisis.endsAt) showdown(game, crisis, cache);
}

/** YZ ev sahibinin vahşet kapısı: Repress, küçük halk, düşük şöhret, ret ağır, krizin zarı. */
function harshChoice(world, crisis, verdict, turn) {
  const host = world.nations[crisis.host];
  if (nationalitiesStance(host) !== 'repress') return null;
  if ((host.infamy ?? 0) >= HARSH_AI.MAX_INFAMY || verdict.sum >= -0.5) return null;
  if (peopleShare(world, host, crisis.culture) >= HARSH_AI.MAX_SHARE) return null;
  if (makeRng(`${world.seed}-crisis-harsh-${crisis.id}-${turn}`)() >= HARSH_AI.CHANCE) return null;
  for (const id of ['erase', 'disperse']) {
    if (!planOf(world, crisis, id).blockers.length) return id;
  }
  return null;
}

function negotiate(game, crisis, cache) {
  const world = game.world;
  const turn = turnOf(game);
  const handsHost = playerHands(game, crisis.host);
  const handsBacker = playerHands(game, crisis.backer);
  // Arabulucunun önerisi: iki taraf da kabul ederse çözülür (oyuncu tarafsa kendi tıklar).
  if (crisis.mediation && !planOf(world, crisis, crisis.mediation).blockers.length && !handsHost && !handsBacker
    && hostVerdict(world, crisis, crisis.mediation, cache).yes && backerVerdict(world, crisis, crisis.mediation, cache).yes) {
    settle(game, crisis, crisis.mediation, 'mediated', cache);
    return;
  }
  if (!handsHost) {
    const verdict = hostVerdict(world, crisis, crisis.demand, cache);
    if (verdict.yes) { settle(game, crisis, crisis.demand, 'accepted', cache); return; }
    const playerCabinet = crisis.host === playerOf(game);
    const harsh = playerCabinet ? null : harshChoice(world, crisis, verdict, turn);
    if (harsh) { impose(game, crisis, harsh, cache); return; }
    const counters = countersOf(world, crisis)
      .map((id) => ({ id, stake: stakeOf(world, crisis, id) }))
      .filter((row) => hostVerdict(world, crisis, row.id, cache).yes)
      .sort((a, b) => a.stake - b.stake || COUNTERS.indexOf(a.id) - COUNTERS.indexOf(b.id));
    for (const { id } of counters) {
      if (handsBacker) {
        if (crisis.offer !== id) {
          crisis.offer = id;
          note(crisis, turn, `${nameOf(world, crisis.host)} offers: ${RESOLUTIONS[id].name}.`);
          announce(game, world.nations[crisis.backer], {
            kind: 'DIPLOMACY', tier: TIER.IMPORTANT, key: `crisis-offer-${crisis.id}`,
            title: `${nameOf(world, crisis.host)} offers: ${RESOLUTIONS[id].name}`,
            detail: `In the crisis over the ${peopleName(world, crisis.culture)}. Accept it on the Crises screen, or hold out.`,
          });
        }
        break;
      }
      if (backerVerdict(world, crisis, id, cache).yes) { settle(game, crisis, id, 'compromise', cache); return; }
    }
  } else if (crisis.offer && !handsBacker && !planOf(world, crisis, crisis.offer).blockers.length
    && backerVerdict(world, crisis, crisis.offer, cache).yes) {
    settle(game, crisis, crisis.offer, 'compromise', cache);
    return;
  }
  // Davacı: tarafı yetmiyorsa talebi bir basamak iner.
  if (!handsBacker) {
    const { ratio } = balance(world, crisis, cache);
    if (ratio < CRISIS.CONCEDE_RATIO) {
      const ladder = ladderOf(world, crisis);
      const at = ladder.indexOf(crisis.demand);
      const next = at >= 0 ? ladder[at + 1] : ladder[ladder.length - 1];
      if (next && next !== crisis.demand) {
        crisis.demand = next;
        crisis.conceded++;
        note(crisis, turn, `${nameOf(world, crisis.backer)} lowers its demand: ${RESOLUTIONS[next].name}.`);
        if (crisis.host === playerOf(game)) {
          announce(game, world.nations[crisis.host], {
            kind: 'DIPLOMACY', tier: TIER.IMPORTANT, key: `crisis-lower-${crisis.id}`,
            title: `${nameOf(world, crisis.backer)} now asks only: ${RESOLUTIONS[next].name}`,
            detail: `In the crisis over the ${peopleName(world, crisis.culture)}.`,
          });
        }
      }
    }
  }
}

function showdown(game, crisis, cache) {
  const world = game.world;
  const turn = turnOf(game);
  const handsHost = playerHands(game, crisis.host);
  // Ev sahibinin son şansı: savaş kapıda. Oyuncunun cevapsız krizi kabineye düşer.
  if (!handsHost || (!crisis.hostStand && !crisis.offer)) {
    const verdict = hostVerdict(world, crisis, crisis.demand, cache, { showdown: true });
    if (verdict.yes) {
      if (handsHost) cabinetNote(game, crisis, `Your cabinet accepted: ${RESOLUTIONS[crisis.demand].name}.`);
      settle(game, crisis, crisis.demand, 'accepted', cache);
      return;
    }
  }
  if (playerHands(game, crisis.backer)) {
    crisis.stage = 'showdown';
    crisis.showdownEnds = turn + CRISIS.SHOWDOWN_WEEKS;
    note(crisis, turn, 'Showdown: war or back down.');
    announce(game, world.nations[crisis.backer], {
      kind: 'CRISIS', tier: TIER.MAJOR, key: crisisNoticeKey(crisis.id), ttl: 0, halt: true, urgent: true,
      title: `Showdown with ${nameOf(world, crisis.host)}`,
      detail: `${nameOf(world, crisis.host)} will not yield. Go to war within ${CRISIS.SHOWDOWN_WEEKS} weeks, or we back down.`,
    });
    return;
  }
  decideWar(game, crisis, cache);
}

function cabinetNote(game, crisis, text) {
  const world = game.world;
  announce(game, world.nations[crisis.host], {
    kind: 'POLITICS', tier: TIER.IMPORTANT, key: `crisis-cabinet-${crisis.id}`,
    title: text, detail: `In the crisis over the ${peopleName(world, crisis.culture)}, by your Nationalities policy.`,
  });
}

/** Savaşın engelleri (davacı için): gerekçe krizden gelir, bedeli yoktur. */
export function crisisWarBlockers(world, crisis, turn = world.turn ?? 0) {
  const backer = world.nations[crisis.backer];
  // Talep yolunun kapıları (ateşkes, bağ, pakt, çullanma tavanı); SG bedeli yoktur:
  // gerekçe krizin kendisidir (savaş anında CB olarak yazılır).
  const out = warBlockers(world, crisis.backer, crisis.host, turn, 'demand').filter((r) => !/political power/i.test(r));
  if ((backer?.politics?.exhaustion ?? 0) > DEMAND.MAX_EXHAUSTION) out.push('Our people are too war-weary');
  return out;
}

function decideWar(game, crisis, cache) {
  const world = game.world;
  const turn = turnOf(game);
  const { ratio } = balance(world, crisis, cache);
  const backer = world.nations[crisis.backer];
  const ready = warReadiness(world, backer).reasons.filter((r) => !/political power/i.test(r));
  const blockers = crisisWarBlockers(world, crisis, turn);
  // Hesaplaşmanın sayacı (denetim): neden savaş olmadı.
  const st = crisisState(world);
  count(st, ratio < 0.5 ? 'sd:ratio<0.5' : ratio < 0.9 ? 'sd:ratio<0.9' : ratio < 1.2 ? 'sd:ratio<1.2' : ratio < 2 ? 'sd:ratio<2' : 'sd:ratio>=2');
  if (ready.length) count(st, 'sd:unready');
  for (const reason of ready) count(st, `sdr:${reason}`);
  if (blockers.length) count(st, 'sd:blocked');
  if (ratio >= CRISIS.SHOWDOWN_RATIO && !ready.length && !blockers.length) {
    if (startWar(game, crisis)) return;
    count(st, 'sd:declareFailed');
  }
  backDown(game, crisis, 'weak');
}

/** Davacının bedava gerekçesi (talep reddedilmiş sayılır: pacts DEMAND yolu). */
function grantCause(nation, targetId, turn, provinceId, crisisId) {
  removeTreaty(nation, 'CB', targetId);
  (nation.treaties ??= []).push({ type: 'CB', partner: targetId, since: turn, expires: turn + DEMAND.CB_WEEKS, province: provinceId, crisis: crisisId });
}

function startWar(game, crisis) {
  const world = game.world;
  const turn = turnOf(game);
  const player = playerOf(game);
  const host = world.nations[crisis.host];
  const backer = world.nations[crisis.backer];
  const plan = planOf(world, crisis, crisis.demand);
  const goal = plan.lost[0] ?? releaseProvincesOf(world, host, crisis.culture)[0] ?? null;
  grantCause(backer, host.id, turn, goal?.id ?? null, crisis.id);
  const ok = declareWar(game, backer.id, host.id, {
    reason: 'demand', goal: goal?.id ?? null, manual: backer.id === player, delegated: backer.id === player,
  });
  removeTreaty(backer, 'CB', host.id);
  if (!ok) return false;
  const warAt = relation(world, backer.id, host.id)?.warAt;
  const joined = { pro: [], con: [] };
  // Çullanma tavanı doluysa son YZ destekçisi dışarıda kalır, oyuncunun sözü değil.
  const order = (list) => [...list].sort((a, b) => (b === player) - (a === player));
  const broken = [];
  for (const id of order(crisis.pro)) {
    const nation = world.nations[id];
    if (!nation?.alive) continue;
    if (hostile(world, id, host.id)) { joined.pro.push(id); continue; }
    // Kendi gerekçesi varsa (reddedilen talep, §21) krizinki onu silmesin.
    const own = (nation.treaties ?? []).filter((t) => t.type === 'CB' && t.partner === host.id);
    grantCause(nation, host.id, turn, goal?.id ?? null, crisis.id);
    if (declareWar(game, id, host.id, { reason: 'demand', goal: goal?.id ?? null, manual: id === player })) joined.pro.push(id);
    else broken.push(id);
    removeTreaty(nation, 'CB', host.id);
    if (own.length && !hostile(world, id, host.id)) nation.treaties.push(...own);
  }
  // Ev sahibinin müttefiki de söz vermişse doğrudan girer: çağrı kuyruğuna bırakılınca
  // çağrıyı reddedip sözünü bozabiliyordu.
  for (const id of order(crisis.con)) {
    const nation = world.nations[id];
    if (!nation?.alive) continue;
    if (hostile(world, id, backer.id)) { joined.con.push(id); continue; }
    if (declareWar(game, id, backer.id, { reason: 'alliance', warAt, calledBy: host.id, manual: id === player })) joined.con.push(id);
    else broken.push(id);
  }
  count(crisisState(world), 'pledgesKept', joined.pro.length + joined.con.length);
  count(crisisState(world), 'pledgesBroken', broken.length);
  for (const id of broken) note(crisis, turn, `${nameOf(world, id)} could not enter the war.`);
  if (broken.includes(player)) {
    announce(game, world.nations[player], {
      kind: 'DIPLOMACY', tier: TIER.MAJOR, key: `crisis-pledge-${crisis.id}`,
      title: 'We could not keep our pledge',
      detail: `The crisis over the ${peopleName(world, crisis.culture)} went to war, but we may not declare it: ${
        warBlockers(world, player, crisis.con.includes(player) ? backer.id : host.id, turn, 'alliance').join(' · ') || 'the war has no room for us'}.`,
    });
  }
  count(crisisState(world), 'warJoiners', joined.pro.length + joined.con.length);
  close(game, crisis, 'war', null, { joined });
  return true;
}

function backDown(game, crisis, why) {
  const world = game.world;
  const backer = world.nations[crisis.backer];
  const host = world.nations[crisis.host];
  backer.prestige = Math.max(0, (backer.prestige ?? 0) - CRISIS.PRESTIGE);
  host.prestige = (host.prestige ?? 0) + CRISIS.PRESTIGE;
  close(game, crisis, 'backedDown', 'standFirm', { reason: why });
}

/* --------------------------------------------------------------------------
   ÇÖZÜMÜN UYGULANMASI — mevcut kapılardan
   -------------------------------------------------------------------------- */

/**
 * Halkı `from`dan `targets`e taşır (hepsini); yolda `loss` ölür. Boşalan province iskân adayıdır.
 * `margin`: ilde silah altındakilerin bu katı kadar ek nüfus kalır (0 = bugünkü kural: yalnız
 * askerin altına inilmez). Barış mübadelesi 1 verir: il askerinin iki katının altına inmez,
 * yoksa sonraki nüfus düşüşünde asker sayısı nüfusu aşıyordu (audit:statecraft, SC3).
 */
function moveCulture(world, from, cultureId, targets, loss, margin = 0) {
  const result = { moved: 0, dead: 0, tiles: [], vacated: [] };
  if (!targets.length) return result;
  for (const province of world.provinces ?? []) {
    if (province.owner !== from.id || !province.econ) continue;
    const before = province.econ.population ?? 0;
    const wanted = Math.round(peopleIn(province, cultureId));
    const cap = margin > 0 ? Math.max(0, Math.floor(before - (1 + margin) * (province.econ.soldiers ?? 0))) : wanted;
    const taken = takePeople(province, cultureId, Math.min(wanted, cap));
    if (!(taken > 0)) continue;
    province.econ.emptiedFrom = Math.max(province.econ.emptiedFrom ?? 0, before);
    if (province.homeland === cultureId) province.homeland = -1;
    result.moved += taken;
    result.vacated.push({ province, taken });
    result.tiles.push(...settleMajority(world, province));
  }
  const arrive = result.moved * (1 - loss);
  result.dead = result.moved - arrive;
  const weight = targets.reduce((sum, t) => sum + Math.max(1, t.weight ?? t.econ.population ?? 0), 0);
  for (const target of targets) {
    const province = target.province ?? target;
    addCulture(province, cultureId, Math.round(arrive * Math.max(1, target.weight ?? province.econ.population ?? 0) / weight));
    result.tiles.push(...settleMajority(world, province));
  }
  return result;
}

/** Bir ulusun bize en yakın (sınır) province'leri, yoksa en kalabalıkları. */
function receivingProvinces(world, nation, nearId, limit = 4) {
  const own = (world.provinces ?? []).filter((p) => p.owner === nation.id && p.econ);
  const border = own.filter((p) => (p.neighbors ?? []).some((id) => world.provinces?.[id]?.owner === nearId));
  return (border.length ? border : own)
    .sort((a, b) => (b.econ.population ?? 0) - (a.econ.population ?? 0) || a.id - b.id).slice(0, limit);
}

/**
 * BARIŞTA NÜFUS MÜBADELESİ (TASARIM §21, minorityPacts.js): krizin 'exchange'
 * çözümünün aynısı, kriz olmadan. `a`daki `b` halkı `b`ye, `b`deki `a` halkı
 * `a`nın boşalan yerlerine; yolda `loss` ölür. Döner: taşınan, ölen, kareler.
 */
export function exchangePeoples(game, a, b, loss) {
  const world = game.world;
  const out = moveCulture(world, a, b.culture, receivingProvinces(world, b, a.id), loss, 1);
  const homes = out.vacated.map(({ province, taken }) => ({ province, weight: taken }));
  const back = moveCulture(world, b, a.culture, homes.length ? homes : receivingProvinces(world, a, b.id), loss, 1);
  const tiles = [...out.tiles, ...back.tiles];
  if (tiles.length) game.renderer?.invalidateTiles?.(tiles);
  return { people: out.moved + back.moved, dead: out.dead + back.dead, out: out.moved, back: back.moved };
}

function enfranchise(game, host, cultureId) {
  const turn = turnOf(game);
  if (!isAccepted(host, cultureId)) {
    host.accepted = [...new Set([...(host.accepted ?? [host.culture]), cultureId])];
    host.cultureBacklashUntil = Math.max(host.cultureBacklashUntil ?? 0, turn + CULTURE.BACKLASH_WEEKS);
    if (host.revoked?.includes(cultureId)) {
      host.revoked = host.revoked.filter((id) => id !== cultureId);
      if (!host.revoked.length) delete host.revoked;
    }
    const movements = host.movements ?? (host.movements = {});
    movements[cultureId] = { progress: 0, track: 'citizen' };
  }
  if (host.forcedAssimilation?.includes(cultureId)) setForcedAssimilation(game.world, host, cultureId, false);
  return grantHomeRule(game, host, cultureId);
}

function cedeTo(game, from, to, provinces) {
  const world = game.world;
  let infamy = 0;
  let moved = 0;
  for (const province of provinces) {
    if (province.owner !== from.id || !province.center) continue;
    infamy += DEMAND.YIELD_INFAMY_SHARE * provinceAnnexInfamy(world, province, to);
    if (game.turns.claimAtPeace(province.center, to.id)) moved++;
  }
  if (infamy > 0) addInfamy(to, infamy);
  return moved;
}

/** Çözümü uygular; dönen: { ok, provinces, people, dead }. */
function applyResolution(game, crisis, id) {
  const world = game.world;
  const turn = turnOf(game);
  const host = world.nations[crisis.host];
  const plan = planOf(world, crisis, id);
  if (plan.blockers.length) return { ok: false, provinces: 0, people: 0, dead: 0 };
  const kin = plan.kin != null ? world.nations[plan.kin] : null;
  const c = crisis.culture;
  const result = { ok: true, provinces: 0, people: 0, dead: 0 };
  const repaint = [];
  switch (id) {
    case 'release': {
      const n = plan.released.length;
      if (releasePeople(game, host, c)) result.provinces = n;
      else result.ok = false;
      break;
    }
    case 'cede':
      result.provinces = cedeTo(game, host, kin, plan.toKin);
      if (result.provinces) deed(world, host.id, kin.id, 'yielded_to', turn);
      break;
    case 'partition': {
      result.provinces = cedeTo(game, host, kin, plan.toKin);
      const rest = releaseProvincesOf(world, host, c).length;
      if (rest && releasePeople(game, host, c)) result.provinces += rest;
      break;
    }
    case 'redraw':
      result.provinces = cedeTo(game, host, kin, plan.toKin) + cedeTo(game, kin, host, plan.gained);
      break;
    case 'homeRule':
      result.ok = enfranchise(game, host, c);
      break;
    case 'exchange': {
      const out = moveCulture(world, host, c, receivingProvinces(world, kin, host.id), COSTS.EXCHANGE_LOSS);
      // Karşı yön: soydaş devletteki bizim halkımız, boşalan yerlerimize (boşaldığı kadar).
      const homes = out.vacated.map(({ province, taken }) => ({ province, weight: taken }));
      const back = moveCulture(world, kin, host.culture, homes.length ? homes : receivingProvinces(world, host, kin.id), COSTS.EXCHANGE_LOSS);
      result.people = out.moved + back.moved;
      result.dead = out.dead + back.dead;
      repaint.push(...out.tiles, ...back.tiles);
      for (const nation of [host, kin]) {
        addInfamy(nation, COSTS.EXCHANGE_INFAMY);
        addTimedModifier(nation, `crisis-exchange-${crisis.id}`, 'Population exchange', 26, { stability: -COSTS.EXCHANGE_STABILITY }, turn);
      }
      break;
    }
    case 'resettle': {
      const targets = resettleTargets(world, crisis);
      const out = moveCulture(world, host, c, targets, COSTS.RESETTLE_LOSS);
      result.people = out.moved;
      result.dead = out.dead;
      repaint.push(...out.tiles);
      const sponsor = targets[0] ? world.nations[targets[0].owner] : host;
      addInfamy(sponsor, deportInfamy(out.moved) * COSTS.RESETTLE_INFAMY_SHARE);
      addTimedModifier(host, `crisis-resettle-${crisis.id}`, 'Resettlement overseas', 26, { stability: -COSTS.RESETTLE_STABILITY }, turn);
      break;
    }
    case 'disperse':
      Object.assign(result, disperse(game, crisis, repaint));
      break;
    case 'erase': {
      if (!setForcedAssimilation(world, host, c, true)) {
        host.forcedAssimilation = [...new Set([...(host.forcedAssimilation ?? []), c])].sort((a, b) => a - b);
      }
      addInfamy(host, COSTS.ERASE_INFAMY);
      addTimedModifier(host, `crisis-erase-${crisis.id}`, `Suppressed the ${peopleName(world, c)}`, 52, { stability: -COSTS.ERASE_STABILITY }, turn);
      for (const province of releaseProvincesOf(world, host, c)) {
        province.econ.grievance = (province.econ.grievance ?? 0) + COSTS.ERASE_GRIEVANCE;
      }
      const state = host.movements?.[c];
      if (state) state.progress = Math.max(0, (state.progress ?? 0) - COSTS.ERASE_PROGRESS);
      break;
    }
    case 'breakup':
    case 'dismantle': {
      const before = host.provinces ?? 0;
      for (const people of plan.cultures) {
        if (!host.alive) break;
        if (id === 'dismantle') {
          const heir = world.nations.find((n) => n.alive && n.id !== host.id && n.culture === people
            && sideIds(crisis, 'pro').includes(n.id) && !atWar(world, n.id, host.id));
          if (heir) cedeTo(game, host, heir, connectedTo(world, releaseProvincesOf(world, host, people), heir.id));
        }
        if (releaseProvincesOf(world, host, people).length) releasePeople(game, host, people);
      }
      result.provinces = Math.max(0, before - (host.provinces ?? 0));
      break;
    }
    case 'standFirm':
      break;
    default:
      result.ok = false;
  }
  if (repaint.length) game.renderer?.invalidateTiles?.(repaint);
  return result;
}

/** Dağıtma: soydaşa, komşulara ve dünyanın en kalabalık devletlerine; yolda ölüm. */
function disperse(game, crisis, repaint) {
  const world = game.world;
  const turn = turnOf(game);
  const host = world.nations[crisis.host];
  const c = crisis.culture;
  const first = deportDestinations(world, host, c).slice(0, 3);
  const far = world.nations.filter((n) => n.alive && n.id !== host.id && !first.includes(n.id))
    .sort((a, b) => (b.provinces ?? 0) - (a.provinces ?? 0) || a.id - b.id).slice(0, 5).map((n) => n.id);
  const targets = [];
  for (const [ids, weight] of [[first, 0.6], [far, 0.4]]) {
    for (const id of ids) {
      for (const province of receivingProvinces(world, world.nations[id], host.id, 2)) {
        targets.push({ province, weight: weight / ids.length * 1e6 });
      }
    }
  }
  const out = moveCulture(world, host, c, targets, COSTS.DISPERSE_LOSS);
  repaint.push(...out.tiles);
  addInfamy(host, deportInfamy(out.moved) * COSTS.DISPERSE_INFAMY_SHARE);
  addTimedModifier(host, `crisis-disperse-${crisis.id}`, `Expelled the ${peopleName(world, c)}`, 52, { stability: -COSTS.DISPERSE_STABILITY }, turn);
  world.cultureExpulsions = (world.cultureExpulsions ?? 0) + 1;
  return { ok: out.moved > 0, provinces: 0, people: out.moved, dead: out.dead };
}

/** Tek taraflı vahşet: krizi ev sahibi lehine kapatır, davacıya gerekçe ve kin bırakır. */
function impose(game, crisis, id, cache) {
  const world = game.world;
  const turn = turnOf(game);
  const result = applyResolution(game, crisis, id);
  if (!result.ok) return false;
  for (const member of sideIds(crisis, 'pro')) deed(world, member, crisis.host, 'persecuted_kin', turn);
  const backer = world.nations[crisis.backer];
  const goal = releaseProvincesOf(world, world.nations[crisis.host], crisis.culture)[0] ?? null;
  grantCause(backer, crisis.host, turn, goal?.id ?? null, crisis.id);
  count(crisisState(world), `harsh:${id}`);
  close(game, crisis, 'imposed', id, { result });
  // Davacı gerekçesini hemen kullanabilir (YZ): taraf yetiyorsa savaş.
  if (!playerHands(game, crisis.backer)) {
    const { ratio } = balance(world, crisis, cache);
    const ready = warReadiness(world, backer).reasons.filter((r) => !/political power/i.test(r));
    if (ratio >= CRISIS.SHOWDOWN_RATIO && !ready.length && !crisisWarBlockers(world, crisis, turn).length
      && declareWar(game, backer.id, crisis.host, { reason: 'demand', goal: goal?.id ?? null })) {
      removeTreaty(backer, 'CB', crisis.host);
      count(crisisState(world), 'harshWar');
    }
  }
  return true;
}

function settle(game, crisis, id, how, cache) {
  const world = game.world;
  const turn = turnOf(game);
  const host = world.nations[crisis.host];
  const backer = world.nations[crisis.backer];
  const stake = stakeOf(world, crisis, id);
  const result = applyResolution(game, crisis, id);
  if (!result.ok) {
    note(crisis, turn, `${RESOLUTIONS[id].name} could not be carried out.`);
    return false;
  }
  const give = RESOLUTIONS[id].give;
  backer.prestige = (backer.prestige ?? 0) + CRISIS.PRESTIGE * give;
  host.prestige = Math.max(0, (host.prestige ?? 0) - CRISIS.PRESTIGE * give);
  if (stake >= 0.02 && host.alive) {
    addTimedModifier(host, `crisis-loss-${crisis.id}`, 'Conceded in a crisis', 26,
      { stability: -COSTS.LOSS_STABILITY * Math.min(1, stake * 4) }, turn);
  }
  const rec = relation(world, host.id, backer.id);
  if (rec) rec.truceUntil = Math.max(rec.truceUntil ?? 0, turn + CRISIS.SETTLED_TRUCE);
  if (how === 'mediated' && crisis.mediator != null) {
    const mediator = world.nations[crisis.mediator];
    if (mediator?.alive) {
      mediator.prestige = (mediator.prestige ?? 0) + CRISIS.MEDIATOR_PRESTIGE;
      deed(world, host.id, mediator.id, 'mediated', turn);
      deed(world, backer.id, mediator.id, 'mediated', turn);
    }
  }
  close(game, crisis, how, id, { result });
  return true;
}

/** Krizi kapatır: geçmişe yazar, sayaçlar, haber ve oyuncunun kartı. */
function close(game, crisis, outcome, option, { result = null, reason = null, joined = null } = {}) {
  const world = game.world;
  const turn = turnOf(game);
  const st = crisisState(world);
  st.open = st.open.filter((c) => c.id !== crisis.id);
  // Ev sahibi kriz sonrası bir süre yeni krize açılmaz (aynı devlete art arda dava).
  st.cooldown[`host:${crisis.host}`] = turn + CRISIS.HOST_CALM;
  crisis.closed = true;
  crisis.closedAt = turn;
  crisis.outcome = { kind: outcome, option, reason, provinces: result?.provinces ?? 0, people: Math.round(result?.people ?? 0), dead: Math.round(result?.dead ?? 0), joined };
  delete crisis.showdownEnds;
  st.history.unshift(crisis);
  if (st.history.length > CRISIS.HISTORY) st.history.length = CRISIS.HISTORY;
  count(st, `outcome:${outcome}`);
  if (option) count(st, `option:${option}`);
  if (result?.provinces) count(st, 'provinces', result.provinces);
  if (result?.people) count(st, 'people', Math.round(result.people));
  if (result?.dead) count(st, 'dead', Math.round(result.dead));
  const text = outcomeText(world, crisis);
  note(crisis, turn, text);
  if (result?.provinces || outcome === 'war') {
    invalidateWarCosts(world);
    game.renderer?.invalidateCache?.();
    game.emit?.('provinces', null);
  }
  game.notifications?.dismissKeys?.([crisisNoticeKey(crisis.id)]);
  if (outcome !== 'fizzled') {
    noteDiplomacy(game, {
      tier: outcome === 'war' ? 2 : 1, title: text, actors: [crisis.backer, crisis.host],
      at: crisisTile(world, crisis), key: `crisis:${crisis.id}`,
    });
  }
  const player = playerOf(game);
  const involved = [crisis.host, crisis.backer, ...crisis.pro, ...crisis.con, crisis.mediator].includes(player);
  if (involved && player >= 0 && outcome !== 'war') {
    announce(game, world.nations[player], {
      kind: outcome === 'imposed' ? 'CRISIS' : 'DIPLOMACY', tier: TIER.MAJOR, key: `crisis-end-${crisis.id}`,
      tile: crisisTile(world, crisis), title: text,
      detail: outcomeDetail(world, crisis),
    });
  }
  game.emit?.('diplomacy');
}

export function outcomeText(world, crisis) {
  const host = nameOf(world, crisis.host);
  const backer = nameOf(world, crisis.backer);
  const people = peopleName(world, crisis.culture);
  const o = crisis.outcome ?? {};
  const name = o.option ? RESOLUTIONS[o.option]?.name : null;
  switch (o.kind) {
    case 'accepted': return `${host} yields to ${backer}: ${name}`;
    case 'compromise': return `${backer} and ${host} settle: ${name}`;
    case 'mediated': return `${nameOf(world, crisis.mediator)} brokers a settlement: ${name}`;
    case 'imposed': return o.option === 'erase'
      ? `${host} suppresses the nationhood of the ${people}`
      : `${host} expels the ${people}`;
    case 'backedDown': return `${backer} backs down; ${host} stood firm`;
    case 'war': return `The crisis over the ${people} ends in war: ${backer} against ${host}`;
    case 'overtaken': return `The crisis over the ${people} is lost in a wider war`;
    default: return `The crisis over the ${people} fades`;
  }
}

function outcomeDetail(world, crisis) {
  const o = crisis.outcome ?? {};
  const bits = [];
  if (o.provinces) bits.push(`${o.provinces} province${o.provinces === 1 ? '' : 's'} changed hands`);
  if (o.people) bits.push(`${Math.round(o.people / 1000)}k people moved`);
  if (o.dead) bits.push(`${Math.round(o.dead / 1000)}k did not survive`);
  if (o.kind === 'imposed') bits.push(`${nameOf(world, crisis.backer)} holds a free cause for war for a year`);
  if (o.kind === 'backedDown') bits.push(`prestige ±${CRISIS.PRESTIGE}`);
  return bits.join(' · ') || RESOLUTIONS[o.option]?.desc || '';
}

/* --------------------------------------------------------------------------
   OYUNCUNUN KAPILARI — ekran ve devir aynı fonksiyonları çağırır
   -------------------------------------------------------------------------- */

/** Oyuncunun krizdeki rolü. */
export function roleOf(crisis, id) {
  if (crisis.host === id) return 'host';
  if (crisis.backer === id) return 'backer';
  if (crisis.pro.includes(id)) return 'pro';
  if (crisis.con.includes(id)) return 'con';
  if (crisis.mediator === id) return 'mediator';
  return null;
}

/**
 * Sözün kapısı: krizde bu tarafa geçen ulus savaşta karşı lidere savaş açabilmeli.
 * Yokken savaşa dönen krizlerde 78 sözün 39'u tutulmadı (CRISIS1/3/4 × 25 yıl, 160×96;
 * ölçüldü): çullanma tavanı 3'ken tarafa 5 destekçi alınıyor, ateşkesi, tarafsızlığı ya
 * da garantisi olan da söz veriyordu. SG ve o anki saldırgan sayısı burada bakılmaz:
 * gerekçe krizden gelir, tavanı MAX_SUPPORTERS tutar.
 */
export function pledgeBlockers(world, crisis, id, side, turn = world.turn ?? 0) {
  const foe = side === 'pro' ? crisis.host : crisis.backer;
  if (hostile(world, id, foe)) return [];
  return warBlockers(world, id, foe, turn, side === 'pro' ? 'demand' : 'alliance')
    .filter((reason) => !/political power|already at war with them/i.test(reason));
}

export function sideBlockers(world, crisis, nation, side) {
  if (!nation?.alive) return ['No nation'];
  if (crisis.closed) return ['The crisis is over'];
  if (roleOf(crisis, nation.id)) return ['We are already part of this crisis'];
  if (crisis.stage === 'showdown') return ['It is too late to take sides'];
  const out = [];
  if ((nation.power ?? 0) < CRISIS.SUPPORT_COST) out.push(`Needs ${CRISIS.SUPPORT_COST} political power`);
  const lead = side === 'pro' ? crisis.backer : crisis.host;
  if (hostile(world, nation.id, lead)) out.push(`We are at war with ${nameOf(world, lead)}`);
  // Oyuncu dolu tarafa da girer: savaşta önce onun sözü işlenir (startWar).
  if (crisis[side].length > CRISIS.MAX_SUPPORTERS) out.push('That side is full');
  out.push(...pledgeBlockers(world, crisis, nation.id, side));
  return out;
}

export function joinCrisis(game, crisisId, side) {
  const world = game.world;
  const crisis = crisisById(world, crisisId);
  const me = world.nations[playerOf(game)];
  if (!crisis || sideBlockers(world, crisis, me, side).length) return false;
  me.power -= CRISIS.SUPPORT_COST;
  joinSide(game, crisis, me.id, side);
  game.emit?.('diplomacy');
  return true;
}

export function mediateBlockers(world, crisis, nation, option) {
  if (!nation?.alive) return ['No nation'];
  if (crisis.closed) return ['The crisis is over'];
  if (roleOf(crisis, nation.id) && roleOf(crisis, nation.id) !== 'mediator') return ['We are a party to it'];
  if (crisis.stage === 'showdown') return ['It is too late to mediate'];
  const out = [];
  if (crisis.mediator != null && crisis.mediator !== nation.id) out.push(`${nameOf(world, crisis.mediator)} already mediates`);
  if (crisis.mediator !== nation.id && (nation.power ?? 0) < CRISIS.MEDIATE_COST) out.push(`Needs ${CRISIS.MEDIATE_COST} political power`);
  if (option) out.push(...planOf(world, crisis, option).blockers);
  return out;
}

export function mediateCrisis(game, crisisId, option) {
  const world = game.world;
  const turn = turnOf(game);
  const crisis = crisisById(world, crisisId);
  const me = world.nations[playerOf(game)];
  if (!crisis || mediateBlockers(world, crisis, me, option).length) return false;
  if (crisis.mediator !== me.id) me.power -= CRISIS.MEDIATE_COST;
  crisis.mediator = me.id;
  crisis.mediation = option;
  note(crisis, turn, `${me.name} offers to mediate: ${RESOLUTIONS[option].name}.`);
  // Arabulucunun önerisi hemen tartılır (oyuncu taraf değil, iki YZ lider).
  const cache = new Map();
  if (!playerHands(game, crisis.host) && !playerHands(game, crisis.backer)
    && hostVerdict(world, crisis, option, cache).yes && backerVerdict(world, crisis, option, cache).yes) {
    settle(game, crisis, option, 'mediated', cache);
  }
  game.emit?.('diplomacy');
  return true;
}

/**
 * Ev sahibi oyuncunun cevabı: 'accept' (talep) · 'offer' (karşı öneri) ·
 * 'standFirm' · 'impose' (dağıtma ya da kimliğin silinmesi).
 */
export function hostRespond(game, crisisId, action, option = null) {
  const world = game.world;
  const turn = turnOf(game);
  const crisis = crisisById(world, crisisId);
  if (!crisis || crisis.closed || crisis.host !== playerOf(game)) return false;
  const cache = new Map();
  if (action === 'accept') return settle(game, crisis, crisis.demand, 'accepted', cache);
  if (action === 'offer') {
    if (!option || !countersOf(world, crisis).includes(option)) return false;
    crisis.offer = option;
    crisis.hostStand = false;
    note(crisis, turn, `${nameOf(world, crisis.host)} offers: ${RESOLUTIONS[option].name}.`);
    if (!playerHands(game, crisis.backer) && backerVerdict(world, crisis, option, cache).yes) {
      return settle(game, crisis, option, 'compromise', cache);
    }
    game.emit?.('diplomacy');
    return true;
  }
  if (action === 'standFirm') {
    crisis.hostStand = true;
    note(crisis, turn, `${nameOf(world, crisis.host)} will concede nothing.`);
    game.emit?.('diplomacy');
    return true;
  }
  if (action === 'impose') {
    if (!RESOLUTIONS[option]?.harsh || planOf(world, crisis, option).blockers.length) return false;
    return impose(game, crisis, option, cache);
  }
  if (action === 'acceptMediation') {
    if (!crisis.mediation) return false;
    if (!playerHands(game, crisis.backer) && !backerVerdict(world, crisis, crisis.mediation, cache).yes) {
      crisis.offer = crisis.mediation;
      note(crisis, turn, `${nameOf(world, crisis.host)} accepts the mediator's proposal; ${nameOf(world, crisis.backer)} does not.`);
      game.emit?.('diplomacy');
      return true;
    }
    return settle(game, crisis, crisis.mediation, 'mediated', cache);
  }
  return false;
}

/**
 * Davacı oyuncunun kararı: 'demand' (merdivenden talep) · 'acceptOffer' ·
 * 'acceptMediation' · 'backDown' · 'war'.
 */
export function backerRespond(game, crisisId, action, option = null) {
  const world = game.world;
  const turn = turnOf(game);
  const crisis = crisisById(world, crisisId);
  if (!crisis || crisis.closed || crisis.backer !== playerOf(game)) return false;
  const cache = new Map();
  if (action === 'demand') {
    if (!ladderOf(world, crisis).includes(option) || crisis.stage === 'showdown') return false;
    if (option === crisis.demand) return true;
    crisis.demand = option;
    note(crisis, turn, `${nameOf(world, crisis.backer)} now demands: ${RESOLUTIONS[option].name}.`);
    // Ev sahibi YZ yeni talebi hemen tartar.
    if (!playerHands(game, crisis.host) && hostVerdict(world, crisis, option, cache).yes) {
      return settle(game, crisis, option, 'accepted', cache);
    }
    game.emit?.('diplomacy');
    return true;
  }
  if (action === 'acceptOffer') {
    if (!crisis.offer || planOf(world, crisis, crisis.offer).blockers.length) return false;
    return settle(game, crisis, crisis.offer, 'compromise', cache);
  }
  if (action === 'acceptMediation') {
    if (!crisis.mediation) return false;
    if (!playerHands(game, crisis.host) && !hostVerdict(world, crisis, crisis.mediation, cache).yes) return false;
    return settle(game, crisis, crisis.mediation, 'mediated', cache);
  }
  if (action === 'backDown') {
    backDown(game, crisis, 'player');
    return true;
  }
  if (action === 'war') {
    if (crisisWarBlockers(world, crisis, turn).length) return false;
    if (!startWar(game, crisis)) return false;
    return true;
  }
  return false;
}

export { CRISIS_KINDS };
