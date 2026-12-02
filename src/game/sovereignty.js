// EGEMENLİK İŞLERİ — boyun eğme talebi, tarafsızlık ve toprak satın alma
// (TASARIM §21).
//
// BOYUN EĞME: toprak talebinin vassallık hâli ("vassalım ol ya da savaş";
// Kore 1905, Arnavutluk 1939). Hüküm talebin terazisidir (pacts.demandVerdict:
// üstünlük, irade, yorgunluk, ilişki) artı egemenliğin ağırlığı. Kabulde
// VASSALIZE (barış masasının kaydıyla aynı), retde bir yıllık bedava gerekçe.
//
// TARAFSIZLIK: ulusal duruş (`nation.neutrality`, kayıtta). İttifak, garanti ve
// saldırı savaşı yok (alliances, pacts, diplomacy kapıları); tarafsıza saldıran
// pakt ihlali kadar şöhret öder (diplomacy.violateNeutrality), saldıran YZ
// tarafsız hedefi az seçer (ai.js), tarafsızın ihracatı çekicidir.
//
// TOPRAK SATIN ALMA: fondan bir il (Danimarka Antilleri 1917). Fiyat ilin iki
// yıllık çıktısıdır; satıcının hükmü yoksulluk ve dostlukla satar.
//
// Katman: game — DOM yok, oyunun zarı çekilmez.

import {
  attackerCount, declareWar, nationStrength, truceLeft, warBlockers,
} from './diplomacy.js';
import { alliesOf } from './alliances.js';
import { neighboursOf } from './accords.js';
import { demandCandidates, dismissFor, resolvePending } from './pacts.js';
import { capitalProvinceOf, invalidateWarCosts, realmShare } from './peace.js';
import { addInfamy, provinceAnnexInfamy } from './infamy.js';
import { provinceOutputOf } from './econ/output.js';
import { canSpend } from './econ/investment.js';
import { settle } from './treasury.js';
import { registerModifierSource } from './modifiers.js';
import { scoreboard } from './hegemony.js';
import { TIER, announce, remember } from './chronicle.js';
import { calendarYear } from './calendar.js';
import { noteDelegated } from './delegation.js';
import {
  alliedPair, cbOf, deed, defendersOf, dropPending, guaranteeBond, guaranteesGiven, hostilePair, hostileWithAnyone,
  isNeutral, napOf, noteDiplomacy, overlordIdOf, proposalGate, pushPending, pushProposal, regardOf,
  registerDeskHandler, removeTreaty,
} from './relations.js';
import {
  DEMAND, DIP_AI, NEUTRALITY, PURCHASE, QUARTER, READ, STATECRAFT_OFFSET, SUBMISSION, WAR_GATE,
} from './dipDefs.js';

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const turnOf = (game) => game.turns?.turn ?? game.world.turn ?? 0;
const playerOf = (game) => game.turns?.playerNation ?? -1;
const nameOf = (world, id) => world.nations[id]?.name ?? '?';
const signed = (v, digits = 1) => {
  const r = Number(v.toFixed(digits));
  return `${r >= 0 ? '+' : '−'}${Math.abs(r).toFixed(digits)}`;
};
const partsText = (verdict) => verdict.parts.map((p) => `${p.label} ${signed(p.value)}`).join(' · ') || 'nothing either way';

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

function foreignPolicyBlockers(world, a, b, turn) {
  const out = [];
  const lordA = overlordIdOf(world, a.id, turn);
  const lordB = overlordIdOf(world, b.id, turn);
  if (lordA >= 0 && lordA !== b.id) out.push(`Our foreign policy belongs to ${nameOf(world, lordA)}`);
  if (lordB >= 0 && lordB !== a.id) out.push(`Their foreign policy belongs to ${nameOf(world, lordB)}`);
  return out;
}

/** İlk sekiz büyük güç (boyun eğmez, YZ arabuluculuğu ve tarafsızlık okur). */
function greatPowers(world) {
  return new Set(scoreboard(world).slice(0, 8).map((row) => row.nation.id));
}

// ------------------------------------------------------- BOYUN EĞME ---

/** S_b + 0.5 × arkasındakiler (a hariç): talebin paydası (pacts.backedStrength). */
function backedStrength(world, bId, excludeId, turn) {
  let sum = 0;
  for (const { id } of defendersOf(world, bId, null, turn)) {
    if (id !== excludeId) sum += nationStrength(world, world.nations[id]);
  }
  return nationStrength(world, world.nations[bId]) + WAR_GATE.ALLY_WEIGHT * sum;
}

export function submissionRatio(world, a, b, turn = world.turn ?? 0) {
  return nationStrength(world, a) / Math.max(1, backedStrength(world, b.id, a.id, turn));
}

/** Hedefin (`b`) gözünden: boyun eğer mi? Toplam ≥ 0 eğer. */
export function submissionVerdict(world, b, a, turn = world.turn ?? 0) {
  const parts = [];
  const push = (label, value) => { if (Math.abs(value) >= 0.005) parts.push({ label, value }); };
  push('Overmatch', Math.log2(Math.max(1e-6, submissionRatio(world, a, b, turn))) - 1);
  push('Their will', -2 * ((b.warSupport ?? 0.5) - 0.4));
  push('Their exhaustion', b.politics?.exhaustion ?? 0);
  push('Relations', regardOf(world, b.id, a.id, turn) / READ.DEMAND_DIV);
  push('Sovereignty', SUBMISSION.SOVEREIGNTY);
  const sum = parts.reduce((s, p) => s + p.value, 0);
  return { yield: sum >= 0, sum, threshold: 0, parts };
}

function pendingBetween(world, a, b) {
  return (world.diplo?.pending ?? []).find((rec) => (rec.kind === 'demand' || rec.kind === 'submission')
    && ((rec.from === a && rec.to === b) || (rec.from === b && rec.to === a))) ?? null;
}

export function submissionBlockers(world, a, b, turn = world.turn ?? 0) {
  if (!a?.alive || !b?.alive || a.id === b.id) return ['No such nation'];
  const out = [];
  if (!neighboursOf(world)[a.id]?.[b.id]) out.push('Only a neighbour can be made to submit');
  if (hostilePair(world, a.id, b.id)) out.push('We are already at war or under ultimatum');
  const truce = truceLeft(world, a.id, b.id, turn);
  if (truce > 0) out.push(`Truce: ${truce} more weeks`);
  if (alliedPair(a, b.id)) out.push('We are allied');
  if (napOf(a, b.id, turn)) out.push('A non-aggression pact binds us');
  if (guaranteeBond(world, a.id, b.id)) out.push('A guarantee binds us');
  const lordB = overlordIdOf(world, b.id, turn);
  if (lordB === a.id) out.push('They are already our vassal');
  else if (lordB >= 0) out.push(`They are ${nameOf(world, lordB)}'s vassal`);
  const lordA = overlordIdOf(world, a.id, turn);
  if (lordA >= 0) out.push(`Our foreign policy belongs to ${nameOf(world, lordA)}`);
  if (isNeutral(a)) out.push('We are neutral: renounce neutrality first');
  if (pendingBetween(world, a.id, b.id)) out.push('A demand is already on the table');
  if (cbOf(a, b.id, turn)) out.push('We already hold a cause for war against them');
  const ratio = submissionRatio(world, a, b, turn);
  if (ratio < SUBMISSION.RATIO) out.push(`They are not weak enough: ×${ratio.toFixed(1)} of the ×${SUBMISSION.RATIO} needed against them and those behind them`);
  if ((a.power ?? 0) < SUBMISSION.COST) out.push(`Needs ${SUBMISSION.COST} political power`);
  if ((a.politics?.exhaustion ?? 0) > DEMAND.MAX_EXHAUSTION) out.push('Our people are too war-weary to threaten war');
  if (attackerCount(world, b.id) >= DEMAND.MAX_TARGET_ATTACKERS) out.push('Three nations are already at war with them');
  return out;
}

function applySubmission(game, a, b, turn) {
  const world = game.world;
  (b.treaties ??= []).push({ type: 'VASSALIZE', partner: a.id, since: turn, autonomy: 0 });
  deed(world, b.id, a.id, 'demanded_submission', turn);
  deed(world, b.id, a.id, 'vassalized', turn);
  remember(a, turn, 'vassalized', b.id);
  a.prestige = (a.prestige ?? 0) + SUBMISSION.PRESTIGE;
  b.prestige = Math.max(0, (b.prestige ?? 0) - SUBMISSION.PRESTIGE);
  if (isNeutral(b)) b.neutrality = null;
  game.renderer?.invalidateCache?.();
  noteDiplomacy(game, {
    tier: 2, title: `${b.name} submits to ${a.name}`,
    detail: 'It becomes a vassal without a war.', actors: [a.id, b.id], key: `submit:${a.id}:${b.id}`,
  });
  tellPlayer(game, a.id, {
    kind: 'DIPLOMACY', tier: TIER.MAJOR, key: `demand-out:${b.id}`,
    title: `${b.name} submits to us`,
    detail: `They are our vassal: they pay tribute and follow our foreign policy. Prestige +${SUBMISSION.PRESTIGE}; their autonomy decides how long it lasts.`,
  });
  tellPlayer(game, b.id, {
    kind: 'PEACE', tier: TIER.MAJOR, key: `demand-in:${a.id}`,
    title: `We submitted to ${a.name}`,
    detail: 'We are their vassal: our foreign policy is theirs. If their strength fails, our autonomy may grow until we can break free.',
  });
  game.emit?.('diplomacy');
}

function grantSubmissionCause(world, a, b, turn) {
  removeTreaty(a, 'CB', b.id);
  (a.treaties ??= []).push({ type: 'CB', partner: b.id, since: turn, expires: turn + SUBMISSION.CB_WEEKS, province: null, submission: true });
}

/** YZ isteyen reddi izler (oran ≥ 1.5 ve kapı açık) ya da geri adım atar. */
function followSubmission(game, a, b, turn) {
  const world = game.world;
  if (submissionRatio(world, a, b, turn) >= DEMAND.FOLLOW_RATIO && !warBlockers(world, a.id, b.id, turn, 'demand').length
    && declareWar(game, a.id, b.id, { reason: 'demand', goal: null })) {
    removeTreaty(a, 'CB', b.id);
    return 'war';
  }
  a.prestige = Math.max(0, (a.prestige ?? 0) - SUBMISSION.PRESTIGE);
  b.prestige = (b.prestige ?? 0) + SUBMISSION.PRESTIGE;
  removeTreaty(a, 'CB', b.id);
  noteDiplomacy(game, { tier: 1, title: `${a.name} backs down from ${b.name}`, actors: [a.id, b.id], key: `submit:${a.id}:${b.id}` });
  tellPlayer(game, b.id, {
    kind: 'DIPLOMACY', tier: TIER.MAJOR, key: `demand-in:${a.id}`,
    title: `${a.name} backs down`, detail: `Our refusal stood: prestige +${SUBMISSION.PRESTIGE}.`,
  });
  return 'backed';
}

/**
 * "Vassalım ol ya da savaş." 40 SG ve +4 şöhret peşin. YZ hedef hemen
 * karar verir; oyuncu hedefe dört haftalık durduran kart düşer.
 * @returns {'yielded'|'refused'|'pending'|'war'|'backed'|null}
 */
export function issueSubmission(game, a, bId) {
  const world = game.world;
  const turn = turnOf(game);
  const b = world.nations[bId];
  if (submissionBlockers(world, a, b, turn).length) return null;
  a.power -= SUBMISSION.COST;
  addInfamy(a, SUBMISSION.INFAMY);
  noteDiplomacy(game, { tier: 1, title: `${a.name} demands the submission of ${b.name}`, actors: [a.id, bId], key: `submit:${a.id}:${bId}` });
  const verdict = submissionVerdict(world, b, a, turn);
  if (bId === playerOf(game)) {
    const rec = pushPending(world, { kind: 'submission', from: a.id, to: bId, turn, expires: turn + SUBMISSION.WINDOW, answer: null });
    const delegated = Boolean(b.delegation?.diplomacy);
    announce(game, b, {
      kind: 'CRISIS', tier: TIER.MAJOR, key: `demand:${rec.id}`, halt: !delegated, urgent: !delegated, ttl: 0, leader: a.id,
      title: `${a.name} demands our submission`,
      detail: `Become their vassal, or refuse and they hold a free cause for war for a year. Unanswered in ${SUBMISSION.WINDOW} weeks, the cabinet decides: ${verdict.yield ? 'submit' : 'refuse'} (${partsText(verdict)}). Answer in Diplomacy (P).`,
    });
    game.emit?.('diplomacy');
    return 'pending';
  }
  if (verdict.yield) {
    applySubmission(game, a, b, turn);
    return 'yielded';
  }
  deed(world, b.id, a.id, 'demanded_submission', turn);
  grantSubmissionCause(world, a, b, turn);
  if (a.id === playerOf(game)) {
    announce(game, a, {
      kind: 'DIPLOMACY', tier: TIER.MAJOR, key: `demand-out:${b.id}`,
      title: `${b.name} refuses to submit`,
      detail: `We hold a free cause for war against them for ${SUBMISSION.CB_WEEKS} weeks. If we let it lapse, we have backed down.`,
    });
    game.emit?.('diplomacy');
    return 'refused';
  }
  return followSubmission(game, a, b, turn);
}

/**
 * YZ (ai.js, kol `submission`): hakkımız olan il yoksa ve hedef destekleriyle
 * 3 kat zayıfsa savaş yerine boyun eğme talebi. Büyük güç boyun eğmez.
 */
export function aiSubmission(game, nation, target) {
  const world = game.world;
  const turn = turnOf(game);
  if ((nation.power ?? 0) < SUBMISSION.COST) return false;
  if (demandCandidates(world, nation.id, target.id).length) return false;
  if (greatPowers(world).has(target.id)) return false;
  if (submissionRatio(world, nation, target, turn) < SUBMISSION.AI_RATIO) return false;
  if (submissionBlockers(world, nation, target, turn).length) return false;
  const outcome = issueSubmission(game, nation, target.id);
  if (outcome) {
    noteDelegated(game, nation, 'diplomacy', `Ministry: we demanded the submission of ${target.name}.`, 'They are far weaker and have no one strong behind them.');
  }
  return Boolean(outcome);
}

registerDeskHandler('submission', {
  invalid(game, rec) {
    const world = game.world;
    if (!world.nations[rec.from]?.alive) return 'the claimant is gone';
    if (hostilePair(world, rec.from, rec.to)) return 'we are already at war';
    const lord = overlordIdOf(world, rec.to);
    if (lord >= 0 && lord !== rec.from) return 'we are no longer free to answer';
    if (lord === rec.from) return 'we are already their vassal';
    return null;
  },
  answer(game, rec, choice, turn, via) {
    const world = game.world;
    const me = world.nations[rec.to];
    const from = world.nations[rec.from];
    if (choice === 'yield') {
      dropPending(world, rec.id);
      dismissFor(game, rec);
      applySubmission(game, from, me, turn);
      if (via === 'ministry') noteDelegated(game, me, 'diplomacy', `Ministry: we submitted to ${from.name}.`, 'A war against them could not be won.');
      return { ok: true, text: `We are ${from.name}'s vassal.` };
    }
    rec.answer = 'refuse';
    deed(world, me.id, from.id, 'demanded_submission', turn);
    dismissFor(game, rec);
    announce(game, me, {
      kind: 'DIPLOMACY', tier: TIER.MAJOR, key: `demand-in:${from.id}`,
      title: `We refuse to submit to ${from.name}`,
      detail: `They hold a free cause for war for ${SUBMISSION.CB_WEEKS} weeks. Within days they must decide: war, or back down.`,
    });
    if (via === 'ministry') noteDelegated(game, me, 'diplomacy', `Ministry: we refused ${from.name}'s demand for submission.`, 'Our independence is not for sale.');
    game.emit?.('diplomacy');
    return { ok: true, text: 'Refused.' };
  },
  followUp(game, rec, turn) {
    const world = game.world;
    dropPending(world, rec.id);
    const from = world.nations[rec.from];
    const to = world.nations[rec.to];
    if (!from?.alive || !to?.alive) return;
    grantSubmissionCause(world, from, to, turn);
    followSubmission(game, from, to, turn);
  },
  ministry(game, nation, rec, turn) {
    const from = game.world.nations[rec.from];
    return from && submissionVerdict(game.world, nation, from, turn).yield ? 'yield' : 'refuse';
  },
  expire(game, rec, turn) {
    const world = game.world;
    const me = world.nations[rec.to];
    const from = world.nations[rec.from];
    const verdict = submissionVerdict(world, me, from, turn);
    resolvePending(game, rec.id, verdict.yield ? 'yield' : 'refuse', { via: 'timeout' });
    if (me.id === playerOf(game)) {
      game.turns?.addLog?.(`The cabinet answered ${from.name}'s demand: ${verdict.yield ? 'we submit' : 'we refuse'}.`, { kind: 'DIPLOMACY', tier: TIER.IMPORTANT });
    }
  },
  view(world, me, rec, turn) {
    const from = world.nations[rec.from];
    const verdict = submissionVerdict(world, me, from, turn);
    const behind = defendersOf(world, me.id, null, turn).map((d) => world.nations[d.id]?.name).filter(Boolean);
    const capital = capitalProvinceOf(world, from?.id);
    return {
      topic: 'vassal',
      title: `${from?.name} demands our submission`,
      body: `${behind.length ? `Behind us: ${behind.join(', ')}. ` : 'Nobody stands behind us. '}If we refuse, ${from?.name} holds a free cause for war for ${SUBMISSION.CB_WEEKS} weeks.`,
      onTimeout: `the cabinet would ${verdict.yield ? 'submit' : 'refuse'} (${signed(verdict.sum)})`,
      tile: capital?.center ? { q: capital.center.q, r: capital.center.r } : null,
      options: [
        { choice: 'yield', label: 'Submit', enabled: true, tip: `We become ${from?.name}'s vassal: tribute, and our foreign policy is theirs. No war.` },
        { choice: 'refuse', label: 'Refuse', enabled: true, tip: `The cabinet's verdict: ${verdict.yield ? 'submit' : 'refuse'} ${signed(verdict.sum)} — ${partsText(verdict)}.` },
      ],
    };
  },
});

// ---------------------------------------------------------- TARAFSIZLIK ---

registerModifierSource((nation) => (isNeutral(nation)
  ? [{ label: 'Neutrality', effects: { exportIncome: NEUTRALITY.EXPORT } }] : []));

export function neutralityBlockers(world, me, turn = world.turn ?? 0) {
  if (!me?.alive) return ['No such nation'];
  if (isNeutral(me)) return ['We are already neutral'];
  const out = [];
  if (alliesOf(me).length) out.push('A neutral state has no allies: end our alliances first');
  if (guaranteesGiven(me).length) out.push('A neutral state guarantees no one: revoke our guarantees first');
  const lord = overlordIdOf(world, me.id, turn);
  if (lord >= 0) out.push(`Our foreign policy belongs to ${nameOf(world, lord)}`);
  if (hostileWithAnyone(world, me.id)) out.push('Not while we are at war or under ultimatum');
  if (me.rivalChosen != null) out.push('Clear our declared rival first');
  const lock = me.neutrality?.lockUntil ?? 0;
  if (lock > turn) out.push(`We renounced neutrality: locked until ${calendarYear(lock)}`);
  if ((me.power ?? 0) < NEUTRALITY.COST) out.push(`Needs ${NEUTRALITY.COST} political power`);
  return out;
}

export function declareNeutrality(game, me) {
  const world = game.world;
  const turn = turnOf(game);
  const blockers = neutralityBlockers(world, me, turn);
  if (blockers.length) return { ok: false, reason: blockers[0] };
  me.power -= NEUTRALITY.COST;
  me.neutrality = { since: turn, lockUntil: null };
  noteDiplomacy(game, { tier: 1, title: `${me.name} declares its neutrality`, actors: [me.id], key: `neutral:${me.id}` });
  tellPlayer(game, me.id, {
    kind: 'DIPLOMACY', tier: TIER.MAJOR, key: 'neutrality',
    title: 'We declare our neutrality',
    detail: `No alliances and no wars of our own making. Whoever attacks us pays +${NEUTRALITY.VIOLATION} infamy and our people rally; our exports draw buyers (+${Math.round(NEUTRALITY.EXPORT * 100)}%).`,
  });
  game.emit?.('diplomacy');
  return { ok: true };
}

export function renounceNeutrality(game, me) {
  const turn = turnOf(game);
  if (!isNeutral(me)) return { ok: false, reason: 'We are not neutral' };
  me.neutrality = { since: null, lockUntil: turn + NEUTRALITY.LOCK };
  me.prestige = Math.max(0, (me.prestige ?? 0) - NEUTRALITY.LEAVE_PRESTIGE);
  noteDiplomacy(game, { tier: 1, title: `${me.name} renounces its neutrality`, actors: [me.id], key: `neutral:${me.id}` });
  tellPlayer(game, me.id, {
    kind: 'DIPLOMACY', tier: TIER.IMPORTANT, key: 'neutrality',
    title: 'We renounce our neutrality',
    detail: `Prestige −${NEUTRALITY.LEAVE_PRESTIGE}. We may not declare it again until ${calendarYear(turn + NEUTRALITY.LOCK)}.`,
  });
  game.emit?.('diplomacy');
  return { ok: true };
}

/** Saldıran YZ'nin hedef puanı çarpanı (ai.js): tarafsız hedef az seçilir. */
export function neutralTargetWeight(target) {
  return DIP_AI.neutrality && isNeutral(target) ? NEUTRALITY.AI_TARGET : 1;
}

/**
 * YZ: barışçıl mizaçlı (saldırganlık ≤ 0.9), müttefiksiz, gücü dünya
 * ortancasının altında ve bir büyük güce komşu küçük devlet tarafsızlık ilan
 * eder (tampon devlet: İsviçre, Belçika). Büyüyünce (ortancayı geçince) bırakır.
 */
function aiNeutrality(game, turn) {
  const world = game.world;
  const player = playerOf(game);
  const alive = world.nations.filter((n) => n.alive);
  const strengths = alive.map((n) => nationStrength(world, n)).sort((a, b) => a - b);
  const median = strengths[Math.floor(strengths.length / 2)] ?? 0;
  const great = greatPowers(world);
  for (const nation of alive) {
    if (nation.id === player) continue;
    const strength = nationStrength(world, nation);
    if (isNeutral(nation)) {
      if (overlordIdOf(world, nation.id, turn) >= 0) nation.neutrality = null;
      else if (strength >= median) renounceNeutrality(game, nation);
      continue;
    }
    if ((nation.aggression ?? 1) > 0.9 || strength >= NEUTRALITY.AI_SMALL * median) continue;
    if (neutralityBlockers(world, nation, turn).length) continue;
    const buffer = [...great].some((id) => id !== nation.id && world.contacts?.[nation.id]?.[id]);
    if (buffer) declareNeutrality(game, nation);
  }
}

// ------------------------------------------------------ TOPRAK SATIN ALMA ---

/** İlin fiyatı (IC): iki yıllık çıktısı × (1 + 4 × payı). */
export function provincePrice(world, province) {
  const owner = world.nations[province?.owner];
  if (!owner) return Infinity;
  const output = provinceOutputOf(province, owner).total;
  const share = realmShare(world, province);
  return Math.max(10, Math.round(output * PURCHASE.WEEKS * (1 + 4 * share)));
}

/**
 * Satılabilecek iller: onların, bize komşu, başkent olmayan ve çoğunluğu onların
 * kendi halkı OLMAYAN (kendi halkının yurdu satılık değildir); hakkımız olanlar
 * önce, sonra ucuz.
 */
export function purchaseCandidates(world, buyer, seller) {
  const mine = new Set();
  let count = 0;
  for (const province of world.provinces ?? []) {
    if (province.owner === buyer.id) for (const id of province.neighbors ?? []) mine.add(id);
    if (province.owner === seller.id && province.econ) count++;
  }
  if (count <= 1) return [];
  const capital = capitalProvinceOf(world, seller.id);
  const claims = new Set(buyer.claims ?? []);
  const out = [];
  for (const province of world.provinces ?? []) {
    if (province.owner !== seller.id || !province.econ || !province.center || province === capital || !mine.has(province.id)) continue;
    if (province.culture === seller.culture) continue;
    const right = claims.has(province.id) || province.culture === buyer.culture || province.homeland === buyer.culture;
    out.push({ province, price: provincePrice(world, province), right });
  }
  return out.sort((x, y) => Number(y.right) - Number(x.right) || x.price - y.price || x.province.id - y.province.id);
}

/** Satıcının (`seller`) gözünden: bu ili bu fiyata satar mı? Toplam ≥ 0 satar. */
export function purchaseVerdict(world, seller, buyer, province, turn = world.turn ?? 0) {
  const parts = [];
  const push = (label, value) => { if (Math.abs(value) >= 0.005) parts.push({ label, value }); };
  push('Land is not for sale', PURCHASE.BASE);
  const fund = seller.fund ?? 0;
  const weekly = Math.max(1, seller.economy?.outputAvg ?? seller.economy?.ic?.output ?? 1);
  if (fund < 0) push('Their treasury is empty', 1.5);
  else if (fund < 4 * weekly) push('Their treasury is thin', 0.5);
  push('Relations', regardOf(world, seller.id, buyer.id, turn) / READ.NAP_DIV);
  const share = realmShare(world, province);
  push(`${province.name ?? 'It'} is ${Math.round(share * 100)}% of their realm`, -4 * share);
  if (province.homeland === seller.culture) push('Their homeland', -0.5);
  push('Our infamy', -clamp(((buyer.infamy ?? 0) - 8) / 7, 0, 2));
  return verdictOf(parts, 0);
}

function boughtRecently(buyer, sellerId, turn) {
  return (buyer?.treaties ?? []).find((t) => t.type === 'BOUGHT' && t.partner === sellerId && (t.until ?? Infinity) > turn) ?? null;
}

export function purchaseBlockers(world, buyer, seller, province, turn = world.turn ?? 0) {
  if (!buyer?.alive || !seller?.alive || buyer.id === seller.id) return ['No such nation'];
  const out = [];
  if (hostilePair(world, buyer.id, seller.id)) out.push('We are at war or under ultimatum');
  out.push(...foreignPolicyBlockers(world, buyer, seller, turn));
  if (overlordIdOf(world, seller.id, turn) === buyer.id) out.push('They are our vassal: annex them instead');
  const recent = boughtRecently(buyer, seller.id, turn);
  if (recent) out.push(`We bought from them recently: again in ${recent.until - turn} weeks`);
  if (!province || !purchaseCandidates(world, buyer, seller).some((c) => c.province === province)) {
    out.push('Not a province on our border they could sell');
  } else {
    const price = provincePrice(world, province);
    if (!canSpend(buyer, price)) out.push(`Needs ${price} IC in our development fund (we have ${Math.floor(buyer.fund ?? 0)})`);
  }
  return out;
}

function completeSale(game, buyer, seller, province, price, turn) {
  const world = game.world;
  // Şöhret devirden ÖNCE ölçülür (pacts.applyYield gibi).
  const infamy = PURCHASE.INFAMY_SHARE * provinceAnnexInfamy(world, province, buyer);
  settle(buyer, 'outlay', -price);
  settle(seller, 'grant', price);
  addInfamy(buyer, infamy);
  game.turns.claimAtPeace(province.center, buyer.id);
  deed(world, seller.id, buyer.id, 'sold_land', turn);
  seller.prestige = Math.max(0, (seller.prestige ?? 0) - PURCHASE.PRESTIGE);
  (buyer.treaties ??= []).push({ type: 'BOUGHT', partner: seller.id, until: turn + PURCHASE.COOLDOWN });
  remember(buyer, turn, 'took_land_from', seller.id);
  remember(seller, turn, 'lost_land_to', buyer.id);
  invalidateWarCosts(world);
  game.renderer?.invalidateCache?.();
  noteDiplomacy(game, {
    tier: 2, title: `${buyer.name} buys ${province.name ?? 'a province'} from ${seller.name}`,
    detail: `${price} IC.`, actors: [buyer.id, seller.id],
    at: province.center ? { q: province.center.q, r: province.center.r } : null, key: `purchase:${province.id}`,
  });
  tellPlayer(game, buyer.id, {
    kind: 'DIPLOMACY', tier: TIER.MAJOR, key: `purchase:${seller.id}`, tile: province.center ?? null,
    title: `We bought ${province.name ?? 'a province'} from ${seller.name}`,
    detail: `${price} IC from our development fund; infamy +${infamy.toFixed(1)}.`,
  });
  tellPlayer(game, seller.id, {
    kind: 'DIPLOMACY', tier: TIER.MAJOR, key: `purchase:${buyer.id}`, tile: province.center ?? null,
    title: `We sold ${province.name ?? 'a province'} to ${buyer.name}`,
    detail: `${price} IC into our development fund; prestige −${PURCHASE.PRESTIGE}.`,
  });
  game.emit?.('diplomacy');
  game.emit?.('provinces', null);
}

/** Oyuncunun teklifi: liste fiyatı; satıcının hükmü ≥ 0 ise satar. */
export function buyProvince(game, buyer, sellerId, provinceId) {
  const world = game.world;
  const turn = turnOf(game);
  const seller = world.nations[sellerId];
  const province = world.provinces?.[provinceId] ?? null;
  const blockers = purchaseBlockers(world, buyer, seller, province, turn);
  if (blockers.length) return { ok: false, reason: blockers[0] };
  const verdict = purchaseVerdict(world, seller, buyer, province, turn);
  if (!verdict.accept) {
    const worst = [...verdict.parts].sort((x, y) => x.value - y.value)[0];
    return { ok: false, reason: `${seller.name} will not sell${worst && worst.value < 0 ? `: ${worst.label} ${signed(worst.value)}` : ''}` };
  }
  completeSale(game, buyer, seller, province, provincePrice(world, province), turn);
  return { ok: true };
}

/**
 * YZ: fonu haftalık çıktısının 20 katını aşan, savaşta olmayan ulus komşusunun
 * hakkı olduğu (iddia, halkı, yurdu) ilini satın almayı dener. Dünyada çeyrekte
 * en çok bir satış: sınırın barışçıl kanalı, kartopu değil.
 */
function aiPurchase(game, turn) {
  const world = game.world;
  const player = playerOf(game);
  const contacts = world.contacts;
  if (!contacts) return;
  let best = null;
  for (const buyer of world.nations) {
    if (!buyer.alive || buyer.id === player || hostileWithAnyone(world, buyer.id)) continue;
    if ((buyer.fund ?? 0) < PURCHASE.AI_RICH * Math.max(1, buyer.economy?.outputAvg ?? 0)) continue;
    for (const seller of world.nations) {
      if (!seller.alive || seller.id === buyer.id || !contacts[buyer.id]?.[seller.id]) continue;
      for (const { province, price, right } of purchaseCandidates(world, buyer, seller)) {
        if (!right || purchaseBlockers(world, buyer, seller, province, turn).length) continue;
        const verdict = purchaseVerdict(world, seller, buyer, province, turn);
        if (seller.id === player ? verdict.sum < -0.5 : !verdict.accept) continue;
        const score = verdict.sum - price / Math.max(1, buyer.fund ?? 1);
        if (!best || score > best.score) best = { buyer, seller, province, price, score };
        break;
      }
    }
  }
  if (!best) return;
  if (best.seller.id === player) {
    if (!DIP_AI.proposals || !proposalGate(world, player, best.buyer.id, 'PURCHASE', turn)) return;
    const rec = pushProposal(world, {
      treaty: 'PURCHASE', from: best.buyer.id, to: player, province: best.province.id, price: best.price,
    }, turn);
    announce(game, best.seller, {
      kind: 'DIPLOMACY', tier: TIER.IMPORTANT, key: `dip-req:${rec.id}`, ttl: 0, leader: best.buyer.id,
      tile: best.province.center ?? null,
      title: `${best.buyer.name} offers ${best.price} IC for ${best.province.name ?? 'a province'}`,
      detail: `The money goes into our development fund. Answer in Diplomacy (P) within ${rec.expires - turn} weeks.`,
    });
    return;
  }
  completeSale(game, best.buyer, best.seller, best.province, best.price, turn);
}

registerDeskHandler('proposal:PURCHASE', {
  invalid(game, rec, turn) {
    const world = game.world;
    const buyer = world.nations[rec.from];
    const province = world.provinces?.[rec.province];
    if (!buyer?.alive) return 'the buyer is gone';
    if (!province || province.owner !== rec.to) return 'the province changed hands';
    if (hostilePair(world, rec.from, rec.to)) return 'we are now hostile';
    if (!canSpend(buyer, rec.price)) return 'they can no longer pay';
    return null;
  },
  answer(game, rec, choice, turn, via) {
    const world = game.world;
    const buyer = world.nations[rec.from];
    const me = world.nations[rec.to];
    const province = world.provinces?.[rec.province];
    dropPending(world, rec.id);
    dismissFor(game, rec);
    if (choice !== 'accept') {
      deed(world, rec.from, rec.to, 'declined_offer', turn);
      return { ok: true, text: `Declined. ${buyer.name} takes it as a rebuff (relations −10).` };
    }
    completeSale(game, buyer, me, province, rec.price, turn);
    if (via === 'ministry') noteDelegated(game, me, 'diplomacy', `Ministry: ${province.name} sold to ${buyer.name}.`, 'The price was worth more than the land.');
    return { ok: true, text: `${province.name} sold for ${rec.price} IC.` };
  },
  ministry(game, nation, rec, turn) {
    const world = game.world;
    const buyer = world.nations[rec.from];
    const province = world.provinces?.[rec.province];
    return buyer && province && purchaseVerdict(world, nation, buyer, province, turn).accept ? 'accept' : 'decline';
  },
  view(world, me, rec, turn) {
    const buyer = world.nations[rec.from];
    const province = world.provinces?.[rec.province];
    const ours = buyer && province ? purchaseVerdict(world, me, buyer, province, turn) : null;
    return {
      topic: 'purchase',
      title: `${buyer?.name} offers ${rec.price} IC for ${province?.name ?? 'a province'}`,
      body: `The money goes into our development fund; the province and its people become theirs. Our counsel: ${ours ? partsText(ours) : '—'}.`,
      onTimeout: 'lapses (−10)',
      tile: province?.center ? { q: province.center.q, r: province.center.r } : null,
      options: [
        { choice: 'accept', label: `Sell · ${rec.price} IC`, enabled: true, tip: `Prestige −${PURCHASE.PRESTIGE}. No war, no truce needed.` },
        { choice: 'decline', label: 'Decline', enabled: true, tip: `${buyer?.name} takes it as a rebuff (relations −10).` },
      ],
    };
  },
});

// ------------------------------------------------------------- HAFTALIK ---

/** Haftalık giriş (statecraft.runStatecraft): çeyrekte YZ tarafsızlığı ve satın alma. */
export function runSovereignty(game) {
  const turn = turnOf(game);
  if (turn % QUARTER !== STATECRAFT_OFFSET) return;
  if (DIP_AI.neutrality) aiNeutrality(game, turn);
  if (DIP_AI.purchase) aiPurchase(game, turn);
}

// ------------------------------------------------------------- GÖRÜNÜM ---

/** Dosyanın egemenlik kutuları (DOM yok). */
export function sovereigntyView(world, me, target, turn = world.turn ?? 0) {
  const purchases = purchaseCandidates(world, me, target).slice(0, PURCHASE.SHOWN).map(({ province, price, right }) => ({
    provinceId: province.id, name: province.name, price, right,
    blockers: purchaseBlockers(world, me, target, province, turn),
    verdict: purchaseVerdict(world, target, me, province, turn),
    tile: province.center ? { q: province.center.q, r: province.center.r } : null,
  }));
  return {
    submission: {
      blockers: submissionBlockers(world, me, target, turn),
      verdict: submissionVerdict(world, target, me, turn),
      ratio: submissionRatio(world, me, target, turn),
      cost: SUBMISSION.COST, infamy: SUBMISSION.INFAMY,
    },
    purchases,
    targetNeutral: isNeutral(target),
  };
}

/** Masanın tarafsızlık kutusu (kendi duruşumuz). */
export function neutralityView(world, me, turn = world.turn ?? 0) {
  return {
    neutral: isNeutral(me),
    since: me.neutrality?.since ?? null,
    blockers: isNeutral(me) ? [] : neutralityBlockers(world, me, turn),
    cost: NEUTRALITY.COST,
    leavePrestige: NEUTRALITY.LEAVE_PRESTIGE,
  };
}
