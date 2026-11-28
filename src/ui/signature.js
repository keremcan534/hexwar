// İMZA VE MÜHÜR — oyuncunun kendi işareti (2026-11-29).
//
// Kerem: "imzayı oyuna girerken biz bir kağıda yazalım o bizim imzamız olsun veya mühür
// seçelim. eventi seçince ÇAAAAT diye bassın. veya elegant bir şekilde imzayı yazsın".
//
// Üç parça:
//   signatureCeremony(game)  yeni kampanyada ülke seçilince açılan masa: fareyle imza ya da
//                            mühür (biçim, harf, balmumu rengi). Promise kapanınca çözülür.
//   markOf(game)             oyuncunun işareti: kampanyanınki, yoksa profil, yoksa varsayılan.
//   pressMark(game, host, …) işareti bir kâğıda/düğmeye basar: mühür aleti iner, ÇAT, balmumu
//                            kalır; imza seçildiyse vuruşlar kendi hızlarıyla mürekkeple yazılır.
//
// İşaret bir OYUNCU PROFİLİDİR (localStorage) ve kampanya kaydına da yazılır
// (`world.playerMark`, save.js). Simülasyon okumaz; zar çekmez, determinizme dokunmaz.
// Balmumu, alet, gölge ve mürekkep dokusu Blender'da pişer (scripts/art/bake_seals.py):
// malzeme resimdir; tuval yalnız harfi aynı ışıkla kabartır ve imzayı çizer.

import { mountFlag } from '../render/flagWave.js';
import { yearOfTurn } from '../game/calendar.js';

const PROFILE_KEY = 'hexwar:mark';
const ART = 'assets/ui/seal/';
/** Balmumu karesinde basılı yüzün yarıçapı (bake_seals.py FACE_R / ORTHO), karenin enine oranla. */
const FACE_R = 0.66 / 2.4;
/** Gölge karesinin aletin karesine oranı (SHADOW_ORTHO / 3.4) ve aletin ekseni (kare ortası). */
const SHADOW_SCALE = 7.0 / 3.4;
/** Aletin eni, mührün enine oranla: kalıbın tabanı (%67) balmumunun yüzünü örter. */
const TOOL_WIDTH = 1.4;
/** İmza defterinin mantıksal ölçüsü: vuruşlar bu kutuda tam sayı saklanır. */
const PAD_W = 600;
const PAD_H = 170;
/** Kaydedilen nokta sayısı tavanı: profil küçük kalsın (localStorage). */
const MAX_POINTS = 1800;

export const SEAL_SHAPES = [
  { id: 'round', name: 'Round' },
  { id: 'scallop', name: 'Beaded' },
  { id: 'octagon', name: 'Octagon' },
  { id: 'ink', name: 'Ministry stamp' },
];
export const SEAL_COLORS = [
  { id: 'crimson', name: 'Crimson', ink: '#8a1d14' },
  { id: 'green', name: 'Green', ink: '#1f4a2a' },
  { id: 'black', name: 'Black', ink: '#1d1814' },
  { id: 'blue', name: 'Blue', ink: '#1f2f6a' },
  { id: 'ochre', name: 'Ochre', ink: '#7a5418' },
];
const INK = '#1b1209';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));

/** Hareket ayarı oyunun kendi tercihidir (mainMenu.uiMotion), sistemin "azalt" bayrağı değil. */
const motionOn = () => document.documentElement.dataset.motion !== 'off';

// ------------------------------------------------------------------ saklama ---

function cleanLetters(text) {
  return String(text ?? '').toUpperCase().replace(/[^\p{L}]/gu, '').slice(0, 3);
}

/** Bozuk ya da eski biçimli işaret reddedilir: yanlış veri kartı kırmasın. */
export function validMark(mark) {
  if (!mark || mark.v !== 1) return false;
  if (mark.kind === 'seal') {
    return SEAL_SHAPES.some((s) => s.id === mark.shape) && SEAL_COLORS.some((c) => c.id === mark.color)
      && cleanLetters(mark.letters).length > 0;
  }
  if (mark.kind === 'sign') {
    return Array.isArray(mark.strokes) && mark.strokes.length > 0
      && mark.strokes.every((s) => Array.isArray(s) && s.length >= 3 && s.length % 3 === 0 && s.every(Number.isFinite));
  }
  return false;
}

export function loadProfileMark() {
  try {
    const mark = JSON.parse(localStorage.getItem(PROFILE_KEY) ?? 'null');
    return validMark(mark) ? mark : null;
  } catch {
    return null;
  }
}

function saveProfileMark(mark) {
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(mark));
  } catch {
    // Depo kapalı: işaret bu kampanyanın kaydında yine yaşar.
  }
}

function playerNation(game) {
  return game?.world?.nations?.[game.turns?.playerNation] ?? null;
}

export function defaultMark(nation) {
  return { v: 1, kind: 'seal', shape: 'round', color: 'crimson', letters: cleanLetters(nation?.name)[0] ?? 'R' };
}

/** Oyuncunun işareti: kampanyanınki, yoksa profilinki, yoksa ülkenin baş harfli kırmızı mühür. */
export function markOf(game) {
  const own = game?.world?.playerMark;
  if (validMark(own)) return own;
  return loadProfileMark() ?? defaultMark(playerNation(game));
}

export function setMark(game, mark) {
  if (!validMark(mark)) return false;
  if (game?.world) game.world.playerMark = mark;
  saveProfileMark(mark);
  return true;
}

// ------------------------------------------------------------------ resimler ---

const images = new Map();
function image(src) {
  let entry = images.get(src);
  if (!entry) {
    entry = new Promise((resolve) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    });
    images.set(src, entry);
  }
  return entry;
}

/** Basma anında takılmasın diye alet, gölge ve oyuncunun balmumu önceden çözülür. */
export function preloadMark(mark) {
  image(`${ART}tool.webp`);
  image(`${ART}tool_shadow.webp`);
  if (mark?.kind === 'seal') {
    if (mark.shape === 'ink') { image(`${ART}ink_ring.webp`); image(`${ART}ink_grain.webp`); }
    else image(`${ART}wax_${mark.shape}_${mark.color}.webp`);
  }
}

function canvasOf(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

/** Ekran yoğunluğu: mühür ve imza keskin kalsın (arayüz ölçeği CSS zoom ile büyür). */
function density(el) {
  return Math.min(3, (window.devicePixelRatio || 1) * Math.min(2, (el?.currentCSSZoom ?? 1) || 1));
}

// --------------------------------------------------------------- mühür çizimi ---

function letterFont(letters, size) {
  const n = letters.length;
  const scale = n <= 1 ? 0.62 : n === 2 ? 0.46 : 0.34;
  return `600 ${Math.round(size * scale)}px "HW Display", Georgia, serif`;
}

/**
 * Harfi balmumuna kabartır: harfin bulanık maskesi yükseklik olur, eğimi Blender'daki aynı
 * güneşle (sol üst) aydınlatılır; balmumunun kendi rengi açılır/koyulaşır. Harf boyanmaz.
 */
function embossLetters(ctx, size, letters) {
  const s = Math.round(size);
  const mask = canvasOf(s, s);
  const m = mask.getContext('2d');
  m.fillStyle = '#fff';
  m.textAlign = 'center';
  m.textBaseline = 'middle';
  m.font = letterFont(letters, s * FACE_R * 2);
  m.fillText(letters, s / 2, s / 2 + s * 0.012);
  const blurred = canvasOf(s, s);
  const b = blurred.getContext('2d');
  b.filter = `blur(${Math.max(0.6, s / 180).toFixed(2)}px)`;
  b.drawImage(mask, 0, 0);
  const h = b.getImageData(0, 0, s, s).data;
  const img = ctx.getImageData(0, 0, s, s);
  const px = img.data;
  const cx = s / 2;
  const r2 = (s * FACE_R * 0.97) ** 2;
  // Işık yönü tuval ekseninde: sol üst (x−, y−), yükseklik +.
  const lx = -0.62;
  const ly = -0.62;
  const lz = 0.8;
  const relief = s / 40;
  for (let y = 1; y < s - 1; y++) {
    for (let x = 1; x < s - 1; x++) {
      if ((x - cx) ** 2 + (y - cx) ** 2 > r2) continue;
      const i = (y * s + x) * 4;
      const hx = (h[i + 4 + 3] - h[i - 4 + 3]) / 255 * relief;
      const hy = (h[i + s * 4 + 3] - h[i - s * 4 + 3]) / 255 * relief;
      const len = Math.hypot(hx, hy, 1);
      const shade = (-hx * lx - hy * ly + lz) / len - lz;
      if (Math.abs(shade) < 0.004 && h[i + 3] < 8) continue;
      // Kabarık harfin tepesi ışığa biraz daha yakın: hafif açılır.
      const top = h[i + 3] / 255 * 0.07;
      const k = 1 + shade * 1.7 + top;
      px[i] = Math.min(255, px[i] * k + Math.max(0, shade) * 70);
      px[i + 1] = Math.min(255, px[i + 1] * k + Math.max(0, shade) * 62);
      px[i + 2] = Math.min(255, px[i + 2] * k + Math.max(0, shade) * 52);
    }
  }
  ctx.putImageData(img, 0, 0);
}

/** Mürekkep damgası: halka renge boyanır, harf mürekkeple basılır, kâğıdın lifi benek bırakır. */
async function inkStamp(ctx, size, mark) {
  const [ring, grain] = await Promise.all([image(`${ART}ink_ring.webp`), image(`${ART}ink_grain.webp`)]);
  const color = SEAL_COLORS.find((c) => c.id === mark.color)?.ink ?? '#8a1d14';
  const layer = canvasOf(size, size);
  const l = layer.getContext('2d');
  // Halka iki kez basılır: pişmiş doku kâğıt lifiyle çok seyrek, tek kat soluk kalıyordu.
  if (ring) { l.drawImage(ring, 0, 0, size, size); l.drawImage(ring, 0, 0, size, size); }
  l.fillStyle = '#fff';
  l.textAlign = 'center';
  l.textBaseline = 'middle';
  l.font = letterFont(mark.letters, size * 0.62);
  l.fillText(mark.letters, size / 2, size / 2 + size * 0.012);
  if (grain) {
    l.globalCompositeOperation = 'destination-out';
    l.globalAlpha = 0.5;
    l.drawImage(grain, 0, 0, size, size);
    l.globalAlpha = 1;
  }
  l.globalCompositeOperation = 'source-in';
  l.fillStyle = color;
  l.fillRect(0, 0, size, size);
  ctx.drawImage(layer, 0, 0);
}

/** İşaretin mühür resmi (balmumu ya da mürekkep), `size` piksel kare. */
export async function sealCanvas(mark, size) {
  const s = Math.round(size);
  const c = canvasOf(s, s);
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (mark.shape === 'ink') {
    await inkStamp(ctx, s, mark);
    return c;
  }
  const wax = await image(`${ART}wax_${mark.shape}_${mark.color}.webp`);
  if (wax) ctx.drawImage(wax, 0, 0, s, s);
  embossLetters(ctx, s, cleanLetters(mark.letters));
  return c;
}

// ---------------------------------------------------------------- imza çizimi ---

/** Vuruşları [x, y, dt] üçlülerinden noktalara açar; zaman damgası mutlak ms olur. */
function strokesOf(mark) {
  let t = 0;
  return mark.strokes.map((flat, k) => {
    const pts = [];
    for (let i = 0; i < flat.length; i += 3) {
      t += i === 0 && k > 0 ? Math.min(140, flat[i + 2]) : flat[i + 2];
      pts.push({ x: flat[i], y: flat[i + 1], t });
    }
    return pts;
  });
}

/**
 * Kalem: hız arttıkça incelir, yavaşta kalınlaşır; uçlar sivrilir. Mürekkep kâğıda çok
 * hafif yayılır (aynı renkte ince gölge). Kutunun içine en-boy korunarak sığar.
 */
function inkPath(ctx, pts, upTo, fit) {
  if (pts.length < 2 || pts[0].t > upTo) {
    if (pts.length === 1 && pts[0].t <= upTo) {
      ctx.beginPath();
      ctx.arc(fit.x(pts[0].x), fit.y(pts[0].y), fit.w(2.2) / 2, 0, Math.PI * 2);
      ctx.fill();
    }
    return;
  }
  let w = 2.6;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    if (b.t > upTo) break;
    const dist = Math.hypot(b.x - a.x, b.y - a.y);
    const speed = dist / Math.max(4, b.t - a.t);
    const target = Math.max(1.1, Math.min(4.2, 4.0 - speed * 2.4));
    w += (target - w) * 0.35;
    const taper = Math.min(1, i / 4, (pts.length - i) / 3 + 0.25);
    ctx.lineWidth = fit.w(w * taper);
    ctx.beginPath();
    ctx.moveTo(fit.x(a.x), fit.y(a.y));
    if (i + 1 < pts.length) {
      const c = pts[i + 1];
      ctx.quadraticCurveTo(fit.x(b.x), fit.y(b.y), fit.x((b.x + c.x) / 2), fit.y((b.y + c.y) / 2));
    } else {
      ctx.lineTo(fit.x(b.x), fit.y(b.y));
    }
    ctx.stroke();
  }
}

function fitBox(mark, cw, ch, pad = 0.06) {
  let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
  for (const flat of mark.strokes) {
    for (let i = 0; i < flat.length; i += 3) {
      x0 = Math.min(x0, flat[i]); x1 = Math.max(x1, flat[i]);
      y0 = Math.min(y0, flat[i + 1]); y1 = Math.max(y1, flat[i + 1]);
    }
  }
  const bw = Math.max(20, x1 - x0);
  const bh = Math.max(12, y1 - y0);
  const k = Math.min((cw * (1 - pad * 2)) / bw, (ch * (1 - pad * 2)) / bh);
  const ox = (cw - bw * k) / 2 - x0 * k;
  const oy = (ch - bh * k) / 2 - y0 * k;
  // Kalem kalınlığı imzanın küçülmesiyle orantılı ama çok incelmez.
  const wk = Math.max(0.45, Math.min(1.2, k));
  return { x: (v) => ox + v * k, y: (v) => oy + v * k, w: (v) => v * wk };
}

function drawSignature(ctx, mark, cw, ch, upTo = Infinity, fit = fitBox(mark, cw, ch)) {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = INK;
  ctx.fillStyle = INK;
  ctx.globalAlpha = 0.93;
  ctx.shadowColor = 'rgba(27, 18, 9, 0.35)';
  ctx.shadowBlur = Math.max(0.6, fit.w(1.1));
  for (const pts of strokesOf(mark)) inkPath(ctx, pts, upTo, fit);
  ctx.restore();
}

/** İmzanın süresi (ms), kalem kaldırmaları kısaltılmış. */
function signatureLength(mark) {
  const all = strokesOf(mark);
  const last = all[all.length - 1];
  return last?.[last.length - 1]?.t ?? 0;
}

// --------------------------------------------------------------------- basma ---

function shake(el) {
  if (!el?.animate || !motionOn()) return;
  el.animate([
    { transform: 'translate(0, 0)' },
    { transform: 'translate(3px, 2px)' },
    { transform: 'translate(-2px, -1px)' },
    { transform: 'translate(1px, 1px)' },
    { transform: 'translate(0, 0)' },
  ], { duration: 150, easing: 'ease-out', composite: 'add' });
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * İşareti `host`un içine basar. `place`: { left|right|top|bottom (px), size } mühür için,
 * imza için { …, w, h }. `shakeEl`: çarpmada sarsılan kart. Promise basma bitince çözülür;
 * basılan işaret yerinde kalır (kart katlanırken de görünsün).
 */
export async function pressMark(game, host, { place = {}, shakeEl = null, mark = markOf(game) } = {}) {
  if (!host) return null;
  const box = document.createElement('div');
  box.className = `sig-press ${mark.kind === 'sign' ? 'is-sign' : `is-seal is-${mark.shape}`}`;
  for (const key of ['left', 'right', 'top', 'bottom']) {
    if (place[key] != null) box.style[key] = typeof place[key] === 'number' ? `${place[key]}px` : place[key];
  }
  const dpr = density(host);
  if (mark.kind === 'sign') {
    const w = place.w ?? 200;
    const h = place.h ?? 60;
    box.style.width = `${w}px`;
    box.style.height = `${h}px`;
    const c = canvasOf(w * dpr, h * dpr);
    c.className = 'sig-press-ink';
    box.append(c);
    host.append(box);
    const ctx = c.getContext('2d');
    const fit = fitBox(mark, c.width, c.height);
    const total = Math.max(1, signatureLength(mark));
    if (!motionOn()) {
      drawSignature(ctx, mark, c.width, c.height, Infinity, fit);
      game?.uiSound?.playPen?.([{ at: 0, dur: 0.18, level: 0.6 }]);
      await wait(120);
      return box;
    }
    // Oyuncunun kendi temposu, ama 0.8-1.2 saniyeye sığdırılır: kart bekletmesin.
    const duration = Math.max(800, Math.min(1200, total));
    const scale = total / duration;
    game?.uiSound?.playPen?.(penEnvelope(mark, scale));
    const start = performance.now();
    await new Promise((resolve) => {
      const step = (now) => {
        const t = (now - start) * scale;
        ctx.clearRect(0, 0, c.width, c.height);
        drawSignature(ctx, mark, c.width, c.height, t, fit);
        if (t < total) requestAnimationFrame(step);
        else resolve();
      };
      requestAnimationFrame(step);
    });
    await wait(140);
    return box;
  }

  const size = place.size ?? 72;
  box.style.width = `${size}px`;
  box.style.height = `${size}px`;
  preloadMark(mark);
  const [seal, tool, shadow] = await Promise.all([
    sealCanvas(mark, size * dpr),
    image(`${ART}tool.webp`),
    image(`${ART}tool_shadow.webp`),
  ]);
  seal.className = 'sig-press-seal';
  seal.style.transform = `rotate(${(Math.random() * 14 - 7).toFixed(1)}deg)`;
  box.append(seal);
  host.append(box);
  if (!motionOn() || !tool) {
    seal.classList.add('is-on');
    game?.uiSound?.play?.('stamp');
    await wait(120);
    return box;
  }
  // Alet: kalıbın tabanı mührün üstüne oturur. Alet resmi 3/4 bakıştır: kalıp karenin
  // enince %67'sini kaplar ve merkezi yüksekliğin %70'indedir (tool.webp ölçüldü).
  const toolW = size * TOOL_WIDTH;
  const toolEl = tool.cloneNode();
  toolEl.className = 'sig-press-tool';
  toolEl.style.width = `${toolW}px`;
  const shadowEl = shadow ? shadow.cloneNode() : null;
  if (shadowEl) {
    shadowEl.className = 'sig-press-shadow';
    shadowEl.style.width = `${toolW * SHADOW_SCALE}px`;
  }
  if (shadowEl) box.append(shadowEl);
  box.append(toolEl);
  const fall = 190;
  toolEl.animate([
    { transform: 'translate(-50%, -150%) scale(1.22)', opacity: 0 },
    { transform: 'translate(-50%, -128%) scale(1.18)', opacity: 1, offset: 0.25 },
    { transform: 'translate(-50%, -70%) scale(1)', opacity: 1 },
  ], { duration: fall, easing: 'cubic-bezier(0.55, 0, 0.9, 0.45)', fill: 'forwards' });
  shadowEl?.animate([
    { transform: 'translate(-34%, -34%) scale(1.25)', opacity: 0 },
    { transform: 'translate(-50%, -50%) scale(1)', opacity: 0.42 },
  ], { duration: fall, easing: 'ease-in', fill: 'forwards' });
  await wait(fall);
  // ÇAT: ses, kart sarsılır, balmumu basılır.
  game?.uiSound?.play?.('stamp');
  shake(shakeEl ?? host);
  seal.classList.add('is-on');
  seal.animate([
    { transform: `${seal.style.transform} scale(1.12, 0.94)`, opacity: 0.6 },
    { transform: `${seal.style.transform} scale(1)`, opacity: 1 },
  ], { duration: 110, easing: 'ease-out' });
  toolEl.animate([
    { transform: 'translate(-50%, -70%) scale(1)' },
    { transform: 'translate(-50%, -66%) scale(0.985, 1.01)', offset: 0.35 },
    { transform: 'translate(-50%, -70%) scale(1)' },
  ], { duration: 90, fill: 'forwards' });
  await wait(130);
  toolEl.animate([
    { transform: 'translate(-50%, -70%) scale(1)', opacity: 1 },
    { transform: 'translate(-50%, -165%) scale(1.22)', opacity: 0 },
  ], { duration: 240, easing: 'cubic-bezier(0.2, 0.6, 0.4, 1)', fill: 'forwards' });
  shadowEl?.animate([
    { transform: 'translate(-50%, -50%) scale(1)', opacity: 0.42 },
    { transform: 'translate(-30%, -30%) scale(1.3)', opacity: 0 },
  ], { duration: 240, easing: 'ease-out', fill: 'forwards' });
  await wait(200);
  setTimeout(() => { toolEl.remove(); shadowEl?.remove(); }, 120);
  return box;
}

/** Kalem hışırtısı: her vuruşun süresi ve hızından gürültü zarfı (uiSound.playPen). */
function penEnvelope(mark, scale) {
  const out = [];
  for (const pts of strokesOf(mark)) {
    if (pts.length < 2) continue;
    const start = pts[0].t / scale / 1000;
    const dur = Math.max(0.05, (pts[pts.length - 1].t - pts[0].t) / scale / 1000);
    let len = 0;
    for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    out.push({ at: start, dur, level: Math.min(1, 0.35 + len / (dur * 1000) / 1.6) });
  }
  return out;
}

// --------------------------------------------------------------------- tören ---

/**
 * İmza defteri: fareyle çizilir. Noktalar zaman damgasıyla tutulur (imza sonra kendi
 * temposuyla yeniden yazılsın), yakın noktalar elenir.
 */
class SignaturePad {
  constructor(canvas, onChange) {
    this.canvas = canvas;
    this.onChange = onChange;
    this.strokes = [];
    this.current = null;
    this.ctx = canvas.getContext('2d');
    canvas.addEventListener('pointerdown', (e) => this.down(e));
    canvas.addEventListener('pointermove', (e) => this.move(e));
    for (const kind of ['pointerup', 'pointercancel', 'pointerleave']) canvas.addEventListener(kind, () => this.up());
  }

  point(e) {
    const r = this.canvas.getBoundingClientRect();
    return {
      x: Math.round(((e.clientX - r.left) / Math.max(1, r.width)) * PAD_W),
      y: Math.round(((e.clientY - r.top) / Math.max(1, r.height)) * PAD_H),
      t: performance.now(),
    };
  }

  down(e) {
    e.preventDefault();
    this.canvas.setPointerCapture?.(e.pointerId);
    this.current = [this.point(e)];
    this.strokes.push(this.current);
    this.redraw();
  }

  move(e) {
    if (!this.current) return;
    const p = this.point(e);
    const last = this.current[this.current.length - 1];
    if (Math.hypot(p.x - last.x, p.y - last.y) < 1.5) return;
    if (this.count() >= MAX_POINTS) return;
    this.current.push(p);
    this.redraw();
  }

  up() {
    if (!this.current) return;
    this.current = null;
    this.onChange?.();
  }

  count() {
    return this.strokes.reduce((sum, s) => sum + s.length, 0);
  }

  clear() {
    this.strokes = [];
    this.current = null;
    this.redraw();
    this.onChange?.();
  }

  empty() {
    return this.count() < 6;
  }

  /** Saklanacak biçim: tam sayı x, y ve bir önceki noktadan geçen ms (0-250). */
  mark() {
    let prev = null;
    const strokes = this.strokes.filter((s) => s.length).map((s) => {
      const flat = [];
      for (const p of s) {
        const dt = prev ? Math.max(0, Math.min(250, Math.round(p.t - prev.t))) : 0;
        flat.push(Math.max(0, Math.min(PAD_W, p.x)), Math.max(0, Math.min(PAD_H, p.y)), dt);
        prev = p;
      }
      return flat;
    });
    return { v: 1, kind: 'sign', w: PAD_W, h: PAD_H, strokes };
  }

  redraw() {
    const { ctx, canvas } = this;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!this.strokes.length) return;
    const k = canvas.width / PAD_W;
    const fit = { x: (v) => v * k, y: (v) => v * k, w: (v) => v * k * 0.9 };
    drawSignature(ctx, this.mark(), canvas.width, canvas.height, Infinity, fit);
  }
}

function ceremonyHtml(nation, year, previous) {
  const shapes = SEAL_SHAPES.map((s) => `<button type="button" class="sig-shape" data-sig-shape="${s.id}" aria-label="${esc(s.name)}"><canvas width="96" height="96"></canvas><small>${esc(s.name)}</small></button>`).join('');
  const colors = SEAL_COLORS.map((c) => `<button type="button" class="sig-color" data-sig-color="${c.id}" aria-label="${esc(c.name)}"><img src="${ART}wax_round_${c.id}.webp" alt="" draggable="false"></button>`).join('');
  return `<div class="sig-desk" role="dialog" aria-modal="true" aria-label="Sign the letters of authority" tabindex="-1">
    <div class="sig-sheet">
      <header class="sig-head">
        <span class="sig-flag" aria-hidden="true"></span>
        <div class="sig-title">
          <small>Letters of authority · ${year}</small>
          <h2>${esc(nation.fullName ?? nation.name)}</h2>
        </div>
      </header>
      <p class="sig-text">By the will of the nation, the government of ${esc(nation.name)} is entrusted to the undersigned.
        Every order of state from this day bears this mark.</p>
      <div class="sig-modes k-seg" role="tablist">
        <button type="button" class="k-seg-b on" data-sig-mode="sign" role="tab">Sign</button>
        <button type="button" class="k-seg-b" data-sig-mode="seal" role="tab">Seal</button>
      </div>
      <div class="sig-pane sig-pane-sign">
        <div class="sig-pad-wrap">
          <canvas class="sig-pad" aria-label="Signature pad: draw with the mouse"></canvas>
          <span class="sig-hint">Sign here with the mouse</span>
          <span class="sig-rule" aria-hidden="true"><em>Signed</em></span>
        </div>
        <button type="button" class="k-btn sm sig-clear">Clear</button>
      </div>
      <div class="sig-pane sig-pane-seal" hidden>
        <div class="sig-seal-preview"><canvas></canvas></div>
        <div class="sig-seal-opts">
          <div class="sig-row"><small>Die</small><div class="sig-shapes">${shapes}</div></div>
          <div class="sig-row"><small>Wax</small><div class="sig-colors">${colors}</div></div>
          <label class="sig-row"><small>Monogram</small><input class="sig-letters" maxlength="3" spellcheck="false" autocomplete="off"></label>
        </div>
      </div>
      <div class="sig-spot" aria-hidden="true"></div>
    </div>
    <footer class="sig-foot">
      ${previous ? '<button type="button" class="k-btn sig-previous">Use my mark</button>' : ''}
      <button type="button" class="k-btn primary sig-ok" disabled>Take office</button>
    </footer>
  </div>`;
}

/**
 * Yeni kampanyanın masası. Promise oyuncu işaretini seçip onayladığında çözülür; işaret
 * kampanyaya ve profile yazılır. Ülke yoksa (betik koşusu) hemen çözülür.
 */
export function signatureCeremony(game) {
  const nation = playerNation(game);
  if (!nation) return Promise.resolve(null);
  const previous = loadProfileMark();
  preloadMark(previous ?? defaultMark(nation));
  const layer = document.createElement('div');
  layer.className = 'sig-layer';
  layer.innerHTML = ceremonyHtml(nation, yearOfTurn(game.turns?.turn ?? 1), previous);
  document.body.append(layer);
  const $ = (sel) => layer.querySelector(sel);
  const flagHost = $('.sig-flag');
  if (flagHost) mountFlag(flagHost, nation, 84, 56, 'crest');

  const state = {
    mode: previous?.kind === 'seal' ? 'seal' : 'sign',
    seal: previous?.kind === 'seal' ? { ...previous } : defaultMark(nation),
  };
  const pad = $('.sig-pad');
  const dpr = density(pad);
  pad.width = Math.round(PAD_W * dpr);
  pad.height = Math.round(PAD_H * dpr);
  const signer = new SignaturePad(pad, () => sync());
  const letters = $('.sig-letters');
  letters.value = state.seal.letters;

  const drawPreview = async () => {
    const holder = $('.sig-seal-preview canvas');
    const size = 180;
    const k = density(holder);
    const art = await sealCanvas(state.seal, size * k);
    holder.width = art.width;
    holder.height = art.height;
    holder.getContext('2d').drawImage(art, 0, 0);
  };
  const drawShapes = async () => {
    for (const btn of layer.querySelectorAll('[data-sig-shape]')) {
      const c = btn.querySelector('canvas');
      const art = await sealCanvas({ ...state.seal, shape: btn.dataset.sigShape }, c.width);
      c.getContext('2d').clearRect(0, 0, c.width, c.height);
      c.getContext('2d').drawImage(art, 0, 0);
    }
  };
  const sync = () => {
    for (const btn of layer.querySelectorAll('[data-sig-mode]')) {
      const on = btn.dataset.sigMode === state.mode;
      btn.classList.toggle('on', on);
      btn.setAttribute('aria-selected', on ? 'true' : 'false');
    }
    $('.sig-pane-sign').hidden = state.mode !== 'sign';
    $('.sig-pane-seal').hidden = state.mode !== 'seal';
    for (const btn of layer.querySelectorAll('[data-sig-shape]')) btn.classList.toggle('on', btn.dataset.sigShape === state.seal.shape);
    for (const btn of layer.querySelectorAll('[data-sig-color]')) btn.classList.toggle('on', btn.dataset.sigColor === state.seal.color);
    $('.sig-hint').hidden = !signer.empty();
    const ready = state.mode === 'sign' ? !signer.empty() : cleanLetters(state.seal.letters).length > 0;
    $('.sig-ok').disabled = !ready;
  };
  sync();
  drawPreview();
  drawShapes();

  return new Promise((resolve) => {
    let done = false;
    const finish = async (mark) => {
      if (done || !validMark(mark)) return;
      done = true;
      setMark(game, mark);
      layer.classList.add('is-sealing');
      const spot = $('.sig-spot');
      // Seçilen işaret belgenin köşesine basılır: imza zaten defterdeyse yalnız mühür iner.
      if (mark.kind === 'seal') await pressMark(game, spot, { place: { right: 0, bottom: 0, size: 112 }, shakeEl: $('.sig-sheet'), mark });
      else if (mark !== state.drawn) await pressMark(game, $('.sig-pad-wrap'), { place: { left: 0, top: 0, w: 460, h: 130 }, mark });
      await wait(motionOn() ? 420 : 60);
      layer.classList.add('is-leaving');
      await wait(motionOn() ? 320 : 0);
      layer.remove();
      resolve(mark);
    };
    layer.addEventListener('click', (e) => {
      const mode = e.target.closest('[data-sig-mode]');
      if (mode) { state.mode = mode.dataset.sigMode; sync(); return; }
      const shape = e.target.closest('[data-sig-shape]');
      if (shape) { state.seal.shape = shape.dataset.sigShape; sync(); drawPreview(); return; }
      const color = e.target.closest('[data-sig-color]');
      if (color) { state.seal.color = color.dataset.sigColor; sync(); drawPreview(); drawShapes(); return; }
      if (e.target.closest('.sig-clear')) { signer.clear(); return; }
      if (e.target.closest('.sig-previous') && previous) {
        if (previous.kind === 'sign') signer.clear();
        finish(previous);
        return;
      }
      if (e.target.closest('.sig-ok')) {
        if (state.mode === 'sign') {
          const mark = signer.mark();
          // Defterdeki imza zaten yazılı: tekrar yazılmaz, yalnız onaylanır.
          state.drawn = mark;
          finish(mark);
        } else {
          finish({ ...state.seal, letters: cleanLetters(state.seal.letters) });
        }
      }
    });
    letters.addEventListener('input', () => {
      const clean = cleanLetters(letters.value);
      if (letters.value !== clean) letters.value = clean;
      state.seal.letters = clean || state.seal.letters;
      sync();
      drawPreview();
      drawShapes();
    });
    // Klavye masanın içinde kalır: harf kutusuna yazılan harf oyunun kısayolu değildir.
    layer.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape') finish(previous ?? (signer.empty() ? defaultMark(nation) : signer.mark()));
      if (e.key === 'Enter' && !$('.sig-ok').disabled && e.target !== letters) $('.sig-ok').click();
    });
    $('.sig-desk')?.focus({ preventScroll: true });
  });
}
