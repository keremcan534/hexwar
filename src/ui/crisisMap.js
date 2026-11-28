// KRİZ LEVHASI — krizin dosyasındaki küçük atlas (TASARIM §19).
//
// Diplomasi masasının parşömen levhasının (dipSituation.js) kardeşi: kâğıt ve
// pusula aynı resimlerdir, harita veridir. Ev sahibi ve davacı basılı renkte,
// taraflar soluk, halkın toprağı mürekkep taramalı; davacıdan halka kızıl ok.
// Yalnız okur: dünyaya yazmaz, zar çekmez.

import { SQRT3 } from '../core/hex.js';
import { drawFlag } from '../render/flagPainter.js';
import { FONT_DISPLAY } from '../render/fonts.js';

const PAPER_SRC = 'assets/ui/paper/parsomen.webp';
const COMPASS_SRC = 'assets/ui/vignette/compass.webp';
const INK = 'rgba(48, 34, 18, 0.88)';
const INK_SOFT = 'rgba(64, 48, 28, 0.5)';
const SEA_WASH = 'rgba(52, 84, 104, 0.2)';
const OTHER_LAND = 'rgba(122, 104, 74, 0.13)';
const HATCH = 'rgba(120, 28, 18, 0.62)';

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

function arrow(ctx, ax, ay, bx, by, color, width) {
  const dx = bx - ax; const dy = by - ay;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len; const uy = dy / len;
  const nx = -uy; const ny = ux;
  const head = width * 2.6;
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(ax + nx * width * 0.2, ay + ny * width * 0.2);
  ctx.lineTo(bx - ux * head + nx * width * 0.55, by - uy * head + ny * width * 0.55);
  ctx.lineTo(bx - ux * head + nx * head * 0.75, by - uy * head + ny * head * 0.75);
  ctx.lineTo(bx, by);
  ctx.lineTo(bx - ux * head - nx * head * 0.75, by - uy * head - ny * head * 0.75);
  ctx.lineTo(bx - ux * head - nx * width * 0.55, by - uy * head - ny * width * 0.55);
  ctx.lineTo(ax - nx * width * 0.2, ay - ny * width * 0.2);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/**
 * Levhanın modeli. `dossier` crisisView.crisisDossier'dır: halkın province'leri,
 * taraflar. Merkez halkın en kalabalık province'idir; kutu halkın toprağını ve
 * iki liderin yakın karolarını içine alır.
 */
export function crisisMapModel(world, dossier) {
  const people = new Set(dossier.provinces);
  const first = world.provinces?.[dossier.provinces[0]]?.center ?? world.nations[dossier.host]?.capital;
  if (!first) return null;
  const span = world.wrapWidth;
  const ux = (t) => ((t.x - first.x + span * 1.5) % span) - span / 2;
  const role = new Map();
  for (const row of dossier.pro) role.set(row.id, row.lead ? 'backer' : 'pro');
  for (const row of dossier.con) role.set(row.id, row.lead ? 'host' : 'con');
  let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
  const grow = (x, y) => { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; };
  const sums = new Map();
  const peopleSum = { x: 0, y: 0, n: 0 };
  const reach = span * 0.09;
  for (const t of world.tiles) {
    const x = ux(t); const y = t.y - first.y;
    if (people.has(t.provinceId) && t.owner === dossier.host) {
      grow(x, y);
      peopleSum.x += x; peopleSum.y += y; peopleSum.n++;
    }
    const r = role.get(t.owner);
    if ((r === 'host' || r === 'backer') && Math.abs(x) < reach && Math.abs(y) < reach) {
      grow(x, y);
      const s = sums.get(t.owner) ?? { x: 0, y: 0, n: 0, tiles: [] };
      s.x += x; s.y += y; s.n++; s.tiles.push([x, y]);
      sums.set(t.owner, s);
    }
  }
  if (!Number.isFinite(x0)) return null;
  const hex = span / (world.cols * SQRT3);
  const pad = hex * 3;
  // En-boy: levha yatay; dar kutu yanlara açılır.
  let box = { x0: x0 - pad, y0: y0 - pad, x1: x1 + pad, y1: y1 + pad };
  const want = 1.6;
  const w = box.x1 - box.x0; const h = box.y1 - box.y0;
  if (w / h < want) { const add = (h * want - w) / 2; box = { ...box, x0: box.x0 - add, x1: box.x1 + add }; }
  const labels = new Map();
  for (const [id, s] of sums) {
    const mx = s.x / s.n; const my = s.y / s.n;
    let best = s.tiles[0]; let bd = Infinity;
    for (const p of s.tiles) {
      const d = (p[0] - mx) ** 2 + (p[1] - my) ** 2;
      if (d < bd) { bd = d; best = p; }
    }
    labels.set(id, { x: best[0], y: best[1], n: s.n });
  }
  const peopleAt = peopleSum.n ? { x: peopleSum.x / peopleSum.n, y: peopleSum.y / peopleSum.n } : null;
  return { world, dossier, people, role, first, ux, box, hex, labels, peopleAt };
}

export function drawCrisisMap(canvas, model, redraw) {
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
  const { box, hex, world, first, ux, role, people, labels, dossier } = model;
  const bw = box.x1 - box.x0; const bh = box.y1 - box.y0;
  const scale = Math.min(cssW / bw, cssH / bh);
  const ox = (cssW - bw * scale) / 2 - box.x0 * scale;
  const oy = (cssH - bh * scale) / 2 - box.y0 * scale;
  const P = (x, y) => [ox + x * scale, oy + y * scale];
  const r = hex * scale * 1.04;
  const m = hex * 1.2;
  const tiles = [];
  for (const t of world.tiles) {
    const x = ux(t); const y = t.y - first.y;
    if (x < box.x0 - m || x > box.x1 + m || y < box.y0 - m || y > box.y1 + m) continue;
    tiles.push({ t, x, y });
  }
  const nations = world.nations;
  // 1. Deniz, yabancı kara, taraflar: kâğıda basılı renk (lider koyu, destekçi soluk).
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  const groups = new Map();
  for (const it of tiles) {
    const rr = role.get(it.t.owner);
    const key = it.t.terrain.water ? 'sea' : rr ? `n${it.t.owner}` : 'land';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(it);
  }
  for (const [key, list] of groups) {
    ctx.globalAlpha = 1;
    if (key === 'sea') ctx.fillStyle = SEA_WASH;
    else if (key === 'land') ctx.fillStyle = OTHER_LAND;
    else {
      const id = Number(key.slice(1));
      const rr = role.get(id);
      ctx.fillStyle = nations[id]?.color ?? '#998866';
      ctx.globalAlpha = rr === 'host' || rr === 'backer' ? 0.58 : 0.3;
    }
    ctx.beginPath();
    for (const it of list) { const [x, y] = P(it.x, it.y); hexPath(ctx, x, y, r); }
    ctx.fill();
  }
  ctx.restore();

  // 2. Halkın toprağı: mürekkep tarama (krizin konusu).
  const disputed = tiles.filter((it) => people.has(it.t.provinceId) && it.t.owner === dossier.host);
  if (disputed.length) {
    ctx.save();
    ctx.beginPath();
    for (const it of disputed) { const [x, y] = P(it.x, it.y); hexPath(ctx, x, y, r); }
    ctx.clip();
    ctx.strokeStyle = HATCH;
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    const step = Math.max(5, r * 0.9);
    for (let d = -cssH; d < cssW + cssH; d += step) { ctx.moveTo(d, 0); ctx.lineTo(d + cssH, cssH); }
    ctx.stroke();
    ctx.restore();
  }

  // 3. Sınırlar: kıyı ince, ülke sınırı mürekkep, halkın toprağı kızıl kenar.
  const at = new Map(tiles.map((it) => [it.t, it]));
  const coast = new Path2D(); const border = new Path2D(); const zone = new Path2D();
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
  for (const it of tiles) {
    if (it.t.terrain.water) continue;
    const inZone = people.has(it.t.provinceId) && it.t.owner === dossier.host;
    for (const nb of world.neighbors(it.t)) {
      const other = at.get(nb);
      const bx = other ? other.x : it.x + (((nb.x - it.t.x + world.wrapWidth * 1.5) % world.wrapWidth) - world.wrapWidth / 2);
      const by = other ? other.y : it.y + (nb.y - it.t.y);
      if (nb.terrain.water) { edge(coast, it, bx, by); continue; }
      if (inZone && !(people.has(nb.provinceId) && nb.owner === dossier.host)) edge(zone, it, bx, by);
      if (nb.owner !== it.t.owner && (it.t.owner ?? -1) < (nb.owner ?? -1)) edge(border, it, bx, by);
    }
  }
  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = INK_SOFT; ctx.lineWidth = 1; ctx.stroke(coast);
  ctx.strokeStyle = INK; ctx.lineWidth = 1.4; ctx.stroke(border);
  ctx.strokeStyle = 'rgba(132, 30, 18, 0.9)'; ctx.lineWidth = 2.2; ctx.stroke(zone);
  ctx.restore();

  // 4. Baskı oku: davacıdan halkın toprağına.
  const from = labels.get(dossier.backer);
  if (from && model.peopleAt && dossier.backer !== dossier.host) {
    const [ax, ay] = P(from.x, from.y);
    const [bx, by] = P(model.peopleAt.x, model.peopleAt.y);
    const dx = bx - ax; const dy = by - ay;
    const len = Math.hypot(dx, dy);
    if (len > 40) arrow(ctx, ax + dx * 0.18, ay + dy * 0.18, bx - dx * 0.12, by - dy * 0.12, '#a8321f', 3.4);
  }

  // 5. Etiketler: iki lider bayrak + ad, halkın adı eğik.
  const write = (text, x, y, size, color, italic = false) => {
    ctx.save();
    ctx.font = `${italic ? 'italic ' : ''}600 ${size}px ${FONT_DISPLAY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.letterSpacing = italic ? '0.5px' : '1.6px';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(222, 204, 166, 0.85)'; ctx.lineWidth = 3.5;
    ctx.strokeText(text, x, y);
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
    ctx.restore();
  };
  // İki liderin etiketi çakışırsa ikincisi yukarı kayar (yan yana küçük devletler).
  const placed = [];
  for (const id of [dossier.host, dossier.backer]) {
    const lab = labels.get(id);
    const nation = nations[id];
    if (!lab || !nation) continue;
    let [x, y] = P(lab.x, lab.y);
    ctx.save();
    ctx.font = `600 14px ${FONT_DISPLAY}`;
    ctx.letterSpacing = '1.6px';
    const half = Math.max(14, ctx.measureText((nation.name ?? '').toUpperCase()).width / 2) + 4;
    ctx.restore();
    for (const q of placed) {
      if (Math.abs(q.x - x) < q.half + half && Math.abs(q.y - y) < 42) y = q.y - 44;
    }
    y = Math.max(30, y);
    placed.push({ x, y, half });
    if (nation.flag) {
      ctx.save();
      ctx.fillStyle = '#2a1d0e'; ctx.fillRect(x - 13, y - 25, 26, 18);
      ctx.restore();
      drawFlag(ctx, nation.flag, x - 12, y - 24, 24, 16, { frame: false });
    }
    write((nation.name ?? '').toUpperCase(), x, y - 4, 14, '#2b1e0f');
  }
  if (model.peopleAt) {
    const [x, y] = P(model.peopleAt.x, model.peopleAt.y);
    write(dossier.people, x, y + 8, 13, '#7a2214', true);
  }
  const compass = image(COMPASS_SRC, redraw);
  if (compass) {
    const size = Math.min(56, cssH * 0.22);
    inkStamp(ctx, compass, cssW - size - 10, cssH - size - 8, size, 0.5);
  }
}

/** Ekran yenilendikçe gelen tuvale levhayı takar; boy değişince yeniden çizer. */
export function mountCrisisMap(canvas, model) {
  if (!canvas || !model) return;
  const paint = () => { if (canvas.isConnected) drawCrisisMap(canvas, model, paint); };
  paint();
  const ro = new ResizeObserver(() => {
    if (!canvas.isConnected) { ro.disconnect(); return; }
    paint();
  });
  ro.observe(canvas);
}
