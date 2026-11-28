// Ana menü sahnesi için oyunun kendi dünyasını dışa aktarır (scripts/art/menu_scene.py okur).
//
// Masadaki kabartma maket rastgele bir dağ dokusu değil, oyunun bir tohumla ürettiği
// dünyadır: kıyılar, dağlar ve ülke sınırları oyundakiyle aynı. Hex ızgarası piksele
// indirilir (replayMap.js'teki küp yuvarlamanın aynısı), yükseklik hex basamağı kalmasın
// diye yumuşatılır; ince sırt ayrıntısını Blender ekler.
//
//   node scripts/art/export-world-height.mjs [TOHUM] [genişlik] [çıkış klasörü]
//
// Çıktı (ham, little-endian): height.f32 (W×H float, 0 = deniz tabanı, 1 = en yüksek tepe),
// land.u8 (0/255), color.u8 (W×H×3, ülke boyası; denizde 0), border.u8 (ülke sınırı 0..255),
// meta.json (W, H, tohum).
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { generateWorld } from '../../src/world/worldgen.js';
import { generateNations } from '../../src/world/nations.js';
import { SEA_LEVEL } from '../../src/world/terrain.js';
import { SQRT3 } from '../../src/core/hex.js';

const seed = process.argv[2] ?? 'VITRIN7';
const W = Number(process.argv[3] ?? 2400);
const out = resolve(process.argv[4] ?? 'assets/incoming/menu-scene');
mkdirSync(out, { recursive: true });

const world = generateWorld(seed, {});
generateNations(world, { seed: `${seed}-nations` });
const { cols, rows, wrapWidth } = world;
const hex = wrapWidth / (cols * SQRT3);
const worldH = (rows - 1) * 1.5 * hex + 2 * hex;
const H = Math.round(W * worldH / wrapWidth);
const scale = W / wrapWidth;

// Piksel → hex dizini.
const tileAt = new Int32Array(W * H).fill(-1);
const unitX = 1 / (SQRT3 * hex);
const unitR = 2 / (3 * hex);
for (let py = 0; py < H; py++) {
  const wy = (py + 0.5) / scale - hex;
  const fr = wy * unitR;
  for (let px = 0; px < W; px++) {
    const wx = (px + 0.5) / scale;
    const fq = wx * unitX - fr / 2;
    let q = Math.round(fq);
    let r = Math.round(fr);
    const s = Math.round(-fq - fr);
    const dq = Math.abs(q - fq);
    const dr = Math.abs(r - fr);
    const ds = Math.abs(s + fq + fr);
    if (dq > dr && dq > ds) q = -r - s;
    else if (dr > ds) r = -q - s;
    if (r < 0 || r >= rows) continue;
    const col = (((q + ((r - (r & 1)) >> 1)) % cols) + cols) % cols;
    tileAt[py * W + px] = r * cols + col;
  }
}

// Yükseklik: deniz seviyesinin altı derinlik, üstü kara; kara kesri sıkıştırılır ki
// ovalar alçak, dağlar belirgin olsun (maket abartısı ayrıca Blender'da).
const height = new Float32Array(W * H);
const land = new Uint8Array(W * H);
for (let i = 0; i < W * H; i++) {
  const t = world.tiles[tileAt[i]];
  if (!t) { height[i] = 0; continue; }
  const e = t.elevation;
  if (e >= SEA_LEVEL && !t.terrain?.water) {
    land[i] = 255;
    const k = (e - SEA_LEVEL) / (1 - SEA_LEVEL);
    height[i] = 0.5 + 0.5 * Math.pow(Math.max(0, k), 1.35);
  } else {
    height[i] = 0.5 * Math.max(0, Math.min(1, e / SEA_LEVEL));
  }
}

// Hex basamağını sil: ayrılabilir kutu bulanıklığı (yatayda sarmal), üç geçiş ≈ Gauss.
function blur(src, radius, passes) {
  let a = src;
  let b = new Float32Array(src.length);
  for (let p = 0; p < passes; p++) {
    for (let y = 0; y < H; y++) {
      let acc = 0;
      for (let k = -radius; k <= radius; k++) acc += a[y * W + ((k % W) + W) % W];
      for (let x = 0; x < W; x++) {
        b[y * W + x] = acc / (2 * radius + 1);
        acc += a[y * W + ((x + radius + 1) % W)] - a[y * W + ((x - radius + W) % W)];
      }
    }
    [a, b] = [b, a];
    for (let x = 0; x < W; x++) {
      let acc = 0;
      for (let k = -radius; k <= radius; k++) acc += a[Math.min(H - 1, Math.max(0, k)) * W + x];
      for (let y = 0; y < H; y++) {
        b[y * W + x] = acc / (2 * radius + 1);
        acc += a[Math.min(H - 1, y + radius + 1) * W + x] - a[Math.max(0, y - radius) * W + x];
      }
    }
    [a, b] = [b, a];
  }
  return a;
}
const hexPx = hex * scale;
// Kıyı hex basamağı taşımasın: kara maskesi yumuşatılıp yarıdan eşiklenir (maket elle
// oyulmuş gibi kıvrılır). Kara olan ama hex'i deniz olan pikselin sahibi komşudan dolar.
const softLand = blur(Float32Array.from(land, (v) => v / 255), Math.max(1, Math.round(hexPx * 0.6)), 3);
const tileLand = land.slice();
for (let i = 0; i < W * H; i++) land[i] = softLand[i] > 0.5 ? 255 : 0;
for (let i = 0; i < W * H; i++) {
  if (land[i] && !tileLand[i]) height[i] = 0.5 + 0.02 * softLand[i];
  if (!land[i] && tileLand[i]) height[i] = 0.46;
}
const smooth = blur(height, Math.max(1, Math.round(hexPx * 0.45)), 3);
// Kıyı keskin kalsın: karada yumuşatılmış yükseklik denizin üstünde tutulur, denizde altında.
for (let i = 0; i < W * H; i++) {
  smooth[i] = land[i] ? Math.max(0.5, smooth[i]) : Math.min(0.49, smooth[i]);
}

// Ülke boyası ve sınır.
function hslToRgb(h, s, l) {
  s /= 100; l /= 100;
  const k = (n) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n) => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))));
  return [f(0), f(8), f(4)];
}
function nationRgb(n) {
  if (Number.isFinite(n?.hue)) return hslToRgb(n.hue, n.sat ?? 40, n.light ?? 50);
  const m = /hsl\((\d+(?:\.\d+)?)[ ,]+(\d+(?:\.\d+)?)%[ ,]+(\d+(?:\.\d+)?)%/.exec(n?.color ?? '');
  return m ? hslToRgb(+m[1], +m[2], +m[3]) : [150, 140, 120];
}
const palette = (world.nations ?? []).map(nationRgb);
const color = new Uint8Array(W * H * 3);
const border = new Uint8Array(W * H);
// Piksel sahibi: kara hex'inin sahibi; yumuşatmayla karaya geçen kıyı pikseli komşudan dolar.
const owner = new Int32Array(W * H).fill(-2);
for (let i = 0; i < W * H; i++) {
  if (!land[i]) continue;
  owner[i] = tileLand[i] ? world.tiles[tileAt[i]]?.owner ?? -1 : -3;
}
for (let pass = 0; pass < 12; pass++) {
  let left = 0;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (owner[i] !== -3) continue;
      const n = [y * W + (x + 1) % W, y * W + (x - 1 + W) % W, Math.max(0, y - 1) * W + x, Math.min(H - 1, y + 1) * W + x]
        .map((j) => owner[j]).find((o) => o >= -1);
      if (n !== undefined) owner[i] = n; else left++;
    }
  }
  if (!left) break;
}
const ownerAt = (i) => (land[i] ? (owner[i] < -1 ? -1 : owner[i]) : -2);
for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    const i = y * W + x;
    if (!land[i]) continue;
    const o = ownerAt(i);
    const c = o >= 0 ? palette[o] : [168, 160, 140];
    color[i * 3] = c[0]; color[i * 3 + 1] = c[1]; color[i * 3 + 2] = c[2];
    const right = y * W + (x + 1) % W;
    const down = Math.min(H - 1, y + 1) * W + x;
    if ((land[right] && ownerAt(right) !== o) || (land[down] && ownerAt(down) !== o)) border[i] = 255;
  }
}

writeFileSync(join(out, 'height.f32'), Buffer.from(smooth.buffer));
writeFileSync(join(out, 'land.u8'), Buffer.from(land.buffer));
writeFileSync(join(out, 'color.u8'), Buffer.from(color.buffer));
writeFileSync(join(out, 'border.u8'), Buffer.from(border.buffer));
writeFileSync(join(out, 'meta.json'), JSON.stringify({ W, H, seed, nations: palette.length, hexPx }));
console.log(`dünya ${seed}: ${W}×${H}, ${palette.length} ulus, hex ${hexPx.toFixed(1)} px → ${out}`);
