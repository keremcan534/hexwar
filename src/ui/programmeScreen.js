// PARTİ PROGRAMI EKRANI (F1) — dört partinin tek büyük ağacı (TASARIM §20).
//
// Kerem: "bir siyasi partiyi tutunca o partinin teknoloji ağacı gibi bir şey
// açılmalı ... moba rpg wow gibi oyunların skill tree'leri gibi; dev bir yer,
// skill tree bölümlere ayrılır, her bölüm başka bir ideoloji ile açılır."
//
// Yerleşim yetenek ağacı penceresidir: dört bölüm yan yana, her bölüm üç sütun ×
// beş satır simge; satırın solunda kapısı (o bölüme harcanması gereken kademe),
// önkoşul bir üst satırdan inen çizgidir. Hükûmetteki partinin bölümü yanar,
// ötekiler uyur. Düğüme tık onu SEÇER ve sağdaki inceleme ona sabitlenir; kademeyi
// incelemedeki düğme, Enter ya da çift tık alır. Üstünden geçen fare seçimi
// değiştirmez, bilgisi gecikmeli kartla gelir (Kerem 2026-11-29: soldan seçip
// sağdaki Adopt'a giderken yoldaki ikonlar incelemeyi değiştiriyordu).
//
// Saf görünüm: sayılar game/programme.js programmeView'dan; eylemler data-*
// ile işaretlenir, bindProgrammeScreen bağlar.

import { adoptReform, programmeView } from '../game/programme.js';
import { MANDATE } from '../game/programmeDefs.js';
import { badge, esc, kpi, kpiRow, num, tipAttr } from './kit.js';
import { glyph } from './icons/glyphs.js';
import { provideTooltip } from './tooltip.js';

const nodeArt = (id) => `<img src="assets/programme/${id}.webp" alt="" draggable="false">`;
const sectionArt = (party) => `<img src="assets/programme/sec_${party}.webp" alt="" draggable="false">`;

const STATE_LABEL = {
  maxed: ['adopted', 'gold'], open: ['available', 'pos'], ready: ['waiting for mandate', ''], locked: ['locked', 'dim'],
};

/** İncelenecek varsayılan düğüm: hükûmetin bölümünde ilk alınabilir, yoksa ilk alınmamış. */
function defaultInspect(view) {
  const section = view.sections.find((s) => s.governing) ?? view.sections[0];
  return (section.nodes.find((n) => n.state === 'open') ?? section.nodes.find((n) => n.state !== 'maxed') ?? section.nodes[0]).id;
}

function findNode(view, id) {
  for (const section of view.sections) {
    const node = section.nodes.find((n) => n.id === id);
    if (node) return { section, node };
  }
  return null;
}

const effectRows = (lines, cls = '') => lines.map((line) => {
  const [value, ...label] = line.split(' ');
  const signed = /^[+−]/.test(value);
  return `<div class="tq-eff ${cls}"><b class="${value.startsWith('−') ? 'neg' : 'pos'}">${signed ? esc(value) : glyph('diamond', 'ctl')}</b><span>${esc(signed ? label.join(' ') : line)}</span></div>`;
}).join('');

/** Son çizilen görünüm: düğüm kartı (aşağıda) ekranın gösterdiği sayıyı okusun. */
let shownView = null;

/**
 * Düğümün bilgi kartı: seçimi değiştirmeden bakmanın yolu. Seçili düğüm zaten sağdaki
 * incelemededir, onun kartı açılmaz.
 */
provideTooltip('prg-node', (id, element) => {
  if (element?.classList.contains('is-inspected')) return null;
  const found = shownView ? findNode(shownView, id) : null;
  if (!found) return null;
  const { node } = found;
  const why = node.state === 'maxed' ? [] : node.blockers;
  return {
    type: 'mechanic',
    title: node.name,
    value: node.rank > 0 && !node.active ? 'asleep' : STATE_LABEL[node.state][0],
    text: esc(node.desc),
    effectsLabel: node.max > 1 ? 'Each rank' : 'Effect',
    effects: node.perRank.map((line) => {
      const [value, ...label] = line.split(' ');
      return /^[+−]/.test(value) ? { label: label.join(' '), value } : { label: line, value: '' };
    }),
    footer: why.length ? why.map(esc).join(' · ') : null,
  };
});

/** Sağdaki inceleme paneli (seçim değişince yalnız bu parça yenilenir). */
export function programmeInspector(view, nodeId) {
  const found = findNode(view, nodeId);
  if (!found) return '<p class="tq-empty">Click a reform to see what it does.</p>';
  const { section, node } = found;
  const [label, tone] = STATE_LABEL[node.state];
  const status = node.rank > 0 && !node.active ? badge('asleep', 'dim') : badge(label, tone);
  const nextRank = Math.min(node.max, node.rank + 1);
  const why = node.state === 'maxed' ? [] : node.blockers;
  const enshrined = node.enshrined
    ? `<p class="prg-enshrine-note">${glyph('laurel', 'ctl')} Enshrined: once adopted it works whoever governs.</p>`
    : `<p class="tq-note">Works only while the ${esc(section.name)} govern${node.rank > 0 && !section.governing ? ' — asleep now, it wakes when they return' : ''}.</p>`;
  const action = node.state === 'maxed' ? ''
    : `<div class="tq-actions"><button type="button" class="k-btn primary" data-prg-adopt="${esc(node.id)}"${node.state === 'open' ? '' : ' disabled'}>${node.rank ? `Adopt rank ${nextRank}` : 'Adopt'} · 1 mandate<kbd>Enter</kbd></button></div>`;
  return `<figure class="tq-hero prg-hero${node.enshrined ? ' is-enshrined' : ''} is-${node.state}" style="--party:${section.color}">
      <span class="tq-hero-art">${nodeArt(node.id)}</span>
      <figcaption><small>${esc(section.name)} · ${esc(section.columns[node.col])}</small><h3>${esc(node.name)}</h3></figcaption>
    </figure>
    <span class="tq-meta">${status}<b>${node.rank} / ${node.max}</b>${node.enshrined ? '<em class="prg-enshrined-tag">enshrined</em>' : ''}</span>
    <p class="tq-desc">${esc(node.desc)}</p>
    <div class="tq-sec"><small>${node.max > 1 ? 'Each rank' : 'Effect'}</small>${effectRows(node.perRank)}</div>
    ${node.rank > 0 && node.max > 1 ? `<div class="tq-sec"><small>Now (${node.rank}/${node.max})${node.active ? '' : ' — asleep'}</small>${effectRows(node.now, node.active ? '' : 'is-asleep')}</div>` : ''}
    ${enshrined}
    ${why.length ? `<div class="tq-sec"><small>Needs</small><ul class="prg-needs">${why.map((text) => `<li>${esc(text)}</li>`).join('')}</ul></div>` : ''}
    ${action}`;
}

function sectionHtml(view, section, inspect) {
  const status = section.governing
    ? `<span class="prg-sec-status is-on"${tipAttr({ text: `In government\nThe ${section.name} write the programme: every week they turn their support into mandate (+${num(view.perYear, 1)} a year now). Their reforms work while they govern.` })}>In government</span>`
    : `<span class="prg-sec-status"${tipAttr({ text: `Out of office\nOnly the governing party writes its programme. ${section.spent ? `${section.spent} reforms of the ${section.name} sleep until they govern again; enshrined ones keep working.` : `Bring the ${section.name} to power (elections, the course of the state, or the crown) to open this section.`}` })}>${section.dormant ? 'Asleep' : 'Out of office'}</span>`;
  const gates = Array.from({ length: 5 }, (_, row) => {
    const need = row * view.rowPoints;
    const open = section.spent >= need;
    return `<span class="prg-gate${open ? ' is-open' : ''}" style="grid-row:${row + 2}"${tipAttr({ text: `Row ${row + 1}\n${row === 0 ? 'Open from the start.' : `Opens after ${need} reforms in the ${section.name}' programme (${section.spent} so far).`}` })}>${row === 0 ? '' : need}</span>`;
  }).join('');
  const heads = section.columns.map((name, col) => `<span class="prg-col-head" style="grid-column:${col + 2}">${esc(name)}</span>`).join('');
  const nodes = section.nodes.map((node) => {
    const req = node.req ? section.nodes.find((n) => n.id === node.req) : null;
    const cls = [
      'prg-node', `is-${node.state}`,
      node.active ? 'is-active' : '',
      node.rank > 0 && !node.active ? 'is-asleep' : '',
      node.enshrined ? 'is-enshrined' : '',
      req ? `has-req${req.rank >= req.max ? ' req-met' : ''}` : '',
      node.id === inspect ? 'is-inspected' : '',
    ].filter(Boolean).join(' ');
    return `<button type="button" class="${cls}" data-prg-node="${esc(node.id)}"${tipAttr('prg-node', node.id)} style="grid-row:${node.row + 2};grid-column:${node.col + 2}"
      aria-label="${esc(node.name)}, ${node.rank} of ${node.max}, ${STATE_LABEL[node.state][0]}">
      <span class="prg-ico">${nodeArt(node.id)}</span>
      <em class="prg-rank">${node.rank}/${node.max}</em>
      <b>${esc(node.name)}</b>
    </button>`;
  }).join('');
  return `<section class="prg-sec k-panel${section.governing ? ' is-governing' : ''}" data-party="${section.id}" style="--party:${section.color}">
    <header class="prg-sec-head">
      <span class="prg-sec-emblem">${sectionArt(section.id)}</span>
      <span class="prg-sec-name"${tipAttr({ text: `${section.name}\n${section.motto}. ${section.pitch}\nSupport ${Math.round(section.support)}%.` })}><b>${esc(section.name)}</b><small>${esc(section.motto)}</small></span>
      ${status}
    </header>
    <div class="prg-sec-meta">
      <span class="prg-sec-bar" aria-hidden="true"><i style="width:${(section.spent / section.total * 100).toFixed(1)}%"></i></span>
      <small${tipAttr({ text: `${section.name}' programme\n${section.spent} of ${section.total} reforms adopted · ${section.enshrinedDone} of ${section.enshrinedTotal} enshrined · support ${Math.round(section.support)}%${section.bank >= 0.01 && !section.governing ? `\nUnspent mandate kept for their return: ${num(section.bank, 1)}` : ''}` })}>${section.spent} / ${section.total}</small>
    </div>
    <p class="prg-platform"${tipAttr({ text: `Party platform\nWhat the ${section.name} give simply by governing, before any reform. ${section.pitch}` })}>${section.platform.map(esc).join(' · ')}</p>
    <div class="prg-grid">${heads}${gates}${nodes}</div>
  </section>`;
}

/**
 * @param {object} state screens.prg ({ inspect })
 */
export function renderProgramme(game, me, state) {
  const view = programmeView(game.world, me);
  state.view = view;
  shownView = view;
  const inspect = findNode(view, state.inspect) ? state.inspect : defaultInspect(view);
  state.inspect = inspect;
  const governing = view.sections.find((s) => s.governing);
  const asleep = view.sections.filter((s) => !s.governing)
    .reduce((sum, s) => sum + s.nodes.filter((n) => n.rank > 0 && !n.enshrined).reduce((a, n) => a + n.rank, 0), 0);
  const enshrinedDone = view.sections.reduce((sum, s) => sum + s.enshrinedDone, 0);
  const enshrinedTotal = view.sections.reduce((sum, s) => sum + s.enshrinedTotal, 0);
  const whole = Math.floor(view.bank + 1e-9);

  const kpis = kpiRow([
    kpi({
      icon: governing ? sectionArt(governing.id) : '', label: 'Governing party', cls: 'is-text hero',
      value: esc(view.rulingName ?? '—'),
      sub: governing ? `${Math.round(governing.support)}% support · ${Math.floor(view.incumbency.years)} yr in office` : '',
      tip: { text: `Governing party\nOnly the party in government writes its programme. Change it at the elections, with the course of the state, or — under an absolute monarchy — by appointing a new government on the Politics screen.${view.incumbency.enabled ? `\nIn office ${num(view.incumbency.years, 1)} years: the people tire of a long government, −${num(view.incumbency.cost, 1)} support now (at most −${view.incumbency.max}). The clock resets when another party takes over; the course of the state can hold support up.` : ''}` },
    }),
    kpi({
      icon: nodeArt('mandate'), label: 'Mandate', value: String(whole),
      sub: view.complete ? 'programme complete' : view.weeksToNext != null ? `+${num(view.perYear, 1)} a year · next in ${view.weeksToNext} wk` : `+${num(view.perYear, 1)} a year`,
      meter: view.complete ? 1 : view.bank - whole, meterTone: 'pos',
      tip: { text: `Mandate\nOne point adopts one rank of a reform in the governing party's programme. The government earns ${num(view.weekly, 3)} a week: ${Math.round(MANDATE.FLOOR * 100)}% base plus its support (${Math.round(view.support * 100)}%) — a popular government reforms faster. A complete programme earns nothing more.` },
    }),
    kpi({
      label: 'Programme', value: governing ? `${governing.spent}<small> / ${governing.total}</small>` : '—',
      sub: governing ? `${governing.name} reforms` : '', meter: governing ? governing.spent / governing.total : 0,
      tip: { text: 'Programme\nReforms the governing party has adopted. Each row of its section opens after four more.' },
    }),
    kpi({
      label: 'Enshrined', value: `${enshrinedDone}<small> / ${enshrinedTotal}</small>`, sub: 'outlast their party',
      tip: { text: 'Enshrined reforms\nTwo reforms of every party are written into the constitution: once adopted they keep working whoever governs.' },
    }),
    kpi({
      label: 'Asleep', value: String(asleep), sub: asleep ? 'ranks of other parties' : 'nothing waiting',
      tip: { text: 'Asleep\nReforms of a party out of office. Nothing is lost: they work again the week that party returns to government.' },
    }),
  ]);

  const legend = `<div class="tq-legend prg-legend">
    <span><i class="lg prg-lg is-maxed"></i>adopted</span><span><i class="lg prg-lg is-open"></i>available</span><span><i class="lg prg-lg is-ready"></i>waiting for mandate</span>
    <span><i class="lg prg-lg is-asleep"></i>asleep — party out of office</span><span><i class="lg prg-lg is-locked"></i>locked</span><span><i class="lg prg-lg prg-lg-ens"></i>enshrined — works whoever governs</span>
    <span class="tq-keys"><b>Click</b> select · <b>Double-click</b> or <kbd>Enter</kbd> adopt a rank · <kbd>←</kbd><kbd>→</kbd><kbd>↑</kbd><kbd>↓</kbd> move · rows open after 4, 8, 12 and 16 reforms</span>
  </div>`;

  // Ağacın kartları ağacın içinde kalır (data-tip-bounds, tooltip.js sideBounds): sağ
  // bölümün düğüm kartı incelemeye taşıp seçili düğümün Adopt'unu örtüyordu.
  return `<div class="prg-screen tq">
    ${kpis}
    <div class="prg-body">
      <div class="prg-tree" data-tip-bounds>${view.sections.map((section) => sectionHtml(view, section, inspect)).join('')}</div>
      <aside class="prg-inspector tq-inspector" data-prg-inspector aria-live="polite">${programmeInspector(view, inspect)}</aside>
    </div>
    ${legend}
  </div>`;
}

/**
 * Düğüm ve inceleme bağları. `screens.prg` durumu taşır; `inspect` SEÇİLİ düğümdür.
 * Seçimi tık, klavye odağı ve oklar değiştirir, fare üstünden geçmek değiştirmez:
 * oyuncu seçtiği düğümden sağdaki Adopt'a giderken başka ikonların üstünden geçer.
 */
export function bindProgrammeScreen(screens) {
  if (screens.active !== 'programme') return;
  const { game } = screens;
  const me = screens.me;
  const body = screens.el.body;
  const state = (screens.prg ??= { inspect: null });
  const select = (id) => {
    if (!id || state.inspect === id || !state.view) return;
    state.inspect = id;
    const panel = body.querySelector('[data-prg-inspector]');
    if (panel) {
      panel.innerHTML = programmeInspector(state.view, id);
      panel.classList.remove('is-swapping');
      void panel.offsetWidth;
      panel.classList.add('is-swapping');
      bindAdopt();
    }
    for (const node of body.querySelectorAll('.prg-node.is-inspected')) node.classList.remove('is-inspected');
    body.querySelector(`.prg-node[data-prg-node="${CSS.escape(id)}"]`)?.classList.add('is-inspected');
  };
  const adopt = (id) => {
    if (adoptReform(game, me, id)) screens.refresh();
  };
  const bindAdopt = () => {
    for (const btn of body.querySelectorAll('[data-prg-adopt]')) btn.onclick = () => adopt(btn.dataset.prgAdopt);
  };
  for (const btn of body.querySelectorAll('[data-prg-node]')) {
    btn.onfocus = () => select(btn.dataset.prgNode);
    btn.onclick = () => select(btn.dataset.prgNode);
    // Tık yalnız seçer (tek tık kademe alsaydı "seç, sonra onayla" diyen oyuncu
    // Adopt'a basınca ikinci kademeyi de öderdi); çift tık düğmeye gitmeden alır.
    btn.ondblclick = () => {
      if (btn.classList.contains('is-open')) adopt(btn.dataset.prgNode);
    };
  }
  bindAdopt();
}

/**
 * Klavye: oklar ağaçta gezer (←→ sütun, bölüm sınırını geçer; ↑↓ satır; odak seçer),
 * Enter seçili düğümün bir kademesini alır. Döner: tuş kullanıldı mı.
 */
export function programmeKey(screens, event) {
  const state = screens.prg;
  const view = state?.view;
  if (!view || event.ctrlKey || event.altKey || event.metaKey) return false;
  const found = findNode(view, state.inspect);
  if (event.key === 'Enter') {
    if (!found || found.node.state !== 'open') return false;
    if (adoptReform(screens.game, screens.me, found.node.id)) screens.refresh();
    return true;
  }
  const step = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[event.key];
  if (!step || !found) return false;
  // Dört bölüm tek ızgaradır: sütun = bölüm × 3 + damar.
  const cells = view.sections.flatMap((section, s) => section.nodes.map((node) => ({ id: node.id, row: node.row, col: s * 3 + node.col })));
  const here = cells.find((c) => c.id === found.node.id);
  const [dr, dc] = step;
  const candidates = cells.filter((c) => (dr ? Math.sign(c.row - here.row) === dr : Math.sign(c.col - here.col) === dc));
  if (!candidates.length) return true;
  // En yakın: hareket ekseninde en kısa, sonra öteki eksende en kısa.
  const dist = (c) => (dr ? Math.abs(c.row - here.row) * 10 + Math.abs(c.col - here.col) : Math.abs(c.col - here.col) * 10 + Math.abs(c.row - here.row));
  const next = candidates.sort((a, b) => dist(a) - dist(b))[0];
  screens.el.body.querySelector(`.prg-node[data-prg-node="${CSS.escape(next.id)}"]`)?.focus({ preventScroll: true });
  return true;
}
