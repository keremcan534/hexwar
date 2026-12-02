// GİZLİ İŞLER — muhalefete destek ve soydaş propagandası (TASARIM §21).
//
// İkisi de sponsorun listesinde bir kayıttır (`FUNDING`, `PROPAGANDA`):
// hedef onları görmez, yalnız etkisini yaşar. Etki mevcut okuyuculara yazılır:
// parti parası `politics.supportTargets`in ham desteğine (relations.foreignFunding),
// propaganda hareketin haftalık büyümesine (movements.js) ve krizin kıvılcımına
// (crises.js). Bedel haftalık SG (relations.diplomaticUpkeep) ve İFŞA riskidir:
// çeyrekte bir, oyunun zarı değil kendi akışıyla (`seed-intrigue-hafta`), iş
// yoksa hiç zar çekilmez. İfşa hedefin defterine −40, şöhret ve iki yıl kilit.
//
// Katman: game — DOM yok. Kollar (`DIP_AI.funding`, `.propaganda`) yalnız YZ'yi
// açar; oyuncunun işi her zaman işler.

import { makeRng } from '../core/rng.js';
import { hostile, nationStrength } from './diplomacy.js';
import { PARTIES, PARTY_IDS } from './politics.js';
import { addInfamy } from './infamy.js';
import { isAccepted } from './culture.js';
import { TIER, announce } from './chronicle.js';
import { calendarYear } from './calendar.js';
import {
  covertLockOf, covertOpOf, covertOpsOf, deed, hostileWithAnyone, minorityPledge, noteDiplomacy, regardOf,
  removeTreaty,
} from './relations.js';
import { DIP_AI, FUNDING, PROPAGANDA, QUARTER, STATECRAFT_OFFSET } from './dipDefs.js';

const turnOf = (game) => game.turns?.turn ?? game.world.turn ?? 0;
const playerOf = (game) => game.turns?.playerNation ?? -1;
const nameOf = (world, id) => world.nations[id]?.name ?? '?';
const partyName = (id) => PARTIES[id]?.name ?? id;

function tellPlayer(game, nationId, spec) {
  if (nationId !== playerOf(game)) return;
  const nation = game.world.nations[nationId];
  if (nation) announce(game, nation, spec);
}

const opsOfType = (nation, type) => covertOpsOf(nation).filter((t) => t.type === type);

// -------------------------------------------------- MUHALEFETE DESTEK ---

/**
 * Hangi parti beslenir: bizim iktidar partimiz orada yönetmiyorsa o ("kardeş
 * parti"), yönetiyorsa iktidar dışındaki en güçlü parti. Oyuncuya seçim
 * listesi açılmaz (tek tık, tek cümle).
 */
export function fundingParty(sponsor, target) {
  const ours = sponsor?.politics?.ruling;
  const theirs = target?.politics?.ruling;
  if (ours && PARTIES[ours] && ours !== theirs) return ours;
  const support = target?.politics?.support ?? {};
  let best = null;
  for (const id of PARTY_IDS) {
    if (id === theirs) continue;
    if (!best || (support[id] ?? 0) > (support[best] ?? 0)) best = id;
  }
  return best;
}

export function fundingBlockers(world, me, target, turn = world.turn ?? 0) {
  if (!me?.alive || !target?.alive || me.id === target.id) return ['No such nation'];
  if (covertOpOf(me, target.id, 'FUNDING')) return ['Our money already flows there'];
  const out = [];
  const lock = covertLockOf(me, target.id, turn);
  if (lock) out.push(`Our last agents there were exposed: no new work until ${calendarYear(lock.until)}`);
  if (opsOfType(me, 'FUNDING').length >= FUNDING.MAX) out.push(`Our agents already fund a party in ${nameOf(world, opsOfType(me, 'FUNDING')[0].partner)}`);
  if (!fundingParty(me, target)) out.push('No party there to fund');
  if ((me.power ?? 0) < 10) out.push(`Needs political power to pay agents (${FUNDING.UPKEEP} a week)`);
  return out;
}

/** Bir partiyi besle: haftada 0.25 SG; ifşa riski çeyrekte %10. */
export function startFunding(game, me, targetId) {
  const world = game.world;
  const turn = turnOf(game);
  const target = world.nations[targetId];
  const blockers = fundingBlockers(world, me, target, turn);
  if (blockers.length) return { ok: false, reason: blockers[0] };
  const party = fundingParty(me, target);
  (me.treaties ??= []).push({ type: 'FUNDING', partner: targetId, party, since: turn });
  tellPlayer(game, me.id, {
    kind: 'POLITICS', tier: TIER.IMPORTANT, key: `covert:${targetId}`,
    title: `Our money flows to the ${partyName(party)} of ${target.name}`,
    detail: `Their support target rises by ${FUNDING.PULL} points. ${FUNDING.UPKEEP} political power a week; each quarter there is a ${Math.round(FUNDING.EXPOSE * 100)}% chance it is exposed (relations −40, infamy +${FUNDING.INFAMY}).`,
  });
  game.emit?.('diplomacy');
  return { ok: true };
}

export function stopCovert(game, me, targetId, type) {
  if (!covertOpOf(me, targetId, type)) return false;
  removeTreaty(me, type, targetId);
  game.emit?.('diplomacy');
  return true;
}

// ---------------------------------------------- SOYDAŞ PROPAGANDASI ---

/** Hedefte kışkırtılabilecek halkımız: ana halkımız, onların tebaası (kabul edilmemiş). */
export function propagandaPeople(world, me, target) {
  const c = me?.culture;
  if (c == null || c < 0 || !target || target.culture === c || isAccepted(target, c)) return null;
  let present = false;
  for (const province of world.provinces ?? []) {
    if (province.owner !== target.id || !province.econ) continue;
    if (province.culture === c || (province.cultures ?? []).some((r) => r.id === c && r.share >= 0.2)) {
      present = true;
      break;
    }
  }
  return present ? c : null;
}

export function propagandaBlockers(world, me, target, turn = world.turn ?? 0) {
  if (!me?.alive || !target?.alive || me.id === target.id) return ['No such nation'];
  if (covertOpOf(me, target.id, 'PROPAGANDA')) return ['Our agitators are already at work there'];
  const out = [];
  const people = propagandaPeople(world, me, target);
  if (people == null) out.push('None of our people live there as an unaccepted minority');
  else if (minorityPledge(world, target.id, people, turn)) out.push('A minority treaty protects them: we pledged not to stir them');
  const lock = covertLockOf(me, target.id, turn);
  if (lock) out.push(`Our last agents there were exposed: no new work until ${calendarYear(lock.until)}`);
  if (opsOfType(me, 'PROPAGANDA').length >= PROPAGANDA.MAX) out.push(`Our agitators already work in ${nameOf(world, opsOfType(me, 'PROPAGANDA')[0].partner)}`);
  if ((me.power ?? 0) < 10) out.push(`Needs political power to pay agitators (${PROPAGANDA.UPKEEP} a week)`);
  return out;
}

/** Halkımızı kışkırt: hareketleri ×1.5 büyür, kıvılcıma +10; çeyrekte şöhret ve ifşa riski. */
export function startPropaganda(game, me, targetId) {
  const world = game.world;
  const turn = turnOf(game);
  const target = world.nations[targetId];
  const blockers = propagandaBlockers(world, me, target, turn);
  if (blockers.length) return { ok: false, reason: blockers[0] };
  const culture = propagandaPeople(world, me, target);
  (me.treaties ??= []).push({ type: 'PROPAGANDA', partner: targetId, culture, since: turn });
  tellPlayer(game, me.id, {
    kind: 'POLITICS', tier: TIER.IMPORTANT, key: `covert:${targetId}`,
    title: `Our agitators stir our people in ${target.name}`,
    detail: `Their movement grows ${PROPAGANDA.GROWTH}× as fast and the world takes note of their cause. ${PROPAGANDA.UPKEEP} political power a week, +${PROPAGANDA.INFAMY} infamy a quarter, and a ${Math.round(PROPAGANDA.EXPOSE * 100)}% chance each quarter of exposure.`,
  });
  game.emit?.('diplomacy');
  return { ok: true };
}

// ---------------------------------------------------------------- İFŞA ---

function expose(game, sponsor, op, turn) {
  const world = game.world;
  const target = world.nations[op.partner];
  removeTreaty(sponsor, op.type, op.partner);
  (sponsor.treaties ??= []).push({ type: 'LOCK', partner: op.partner, op: op.type, until: turn + (op.type === 'FUNDING' ? FUNDING.LOCK : PROPAGANDA.LOCK) });
  const funding = op.type === 'FUNDING';
  deed(world, op.partner, sponsor.id, funding ? 'meddled' : 'stirred_kin', turn);
  addInfamy(sponsor, funding ? FUNDING.INFAMY : PROPAGANDA.INFAMY * 4);
  const what = funding ? `funding the ${partyName(op.party)}` : `stirring up ${world.cultures?.[op.culture]?.name ?? 'their kin'}`;
  noteDiplomacy(game, {
    tier: 1, title: `${sponsor.name}'s agents exposed in ${target?.name ?? '?'}`,
    detail: `Caught ${what}.`, actors: [sponsor.id, op.partner], key: `covert:${sponsor.id}:${op.partner}`,
  });
  tellPlayer(game, sponsor.id, {
    kind: 'DIPLOMACY', tier: TIER.MAJOR, key: `covert:${op.partner}`,
    title: `Our agents in ${target?.name ?? '?'} are exposed`,
    detail: `They were caught ${what}. ${target?.name ?? 'They'} will not forget (relations −40); no new work there until ${calendarYear(turn + FUNDING.LOCK)}.`,
  });
  tellPlayer(game, op.partner, {
    kind: 'DIPLOMACY', tier: TIER.MAJOR, key: `covert:${sponsor.id}`,
    title: `${sponsor.name}'s agents exposed`,
    detail: `Our police caught them ${what}. Relations −40.`,
  });
}

/** Çeyrekte bir: her iş için kendi akışından tek çekiliş (iş yoksa hiç çekilmez). */
function exposures(game, turn) {
  const world = game.world;
  let rng = null;
  for (const sponsor of world.nations) {
    if (!sponsor.alive || !sponsor.treaties?.length) continue;
    for (const op of [...covertOpsOf(sponsor)]) {
      if (!world.nations[op.partner]?.alive) { removeTreaty(sponsor, op.type, op.partner); continue; }
      rng ??= makeRng(`${world.seed}-intrigue-${turn}`);
      const chance = op.type === 'FUNDING' ? FUNDING.EXPOSE : PROPAGANDA.EXPOSE;
      if (rng() < chance) expose(game, sponsor, op, turn);
      else if (op.type === 'PROPAGANDA') addInfamy(sponsor, PROPAGANDA.INFAMY);
    }
  }
}

// ------------------------------------------------------------- YZ ADIMI ---

/**
 * İdeolojik YZ (Sosyalist ya da Milliyetçi kabine) komşusundaki kardeş partiyi
 * besler: o parti orada iktidarda değil ve tabanı var. Parti iktidara gelince
 * (başarı) ya da SG azalınca keser.
 */
function aiFunding(game, turn) {
  const world = game.world;
  const player = playerOf(game);
  const contacts = world.contacts;
  if (!contacts) return;
  for (const nation of world.nations) {
    if (!nation.alive || nation.id === player) continue;
    for (const op of opsOfType(nation, 'FUNDING')) {
      const target = world.nations[op.partner];
      if (!target?.alive || target.politics?.ruling === op.party || (nation.power ?? 0) < 30) {
        removeTreaty(nation, 'FUNDING', op.partner);
      }
    }
    const creed = nation.politics?.ruling;
    if (creed !== 'socialist' && creed !== 'nationalist') continue;
    if ((nation.power ?? 0) < FUNDING.AI_MIN_POWER || hostileWithAnyone(world, nation.id)) continue;
    if (opsOfType(nation, 'FUNDING').length >= FUNDING.MAX) continue;
    let best = null;
    let bestScore = -Infinity;
    for (const other of world.nations) {
      if (!other.alive || other.id === nation.id || !contacts[nation.id]?.[other.id]) continue;
      if (other.politics?.ruling === creed || hostile(world, nation.id, other.id)) continue;
      const base = other.politics?.support?.[creed] ?? 0;
      if (base < FUNDING.AI_MIN_SUPPORT) continue;
      if (fundingBlockers(world, nation, other, turn).length) continue;
      const score = base + (other.id === nation.rivalId ? 20 : 0) - regardOf(world, nation.id, other.id, turn) / 5;
      if (score > bestScore || (score === bestScore && best && other.id < best.id)) {
        bestScore = score;
        best = other;
      }
    }
    if (best) startFunding(game, nation, best.id);
  }
}

/**
 * Milliyetçi soydaş devlet, kendinden güçlü olmayan komşudaki kabul edilmemiş
 * halkını kışkırtır (Südet partisi). Halk kabul edilince ya da SG azalınca keser.
 */
function aiPropaganda(game, turn) {
  const world = game.world;
  const player = playerOf(game);
  const contacts = world.contacts;
  if (!contacts) return;
  for (const nation of world.nations) {
    if (!nation.alive || nation.id === player) continue;
    for (const op of opsOfType(nation, 'PROPAGANDA')) {
      const target = world.nations[op.partner];
      if (!target?.alive || isAccepted(target, op.culture) || (nation.power ?? 0) < 30
        || minorityPledge(world, op.partner, op.culture, turn)) {
        removeTreaty(nation, 'PROPAGANDA', op.partner);
      }
    }
    if (nation.politics?.ruling !== 'nationalist') continue;
    if ((nation.power ?? 0) < PROPAGANDA.AI_MIN_POWER || hostileWithAnyone(world, nation.id)) continue;
    if (opsOfType(nation, 'PROPAGANDA').length >= PROPAGANDA.MAX) continue;
    const mine = nationStrength(world, nation);
    let best = null;
    let bestScore = -Infinity;
    for (const other of world.nations) {
      if (!other.alive || other.id === nation.id || !contacts[nation.id]?.[other.id]) continue;
      if (hostile(world, nation.id, other.id)) continue;
      if (nationStrength(world, other) > mine * 1.5) continue;
      if (propagandaBlockers(world, nation, other, turn).length) continue;
      const progress = other.movements?.[nation.culture]?.progress ?? 0;
      const score = progress - regardOf(world, nation.id, other.id, turn) / 5;
      if (score > bestScore || (score === bestScore && best && other.id < best.id)) {
        bestScore = score;
        best = other;
      }
    }
    if (best) startPropaganda(game, nation, best.id);
  }
}

/** Haftalık giriş (statecraft.runStatecraft): çeyrekte ifşa ve YZ. */
export function runIntrigue(game) {
  const turn = turnOf(game);
  if (turn % QUARTER !== STATECRAFT_OFFSET) return;
  exposures(game, turn);
  if (DIP_AI.funding) aiFunding(game, turn);
  if (DIP_AI.propaganda) aiPropaganda(game, turn);
}

// ------------------------------------------------------------- GÖRÜNÜM ---

/** Dosyanın gizli iş kutuları (DOM yok). */
export function intrigueView(world, me, target, turn = world.turn ?? 0) {
  const funding = covertOpOf(me, target.id, 'FUNDING');
  const propaganda = covertOpOf(me, target.id, 'PROPAGANDA');
  const party = funding?.party ?? fundingParty(me, target);
  const people = propaganda?.culture ?? propagandaPeople(world, me, target);
  return {
    funding: {
      active: Boolean(funding),
      party, partyName: party ? partyName(party) : null,
      support: party ? (target.politics?.support?.[party] ?? 0) : 0,
      ruling: target.politics?.ruling ?? null,
      blockers: funding ? [] : fundingBlockers(world, me, target, turn),
    },
    propaganda: {
      active: Boolean(propaganda),
      people, peopleName: people != null ? world.cultures?.[people]?.name ?? null : null,
      progress: people != null ? (target.movements?.[people]?.progress ?? 0) : 0,
      blockers: propaganda ? [] : propagandaBlockers(world, me, target, turn),
    },
    exposeChance: FUNDING.EXPOSE,
  };
}
