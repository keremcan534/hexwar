// Figür okunurluğu (kamuflaj) denetimi: figür kendi ülke renginde, açık ve koyu zeminde seçiliyor mu?
//
//   node scripts/ui/hx.mjs --plan scripts/ui/minis-camo.plan.mjs --no-boot --gpu --w 1920 --h 1080 \
//     --server http://127.0.0.1:41944 --seed CAMO1 --out .shots/birim --query tag=sonra
//
// --no-boot: hareket azaltma tercihi oyun açılmadan kapatılır (başsız Chrome onu açık bildirir,
// canlı katmanlar o zaman durur). Ölçü oyunun kendi boyama yolundan (minis.slot) geçer, önce ve
// sonra aynı formülle karşılaştırılır:
//   body  figürün dolu piksellerinin zeminden OKLab uzaklığı (ortanca)
//   lost  zeminden ayırt edilemeyen (ΔE < 0.05) dolu piksel payı
//   edge  siluetin hemen dışındaki 2 piksellik kuşağın zeminden uzaklığı (kontur, gölge)
import { join } from 'node:path';

const LIVE = `(() => { const m = game.renderer.minis; const start = m.frameStart; m.frameStart = function (_, selection, hovered) { start.call(this, false, selection, hovered); }; })()`;

const GALLERY = `(async () => {
  const game = window.game;
  const minis = game.renderer.minis;
  const { MINI_ATLAS } = await import('/src/render/miniAtlas.js');
  const kinds = ['infantry', 'cavalry', 'artillery', 'armor'];
  for (const kind of kinds) minis.atlas(kind);
  for (let i = 0; i < 300 && kinds.some((k) => !minis.atlas(k)); i++) await new Promise((r) => setTimeout(r, 100));
  const alive = game.world.nations.filter((n) => n.alive && n.tiles > 0);
  const by = (f) => alive.slice().sort((a, b) => f(a) - f(b));
  const picks = [
    ['acik', by((n) => -(n.light ?? 50))[0]],
    ['koyu', by((n) => (n.light ?? 50))[0]],
    // En zor durum: haritası feldgraua en yakın (yeşil-gri) ulus.
    ['yesil-gri', by((n) => Math.abs(((n.hue ?? 0) - 95 + 540) % 360 - 180) / 60 + Math.abs((n.sat ?? 50) - 25) / 40)[0]],
  ];
  const grounds = [['acik-zemin', '#c9c3a1'], ['koyu-zemin', '#2c3125'], ['kendi-rengi', null]];
  const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const lab = (r, g, b) => {
    const R = lin(r / 255), G = lin(g / 255), B = lin(b / 255);
    const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
    const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
    const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
    return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
      1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
      0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
  };
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const size = 112;
  let canvas = document.getElementById('camo-gallery');
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.id = 'camo-gallery';
    canvas.style.cssText = 'position:fixed;inset:0;z-index:99999;background:#111';
    document.body.append(canvas);
  }
  canvas.width = innerWidth;
  canvas.height = innerHeight;
  const g = canvas.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#111';
  g.fillRect(0, 0, canvas.width, canvas.height);
  const cellCanvas = document.createElement('canvas');
  cellCanvas.width = cellCanvas.height = size;
  const cg = cellCanvas.getContext('2d', { willReadFrequently: true });
  const rows = [];
  let row = 0;
  for (const [tag, nation] of picks) {
    for (const [gtag, fixed] of grounds) {
      const ground = fixed ?? nation.color;
      const y = 26 + row * (size + 4);
      g.fillStyle = '#ddd';
      g.font = '13px sans-serif';
      g.fillText(tag + ' / ' + gtag + ' (' + nation.name + ')', 8, y - 6 + (row ? 0 : 0));
      const stats = {};
      kinds.forEach((kind, col) => {
        const atlas = minis.atlas(kind);
        const tint = minis.tintOf(nation, kind);
        const book = minis.bookFor(1000, minis.cellOf(atlas));
        for (const [k, dir] of [[0, 1], [1, 4]]) {
          minis.bakes = 0;
          minis.tick++;
          minis.bakeMs = 0;
          const slot = minis.slot(book, atlas, ['infantry', 'cavalry', 'artillery', 'armor', 'warship', 'submarine', 'transport'].indexOf(kind), tint, dir, MINI_ATLAS.anims.idle.start);
          const c = book.cell;
          const local = slot % book.perPage;
          cg.globalCompositeOperation = 'copy';
          cg.drawImage(book.page(Math.floor(slot / book.perPage)).canvas, (local % book.cols) * c, Math.floor(local / book.cols) * c, c, c, 0, 0, size, size);
          const fig = cg.getImageData(0, 0, size, size).data;
          cg.globalCompositeOperation = 'source-over';
          cg.fillStyle = ground;
          cg.globalCompositeOperation = 'destination-over';
          cg.fillRect(0, 0, size, size);
          cg.globalCompositeOperation = 'source-over';
          const px = cg.getImageData(0, 0, size, size).data;
          cg.fillStyle = ground;
          cg.fillRect(0, 0, 1, 1);
          const gp = cg.getImageData(0, 0, 1, 1).data;
          const gl = lab(gp[0], gp[1], gp[2]);
          const solid = new Uint8Array(size * size);
          for (let i = 0; i < size * size; i++) solid[i] = fig[i * 4 + 3] > 242 ? 1 : 0;
          const body = [];
          const edge = [];
          for (let yy = 0; yy < size; yy++) for (let xx = 0; xx < size; xx++) {
            const i = yy * size + xx;
            const d = dist(lab(px[i * 4], px[i * 4 + 1], px[i * 4 + 2]), gl);
            if (solid[i]) { body.push(d); continue; }
            let near = false;
            for (let oy = -2; oy <= 2 && !near; oy++) for (let ox = -2; ox <= 2; ox++) {
              const X = xx + ox, Y = yy + oy;
              if (X >= 0 && Y >= 0 && X < size && Y < size && solid[Y * size + X]) { near = true; break; }
            }
            if (near) edge.push(d);
          }
          body.sort((a, b) => a - b);
          edge.sort((a, b) => a - b);
          const s = stats[kind] ?? (stats[kind] = { body: 0, lost: 0, edge: 0, n: 0 });
          s.body += body[body.length >> 1] ?? 0;
          s.lost += body.length ? body.filter((d) => d < 0.05).length / body.length : 0;
          s.edge += edge[edge.length >> 1] ?? 0;
          s.n++;
          g.drawImage(cellCanvas, 8 + (col * 2 + k) * (size + 4), y);
        }
      });
      const out = {};
      for (const [kind, s] of Object.entries(stats)) {
        out[kind] = { body: +(s.body / s.n).toFixed(3), lost: +(100 * s.lost / s.n).toFixed(1), edge: +(s.edge / s.n).toFixed(3) };
      }
      rows.push({ nation: tag, name: nation.name, color: nation.color, ground: gtag, tint: minis.tintOf(nation, 'infantry').color, ...out });
      row++;
    }
  }
  return rows;
})()`;

/** Oyuncu ile komşusu savaşta, cephe iki yana dizili. */
const WAR = `(() => {
  const world = game.world;
  const me = game.turns.playerNation;
  const ids = new Set(world.units.filter((u) => u.nationId !== me).map((u) => u.nationId));
  for (const id of ids) {
    const rec = world.relations?.[me]?.[id];
    if (rec) rec.state = 'war';
  }
  game.renderer.invalidateCache();
  game.requestRender();
  return [...ids].length;
})()`;

export default async function plan(hx) {
  const tag = /tag=([\w-]+)/.exec(process.argv.join(' '))?.[1] ?? 'x';
  const SERVER = process.argv[process.argv.indexOf('--server') + 1];
  await hx.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
  await hx.send('Page.navigate', { url: `${SERVER}/?seed=${encodeURIComponent(hx.SEED)}` });
  await hx.waitFor('window.game && game.world && document.querySelector("#nation-picker")', 60000);
  await hx.sleep(300);
  await hx.ev(`(() => { const b = document.querySelector('#nation-picker [data-play]'); if (b) b.click(); })()`);
  await hx.waitFor('!document.body.classList.contains("picker-open")', 10000).catch(() => {});
  await hx.sleep(800);
  await hx.inject(join(hx.probes, 'minis-scene.js'));
  await hx.ev(LIVE);
  const out = { tag, shots: [] };
  out.gallery = await hx.ev(GALLERY);
  await hx.sleep(200);
  out.shots.push(await hx.shot(`${tag}-galeri`));
  await hx.ev(`document.getElementById('camo-gallery')?.remove()`);
  out.scene = await hx.ev('__minisScene({ radius: 9, perTile: 3 })');
  out.war = await hx.ev(WAR);
  await hx.ev(`document.body.classList.add('hx-clean')`);
  for (const zoom of [1.6, 2.2, 3.2]) {
    await hx.ev(`(() => { game.camera.zoom = ${zoom}; game.camera.centerOn(__minisCenter.x, __minisCenter.y); game.renderer.invalidateCache(); game.requestRender(); })()`);
    await hx.sleep(2500);
    out.shots.push(await hx.shot(`${tag}-z${zoom}`));
    out.shots.push(await hx.shot(`${tag}-z${zoom}-yakin`, { x: hx.W / 2 - 300, y: hx.H / 2 - 170, width: 600, height: 340 }, 2));
  }
  return out;
}
