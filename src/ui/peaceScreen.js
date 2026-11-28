// BARIŞ MASASI — antlaşma kâğıdı, savaş skorunun dökümü, talepler.
//
// screens.js yalnız devreder (render_peace, peaceTermList, peaceOfferCard) ve
// düğmeleri bağlar. Ekran sayı üretmez: skor, kalemler, fiyatlar, tavan ve ret
// sebebi peace.js'ten okunur (warScoreParts aynı çekirdekten gelir, kırılımın
// toplamı skora eşittir).
//
// Neden döküm: masa yalnız "+40" yazıyordu; oyuncu skorun nereden geldiğini,
// neyle büyüyeceğini ve ezici zafere ne kaldığını göremiyordu. Dört kalem
// (işgal, başkent, kayıplar, güç) tavanlarıyla birlikte yazılır.

import { atWar } from '../game/diplomacy.js';
import {
  CRUSHING_SHARE, LAND_FLOOR, PEACE_TERMS, WAR_SCORE_WEIGHTS, MAX_WAR_SCORE,
  capitalProvinceOf, crushingVictory, demandLimitFor, frontierProvincesOf, liberationTargets,
  occupiedProvincesOf, offerCost, offerRefusal, protectedCapital, provinceFromKey, provinceKeyOf,
  provinceWarCost, talksLockedFor, termAvailable, warGoalOf, warScore, warScoreParts,
} from '../game/peace.js';
import { controllerOf } from '../game/control.js';
import { depositsOf } from '../game/econ/deposits.js';
import { RESOURCES } from '../game/econ/defs.js';
import { yearOfTurn } from '../game/calendar.js';
import { resourceArt } from './icons/art.js';
import { TERM_GLYPH, glyph } from './icons/glyphs.js';
import { esc, tipAttr } from './kit.js';
import { leaderByline, leaderPhoto } from './leaderPortrait.js';
import { markOf, pressMark } from './signature.js';

const tipText = (text) => tipAttr({ text });
const pct = (value) => `${Math.round((value ?? 0) * 100)}%`;
const signed = (value) => `${value > 0 ? '+' : value < 0 ? '−' : ''}${Math.abs(value)}`;
const toneOf = (value) => (value > 0 ? 'pos' : value < 0 ? 'neg' : 'zero');

/** Bayrak kabı: screens.refresh hydrateFlags ile tuvali takar. */
const flag = (id, w = 54, h = 36) => `<span class="pz-flag" data-flag-nation="${id}" data-flag-w="${w}" data-flag-h="${h}" data-flag-style="crest"></span>`;

/** Kümenin en çok hex tutan iki kaynağı: masada kükürt kümesi sığır kümesi sanılmasın. */
function rgoOf(province) {
  if (!province?.econ) return '';
  return depositsOf(province).slice(0, 2)
    .map((line) => (RESOURCES[line.id] ? `${resourceArt(line.id, 'xs')} ${RESOURCES[line.id].name}` : null))
    .filter(Boolean)
    .join(', ');
}

const hasCity = (world, province) => province.tileIdx.some((idx) => world.tiles[idx].city);

/** Skor kaleminin adı, simgesi ve ham olgusu (peace.warScoreParts). */
function partRows(world, me, target, facts) {
  const capitalName = (id) => esc(capitalProvinceOf(world, id)?.name ?? world.nations[id].name);
  const ratio = (1 + facts.edge) / Math.max(0.05, 1 - facts.edge);
  const about = {
    occupation: {
      icon: 'flag', name: 'Occupation',
      fact: facts.lost > 0.005
        ? `${pct(facts.held)} of theirs held · ${pct(facts.lost)} of ours lost`
        : `${pct(facts.held)} of their land held`,
      tip: `Occupation\nLand held, weighted by value. A state's centre counts for three quarters of it.\nHolding ${pct(1 / 1.8)} of their land earns the full ${Math.round(WAR_SCORE_WEIGHTS.occupation * MAX_WAR_SCORE)}; land they hold of ours counts against you.`,
    },
    capital: {
      icon: 'crown', name: 'Capital',
      fact: facts.theirCapitalHeld ? `${capitalName(target.id)} is in our hands`
        : facts.ourCapitalHeld ? `They hold ${capitalName(me.id)}` : 'Neither capital taken',
      tip: `Capital\nHolding their capital: +${Math.round(WAR_SCORE_WEIGHTS.capital * MAX_WAR_SCORE)}. Losing ours: the same against you.`,
    },
    attrition: {
      icon: 'skull', name: 'Losses',
      fact: `They lost ${pct(facts.theirLosses)} · we lost ${pct(facts.ourLosses)}`,
      tip: 'Losses\nShare of each army destroyed in this war. Rebuilt divisions win the share back.',
    },
    strength: {
      icon: 'swords', name: 'Strength',
      fact: `Our forces ${ratio >= 10 ? '10+' : ratio.toFixed(1)}× theirs`,
      tip: 'Strength\nArmy, fleet and cities against theirs, right now.',
    },
  };
  return facts.parts.map((part) => {
    const info = about[part.id];
    return `<li class="pz-part ${toneOf(part.points)}"${tipText(info.tip)}>
      <span class="pz-part-ico">${glyph(info.icon)}</span>
      <span class="pz-part-name">${info.name}</span>
      <b class="pz-part-pts">${signed(part.points)}<small>/${Math.round(part.max)}</small></b>
      <span class="pz-part-fact">${info.fact}</span>
    </li>`;
  }).join('');
}

/**
 * Masanın başı: iki bayrak arasında antlaşmanın adı (parşömen), altında
 * savaş skoru, kalemleri, bütçe ve hüküm.
 */
export function renderPeace(screens, me) {
  const world = screens.game.world;
  const target = world.nations[screens.peaceTarget];
  if (!target || !atWar(world, me.id, target.id)) {
    return '<p class="empty">Select an active war from the war bar to open peace talks.</p>';
  }
  const selection = screens.peaceSelection;
  const offer = {
    demands: [...selection.demands],
    concessions: [...selection.concessions],
    terms: [...selection.terms],
  };
  const facts = warScoreParts(world, me.id, target.id);
  const score = facts.total;
  const budget = Math.max(0, score);
  const cost = offerCost(world, offer);
  const locked = talksLockedFor(world, me.id, target.id);
  const refusal = offerRefusal(world, me.id, target.id, offer);
  const acceptable = refusal === null;
  const crushing = crushingVictory(world, me.id, target.id);
  const limit = demandLimitFor(world, me.id, target.id, score);
  const turn = screens.game.turns.turn;

  // Antlaşmanın adı yenilenin başkentinden (yenilen yoksa bizimkinden):
  // dönemin barışları imzalandığı yerle anılır.
  const seat = capitalProvinceOf(world, score >= 0 ? target.id : me.id);
  const treaty = `<header class="pz-treaty">
    ${flag(me.id)}
    <div class="pz-treaty-title">
      <small>${esc(me.name)} · ${esc(target.name)}</small>
      <h3>Treaty of ${esc(seat?.name ?? target.name)}</h3>
      <small>${yearOfTurn(turn)}${target.leader ? ` · ${esc(target.leader.title)} ${esc(target.leader.name)}` : ''}</small>
    </div>
    ${flag(target.id)}
  </header>`;

  // SKOR: büyük sayı, iki ucu olan çubuk (−100 … +100), dört kalem.
  const fill = Math.min(100, Math.abs(score));
  const crushNote = crushing
    ? `${glyph('laurel')} <b>Crushing victory</b> · their capital is on the table, the state cap is lifted`
    : `${glyph('laurel')} Crushing victory: their capital + ${pct(CRUSHING_SHARE)} of their land <em>(now ${pct(facts.held)}${facts.theirCapitalHeld ? ', capital held' : ''})</em>`;
  const scoreCard = `<section class="pz-score">
    <div class="pz-score-head">
      <div class="pz-score-big ${toneOf(score)}"${tipText(`War score ${signed(score)}\nThe four lines below add up to it. It is also your budget at the table.`)}>
        <small>War score</small><b class="pz-score-num">${signed(score)}</b>
      </div>
      <div class="pz-tug" aria-hidden="true">
        <span class="pz-tug-bar"><i class="${score >= 0 ? 'pos' : 'neg'}" style="${score >= 0 ? 'left:50%' : `left:${50 - fill / 2}%`};width:${fill / 2}%"></i></span>
        <span class="pz-tug-ends"><em>${esc(target.name)}</em><em>${esc(me.name)}</em></span>
      </div>
    </div>
    <ul class="pz-parts">${partRows(world, me, target, facts)}</ul>
    <p class="pz-crush${crushing ? ' on' : ''}">${crushNote}</p>
  </section>`;

  // BÜTÇE: harcanan / skor; tavan; hüküm.
  const land = offer.demands.reduce((sum, key) => sum + provinceWarCost(world, provinceFromKey(world, key)), 0);
  const termsCost = offer.terms.reduce((sum, id) => sum + (PEACE_TERMS[id]?.cost ?? 0), 0);
  const share = (value) => (budget > 0 ? Math.min(100, (value / budget) * 100) : (value > 0 ? 100 : 0));
  const capLine = score < LAND_FLOOR
    ? `land from ${LAND_FLOOR} war score`
    : `${offer.demands.length} of ${limit} state${limit === 1 ? '' : 's'}${crushing ? ' · crushing victory' : ''}`;
  const verdict = locked > 0
    ? `<p class="pz-verdict lock pz-lock">${glyph('hourglass')} Talks open in ${locked} week${locked === 1 ? '' : 's'}: the war is too young.</p>`
    : `<p class="pz-verdict ${acceptable ? 'ok' : 'no'}">${glyph(acceptable ? 'check' : 'warning')} ${acceptable ? 'They will sign this treaty.' : esc(refusal)}</p>`;
  const nothing = !offer.demands.length && !offer.concessions.length && !offer.terms.length;
  const ledger = `<section class="pz-budget">
    <div class="pz-budget-line">
      <span><small>Treaty</small><b class="${cost > budget ? 'neg' : ''}">${cost}</b><small>of ${budget}</small></span>
      <span class="pz-cap">${capLine}</span>
    </div>
    <span class="pz-meter${cost > budget ? ' over' : ''}">
      <i class="land" style="width:${share(Math.max(0, land)).toFixed(1)}%"></i><i class="terms" style="width:${share(termsCost).toFixed(1)}%"></i>
    </span>
    ${verdict}
    <div class="pz-actions">
      <button class="k-btn primary" data-sign-peace="1" ${acceptable ? '' : 'disabled'}>${nothing ? 'Sign white peace' : 'Sign treaty'}</button>
      <button class="k-btn" data-fill-peace="1" ${budget > 0 && !locked ? '' : 'disabled'}
        ${tipText('Best deal\nFill the war score: occupied states first, states bordering yours before islands, the rest as terms. The same rule the AI uses.')}>Best deal</button>
      <button class="k-btn" data-clear-peace="1" ${nothing ? 'disabled' : ''}>Clear</button>
    </div>
  </section>`;

  const tab = ['give', 'terms'].includes(screens.peaceTab) ? screens.peaceTab : 'take';
  const tabs = `<div class="sub-tabs pz-tabs">
    <button data-peace-tab="take" class="${tab === 'take' ? 'active' : ''}">Demand<em>${offer.demands.length}</em></button>
    <button data-peace-tab="give" class="${tab === 'give' ? 'active' : ''}">Concede<em>${offer.concessions.length}</em></button>
    <button data-peace-tab="terms" class="${tab === 'terms' ? 'active' : ''}">Terms<em>${offer.terms.length}</em></button>
  </div>`;

  let body;
  if (tab === 'terms') body = peaceTermList(screens, me, target);
  else if (tab === 'give') {
    body = claimRows(world, offer.concessions, 'give')
      || '<p class="empty">Click your own states on the map to offer them. Giving land lowers the price of the treaty.</p>';
  } else {
    body = `${warGoalBand(world, me, target, selection)}
      ${claimRows(world, offer.demands, 'take')}
      ${availableRows(world, me, target, selection, { budget, cost, limit, count: offer.demands.length, locked })}`;
  }

  return `<div class="pz">
    ${treaty}
    ${scoreCard}
    ${ledger}
    ${tabs}
    <div class="pz-list">${body}</div>
  </div>`;
}

/** Masadaki (istenen ya da verilen) kümeler: ad, şehir, hex, kaynak, bedel, kaldır. */
function claimRows(world, keys, kind) {
  return keys.map((key) => {
    const province = provinceFromKey(world, key);
    if (!province) return '';
    const res = rgoOf(province);
    return `<div class="pz-claim ${kind}">
      <span class="pz-claim-name">${esc(province.name)}${hasCity(world, province) ? ` ${glyph('star-on', 'ctl')}` : ''}</span>
      <span class="pz-claim-meta">${province.tileIdx.length} hex${res ? ` · ${res}` : ''}</span>
      <b class="pz-cost">${provinceWarCost(world, province)}</b>
      <button class="pz-drop" data-drop-tile="${esc(key)}" data-drop-kind="${kind}" aria-label="Remove"${tipText('Remove from the treaty')}>${glyph('close', 'ctl')}</button>
    </div>`;
  }).join('');
}

/**
 * Masaya konabilecekler: işgal edilenler (indirimli) ve CEPHE ÖTESİ (bize ya
 * da işgalimize komşu, tam fiyat). Cephe ötesi eskiden yalnız haritadan
 * tıklanabiliyordu; listede yoktu, oyuncu var olduğunu bilmiyordu.
 */
function availableRows(world, me, target, selection, { budget, cost, limit, count, locked }) {
  const onTable = (entry) => selection.demands.has(provinceKeyOf(entry.province));
  const held = occupiedProvincesOf(world, me.id, target.id).filter((entry) => !onTable(entry));
  const beyond = frontierProvincesOf(world, me.id, target.id).filter((entry) => !onTable(entry));
  const left = budget - cost;
  const borders = (province) => (province.neighbors ?? []).some((id) => world.provinces[id]?.owner === me.id
    || selection.demands.has(provinceKeyOf(world.provinces[id] ?? {})));
  const row = ({ province, cost: price, share }, beyondFront) => {
    const afford = !locked && price <= left && count < limit;
    const res = rgoOf(province);
    const status = beyondFront ? 'not occupied · full price' : `${pct(share)} held · ${Math.round(60 * share)}% off`;
    return `<button class="pz-offer${borders(province) ? ' adjacent' : ''}${afford ? '' : ' dear'}" data-take-tile="${esc(provinceKeyOf(province))}"${tipText(`${province.name}\n${price} war score · ${status}${borders(province) ? '\nBorders your land' : ''}`)}>
      <span class="pz-claim-name">${esc(province.name)}${hasCity(world, province) ? ` ${glyph('star-on', 'ctl')}` : ''}</span>
      <span class="pz-claim-meta">${province.tileIdx.length} hex${res ? ` · ${res}` : ''} · ${status}</span>
      <b class="pz-cost">${price}</b>
    </button>`;
  };
  const capital = capitalProvinceOf(world, target.id);
  const capitalHeld = capital && capital.tileIdx.some((idx) => controllerOf(world.tiles[idx]) === me.id);
  const capitalNote = !capitalHeld ? ''
    : !protectedCapital(world, me.id, target.id)
      ? `<p class="pz-note">${esc(capital.name)}, their capital, is on the table. They keep at least one state; their capital moves there.</p>`
      : `<p class="pz-note">${esc(capital.name)} is their capital: a treaty does not erase a state. Hold it and half their land for a crushing victory.</p>`;
  const parts = [];
  if (held.length) parts.push(`<div class="pz-group">Occupied</div>${held.map((entry) => row(entry, false)).join('')}`);
  if (beyond.length) parts.push(`<div class="pz-group">Beyond the front</div>${beyond.map((entry) => row(entry, true)).join('')}`);
  if (!parts.length) {
    parts.push(`<p class="empty">${selection.demands.size
      ? 'Every state within reach is already on the table.'
      : `Nothing to demand yet: occupy ${esc(target.name)}'s states first.`}</p>`);
  }
  return parts.join('') + capitalNote;
}

/** Savaş hedefi: bu savaş neden açıldı, hedef elde mi, masada mı. */
function warGoalBand(world, me, target, selection) {
  const goal = warGoalOf(world, me.id, target.id);
  if (!goal) return '';
  const key = provinceKeyOf(goal);
  const onTable = selection.demands.has(key);
  const held = occupiedProvincesOf(world, me.id, target.id).some((entry) => entry.province.id === goal.id);
  const lost = goal.owner !== target.id;
  const state = lost ? { cls: 'done', text: 'already ours' }
    : onTable ? { cls: 'done', text: 'on the table' }
      : held ? { cls: 'ready', text: 'occupied' }
        : { cls: 'open', text: 'not occupied yet' };
  return `<div class="pz-goal ${state.cls}">
    <span class="pz-goal-label">War goal</span>
    <b>${esc(goal.name)}</b>
    <span class="pz-goal-state">${state.text}</span>
    ${!onTable && held && !lost ? `<button class="k-btn sm" data-take-tile="${esc(key)}">Demand</button>` : ''}
  </div>`;
}

/** Toprak dışı şartlar; uygulanamayanlar sebebiyle kapalı. Kurtarma kaç state koparacağını yazar. */
export function peaceTermList(screens, me, target) {
  const world = screens.game.world;
  return Object.values(PEACE_TERMS).map((term) => {
    const picked = screens.peaceSelection.terms.has(term.id);
    const usable = termAvailable(world, me.id, target.id, term.id);
    let note = term.desc;
    if (!usable) {
      note = term.id === 'VASSALIZE'
        ? 'Not weak enough: be 2.5 times stronger, or win a crushing victory.'
        : term.id === 'LIBERATE' ? 'No foreign-culture states outside their capital.' : 'Not possible now.';
    } else if (term.id === 'LIBERATE') {
      const freed = liberationTargets(world, me.id, target.id);
      note = `${freed.length} state${freed.length === 1 ? '' : 's'} break away as their own peoples' states: ${freed.slice(0, 3).map((p) => esc(p.name)).join(', ')}${freed.length > 3 ? ' …' : ''}. Their capital stays.`;
    }
    return `<button class="pz-term${picked ? ' picked' : ''}" data-peace-term="${term.id}" ${usable ? '' : 'disabled'}${tipText(`${term.name}\n${note}`)}>
      <span class="pz-term-ico">${glyph(TERM_GLYPH[term.id])}</span>
      <span class="pz-term-body"><b>${esc(term.name)}</b><small>${note}</small></span>
      <b class="pz-cost">${term.cost}</b>
    </button>`;
  }).join('');
}

/**
 * Masaya düşen YZ teklifi: kim, ne alıyor, ne veriyor, oyuncuya net bedeli.
 * Eski kart "costs you -12" yazıyordu (teslim teklifinde oyuncu KAZANIR).
 */
export function peaceOfferCard(screens, entry) {
  const world = screens.game.world;
  const me = screens.me;
  const from = world.nations[entry.from];
  const offer = entry.offer;
  const line = (keys, label) => (keys?.length ? `<div class="pz-offer-line"><small>${label}</small><span>${keys.map((key) => {
    const province = provinceFromKey(world, key);
    if (!province) return '';
    return `${esc(province.name)}${hasCity(world, province) ? ` ${glyph('star-on', 'ctl')}` : ''} <em>${provinceWarCost(world, province)}</em>`;
  }).join(' · ')}</span></div>` : '');
  const terms = offer.terms?.length ? `<div class="pz-offer-line"><small>Terms</small>
    <span>${offer.terms.map((id) => `${glyph(TERM_GLYPH[id], 'inline')} ${esc(PEACE_TERMS[id].name)}`).join(' · ')}</span></div>` : '';
  const white = !offer.demands?.length && !offer.concessions?.length && !offer.terms?.length;
  const cost = offerCost(world, offer);
  const net = cost > 0 ? `<b class="neg">Costs us ${cost}</b>` : cost < 0 ? `<b class="pos">We gain ${-cost}</b>` : '<b>Nothing changes hands</b>';
  const ours = warScore(world, me.id, from.id);
  return `<div class="card peace-offer pz-offer-card">
    <div class="pz-offer-head">${flag(from.id, 36, 24)}
      <span><b>${esc(from.name)} proposes peace</b><small>our war score ${signed(ours)} · ${net}</small></span>
    </div>
    ${white ? '<p class="hint">A white peace: the borders stay where they are.</p>' : ''}
    ${line(offer.demands, 'They annex')}
    ${line(offer.concessions, 'They cede to us')}
    ${terms}
    <div class="pz-offer-foot">
      <span class="pz-envoy">${leaderPhoto(from.leader, 'sm')}${leaderByline(from.leader)}</span>
      <span class="row-buttons">
        <button class="k-btn primary" data-accept-offer="${entry.id}">Accept terms</button>
        <button class="k-btn" data-reject-offer="${entry.id}">Fight on</button>
      </span>
    </div>
  </div>`;
}

/**
 * Antlaşmanın imzası: oyuncunun mührü parşömenin sağ altına ÇAT diye basılır ya da imzası
 * başlığın altına yazılır (ui/signature.js). Promise basma bitince çözülür; başlık yoksa hemen.
 */
export async function sealTreaty(game, head) {
  if (!head) return;
  const mark = markOf(game);
  // Başlığın altında imza satırı açılır (peace.css .is-signing); işaret o satıra iner.
  head.classList.add('is-signing');
  const motion = document.documentElement.dataset.motion !== 'off';
  if (motion) await new Promise((resolve) => setTimeout(resolve, 220));
  if (mark.kind === 'sign') {
    await pressMark(game, head, { place: { right: 72, bottom: 4, w: 200, h: 50 }, mark });
  } else {
    await pressMark(game, head, { place: { right: 82, bottom: -6, size: mark.shape === 'ink' ? 70 : 64 }, shakeEl: head.closest('.pz') ?? head, mark });
  }
  await new Promise((resolve) => setTimeout(resolve, motion ? 380 : 0));
}
