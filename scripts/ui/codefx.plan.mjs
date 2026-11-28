// Kod efekti taraması: harita, seçim paneli ve on ekranda görünen CSS gradyanı / gölge / düz
// çizgi / yazı gölgesi; sınıf imzasına göre toplanır, görünen alana göre sıralanır.
//   node scripts/ui/hx.mjs --plan scripts/ui/codefx.plan.mjs --gpu --w 1536 --h 864 --server http://127.0.0.1:41930
import { join } from 'node:path';

export default async function plan(hx) {
  await hx.sleep(3500);
  await hx.inject(join(hx.probes, 'codefx-probe.js'));
  const all = new Map();
  const perScreen = {};
  const take = async (name) => {
    await hx.sleep(700);
    const r = await hx.ev('__codeFxProbe()');
    perScreen[name] = r.total;
    for (const row of r.rows) {
      const acc = all.get(row.sig) ?? { sig: row.sig, n: 0, area: 0, kinds: {}, screens: [] };
      acc.n += row.n; acc.area += row.area; acc.screens.push(name);
      for (const [k, v] of Object.entries(row.kinds)) acc.kinds[k] = (acc.kinds[k] ?? 0) + v;
      all.set(row.sig, acc);
    }
  };
  const closeAll = async () => { for (let i = 0; i < 3; i++) await hx.key('Escape'); await hx.sleep(300); };
  await take('harita');
  const spot = await hx.ev(`(() => { const me = game.turns.playerNation; const t = game.world.tiles.find((x) => x.owner === me && !x.terrain.water); return { x: t.x, y: t.y }; })()`);
  await hx.ev(`game.camera.zoom = 1.6; game.camera.centerOn(${spot.x}, ${spot.y}); game.requestRender(); 1`);
  await hx.sleep(1000);
  const p = await hx.ev(`(() => { const p = game.camera.worldToScreenNear(${spot.x}, ${spot.y}, innerWidth / 2); return { x: p.x, y: p.y }; })()`);
  await hx.click(p.x, p.y);
  await take('il-paneli');
  await closeAll();
  for (const key of ['F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8', 'F9', 'F10', 'p']) {
    await hx.key(key);
    await hx.sleep(900);
    const name = await hx.ev(`document.querySelector('#screen')?.dataset.screen ?? '${key}'`);
    await take(name);
    await closeAll();
  }
  const rows = [...all.values()].sort((a, b) => b.area - a.area);
  return { perScreen, total: rows.reduce((s, r) => s + r.n, 0), signatures: rows.length, top: rows.slice(0, 60) };
}
