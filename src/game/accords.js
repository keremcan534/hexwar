// ANTLAŞMALAR — ticaret antlaşması, sübvansiyon, silah yardımı, askerî geçiş
// (TASARIM §21). Barışın gündelik diplomasisi: para, mal, silah ve yol.
//
// Her biri `nation.treaties` içinde bir kayıttır (geçiş: `nation.passage`,
// kurtarıcı geçişiyle aynı kayıt) ve etkisini mevcut bir okuyucuya yazar:
// takas (econ/trade.js antlaşma geçişi), fatura satırı (econ/bills.js
// TREATY_SHARE → turn.payTreaties), teçhizat deposu, geçiş (nationBirth.hasPassage).
// Karşı tarafın hükmü parça parça döner (pacts.napVerdict'in dili). YZ aynı
// kapıdan çeyrekte bir geçer; kolu kapalıyken (`DIP_AI.trade` …) dünyaya
// hiçbir kayıt düşmez ve takas, faturalar, depolar bugünküyle bayt bayt aynıdır.
//
// Katman: game — DOM yok, oyunun zarı çekilmez. pacts.js bu dosyayı import
// ETMEZ (masa kayıtları relations.registerDeskHandler ile gelir): döngü yok.

import { atWar, computeContacts, hasClaimOn, hostile, nationStrength } from './diplomacy.js';
import { alliesOf } from './alliances.js';
import { embargoed, importBudget, priceOf } from './econ/trade.js';
import { EQUIPMENT, RESOURCE_IDS } from './econ/defs.js';
import { addEquipment, equipmentStock, equipmentTargets } from './econ/industry.js';
import { settle } from './treasury.js';
import { TIER, announce } from './chronicle.js';
import { calendarYear } from './calendar.js';
import { scoreboard } from './hegemony.js';
import { noteDelegated } from './delegation.js';
import { dismissFor } from './pacts.js';
import {
  alliedPair, armsDealOf, armsDealsOf, contactsOf, contribution, deed, dropPending, growDeed, guaranteeOf, guaranteesGiven,
  hostilePair, hostileWithAnyone, noteDiplomacy, overlordIdOf, proposalGate, pushProposal, registerDeskHandler,
  regardOf, removePair, removeTreaty, subsidiesGiven, subsidyOf, tradePactOf, tradePactsOf, vassalBond,
} from './relations.js';
import {
  ACCESS, ARMS_AID, DIP_AI, QUARTER, READ, STATECRAFT_OFFSET, SUBSIDY, TRADE_PACT,
} from './dipDefs.js';

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const turnOf = (game) => game.turns?.turn ?? game.world.turn ?? 0;
const playerOf = (game) => game.turns?.playerNation ?? -1;
const nameOf = (world, id) => world.nations[id]?.name ?? '?';
const signed = (v, digits = 1) => {
  const r = Number(v.toFixed(digits));
  return `${r >= 0 ? '+' : '−'}${Math.abs(r).toFixed(digits)}`;
};

/** Teçhizat yardımının kalemleri (gemi filoda kurulur, yardıma girmez). */
export const AID_ITEMS = ['rifles', 'guns', 'tanks', 'aircraft'];

function tellPlayer(game, nationId, spec) {
  if (nationId !== playerOf(game)) return;
  const nation = game.world.nations[nationId];
  if (nation) announce(game, nation, spec);
}

/** Parçalardan hüküm: toplam ≥ eşik kabul. Parçalar ekranda cümle olur. */
function verdictOf(parts, threshold) {
  let sum = 0;
  for (const part of parts) sum += part.value;
  return { accept: sum >= threshold, sum, threshold, parts };
}

function refusal(nation, verdict) {
  const worst = [...verdict.parts].sort((x, y) => x.value - y.value)[0];
  return `${nation.name} declines${worst && worst.value < 0 ? `: ${worst.label} ${signed(worst.value)}` : ` (${verdict.sum.toFixed(1)} of ${verdict.threshold})`}`;
}

/** Yalnız sözle bağlı ortak dış siyaset: efendinin vassalı kendi adına imzalamaz. */
function foreignPolicyBlockers(world, a, b, turn) {
  const out = [];
  const lordB = overlordIdOf(world, b.id, turn);
  const lordA = overlordIdOf(world, a.id, turn);
  if (lordB >= 0 && lordB !== a.id) out.push(`Their foreign policy belongs to ${nameOf(world, lordB)}`);
  if (lordA >= 0 && lordA !== b.id) out.push(`Our foreign policy belongs to ${nameOf(world, lordA)}`);
  return out;
}

/**
 * Tehdit altında mı: savaşta, ültimatomda ya da masasında bir talep var.
 * Sübvansiyon ve silah yardımının YZ kapısı (pacts.protegeThreatened'in aynısı).
 */
export function threatened(world, id) {
  if (hostileWithAnyone(world, id)) return true;
  return (world.diplo?.pending ?? []).some((rec) => (rec.kind === 'demand' || rec.kind === 'submission') && rec.to === id);
}

// ------------------------------------------------------ TİCARET ANTLAŞMASI ---

/** Kara komşuluğu matrisi; ilk turdan önce de (relations.contactsOf). */
export const neighboursOf = (world) => contactsOf(world, computeContacts);

/** Takas yolu: kara komşusu ya da iki kıyı (econ/trade.js routeFactor'ün kapısı). */
export function tradeRoute(world, a, b) {
  if (contactsOf(world, computeContacts)[a.id]?.[b.id] > 0) return true;
  return Boolean(a.economy?.coastal && b.economy?.coastal);
}

/**
 * `seller`ın fazlasının `buyer`ın açığını kapattığı değer (IC/hafta, dünya
 * fiyatıyla). Tamamlayıcılığın tek ölçüsü: hüküm ve YZ ortak seçimi okur.
 */
export function tradeGain(world, seller, buyer) {
  const rs = seller.economy?.resources;
  const rb = buyer.economy?.resources;
  if (!rs || !rb) return 0;
  let value = 0;
  for (const id of RESOURCE_IDS) {
    const a = rs[id];
    const b = rb[id];
    if (!a || !b) continue;
    const surplus = (a.produced ?? 0) - (a.need ?? 0);
    const deficit = (b.need ?? 0) - (b.produced ?? 0);
    if (surplus > 0 && deficit > 0) value += Math.min(surplus, deficit) * priceOf(world, id);
  }
  return value;
}

/** `ev` gözünden `other` ile ticaret antlaşması: kabul ≥ 1. */
export function tradeVerdict(world, ev, other, turn = world.turn ?? 0) {
  const parts = [];
  const push = (label, value) => { if (Math.abs(value) >= 0.005) parts.push({ label, value }); };
  const output = Math.max(1, ev.economy?.ic?.output ?? 0);
  const scale = output * TRADE_PACT.GAIN_SCALE;
  push('They need what we sell', clamp(tradeGain(world, ev, other) / scale, 0, TRADE_PACT.GAIN_CAP));
  push('They sell what we lack', clamp(tradeGain(world, other, ev) / scale, 0, TRADE_PACT.GAIN_CAP));
  push('Relations', regardOf(world, ev.id, other.id, turn) / READ.NAP_DIV);
  if (hasClaimOn(world, ev.id, other.id) || hasClaimOn(world, other.id, ev.id)) push('A territorial dispute', -1.5);
  push('Their infamy', -clamp(((other.infamy ?? 0) - 8) / 7, 0, 2));
  return verdictOf(parts, TRADE_PACT.VERDICT);
}

/** Antlaşma neden imzalanamaz (`a` önerir). `cap`: karşı tarafın tavanı. */
export function tradeBlockers(world, a, b, turn = world.turn ?? 0, { ai = false, renew = false } = {}) {
  if (!a?.alive || !b?.alive || a.id === b.id) return ['No such nation'];
  const out = [];
  if (hostilePair(world, a.id, b.id)) out.push('We are at war or under ultimatum');
  if (embargoed(world, a.id, b.id)) out.push('An embargo stands between us');
  if (a.rivalId === b.id || b.rivalId === a.id) out.push('Rivals sign nothing');
  out.push(...foreignPolicyBlockers(world, a, b, turn));
  if (!tradeRoute(world, a, b)) out.push('No trade route: neither a border nor a coast on both sides');
  const current = tradePactOf(a, b.id, turn);
  if (current && !renew) out.push(`A treaty is in force: renew it in its last ${TRADE_PACT.RENEW_WINDOW} weeks`);
  if (renew) {
    if (!current) out.push('No treaty to renew');
    else if (current.until - turn > TRADE_PACT.RENEW_WINDOW) out.push(`Renewal opens in its last ${TRADE_PACT.RENEW_WINDOW} weeks`);
  }
  const max = ai ? TRADE_PACT.AI_MAX : TRADE_PACT.MAX;
  if (!renew && tradePactsOf(a, turn).length >= max) out.push(`We already hold ${max} trade treaties`);
  if (!renew && tradePactsOf(b, turn).length >= TRADE_PACT.MAX) out.push(`They already hold ${TRADE_PACT.MAX} trade treaties`);
  if ((a.power ?? 0) < TRADE_PACT.COST) out.push(`Needs ${TRADE_PACT.COST} political power`);
  return out;
}

function signTradePact(game, a, b, turn) {
  const world = game.world;
  a.power -= TRADE_PACT.COST;
  const until = turn + TRADE_PACT.WEEKS;
  removePair(world, a.id, b.id, 'TRADE');
  (a.treaties ??= []).push({ type: 'TRADE', partner: b.id, since: turn, until });
  (b.treaties ??= []).push({ type: 'TRADE', partner: a.id, since: turn, until });
  deed(world, a.id, b.id, 'trade_pact', turn);
  deed(world, b.id, a.id, 'trade_pact', turn);
  noteDiplomacy(game, {
    tier: 1, title: `${a.name} and ${b.name} sign a trade treaty`,
    detail: `Each favours the other's goods until ${calendarYear(until)}.`,
    actors: [a.id, b.id], key: `trade:${Math.min(a.id, b.id)}:${Math.max(a.id, b.id)}`,
  });
  for (const [me, other] of [[a, b], [b, a]]) {
    tellPlayer(game, me.id, {
      kind: 'DIPLOMACY', tier: TIER.MAJOR, key: `trade:${other.id}`,
      title: `Trade treaty with ${other.name}`,
      detail: `Their goods come first in our market and they may buy all of our surplus, whatever our trade law. Until ${calendarYear(until)}.`,
    });
  }
  game.emit?.('diplomacy');
}

/** Oyuncunun (ya da YZ'nin) önerisi: karşı tarafın hükmü ≥ 1 ise imzalanır. */
export function proposeTradePact(game, a, bId) {
  const world = game.world;
  const turn = turnOf(game);
  const b = world.nations[bId];
  const blockers = tradeBlockers(world, a, b, turn);
  if (blockers.length) return { ok: false, reason: blockers[0] };
  const verdict = tradeVerdict(world, b, a, turn);
  if (!verdict.accept) return { ok: false, reason: refusal(b, verdict) };
  signTradePact(game, a, b, turn);
  return { ok: true };
}

/** Son 26 haftada beş yıl daha (karşı tarafın hükmü hâlâ geçiyorsa). */
export function renewTradePact(game, a, bId) {
  const world = game.world;
  const turn = turnOf(game);
  const b = world.nations[bId];
  const blockers = tradeBlockers(world, a, b, turn, { renew: true });
  if (blockers.length) return { ok: false, reason: blockers[0] };
  const verdict = tradeVerdict(world, b, a, turn);
  if (!verdict.accept) return { ok: false, reason: refusal(b, verdict) };
  a.power -= TRADE_PACT.COST;
  for (const [x, y] of [[a, b], [b, a]]) {
    const t = tradePactOf(x, y.id, turn);
    if (t) t.until += TRADE_PACT.WEEKS;
  }
  tellPlayer(game, a.id, {
    kind: 'DIPLOMACY', tier: TIER.IMPORTANT, key: `trade:${b.id}`,
    title: `Trade treaty with ${b.name} renewed`, detail: `Until ${calendarYear(tradePactOf(a, b.id, turn).until)}.`,
  });
  game.emit?.('diplomacy');
  return { ok: true };
}

/** Antlaşmayı boz: bedava; ortak kırılır (−10). Savaş ve ambargo da bozar (sessiz). */
export function cancelTradePact(game, by, partnerId, { quiet = false, why = null } = {}) {
  const world = game.world;
  const turn = turnOf(game);
  if (!tradePactOf(by, partnerId, turn)) return false;
  removePair(world, by.id, partnerId, 'TRADE');
  if (!quiet) deed(world, partnerId, by.id, 'ended_trade', turn);
  for (const [me, other] of [[by.id, partnerId], [partnerId, by.id]]) {
    tellPlayer(game, me, {
      kind: 'DIPLOMACY', tier: TIER.IMPORTANT, key: `trade:${other}`,
      title: `The trade treaty between us and ${nameOf(world, other)} ends`,
      detail: why ?? (me === by.id ? `${nameOf(world, other)} takes it badly (relations −10).` : `${nameOf(world, by.id)} ended it.`),
    });
  }
  game.emit?.('diplomacy');
  return true;
}

// ------------------------------------------------------------ SÜBVANSİYON ---

/** Sübvansiyonun haftalık tutarı (IC): çıktımızın payı (fatura tavanına tabi). */
export function subsidyAmount(nation) {
  return SUBSIDY.SHARE * Math.max(0, nation?.economy?.ic?.output ?? 0);
}

export function subsidyBlockers(world, g, p, turn = world.turn ?? 0, { ai = false } = {}) {
  if (!g?.alive || !p?.alive || g.id === p.id) return ['No such nation'];
  if (subsidyOf(g, p.id)) return ['We already subsidise them'];
  const out = [];
  if (hostilePair(world, g.id, p.id)) out.push('We are at war or under ultimatum with them');
  if (g.rivalId === p.id || p.rivalId === g.id) out.push('Rivals pay each other nothing');
  if (overlordIdOf(world, p.id, turn) === g.id) out.push('They are our vassal: their vassal policy sets what flows');
  if (overlordIdOf(world, g.id, turn) === p.id) out.push('They are our overlord: we pay them tribute already');
  const mine = g.economy?.ic?.output ?? 0;
  const theirs = Math.max(1, p.economy?.ic?.output ?? 0);
  if (mine < SUBSIDY.RATIO * theirs) out.push(`Only a much larger economy can subsidise them (×${(mine / theirs).toFixed(1)} of ×${SUBSIDY.RATIO})`);
  const max = ai ? SUBSIDY.AI_MAX : SUBSIDY.MAX;
  if (subsidiesGiven(g).length >= max) out.push(`We already subsidise ${max} states`);
  if ((g.economy?.bills?.s ?? 1) < 1) out.push('Our bills already exceed what our output can carry');
  if ((g.power ?? 0) < SUBSIDY.COST) out.push(`Needs ${SUBSIDY.COST} political power`);
  if (regardOf(world, p.id, g.id, turn) < READ.BREAK) out.push(`They distrust us (relations ${Math.round(regardOf(world, p.id, g.id, turn))})`);
  return out;
}

/** Sübvansiyon başlar: 5 SG; her hafta çıktımızın %3'ü onların fonuna. */
export function startSubsidy(game, g, pId, { ai = false } = {}) {
  const world = game.world;
  const turn = turnOf(game);
  const p = world.nations[pId];
  const blockers = subsidyBlockers(world, g, p, turn, { ai });
  if (blockers.length) return { ok: false, reason: blockers[0] };
  g.power -= SUBSIDY.COST;
  (g.treaties ??= []).push({ type: 'SUBSIDY', partner: pId, since: turn, lastThreat: turn });
  noteDiplomacy(game, {
    tier: 1, title: `${g.name} subsidises ${p.name}`, actors: [g.id, pId], key: `subsidy:${g.id}:${pId}`,
  });
  tellPlayer(game, g.id, {
    kind: 'DIPLOMACY', tier: TIER.IMPORTANT, key: `subsidy:${pId}`,
    title: `We subsidise ${p.name}`,
    detail: `${Math.round(SUBSIDY.SHARE * 100)}% of our output (about ${subsidyAmount(g).toFixed(1)} IC a week) goes to their development fund as a bill. They warm to us by +${SUBSIDY.RATE} a week, up to +${SUBSIDY.CAP}.`,
  });
  tellPlayer(game, pId, {
    kind: 'DIPLOMACY', tier: TIER.MAJOR, key: `subsidy:${g.id}`,
    title: `${g.name} subsidises us`,
    detail: `About ${subsidyAmount(g).toFixed(1)} IC a week flows into our development fund for as long as they pay.`,
  });
  game.emit?.('diplomacy');
  return { ok: true };
}

export function stopSubsidy(game, g, pId, { calm = false } = {}) {
  const world = game.world;
  const turn = turnOf(game);
  if (!subsidyOf(g, pId)) return false;
  removeTreaty(g, 'SUBSIDY', pId);
  // Tehdit altındaki dosttan parayı çekmek bir kırgınlıktır; sakin günde değil.
  if (!calm && threatened(world, pId)) deed(world, pId, g.id, 'cut_aid', turn);
  tellPlayer(game, g.id, {
    kind: 'DIPLOMACY', tier: TIER.AMBIENT, key: `subsidy:${pId}`, title: `Our subsidy to ${nameOf(world, pId)} ends`, detail: '',
  });
  tellPlayer(game, pId, {
    kind: 'DIPLOMACY', tier: TIER.IMPORTANT, key: `subsidy:${g.id}`, title: `${nameOf(world, g.id)} stops its subsidy`, detail: '',
  });
  game.emit?.('diplomacy');
  return true;
}

// --------------------------------------------------------- SİLAH YARDIMI ---

/**
 * Bu hafta akacak teçhizat (kalem → miktar) ve IC değeri. Verenin deposunun
 * kendi hedefini aşan kısmının FLOW'u; alıcının deposu hedefinin FULL katına
 * kadar. Saf okuma: ekran ("≈N IC a week") ve haftalık akış aynı sayıyı okur.
 */
export function armsFlow(world, donor, recipient) {
  const mine = equipmentTargets(world, donor);
  const theirs = equipmentTargets(world, recipient);
  const items = {};
  let value = 0;
  for (const id of AID_ITEMS) {
    const surplus = equipmentStock(donor, id) - mine[id];
    if (!(surplus > 0)) continue;
    const room = theirs[id] * ARMS_AID.FULL - equipmentStock(recipient, id);
    if (!(room > 0)) continue;
    const amount = Math.min(surplus * ARMS_AID.FLOW, room);
    if (!(amount > 1e-6)) continue;
    items[id] = amount;
    value += amount * EQUIPMENT[id].ic;
  }
  return { items, value };
}

/** Deponun hedefini aşan payı (YZ kapısı, ekranın "surplus" satırı). */
export function armsSurplus(world, nation) {
  const target = equipmentTargets(world, nation);
  let over = 0;
  let base = 0;
  for (const id of AID_ITEMS) {
    over += Math.max(0, equipmentStock(nation, id) - target[id]) * EQUIPMENT[id].ic;
    base += target[id] * EQUIPMENT[id].ic;
  }
  return { over, ratio: base > 0 ? (base + over) / base : 1 };
}

export function armsBlockers(world, donor, recipient, turn = world.turn ?? 0, { ai = false } = {}) {
  if (!donor?.alive || !recipient?.alive || donor.id === recipient.id) return ['No such nation'];
  if (armsDealOf(donor, recipient.id)) return ['Our arms already flow to them'];
  const out = [];
  if (hostilePair(world, donor.id, recipient.id)) out.push('We are at war or under ultimatum with them');
  if (donor.rivalId === recipient.id) out.push('We do not arm our rival');
  // Dostumuzla savaşan birini silahlandırmayız.
  const friends = new Set([...alliesOf(donor), ...guaranteesGiven(donor).map((t) => t.partner)]);
  for (const id of friends) {
    if (hostilePair(world, recipient.id, id)) {
      out.push(`They fight ${nameOf(world, id)}, whom we stand by`);
      break;
    }
  }
  if (!threatened(world, recipient.id) && !alliedPair(donor, recipient.id) && !guaranteeOf(donor, recipient.id)) {
    out.push('Arms go to a state at war, under threat or allied to us');
  }
  const max = ai ? ARMS_AID.AI_MAX : ARMS_AID.MAX;
  if (armsDealsOf(donor).length >= max) out.push(`Our arms already flow to ${max} states`);
  return out;
}

/** Sürekli silah yardımı: `mode` 'sell' (alıcı öder) ya da 'lend' (bedava). */
export function startArms(game, donor, recipientId, mode = 'lend', { ai = false } = {}) {
  const world = game.world;
  const turn = turnOf(game);
  const recipient = world.nations[recipientId];
  const blockers = armsBlockers(world, donor, recipient, turn, { ai });
  if (blockers.length) return { ok: false, reason: blockers[0] };
  const sell = mode === 'sell';
  (donor.treaties ??= []).push({ type: 'ARMS', partner: recipientId, since: turn, mode: sell ? 'sell' : 'lend', last: 0, lastThreat: turn });
  noteDiplomacy(game, {
    tier: 1, title: sell ? `${donor.name} sells arms to ${recipient.name}` : `${donor.name} lends arms to ${recipient.name}`,
    actors: [donor.id, recipientId], key: `arms:${donor.id}:${recipientId}`,
  });
  tellPlayer(game, donor.id, {
    kind: 'DIPLOMACY', tier: TIER.IMPORTANT, key: `arms:${recipientId}`,
    title: sell ? `We sell arms to ${recipient.name}` : `We lend arms to ${recipient.name}`,
    detail: `Each week a quarter of what our depot holds above our own army's needs goes to them${sell ? `; they pay ${Math.round(ARMS_AID.PRICE * 100)}% of its value` : ', free'}.`,
  });
  tellPlayer(game, recipientId, {
    kind: 'DIPLOMACY', tier: TIER.MAJOR, key: `arms:${donor.id}`,
    title: sell ? `${donor.name} sells us arms` : `${donor.name} lends us arms`,
    detail: sell ? `Their surplus comes to our depot; we pay ${Math.round(ARMS_AID.PRICE * 100)}% of its value from the development fund.` : 'Their surplus comes to our depot, free.',
  });
  game.emit?.('diplomacy');
  return { ok: true };
}

export function stopArms(game, donor, recipientId, { calm = false } = {}) {
  const world = game.world;
  const turn = turnOf(game);
  if (!armsDealOf(donor, recipientId)) return false;
  removeTreaty(donor, 'ARMS', recipientId);
  if (!calm && hostileWithAnyone(world, recipientId)) deed(world, recipientId, donor.id, 'cut_aid', turn);
  tellPlayer(game, recipientId, {
    kind: 'DIPLOMACY', tier: TIER.IMPORTANT, key: `arms:${donor.id}`, title: `${donor.name} stops its arms`, detail: '',
  });
  game.emit?.('diplomacy');
  return true;
}

/** Haftalık akış: depo → depo; satışta para fondan fona (ithalat/ihracat kalemi). */
function flowArms(game, donor, deal, turn) {
  const world = game.world;
  const recipient = world.nations[deal.partner];
  const { items, value } = armsFlow(world, donor, recipient);
  if (!(value > 0)) {
    deal.last = 0;
    return;
  }
  let scale = 1;
  if (deal.mode === 'sell') {
    const price = value * ARMS_AID.PRICE;
    const budget = importBudget(recipient);
    if (price > budget) scale = budget > 0 ? budget / price : 0;
    if (!(scale > 0)) {
      deal.last = 0;
      return;
    }
    // Para korunur: alıcının ödediği satıcıya girer (TASARIM §17).
    settle(recipient, 'imports', -price * scale);
    settle(donor, 'exports', price * scale);
  }
  for (const [id, amount] of Object.entries(items)) {
    const moved = amount * scale;
    donor.economy.stock[id] = Math.max(0, donor.economy.stock[id] - moved);
    addEquipment(recipient, id, moved);
  }
  deal.last = value * scale;
  const sell = deal.mode === 'sell';
  growDeed(world, recipient.id, donor.id, sell ? 'sold_us_arms' : 'armed_us',
    sell ? ARMS_AID.SALE_RATE : ARMS_AID.RATE, sell ? ARMS_AID.SALE_CAP : ARMS_AID.CAP, turn);
  // Alıcının düşmanı görür: silahı bize karşı kullanılıyor.
  for (const enemy of world.nations) {
    if (enemy.alive && enemy.id !== donor.id && atWar(world, enemy.id, recipient.id)) {
      growDeed(world, enemy.id, donor.id, 'armed_enemy', -ARMS_AID.ENEMY_RATE, -ARMS_AID.ENEMY_CAP, turn);
    }
  }
}

// --------------------------------------------------------- ASKERÎ GEÇİŞ ---

/** Antlaşmayla verilen geçiş (savaş geçişi değil); yoksa null. */
export function accessOf(world, granterId, granteeId, turn = world.turn ?? 0) {
  const entry = world.nations[granterId]?.passage?.[granteeId];
  return entry?.treaty && (entry.until == null || turn < entry.until) ? entry : null;
}

/** Bizim (`me`) aldığımız ve verdiğimiz geçişler: taahhüt paneli. */
export function accessesOf(world, me, turn = world.turn ?? 0) {
  const held = [];
  const given = [];
  for (const other of world.nations) {
    if (!other.alive || other.id === me.id) continue;
    const mine = accessOf(world, other.id, me.id, turn);
    if (mine) held.push({ id: other.id, entry: mine });
    const theirs = accessOf(world, me.id, other.id, turn);
    if (theirs) given.push({ id: other.id, entry: theirs });
  }
  return { held, given };
}

/** Geçiş hükmü: `granter` gözünden `grantee`nin ordusu topraklarından geçsin mi? */
export function accessVerdict(world, granter, grantee, turn = world.turn ?? 0) {
  const parts = [];
  const push = (label, value) => { if (Math.abs(value) >= 0.005) parts.push({ label, value }); };
  // Yabancı ordu topraktan geçmez: ancak dostluk ya da korku açar.
  push('Our sovereignty', ACCESS.SOVEREIGNTY);
  push('Relations', regardOf(world, granter.id, grantee.id, turn) / READ.NAP_DIV);
  // Güçlünün isteği kolay geri çevrilmez (Belçika reddetti ve işgal edildi).
  const ratio = nationStrength(world, grantee) / Math.max(1, nationStrength(world, granter));
  push('Their strength', clamp(Math.log2(Math.max(1e-6, ratio)), -1, 1));
  if (alliedPair(granter, grantee.id)) push('Our ally', 2);
  else if (vassalBond(world, granter.id, grantee.id, turn)) push('Our bond', 2);
  if (hostileWithAnyone(world, grantee.id)) push('Their war could reach us', -1);
  push('Their infamy', -clamp(((grantee.infamy ?? 0) - 8) / 7, 0, 2));
  return verdictOf(parts, ACCESS.VERDICT);
}

export function accessBlockers(world, me, granter, turn = world.turn ?? 0) {
  if (!me?.alive || !granter?.alive || me.id === granter.id) return ['No such nation'];
  const out = [];
  if (hostilePair(world, me.id, granter.id)) out.push('We are at war or under ultimatum');
  const current = granter.passage?.[me.id];
  if (current && (current.until == null || current.until > turn)) {
    out.push(current.treaty ? 'We already have military access' : 'We already pass through their land in this war');
  }
  out.push(...foreignPolicyBlockers(world, me, granter, turn));
  // Kendi dostunun düşmanına yol vermez.
  for (const id of [...alliesOf(granter), ...guaranteesGiven(granter).map((t) => t.partner)]) {
    if (hostilePair(world, me.id, id)) {
      out.push(`We fight ${nameOf(world, id)}, whom they stand by`);
      break;
    }
  }
  if (!tradeRoute(world, me, granter)) out.push('Our armies cannot reach their land');
  if ((me.power ?? 0) < ACCESS.COST) out.push(`Needs ${ACCESS.COST} political power`);
  return out;
}

/** Geçiş iste: 15 SG; karşı tarafın hükmü ≥ 1 ise beş yıl. */
export function requestAccess(game, me, granterId) {
  const world = game.world;
  const turn = turnOf(game);
  const granter = world.nations[granterId];
  const blockers = accessBlockers(world, me, granter, turn);
  if (blockers.length) return { ok: false, reason: blockers[0] };
  const verdict = accessVerdict(world, granter, me, turn);
  if (!verdict.accept) return { ok: false, reason: refusal(granter, verdict) };
  me.power -= ACCESS.COST;
  granter.passage ??= {};
  granter.passage[me.id] = { from: -1, until: turn + ACCESS.WEEKS, treaty: true, since: turn };
  deed(world, me.id, granter.id, 'access_given', turn);
  noteDiplomacy(game, {
    tier: 1, title: `${granter.name} grants ${me.name} military access`,
    actors: [me.id, granterId], key: `access:${granterId}:${me.id}`,
  });
  for (const [who, text] of [[me.id, `Our armies may march through ${granter.name} until ${calendarYear(turn + ACCESS.WEEKS)}. They may not fight there; when access ends they have ${ACCESS.GRACE} weeks to leave.`],
    [granterId, `${me.name}'s armies may march through our land until ${calendarYear(turn + ACCESS.WEEKS)}.`]]) {
    tellPlayer(game, who, {
      kind: 'DIPLOMACY', tier: TIER.MAJOR, key: `access:${who === me.id ? granterId : me.id}`,
      title: who === me.id ? `${granter.name} grants us military access` : `We grant ${me.name} military access`, detail: text,
    });
  }
  game.emit?.('diplomacy');
  return { ok: true };
}

/** Veren geri alır: 13 hafta içinde çıkılır; isteyen kırılır (−10). */
export function revokeAccess(game, granter, granteeId) {
  const world = game.world;
  const turn = turnOf(game);
  const entry = accessOf(world, granter.id, granteeId, turn);
  if (!entry || entry.revoked) return false;
  entry.until = Math.min(entry.until ?? Infinity, turn + ACCESS.GRACE);
  entry.revoked = true;
  deed(world, granteeId, granter.id, 'access_revoked', turn);
  tellPlayer(game, granteeId, {
    kind: 'DIPLOMACY', tier: TIER.MAJOR, key: `access:${granter.id}`,
    title: `${granter.name} revokes our military access`,
    detail: `Our armies have ${ACCESS.GRACE} weeks to leave their land; the rest are sent home.`,
  });
  tellPlayer(game, granter.id, {
    kind: 'DIPLOMACY', tier: TIER.IMPORTANT, key: `access:${granteeId}`,
    title: `We revoke ${nameOf(world, granteeId)}'s military access`, detail: `Their armies leave within ${ACCESS.GRACE} weeks.`,
  });
  game.emit?.('diplomacy');
  return true;
}

/** Alan bırakır: bedava; içerideki tümenlere 13 hafta. */
export function returnAccess(game, grantee, granterId) {
  const world = game.world;
  const turn = turnOf(game);
  const entry = accessOf(world, granterId, grantee.id, turn);
  if (!entry) return false;
  entry.until = Math.min(entry.until ?? Infinity, turn + ACCESS.GRACE);
  entry.revoked = true;
  game.emit?.('diplomacy');
  return true;
}

// ------------------------------------------------------------ HAFTALIK ---

/** Amacını yitiren antlaşma düşer: savaş, ambargo, rakiplik, ölüm. */
function lapseAccords(game, turn) {
  const world = game.world;
  for (const nation of world.nations) {
    if (!nation.treaties?.length && !nation.passage) continue;
    for (const t of [...(nation.treaties ?? [])]) {
      const other = world.nations[t.partner];
      if (t.type === 'TRADE') {
        if (!nation.alive || !other?.alive) { removeTreaty(nation, 'TRADE', t.partner); continue; }
        if (nation.id > t.partner) continue; // çift bir kez
        const why = hostilePair(world, nation.id, t.partner) ? 'War between us voids it.'
          : embargoed(world, nation.id, t.partner) ? 'An embargo voids it.'
            : nation.rivalId === t.partner || other.rivalId === nation.id ? 'Rivalry voids it.' : null;
        if (why) cancelTradePact(game, nation, t.partner, { quiet: true, why });
      } else if (t.type === 'SUBSIDY') {
        if (!nation.alive || !other?.alive || hostilePair(world, nation.id, t.partner)
          || overlordIdOf(world, nation.id, turn) === t.partner) {
          removeTreaty(nation, 'SUBSIDY', t.partner);
        }
      } else if (t.type === 'ARMS') {
        if (!nation.alive || !other?.alive || hostilePair(world, nation.id, t.partner)) {
          removeTreaty(nation, 'ARMS', t.partner);
        }
      }
    }
    // Antlaşmalı geçiş savaşla düşer: iki taraf artık düşmandır.
    if (nation.passage) {
      for (const key of Object.keys(nation.passage)) {
        const entry = nation.passage[key];
        if (entry?.treaty && (!nation.alive || hostile(world, nation.id, Number(key)))) delete nation.passage[key];
      }
      if (!Object.keys(nation.passage).length) delete nation.passage;
    }
  }
}

/** Haftalık akışlar: silah depodan depoya, sübvansiyonun ve silahın ilişkisi. */
function runFlows(game, turn) {
  const world = game.world;
  for (const nation of world.nations) {
    if (!nation.alive || !nation.treaties?.length) continue;
    for (const t of nation.treaties) {
      if (t.type === 'ARMS') {
        if (world.nations[t.partner]?.alive) flowArms(game, nation, t, turn);
      } else if (t.type === 'SUBSIDY') {
        // Fatura tam ödenmiyorsa (ikmal krizi) oranı kadar: ilişki ödenen paraya bağlı.
        const paid = nation.economy?.bills?.s ?? 1;
        if (paid > 0) growDeed(world, t.partner, nation.id, 'subsidised_us', SUBSIDY.RATE * paid, SUBSIDY.CAP, turn);
      }
    }
  }
}

// ------------------------------------------------------------- YZ ADIMI ---

/** YZ: en tamamlayıcı temasıyla ticaret antlaşması (oyuncuya teklif masadan). */
function aiTrade(game, turn) {
  const world = game.world;
  const player = playerOf(game);
  for (const nation of world.nations) {
    if (!nation.alive || nation.id === player) continue;
    // Yenileme: son pencerede karşı taraf hâlâ istiyorsa (oyuncuyla olanı oyuncu yeniler).
    for (const t of tradePactsOf(nation, turn)) {
      if (t.partner === player || nation.id > t.partner || t.until - turn > TRADE_PACT.RENEW_WINDOW) continue;
      const other = world.nations[t.partner];
      if (tradeVerdict(world, other, nation, turn).accept && tradeVerdict(world, nation, other, turn).accept
        && (nation.power ?? 0) >= TRADE_PACT.COST) {
        renewTradePact(game, nation, t.partner);
      }
    }
    if ((nation.power ?? 0) < TRADE_PACT.AI_MIN_POWER) continue;
    if (tradePactsOf(nation, turn).length >= TRADE_PACT.AI_MAX) continue;
    let best = null;
    let bestScore = -Infinity;
    for (const other of world.nations) {
      if (!other.alive || other.id === nation.id || !tradeRoute(world, nation, other)) continue;
      if (tradeBlockers(world, nation, other, turn, { ai: true }).length) continue;
      const ours = tradeVerdict(world, nation, other, turn);
      if (!ours.accept) continue;
      // İlişki tek başına antlaşma kurdurmaz: YZ'nin sebebi malın kendisidir.
      const gain = ours.parts.filter((p) => p.label === 'They need what we sell' || p.label === 'They sell what we lack')
        .reduce((s, p) => s + p.value, 0);
      if (gain < TRADE_PACT.AI_GAIN) continue;
      const theirs = tradeVerdict(world, other, nation, turn);
      // Oyuncu kendi karar verir: teklif onun gözünden makul olmalı (≥ 0).
      if (other.id === player ? theirs.sum < 0 : !theirs.accept) continue;
      const score = ours.sum + theirs.sum;
      if (score > bestScore || (score === bestScore && best && other.id < best.id)) {
        bestScore = score;
        best = other;
      }
    }
    if (!best) continue;
    if (best.id === player) {
      if (!DIP_AI.proposals || !proposalGate(world, player, nation.id, 'TRADE', turn)) continue;
      const rec = pushProposal(world, { treaty: 'TRADE', from: nation.id, to: player }, turn);
      announce(game, best, {
        kind: 'DIPLOMACY', tier: TIER.IMPORTANT, key: `dip-req:${rec.id}`, ttl: 0, leader: nation.id,
        title: `${nation.name} proposes a trade treaty`,
        detail: `Each would favour the other's goods for five years. Answer in Diplomacy (P) within ${rec.expires - turn} weeks.`,
      });
      continue;
    }
    proposeTradePact(game, nation, best.id);
  }
}

/** YZ: büyük güç tehdit altındaki müttefikini ya da garantilisini besler; tehdit geçince keser. */
function aiSubsidies(game, turn) {
  const world = game.world;
  const player = playerOf(game);
  for (const g of world.nations) {
    if (!g.alive || g.id === player) continue;
    for (const t of [...subsidiesGiven(g)]) {
      if (hostileWithAnyone(world, t.partner)) { t.lastThreat = turn; continue; }
      if (turn - (t.lastThreat ?? t.since) >= SUBSIDY.AI_CALM_WEEKS) stopSubsidy(game, g, t.partner, { calm: true });
    }
  }
  const great = scoreboard(world).slice(0, SUBSIDY.AI_GREAT_POWERS).map((row) => row.nation).sort((x, y) => x.id - y.id);
  for (const g of great) {
    if (!g.alive || g.id === player || (g.power ?? 0) < SUBSIDY.AI_MIN_POWER) continue;
    if (subsidiesGiven(g).length >= SUBSIDY.AI_MAX || hostileWithAnyone(world, g.id)) continue;
    const friends = [...new Set([...alliesOf(g), ...guaranteesGiven(g).map((t) => t.partner)])].sort((x, y) => x - y);
    let best = null;
    for (const id of friends) {
      const p = world.nations[id];
      // YZ yalnız savaştaki dostu besler (tehdit tek başına yetmez: barış yapıcı kolların
      // toplamı savaş payını eşiğin dışına düşürüyordu, TASARIM §21 ölçüm).
      if (!p?.alive || !hostileWithAnyone(world, id)) continue;
      if (subsidyBlockers(world, g, p, turn, { ai: true }).length) continue;
      // En yoksulu önce: aynı para küçük fonda daha çok iş görür.
      if (!best || (p.economy?.ic?.output ?? 0) < (best.economy?.ic?.output ?? 0)) best = p;
    }
    if (best) startSubsidy(game, g, best.id, { ai: true });
  }
}

/**
 * YZ: deposu taşan savaşta olmayan ulus, savaştaki müttefikine ya da
 * garantilisine ödünç, savaştaki dostuna satış; dost sakinleşince keser.
 * Oyuncuya satış teklifi masadan gelir (alıcı öder: oyuncunun kararı).
 */
function aiArms(game, turn) {
  const world = game.world;
  const player = playerOf(game);
  for (const donor of world.nations) {
    if (!donor.alive || donor.id === player) continue;
    for (const t of [...armsDealsOf(donor)]) {
      if (hostileWithAnyone(world, t.partner)) { t.lastThreat = turn; continue; }
      if (turn - (t.lastThreat ?? t.since) >= ARMS_AID.AI_CALM_WEEKS) stopArms(game, donor, t.partner, { calm: true });
    }
    if (armsDealsOf(donor).length >= ARMS_AID.AI_MAX || hostileWithAnyone(world, donor.id)) continue;
    if (armsSurplus(world, donor).ratio < ARMS_AID.AI_SURPLUS) continue;
    const friends = new Set([...alliesOf(donor), ...guaranteesGiven(donor).map((t) => t.partner)]);
    let lend = null;
    let sell = null;
    for (const other of world.nations) {
      if (!other.alive || other.id === donor.id || !hostileWithAnyone(world, other.id)) continue;
      if (armsBlockers(world, donor, other, turn, { ai: true }).length) continue;
      if (!(armsFlow(world, donor, other).value > 0)) continue;
      if (friends.has(other.id)) {
        if (!lend) lend = other;
      } else if (!sell && regardOf(world, donor.id, other.id, turn) >= ARMS_AID.AI_MIN_REGARD
        && importBudget(other) > 0) {
        sell = other;
      }
    }
    if (lend) {
      startArms(game, donor, lend.id, 'lend', { ai: true });
    } else if (sell) {
      if (sell.id === player) {
        if (!DIP_AI.proposals || !proposalGate(world, player, donor.id, 'ARMS', turn)) continue;
        const rec = pushProposal(world, { treaty: 'ARMS', from: donor.id, to: player }, turn);
        announce(game, sell, {
          kind: 'DIPLOMACY', tier: TIER.IMPORTANT, key: `dip-req:${rec.id}`, ttl: 0, leader: donor.id,
          title: `${donor.name} offers to sell us arms`,
          detail: `Their surplus rifles and guns, at ${Math.round(ARMS_AID.PRICE * 100)}% of their value from our development fund, until we end it. Answer in Diplomacy (P) within ${rec.expires - turn} weeks.`,
        });
      } else {
        startArms(game, donor, sell.id, 'sell', { ai: true });
      }
    }
  }
}

/** YZ veren, kendisine kin tutan ya da dostuna saldıran isteyenden geçişi geri alır. */
function aiAccessReview(game, turn) {
  const world = game.world;
  const player = playerOf(game);
  for (const granter of world.nations) {
    if (!granter.alive || granter.id === player || !granter.passage) continue;
    for (const key of Object.keys(granter.passage)) {
      const granteeId = Number(key);
      const entry = accessOf(world, granter.id, granteeId, turn);
      if (!entry || entry.revoked) continue;
      const friends = [...alliesOf(granter), ...guaranteesGiven(granter).map((t) => t.partner)];
      if (regardOf(world, granter.id, granteeId, turn) < READ.BREAK
        || friends.some((id) => hostilePair(world, granteeId, id))) {
        revokeAccess(game, granter, granteeId);
      }
    }
  }
}

/**
 * HAFTALIK GİRİŞ (statecraft.runStatecraft'tan): düşen antlaşmalar, akışlar;
 * çeyrekte bir YZ adımı (turn % 13 === STATECRAFT_OFFSET). Kollar YALNIZ YZ'yi
 * açar/kapatır: oyuncunun imzaladığı her zaman işler.
 */
export function runAccords(game) {
  const turn = turnOf(game);
  lapseAccords(game, turn);
  runFlows(game, turn);
  if (turn % QUARTER !== STATECRAFT_OFFSET) return;
  if (DIP_AI.trade) aiTrade(game, turn);
  if (DIP_AI.subsidy) aiSubsidies(game, turn);
  if (DIP_AI.arms) aiArms(game, turn);
  if (DIP_AI.access) aiAccessReview(game, turn);
}

// ------------------------------------------------------- MASA KAYITLARI ---

function declineProposal(game, rec, turn, via) {
  const world = game.world;
  const from = world.nations[rec.from];
  dropPending(world, rec.id);
  dismissFor(game, rec);
  deed(world, rec.from, rec.to, 'declined_offer', turn);
  if (via === 'ministry') noteDelegated(game, world.nations[rec.to], 'diplomacy', `Ministry: ${from?.name ?? 'a'}'s proposal declined.`, 'It did not serve us.');
  return { ok: true, text: `Declined. ${from?.name ?? 'They'} take it as a rebuff (relations −10).` };
}

registerDeskHandler('proposal:TRADE', {
  invalid(game, rec, turn) {
    const world = game.world;
    const from = world.nations[rec.from];
    const me = world.nations[rec.to];
    if (!from?.alive) return 'the sender is gone';
    if (hostilePair(world, rec.from, rec.to)) return 'we are now hostile';
    if (tradeBlockers(world, from, me, turn).filter((b) => !/political power|trade treaties/.test(b)).length) return 'a trade treaty is no longer possible';
    return null;
  },
  answer(game, rec, choice, turn, via) {
    const world = game.world;
    const from = world.nations[rec.from];
    const me = world.nations[rec.to];
    if (choice !== 'accept') return declineProposal(game, rec, turn, via);
    if ((from.power ?? 0) < TRADE_PACT.COST) {
      dropPending(world, rec.id);
      dismissFor(game, rec);
      return { ok: false, reason: `${from.name} can no longer afford the treaty` };
    }
    const max = tradeBlockers(world, me, from, turn).find((b) => /trade treaties/.test(b));
    if (max) return { ok: false, reason: max };
    dropPending(world, rec.id);
    dismissFor(game, rec);
    signTradePact(game, from, me, turn);
    if (via === 'ministry') noteDelegated(game, me, 'diplomacy', `Ministry: trade treaty signed with ${from.name}.`, 'Their goods and ours fit together.');
    return { ok: true, text: `Trade treaty with ${from.name}.` };
  },
  ministry(game, nation, rec, turn) {
    const from = game.world.nations[rec.from];
    return from && tradeVerdict(game.world, nation, from, turn).accept ? 'accept' : 'decline';
  },
  view(world, me, rec, turn) {
    const from = world.nations[rec.from];
    const ours = tradeVerdict(world, me, from, turn);
    return {
      topic: 'trade',
      title: `${from?.name} proposes a trade treaty`,
      body: `For five years each favours the other's goods; either may sell the other all its surplus. Our own counsel: ${ours.parts.map((p) => `${p.label} ${signed(p.value)}`).join(' · ') || 'nothing either way'}.`,
      onTimeout: 'lapses (−10)',
      options: [
        { choice: 'accept', label: 'Sign', enabled: true, tip: `They pay the ${TRADE_PACT.COST} political power. Ends with war, an embargo or rivalry between us.` },
        { choice: 'decline', label: 'Decline', enabled: true, tip: `${from?.name} takes it as a rebuff (relations −10).` },
      ],
    };
  },
});

registerDeskHandler('proposal:ARMS', {
  invalid(game, rec, turn) {
    const world = game.world;
    const from = world.nations[rec.from];
    const me = world.nations[rec.to];
    if (!from?.alive) return 'the sender is gone';
    if (hostilePair(world, rec.from, rec.to)) return 'we are now hostile';
    if (armsBlockers(world, from, me, turn).length) return 'they can no longer arm us';
    return null;
  },
  answer(game, rec, choice, turn, via) {
    const world = game.world;
    const from = world.nations[rec.from];
    const me = world.nations[rec.to];
    if (choice !== 'accept') return declineProposal(game, rec, turn, via);
    dropPending(world, rec.id);
    dismissFor(game, rec);
    const result = startArms(game, from, me.id, 'sell');
    if (result.ok && via === 'ministry') noteDelegated(game, me, 'diplomacy', `Ministry: we buy arms from ${from.name}.`, 'Our depot is short and theirs is full.');
    return result.ok ? { ok: true, text: `${from.name} sells us arms.` } : result;
  },
  ministry(game, nation, rec, turn) {
    const world = game.world;
    const from = world.nations[rec.from];
    // Bakanlık deposu eksikse ve fon yetiyorsa alır.
    if (!from || !(armsFlow(world, from, nation).value > 0) || importBudget(nation) <= 0) return 'decline';
    return 'accept';
  },
  view(world, me, rec, turn) {
    const from = world.nations[rec.from];
    const flow = from ? armsFlow(world, from, me) : { value: 0 };
    return {
      topic: 'arms',
      title: `${from?.name} offers to sell us arms`,
      body: `About ${flow.value.toFixed(0)} IC of equipment a week while their surplus lasts; we pay ${Math.round(ARMS_AID.PRICE * 100)}% of its value from the development fund. Either of us may end it.`,
      onTimeout: 'lapses (−10)',
      options: [
        { choice: 'accept', label: 'Buy', enabled: true, tip: 'Their surplus rifles, guns, tanks and aircraft flow to our depot each week; the fund pays as it arrives.' },
        { choice: 'decline', label: 'Decline', enabled: true, tip: `${from?.name} takes it as a rebuff (relations −10).` },
      ],
    };
  },
});

// ------------------------------------------------------------- GÖRÜNÜM ---

/**
 * Dosyanın bu dört eylemi (DOM yok): hüküm, engel, önizleme. Ekran yalnız
 * bunu basar (TASARIM ilke 2).
 */
export function accordsView(world, me, target, turn = world.turn ?? 0) {
  const pact = tradePactOf(me, target.id, turn);
  const tradeBlocked = tradeBlockers(world, me, target, turn, { renew: Boolean(pact) });
  const trade = tradeVerdict(world, target, me, turn);
  const subsidy = subsidyOf(me, target.id);
  const theirSubsidy = subsidyOf(target, me.id);
  const arms = armsDealOf(me, target.id);
  const theirArms = armsDealOf(target, me.id);
  const accessHeld = accessOf(world, target.id, me.id, turn);
  const accessGiven = accessOf(world, me.id, target.id, turn);
  return {
    trade: {
      pact: pact ? { until: pact.until, left: pact.until - turn } : null,
      blockers: tradeBlocked,
      verdict: trade,
      gain: { sell: tradeGain(world, me, target), buy: tradeGain(world, target, me) },
      cost: TRADE_PACT.COST,
    },
    subsidy: {
      active: Boolean(subsidy),
      theirs: Boolean(theirSubsidy),
      amount: subsidyAmount(me),
      blockers: subsidy ? [] : subsidyBlockers(world, me, target, turn),
      standing: contributionOf(world, target.id, me.id, 'subsidised_us', turn),
      cost: SUBSIDY.COST,
    },
    arms: {
      active: arms ? { mode: arms.mode, last: arms.last ?? 0 } : null,
      theirs: theirArms ? { mode: theirArms.mode, last: theirArms.last ?? 0 } : null,
      blockers: arms ? [] : armsBlockers(world, me, target, turn),
      flow: armsFlow(world, me, target),
      surplus: armsSurplus(world, me),
    },
    access: {
      held: accessHeld ? { until: accessHeld.until, left: accessHeld.until - turn, revoked: Boolean(accessHeld.revoked) } : null,
      given: accessGiven ? { until: accessGiven.until, left: accessGiven.until - turn, revoked: Boolean(accessGiven.revoked) } : null,
      blockers: accessHeld ? [] : accessBlockers(world, me, target, turn),
      verdict: accessVerdict(world, target, me, turn),
      cost: ACCESS.COST,
    },
  };
}

function contributionOf(world, obsId, subjId, kind, turn) {
  const entry = world.nations[obsId]?.regard?.[subjId]?.find((e) => e[0] === kind);
  return entry ? contribution(entry, turn) : 0;
}
