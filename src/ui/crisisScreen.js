// DÜNYA KRİZLERİ EKRANI (TASARIM §19). Sağ üstteki küreden açılır.
//
// Solda dünyanın krizleri (açık krizler, ısınan kıvılcımlar, son kararlar),
// sağda seçili krizin dosyası: harita levhası, iki taraf, masadaki talep ve
// oyuncunun rolüne göre kapıları. Sayılar game/crisisView.js dökümündendir;
// burada formül yok. Geri dönüşü olmayan (vahşet, savaş, geri adım) iki tık ister.

import { badge, blockedAttr, empty, esc, meter, panel, tipAttr } from './kit.js';
import { CRISIS, crisesOverview, crisisDossier, globeView } from '../game/crisisView.js';
import { backerRespond, hostRespond, joinCrisis, mediateCrisis } from '../game/crises.js';
import { crisisMapModel, mountCrisisMap } from './crisisMap.js';
import { dateOfTurn } from '../game/calendar.js';

export const GLOBE_ART = ['globe-0', 'globe-1', 'globe-2', 'globe-3'].map((n) => `assets/ui/crisis/${n}.webp`);

/** İki-tık onayının ömrü (screens.CONFIRM_MS ile aynı; döngüsel içe almadan). */
const CONFIRM_MS = 8000;

const KIND_TONE = { irredenta: 'warn', liberation: '', oppression: 'neg', breakup: 'neg' };
const OUTCOME_TONE = { accepted: 'pos', compromise: 'pos', mediated: 'pos', imposed: 'neg', backedDown: '', war: 'neg', overtaken: 'neg', fizzled: 'dim' };
const ROLE_NAME = { host: 'We are the accused', backer: 'Our cause', pro: 'We back the claim', con: 'We back the state', mediator: 'We mediate' };

const flag = (id, w = 30, h = 20) => `<span class="flag" data-flag-nation="${id}" data-flag-w="${w}" data-flag-h="${h}" data-flag-style="crest"></span>`;
const signedV = (v) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(Math.abs(v) < 0.1 ? 2 : 1)}`;
const monthOf = (turn) => dateOfTurn(turn).toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' });

function verdictTip(title, verdict) {
  if (!verdict) return null;
  return { text: [
    `${title}: ${verdict.yes ? 'yes' : 'no'} (${signedV(verdict.sum)})`,
    ...verdict.parts.map((p) => `${p.label} ${signedV(p.value)}`),
  ].join('\n') };
}

function optionTip(row, extra = []) {
  return { text: [
    row.name,
    row.desc,
    row.provinces ? `${row.provinces} province${row.provinces === 1 ? '' : 's'} change hands` : '',
    row.stake ? `Costs the state about ${row.stake}% of its realm` : '',
    ...extra,
    ...(row.blockers?.length ? ['', 'Not possible now', ...row.blockers] : []),
  ].filter(Boolean).join('\n') };
}

/** Sol sütun: dünyanın krizleri. */
function worldColumn(view, selected) {
  const globe = `<div class="cr-world"${tipAttr({ text: `World tension ${Math.round(view.tension)}\nThe hottest flashpoints and every open crisis. Above 75 the world is ablaze.` })}>
    <img class="cr-world-globe" src="${GLOBE_ART[view.stage.index]}" alt="" draggable="false">
    <span class="cr-world-text"><small>World tension</small><b>${Math.round(view.tension)}</b><em>${esc(view.stage.name)}</em>
      ${meter(view.tension / 100, { tone: view.stage.index >= 2 ? 'neg' : view.stage.index === 1 ? 'warn' : 'pos', wide: true })}</span>
  </div>`;
  const open = view.open.length ? view.open.map((row) => `<button type="button" class="cr-item${row.id === selected ? ' on' : ''}" data-cr-pick="${row.id}">
      <span class="cr-flags">${flag(row.backer, 24, 16)}<i>vs</i>${flag(row.host, 24, 16)}</span>
      <span class="cr-item-t"><b>${esc(row.title)}</b><small>The ${esc(row.people)} · ${esc(row.stageName)} · ${row.weeksLeft} wk</small></span>
      <span class="cr-item-m">${badge(row.kindName, KIND_TONE[row.kind] ?? '')}${meter(row.tension / 100, { tone: row.tension >= 75 ? 'neg' : 'warn' })}</span>
      ${row.role ? `<em class="cr-role">${esc(ROLE_NAME[row.role] ?? row.role)}</em>` : ''}
    </button>`).join('')
    : empty('No crisis is open. The world simmers.', 'globe');
  // Kıvılcım ve geçmiş listesi açık kriz sayısıyla kısalır: sütun pencereye yerleşimle sığar.
  const fpShown = view.open.length >= 2 ? 5 : 7;
  const fps = view.flashpoints.length ? view.flashpoints.slice(0, fpShown).map((f) => `<div class="cr-fp"${tipAttr({ text: `${f.people} in ${f.hostName}\n${f.kindName} · heat ${Math.round(f.heat)}${f.rising ? ', rising' : ', cooling'}${f.cooling ? '\nA crisis over them ended recently.' : f.ripe ? '\nHot enough to become a crisis.' : ''}` })}>
      ${flag(f.host, 21, 14)}<span class="cr-fp-n"><b>${esc(f.people)}</b><small>${esc(f.hostName)}</small></span>
      <span class="cr-fp-h">${meter(f.heat / 100, { tone: f.ripe ? 'neg' : 'warn' })}<i class="${f.rising ? 'up' : 'down'}">${f.rising ? '▲' : '▼'}</i></span>
    </div>`).join('')
    : empty('No people stirs against its state.');
  const hist = view.history.length ? view.history.slice(0, view.open.length >= 2 ? 3 : 4).map((row) => `<button type="button" class="cr-hist${row.id === selected ? ' on' : ''}" data-cr-pick="${row.id}">
      ${badge(row.outcomeKind === 'war' ? 'War' : row.outcomeKind === 'backedDown' ? 'Backed down' : row.outcomeKind === 'imposed' ? 'Imposed' : row.outcomeKind === 'fizzled' || row.outcomeKind === 'overtaken' ? 'Faded' : 'Settled', OUTCOME_TONE[row.outcomeKind] ?? '')}
      <span><b>${esc(row.outcome)}</b><small>${row.closedAt != null ? monthOf(row.closedAt) : ''}</small></span>
    </button>`).join('') : '';
  return `<aside class="cr-col cr-left">
    ${globe}
    ${panel('Open crises', open, { sub: `${view.open.length} of 3`, cls: 'cr-list-panel' })}
    ${panel('Flashpoints', fps, { sub: 'peoples against their state', cls: 'cr-list-panel' })}
    ${hist ? panel('Settled', hist, { sub: `${view.opened} crises since 1900`, cls: 'cr-list-panel' }) : ''}
  </aside>`;
}

function sideColumn(title, rows, strength, cls) {
  return `<div class="cr-side ${cls}">
    <h4>${esc(title)}<b>${strength}</b></h4>
    ${rows.map((row) => `<div class="cr-party${row.lead ? ' lead' : ''}">${flag(row.id, 24, 16)}<span>${esc(row.name)}</span><small>${row.lead ? 'leads' : 'backs'} · ${row.strength}</small></div>`).join('')}
  </div>`;
}

function hostActions(d, screens) {
  const a = d.actions;
  const armed = (key) => screens.crConfirm === key;
  const counters = a.counters.length ? a.counters.map((row) => `<button type="button" class="k-btn${armed(`offer:${row.id}`) ? ' confirming' : ''}" data-cr-host="offer:${row.id}"${tipAttr(optionTip(row, row.verdict ? ['', verdictTip(`${d.title.split(' vs ')[0]} would accept`, row.verdict).text] : []))}>${esc(row.name)}${row.verdict ? `<small class="${row.verdict.yes ? 'pos' : 'neg'}">${row.verdict.yes ? 'they would take it' : 'they would refuse'}</small>` : ''}</button>`).join('')
    : '<p class="cr-note">Nothing lighter than their demand can be offered.</p>';
  const harsh = a.harsh.map((row) => `<button type="button" class="k-btn danger${armed(`impose:${row.id}`) ? ' confirming' : ''}" data-cr-host="impose:${row.id}"${row.blockers.length ? blockedAttr(row.blockers) : tipAttr(optionTip(row, ['', 'Ends the crisis on our terms. Infamy, stability and the hatred of every state on their side; their champion holds a free cause for war for a year.']))}>${armed(`impose:${row.id}`) ? 'Confirm' : esc(row.name)}</button>`).join('');
  return `<div class="cr-acts">
    <div class="cr-act-row"><button type="button" class="k-btn primary${armed('accept') ? ' confirming' : ''}" data-cr-host="accept"${tipAttr(optionTip(a.accept))}>${armed('accept') ? 'Confirm' : `Accept: ${esc(a.accept.name)}`}</button>
      ${a.mediation ? `<button type="button" class="k-btn" data-cr-host="acceptMediation">Accept the mediator</button>` : ''}
      <button type="button" class="k-btn${a.stood ? ' on' : ''}" data-cr-host="standFirm"${tipAttr({ text: 'Stand firm\nConcede nothing. At the showdown they back down or go to war. Your cabinet will not yield for you.' })}>Stand firm</button></div>
    <h5>Offer instead</h5><div class="cr-act-row">${counters}</div>
    <h5 class="cr-dark">Act alone</h5><div class="cr-act-row">${harsh}</div>
  </div>`;
}

function backerActions(d, screens) {
  const a = d.actions;
  const armed = (key) => screens.crConfirm === key;
  const ladder = a.ladder.map((row) => `<button type="button" class="k-seg-b${row.id === d.demandRow?.id ? ' on' : ''}" data-cr-backer="demand:${row.id}"${a.showdown ? ' disabled' : ''}${tipAttr(optionTip(row, row.verdict ? ['', verdictTip(`${d.title.split(' vs ')[1]} would yield`, row.verdict).text] : []))}>${esc(row.name)}</button>`).join('');
  const war = a.war.length ? blockedAttr(a.war) : '';
  return `<div class="cr-acts">
    <h5>Our demand</h5><div class="k-seg">${ladder}</div>
    <div class="cr-act-row">
      ${a.offer && d.offerRow ? `<button type="button" class="k-btn primary" data-cr-backer="acceptOffer"${tipAttr(optionTip(d.offerRow))}>Accept their offer: ${esc(d.offerRow.name)}</button>` : ''}
      ${a.mediation && d.mediation ? `<button type="button" class="k-btn" data-cr-backer="acceptMediation"${tipAttr(optionTip(d.mediation.option))}>Accept the mediator</button>` : ''}
      <button type="button" class="k-btn${armed('backDown') ? ' confirming' : ''}" data-cr-backer="backDown"${tipAttr({ text: 'Back down\nThe crisis ends. Prestige passes to them.' })}>${armed('backDown') ? 'Confirm' : 'Back down'}</button>
      <button type="button" class="k-btn danger${armed('war') ? ' confirming' : ''}" data-cr-backer="war"${war || tipAttr({ text: `Go to war\nTheir refusal is our cause: no political power. Every state that backed us joins.${a.showdown ? '' : '\nThe showdown comes when tension reaches 100.'}` })}>${armed('war') ? 'Confirm war' : 'Go to war'}</button>
    </div>
  </div>`;
}

function thirdActions(d, screens) {
  const a = d.actions;
  const armed = (key) => screens.crConfirm === key;
  const sideBtn = (side, label, gate, lead) => `<button type="button" class="k-btn${armed(`join:${side}`) ? ' confirming' : ''}" data-cr-join="${side}"${gate.blockers.length ? blockedAttr(gate.blockers) : tipAttr({ text: `${label}\n${gate.cost} political power. A pledge: if it comes to war, we fight beside ${lead}.\n${lead} will remember it, and so will the other side.` })}>${armed(`join:${side}`) ? 'Confirm pledge' : esc(label)}</button>`;
  const mediate = a.mediate.options.length ? a.mediate.options.map((row) => `<button type="button" class="k-btn${d.mediation?.option?.id === row.id ? ' on' : ''}" data-cr-mediate="${row.id}"${row.blockers.length ? blockedAttr(row.blockers) : tipAttr(optionTip(row, [`${a.mediate.cost} political power. Tension rises more slowly while we mediate.`, '', verdictTip('The state', row.host).text, verdictTip('The claimant', row.backer).text]))}>${esc(row.name)}<small>${row.host.yes ? '✓' : '✗'} state · ${row.backer.yes ? '✓' : '✗'} claimant</small></button>`).join('')
    : '<p class="cr-note">No middle road is open in this crisis.</p>';
  return `<div class="cr-acts">
    <div class="cr-act-row">${sideBtn('pro', `Back ${d.pro[0]?.name ?? 'the claim'}`, a.pro, d.pro[0]?.name ?? 'them')}${sideBtn('con', `Back ${d.con[0]?.name ?? 'the state'}`, a.con, d.con[0]?.name ?? 'them')}</div>
    <h5>Mediate</h5><div class="cr-act-row">${mediate}</div>
  </div>`;
}

function dossierColumn(d, screens) {
  if (!d) return `<section class="cr-col cr-file">${empty('Pick a crisis to open its file.', 'globe')}</section>`;
  const demand = d.demandRow;
  const table = d.stage === 'closed'
    ? `<div class="cr-table closed"><b>${esc(d.outcome ? `${d.outcome.provinces ? `${d.outcome.provinces} provinces changed hands. ` : ''}${d.outcome.people ? `${Math.round(d.outcome.people / 1000)}k people moved${d.outcome.dead ? `, ${Math.round(d.outcome.dead / 1000)}k did not survive` : ''}.` : ''}` : '')}</b></div>`
    : `<div class="cr-table">
      <div class="cr-demand"${tipAttr(optionTip(demand ?? { name: '—', desc: '' }))}><small>On the table</small><b>${esc(demand?.name ?? '—')}</b><em>${esc(demand?.desc ?? '')}</em></div>
      ${demand?.verdict ? `<div class="cr-verdict ${demand.verdict.yes ? 'pos' : 'neg'}"${tipAttr(verdictTip(`${d.con[0]?.name} would yield`, demand.verdict))}><small>${esc(d.con[0]?.name ?? '')} would</small><b>${demand.verdict.yes ? 'yield' : 'refuse'}</b><em>${signedV(demand.verdict.sum)}</em></div>` : ''}
      ${d.offerRow ? `<div class="cr-offer"><small>${esc(d.con[0]?.name ?? '')} offers</small><b>${esc(d.offerRow.name)}</b></div>` : ''}
      ${d.mediation ? `<div class="cr-offer"><small>${esc(d.mediation.name)} proposes</small><b>${esc(d.mediation.option.name)}</b></div>` : ''}
    </div>`;
  let actions = '';
  if (d.actions?.kind === 'host') actions = hostActions(d, screens);
  else if (d.actions?.kind === 'backer') actions = backerActions(d, screens);
  else if (d.actions && (d.actions.kind === 'third' || d.actions.kind === 'mediator')) actions = thirdActions(d, screens);
  else if (d.actions) actions = `<p class="cr-note">${esc(ROLE_NAME[d.actions.kind] ?? '')}: our pledge stands. If it comes to war, we fight.</p>`;
  const ratio = d.strength.ratio;
  const balanceTip = { text: `Balance of the sides\nThe claim ${d.strength.pro} : the state ${d.strength.con}\nLeaders count in full, supporters by half. At the showdown the claimant goes to war only when its side is at least ${CRISIS.SHOWDOWN_RATIO}× as strong.` };
  return `<section class="cr-col cr-file">
    <header class="cr-head">
      <span class="cr-flags big">${flag(d.backer, 36, 24)}<i>vs</i>${flag(d.host, 36, 24)}</span>
      <span class="cr-head-t"><b>${esc(d.title)}</b><small>${esc(d.kindLong)} · the ${esc(d.people)}${d.share ? ` · ${Math.round(d.share * 100)}% of ${esc(d.con[0]?.name ?? '')}` : ''}</small></span>
      <span class="cr-head-r">${d.stage === 'closed' ? badge(d.outcome?.kind === 'war' ? 'War' : 'Over', OUTCOME_TONE[d.outcome?.kind] ?? '') : `${badge(d.stageName, d.stage === 'showdown' ? 'neg' : '')}<b>${d.weeksLeft} wk</b>`}</span>
    </header>
    ${d.stage === 'closed' ? `<div class="cr-verdict-line ${OUTCOME_TONE[d.outcome?.kind] ?? ''}">${esc(d.outcome ? d.log[0]?.text ?? '' : '')}</div>` : `<div class="cr-tension"${tipAttr({ text: `Tension ${Math.round(d.tension)}\nRises every week, faster with every supporter, slower with a mediator. At 100, or when the time runs out, it comes to the showdown.` })}><small>Tension</small>${meter(d.tension / 100, { tone: d.tension >= 75 ? 'neg' : 'warn', wide: true })}<b>${Math.round(d.tension)}</b></div>`}
    <div class="cr-body">
      <div class="cr-mid">
        <canvas class="cr-map" data-cr-map></canvas>
        <div class="cr-sides"${tipAttr(balanceTip)}>
          ${sideColumn('For the claim', d.pro, d.strength.pro, 'pro')}
          <div class="cr-balance"><i style="width:${Math.round(Math.min(1, ratio / (1 + ratio)) * 100)}%"></i></div>
          ${sideColumn('For the state', d.con, d.strength.con, 'con')}
        </div>
      </div>
      <div class="cr-deal">
        ${table}
        ${actions}
        <ol class="cr-log">${d.log.slice(0, 4).map((row) => `<li><small>${monthOf(row.turn)}</small>${esc(row.text)}</li>`).join('')}</ol>
      </div>
    </div>
  </section>`;
}

export function renderCrisisScreen(screens, me) {
  const world = screens.game.world;
  const view = crisesOverview(world, me.id);
  if (!view.enabled) return `<div class="cr-desk">${empty('World crises are switched off in this world.')}</div>`;
  // Seçim: oyuncunun acil krizi, sonra seçili, sonra ilk açık kriz.
  const ids = [...view.open, ...view.history].map((row) => row.id);
  const urgent = globeView(world, me.id).urgent;
  if (screens.crFocus == null || !ids.includes(screens.crFocus)) screens.crFocus = urgent ?? view.open[0]?.id ?? view.history[0]?.id ?? null;
  const dossier = screens.crFocus != null ? crisisDossier(world, screens.crFocus, me.id) : null;
  screens.crDossier = dossier;
  return `<div class="cr-desk">${worldColumn(view, screens.crFocus)}${dossierColumn(dossier, screens)}</div>`;
}

function confirmFirst(screens, key) {
  if (screens.crConfirm === key) {
    screens.crConfirm = null;
    clearTimeout(screens.crConfirmTimer);
    return true;
  }
  screens.crConfirm = key;
  clearTimeout(screens.crConfirmTimer);
  screens.crConfirmTimer = setTimeout(() => {
    if (screens.crConfirm !== key) return;
    screens.crConfirm = null;
    screens.refresh();
  }, CONFIRM_MS);
  screens.refresh();
  return false;
}

export function bindCrisisScreen(screens) {
  const body = screens.el.body;
  const game = screens.game;
  const done = () => { game.emit?.('diplomacy'); screens.refresh(); };
  for (const btn of body.querySelectorAll('[data-cr-pick]')) {
    btn.onclick = () => {
      screens.crFocus = Number(btn.dataset.crPick);
      screens.crConfirm = null;
      screens.refresh();
    };
  }
  const id = screens.crFocus;
  for (const btn of body.querySelectorAll('[data-cr-join]')) {
    btn.onclick = () => {
      const side = btn.dataset.crJoin;
      if (!confirmFirst(screens, `join:${side}`)) return;
      joinCrisis(game, id, side);
      done();
    };
  }
  for (const btn of body.querySelectorAll('[data-cr-mediate]')) {
    btn.onclick = () => { mediateCrisis(game, id, btn.dataset.crMediate); done(); };
  }
  for (const btn of body.querySelectorAll('[data-cr-host]')) {
    btn.onclick = () => {
      const [action, option] = btn.dataset.crHost.split(':');
      // Geri dönüşü olmayan: kabul ve tek taraflı uygulama iki tık ister.
      if ((action === 'accept' || action === 'impose') && !confirmFirst(screens, btn.dataset.crHost)) return;
      hostRespond(game, id, action, option ?? null);
      done();
    };
  }
  for (const btn of body.querySelectorAll('[data-cr-backer]')) {
    btn.onclick = () => {
      const [action, option] = btn.dataset.crBacker.split(':');
      if ((action === 'war' || action === 'backDown') && !confirmFirst(screens, action)) return;
      backerRespond(game, id, action, option ?? null);
      done();
    };
  }
  const canvas = body.querySelector('[data-cr-map]');
  if (canvas && screens.crDossier) mountCrisisMap(canvas, crisisMapModel(game.world, screens.crDossier));
}
