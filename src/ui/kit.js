// ARAYÜZ KİTİ — Uluslar Çağı ekranlarının ortak bileşenleri.
//
// Neden ayrı bir kit: ilk taslak ekranlar her paneli `etiket ......... değer`
// satırlarıyla kurdu; satır tam genişliğe yayılınca etiketle değer arasında
// 400 piksel boşluk kalıyor, her şey aynı boy düz metin görünüyordu
// (kör bakışta "Paint'ten yapıştırma"). Kit üç kural koyar:
//   1. Her panelin TEK ana metriği vardır ve büyüktür (kpi).
//   2. Liste satırı kendi sütununda kalır; sütunlar ızgaraya dizilir (ledger).
//   3. Her sayı açıklanır: bileşen `tip` alırsa `data-tip` yazar, kart
//      tooltip.js'in sağlayıcısından gelir. Açıklamasız sayı bırakılmaz.
//
// Katman notu: yalnız HTML dizgisi üretir; oyun durumu okumaz.

import { diplomacyArt, eventArt } from './icons/art.js';

/**
 * Panel başlığının madalyonu, başlıktan (Kerem 2026-11-28: "ikonların öne çıktığı daha
 * düzenli arayüz"). Ekran ekran `icon` yazmak yerine tek sözlük: aynı kavram her ekranda
 * aynı madalyonu taşır. Başlık burada yoksa ikon yok; panel kendi `icon`'unu verirse o geçer.
 */
const TITLE_ART = {
  Output: () => realArt('output', 'sm'),
  "This week's output": () => realArt('output', 'sm'),
  Bills: () => realArt('bills', 'sm'),
  'Development fund': () => realArt('development_fund', 'sm'),
  'State focus': () => realArt('development_fund', 'sm'),
  States: () => realArt('invested', 'sm'),
  'Economic laws': () => realArt('industry', 'sm'),
  'Production lines': () => realArt('industry', 'sm'),
  'Army and people': () => realArt('army_draws', 'sm'),
  Resources: () => realArt('exports', 'sm'),
  'Trade law': () => realArt('exports', 'sm'),
  Embargoes: () => diplomacyArt('embargo', 'sm'),
  Growth: () => realArt('population', 'sm'),
  Education: () => realArt('literacy', 'sm'),
  Peoples: () => realArt('peoples', 'sm'),
  Citizenship: () => realArt('full_citizens', 'sm'),
  'National movements': () => realArt('unrest', 'sm'),
  'Restless states': () => realArt('unrest', 'sm'),
  'Fusion of peoples': () => realArt('peoples', 'sm'),
  'Penal states': () => eventArt('martial_law', 'sm'),
  'Occupied land': () => eventArt('collapse', 'sm'),
  Parties: () => realArt('power', 'sm'),
  Laws: () => realArt('stability', 'sm'),
  Decisions: () => realArt('power', 'sm'),
  Advisors: () => realArt('officers', 'sm'),
  'National agenda': () => realArt('researching', 'sm'),
  'War exhaustion': () => realArt('exhaustion', 'sm'),
  Nations: () => realArt('allies', 'sm'),
  Requests: () => diplomacyArt('pact', 'sm'),
  'Peace offers': () => diplomacyArt('peace', 'sm'),
  'Our wars': () => realArt('war_support', 'sm'),
  'World wars': () => realArt('war_support', 'sm'),
  Commitments: () => diplomacyArt('alliance', 'sm'),
  Vassals: () => diplomacyArt('vassal', 'sm'),
  'Great powers': () => realArt('stability', 'sm'),
};

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

// Ortak para birimi oyun katmanında tanımlıdır (game/money.js): oyunun kendi
// cümleleri de aynı sembolü yazar. Kit yalnız yeniden dışa aktarır.
export { CURRENCY, money, signedMoney } from '../game/money.js';
import { kpiArt, kpiKey, realArt } from './icons/art.js';
import { effectParts } from '../game/modifiers.js';

export const num = (value, digits = 1) => (Number.isFinite(value) ? value.toFixed(digits) : '—');
export const signed = (value, digits = 1) => `${value >= 0 ? '+' : '−'}${Math.abs(value ?? 0).toFixed(digits)}`;
export const pct = (value) => `${Math.round((value ?? 0) * 100)}%`;
export const pts = (value) => `${value >= 0 ? '+' : '−'}${Math.abs(Math.round((value ?? 0) * 100))}`;
export const tone = (value) => (value < 0 ? 'neg' : value > 0 ? 'pos' : '');

/** Büyük sayıyı kısalt: 12 400 → 12.4K. */
export function short(value) {
  const n = Number(value) || 0;
  const abs = Math.abs(n);
  if (abs >= 1e6) return `${(n / 1e6).toFixed(abs >= 1e7 ? 1 : 2)}M`;
  if (abs >= 1e4) return `${(n / 1e3).toFixed(abs >= 1e5 ? 0 : 1)}K`;
  return Math.round(n).toLocaleString('en-US');
}

/** Tooltip öznitelikleri: `tip` sağlayıcı adı ya da { text } düz metin. */
export function tipAttr(tip, arg = '') {
  if (!tip) return '';
  if (typeof tip === 'object') return ` data-tip="text" data-tip-text="${esc(tip.text)}"`;
  return ` data-tip="${esc(tip)}"${arg !== '' && arg != null ? ` data-tip-arg="${esc(arg)}"` : ''}`;
}

/** Engel listesi: düğmeyi kapatır ve sebebini kartla söyler. */
export function blockedAttr(blockers) {
  if (!blockers?.length) return '';
  return ` disabled aria-disabled="true" data-tip="text" data-tip-text="${esc(['Not possible now', ...blockers].join('\n'))}"`;
}

/**
 * Gösterge kutusu: simge, versal etiket, büyük değer, alt satır. `meter`
 * verilirse alt kenarda ince bir dolum çubuğu (0-1) çizer.
 */
export function kpi({ icon = '', label, value, sub = '', tip = null, arg = '', cls = '', meter = null, meterTone = '' }) {
  // Kartın arkası görsel (Kerem 2026-11-15: "şu kutuların arkası görsel
  // olabilir"): kendi resmi ya da ekranın fotoğrafından panorama (art.kpiArt).
  const key = kpiKey(label);
  // Gerçek madalyonu olan kart onu taşır (ikonsuz kartlar da: Army draws, Officers).
  const face = realArt(key) || icon;
  return `<div class="k-kpi ${cls}" data-kpi="${esc(key)}"${tipAttr(tip, arg)}>
    ${kpiArt(key)}
    ${face ? `<span class="k-kpi-ico${realArt(key) ? ' is-real' : ''}">${face}</span>` : ''}
    <span class="k-kpi-body">
      <small>${esc(label)}</small>
      <b>${value}</b>
      ${sub ? `<em>${sub}</em>` : ''}
    </span>
    ${meter != null ? `<i class="k-kpi-meter ${meterTone}"><i style="width:${Math.round(Math.max(0, Math.min(1, meter)) * 100)}%"></i></i>` : ''}
  </div>`;
}

/**
 * Değiştiriciler renkli çip dizisi: iyi yeşil, kötü kırmızı (Kerem: "bonuslar renkli").
 * Parti, danışman ve karar kartları aynı dili konuşur.
 */
export function effectChips(effects, { short = true } = {}) {
  return effectParts(effects, { short }).map((part) => `<span class="k-fx ${part.good ? 'good' : 'bad'}">${esc(part.text)}</span>`).join('');
}

export function kpiRow(items) {
  return `<div class="k-kpis" style="--n:${items.length}">${items.join('')}</div>`;
}

/**
 * AUTO hapı. Oyun durumunu çağıran okur (kit durum okumaz): `area`
 * DELEGATION_AREAS kaydı, `on` anahtarın hâli, `last` hükûmetin son eylemi.
 * `key` verilmezse rozet yazılmaz (panel içi anahtarın kısayolu yok).
 */
export function autoPill(area, { on, last = null, key = '' } = {}) {
  const tip = [
    `${area.name} · ${on ? 'run by the government' : 'in your hands'}`,
    on ? area.desc : 'You hold this portfolio yourself. Turn AUTO on to hand it to the government; your own orders always come first.',
    on && last ? `\nLast: ${last.text}\n${last.reason}` : '',
    key ? `\nShortcut: ${key}` : '',
  ].filter(Boolean).join('\n');
  return `<button class="auto-pill${on ? ' on' : ''}" data-auto="${area.id}" aria-pressed="${on}"
      data-tip="text" data-tip-text="${esc(tip)}"><i class="auto-led" aria-hidden="true"></i>AUTO <b>${on ? 'ON' : 'OFF'}</b>${key ? `<kbd>${esc(key)}</kbd>` : ''}</button>`;
}

/** Panel: pirinç başlık şeridi + gövde. `right` başlığın sağ ucu (özet/düğme). */
/**
 * Panel. `icon` (art.js HTML'i) başlığın önüne oturur; başlık yüksekliğini
 * değiştirmez (CSS negatif kenar), panel listesi kaymaz.
 */
export function panel(title, body, { sub = '', right = '', cls = '', tip = null, arg = '', icon = '' } = {}) {
  return `<section class="k-panel ${cls}">
    <header class="k-head"${tipAttr(tip, arg)}><h3>${icon || (TITLE_ART[title]?.() ?? '')}${esc(title)}</h3>${sub ? `<small>${sub}</small>` : ''}${right ? `<span class="k-head-r">${right}</span>` : ''}</header>
    <div class="k-body">${body}</div>
  </section>`;
}

/**
 * Defter: simgeli, sıkı satırlar. Satır { icon, label, value, tone, tip,
 * arg, sub, strong }. Kendi sütun genişliğinde kalır.
 */
export function ledger(list, cls = '') {
  return `<div class="k-ledger ${cls}">${list.filter(Boolean).map((row) => `
    <div class="k-row${row.strong ? ' strong' : ''}${row.cls ? ` ${row.cls}` : ''}"${tipAttr(row.tip, row.arg)}>
      ${row.icon !== undefined ? `<span class="k-row-ico">${row.icon ?? ''}</span>` : ''}
      <span class="k-row-label">${row.label}${row.sub ? `<small>${row.sub}</small>` : ''}</span>
      <b class="k-row-val ${row.tone ?? ''}">${row.value}</b>
    </div>`).join('')}</div>`;
}

/** Yatay dolum çubuğu (0-1). `mark` hedef/tavan çizgisi (0-1). */
export function meter(share, { tone: t = '', mark = null, wide = false } = {}) {
  const w = Math.round(Math.max(0, Math.min(1, share ?? 0)) * 100);
  return `<span class="k-meter ${t}${wide ? ' wide' : ''}"><i style="width:${w}%"></i>${mark != null ? `<b style="left:${Math.round(Math.max(0, Math.min(1, mark)) * 100)}%"></b>` : ''}</span>`;
}

/**
 * Formül zinciri: taban × çarpanlar = sonuç, tek satırda pul pul. Eski
 * "Coal supply ............ ×1.00" satırları formülü dikine dağıtıyordu;
 * zincir onu bir bakışta okutur, her pulun kendi açıklaması vardır.
 */
export function chain(base, factors, result) {
  const pill = (p, op) => `<span class="k-pill ${p.tone ?? (op === '×' && p.value < 0.995 ? 'neg' : op === '×' && p.value > 1.005 ? 'pos' : '')}"${tipAttr(p.tip ?? { text: p.label }, p.arg)}>
    ${op ? `<i>${op}</i>` : ''}<b>${p.text ?? num(p.value, 2)}</b><small>${esc(p.label)}</small></span>`;
  return `<div class="k-chain">${pill(base, '')}${factors.map((f) => pill(f, '×')).join('')}<span class="k-eq">=</span>${pill(result, '')}</div>`;
}

/** Kademe pulları: 1..max, dolu/boş, `cap` tavan çizgisi. */
export function pips(value, max, cap = max) {
  let out = '';
  for (let i = 1; i <= max; i++) {
    out += `<i class="${i <= value ? 'on' : ''}${i > cap ? ' locked' : ''}"></i>`;
  }
  return `<span class="k-pips">${out}</span>`;
}

/** Bölünmüş kontrol (yasa seçenekleri gibi). */
export function segmented(options) {
  return `<div class="k-seg">${options.map((o) => `<button class="k-seg-b${o.on ? ' on' : ''}${o.confirm ? ' confirming' : ''}"
    ${o.attrs ?? ''}${o.on ? ' aria-pressed="true"' : ''}${tipAttr(o.tip, o.arg)}${o.on ? ' disabled' : o.blocked ? ' disabled aria-disabled="true"' : ''}>${o.label}</button>`).join('')}</div>`;
}

/** Boş durum: tek satır, soluk. `vig`: büyük kutuda konunun gravürü (skin.css §15). */
export function empty(text, vig = '') {
  return `<p class="k-empty"${vig ? ` data-vig="${vig}"` : ''}>${esc(text)}</p>`;
}

/** Küçük, inline etiket rozeti. */
export function badge(text, cls = '') {
  return `<span class="k-badge ${cls}">${esc(text)}</span>`;
}

// ------------------------------------------------------------- SIRALAMA ---
//
// SIRALANABİLİR TABLO (Kerem: "sıralama yok"). Başlık hücresi bir düğmedir:
// ilk tık sayıda büyükten küçüğe, adda A→Z; ikinci tık tersine çevirir;
// üçüncü tık tablonun KENDİ sırasına döner (Development'ta fonun alacağı
// sıra). Durum ekran nesnesindedir (screens.uc.sort), kayda girmez; bu
// yardımcılar yalnız HTML yazar ve diziyi sıralar. Sütun tanımı tektir:
// { label, value(row), text, cls, tip } — başlık, sıra ve özet aynı yerden.

/** Başlık tıkının yeni sırası: ilk yön, ters yön, sonra tablonun kendi sırası (null). */
export function nextSort(sort, key, text = false) {
  const first = text ? 1 : -1;
  if (sort?.key !== key) return { key, dir: first };
  return sort.dir === first ? { key, dir: -first } : null;
}

/**
 * Sıralanabilir başlık hücresi. Ok işaretinin yeri her başlıkta ayrılmıştır
 * (seçili değilken görünmez): sıra değişince başlık yazısı kaymaz.
 * `sort` { key, dir } (dir 1 artan, -1 azalan) ya da null.
 */
export function sortHead(table, key, columns, sort) {
  const col = columns[key];
  const on = sort?.key === key;
  const up = on ? sort.dir > 0 : Boolean(col.text);
  const plain = String(col.label).replace(/<[^>]+>/g, '');
  const hint = `Click: ${col.text ? 'A→Z, again Z→A' : 'highest first, again lowest first'}; a third click restores the default order.`;
  const tip = col.tip ? `${col.tip}\n\n${hint}` : `Sort by ${plain.toLowerCase()}\n${hint}`;
  return `<button type="button" class="k-sort${col.cls ? ` ${col.cls}` : ''}${on ? ' on' : ''}" data-uc-sort="${table}:${key}"${col.text ? ' data-sort-first="asc"' : ''}${tipAttr({ text: tip })}><span>${col.label}</span><i class="k-sort-ind" aria-hidden="true">${up ? '▲' : '▼'}</i></button>`;
}

/**
 * Satırları `sort`a göre dizer. Değeri olmayan (null) satır yön ne olursa
 * olsun sonda kalır; eşitlikte tablonun kendi sırası korunur: aynı değerli
 * satırlar haftadan haftaya yer değiştirmez.
 */
export function sortRows(rows, sort, columns) {
  const read = sort ? columns[sort.key]?.value : null;
  if (!read) return rows;
  const blank = (value) => value == null || Number.isNaN(value);
  return rows.map((row, index) => ({ row, index, value: read(row) }))
    .sort((a, b) => {
      if (blank(a.value) || blank(b.value)) return blank(a.value) === blank(b.value) ? a.index - b.index : blank(a.value) ? 1 : -1;
      const diff = typeof a.value === 'string' ? a.value.localeCompare(b.value) : a.value - b.value;
      return diff * sort.dir || a.index - b.index;
    })
    .map((entry) => entry.row);
}

/** Etkin sıralamanın adı ("sorted by gain / wk, highest first"); tablonun kendi sırasında null. */
export function sortLabel(sort, columns) {
  const col = sort ? columns[sort.key] : null;
  if (!col) return null;
  const way = col.text ? (sort.dir > 0 ? 'A→Z' : 'Z→A') : (sort.dir < 0 ? 'highest first' : 'lowest first');
  return `sorted by ${String(col.label).replace(/<[^>]+>/g, '').toLowerCase()}, ${way}`;
}

/**
 * Sparkline (SVG). `zero: false` ölçeği sıfırdan değil verinin en altından
 * başlatır: 9.99 milyonluk nüfusun %1'lik değişimi sıfır tabanlı ölçekte düz
 * bir çubuk görünüyordu.
 */
export function spark(values, { width = 220, height = 42, cls = '', zero: fromZero = true } = {}) {
  const list = (values ?? []).filter(Number.isFinite);
  // Yedek eğriyle AYNI boyda: veri gelince grafik yerine oturur, panel
  // zıplamaz (eskiden tek satır yazı 60 px'lik grafiğe dönüşüyordu).
  if (list.length < 2) return `<span class="k-spark-empty" style="--w:${width}px;--h:${height}px"><small class="k-dim">Not enough history yet</small></span>`;
  const min = fromZero ? Math.min(...list, 0) : Math.min(...list);
  const max = fromZero ? Math.max(...list, 1e-6) : Math.max(...list);
  const span = Math.max(1e-6, max - min);
  const pts2 = list.map((value, index) => {
    const x = (index / (list.length - 1)) * width;
    const y = height - ((value - min) / span) * (height - 2) - 1;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const zero = height - ((0 - min) / span) * (height - 2) - 1;
  return `<svg viewBox="0 0 ${width} ${height}" class="k-spark ${cls}" preserveAspectRatio="none">
    <polygon points="0,${height} ${pts2.join(' ')} ${width},${height}" class="area"/>
    <line x1="0" x2="${width}" y1="${zero.toFixed(1)}" y2="${zero.toFixed(1)}" class="zero"/>
    <polyline points="${pts2.join(' ')}"/></svg>`;
}
