// SAVAŞIN AYRINTISI — SAVAŞ ODASI (2026-11-28, Kerem: "savaş detayı kısmını muhteşem
// bir şeye dönüştürelim insanlar gerçekten wow desinler"). Codex konsepti: dönem
// fotoğrafının önünde iki tarafın savaş sancakları karşı karşıya, ortada dökme pirinç
// cephe çubuğu ve terazi ibresi; altında parşömene mürekkeple çizilmiş cephe levhası,
// altı pirinç madalyon, puan eğrisi, son muharebeler ve tutulan state'lerin levhaları.
//
// Tek kaynak: sağ üst savaş panelinin ve Diplomasi masasının açtığı pencere
// (ui/warDock.js) bu gövdeyi basar. Sayılar game/warView.worldConflicts'ten, eğri ve
// biten muharebeler ui/warRecord.js'in oturum belleğinden gelir; burada hesap yok,
// yalnız okuma. Eylemler veri öznitelikleriyle işaretlenir, bağlamayı çağıran yapar:
//   data-cd-nation  → ülke dosyası
//   data-cd-look    → kamera cepheye
//   data-cd-close   → pencereyi kapat
//
// Malzeme resimdir (assets/ui/war/, kaynak assets/incoming/arayuz/savas-*.webp,
// scripts/art/slice-sheets.py §29); harita ve eğri veridir, tuvale çizilir.

import { SQRT3 } from '../core/hex.js';
import { formatPopulation } from '../game/economy.js';
import { controllerOf } from '../game/control.js';
import { occupiedProvincesOf } from '../game/peace.js';
import { provinceName } from '../game/provinces.js';
import { MEN_PER_STRENGTH } from '../game/warView.js';
import { FONT_DISPLAY, FONT_UI } from '../render/fonts.js';
import { gameDate } from './hud.js';
import { esc, tipAttr } from './kit.js';
import { finishedBattles, scoreHistory } from './warRecord.js';

const loss = (n) => (n > 0 ? `−${formatPopulation(n)}` : '0');
const flag = (id, w, h) => `<span class="flag" data-flag-nation="${id}" data-flag-w="${w}" data-flag-h="${h}" data-flag-style="crest"></span>`;
const ART = 'assets/ui/war';

// İki tarafın mürekkebi: saldıran kızıl, savunan arduvaz mavisi (levha, çubuk, eğri aynı).
const SIDE_INK = ['#9c2a1c', '#2e5b86'];
const SIDE_WASH = ['rgba(156, 42, 28, 0.42)', 'rgba(46, 91, 134, 0.42)'];

/**
 * Çatışmanın puan çubuğu (sağ üst panelin satırları): saldıran SOLDA yazılır, çubuk
 * önde olanın tarafına dolar. Eskiden artı puan sağa doluyor ve "+11" savunanın
 * adının yanında duruyordu; "Irigrad ▬▬ Kazurov +11" Kazurov önde okunuyordu (HUD-08).
 */
export function scoreBarHtml(score) {
  const half = Math.min(50, Math.abs(score) / 2);
  const fill = score > 0
    ? `<i style="left:${(50 - half).toFixed(1)}%;width:${half.toFixed(1)}%"></i>` : `<i style="left:50%;width:${half.toFixed(1)}%"></i>`;
  return `<span class="wd-bar" aria-hidden="true">${fill}</span>`;
}

/** Puan önde olanın adının yanına: "+11" hangi tarafa aitse orada durur. */
export function leadScore(score) {
  return score ? `<em class="cd-lead">+${Math.abs(score)}</em>` : '';
}

/** Çatışmanın kamera hedefi: tutulan state, yoksa savunanın başkenti. */
export function conflictFocusTile(world, c) {
  const province = c?.focusProvince != null ? world.provinces?.[c.focusProvince] : null;
  return province?.center ?? world.nations[c?.lead?.[1]]?.capital ?? null;
}

/** Bir tarafın tuttuğu state'ler (karşı tarafın her üyesinden), pahalıdan ucuza. */
function heldStates(world, mine, theirs) {
  const out = [];
  for (const a of mine) {
    for (const b of theirs) {
      for (const h of occupiedProvincesOf(world, a.id, b.id)) out.push({ ...h, by: a.id, from: b.id });
    }
  }
  return out.sort((x, y) => y.cost - x.cost);
}

/** Sancak, adlar, müttefik armaları ve yorgunluk: bir tarafın künyesi. */
function sideHtml(world, list, leadId, role, sideIdx) {
  const lead = world.nations[leadId];
  const others = list.filter((n) => n.id !== leadId);
  const exh = Math.round((lead?.politics?.exhaustion ?? 0) * 100);
  const allies = others.length
    ? `<div class="wr-allies">${others.slice(0, 6).map((n) => `<button type="button" class="wr-ally" data-cd-nation="${n.id}"${tipAttr({ text: `${n.name}\nFights on this side. Open the dossier.` })}>${flag(n.id, 24, 16)}</button>`).join('')}${others.length > 6 ? `<small>+${others.length - 6}</small>` : ''}</div>`
    : '<div class="wr-allies"><small>no allies</small></div>';
  return `<div class="wr-side wr-${sideIdx ? 'b' : 'a'}">
      <span class="wr-pole" aria-hidden="true"></span>
      <span class="wr-banner" data-flag-nation="${leadId}" data-flag-w="138" data-flag-h="92" data-flag-style="banner" data-flag-war="1"></span>
      <div class="wr-who">
        <small class="wr-role">${role}</small>
        <button type="button" class="wr-name" data-cd-nation="${leadId}"${tipAttr({ text: `${lead?.name ?? '?'}\nLeads the ${role.toLowerCase()}. Open the dossier.` })}>${esc(lead?.name ?? '?')}</button>
        ${allies}
        <div class="wr-exh"${tipAttr({ text: `War exhaustion: ${exh}%\nThe price of the war in losses, years and occupation. From 60% their peoples start to break away; at 85% the nation capitulates.` })}>
          <span>Exhaustion</span><span class="wr-exh-bar"><i style="width:${Math.min(100, exh)}%"></i></span><b>${exh}%</b>
        </div>
      </div>
    </div>`;
}

/** Madalyon: dökme pirinç sikke, altında iki tarafın değeri (ya da tek değer). */
function medal(file, label, a, b, tip) {
  const values = b == null
    ? `<b class="wr-mv">${a}</b>`
    : `<b class="wr-mv"><span class="wr-va">${a}</span><i>·</i><span class="wr-vb">${b}</span></b>`;
  return `<div class="wr-medal"${tipAttr({ text: tip })}><img src="${ART}/${file}.webp" alt="" draggable="false">${values}<small>${label}</small></div>`;
}

/**
 * Savaş odası gövdesi.
 * @param {object} world
 * @param {object} c worldConflicts satırı
 * @param {{ close?: boolean, turn?: number }} [options]
 */
export function conflictDetailHtml(world, c, { close = true, turn = world.turn ?? 0 } = {}) {
  const name = (id) => esc(world.nations[id]?.name ?? '?');
  const [la, lb] = c.lead;
  const lead = c.score > 0 ? la : c.score < 0 ? lb : null;
  // Çubuk bir halat: saldıranın kızılı soldan, savunanın mavisi sağdan; sınır
  // (ibre) önde olanın karşı tarafına doğru itilir. Puan −100…+100.
  const at = Math.max(3, Math.min(97, 50 + c.score / 2));
  const tip = `War score: ${lead != null ? `${world.nations[lead]?.name ?? '?'} leads by ${Math.abs(c.score)}` : 'even'}\nThe line moves toward the side that is losing: the attackers (red) push from the left, the defenders (blue) from the right. At 100 the loser must accept any peace.`;
  const why = c.reason === 'alliance' ? 'Allies were called in.' : c.reason === 'coalition' ? 'A coalition war against an infamous power.' : c.reason === 'crisis' ? 'A crisis turned into war.' : '';

  const heldA = heldStates(world, c.attackers, c.defenders);
  const heldB = heldStates(world, c.defenders, c.attackers);
  const won = finishedBattles(c, 40);
  const side = new Map([...c.attackers.map((n) => [n.id, 0]), ...c.defenders.map((n) => [n.id, 1])]);
  const winsA = won.filter((b) => side.get(b.winner) === 0).length;
  const winsB = won.length - winsA;
  const ground = groundHeld(world, c);
  const fmt = (n) => formatPopulation(n);

  const medals = [
    medal('m_losses', 'Losses', loss(c.lossesA), loss(c.lossesB),
      `Losses (men)\n${name(la)}'s side ${loss(c.lossesA)}, ${name(lb)}'s side ${loss(c.lossesB)}. Approximate: armour and aircraft count fewer men per unit.`),
    medal('m_held', 'States held', c.holdA, c.holdB,
      `States held\nThe attackers hold ${c.holdA} enemy states, the defenders ${c.holdB}. A held state can be demanded at the peace table.`),
    medal('m_battles', 'Battles won', winsA, winsB,
      `Battles won\nSince you began watching this war: ${winsA} won by the attackers, ${winsB} by the defenders. ${c.battles} ${c.battles === 1 ? 'battle is' : 'battles are'} being fought now.`),
    medal('m_weeks', 'Weeks', c.weeks, null,
      `Duration\n${c.weeks} weeks, since ${gameDate(c.since)}.`),
    medal('m_siege', 'Hexes held', fmt(ground[0]), fmt(ground[1]),
      `Ground held\nEnemy hexes under occupation: ${ground[0]} by the attackers, ${ground[1]} by the defenders. Hatched on the front map.`),
    medal('m_allies', 'Nations', c.attackers.length, c.defenders.length,
      `Nations at war\n${c.attackers.length} on the attacking side, ${c.defenders.length} defending.`),
  ].join('');

  // Son muharebeler: süren muharebeler önce (yanan), sonra bitenler.
  const live = (world.battleSystem?.battles ?? []).filter((b) => {
    const sa = side.get(b.attackerNation);
    const sd = side.get(b.defenderNation);
    return sa != null && sd != null && sa !== sd;
  });
  const placeOf = (b) => {
    const tile = world.get?.(b.q, b.r);
    return tile ? provinceName(tile) : '?';
  };
  const rows = [
    ...live.slice(0, 5).map((b) => `<div class="wr-battle live">
        <img src="${ART}/m_battles.webp" alt="" draggable="false">
        <b>Battle of ${esc(placeOf(b))}</b>
        <span class="wr-bside">${flag(b.attackerNation, 20, 14)}${flag(b.defenderNation, 20, 14)}</span>
        <small>in progress · ${loss(Math.round((b.attackerLosses ?? 0) * MEN_PER_STRENGTH))} / ${loss(Math.round((b.defenderLosses ?? 0) * MEN_PER_STRENGTH))}</small>
        <em class="wr-res">raging</em>
      </div>`),
    ...won.slice(0, Math.max(0, 5 - live.length)).map((b) => {
      const ours = side.get(b.winner);
      return `<div class="wr-battle">
        <img src="${ART}/m_battles.webp" alt="" draggable="false">
        <b>Battle of ${esc(b.place)}</b>
        <span class="wr-bside">${flag(b.winner, 20, 14)}</span>
        <small>${esc(gameDate(b.turn))} · ${loss(Math.round(b.lossA * MEN_PER_STRENGTH))} / ${loss(Math.round(b.lossD * MEN_PER_STRENGTH))}</small>
        <em class="wr-res s${ours}">won by ${name(b.winner)}</em>
      </div>`;
    }),
  ];
  const battleList = rows.length ? rows.join('')
    : '<p class="wr-empty"><i class="wr-vig" aria-hidden="true"></i>No battles yet. Armies are still marching to the front.</p>';

  const plates = [...heldA.map((h) => ({ ...h, s: 0 })), ...heldB.map((h) => ({ ...h, s: 1 }))];
  const shown = plates.slice(0, 6);
  const plateHtml = shown.length
    ? `${shown.map((h) => `<div class="wr-plate s${h.s}"${tipAttr({ text: `${provinceName(h.province.center)}\nHeld by ${world.nations[h.by]?.name ?? '?'} (${Math.round(h.share * 100)}% of its hexes), taken from ${world.nations[h.from]?.name ?? '?'}.` })}>${flag(h.by, 20, 14)}<b>${esc(provinceName(h.province.center))}</b><small>${Math.round(h.share * 100)}%</small></div>`).join('')}${plates.length > shown.length ? `<small class="wr-more">+${plates.length - shown.length} more held</small>` : ''}`
    : '<p class="wr-empty">No state has fallen yet.</p>';

  const fronts = c.fronts.length > 1
    ? `<div class="wr-fronts">${c.fronts.map((f) => `<span class="wr-front"${tipAttr({ text: `${name(f.a)} against ${name(f.b)}\n${f.score ? `${name(f.score > 0 ? f.a : f.b)} leads by ${Math.abs(f.score)}` : 'Even'} · ${f.weeks} weeks\nLosses ${loss(f.lossesA)} / ${loss(f.lossesB)} · held ${f.holdA}/${f.holdB}` })}>${flag(f.a, 20, 14)}<i>vs</i>${flag(f.b, 20, 14)}<em>${f.score > 0 ? '+' : ''}${f.score}</em></span>`).join('')}</div>`
    : '';

  return `<div class="cd-view wr" data-cd-key="${esc(c.key)}">
      <header class="wr-hero">
        ${sideHtml(world, c.attackers, la, 'Attackers', 0)}
        <div class="wr-scale"${tipAttr({ text: tip })}>
          <small class="wr-kicker">War score</small>
          <b class="wr-num${lead == null ? '' : lead === la ? ' sa' : ' sb'}">${c.score > 0 ? '+' : ''}${c.score}</b>
          <div class="wr-rail" aria-hidden="true">
            <span class="wr-fill"><i class="wr-fa" style="width:${at.toFixed(1)}%"></i><i class="wr-fb" style="width:${(100 - at).toFixed(1)}%"></i></span>
            <i class="wr-ptr" style="--at:${(at / 100).toFixed(3)}"></i>
          </div>
          <small class="wr-lead">${lead != null ? `${name(lead)} leads` : 'Even'} · ${c.weeks} ${c.weeks === 1 ? 'week' : 'weeks'} · since ${esc(gameDate(c.since))}</small>
        </div>
        ${sideHtml(world, c.defenders, lb, 'Defenders', 1)}
      </header>
      <div class="wr-body">
        <section class="wr-map wr-sec">
          <h5 class="wr-h">The front</h5>
          <canvas class="wr-map-cv" data-cd-map aria-label="Map of the front"></canvas>
          <div class="wr-legend"><span class="sa"><i></i>${name(la)}'s side</span><span class="sb"><i></i>${name(lb)}'s side</span><span class="occ"><i></i>Occupied</span><span class="line"><i></i>Front line</span><span class="bt"><i></i>Battle</span></div>
        </section>
        <section class="wr-medals wr-sec">${medals}</section>
        <section class="wr-chart wr-sec">
          <h5 class="wr-h">War score <small>since the declaration</small></h5>
          <canvas class="wr-chart-cv" data-cd-chart aria-label="War score over time"></canvas>
        </section>
        <section class="wr-battles wr-sec"><h5 class="wr-h">Recent battles</h5>${battleList}</section>
        <section class="wr-held wr-sec"><h5 class="wr-h">Occupied states <small>${heldA.length} · ${heldB.length}</small></h5><div class="wr-plates">${plateHtml}</div></section>
      </div>
      <footer class="wr-foot">
        ${fronts}
        ${why ? `<p class="cd-why">${why}</p>` : '<span></span>'}
        <div class="cd-acts">
          <button type="button" class="k-btn" data-cd-look="${esc(c.key)}">Look at the front</button>
          ${close ? '<button type="button" class="k-btn" data-cd-close>Close</button>' : ''}
        </div>
      </footer>
    </div>`;
}

// --- Cephe levhası (tuval) --------------------------------------------------

const PAPER_SRC = 'assets/ui/paper/parsomen.webp';
const COMPASS_SRC = 'assets/ui/vignette/compass.webp';
const images = {};
function image(src, onload) {
  let entry = images[src];
  if (!entry) {
    const img = new Image();
    entry = images[src] = { img, ready: false, waiting: new Set() };
    img.onload = () => {
      entry.ready = true;
      for (const fn of entry.waiting) fn();
      entry.waiting.clear();
    };
    img.src = src;
  }
  if (!entry.ready && onload) entry.waiting.add(onload);
  return entry.ready ? entry.img : null;
}

function sidesOf(c) {
  return new Map([...c.attackers.map((n) => [n.id, 0]), ...c.defenders.map((n) => [n.id, 1])]);
}

/** Karşı tarafın tuttuğu hex sayısı: [saldıranların tuttuğu, savunanların tuttuğu]. */
function groundHeld(world, c) {
  const side = sidesOf(c);
  const out = [0, 0];
  for (const t of world.tiles) {
    if (t.terrain?.water) continue;
    const so = side.get(t.owner);
    if (so == null) continue;
    const sc = side.get(controllerOf(t));
    if (sc != null && sc !== so) out[sc]++;
  }
  return out;
}

/**
 * Levhanın modeli: cephenin çevresi. Sıcak karolar (işgal, temas, muharebe) odak
 * karosuna göre sarmal düzeltilmiş koordinatta toplanır; yoksa iki öncünün başkenti.
 */
function frontModel(world, c) {
  const side = sidesOf(c);
  const span = world.wrapWidth;
  const focus = conflictFocusTile(world, c) ?? world.nations[c.lead[0]]?.capital;
  if (!focus) return null;
  const ux = (t) => ((t.x - focus.x + span * 1.5) % span) - span / 2;
  const sideCtl = (t) => side.get(controllerOf(t));
  const hot = [];
  for (const t of world.tiles) {
    if (t.terrain?.water) continue;
    const sc = sideCtl(t);
    if (sc == null) continue;
    const so = side.get(t.owner);
    let isHot = so != null && so !== sc;
    if (!isHot) {
      for (const nb of world.neighbors(t)) {
        const sn = sideCtl(nb);
        if (sn != null && sn !== sc) { isHot = true; break; }
      }
    }
    if (isHot) hot.push(t);
  }
  for (const b of world.battleSystem?.battles ?? []) {
    if (side.has(b.attackerNation) && side.has(b.defenderNation)) {
      const t = world.get?.(b.q, b.r);
      if (t) hot.push(t);
    }
  }
  // Uzak sömürge cepheleri levhayı okyanus boyu açar: odaktan uzak sıcak karo sayılmaz.
  let pts = hot.map((t) => [ux(t), t.y - focus.y]).filter(([x]) => Math.abs(x) < span * 0.2);
  if (!pts.length) {
    pts = c.lead.map((id) => world.nations[id]?.capital).filter(Boolean).map((t) => [ux(t), t.y - focus.y]);
  }
  if (!pts.length) pts = [[0, 0]];
  let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
  for (const [x, y] of pts) {
    if (x < x0) x0 = x; if (x > x1) x1 = x;
    if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  const hex = span / (world.cols * SQRT3);
  const padX = Math.max((x1 - x0) * 0.35, hex * 7);
  const padY = Math.max((y1 - y0) * 0.35, hex * 6);
  return { world, c, side, focus, ux, hex, box: { x0: x0 - padX, y0: y0 - padY, x1: x1 + padX, y1: y1 + padY } };
}

function hexPath(ctx, x, y, r) {
  ctx.moveTo(x + r * 0.8660254, y - r * 0.5);
  ctx.lineTo(x + r * 0.8660254, y + r * 0.5);
  ctx.lineTo(x, y + r);
  ctx.lineTo(x - r * 0.8660254, y + r * 0.5);
  ctx.lineTo(x - r * 0.8660254, y - r * 0.5);
  ctx.lineTo(x, y - r);
  ctx.closePath();
}

function cover(ctx, img, w, h) {
  const s = Math.max(w / img.width, h / img.height);
  ctx.drawImage(img, (w - img.width * s) / 2, (h - img.height * s) / 2, img.width * s, img.height * s);
}

/** Fildişi gravürü kâğıda mürekkep olarak basar. */
function inkStamp(ctx, img, x, y, size, alpha) {
  const off = document.createElement('canvas');
  off.width = Math.ceil(size); off.height = Math.ceil(size * img.height / img.width);
  const o = off.getContext('2d');
  o.drawImage(img, 0, 0, off.width, off.height);
  o.globalCompositeOperation = 'source-in';
  o.fillStyle = '#3a2a16';
  o.fillRect(0, 0, off.width, off.height);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.drawImage(off, x, y);
  ctx.restore();
}

/** Çapraz iki kılıç: muharebe işareti (mürekkep). */
function swords(ctx, x, y, s, color) {
  ctx.save();
  ctx.strokeStyle = 'rgba(236, 222, 190, 0.9)';
  ctx.lineWidth = 4.2;
  ctx.lineCap = 'round';
  const draw = () => {
    ctx.beginPath();
    ctx.moveTo(x - s, y - s); ctx.lineTo(x + s, y + s);
    ctx.moveTo(x + s, y - s); ctx.lineTo(x - s, y + s);
    ctx.moveTo(x - s * 0.55, y + s * 0.15); ctx.lineTo(x - s * 0.15, y + s * 0.55);
    ctx.moveTo(x + s * 0.55, y + s * 0.15); ctx.lineTo(x + s * 0.15, y + s * 0.55);
    ctx.stroke();
  };
  draw();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.9;
  draw();
  ctx.restore();
}

function drawFront(canvas, model, redraw) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const cssW = canvas.clientWidth; const cssH = canvas.clientHeight;
  if (cssW < 40 || cssH < 40) return;
  canvas.width = Math.round(cssW * dpr);
  canvas.height = Math.round(cssH * dpr);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const paper = image(PAPER_SRC, redraw);
  if (paper) cover(ctx, paper, cssW, cssH);
  else { ctx.fillStyle = '#b9a581'; ctx.fillRect(0, 0, cssW, cssH); }

  const { world, side, focus, ux, hex, box, c } = model;
  const bw = box.x1 - box.x0; const bh = box.y1 - box.y0;
  const scale = Math.min(cssW / bw, cssH / bh);
  const ox = (cssW - bw * scale) / 2 - box.x0 * scale;
  const oy = (cssH - bh * scale) / 2 - box.y0 * scale;
  const P = (x, y) => [ox + x * scale, oy + y * scale];
  const r = hex * scale * 1.04;
  // Görünen alan (kutu tuvalin oranına açılınca kenarlar da dolar).
  const vx0 = -ox / scale - hex; const vx1 = (cssW - ox) / scale + hex;
  const vy0 = -oy / scale - hex; const vy1 = (cssH - oy) / scale + hex;
  const tiles = [];
  for (const t of world.tiles) {
    const x = ux(t); const y = t.y - focus.y;
    if (x < vx0 || x > vx1 || y < vy0 || y > vy1) continue;
    tiles.push({ t, x, y });
  }
  const at = new Map(tiles.map((it) => [it.t, it]));
  const sideCtl = (t) => side.get(controllerOf(t));

  // 1. Yıkama: deniz, yabancı kara, iki tarafın toprağı (sahibine göre).
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  const fill = (list, style) => {
    if (!list.length) return;
    ctx.fillStyle = style;
    ctx.beginPath();
    for (const it of list) { const [x, y] = P(it.x, it.y); hexPath(ctx, x, y, r); }
    ctx.fill();
  };
  const sea = []; const other = []; const own = [[], []]; const occ = [[], []];
  for (const it of tiles) {
    if (it.t.terrain?.water) { sea.push(it); continue; }
    const so = side.get(it.t.owner);
    if (so == null) { other.push(it); continue; }
    own[so].push(it);
    const sc = sideCtl(it.t);
    if (sc != null && sc !== so) occ[sc].push(it);
  }
  fill(sea, 'rgba(52, 84, 104, 0.2)');
  fill(other, 'rgba(122, 104, 74, 0.14)');
  fill(own[0], SIDE_WASH[0]);
  fill(own[1], SIDE_WASH[1]);
  ctx.restore();

  // 2. İşgal: sahibin yıkamasının üstüne işgalcinin mürekkebiyle çapraz tarama.
  for (const s of [0, 1]) {
    if (!occ[s].length) continue;
    ctx.save();
    ctx.beginPath();
    for (const it of occ[s]) { const [x, y] = P(it.x, it.y); hexPath(ctx, x, y, r * 1.01); }
    ctx.clip();
    ctx.strokeStyle = SIDE_INK[s];
    ctx.globalAlpha = 0.85;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    const step = 6;
    for (let k = -cssH; k < cssW + cssH; k += step) { ctx.moveTo(k, 0); ctx.lineTo(k - cssH, cssH); }
    ctx.stroke();
    ctx.restore();
  }

  // 3. Kıyı ve ulus sınırları ince mürekkep; cephe hattı kalın, iki katlı.
  const coast = new Path2D(); const border = new Path2D(); const front = new Path2D();
  const edge = (path, a, bx, by) => {
    const [ax, ay] = P(a.x, a.y);
    const [cx, cy] = P(bx, by);
    const mx = (ax + cx) / 2; const my = (ay + cy) / 2;
    const dx = cx - ax; const dy = cy - ay;
    const len = Math.hypot(dx, dy) || 1;
    const hx = (-dy / len) * r * 0.5; const hy = (dx / len) * r * 0.5;
    path.moveTo(mx + hx, my + hy);
    path.lineTo(mx - hx, my - hy);
  };
  const span = world.wrapWidth;
  for (const it of tiles) {
    if (it.t.terrain?.water) continue;
    const sc = sideCtl(it.t);
    for (const nb of world.neighbors(it.t)) {
      const o = at.get(nb);
      const bx = o ? o.x : it.x + (((nb.x - it.t.x + span * 1.5) % span) - span / 2);
      const by = o ? o.y : it.y + (nb.y - it.t.y);
      if (nb.terrain?.water) { edge(coast, it, bx, by); continue; }
      const sn = sideCtl(nb);
      // Her kenar iki kez görülür: cephe saldıran yanından, sınır küçük kimlikten çizilir.
      if (sc === 0 && sn === 1) edge(front, it, bx, by);
      if (nb.owner !== it.t.owner && (it.t.owner ?? -1) < (nb.owner ?? -1)) edge(border, it, bx, by);
    }
  }
  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(64, 48, 28, 0.5)'; ctx.lineWidth = 1; ctx.stroke(coast);
  ctx.strokeStyle = 'rgba(48, 34, 18, 0.7)'; ctx.lineWidth = 1.2; ctx.setLineDash([3, 2]); ctx.stroke(border);
  ctx.setLineDash([]);
  ctx.strokeStyle = 'rgba(240, 226, 192, 0.8)'; ctx.lineWidth = Math.max(4.5, r * 0.5); ctx.stroke(front);
  ctx.strokeStyle = '#5c160c'; ctx.lineWidth = Math.max(2.4, r * 0.28); ctx.stroke(front);
  ctx.restore();

  // 4. Muharebeler: süren muharebe kılıç, biten (oturumda görülen) küçük nokta.
  for (const b of finishedBattles(c, 30)) {
    const t = world.get?.(b.q, b.r);
    const it = t && at.get(t);
    if (!it) continue;
    const [x, y] = P(it.x, it.y);
    ctx.beginPath(); ctx.arc(x, y, 2.4, 0, Math.PI * 2);
    ctx.fillStyle = SIDE_INK[side.get(b.winner) ?? 0]; ctx.globalAlpha = 0.75; ctx.fill(); ctx.globalAlpha = 1;
  }
  for (const b of world.battleSystem?.battles ?? []) {
    if (!side.has(b.attackerNation) || !side.has(b.defenderNation)) continue;
    const t = world.get?.(b.q, b.r);
    const it = t && at.get(t);
    if (!it) continue;
    const [x, y] = P(it.x, it.y);
    swords(ctx, x, y, Math.max(5, Math.min(9, r * 0.9)), '#2b1408');
  }

  // 5. Başkentler ve ulus adları (görünen her taraf üyesi), çakışan ad bir satır kayar.
  const sums = new Map();
  for (const s of [0, 1]) {
    for (const it of own[s]) {
      let e = sums.get(it.t.owner);
      if (!e) sums.set(it.t.owner, e = { x: 0, y: 0, n: 0, list: [] });
      e.x += it.x; e.y += it.y; e.n++; e.list.push(it);
    }
  }
  const placed = [];
  const hits = (q) => placed.some((p) => q.x < p.x + p.w && p.x < q.x + q.w && q.y < p.y + p.h && p.y < q.y + q.h);
  const order = [...sums.entries()].sort((a, b) => b[1].n - a[1].n);
  for (const [id, e] of order) {
    const nation = world.nations[id];
    if (!nation || e.n < 3) continue;
    const mx = e.x / e.n; const my = e.y / e.n;
    let best = e.list[0]; let bd = Infinity;
    for (const it of e.list) {
      const d = (it.x - mx) ** 2 + (it.y - my) ** 2;
      if (d < bd) { bd = d; best = it; }
    }
    const [x, y0] = P(best.x, best.y);
    const big = c.lead.includes(id);
    const text = (nation.name ?? '').toUpperCase();
    ctx.save();
    ctx.font = `600 ${big ? 17 : 12.5}px ${FONT_DISPLAY}`;
    ctx.letterSpacing = big ? '3px' : '1.5px';
    const tw = ctx.measureText(text).width;
    let y = y0;
    const boxAt = (yy) => ({ x: x - tw / 2 - 3, y: yy - 2, w: tw + 6, h: big ? 22 : 17 });
    if (hits(boxAt(y))) y += big ? 24 : 18;
    if (hits(boxAt(y)) || x - tw / 2 < 4 || x + tw / 2 > cssW - 4 || y < 4 || y > cssH - 20) { ctx.restore(); continue; }
    placed.push(boxAt(y));
    ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(226, 208, 170, 0.85)'; ctx.lineWidth = 3.5;
    ctx.strokeText(text, x, y);
    const s = side.get(id);
    ctx.fillStyle = s === 0 ? '#4e140c' : '#162c44';
    ctx.fillText(text, x, y);
    ctx.restore();
  }
  for (const id of c.lead) {
    const cap = world.nations[id]?.capital;
    const it = cap && at.get(cap);
    if (!it) continue;
    const [x, y] = P(it.x, it.y);
    ctx.save();
    ctx.beginPath();
    for (let k = 0; k < 10; k++) {
      const a = -Math.PI / 2 + k * Math.PI / 5;
      const rr = k % 2 ? 3 : 7;
      ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    }
    ctx.closePath();
    ctx.fillStyle = '#2b1e0f'; ctx.strokeStyle = 'rgba(236, 222, 190, 0.9)'; ctx.lineWidth = 1.5;
    ctx.stroke(); ctx.fill();
    ctx.restore();
  }

  // 6. Pusula ve kâğıdın kenar yanığı (doğrusal: levha panele gömülü dursun).
  const compass = image(COMPASS_SRC, redraw);
  if (compass) {
    const size = Math.min(64, cssH * 0.2);
    inkStamp(ctx, compass, 10, cssH - size - 8, size, 0.5);
  }
  for (const [x0, y0, x1, y1, w, h, x, y] of [
    [0, 0, 0, 18, cssW, 18, 0, 0], [0, cssH, 0, cssH - 18, cssW, 18, 0, cssH - 18],
    [0, 0, 18, 0, 18, cssH, 0, 0], [cssW, 0, cssW - 18, 0, 18, cssH, cssW - 18, 0],
  ]) {
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, 'rgba(40, 24, 8, 0.32)');
    g.addColorStop(1, 'rgba(40, 24, 8, 0)');
    ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
  }
  ctx.font = `11px ${FONT_UI}`;
}

// --- Puan eğrisi (tuval) ----------------------------------------------------

function drawChart(canvas, c, turn) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const cssW = canvas.clientWidth; const cssH = canvas.clientHeight;
  if (cssW < 40 || cssH < 30) return;
  canvas.width = Math.round(cssW * dpr);
  canvas.height = Math.round(cssH * dpr);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cssW, cssH);
  const pts = scoreHistory(c, turn);
  const peak = Math.max(10, ...pts.map((p) => Math.abs(p.score)));
  const range = [10, 20, 25, 50, 100].find((v) => v >= peak) ?? 100;
  const padL = 34; const padR = 10; const padT = 8; const padB = 18;
  const w = cssW - padL - padR; const h = cssH - padT - padB;
  const t0 = c.since; const t1 = Math.max(turn, t0 + 1);
  const X = (t) => padL + ((t - t0) / (t1 - t0)) * w;
  const Y = (s) => padT + (1 - (s + range) / (2 * range)) * h;

  ctx.font = `10.5px ${FONT_UI}`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'right';
  for (const v of [range, range / 2, 0, -range / 2, -range]) {
    const y = Math.round(Y(v)) + 0.5;
    ctx.strokeStyle = v === 0 ? 'rgba(201, 168, 102, 0.55)' : 'rgba(186, 160, 100, 0.12)';
    ctx.setLineDash(v === 0 ? [4, 3] : []);
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(cssW - padR, y); ctx.stroke();
    ctx.fillStyle = v > 0 ? '#d98e7c' : v < 0 ? '#8fb2d6' : 'rgba(220, 206, 176, 0.75)';
    ctx.fillText(`${v > 0 ? '+' : ''}${v}`, padL - 6, y);
  }
  ctx.setLineDash([]);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = 'rgba(220, 206, 176, 0.6)';
  ctx.fillText(gameDate(t0), padL, cssH - 4);
  ctx.textAlign = 'right';
  ctx.fillText('now', cssW - padR, cssH - 4);

  // Basamaklı eğri (puan haftalık değişir): sıfırın üstü saldıranın, altı savunanın rengiyle dolar.
  const path = new Path2D();
  pts.forEach((p, i) => {
    const x = X(p.turn); const y = Y(p.score);
    if (!i) path.moveTo(x, y);
    else path.lineTo(x, y);
  });
  const area = new Path2D(path);
  area.lineTo(X(pts[pts.length - 1].turn), Y(0));
  area.lineTo(X(pts[0].turn), Y(0));
  area.closePath();
  for (const [s, y0, y1] of [[0, padT, Y(0)], [1, Y(0), padT + h]]) {
    ctx.save();
    ctx.beginPath(); ctx.rect(padL, y0, w, y1 - y0); ctx.clip();
    ctx.fillStyle = s === 0 ? 'rgba(156, 42, 28, 0.28)' : 'rgba(46, 91, 134, 0.3)';
    ctx.fill(area);
    ctx.restore();
  }
  ctx.save();
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.55)'; ctx.lineWidth = 4; ctx.lineJoin = 'round'; ctx.stroke(path);
  ctx.strokeStyle = '#d9b968'; ctx.lineWidth = 2; ctx.stroke(path);
  const last = pts[pts.length - 1];
  ctx.beginPath(); ctx.arc(X(last.turn), Y(last.score), 3.6, 0, Math.PI * 2);
  ctx.fillStyle = '#f0d892'; ctx.fill();
  ctx.strokeStyle = '#3a2a12'; ctx.lineWidth = 1.2; ctx.stroke();
  ctx.restore();
}

/**
 * Pencere yeniden yazıldıktan sonra tuvalleri çizer; boy değişince yeniden çizer.
 * @param {HTMLElement|null} root `.cd-view` ya da onu içeren kap
 */
export function mountConflictDetail(root, world, c, turn = world?.turn ?? 0) {
  const view = root?.matches?.('.cd-view') ? root : root?.querySelector('.cd-view');
  if (!view || !c) return;
  const map = view.querySelector('[data-cd-map]');
  const chart = view.querySelector('[data-cd-chart]');
  const model = map ? frontModel(world, c) : null;
  const paint = () => {
    if (map?.isConnected && model) drawFront(map, model, paint);
    if (chart?.isConnected) drawChart(chart, c, turn);
  };
  paint();
  if (typeof ResizeObserver !== 'function') return;
  const ro = new ResizeObserver(() => {
    if (!view.isConnected) { ro.disconnect(); return; }
    paint();
  });
  if (map) ro.observe(map);
  if (chart) ro.observe(chart);
}
