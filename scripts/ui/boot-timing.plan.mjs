// Açılış zaman çizelgesi: belge, yazı tipleri, oyun nesnesi, dünya, menü, perde (ilk görülme ms).
//   node scripts/ui/hx.mjs --plan scripts/ui/boot-timing.plan.mjs --gpu --no-boot --server http://127.0.0.1:41971
export default async function plan(hx) {
  const t0 = Date.now();
  await hx.send('Page.navigate', { url: `${hx.SERVER}/${process.env.Q ?? ''}` }).catch(() => {});
  const seen = {};
  const end = Date.now() + 60000;
  while (Date.now() < end) {
    let s;
    try {
      s = await hx.ev(`({ ready: document.readyState, fonts: document.fonts.status, game: !!window.game,
        world: !!(window.game && game.world), menu: !!window.menu,
        menuOpen: document.body.classList.contains('menu-open'), picker: document.body.classList.contains('picker-open'),
        boot: document.getElementById('boot')?.dataset.state ?? 'yok' })`);
    } catch { s = { err: true }; }
    for (const [k, v] of Object.entries(s)) {
      const key = `${k}=${v}`;
      if (!(key in seen)) seen[key] = Date.now() - t0;
    }
    if (s.menuOpen && (s.boot === 'yok' || s.boot === 'done')) break;
    await hx.sleep(50);
  }
  return seen;
}
