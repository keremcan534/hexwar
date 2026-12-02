// HALK ANTLAŞMALARI — azınlık antlaşması ve barışta nüfus mübadelesi (TASARIM §21).
//
// AZINLIK ANTLAŞMASI (1919-20 azınlık antlaşmaları): ev sahibi ile soydaş
// devlet arasında TEK halk için. Ev sahibi o halka sert araç kullanmaz
// (culturePolicy kapıları: sürgün, toplama, zorla asimilasyon, ceza state'i;
// imzada süren sert ölçü kalkar), soydaş onun davasını açmaz (crises.pickBacker)
// ve kıvılcım yarıya iner; halkın hareketi yavaş büyür (movements.js). Ev
// sahibi bozarsa soydaşa −40 ve bir yıllık savaş gerekçesi.
//
// NÜFUS MÜBADELESİ (Lozan 1923): krizin 'exchange' çözümünün aynısı, kriz
// olmadan (crises.exchangePeoples). İki komşu birbirindeki halklarını değişir.
//
// Katman: game — DOM yok, oyunun zarı çekilmez. Kollar (`DIP_AI.minority`,
// `.exchange`) yalnız YZ'yi açar.

import { nationStrength } from './diplomacy.js';
import { exchangePeoples, peopleShare } from './crises.js';
import { neighboursOf } from './accords.js';
import { nationalitiesStance } from './movements.js';
import { isAccepted } from './culture.js';
import { forcedAssimilation, setCampIntake, setForcedAssimilation } from './culturePolicy.js';
import { addTimedModifier } from './modifiers.js';
import { formatPopulation } from './economy.js';
import { TIER, announce } from './chronicle.js';
import { calendarYear } from './calendar.js';
import { noteDelegated } from './delegation.js';
import { dismissFor } from './pacts.js';
import {
  deed, dropPending, hostilePair, minorityPactsOf, minorityPledge, noteDiplomacy, overlordIdOf, proposalGate,
  pushProposal, regardOf, registerDeskHandler,
} from './relations.js';
import { DIP_AI, EXCHANGE, MINORITY, QUARTER, READ, STATECRAFT_OFFSET } from './dipDefs.js';

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const turnOf = (game) => game.turns?.turn ?? game.world.turn ?? 0;
const playerOf = (game) => game.turns?.playerNation ?? -1;
const nameOf = (world, id) => world.nations[id]?.name ?? '?';
const cultureName = (world, id) => world.cultures?.[id]?.name ?? 'that people';
const signed = (v, digits = 1) => {
  const r = Number(v.toFixed(digits));
  return `${r >= 0 ? '+' : '−'}${Math.abs(r).toFixed(digits)}`;
};
const progressOf = (host, cultureId) => host?.movements?.[cultureId]?.progress ?? 0;

function tellPlayer(game, nationId, spec) {
  if (nationId !== playerOf(game)) return;
  const nation = game.world.nations[nationId];
  if (nation) announce(game, nation, spec);
}

function verdictOf(parts, threshold) {
  let sum = 0;
  for (const part of parts) sum += part.value;
  return { accept: sum >= threshold, sum, threshold, parts };
}

function refusal(nation, verdict) {
  const worst = [...verdict.parts].sort((x, y) => x.value - y.value)[0];
  return `${nation.name} declines${worst && worst.value < 0 ? `: ${worst.label} ${signed(worst.value)}` : ` (${verdict.sum.toFixed(1)} of ${verdict.threshold})`}`;
}

/** Ev sahibi o halka şimdi sert davranıyor mu (zorla asimilasyon ya da kamp sevkiyatı)? */
function persecutes(host, cultureId) {
  return forcedAssimilation(host, cultureId) || (host.policies?.intake ?? []).includes(cultureId);
}

// -------------------------------------------------- AZINLIK ANTLAŞMASI ---

/**
 * `me` ile `target` arasında mümkün azınlık antlaşmaları: biz soydaşsak
 * onlardaki halkımız, biz ev sahibiysek bizdeki onların halkı. Kabul
 * edilmemiş ve ülkenin en az %1'i olmalı.
 */
export function minorityOptions(world, me, target) {
  const out = [];
  if (!me?.alive || !target?.alive || me.id === target.id || me.culture === target.culture) return out;
  for (const [host, kin] of [[target, me], [me, target]]) {
    const c = kin.culture;
    if (c == null || c < 0 || isAccepted(host, c)) continue;
    if (peopleShare(world, host, c) < 0.01) continue;
    out.push({ host, kin, culture: c, role: host.id === me.id ? 'host' : 'kin' });
  }
  return out;
}

export function minorityPactOf(world, host, kinId, cultureId, turn = world.turn ?? 0) {
  const pledge = minorityPledge(world, host.id, cultureId, turn);
  return pledge && pledge.partner === kinId ? pledge : null;
}

export function minorityBlockers(world, proposer, { host, kin, culture }, turn = world.turn ?? 0) {
  if (!host?.alive || !kin?.alive || host.id === kin.id) return ['No such nation'];
  const out = [];
  if (hostilePair(world, host.id, kin.id)) out.push('We are at war or under ultimatum');
  if (minorityPledge(world, host.id, culture, turn)) out.push('A minority treaty already protects them');
  if (isAccepted(host, culture)) out.push('They are already citizens there');
  for (const n of [host, kin]) {
    const lord = overlordIdOf(world, n.id, turn);
    const other = n === host ? kin : host;
    if (lord >= 0 && lord !== other.id) out.push(`${n.id === proposer.id ? 'Our' : 'Their'} foreign policy belongs to ${nameOf(world, lord)}`);
  }
  if (minorityPactsOf(host, turn).length >= MINORITY.MAX || minorityPactsOf(kin, turn).length >= MINORITY.MAX) {
    out.push(`A state holds at most ${MINORITY.MAX} minority treaties`);
  }
  if ((proposer.power ?? 0) < MINORITY.COST) out.push(`Needs ${MINORITY.COST} political power`);
  return out;
}

/** `ev` gözünden antlaşma (ev sahibi ya da soydaş). Kabul ≥ 1. */
export function minorityVerdict(world, ev, { host, kin, culture }, turn = world.turn ?? 0) {
  const parts = [];
  const push = (label, value) => { if (Math.abs(value) >= 0.005) parts.push({ label, value }); };
  const progress = progressOf(host, culture);
  const stance = nationalitiesStance(host);
  if (ev.id === host.id) {
    // Ev sahibi huzursuz halkın krizinden korkar (zayıf soydaşın da bir büyük güç
    // hamisi olabilir, §19): huzursuzluk ağır basar, soydaşın zayıflığı az.
    const ratio = nationStrength(world, kin) / Math.max(1, nationStrength(world, host));
    push('Their strength', clamp(Math.log2(Math.max(1e-6, ratio)), -0.5, 1.5));
    push('A restless people', clamp(progress / 25, 0, 2.5));
    push('Relations', regardOf(world, host.id, kin.id, turn) / READ.NAP_DIV);
    if (stance === 'repress') push('Our hard line', -1.5);
    else if (stance === 'accommodate') push('Our open hand', 0.5);
    if (host.politics?.ruling === 'nationalist') push('Our nationalists govern', -0.5);
    if (persecutes(host, culture)) push('We must end our measures', -1);
  } else {
    // Soydaş: halkını korumak ister, davasını bırakmak ister değil.
    push('Protection for our people', 0.5);
    if (stance === 'repress' || persecutes(host, culture)) push('They mistreat our people', 1);
    else if (stance === 'accommodate') push('They already treat them well', -0.5);
    push('Relations', regardOf(world, kin.id, host.id, turn) / READ.NAP_DIV);
    push('We would drop their cause', -clamp(progress / 100, 0, 1));
    const ratio = nationStrength(world, host) / Math.max(1, nationStrength(world, kin));
    push('Their strength', clamp(Math.log2(Math.max(1e-6, ratio)), -1, 1.5));
    if (kin.politics?.ruling === 'nationalist') push('Our nationalists govern', -1);
  }
  return verdictOf(parts, MINORITY.VERDICT);
}

function signMinority(game, proposer, { host, kin, culture }, turn) {
  const world = game.world;
  proposer.power -= MINORITY.COST;
  const until = turn + MINORITY.WEEKS;
  (host.treaties ??= []).push({ type: 'MINORITY', partner: kin.id, culture, role: 'host', since: turn, until });
  (kin.treaties ??= []).push({ type: 'MINORITY', partner: host.id, culture, role: 'kin', since: turn, until });
  // Söz imzada başlar: süren sert ölçü kalkar.
  setForcedAssimilation(world, host, culture, false);
  setCampIntake(world, host, culture, false);
  deed(world, host.id, kin.id, 'minority_pact', turn);
  deed(world, kin.id, host.id, 'minority_pact', turn);
  const people = cultureName(world, culture);
  noteDiplomacy(game, {
    tier: 1, title: `${host.name} and ${kin.name} sign a minority treaty for the ${people}`,
    detail: `${host.name} protects them; ${kin.name} will not champion their cause until ${calendarYear(until)}.`,
    actors: [host.id, kin.id], key: `minority:${host.id}:${culture}`,
  });
  tellPlayer(game, host.id, {
    kind: 'DIPLOMACY', tier: TIER.MAJOR, key: `minority:${kin.id}`,
    title: `Minority treaty with ${kin.name}`,
    detail: `No expulsion, confinement or forced assimilation of the ${people}; in return ${kin.name} will not open a crisis over them, and their movement grows more slowly. Until ${calendarYear(until)}.`,
  });
  tellPlayer(game, kin.id, {
    kind: 'DIPLOMACY', tier: TIER.MAJOR, key: `minority:${host.id}`,
    title: `Minority treaty with ${host.name}`,
    detail: `${host.name} pledges to protect our people; we pledge not to champion their cause. If they break it, we hold a cause for war.`,
  });
  game.emit?.('diplomacy');
}

/** Oyuncunun ya da YZ'nin önerisi: karşı tarafın hükmü ≥ 1 ise imzalanır. */
export function proposeMinorityPact(game, me, targetId, culture) {
  const world = game.world;
  const turn = turnOf(game);
  const target = world.nations[targetId];
  const option = minorityOptions(world, me, target).find((o) => o.culture === culture);
  if (!option) return { ok: false, reason: 'No people to protect between us' };
  const blockers = minorityBlockers(world, me, option, turn);
  if (blockers.length) return { ok: false, reason: blockers[0] };
  const verdict = minorityVerdict(world, target, option, turn);
  if (!verdict.accept) return { ok: false, reason: refusal(target, verdict) };
  signMinority(game, me, option, turn);
  return { ok: true };
}

function dropMinority(world, host, kinId, culture) {
  const kin = world.nations[kinId];
  const match = (t, partner) => t.type === 'MINORITY' && t.partner === partner && t.culture === culture;
  host.treaties = (host.treaties ?? []).filter((t) => !match(t, kinId));
  if (kin) kin.treaties = (kin.treaties ?? []).filter((t) => !match(t, host.id));
}

/**
 * Antlaşmayı bırak. Ev sahibi bozarsa bu bir söz bozmadır: soydaşa −40 ve bir
 * yıllık savaş gerekçesi (halkın yaşadığı bir il). Soydaş bırakırsa −15.
 */
export function renounceMinorityPact(game, me, otherId, culture) {
  const world = game.world;
  const turn = turnOf(game);
  const other = world.nations[otherId];
  const host = (me.treaties ?? []).find((t) => t.type === 'MINORITY' && t.partner === otherId && t.culture === culture);
  if (!host) return false;
  const iAmHost = host.role === 'host';
  const hostNation = iAmHost ? me : other;
  dropMinority(world, hostNation, iAmHost ? otherId : me.id, culture);
  if (iAmHost && other?.alive) {
    deed(world, otherId, me.id, 'broke_pledge', turn);
    const province = (world.provinces ?? []).find((p) => p.owner === me.id && p.econ && p.culture === culture);
    other.treaties = (other.treaties ?? []).filter((t) => !(t.type === 'CB' && t.partner === me.id));
    other.treaties.push({ type: 'CB', partner: me.id, since: turn, expires: turn + MINORITY.CB_WEEKS, province: province?.id ?? null });
    noteDiplomacy(game, {
      tier: 2, title: `${me.name} renounces its minority treaty with ${other.name}`,
      actors: [me.id, otherId], key: `minority:${me.id}:${culture}`,
    });
    tellPlayer(game, otherId, {
      kind: 'DIPLOMACY', tier: TIER.MAJOR, key: `minority:${me.id}`,
      title: `${me.name} breaks its pledge to our people`,
      detail: `Relations −40; we hold a cause for war against them for ${MINORITY.CB_WEEKS} weeks.`,
    });
    tellPlayer(game, me.id, {
      kind: 'DIPLOMACY', tier: TIER.MAJOR, key: `minority:${otherId}`,
      title: `We renounce the minority treaty with ${other.name}`,
      detail: `${other.name} −40, and they hold a cause for war against us for ${MINORITY.CB_WEEKS} weeks.`,
    });
  } else if (other?.alive) {
    deed(world, otherId, me.id, 'denounced', turn);
  }
  game.emit?.('diplomacy');
  return true;
}

// --------------------------------------------------- NÜFUS MÜBADELESİ ---

export function exchangeBlockers(world, me, other, turn = world.turn ?? 0) {
  if (!me?.alive || !other?.alive || me.id === other.id) return ['No such nation'];
  if (me.culture === other.culture) return ['We are one people'];
  const out = [];
  if (!neighboursOf(world)[me.id]?.[other.id]) out.push('Only neighbours exchange populations');
  if (hostilePair(world, me.id, other.id)) out.push('We are at war or under ultimatum');
  if (peopleShare(world, me, other.culture) < EXCHANGE.MIN_SHARE) out.push(`Too few ${cultureName(world, other.culture)} live among us`);
  if (peopleShare(world, other, me.culture) < EXCHANGE.MIN_SHARE) out.push(`Too few of our people live among them`);
  for (const n of [me, other]) {
    const lord = overlordIdOf(world, n.id, turn);
    const x = n === me ? other : me;
    if (lord >= 0 && lord !== x.id) out.push(`${n === me ? 'Our' : 'Their'} foreign policy belongs to ${nameOf(world, lord)}`);
  }
  if ((me.power ?? 0) < EXCHANGE.COST) out.push(`Needs ${EXCHANGE.COST} political power`);
  return out;
}

/** `ev` gözünden `other` ile mübadele: huzursuz azınlık gider, kendi halkı gelir, işçi kaybı. */
export function exchangeVerdict(world, ev, other, turn = world.turn ?? 0) {
  const parts = [];
  const push = (label, value) => { if (Math.abs(value) >= 0.005) parts.push({ label, value }); };
  push('A restless minority leaves', clamp(progressOf(ev, other.culture) / 50, 0, 2));
  push('Our people come home', clamp(peopleShare(world, other, ev.culture) * 20, 0, 1.5));
  push('We lose workers', -clamp(peopleShare(world, ev, other.culture) * 8, 0, 2));
  push('Relations', regardOf(world, ev.id, other.id, turn) / READ.NAP_DIV);
  const stance = nationalitiesStance(ev);
  if (stance === 'repress') push('Our hard line', 0.5);
  else if (stance === 'accommodate') push('Our open hand', -0.5);
  return verdictOf(parts, EXCHANGE.VERDICT);
}

function runExchange(game, a, b, payer, turn) {
  const world = game.world;
  payer.power -= EXCHANGE.COST;
  const moved = exchangePeoples(game, a, b, EXCHANGE.LOSS);
  for (const nation of [a, b]) {
    addTimedModifier(nation, `exchange-${a.id}-${b.id}`, 'Population exchange', EXCHANGE.WEEKS, { stability: -EXCHANGE.STABILITY }, turn);
  }
  deed(world, a.id, b.id, 'exchanged', turn);
  deed(world, b.id, a.id, 'exchanged', turn);
  noteDiplomacy(game, {
    tier: 2, title: `${a.name} and ${b.name} exchange populations`,
    detail: `${formatPopulation(moved.people)} people move; ${formatPopulation(moved.dead)} die on the road.`,
    actors: [a.id, b.id], key: `exchange:${Math.min(a.id, b.id)}:${Math.max(a.id, b.id)}`,
  });
  for (const [me, other, came, left] of [[a, b, moved.back, moved.out], [b, a, moved.out, moved.back]]) {
    tellPlayer(game, me.id, {
      kind: 'DIPLOMACY', tier: TIER.MAJOR, key: `exchange:${other.id}`,
      title: `Population exchange with ${other.name}`,
      detail: `${formatPopulation(left)} ${cultureName(world, other.culture)} leave for ${other.name}; ${formatPopulation(came)} of our people come home. Stability −${Math.round(EXCHANGE.STABILITY * 100)} for a year.`,
    });
  }
  game.renderer?.invalidateCache?.();
  game.emit?.('provinces', null);
  game.emit?.('diplomacy');
  return moved;
}

export function proposeExchange(game, me, otherId) {
  const world = game.world;
  const turn = turnOf(game);
  const other = world.nations[otherId];
  const blockers = exchangeBlockers(world, me, other, turn);
  if (blockers.length) return { ok: false, reason: blockers[0] };
  const verdict = exchangeVerdict(world, other, me, turn);
  if (!verdict.accept) return { ok: false, reason: refusal(other, verdict) };
  runExchange(game, me, other, me, turn);
  return { ok: true };
}

// ------------------------------------------------------------ HAFTALIK ---

/** Savaş, kabul ya da ölüm antlaşmayı düşürür (sessiz: söz bozan yok). */
function lapseMinority(world, turn) {
  for (const nation of world.nations) {
    if (!nation.treaties?.length) continue;
    for (const t of [...nation.treaties]) {
      if (t.type !== 'MINORITY' || t.role !== 'host') continue;
      const kin = world.nations[t.partner];
      if (!nation.alive || !kin?.alive || hostilePair(world, nation.id, t.partner) || isAccepted(nation, t.culture)
        || (t.until ?? Infinity) <= turn) {
        dropMinority(world, nation, t.partner, t.culture);
      }
    }
  }
}

/**
 * YZ: hareketi Agitation'a varmış halkın zayıf soydaşı önerir (davayı
 * kazanamaz, halkını korur); güçlü soydaştan korkan ev sahibi önerir.
 * Ulus başına çeyrekte bir öneri. Oyuncuya düşen öneri masadan gelir.
 */
function aiMinority(game, turn) {
  const world = game.world;
  const player = playerOf(game);
  const contacts = world.contacts;
  if (!contacts) return;
  const offer = (from, option) => {
    const to = from.id === option.host.id ? option.kin : option.host;
    if (to.id === player) {
      if (!DIP_AI.proposals || !proposalGate(world, player, from.id, 'MINORITY', turn)) return false;
      if (minorityVerdict(world, to, option, turn).sum < 0) return false;
      const rec = pushProposal(world, { treaty: 'MINORITY', from: from.id, to: player, culture: option.culture }, turn);
      announce(game, to, {
        kind: 'DIPLOMACY', tier: TIER.IMPORTANT, key: `dip-req:${rec.id}`, ttl: 0, leader: from.id,
        title: `${from.name} proposes a minority treaty for the ${cultureName(world, option.culture)}`,
        detail: `Answer in Diplomacy (P) within ${rec.expires - turn} weeks.`,
      });
      return true;
    }
    if (!minorityVerdict(world, to, option, turn).accept) return false;
    signMinority(game, from, option, turn);
    return true;
  };
  for (const nation of world.nations) {
    if (!nation.alive || nation.id === player || (nation.power ?? 0) < MINORITY.COST + 20) continue;
    let done = false;
    for (const other of world.nations) {
      if (done) break;
      if (!other.alive || other.id === nation.id || !contacts[nation.id]?.[other.id]) continue;
      for (const option of minorityOptions(world, nation, other)) {
        if (progressOf(option.host, option.culture) < MINORITY.AI_PROGRESS) continue;
        if (minorityBlockers(world, nation, option, turn).length) continue;
        const sKin = nationStrength(world, option.kin);
        const sHost = nationStrength(world, option.host);
        // Zayıf soydaş halkını korur; güçlü soydaştan korkan ev sahibi barış satın alır.
        const motive = option.role === 'kin' ? sKin < sHost : sKin >= 0.8 * sHost;
        if (!motive || !minorityVerdict(world, nation, option, turn).accept) continue;
        if (offer(nation, option)) {
          done = true;
          break;
        }
      }
    }
  }
}

/** YZ: karşılıklı huzursuz azınlığı olan komşular; dünyada çeyrekte en çok bir mübadele. */
function aiExchange(game, turn) {
  const world = game.world;
  const player = playerOf(game);
  const contacts = world.contacts;
  if (!contacts) return;
  let best = null;
  for (const a of world.nations) {
    if (!a.alive) continue;
    for (const b of world.nations) {
      if (!b.alive || b.id <= a.id || !contacts[a.id]?.[b.id]) continue;
      if (Math.max(progressOf(a, b.culture), progressOf(b, a.culture)) < EXCHANGE.AI_PROGRESS) continue;
      const payer = a.id === player ? b : a;
      if (exchangeBlockers(world, payer, payer === a ? b : a, turn).length) continue;
      const va = exchangeVerdict(world, a, b, turn);
      const vb = exchangeVerdict(world, b, a, turn);
      const ok = (n, v) => (n.id === player ? v.sum >= 0 : v.accept);
      if (!ok(a, va) || !ok(b, vb)) continue;
      const score = va.sum + vb.sum;
      if (!best || score > best.score) best = { a, b, payer, score };
    }
  }
  if (!best) return;
  const playerSide = best.a.id === player ? best.a : best.b.id === player ? best.b : null;
  if (playerSide) {
    const from = playerSide === best.a ? best.b : best.a;
    if (!DIP_AI.proposals || !proposalGate(world, player, from.id, 'EXCHANGE', turn)) return;
    const rec = pushProposal(world, { treaty: 'EXCHANGE', from: from.id, to: player }, turn);
    announce(game, playerSide, {
      kind: 'DIPLOMACY', tier: TIER.IMPORTANT, key: `dip-req:${rec.id}`, ttl: 0, leader: from.id,
      title: `${from.name} proposes a population exchange`,
      detail: `Their people among us go to them, ours among them come home. Answer in Diplomacy (P) within ${rec.expires - turn} weeks.`,
    });
    return;
  }
  runExchange(game, best.payer, best.payer === best.a ? best.b : best.a, best.payer, turn);
}

/** Haftalık giriş (statecraft.runStatecraft). */
export function runMinorityPacts(game) {
  const world = game.world;
  const turn = turnOf(game);
  lapseMinority(world, turn);
  if (turn % QUARTER !== STATECRAFT_OFFSET) return;
  if (DIP_AI.minority) aiMinority(game, turn);
  if (DIP_AI.exchange) aiExchange(game, turn);
}

// ------------------------------------------------------- MASA KAYITLARI ---

function decline(game, rec, turn, via) {
  const world = game.world;
  dropPending(world, rec.id);
  dismissFor(game, rec);
  deed(world, rec.from, rec.to, 'declined_offer', turn);
  if (via === 'ministry') noteDelegated(game, world.nations[rec.to], 'diplomacy', `Ministry: ${nameOf(world, rec.from)}'s proposal declined.`, 'It did not serve us.');
  return { ok: true, text: `Declined. ${nameOf(world, rec.from)} takes it as a rebuff (relations −10).` };
}

function optionOf(world, rec) {
  return minorityOptions(world, world.nations[rec.from], world.nations[rec.to]).find((o) => o.culture === rec.culture) ?? null;
}

registerDeskHandler('proposal:MINORITY', {
  invalid(game, rec, turn) {
    const world = game.world;
    if (!world.nations[rec.from]?.alive) return 'the sender is gone';
    const option = optionOf(world, rec);
    if (!option) return 'there is no one left to protect';
    if (minorityBlockers(world, world.nations[rec.from], option, turn).filter((b) => !/political power/.test(b)).length) return 'the treaty is no longer possible';
    return null;
  },
  answer(game, rec, choice, turn, via) {
    const world = game.world;
    if (choice !== 'accept') return decline(game, rec, turn, via);
    const from = world.nations[rec.from];
    const option = optionOf(world, rec);
    if ((from.power ?? 0) < MINORITY.COST) {
      dropPending(world, rec.id);
      dismissFor(game, rec);
      return { ok: false, reason: `${from.name} can no longer afford the treaty` };
    }
    dropPending(world, rec.id);
    dismissFor(game, rec);
    signMinority(game, from, option, turn);
    if (via === 'ministry') noteDelegated(game, world.nations[rec.to], 'diplomacy', `Ministry: minority treaty signed with ${from.name}.`, 'It takes a crisis off the table.');
    return { ok: true, text: `Minority treaty with ${from.name}.` };
  },
  ministry(game, nation, rec, turn) {
    const option = optionOf(game.world, rec);
    return option && minorityVerdict(game.world, nation, option, turn).accept ? 'accept' : 'decline';
  },
  view(world, me, rec, turn) {
    const from = world.nations[rec.from];
    const option = optionOf(world, rec);
    const ours = option ? minorityVerdict(world, me, option, turn) : null;
    const host = option?.host.id === me.id;
    return {
      topic: 'minority',
      title: `${from?.name} proposes a minority treaty for the ${cultureName(world, rec.culture)}`,
      body: `${host ? `We would protect them (no expulsion, confinement or forced assimilation) and ${from?.name} would not champion their cause.` : `${from?.name} would protect our people and we would not champion their cause.`} Ten years. Our counsel: ${ours ? ours.parts.map((p) => `${p.label} ${signed(p.value)}`).join(' · ') : '—'}.`,
      onTimeout: 'lapses (−10)',
      options: [
        { choice: 'accept', label: 'Sign', enabled: true, tip: `They pay the ${MINORITY.COST} political power. ${host ? 'Breaking it later gives them a cause for war.' : 'If they break it we hold a cause for war.'}` },
        { choice: 'decline', label: 'Decline', enabled: true, tip: `${from?.name} takes it as a rebuff (relations −10).` },
      ],
    };
  },
});

registerDeskHandler('proposal:EXCHANGE', {
  invalid(game, rec, turn) {
    const world = game.world;
    const from = world.nations[rec.from];
    if (!from?.alive) return 'the sender is gone';
    if (exchangeBlockers(world, from, world.nations[rec.to], turn).filter((b) => !/political power/.test(b)).length) return 'the exchange is no longer possible';
    return null;
  },
  answer(game, rec, choice, turn, via) {
    const world = game.world;
    if (choice !== 'accept') return decline(game, rec, turn, via);
    const from = world.nations[rec.from];
    const me = world.nations[rec.to];
    if ((from.power ?? 0) < EXCHANGE.COST) {
      dropPending(world, rec.id);
      dismissFor(game, rec);
      return { ok: false, reason: `${from.name} can no longer afford the exchange` };
    }
    dropPending(world, rec.id);
    dismissFor(game, rec);
    runExchange(game, from, me, from, turn);
    if (via === 'ministry') noteDelegated(game, me, 'diplomacy', `Ministry: population exchange with ${from.name}.`, 'A restless minority leaves; our people come home.');
    return { ok: true, text: `Population exchange with ${from.name}.` };
  },
  ministry(game, nation, rec, turn) {
    const from = game.world.nations[rec.from];
    return from && exchangeVerdict(game.world, nation, from, turn).accept ? 'accept' : 'decline';
  },
  view(world, me, rec, turn) {
    const from = world.nations[rec.from];
    const ours = from ? exchangeVerdict(world, me, from, turn) : null;
    return {
      topic: 'exchange',
      title: `${from?.name} proposes a population exchange`,
      body: `Their people among us (${(peopleShare(world, me, from?.culture) * 100).toFixed(1)}%) go to them; ours among them come home. ${Math.round(EXCHANGE.LOSS * 100)}% die on the road; stability −${Math.round(EXCHANGE.STABILITY * 100)} for a year. Our counsel: ${ours ? ours.parts.map((p) => `${p.label} ${signed(p.value)}`).join(' · ') : '—'}.`,
      onTimeout: 'lapses (−10)',
      options: [
        { choice: 'accept', label: 'Agree', enabled: true, tip: 'The movements of both peoples end with their departure.' },
        { choice: 'decline', label: 'Decline', enabled: true, tip: `${from?.name} takes it as a rebuff (relations −10).` },
      ],
    };
  },
});

// ------------------------------------------------------------- GÖRÜNÜM ---

/** Dosyanın halk antlaşması kutuları (DOM yok). */
export function minorityView(world, me, target, turn = world.turn ?? 0) {
  const pacts = minorityOptions(world, me, target).map((option) => ({
    role: option.role, culture: option.culture, people: cultureName(world, option.culture),
    progress: progressOf(option.host, option.culture),
    active: Boolean(minorityPactOf(world, option.host, option.kin.id, option.culture, turn)),
    blockers: minorityBlockers(world, me, option, turn),
    verdict: minorityVerdict(world, target, option, turn),
  }));
  // Etkin antlaşma kayıtları (seçenek düşmüş olsa da bırakılabilsin).
  for (const t of minorityPactsOf(me, turn)) {
    if (t.partner !== target.id || pacts.some((p) => p.culture === t.culture)) continue;
    pacts.push({ role: t.role, culture: t.culture, people: cultureName(world, t.culture), progress: 0, active: true, blockers: [], verdict: null });
  }
  const exchangeShares = {
    theirsHere: peopleShare(world, me, target.culture), oursThere: peopleShare(world, target, me.culture),
  };
  const exchangeBlocked = exchangeBlockers(world, me, target, turn);
  return {
    pacts,
    exchange: {
      ...exchangeShares,
      blockers: exchangeBlocked,
      verdict: exchangeVerdict(world, target, me, turn),
      possible: exchangeShares.theirsHere >= EXCHANGE.MIN_SHARE && exchangeShares.oursThere >= EXCHANGE.MIN_SHARE,
      cost: EXCHANGE.COST,
    },
    cost: MINORITY.COST,
  };
}
