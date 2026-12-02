// DEVLET İŞLERİ — §21 seçeneklerinin haftalık girişi ve arabuluculuk
// (TASARIM §21). Antlaşmalar accords.js'te, gizli işler intrigue.js'te,
// halk antlaşmaları ve toprak işleri burada ve minorityPacts.js'te.
//
// ARABULUCULUK: başka iki ulusun savaşına aracı ol. İki taraf beyaz barışı
// barış masasının KENDİ terazisiyle tartar (peace.warExpectation ve
// acceptanceTolerance: oyuncunun masası ve YZ'nin barışı aynı kapıdan geçer),
// aracının ağırlığı terazinin hoşgörüsüne eklenir. İkisi de kabul ederse
// barış `signPeace` ile imzalanır (beyaz barış, rıza yolu).
//
// Katman: game — DOM yok, oyunun zarı çekilmez. turn.js diplomasi evresinde
// runForeignPolicy'den hemen sonra çağırır.

import { atWar, relation } from './diplomacy.js';
import { acceptanceTolerance, signPeace, talksLockedFor, warExpectation, warScore } from './peace.js';
import { TIER, announce } from './chronicle.js';
import { scoreboard } from './hegemony.js';
import { noteDelegated } from './delegation.js';
import { dismissFor } from './pacts.js';
import { runIntrigue } from './intrigue.js';
import { minorityView, runMinorityPacts } from './minorityPacts.js';
import { neutralityView, runSovereignty, sovereigntyView } from './sovereignty.js';
import { accessesOf, accordsView, runAccords, subsidyAmount } from './accords.js';
import { intrigueView } from './intrigue.js';
import { PARTIES } from './politics.js';
import {
  alliedPair, armsDealOf, armsDealsOf, covertOpsOf, deed, dropPending, guaranteeOf, hostileWithAnyone, isNeutral,
  minorityPactsOf, noteDiplomacy, proposalGate, pushProposal, registerDeskHandler, regardOf, subsidiesGiven,
  subsidyOf, tradePactsOf, vassalBond,
} from './relations.js';
import { DIP_AI, MEDIATION, QUARTER, STATECRAFT_OFFSET } from './dipDefs.js';

const turnOf = (game) => game.turns?.turn ?? game.world.turn ?? 0;
const playerOf = (game) => game.turns?.playerNation ?? -1;
const nameOf = (world, id) => world.nations[id]?.name ?? '?';
const signed = (v, digits = 1) => {
  const r = Number(v.toFixed(digits));
  return `${r >= 0 ? '+' : '−'}${Math.abs(r).toFixed(digits)}`;
};
const WHITE = Object.freeze({ demands: [], terms: [], concessions: [] });

function tellPlayer(game, nationId, spec) {
  if (nationId !== playerOf(game)) return;
  const nation = game.world.nations[nationId];
  if (nation) announce(game, nation, spec);
}

// --------------------------------------------------------- ARABULUCULUK ---

/**
 * `side` gözünden, `other` ile beyaz barış `mediator`ın aracılığıyla kabul
 * mi? Birim savaş skorudur: masada tuttuğu (eksi), yorgunluğun hoşgörüsü ve
 * aracının ağırlığı (artı). Toplam ≥ 0 kabul.
 */
export function mediationVerdict(world, side, other, mediator, turn = world.turn ?? 0) {
  const parts = [];
  const push = (label, value) => { if (Math.abs(value) >= 0.05) parts.push({ label, value }); };
  const hope = warExpectation(world, side.id, other.id);
  push(hope > 0 ? 'What they hold at the table' : 'They are losing', -hope);
  push('War weariness', acceptanceTolerance(world, side.id, other.id));
  push(`${mediator.name}'s good offices`, MEDIATION.TOLERANCE + regardOf(world, side.id, mediator.id, turn) / MEDIATION.REGARD_DIV);
  let sum = 0;
  for (const part of parts) sum += part.value;
  return { accept: sum >= 0, sum, threshold: 0, parts };
}

function cooldownOf(me, a, b, turn) {
  return (me?.treaties ?? []).find((t) => t.type === 'MEDIATED' && (t.until ?? Infinity) > turn
    && ((t.partner === a && t.other === b) || (t.partner === b && t.other === a))) ?? null;
}

/** Aracı neden olamayız (`a` ile `b` savaşta, biz üçüncü taraf). */
export function mediationBlockers(world, me, a, b, turn = world.turn ?? 0) {
  if (!me?.alive || !a?.alive || !b?.alive) return ['No such nation'];
  if (a.id === me.id || b.id === me.id) return ['We are a party to this war'];
  if (!atWar(world, a.id, b.id)) return ['They are not at war'];
  const out = [];
  for (const x of [a, b]) {
    if (alliedPair(me, x.id) || vassalBond(world, me.id, x.id, turn) || guaranteeOf(me, x.id)) {
      out.push(`We stand by ${x.name}: neither side takes us for a broker`);
      break;
    }
  }
  const locked = talksLockedFor(world, a.id, b.id);
  if (locked > 0) out.push(`Talks open after ${locked} more weeks of war`);
  if (cooldownOf(me, a.id, b.id, turn)) out.push('We offered our services recently');
  if ((me.power ?? 0) < MEDIATION.COST) out.push(`Needs ${MEDIATION.COST} political power`);
  return out;
}

/** Başarının ödülü: aracıya prestij, iki tarafın defterine +15, tarih. */
function brokered(game, mediator, a, b, turn) {
  const world = game.world;
  mediator.prestige = (mediator.prestige ?? 0) + MEDIATION.PRESTIGE;
  deed(world, a.id, mediator.id, 'mediated_war', turn);
  deed(world, b.id, mediator.id, 'mediated_war', turn);
  noteDiplomacy(game, {
    tier: 2, title: `${mediator.name} brokers peace between ${a.name} and ${b.name}`,
    detail: 'A white peace: the borders stand as they were.', actors: [mediator.id, a.id, b.id],
    key: `mediate:${Math.min(a.id, b.id)}:${Math.max(a.id, b.id)}`,
  });
  tellPlayer(game, mediator.id, {
    kind: 'PEACE', tier: TIER.MAJOR, key: `mediate:${a.id}:${b.id}`,
    title: `We brokered peace between ${a.name} and ${b.name}`,
    detail: `Prestige +${MEDIATION.PRESTIGE}; both sides remember it (relations +15).`,
  });
}

/** Aracı ol: iki taraf da beyaz barışı kabul ederse barış; 25 SG yalnız denenirse. */
export function mediateWar(game, me, aId, bId) {
  const world = game.world;
  const turn = turnOf(game);
  const a = world.nations[aId];
  const b = world.nations[bId];
  const blockers = mediationBlockers(world, me, a, b, turn);
  if (blockers.length) return { ok: false, reason: blockers[0] };
  const va = mediationVerdict(world, a, b, me, turn);
  const vb = mediationVerdict(world, b, a, me, turn);
  me.power -= MEDIATION.COST;
  (me.treaties ??= []).push({ type: 'MEDIATED', partner: aId, other: bId, until: turn + MEDIATION.COOLDOWN });
  if (!va.accept || !vb.accept) {
    const refuser = !va.accept ? a : b;
    const verdict = !va.accept ? va : vb;
    tellPlayer(game, me.id, {
      kind: 'DIPLOMACY', tier: TIER.IMPORTANT, key: `mediate:${aId}:${bId}`,
      title: `${refuser.name} will not hear of peace`,
      detail: `${verdict.parts.map((p) => `${p.label} ${signed(p.value, 0)}`).join(' · ')}.`,
    });
    return { ok: false, reason: `${refuser.name} refuses (${signed(verdict.sum, 0)})` };
  }
  if (!signPeace(game, aId, bId, WHITE, { consent: true })) return { ok: false, reason: 'The peace could not be signed' };
  brokered(game, me, a, b, turn);
  game.emit?.('diplomacy');
  return { ok: true, text: `Peace between ${a.name} and ${b.name}.` };
}

/**
 * YZ: savaşta olmayan büyük güç, bir yılı aşmış ve skoru ±10 içinde donmuş
 * savaşa savaş başına bir kez aracı olur (en eski savaş önce). Taraflardan
 * biri oyuncuysa teklif masaya düşer; oyuncu cevap verir.
 */
function aiMediation(game, turn) {
  const world = game.world;
  const player = playerOf(game);
  const wars = [];
  const n = world.nations.length;
  for (let a = 0; a < n; a++) {
    if (!world.nations[a]?.alive) continue;
    for (let b = a + 1; b < n; b++) {
      if (!world.nations[b]?.alive || !atWar(world, a, b)) continue;
      const since = relation(world, a, b)?.since ?? turn;
      if (turn - since < MEDIATION.AI_MIN_WEEKS) continue;
      if (Math.abs(warScore(world, a, b)) > MEDIATION.AI_MAX_SCORE) continue;
      wars.push({ a, b, since });
    }
  }
  if (!wars.length) return;
  wars.sort((x, y) => x.since - y.since || x.a - y.a || x.b - y.b);
  const great = scoreboard(world).slice(0, MEDIATION.AI_GREAT_POWERS).map((row) => row.nation).sort((x, y) => x.id - y.id);
  const done = new Set();
  for (const g of great) {
    if (!g.alive || g.id === player || (g.power ?? 0) < MEDIATION.AI_MIN_POWER || hostileWithAnyone(world, g.id)) continue;
    for (const w of wars) {
      const key = `${w.a}:${w.b}`;
      if (done.has(key)) continue;
      const a = world.nations[w.a];
      const b = world.nations[w.b];
      if (mediationBlockers(world, g, a, b, turn).length) continue;
      const mine = w.a === player ? a : w.b === player ? b : null;
      if (mine) {
        const enemy = mine === a ? b : a;
        if (!mediationVerdict(world, enemy, mine, g, turn).accept) continue;
        if (!DIP_AI.proposals || !proposalGate(world, player, g.id, 'MEDIATION', turn)) continue;
        g.power -= MEDIATION.COST;
        (g.treaties ??= []).push({ type: 'MEDIATED', partner: w.a, other: w.b, until: turn + MEDIATION.COOLDOWN });
        const rec = pushProposal(world, { treaty: 'MEDIATION', from: g.id, to: player, enemy: enemy.id }, turn);
        announce(game, mine, {
          kind: 'DIPLOMACY', tier: TIER.IMPORTANT, key: `dip-req:${rec.id}`, ttl: 0, leader: g.id,
          title: `${g.name} offers to broker peace with ${enemy.name}`,
          detail: `A white peace: the borders stand as they were. ${enemy.name} would accept. Answer in Diplomacy (P) within ${rec.expires - turn} weeks.`,
        });
        done.add(key);
        break;
      }
      if (!mediationVerdict(world, a, b, g, turn).accept || !mediationVerdict(world, b, a, g, turn).accept) continue;
      mediateWar(game, g, w.a, w.b);
      done.add(key);
      break;
    }
  }
}

registerDeskHandler('proposal:MEDIATION', {
  invalid(game, rec) {
    const world = game.world;
    if (!world.nations[rec.from]?.alive) return 'the broker is gone';
    if (!world.nations[rec.enemy]?.alive || !atWar(world, rec.to, rec.enemy)) return 'the war is over';
    return null;
  },
  answer(game, rec, choice, turn, via) {
    const world = game.world;
    const mediator = world.nations[rec.from];
    const me = world.nations[rec.to];
    const enemy = world.nations[rec.enemy];
    dropPending(world, rec.id);
    dismissFor(game, rec);
    if (choice !== 'accept') {
      deed(world, rec.from, rec.to, 'declined_offer', turn);
      if (via === 'ministry') noteDelegated(game, me, 'diplomacy', `Ministry: ${mediator.name}'s offer to broker peace declined.`, 'We expect more from this war.');
      return { ok: true, text: `Declined. ${mediator.name} takes it as a rebuff (relations −10).` };
    }
    const theirs = mediationVerdict(world, enemy, me, mediator, turn);
    if (!theirs.accept) return { ok: false, reason: `${enemy.name} no longer accepts (${signed(theirs.sum, 0)})` };
    if (!signPeace(game, me.id, enemy.id, WHITE, { consent: true })) return { ok: false, reason: 'The peace could not be signed' };
    brokered(game, mediator, me, enemy, turn);
    if (via === 'ministry') noteDelegated(game, me, 'diplomacy', `Ministry: peace with ${enemy.name}, brokered by ${mediator.name}.`, 'The war had stalled.');
    game.emit?.('diplomacy');
    return { ok: true, text: `Peace with ${enemy.name}.` };
  },
  ministry(game, nation, rec, turn) {
    const world = game.world;
    const mediator = world.nations[rec.from];
    const enemy = world.nations[rec.enemy];
    return mediator && enemy && mediationVerdict(world, nation, enemy, mediator, turn).accept ? 'accept' : 'decline';
  },
  view(world, me, rec, turn) {
    const mediator = world.nations[rec.from];
    const enemy = world.nations[rec.enemy];
    const ours = mediator && enemy ? mediationVerdict(world, me, enemy, mediator, turn) : null;
    return {
      topic: 'peace',
      title: `${mediator?.name} offers to broker peace with ${enemy?.name}`,
      body: `A white peace: occupied land returns, nobody pays. Our counsel: ${ours ? ours.parts.map((p) => `${p.label} ${signed(p.value, 0)}`).join(' · ') : '—'}.`,
      onTimeout: 'lapses (−10)',
      options: [
        { choice: 'accept', label: 'Make peace', enabled: true, tip: `The war with ${enemy?.name} ends where it stands; both sides return what they occupy. ${mediator?.name} gains prestige; we remember the service (+15).` },
        { choice: 'decline', label: 'Fight on', enabled: true, tip: `${mediator?.name} takes it as a rebuff (relations −10).` },
      ],
    };
  },
});

/** Dosyada: hedefin savaşları ve her birine aracılığın hükmü. */
export function mediationView(world, me, target, turn = world.turn ?? 0) {
  const rows = [];
  for (const other of world.nations) {
    if (!other.alive || other.id === target.id || other.id === me.id || !atWar(world, target.id, other.id)) continue;
    const blockers = mediationBlockers(world, me, target, other, turn);
    const theirs = mediationVerdict(world, target, other, me, turn);
    const others = mediationVerdict(world, other, target, me, turn);
    rows.push({
      enemyId: other.id, enemyName: other.name, blockers, target: theirs, enemy: others,
      accept: theirs.accept && others.accept, cost: MEDIATION.COST,
    });
  }
  return rows.sort((x, y) => x.enemyId - y.enemyId);
}

// ------------------------------------------------------------- HAFTALIK ---

/**
 * §21'in haftalık girişi (turn.js, runForeignPolicy'den sonra). Kollar
 * kapalıyken ve dünyada §21 kaydı yokken hiçbir şey değişmez.
 */
export function runStatecraft(game) {
  runAccords(game);
  runIntrigue(game);
  runMinorityPacts(game);
  runSovereignty(game);
  const turn = turnOf(game);
  if (turn % QUARTER !== STATECRAFT_OFFSET) return;
  if (DIP_AI.mediation) aiMediation(game, turn);
}


// ------------------------------------------------------------- GÖRÜNÜM ---

/**
 * Dosyanın §21 eylemlerinin tek dökümü (diplomacyView.dossierView çağırır):
 * her kutu hükmü, engeli ve önizlemesiyle. Ekran sayı üretmez (ilke 2).
 */
export function statecraftView(world, me, target, turn = world.turn ?? 0) {
  return {
    accords: accordsView(world, me, target, turn),
    intrigue: intrigueView(world, me, target, turn),
    minority: minorityView(world, me, target, turn),
    sovereignty: sovereigntyView(world, me, target, turn),
    mediation: mediationView(world, me, target, turn),
    neutral: isNeutral(target),
  };
}

/** Taahhüt panelinin §21 satırları: ad, kısa durum, tür. */
export function statecraftCommitments(world, me, turn = world.turn ?? 0) {
  const name = (id) => world.nations[id]?.name ?? '?';
  const yearsLeft = (until) => {
    const w = Math.max(0, until - turn);
    return w >= 52 ? `${Math.floor(w / 52)}y left` : `${w}w left`;
  };
  const trade = tradePactsOf(me, turn).map((t) => ({ id: t.partner, name: name(t.partner), text: yearsLeft(t.until) }));
  const subsidies = subsidiesGiven(me).map((t) => ({ id: t.partner, name: name(t.partner), text: `≈${subsidyAmount(me).toFixed(1)} IC/wk` }));
  const subsidisedBy = world.nations.filter((n) => n.alive && n.id !== me.id && subsidyOf(n, me.id))
    .map((n) => ({ id: n.id, name: n.name, text: `≈${subsidyAmount(n).toFixed(1)} IC/wk to us` }));
  const arms = armsDealsOf(me).map((t) => ({ id: t.partner, name: name(t.partner), mode: t.mode, text: `${t.mode === 'sell' ? 'sale' : 'lend'} · ≈${(t.last ?? 0).toFixed(0)} IC/wk` }));
  const armedBy = world.nations.filter((n) => n.alive && n.id !== me.id && armsDealOf(n, me.id))
    .map((n) => ({ id: n.id, name: n.name, text: armsDealOf(n, me.id).mode === 'sell' ? 'sells us arms' : 'lends us arms' }));
  const access = accessesOf(world, me, turn);
  const minority = minorityPactsOf(me, turn).map((t) => ({
    id: t.partner, name: name(t.partner), culture: t.culture, role: t.role,
    text: `${t.role === 'host' ? 'we protect' : 'they protect'} the ${world.cultures?.[t.culture]?.name ?? 'people'}`,
  }));
  const covert = covertOpsOf(me).map((t) => ({
    id: t.partner, name: name(t.partner), type: t.type,
    text: t.type === 'FUNDING' ? `funding the ${PARTIES[t.party]?.name ?? t.party}` : `stirring the ${world.cultures?.[t.culture]?.name ?? 'kin'}`,
  }));
  return {
    trade, subsidies, subsidisedBy, arms, armedBy, minority, covert,
    accessHeld: access.held.map((a) => ({ id: a.id, name: name(a.id), text: a.entry.revoked ? `leave in ${Math.max(0, a.entry.until - turn)}w` : yearsLeft(a.entry.until) })),
    accessGiven: access.given.map((a) => ({ id: a.id, name: name(a.id), text: a.entry.revoked ? `leaving in ${Math.max(0, a.entry.until - turn)}w` : yearsLeft(a.entry.until) })),
    neutrality: neutralityView(world, me, turn),
  };
}
